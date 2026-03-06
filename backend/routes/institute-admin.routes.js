import express from 'express';
import { authenticate, attachUser } from '../middleware/auth.middleware.js';
import { requireInstituteAdmin, requireInstituteAdminOrSuperAdmin } from '../middleware/role.middleware.js';
import { requireInstitutionOwnership, requireBranchOwnership } from '../middleware/institution.middleware.js';
import User from '../models/User.model.js';
import Institution from '../models/Institution.model.js';
import Branch from '../models/Branch.model.js';
import Course from '../models/Course.model.js';
import Doubt from '../models/Doubt.model.js';
import Notification from '../models/Notification.model.js';
import { sendNotification } from '../services/websocket.service.js';

const router = express.Router();

// All routes require: authenticate → attachUser → requireInstituteAdmin → requireInstitutionOwnership
const authChain = [authenticate, attachUser, requireInstituteAdmin, requireInstitutionOwnership];

// ─────────────────────────────────────────────────────────────────
// INSTITUTION
// ─────────────────────────────────────────────────────────────────

// GET /api/institute-admin/my-institution
router.get('/my-institution', ...authChain, async (req, res) => {
    try {
        const institution = await Institution.findById(req.institution._id)
            .populate('createdBy', 'profile.name email')
            .populate('adminIds', 'profile.name email')
            .populate('facultyIds', 'profile.name email role');

        // Get counts
        const [branchCount, facultyCount, studentCount, courseCount] = await Promise.all([
            Branch.countDocuments({ institutionId: institution._id }),
            institution.facultyIds?.length || 0,
            Branch.aggregate([
                { $match: { institutionId: institution._id } },
                { $project: { studentCount: { $size: { $ifNull: ['$enrolledStudents', []] } } } },
                { $group: { _id: null, total: { $sum: '$studentCount' } } }
            ]).then(r => r[0]?.total || 0),
            Course.countDocuments({ institutionId: institution._id })
        ]);

        res.json({
            success: true,
            data: {
                institution,
                stats: {
                    branches: branchCount,
                    faculty: facultyCount,
                    students: studentCount,
                    courses: courseCount
                }
            }
        });
    } catch (error) {
        console.error('Get my institution error:', error);
        res.status(500).json({ success: false, message: 'Failed to get institution', error: error.message });
    }
});

// ─────────────────────────────────────────────────────────────────
// BRANCHES
// ─────────────────────────────────────────────────────────────────

// GET /api/institute-admin/branches
router.get('/branches', ...authChain, async (req, res) => {
    try {
        const branches = await Branch.find({ institutionId: req.institution._id })
            .populate('facultyIds', 'profile.name email')
            .populate('createdBy', 'profile.name')
            .sort({ name: 1 });

        res.json({ success: true, data: { branches } });
    } catch (error) {
        console.error('Get branches error:', error);
        res.status(500).json({ success: false, message: 'Failed to get branches', error: error.message });
    }
});

// POST /api/institute-admin/branches
router.post('/branches', ...authChain, async (req, res) => {
    try {
        const { name, description } = req.body;

        if (!name || !name.trim()) {
            return res.status(400).json({ success: false, message: 'Branch name is required' });
        }

        // Check uniqueness within institution (compound index handles this, but give a friendly error)
        const existing = await Branch.findOne({
            institutionId: req.institution._id,
            name: { $regex: new RegExp(`^${name.trim()}$`, 'i') }
        });
        if (existing) {
            return res.status(409).json({
                success: false,
                message: `Branch "${name}" already exists in this institution`
            });
        }

        const branch = await Branch.create({
            institutionId: req.institution._id,
            name: name.trim(),
            description: description || '',
            createdBy: req.dbUser._id
        });

        // Update institution stats
        await Institution.findByIdAndUpdate(req.institution._id, {
            $inc: { 'stats.totalBranches': 1 }
        });

        res.status(201).json({
            success: true,
            message: `Branch "${branch.name}" created successfully`,
            data: { branch }
        });
    } catch (error) {
        // Handle duplicate key error from compound unique index
        if (error.code === 11000) {
            return res.status(409).json({
                success: false,
                message: 'A branch with this name already exists in the institution'
            });
        }
        console.error('Create branch error:', error);
        res.status(500).json({ success: false, message: 'Failed to create branch', error: error.message });
    }
});

