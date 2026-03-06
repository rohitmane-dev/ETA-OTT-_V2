import { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import apiClient from '../../api/axios.config';
import {
    Building2, GitBranch, Users, BookOpen,
    LogOut, LayoutDashboard,
    Plus, Trash2, UserPlus, Edit2,
    Menu, X, RefreshCw
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import ThemeToggle from '../../components/ThemeToggle';
import NotificationButton from '../../components/NotificationButton';
import toast from 'react-hot-toast';

// ─── Overview Tab ─────────────────────────────────────────────────
function OverviewTab() {
    const [data, setData] = useState(null);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        apiClient.get('/institute-admin/my-institution')
            .then(r => { if (r.data.success) setData(r.data.data); })
            .catch(e => toast.error(e.response?.data?.message || 'Failed to load'))
            .finally(() => setLoading(false));
    }, []);

    if (loading) return <div className="flex justify-center p-12"><RefreshCw className="animate-spin" /></div>;
    if (!data) return <div className="text-center text-muted-foreground p-12">Failed to load institution data.</div>;

    const { institution, stats } = data;
    const statCards = [
        { label: 'Branches', value: stats.branches, color: '#6366f1' },
        { label: 'Faculty', value: stats.faculty, color: '#f59e0b' },
        { label: 'Students', value: stats.students, color: '#10b981' },
        { label: 'Courses', value: stats.courses, color: '#8b5cf6' },
    ];

    return (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="mb-8">
                <h3 className="text-2xl font-black tracking-tight mb-1">{institution.name}</h3>
                <p className="text-muted-foreground">
                    Status: <span className="text-green-500 font-medium">{institution.status}</span>
                    {institution.code && <> · Code: <span className="font-mono font-bold">{institution.code}</span></>}
                </p>
            </div>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {statCards.map(s => (
                    <div key={s.label} className="rounded-xl border bg-card p-5 text-center">
                        <div className="text-3xl font-black" style={{ color: s.color }}>{s.value}</div>
                        <div className="text-sm text-muted-foreground mt-1">{s.label}</div>
                    </div>
                ))}
            </div>
        </div>
    );
}

