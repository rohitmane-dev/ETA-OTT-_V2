import express from 'express';
import { authenticate, attachUser } from '../middleware/auth.middleware.js';
import { requireSuperAdmin } from '../middleware/role.middleware.js';
import User from '../models/User.model.js';
import Institution from '../models/Institution.model.js';
import Branch from '../models/Branch.model.js';
import Course from '../models/Course.model.js';
import Content from '../models/Content.model.js';
import Doubt from '../models/Doubt.model.js';
import Notification from '../models/Notification.model.js';
import { sendNotification } from '../services/websocket.service.js';
import crypto from 'crypto';

const router = express.Router();

// ─── Platform Stats ────────────────────────────────────────────
router.get('/stats', authenticate, attachUser, requireSuperAdmin, async (req, res) => {
    try {
        const [
            totalUsers,
            totalStudents,
            totalFaculty,
            totalAdmins,
            activeUsers,
            totalInstitutions,
            pendingInstitutions,
            approvedInstitutions,
            totalBranches,
            totalCourses,
            totalContent,
            totalDoubts,
            resolvedDoubts
        ] = await Promise.all([
            User.countDocuments(),
            User.countDocuments({ role: 'student' }),
            User.countDocuments({ role: 'faculty' }),
            User.countDocuments({ role: { $in: ['admin', 'super_admin', 'institute_admin'] } }),
            User.countDocuments({ isActive: true }),
            Institution.countDocuments(),
            Institution.countDocuments({ status: 'pending' }),
            Institution.countDocuments({ status: 'approved' }),
            Branch.countDocuments(),
            Course.countDocuments(),
            Content.countDocuments(),
            Doubt.countDocuments(),
            Doubt.countDocuments({ status: 'resolved' })
        ]);

        // Growth: new users in last 7 days vs previous 7 days
        const now = new Date();
        const sevenDaysAgo = new Date(now - 7 * 24 * 60 * 60 * 1000);
        const fourteenDaysAgo = new Date(now - 14 * 24 * 60 * 60 * 1000);

        const [recentUsers, previousUsers] = await Promise.all([
            User.countDocuments({ createdAt: { $gte: sevenDaysAgo } }),
            User.countDocuments({ createdAt: { $gte: fourteenDaysAgo, $lt: sevenDaysAgo } })
        ]);

        const userGrowth = previousUsers > 0
            ? Math.round(((recentUsers - previousUsers) / previousUsers) * 100)
            : recentUsers > 0 ? 100 : 0;

        res.json({
            success: true,
            data: {
                users: {
                    total: totalUsers,
                    students: totalStudents,
                    faculty: totalFaculty,
                    admins: totalAdmins,
                    active: activeUsers,
                    growth: userGrowth,
                    recentSignups: recentUsers
                },
                institutions: {
                    total: totalInstitutions,
                    pending: pendingInstitutions,
                    approved: approvedInstitutions,
                    rejected: totalInstitutions - pendingInstitutions - approvedInstitutions
                },
                content: {
                    branches: totalBranches,
                    courses: totalCourses,
                    totalContent,
                    totalDoubts,
                    resolvedDoubts,
                    resolutionRate: totalDoubts > 0 ? Math.round((resolvedDoubts / totalDoubts) * 100) : 0
                }
            }
        });
    } catch (error) {
        console.error('Admin stats error:', error);
        res.status(500).json({ success: false, message: 'Failed to get platform stats', error: error.message });
    }
});

// ─── List All Users (Paginated) ────────────────────────────────
router.get('/users', authenticate, attachUser, requireSuperAdmin, async (req, res) => {
    try {
        const {
            page = 1,
            limit = 20,
            role,
            search,
            status,
            sortBy = 'createdAt',
            order = 'desc'
        } = req.query;

        const filter = {};
        if (role) filter.role = role;
        if (status === 'active') filter.isActive = true;
        if (status === 'inactive') filter.isActive = false;
        if (search) {
            filter.$or = [
                { 'profile.name': { $regex: search, $options: 'i' } },
                { email: { $regex: search, $options: 'i' } }
            ];
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);
        const sortOrder = order === 'asc' ? 1 : -1;

        const [users, total] = await Promise.all([
            User.find(filter)
                .select('-__v -groqApiKey')
                .sort({ [sortBy]: sortOrder })
                .skip(skip)
                .limit(parseInt(limit))
                .lean(),
            User.countDocuments(filter)
        ]);

        res.json({
            success: true,
            data: {
                users,
                pagination: {
                    page: parseInt(page),
                    limit: parseInt(limit),
                    total,
                    totalPages: Math.ceil(total / parseInt(limit))
                }
            }
        });
    } catch (error) {
        console.error('List users error:', error);
        res.status(500).json({ success: false, message: 'Failed to list users', error: error.message });
    }
});