// PUT /api/institute-admin/branches/:id
router.put('/branches/:id', authenticate, attachUser, requireInstituteAdmin, requireBranchOwnership, async (req, res) => {
    try {
        const { name, description } = req.body;
        const branch = req.branch;

        if (name && name.trim() !== branch.name) {
            // Check uniqueness within institution
            const existing = await Branch.findOne({
                institutionId: branch.institutionId,
                name: { $regex: new RegExp(`^${name.trim()}$`, 'i') },
                _id: { $ne: branch._id }
            });
            if (existing) {
                return res.status(409).json({
                    success: false,
                    message: `Branch "${name}" already exists in this institution`
                });
            }
            branch.name = name.trim();
        }
        if (description !== undefined) branch.description = description;

        await branch.save();

        res.json({
            success: true,
            message: 'Branch updated successfully',
            data: { branch }
        });
    } catch (error) {
        console.error('Update branch error:', error);
        res.status(500).json({ success: false, message: 'Failed to update branch', error: error.message });
    }
});

// DELETE /api/institute-admin/branches/:id
router.delete('/branches/:id', authenticate, attachUser, requireInstituteAdmin, requireBranchOwnership, async (req, res) => {
    try {
        const branch = req.branch;

        // Remove branch from all enrolled students
        await User.updateMany(
            { branchIds: branch._id },
            { $pull: { branchIds: branch._id } }
        );

        // Update institution stats
        await Institution.findByIdAndUpdate(branch.institutionId, {
            $inc: {
                'stats.totalBranches': -1,
                'stats.totalStudents': -(branch.enrolledStudents?.length || 0)
            }
        });

        await Branch.findByIdAndDelete(branch._id);

        res.json({ success: true, message: `Branch "${branch.name}" deleted successfully` });
    } catch (error) {
        console.error('Delete branch error:', error);
        res.status(500).json({ success: false, message: 'Failed to delete branch', error: error.message });
    }
});

// ─────────────────────────────────────────────────────────────────
// FACULTY MANAGEMENT
// ─────────────────────────────────────────────────────────────────

// GET /api/institute-admin/faculty
router.get('/faculty', ...authChain, async (req, res) => {
    try {
        const institution = req.institution;

        // Get all faculty in this institution
        const faculty = await User.find({
            _id: { $in: institution.facultyIds },
            role: 'faculty'
        })
            .select('profile email role branchIds isActive createdAt')
            .lean();

        // Enrich with branch names
        const branches = await Branch.find({ institutionId: institution._id }).select('name').lean();
        const branchMap = {};
        branches.forEach(b => { branchMap[b._id.toString()] = b.name; });

        const enrichedFaculty = faculty.map(f => ({
            ...f,
            branches: (f.branchIds || [])
                .filter(bid => branchMap[bid.toString()])
                .map(bid => ({ _id: bid, name: branchMap[bid.toString()] }))
        }));

        res.json({ success: true, data: { faculty: enrichedFaculty } });
    } catch (error) {
        console.error('Get faculty error:', error);
        res.status(500).json({ success: false, message: 'Failed to get faculty', error: error.message });
    }
});

