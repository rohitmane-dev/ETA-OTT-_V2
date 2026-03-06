/**
 * Migration Script: Rename 'admin' role to 'super_admin'
 * 
 * Run: node backend/scripts/migrate-roles.js
 * 
 * This script updates all existing users with role 'admin' to 'super_admin'
 * to align with the new hierarchical role system.
 */

import dotenv from "dotenv";
import path from "path";

dotenv.config({ path: path.resolve("../.env") });


import mongoose from 'mongoose';

const MONGODB_URI = process.env.MONGODB_URI;

async function migrate() {
    try {
        console.log('🔌 Connecting to MongoDB...');
        await mongoose.connect(MONGODB_URI);
        console.log('✅ Connected to MongoDB');

        const db = mongoose.connection.db;
        const usersCollection = db.collection('users');

        // Count existing admin users
        const adminCount = await usersCollection.countDocuments({ role: 'admin' });
        console.log(`📊 Found ${adminCount} users with role 'admin'`);

        if (adminCount === 0) {
            console.log('✨ No migration needed — no users with "admin" role found.');
            console.log('   (They may have already been migrated to "super_admin")');
        } else {
            // Rename admin → super_admin
            const result = await usersCollection.updateMany(
                { role: 'admin' },
                { $set: { role: 'super_admin' } }
            );
            console.log(`✅ Migrated ${result.modifiedCount} users from "admin" → "super_admin"`);
        }

        // Summary
        const roleCounts = await usersCollection.aggregate([
            { $group: { _id: '$role', count: { $sum: 1 } } },
            { $sort: { count: -1 } }
        ]).toArray();

        console.log('\n📊 Current role distribution:');
        roleCounts.forEach(r => console.log(`   ${r._id}: ${r.count}`));

    } catch (error) {
        console.error('❌ Migration failed:', error);
        process.exit(1);
    } finally {
        await mongoose.disconnect();
        console.log('\n🔌 Disconnected from MongoDB');
    }
}

migrate();
