import Institution from '../models/Institution.model.js';

/**
 * Middleware: Verify that the current user (institute_admin) actually manages
 * the institution referenced in the request. Super admins bypass this check.
 * 
 * Looks for institutionId in: req.body.institutionId, req.params.institutionId, 
 * or falls back to the user's first managedInstitutionIds entry.
 * 
 * Sets req.institution on success for downstream handlers.
 */
export async function requireInstitutionOwnership(req, res, next) {
    try {
        // Super admins bypass ownership checks
        if (['admin', 'super_admin'].includes(req.dbUser.role)) {
            // If a specific institution is referenced, attach it
            const instId = req.body.institutionId || req.params.institutionId;
            if (instId) {
                const inst = await Institution.findById(instId);
                if (!inst) {
                    return res.status(404).json({ success: false, message: 'Institution not found' });
                }
                req.institution = inst;
            }
            return next();
        }

        // For institute_admin, enforce ownership
        const requestedInstId = req.body.institutionId || req.params.institutionId;

        // If no specific institution is requested, use their managed institution
        let institutionId;
        if (requestedInstId) {
            institutionId = requestedInstId;
        } else if (req.dbUser.managedInstitutionIds?.length > 0) {
            institutionId = req.dbUser.managedInstitutionIds[0].toString();
        } else {
            return res.status(403).json({
                success: false,
                message: 'You do not manage any institution'
            });
        }

        // Check if this user actually manages this institution
        const manages = req.dbUser.managedInstitutionIds?.some(
            id => id.toString() === institutionId.toString()
        );

        if (!manages) {
            return res.status(403).json({
                success: false,
                message: 'You do not have permission to manage this institution'
            });
        }

        // Attach the institution for downstream use
        const institution = await Institution.findById(institutionId);
        if (!institution) {
            return res.status(404).json({ success: false, message: 'Institution not found' });
        }

        req.institution = institution;
        next();
    } catch (error) {
        console.error('Institution ownership check error:', error);
        res.status(500).json({ success: false, message: 'Authorization check failed' });
    }
}

/**
 * Middleware: Verify that a branch belongs to the user's managed institution.
 * Looks for branchId in req.params.branchId or req.params.id.
 * Sets req.branch on success.
 */
export async function requireBranchOwnership(req, res, next) {
    try {
        const Branch = (await import('../models/Branch.model.js')).default;
        const branchId = req.params.branchId || req.params.id;

        if (!branchId) {
            return res.status(400).json({ success: false, message: 'Branch ID is required' });
        }

        const branch = await Branch.findById(branchId);
        if (!branch) {
            return res.status(404).json({ success: false, message: 'Branch not found' });
        }

        // Super admins bypass
        if (['admin', 'super_admin'].includes(req.dbUser.role)) {
            req.branch = branch;
            return next();
        }

        // Institute admin must manage the institution this branch belongs to
        const manages = req.dbUser.managedInstitutionIds?.some(
            id => id.toString() === branch.institutionId.toString()
        );

        if (!manages) {
            return res.status(403).json({
                success: false,
                message: 'This branch does not belong to your institution'
            });
        }

        req.branch = branch;
        next();
    } catch (error) {
        console.error('Branch ownership check error:', error);
        res.status(500).json({ success: false, message: 'Authorization check failed' });
    }
}
