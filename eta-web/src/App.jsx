import { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ThemeProvider } from './contexts/ThemeContext';
import { SocketProvider } from './contexts/SocketContext';
import Loader from './components/Loader';

// Lazy Loaded Pages
const LandingPage = lazy(() => import('./pages/LandingPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const SignupPage = lazy(() => import('./pages/SignupPage'));
const StudentDashboard = lazy(() => import('./pages/student/Dashboard'));
const FacultyDashboard = lazy(() => import('./pages/faculty/Dashboard'));
const ManageInstitution = lazy(() => import('./pages/faculty/ManageInstitution'));
const ManageCourseContent = lazy(() => import('./pages/faculty/ManageCourseContent'));
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard'));
const InstituteAdminDashboard = lazy(() => import('./pages/institute-admin/Dashboard'));
const BranchResources = lazy(() => import('./pages/student/BranchResources'));
const CourseResources = lazy(() => import('./pages/student/CourseResources'));
const AdminLoginPage = lazy(() => import('./pages/AdminLoginPage'));
const AdminSignupPage = lazy(() => import('./pages/AdminSignupPage'));

// Protected Route Component
function ProtectedRoute({ children, allowedRoles }) {
  const { user } = useAuth();

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/" replace />;
  }

  return children;
}

// Helper to check admin roles
const isSuperAdmin = (role) => ['admin', 'super_admin'].includes(role);
const isInstituteAdmin = (role) => role === 'institute_admin';
const isAdminRole = (role) => isSuperAdmin(role) || isInstituteAdmin(role);
const isFacultyLike = (role) => ['faculty'].includes(role);

// App Routes Component
function AppRoutes() {
  const { user } = useAuth();

  // Smart redirect for logged-in users
  const getHomeRedirect = () => {
    if (!user) return <LandingPage />;
    if (isSuperAdmin(user.role)) return <Navigate to="/admin/dashboard" replace />;
    if (isInstituteAdmin(user.role)) return <Navigate to="/institute-admin/dashboard" replace />;
    if (isFacultyLike(user.role)) return <Navigate to="/faculty/dashboard" replace />;
    return <Navigate to="/student/dashboard" replace />;
  };

  return (
    <Routes>
      {/* Public Routes */}
      <Route path="/" element={getHomeRedirect()} />
      <Route path="/login" element={user ? getHomeRedirect() : <LoginPage />} />
      <Route path="/signup" element={user ? getHomeRedirect() : <SignupPage />} />
      <Route path="/admin/login" element={
        user && isAdminRole(user.role) ? <Navigate to="/admin/dashboard" replace /> : <AdminLoginPage />
      } />
      <Route path="/admin/signup" element={
        user && isAdminRole(user.role) ? <Navigate to="/admin/dashboard" replace /> : <AdminSignupPage />
      } />

      {/* Protected Routes - Dashboard */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            {user?.role === 'student' && <Navigate to="/student/dashboard" replace />}
            {isFacultyLike(user?.role) && <Navigate to="/faculty/dashboard" replace />}
            {isSuperAdmin(user?.role) && <Navigate to="/admin/dashboard" replace />}
            {isInstituteAdmin(user?.role) && <Navigate to="/institute-admin/dashboard" replace />}
          </ProtectedRoute>
        }
      />

      {/* Admin Routes (Super Admin only) */}
      <Route
        path="/admin/dashboard"
        element={
          <ProtectedRoute allowedRoles={['admin', 'super_admin']}>
            <AdminDashboard />
          </ProtectedRoute>
        }
      />

      {/* Institute Admin Routes */}
      <Route
        path="/institute-admin/dashboard"
        element={
          <ProtectedRoute allowedRoles={['institute_admin']}>
            <InstituteAdminDashboard />
          </ProtectedRoute>
        }
      />

      {/* Student Routes */}
      <Route
        path="/student/dashboard"
        element={
          <ProtectedRoute allowedRoles={['student']}>
            <StudentDashboard />
          </ProtectedRoute>
        }
      />

      <Route
        path="/student/branch/:branchId"
        element={
          <ProtectedRoute allowedRoles={['student']}>
            <BranchResources />
          </ProtectedRoute>
        }
      />
      <Route
        path="/student/course/:courseId"
        element={
          <ProtectedRoute allowedRoles={['student']}>
            <CourseResources />
          </ProtectedRoute>
        }
      />
      <Route
        path="/courses"
        element={
          <ProtectedRoute allowedRoles={['student']}>
            <div>Student Courses Page</div>
          </ProtectedRoute>
        }
      />

      {/* Faculty Routes (also accessible by institute_admin) */}
      <Route
        path="/faculty/dashboard"
        element={
          <ProtectedRoute allowedRoles={['faculty', 'institute_admin']}>
            <FacultyDashboard />
          </ProtectedRoute>
        }
      />
      <Route
        path="/faculty/institutions/:institutionId"
        element={
          <ProtectedRoute allowedRoles={['faculty', 'institute_admin']}>
            <ManageInstitution />
          </ProtectedRoute>
        }
      />
      <Route
        path="/faculty/courses/:courseId/content"
        element={
          <ProtectedRoute allowedRoles={['faculty', 'institute_admin']}>
            <ManageCourseContent />
          </ProtectedRoute>
        }
      />
      <Route
        path="/institutions"
        element={
          <ProtectedRoute allowedRoles={['faculty', 'institute_admin']}>
            <div>Faculty Institutions Page</div>
          </ProtectedRoute>
        }
      />

      {/* Catch all */}
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SocketProvider>
          <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
            <div className="min-h-screen bg-background text-foreground">
              <Suspense fallback={<Loader />}>
                <AppRoutes />
              </Suspense>
              <Toaster
                position="top-right"
                toastOptions={{
                  duration: 3000,
                  style: {
                    background: 'hsl(var(--card))',
                    color: 'hsl(var(--card-foreground))',
                    border: '1px solid hsl(var(--border))'
                  }
                }}
              />
            </div>
          </Router>
        </SocketProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}

export default App;