// ─── Branches Tab ─────────────────────────────────────────────────
function BranchesTab() {
    const [branches, setBranches] = useState([]);
    const [loading, setLoading] = useState(true);
    const [newName, setNewName] = useState('');
    const [newDesc, setNewDesc] = useState('');
    const [creating, setCreating] = useState(false);

    const load = useCallback(() => {
        setLoading(true);
        apiClient.get('/institute-admin/branches')
            .then(r => { if (r.data.success) setBranches(r.data.data.branches); })
            .catch(e => toast.error(e.response?.data?.message || 'Failed to load branches'))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => { load(); }, [load]);

    const create = async () => {
        if (!newName.trim()) return toast.error('Branch name is required');
        setCreating(true);
        try {
            const r = await apiClient.post('/institute-admin/branches', { name: newName, description: newDesc });
            if (r.data.success) { toast.success(r.data.message); setNewName(''); setNewDesc(''); load(); }
        } catch (e) {
            toast.error(e.response?.data?.message || 'Failed to create branch');
        } finally {
            setCreating(false);
        }
    };

    const remove = async (id, name) => {
        if (!confirm(`Delete branch "${name}"? This will remove all students from it.`)) return;
        try {
            const r = await apiClient.delete(`/institute-admin/branches/${id}`);
            if (r.data.success) { toast.success(r.data.message); load(); }
        } catch (e) {
            toast.error(e.response?.data?.message || 'Failed to delete branch');
        }
    };

    return (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <h3 className="text-2xl font-black tracking-tight mb-6">Branches / Departments</h3>

            <div className="rounded-xl border bg-card p-4 mb-6 flex flex-col sm:flex-row gap-3">
                <input className="flex-1 rounded-lg border bg-background px-3 py-2 text-sm" placeholder="Branch name (e.g. Computer Engineering)" value={newName} onChange={e => setNewName(e.target.value)} />
                <input className="flex-1 rounded-lg border bg-background px-3 py-2 text-sm" placeholder="Description (optional)" value={newDesc} onChange={e => setNewDesc(e.target.value)} />
                <button onClick={create} disabled={creating} className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:opacity-90 transition disabled:opacity-50">
                    {creating ? <RefreshCw size={16} className="animate-spin" /> : <Plus size={16} />} Create Branch
                </button>
            </div>

            {loading ? <div className="flex justify-center p-8"><RefreshCw className="animate-spin" /></div> : (
                <div className="space-y-3">
                    {branches.length === 0 && <p className="text-center text-muted-foreground py-8">No branches yet. Create your first branch above.</p>}
                    {branches.map(b => (
                        <div key={b._id} className="rounded-xl border bg-card p-4 flex items-center justify-between">
                            <div>
                                <div className="font-bold">{b.name}</div>
                                <div className="text-xs text-muted-foreground">
                                    {b.enrolledStudents?.length || 0} students · {b.facultyIds?.length || 0} faculty
                                    {b.description && <> · {b.description}</>}
                                </div>
                            </div>
                            <button onClick={() => remove(b._id, b.name)} className="text-red-500 hover:bg-red-500/10 rounded-lg p-2 transition">
                                <Trash2 size={16} />
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

// ─── Faculty Tab ──────────────────────────────────────────────────
function FacultyTab() {
    const [faculty, setFaculty] = useState([]);
    const [branches, setBranches] = useState([]);
    const [loading, setLoading] = useState(true);
    const [email, setEmail] = useState('');

    const load = useCallback(() => {
        setLoading(true);
        Promise.all([
            apiClient.get('/institute-admin/faculty'),
            apiClient.get('/institute-admin/branches')
        ]).then(([fRes, bRes]) => {
            if (fRes.data.success) setFaculty(fRes.data.data.faculty);
            if (bRes.data.success) setBranches(bRes.data.data.branches);
        })
            .catch(e => toast.error(e.response?.data?.message || 'Failed to load'))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => { load(); }, [load]);

    const addFaculty = async () => {
        if (!email.trim()) return toast.error('Email is required');
        try {
            const r = await apiClient.post('/institute-admin/faculty', { email });
            if (r.data.success) { toast.success(r.data.message); setEmail(''); load(); }
        } catch (e) {
            toast.error(e.response?.data?.message || 'Failed to add faculty');
        }
    };

    const assignBranch = async (facultyId, branchId) => {
        try {
            const r = await apiClient.post(`/institute-admin/faculty/${facultyId}/assign-branch`, { branchId });
            if (r.data.success) { toast.success(r.data.message); load(); }
        } catch (e) {
            toast.error(e.response?.data?.message || 'Failed to assign');
        }
    };

    const removeFaculty = async (id) => {
        if (!confirm('Remove this faculty member from your institution?')) return;
        try {
            const r = await apiClient.delete(`/institute-admin/faculty/${id}`);
            if (r.data.success) { toast.success(r.data.message); load(); }
        } catch (e) {
            toast.error(e.response?.data?.message || 'Failed to remove');
        }
    };

    return (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <h3 className="text-2xl font-black tracking-tight mb-6">Faculty Management</h3>

            <div className="rounded-xl border bg-card p-4 mb-6 flex flex-col sm:flex-row gap-3">
                <input className="flex-1 rounded-lg border bg-background px-3 py-2 text-sm" placeholder="Faculty email address" value={email} onChange={e => setEmail(e.target.value)} />
                <button onClick={addFaculty} className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:opacity-90 transition">
                    <UserPlus size={16} /> Add Faculty
                </button>
            </div>

            {loading ? <div className="flex justify-center p-8"><RefreshCw className="animate-spin" /></div> : (
                <div className="space-y-3">
                    {faculty.length === 0 && <p className="text-center text-muted-foreground py-8">No faculty members yet.</p>}
                    {faculty.map(f => (
                        <div key={f._id} className="rounded-xl border bg-card p-4">
                            <div className="flex items-center justify-between mb-3">
                                <div>
                                    <div className="font-bold">{f.profile?.name || 'Unnamed'}</div>
                                    <div className="text-xs text-muted-foreground">{f.email}</div>
                                </div>
                                <button onClick={() => removeFaculty(f._id)} className="text-red-500 hover:bg-red-500/10 rounded-lg p-2 transition" title="Remove from institution">
                                    <Trash2 size={16} />
                                </button>
                            </div>
                            <div className="flex flex-wrap gap-2 items-center">
                                <span className="text-xs text-muted-foreground">Branches:</span>
                                {f.branches?.map(b => (
                                    <span key={b._id} className="text-xs bg-primary/10 text-primary rounded-full px-2 py-0.5">{b.name}</span>
                                ))}
                                <select
                                    className="text-xs rounded-lg border bg-background px-2 py-1"
                                    defaultValue=""
                                    onChange={e => { if (e.target.value) assignBranch(f._id, e.target.value); e.target.value = ''; }}
                                >
                                    <option value="">+ Assign branch…</option>
                                    {branches.filter(b => !f.branches?.some(fb => fb._id.toString() === b._id)).map(b => (
                                        <option key={b._id} value={b._id}>{b.name}</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

// ─── Courses / Subjects Tab ───────────────────────────────────────
function CoursesTab() {
    const [courses, setCourses] = useState([]);
    const [faculty, setFaculty] = useState([]);
    const [branches, setBranches] = useState([]);
    const [loading, setLoading] = useState(true);
    const [showCreate, setShowCreate] = useState(false);
    const [newCourse, setNewCourse] = useState({ name: '', code: '', description: '', branchIds: [] });
    const [creating, setCreating] = useState(false);

    const load = useCallback(() => {
        setLoading(true);
        Promise.all([
            apiClient.get('/institute-admin/courses'),
            apiClient.get('/institute-admin/faculty'),
            apiClient.get('/institute-admin/branches')
        ]).then(([cRes, fRes, bRes]) => {
            if (cRes.data.success) setCourses(cRes.data.data.courses);
            if (fRes.data.success) setFaculty(fRes.data.data.faculty);
            if (bRes.data.success) setBranches(bRes.data.data.branches);
        })
            .catch(e => toast.error(e.response?.data?.message || 'Failed to load'))
            .finally(() => setLoading(false));
    }, []);

    useEffect(() => { load(); }, [load]);

    const createCourse = async () => {
        if (!newCourse.name.trim()) return toast.error('Course name is required');
        if (newCourse.branchIds.length === 0) return toast.error('Please select at least one branch');
        setCreating(true);
        try {
            const r = await apiClient.post('/institute-admin/courses', newCourse);
            if (r.data.success) {
                toast.success(r.data.message || 'Course created!');
                setNewCourse({ name: '', code: '', description: '', branchIds: [] });
                setShowCreate(false);
                load();
            }
        } catch (e) {
            toast.error(e.response?.data?.message || 'Failed to create course');
        } finally {
            setCreating(false);
        }
    };

    const deleteCourse = async (id, name) => {
        if (!confirm(`Delete course "${name}"?`)) return;
        try {
            const r = await apiClient.delete(`/institute-admin/courses/${id}`);
            if (r.data.success) { toast.success(r.data.message); load(); }
        } catch (e) {
            toast.error(e.response?.data?.message || 'Failed to delete');
        }
    };

    const assignFaculty = async (courseId, facultyId) => {
        try {
            const r = await apiClient.post(`/institute-admin/courses/${courseId}/assign-faculty`, { facultyId });
            if (r.data.success) { toast.success(r.data.message); load(); }
        } catch (e) {
            toast.error(e.response?.data?.message || 'Failed to assign');
        }
    };

    const removeFacultyFromCourse = async (courseId, facultyId) => {
        try {
            const r = await apiClient.delete(`/institute-admin/courses/${courseId}/remove-faculty`, { data: { facultyId } });
            if (r.data.success) { toast.success(r.data.message); load(); }
        } catch (e) {
            toast.error(e.response?.data?.message || 'Failed to remove');
        }
    };

    const toggleBranch = (branchId) => {
        setNewCourse(prev => ({
            ...prev,
            branchIds: prev.branchIds.includes(branchId)
                ? prev.branchIds.filter(id => id !== branchId)
                : [...prev.branchIds, branchId]
        }));
    };

    return (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="flex items-center justify-between mb-6">
                <h3 className="text-2xl font-black tracking-tight">Courses / Subjects</h3>
                <button onClick={() => setShowCreate(!showCreate)} className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:opacity-90 transition">
                    <Plus size={16} /> Create Course
                </button>
            </div>

            {/* Create Course Form */}
            <AnimatePresence>
                {showCreate && (
                    <motion.div
                        initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                        className="rounded-xl border bg-card p-5 mb-6 overflow-hidden"
                    >
                        <h4 className="font-bold mb-4">New Course / Subject</h4>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
                            <input className="rounded-lg border bg-background px-3 py-2 text-sm" placeholder="Course name (e.g. Data Structures)" value={newCourse.name} onChange={e => setNewCourse(p => ({ ...p, name: e.target.value }))} />
                            <input className="rounded-lg border bg-background px-3 py-2 text-sm" placeholder="Course code (e.g. CS201)" value={newCourse.code} onChange={e => setNewCourse(p => ({ ...p, code: e.target.value }))} />
                        </div>
                        <input className="w-full rounded-lg border bg-background px-3 py-2 text-sm mb-4" placeholder="Description (optional)" value={newCourse.description} onChange={e => setNewCourse(p => ({ ...p, description: e.target.value }))} />
                        <div className="mb-4">
                            <label className="block text-xs font-bold text-muted-foreground mb-2">Assign to branches:</label>
                            <div className="flex flex-wrap gap-2">
                                {branches.map(b => (
                                    <button key={b._id} onClick={() => toggleBranch(b._id)}
                                        className={`text-xs rounded-full px-3 py-1 transition ${newCourse.branchIds.includes(b._id) ? 'bg-primary text-primary-foreground' : 'bg-secondary text-muted-foreground hover:bg-accent'}`}>
                                        {b.name}
                                    </button>
                                ))}
                            </div>
                        </div>
                        <div className="flex justify-end gap-2">
                            <button onClick={() => setShowCreate(false)} className="px-4 py-2 rounded-lg text-sm text-muted-foreground hover:bg-accent transition">Cancel</button>
                            <button onClick={createCourse} disabled={creating} className="inline-flex items-center gap-2 rounded-lg bg-primary text-primary-foreground px-4 py-2 text-sm font-medium hover:opacity-90 transition disabled:opacity-50">
                                {creating ? <RefreshCw size={14} className="animate-spin" /> : <Plus size={14} />} Create
                            </button>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {loading ? <div className="flex justify-center p-8"><RefreshCw className="animate-spin" /></div> : (
                <div className="space-y-3">
                    {courses.length === 0 && <p className="text-center text-muted-foreground py-8">No courses yet. Create your first course above.</p>}
                    {courses.map(c => (
                        <div key={c._id} className="rounded-xl border bg-card p-4">
                            <div className="flex items-center justify-between mb-2">
                                <div>
                                    <div className="font-bold">{c.name}</div>
                                    <div className="text-xs text-muted-foreground">
                                        {c.code && <span className="font-mono mr-2">{c.code}</span>}
                                        Branches: {c.branchIds?.map(b => b.name || b).join(', ') || 'None'}
                                    </div>
                                </div>
                                <button onClick={() => deleteCourse(c._id, c.name)} className="text-red-500 hover:bg-red-500/10 rounded-lg p-2 transition">
                                    <Trash2 size={16} />
                                </button>
                            </div>
                            <div className="flex flex-wrap gap-2 items-center mt-2">
                                <span className="text-xs text-muted-foreground">Faculty:</span>
                                {c.facultyIds?.map(f => (
                                    <span key={f._id} className="text-xs bg-amber-500/10 text-amber-600 rounded-full px-2 py-0.5 inline-flex items-center gap-1">
                                        {f.profile?.name || f.email}
                                        <button onClick={() => removeFacultyFromCourse(c._id, f._id)} className="hover:text-red-500 ml-1">×</button>
                                    </span>
                                ))}
                                <select
                                    className="text-xs rounded-lg border bg-background px-2 py-1"
                                    defaultValue=""
                                    onChange={e => { if (e.target.value) assignFaculty(c._id, e.target.value); e.target.value = ''; }}
                                >
                                    <option value="">+ Assign faculty…</option>
                                    {faculty.filter(f => !c.facultyIds?.some(cf => cf._id === f._id)).map(f => (
                                        <option key={f._id} value={f._id}>{f.profile?.name} ({f.email})</option>
                                    ))}
                                </select>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}

// ─── Main Dashboard ───────────────────────────────────────────────
export default function InstituteAdminDashboard() {
    const { user, logout } = useAuth();
    const [activeTab, setActiveTab] = useState('overview');
    const [sidebarOpen, setSidebarOpen] = useState(true);

    const menuItems = [
        { id: 'overview', label: 'Overview', icon: LayoutDashboard },
        { id: 'branches', label: 'Branches', icon: GitBranch },
        { id: 'faculty', label: 'Faculty', icon: Users },
        { id: 'courses', label: 'Courses', icon: BookOpen },
    ];

    const renderContent = () => {
        switch (activeTab) {
            case 'overview': return <OverviewTab />;
            case 'branches': return <BranchesTab />;
            case 'faculty': return <FacultyTab />;
            case 'courses': return <CoursesTab />;
            default: return null;
        }
    };

    return (
        <div className="flex h-screen bg-background">
            {/* Sidebar */}
            <AnimatePresence>
                {sidebarOpen && (
                    <motion.aside
                        initial={{ x: -280 }} animate={{ x: 0 }} exit={{ x: -280 }}
                        className="w-64 border-r bg-card flex flex-col z-30"
                    >
                        <div className="p-4 border-b">
                            <div className="flex items-center gap-2">
                                <Building2 className="text-primary" size={24} />
                                <span className="font-black text-lg tracking-tight">Institute Admin</span>
                            </div>
                        </div>
                        <nav className="flex-1 p-3 space-y-1">
                            {menuItems.map(item => {
                                const Icon = item.icon;
                                const active = activeTab === item.id;
                                return (
                                    <button key={item.id} onClick={() => setActiveTab(item.id)}
                                        className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all ${active ? 'bg-primary text-primary-foreground shadow-lg' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                                            }`}>
                                        <Icon size={18} /> {item.label}
                                    </button>
                                );
                            })}
                        </nav>
                        <div className="p-4 border-t space-y-2">
                            <div className="flex items-center gap-2 px-3 py-1">
                                <div className="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold text-sm">
                                    {user?.profile?.name?.[0]?.toUpperCase() || '?'}
                                </div>
                                <div className="flex-1 min-w-0">
                                    <div className="text-sm font-medium truncate">{user?.profile?.name}</div>
                                    <div className="text-xs text-muted-foreground truncate">{user?.email}</div>
                                </div>
                            </div>
                            <button onClick={logout} className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-red-500 hover:bg-red-500/10 transition">
                                <LogOut size={16} /> Logout
                            </button>
                        </div>
                    </motion.aside>
                )}
            </AnimatePresence>

            {/* Main Content */}
            <div className="flex-1 flex flex-col overflow-hidden">
                <header className="h-14 border-b bg-card/80 backdrop-blur flex items-center justify-between px-4">
                    <button onClick={() => setSidebarOpen(!sidebarOpen)} className="p-2 rounded-lg hover:bg-accent transition">
                        {sidebarOpen ? <X size={18} /> : <Menu size={18} />}
                    </button>
                    <div className="flex items-center gap-2">
                        <NotificationButton />
                        <ThemeToggle />
                    </div>
                </header>
                <main className="flex-1 overflow-auto p-6">
                    {renderContent()}
                </main>
            </div>
        </div>
    );
}