// ─── Change User Role ──────────────────────────────────────────
router.patch('/users/:id/role', authenticate, attachUser, requireSuperAdmin, async (req, res) => {
    try {
        const { role } = req.body;
        const validRoles = ['student', 'faculty', 'institute_admin', 'super_admin'];

        if (!validRoles.includes(role)) {
            return res.status(400).json({ success: false, message: `Invalid role. Must be one of: ${validRoles.join(', ')}` });
        }

        // Prevent demoting yourself
        if (req.params.id === req.dbUser._id.toString()) {
            return res.status(400).json({ success: false, message: 'Cannot change your own role' });
        }

        const user = await User.findById(req.params.id);
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        const oldRole = user.role;
        user.role = role;
        await user.save();

        // Notify user of role change
        const notification = await Notification.create({
            recipientId: user._id,
            type: 'role_changed',
            title: 'Role Updated',
            message: `Your role has been changed from "${oldRole}" to "${role}" by an administrator.`,
            metadata: { oldRole, newRole: role, changedBy: req.dbUser._id }
        });
        sendNotification(user._id, notification);

        res.json({
            success: true,
            message: `User role updated from "${oldRole}" to "${role}"`,
            data: { user: { id: user._id, email: user.email, role: user.role, profile: user.profile } }
        });
    } catch (error) {
        console.error('Change role error:', error);
        res.status(500).json({ success: false, message: 'Failed to change user role', error: error.message });
    }
});

// ─── Toggle User Active Status ─────────────────────────────────
router.patch('/users/:id/status', authenticate, attachUser, requireSuperAdmin, async (req, res) => {
    try {
        // Prevent deactivating yourself
        if (req.params.id === req.dbUser._id.toString()) {
            return res.status(400).json({ success: false, message: 'Cannot deactivate your own account' });
        }

        const user = await User.findById(req.params.id);
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        user.isActive = !user.isActive;
        await user.save();

        res.json({
            success: true,
            message: `User ${user.isActive ? 'activated' : 'deactivated'} successfully`,
            data: { user: { id: user._id, email: user.email, isActive: user.isActive } }
        });
    } catch (error) {
        console.error('Toggle status error:', error);
        res.status(500).json({ success: false, message: 'Failed to toggle user status', error: error.message });
    }
});

// ─── All Institutions (With Filters) ───────────────────────────
router.get('/institutions', authenticate, attachUser, requireSuperAdmin, async (req, res) => {
    try {
        const { status, search, type, page = 1, limit = 20 } = req.query;

        const filter = {};
        if (status) filter.status = status;
        if (type) filter.type = type;
        if (search) {
            filter.$or = [
                { name: { $regex: search, $options: 'i' } },
                { code: { $regex: search, $options: 'i' } }
            ];
        }

        const skip = (parseInt(page) - 1) * parseInt(limit);

        const [institutions, total] = await Promise.all([
            Institution.find(filter)
                .populate('createdBy', 'profile.name email')
                .populate('adminIds', 'profile.name email')
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(parseInt(limit))
                .lean(),
            Institution.countDocuments(filter)
        ]);

        res.json({
            success: true,
            data: {
                institutions,
                pagination: {
                    page: parseInt(page),
                    limit: parseInt(limit),
                    total,
                    totalPages: Math.ceil(total / parseInt(limit))
                }
            }
        });
    } catch (error) {
        console.error('List institutions error:', error);
        res.status(500).json({ success: false, message: 'Failed to list institutions', error: error.message });
    }
});

