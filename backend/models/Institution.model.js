import mongoose from 'mongoose';
import { nanoid } from 'nanoid';

const institutionSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true
    },
    code: {
        type: String,
        unique: true,
        sparse: true,
        uppercase: true,
        trim: true
    },
    type: {
        type: String,
        enum: ['university', 'college', 'school', 'coaching', 'other'],
        default: 'other'
    },
    createdBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    facultyAccessKey: {
        type: String,
        unique: true,
        default: () => `FAC-${nanoid(10).toUpperCase()}`
    },
    adminIds: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }],
    facultyIds: [{
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User'
    }],
    metadata: {
        description: {
            type: String,
            default: ''
        },
        logo: {
            type: String,
            default: null
        },
        website: {
            type: String,
            default: null
        },
        address: {
            type: String,
            default: ''
        }
    },
    stats: {
        totalBranches: {
            type: Number,
            default: 0
        },
        totalStudents: {
            type: Number,
            default: 0
        },
        totalCourses: {
            type: Number,
            default: 0
        }
    },
    isActive: {
        type: Boolean,
        default: true
    },
    status: {
        type: String,
        enum: ['pending', 'approved', 'rejected'],
        default: 'pending'
    },
    verificationDetails: {
        documents: [{ type: String }],
        notes: { type: String, default: '' },
        reviewedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: 'User',
            default: null
        },
        reviewedAt: { type: Date, default: null }
    }
}, {
    timestamps: true
});

// Indexes
institutionSchema.index({ createdBy: 1 });
institutionSchema.index({ name: 'text' });

const Institution = mongoose.model('Institution', institutionSchema);

export default Institution;