// POST /api/institute-admin/faculty — invite/create faculty
router.post('/faculty', ...authChain, async (req, res) => {
    try {
        const { email, name, branchId } = req.body;

        if (!email) {
            return res.status(400).json({ success: false, message: 'Email is required' });
        }

        const institution = req.institution;

        // Check if user already exists
        let facultyUser = await User.findOne({ email });

        if (facultyUser) {
            // User exists — check if already in institution
            if (institution.facultyIds.some(id => id.toString() === facultyUser._id.toString())) {
                return res.status(409).json({ success: false, message: 'This user is already faculty at your institution' });
            }

            // Add to institution
            institution.facultyIds.push(facultyUser._id);
            await institution.save();

            // Add institution to user
            await User.findByIdAndUpdate(facultyUser._id, {
                $addToSet: { institutionIds: institution._id }
            });

            // If branchId provided, assign to branch
            if (branchId) {
                await Branch.findByIdAndUpdate(branchId, {
                    $addToSet: { facultyIds: facultyUser._id }
                });
                await User.findByIdAndUpdate(facultyUser._id, {
                    $addToSet: { branchIds: branchId }
                });
            }

            // Notify them
            const notification = await Notification.create({
                recipientId: facultyUser._id,
                type: 'faculty_invite',
                title: 'Added to Institution',
                message: `You have been added as faculty to "${institution.name}".`,
                metadata: { institutionId: institution._id, addedBy: req.dbUser._id }
            });
            sendNotification(facultyUser._id, notification);

            return res.json({
                success: true,
                message: `${email} added as faculty to ${institution.name}`,
                data: { faculty: facultyUser }
            });
        }

        // User doesn't exist — send invite with access key
        res.json({
            success: true,
            message: `No account found for ${email}. Share the institution access key so they can join after registering.`,
            data: {
                accessKey: institution.facultyAccessKey,
                institutionName: institution.name
            }
        });
    } catch (error) {
        console.error('Add faculty error:', error);
        res.status(500).json({ success: false, message: 'Failed to add faculty', error: error.message });
    }
});

// POST /api/institute-admin/faculty/:id/assign-branch
router.post('/faculty/:id/assign-branch', ...authChain, async (req, res) => {
    try {
        const { branchId } = req.body;
        const facultyId = req.params.id;

        if (!branchId) {
            return res.status(400).json({ success: false, message: 'branchId is required' });
        }

        // Verify faculty is in this institution
        if (!req.institution.facultyIds.some(id => id.toString() === facultyId)) {
            return res.status(403).json({ success: false, message: 'Faculty member does not belong to your institution' });
        }

        // Verify branch belongs to this institution
        const branch = await Branch.findOne({ _id: branchId, institutionId: req.institution._id });
        if (!branch) {
            return res.status(404).json({ success: false, message: 'Branch not found in your institution' });
        }

        // Assign
        await Branch.findByIdAndUpdate(branchId, {
            $addToSet: { facultyIds: facultyId }
        });
        await User.findByIdAndUpdate(facultyId, {
            $addToSet: { branchIds: branchId }
        });

        res.json({
            success: true,
            message: `Faculty assigned to branch "${branch.name}"`,
            data: { branchId, facultyId }
        });
    } catch (error) {
        console.error('Assign faculty to branch error:', error);
        res.status(500).json({ success: false, message: 'Failed to assign faculty', error: error.message });
    }
});

// DELETE /api/institute-admin/faculty/:id/remove-branch
router.delete('/faculty/:id/remove-branch', ...authChain, async (req, res) => {
    try {
        const { branchId } = req.body;
        const facultyId = req.params.id;

        if (!branchId) {
            return res.status(400).json({ success: false, message: 'branchId is required' });
        }

        // Verify faculty is in this institution
        if (!req.institution.facultyIds.some(id => id.toString() === facultyId)) {
            return res.status(403).json({ success: false, message: 'Faculty member does not belong to your institution' });
        }

        await Branch.findByIdAndUpdate(branchId, {
            $pull: { facultyIds: facultyId }
        });
        await User.findByIdAndUpdate(facultyId, {
            $pull: { branchIds: branchId }
        });

        res.json({ success: true, message: 'Faculty removed from branch' });
    } catch (error) {
        console.error('Remove faculty from branch error:', error);
        res.status(500).json({ success: false, message: 'Failed to remove faculty from branch', error: error.message });
    }
});