// ─── Invite Admin ──────────────────────────────────────────────
router.post('/invite', authenticate, attachUser, requireSuperAdmin, async (req, res) => {
    try {
        const { email, name, role = 'super_admin', institutionId } = req.body;

        if (!email || !name) {
            return res.status(400).json({ success: false, message: 'Email and name are required' });
        }

        if (!['super_admin', 'institute_admin'].includes(role)) {
            return res.status(400).json({ success: false, message: 'Can only invite admin roles' });
        }

        // If inviting institute_admin, require institution
        let institutionName = null;
        if (role === 'institute_admin') {
            if (!institutionId) {
                return res.status(400).json({ success: false, message: 'Institution is required when inviting an institute admin' });
            }
            const institution = await Institution.findById(institutionId);
            if (!institution) {
                return res.status(404).json({ success: false, message: 'Institution not found' });
            }
            institutionName = institution.name;
        }

        // Check if user already exists
        const existingUser = await User.findOne({ email });
        if (existingUser) {
            return res.status(409).json({ success: false, message: 'User with this email already exists' });
        }

        // Generate invite token
        const inviteToken = crypto.randomBytes(32).toString('hex');

        // Store invite in notification metadata
        const notification = await Notification.create({
            recipientId: req.dbUser._id,
            type: 'admin_invite',
            title: `Admin Invitation Sent`,
            message: role === 'institute_admin'
                ? `Invitation sent to ${email} as Institute Admin for "${institutionName}".`
                : `Invitation sent to ${email} for role "${role}".`,
            metadata: {
                invitedEmail: email,
                invitedName: name,
                invitedRole: role,
                inviteToken,
                institutionId: institutionId || null,
                institutionName: institutionName || null,
                expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
            }
        });

        const inviteLink = `${process.env.FRONTEND_URL || 'http://localhost:5173'}/admin/signup?token=${inviteToken}`;

        // Send email notification (via nodemailer if configured, otherwise just log)
        try {
            const { sendEmail } = await import('../services/email.service.js');
            await sendEmail({
                to: email,
                subject: role === 'institute_admin'
                    ? `You've been invited as Institute Admin for ${institutionName}`
                    : `You've been invited as ${role} on ETA-OTT`,
                html: `
                    <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto;">
                        <h2>Admin Invitation</h2>
                        <p>Hello <strong>${name}</strong>,</p>
                        <p>You have been invited by <strong>${req.dbUser.profile?.name || 'the platform administrator'}</strong> to join ETA-OTT as <strong>${role === 'institute_admin' ? `Institute Admin for "${institutionName}"` : 'Super Admin'}</strong>.</p>
                        <p style="margin: 24px 0;"><a href="${inviteLink}" style="background: #6366f1; color: white; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold;">Accept Invitation</a></p>
                        <p style="color: #888; font-size: 12px;">This link expires in 7 days.</p>
                    </div>
                `
            });
            console.log(`Invite email sent to ${email}`);
        } catch (emailErr) {
            console.log(`Email service not configured. Invite link: ${inviteLink}`);
        }

        res.json({
            success: true,
            message: `Invitation created for ${email}${institutionName ? ` (Institute Admin for ${institutionName})` : ''}`,
            data: {
                inviteToken,
                inviteLink,
                institutionName,
                expiresAt: notification.metadata.expiresAt
            }
        });
    } catch (error) {
        console.error('Invite admin error:', error);
        res.status(500).json({ success: false, message: 'Failed to create invitation', error: error.message });
    }
});

// ─── Validate Invite Token ─────────────────────────────────────
router.get('/validate-invite/:token', async (req, res) => {
    try {
        const notification = await Notification.findOne({
            type: 'admin_invite',
            'metadata.inviteToken': req.params.token
        });

        if (!notification) {
            return res.status(404).json({ success: false, message: 'Invalid invitation token' });
        }

        if (new Date() > new Date(notification.metadata.expiresAt)) {
            return res.status(410).json({ success: false, message: 'Invitation has expired' });
        }

        res.json({
            success: true,
            data: {
                email: notification.metadata.invitedEmail,
                name: notification.metadata.invitedName,
                role: notification.metadata.invitedRole,
                institutionId: notification.metadata.institutionId || null,
                institutionName: notification.metadata.institutionName || null
            }
        });
    } catch (error) {
        console.error('Validate invite error:', error);
        res.status(500).json({ success: false, message: 'Failed to validate invitation', error: error.message });
    }
});

export default router;
