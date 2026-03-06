import { useState, useEffect, useCallback } from 'react';
import {
    Users, Search, ChevronLeft, ChevronRight,
    ShieldCheck, GraduationCap, BookOpen, Building2,
    MoreVertical, UserCheck, UserX, RefreshCw, X
} from 'lucide-react';
import apiClient from '../../api/axios.config';
import toast from 'react-hot-toast';
import { motion, AnimatePresence } from 'framer-motion';

const ROLE_CONFIG = {
    student: { label: 'Student', icon: GraduationCap, color: 'text-blue-500', bg: 'bg-blue-500/10' },
    faculty: { label: 'Faculty', icon: BookOpen, color: 'text-purple-500', bg: 'bg-purple-500/10' },
    institute_admin: { label: 'Institute Admin', icon: Building2, color: 'text-amber-500', bg: 'bg-amber-500/10' },
    admin: { label: 'Admin', icon: ShieldCheck, color: 'text-primary', bg: 'bg-primary/10' },
    super_admin: { label: 'Super Admin', icon: ShieldCheck, color: 'text-red-500', bg: 'bg-red-500/10' }
};

export default function AdminUserManager() {
    const [users, setUsers] = useState([]);
    const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [roleFilter, setRoleFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [actionMenuUser, setActionMenuUser] = useState(null);

    const fetchUsers = useCallback(async (page = 1) => {
        setLoading(true);
        try {
            const params = new URLSearchParams({ page, limit: 15 });
            if (search) params.set('search', search);
            if (roleFilter) params.set('role', roleFilter);
            if (statusFilter) params.set('status', statusFilter);

            const response = await apiClient.get(`/admin/users?${params}`);
            setUsers(response.data.data.users);
            setPagination(response.data.data.pagination);
        } catch (error) {
            console.error('Fetch users error:', error);
            toast.error('Failed to load users');
        } finally {
            setLoading(false);
        }
    }, [search, roleFilter, statusFilter]);

    useEffect(() => {
        const debounce = setTimeout(() => fetchUsers(), 300);
        return () => clearTimeout(debounce);
    }, [fetchUsers]);

    const handleRoleChange = async (userId, newRole) => {
        try {
            await apiClient.patch(`/admin/users/${userId}/role`, { role: newRole });
            toast.success('Role updated');
            setActionMenuUser(null);
            fetchUsers(pagination.page);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to change role');
        }
    };

    const handleToggleStatus = async (userId) => {
        try {
            await apiClient.patch(`/admin/users/${userId}/status`);
            toast.success('Status toggled');
            setActionMenuUser(null);
            fetchUsers(pagination.page);
        } catch (error) {
            toast.error(error.response?.data?.message || 'Failed to toggle status');
        }
    };

    return (
        <div className="space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {/* Filters Bar */}
            <div className="flex flex-col lg:flex-row gap-4 items-start lg:items-center justify-between">
                <div className="flex flex-wrap gap-3 items-center">
                    <div className="relative">
                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                        <input
                            type="text"
                            placeholder="Search users..."
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            className="bg-secondary/50 border-none rounded-xl pl-10 pr-4 py-2.5 text-sm focus:ring-2 focus:ring-primary/20 w-64"
                        />
                    </div>
                    <select
                        value={roleFilter}
                        onChange={(e) => setRoleFilter(e.target.value)}
                        className="bg-secondary/50 border-none rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-primary/20"
                    >
                        <option value="">All Roles</option>
                        <option value="student">Student</option>
                        <option value="faculty">Faculty</option>
                        <option value="institute_admin">Institute Admin</option>
                        <option value="super_admin">Super Admin</option>
                    </select>
                    <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        className="bg-secondary/50 border-none rounded-xl px-4 py-2.5 text-sm focus:ring-2 focus:ring-primary/20"
                    >
                        <option value="">All Status</option>
                        <option value="active">Active</option>
                        <option value="inactive">Inactive</option>
                    </select>
                </div>
                <div className="flex items-center gap-3">
                    <span className="text-xs text-muted-foreground font-bold">
                        {pagination.total} users
                    </span>
                    <button
                        onClick={() => fetchUsers(pagination.page)}
                        className="p-2 rounded-xl hover:bg-secondary transition-colors"
                        disabled={loading}
                    >
                        <RefreshCw className={`w-4 h-4 text-muted-foreground ${loading ? 'animate-spin' : ''}`} />
                    </button>
                </div>
            </div>

            {/* Users Table */}
            <div className="card border-border overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full">
                        <thead>
                            <tr className="border-b border-border bg-secondary/30">
                                <th className="text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground px-6 py-4">User</th>
                                <th className="text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground px-6 py-4">Role</th>
                                <th className="text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground px-6 py-4">Status</th>
                                <th className="text-left text-[10px] font-black uppercase tracking-widest text-muted-foreground px-6 py-4">Joined</th>
                                <th className="text-right text-[10px] font-black uppercase tracking-widest text-muted-foreground px-6 py-4">Actions</th>
                            </tr>
                        </thead>
                        <tbody>
                            {loading ? (
                                [...Array(5)].map((_, i) => (
                                    <tr key={i} className="border-b border-border/50">
                                        <td colSpan={5} className="px-6 py-5">
                                            <div className="h-4 bg-muted/20 rounded animate-pulse" />
                                        </td>
                                    </tr>
                                ))
                            ) : users.length === 0 ? (
                                <tr>
                                    <td colSpan={5} className="text-center py-16 text-muted-foreground">
                                        <Users className="w-12 h-12 mx-auto mb-3 opacity-10" />
                                        <p className="font-bold">No users found</p>
                                    </td>
                                </tr>
                            ) : users.map((user) => {
                                const roleConf = ROLE_CONFIG[user.role] || ROLE_CONFIG.student;
                                const RoleIcon = roleConf.icon;
                                return (
                                    <tr key={user._id} className="border-b border-border/50 hover:bg-secondary/20 transition-colors">
                                        <td className="px-6 py-4">
                                            <div className="flex items-center gap-3">
                                                <div className="w-9 h-9 rounded-full bg-secondary flex items-center justify-center font-bold text-sm text-primary flex-shrink-0">
                                                    {user.profile?.name?.[0]?.toUpperCase() || '?'}
                                                </div>
                                                <div>
                                                    <p className="font-bold text-sm">{user.profile?.name || 'Unnamed'}</p>
                                                    <p className="text-xs text-muted-foreground">{user.email}</p>
                                                </div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${roleConf.bg} ${roleConf.color}`}>
                                                <RoleIcon className="w-3 h-3" />
                                                {roleConf.label}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className={`inline-flex items-center gap-1.5 text-xs font-bold ${user.isActive !== false ? 'text-emerald-500' : 'text-red-500'}`}>
                                                <span className={`w-1.5 h-1.5 rounded-full ${user.isActive !== false ? 'bg-emerald-500' : 'bg-red-500'}`} />
                                                {user.isActive !== false ? 'Active' : 'Inactive'}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 text-xs text-muted-foreground">
                                            {new Date(user.createdAt).toLocaleDateString()}
                                        </td>
                                        <td className="px-6 py-4 text-right relative">
                                            <button
                                                onClick={() => setActionMenuUser(actionMenuUser === user._id ? null : user._id)}
                                                className="p-2 rounded-xl hover:bg-secondary transition-colors"
                                            >
                                                <MoreVertical className="w-4 h-4 text-muted-foreground" />
                                            </button>

                                            <AnimatePresence>
                                                {actionMenuUser === user._id && (
                                                    <motion.div
                                                        initial={{ opacity: 0, scale: 0.95 }}
                                                        animate={{ opacity: 1, scale: 1 }}
                                                        exit={{ opacity: 0, scale: 0.95 }}
                                                        className="absolute right-6 top-12 z-50 bg-card border border-border rounded-2xl shadow-2xl p-3 min-w-[200px]"
                                                    >
                                                        <div className="flex justify-between items-center mb-2 px-2">
                                                            <p className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">Change Role</p>
                                                            <button onClick={() => setActionMenuUser(null)}>
                                                                <X className="w-3 h-3 text-muted-foreground" />
                                                            </button>
                                                        </div>
                                                        {['student', 'faculty', 'institute_admin', 'super_admin'].map(r => {
                                                            const rc = ROLE_CONFIG[r];
                                                            const Icon = rc.icon;
                                                            return (
                                                                <button
                                                                    key={r}
                                                                    onClick={() => handleRoleChange(user._id, r)}
                                                                    disabled={user.role === r}
                                                                    className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold transition-all ${user.role === r ? 'bg-primary/10 text-primary' : 'hover:bg-secondary text-muted-foreground hover:text-foreground'
                                                                        }`}
                                                                >
                                                                    <Icon className="w-3.5 h-3.5" />
                                                                    {rc.label}
                                                                    {user.role === r && <span className="ml-auto text-[10px]">Current</span>}
                                                                </button>
                                                            );
                                                        })}
                                                        <div className="border-t border-border mt-2 pt-2">
                                                            <button
                                                                onClick={() => handleToggleStatus(user._id)}
                                                                className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold transition-all ${user.isActive !== false
                                                                        ? 'text-red-500 hover:bg-red-500/10'
                                                                        : 'text-emerald-500 hover:bg-emerald-500/10'
                                                                    }`}
                                                            >
                                                                {user.isActive !== false ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                                                                {user.isActive !== false ? 'Deactivate' : 'Activate'}
                                                            </button>
                                                        </div>
                                                    </motion.div>
                                                )}
                                            </AnimatePresence>
                                        </td>
                                    </tr>
                                );
                            })}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                {pagination.totalPages > 1 && (
                    <div className="flex items-center justify-between px-6 py-4 border-t border-border bg-secondary/10">
                        <p className="text-xs text-muted-foreground">
                            Page {pagination.page} of {pagination.totalPages}
                        </p>
                        <div className="flex gap-2">
                            <button
                                onClick={() => fetchUsers(pagination.page - 1)}
                                disabled={pagination.page <= 1}
                                className="p-2 rounded-xl hover:bg-secondary disabled:opacity-30 transition-all"
                            >
                                <ChevronLeft className="w-4 h-4" />
                            </button>
                            <button
                                onClick={() => fetchUsers(pagination.page + 1)}
                                disabled={pagination.page >= pagination.totalPages}
                                className="p-2 rounded-xl hover:bg-secondary disabled:opacity-30 transition-all"
                            >
                                <ChevronRight className="w-4 h-4" />
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