// DELETE /api/institute-admin/faculty/:id — remove faculty from institution entirely
router.delete('/faculty/:id', ...authChain, async (req, res) => {
    try {
        const facultyId = req.params.id;
        const institution = req.institution;

        if (!institution.facultyIds.some(id => id.toString() === facultyId)) {
            return res.status(404).json({ success: false, message: 'Faculty member not found in your institution' });
        }

        // Remove from institution
        await Institution.findByIdAndUpdate(institution._id, {
            $pull: { facultyIds: facultyId }
        });

        // Remove institution from user
        await User.findByIdAndUpdate(facultyId, {
            $pull: { institutionIds: institution._id }
        });

        // Remove from all branches in this institution
        await Branch.updateMany(
            { institutionId: institution._id },
            { $pull: { facultyIds: facultyId } }
        );

        // Remove institution branches from user's branchIds
        const instBranches = await Branch.find({ institutionId: institution._id }).select('_id');
        const instBranchIds = instBranches.map(b => b._id);
        await User.findByIdAndUpdate(facultyId, {
            $pull: { branchIds: { $in: instBranchIds } }
        });

        // Notify
        const notification = await Notification.create({
            recipientId: facultyId,
            type: 'role_changed',
            title: 'Removed from Institution',
            message: `You have been removed from "${institution.name}".`,
            metadata: { institutionId: institution._id, removedBy: req.dbUser._id }
        });
        sendNotification(facultyId, notification);

        res.json({ success: true, message: 'Faculty removed from institution' });
    } catch (error) {
        console.error('Remove faculty error:', error);
        res.status(500).json({ success: false, message: 'Failed to remove faculty', error: error.message });
    }
});

// ─────────────────────────────────────────────────────────────────
// COURSE / SUBJECT ASSIGNMENT
// ─────────────────────────────────────────────────────────────────

// GET /api/institute-admin/courses — list courses in institution
router.get('/courses', ...authChain, async (req, res) => {
    try {
        const courses = await Course.find({ institutionId: req.institution._id })
            .populate('facultyIds', 'profile.name email')
            .populate('branchIds', 'name')
            .sort({ name: 1 })
            .lean();

        res.json({ success: true, data: { courses } });
    } catch (error) {
        console.error('Get courses error:', error);
        res.status(500).json({ success: false, message: 'Failed to get courses', error: error.message });
    }
});

// POST /api/institute-admin/courses — create a new course/subject
router.post('/courses', ...authChain, async (req, res) => {
    try {
        const { name, code, description, branchIds } = req.body;

        if (!name || !name.trim()) {
            return res.status(400).json({ success: false, message: 'Course name is required' });
        }

        if (!branchIds || branchIds.length === 0) {
            return res.status(400).json({ success: false, message: 'At least one branch is required' });
        }

        // Verify all branch IDs belong to this institution
        const validBranches = await Branch.find({
            _id: { $in: branchIds },
            institutionId: req.institution._id
        });

        if (validBranches.length !== branchIds.length) {
            return res.status(400).json({ success: false, message: 'One or more branches do not belong to your institution' });
        }

        const course = await Course.create({
            name: name.trim(),
            code: code || undefined,
            description: description || '',
            institutionId: req.institution._id,
            branchIds,
            isActive: true
        });

        // Update branch stats
        await Branch.updateMany(
            { _id: { $in: branchIds } },
            { $inc: { 'stats.totalCourses': 1 } }
        );

        res.status(201).json({
            success: true,
            message: `Course "${course.name}" created successfully`,
            data: { course }
        });
    } catch (error) {
        console.error('Create course error:', error);
        res.status(500).json({ success: false, message: 'Failed to create course', error: error.message });
    }
});

// DELETE /api/institute-admin/courses/:id — delete a course
router.delete('/courses/:id', ...authChain, async (req, res) => {
    try {
        const course = await Course.findOne({
            _id: req.params.id,
            institutionId: req.institution._id
        });

        if (!course) {
            return res.status(404).json({ success: false, message: 'Course not found in your institution' });
        }

        // Update branch stats
        if (course.branchIds?.length > 0) {
            await Branch.updateMany(
                { _id: { $in: course.branchIds } },
                { $inc: { 'stats.totalCourses': -1 } }
            );
        }

        await Course.findByIdAndDelete(course._id);

        res.json({
            success: true,
            message: `Course "${course.name}" deleted successfully`
        });
    } catch (error) {
        console.error('Delete course error:', error);
        res.status(500).json({ success: false, message: 'Failed to delete course', error: error.message });
    }
});

// POST /api/institute-admin/courses/:courseId/assign-faculty
router.post('/courses/:courseId/assign-faculty', ...authChain, async (req, res) => {
    try {
        const { facultyId } = req.body;
        const { courseId } = req.params;

        if (!facultyId) {
            return res.status(400).json({ success: false, message: 'facultyId is required' });
        }

        // Verify course belongs to this institution
        const course = await Course.findOne({ _id: courseId, institutionId: req.institution._id });
        if (!course) {
            return res.status(404).json({ success: false, message: 'Course not found in your institution' });
        }

        // Verify faculty belongs to this institution
        if (!req.institution.facultyIds.some(id => id.toString() === facultyId)) {
            return res.status(403).json({ success: false, message: 'Faculty member does not belong to your institution' });
        }

        // Assign faculty to course
        await Course.findByIdAndUpdate(courseId, {
            $addToSet: { facultyIds: facultyId }
        });

        // Notify faculty
        const notification = await Notification.create({
            recipientId: facultyId,
            type: 'faculty_invite',
            title: 'Course Assigned',
            message: `You have been assigned to teach "${course.name}" by the institute admin.`,
            metadata: { courseId: course._id, institutionId: req.institution._id, assignedBy: req.dbUser._id }
        });
        sendNotification(facultyId, notification);

        res.json({
            success: true,
            message: `Faculty assigned to course "${course.name}"`,
            data: { courseId, facultyId }
        });
    } catch (error) {
        console.error('Assign faculty to course error:', error);
        res.status(500).json({ success: false, message: 'Failed to assign faculty to course', error: error.message });
    }
});

// DELETE /api/institute-admin/courses/:courseId/remove-faculty
router.delete('/courses/:courseId/remove-faculty', ...authChain, async (req, res) => {
    try {
        const { facultyId } = req.body;
        const { courseId } = req.params;

        if (!facultyId) {
            return res.status(400).json({ success: false, message: 'facultyId is required' });
        }

        // Verify course belongs to this institution
        const course = await Course.findOne({ _id: courseId, institutionId: req.institution._id });
        if (!course) {
            return res.status(404).json({ success: false, message: 'Course not found in your institution' });
        }

        await Course.findByIdAndUpdate(courseId, {
            $pull: { facultyIds: facultyId }
        });

        res.json({
            success: true,
            message: `Faculty removed from course "${course.name}"`
        });
    } catch (error) {
        console.error('Remove faculty from course error:', error);
        res.status(500).json({ success: false, message: 'Failed to remove faculty from course', error: error.message });
    }
});

// ─────────────────────────────────────────────────────────────────
// INSTITUTION ANALYTICS
// ─────────────────────────────────────────────────────────────────

// GET /api/institute-admin/stats
router.get('/stats', ...authChain, async (req, res) => {
    try {
        const instId = req.institution._id;

        const [
            branchCount,
            courseCount,
            totalDoubts,
            resolvedDoubts
        ] = await Promise.all([
            Branch.countDocuments({ institutionId: instId }),
            Course.countDocuments({ institutionId: instId }),
            Doubt.countDocuments({ institutionId: instId }),
            Doubt.countDocuments({ institutionId: instId, status: 'resolved' })
        ]);

        // Student count from branches
        const studentAgg = await Branch.aggregate([
            { $match: { institutionId: instId } },
            { $project: { count: { $size: { $ifNull: ['$enrolledStudents', []] } } } },
            { $group: { _id: null, total: { $sum: '$count' } } }
        ]);
        const totalStudents = studentAgg[0]?.total || 0;

        // Faculty count
        const totalFaculty = req.institution.facultyIds?.length || 0;

        // Recent activity - new students in last 7 days
        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        const recentStudents = await User.countDocuments({
            institutionIds: instId,
            role: 'student',
            createdAt: { $gte: sevenDaysAgo }
        });

        res.json({
            success: true,
            data: {
                institution: {
                    name: req.institution.name,
                    status: req.institution.status,
                    code: req.institution.code
                },
                stats: {
                    branches: branchCount,
                    courses: courseCount,
                    faculty: totalFaculty,
                    students: totalStudents,
                    recentStudents,
                    doubts: {
                        total: totalDoubts,
                        resolved: resolvedDoubts,
                        rate: totalDoubts > 0 ? Math.round((resolvedDoubts / totalDoubts) * 100) : 0
                    }
                }
            }
        });
    } catch (error) {
        console.error('Institute stats error:', error);
        res.status(500).json({ success: false, message: 'Failed to get stats', error: error.message });
    }
});

export default router;
