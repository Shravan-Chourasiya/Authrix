import React, { Suspense, lazy } from 'react';
import {
  createBrowserRouter,
  RouterProvider,
  Outlet,
  Navigate,
  useLocation,
} from 'react-router-dom';
import { AuthProvider } from '@/contexts/AuthContext.provider';
import { ProtectedRoute, PublicRoute } from '@/utils/routesProtection';
import { Spinner } from '@/components/ui/Spinner';
import Layout from '@/components/Layout/Layout';
import { AuthenticatedLayout } from '@/components/Layout/AuthenticatedLayout';
import { AdminLayout } from '@/components/Layout/AdminLayout';

// ---------------------------------------------------------------------------
// Public / marketing
// ---------------------------------------------------------------------------
const Home = lazy(() => import('@/pages/Home'));
const Features = lazy(() => import('@/pages/Business/Features'));
const Pricing = lazy(() => import('@/pages/Business/Pricing'));
const Docs = lazy(() => import('@/pages/Business/Docs'));
const About = lazy(() => import('@/pages/Utility/About'));
const Contact = lazy(() => import('@/pages/Utility/Contact'));
const Legal = lazy(() => import('@/pages/Utility/Legal'));
const BlogIndex = lazy(() => import('@/pages/Blog/BlogIndex'));
const BlogPost = lazy(() => import('@/pages/Blog/BlogPost'));
const NotFound = lazy(() => import('@/pages/NotFound'));

// ---------------------------------------------------------------------------
// Authentication
// ---------------------------------------------------------------------------
const Login = lazy(() => import('@/pages/Authentication/Login'));
const Signup = lazy(() => import('@/pages/Authentication/Signup'));
const VerifyEmail = lazy(() => import('@/pages/Authentication/VerifyEmail'));
const TwoFA = lazy(() => import('@/pages/Authentication/TwoFA'));
const ForgotPassword = lazy(() => import('@/pages/Authentication/ForgotPassword'));
const ResetPassword = lazy(() => import('@/pages/Authentication/ResetPassword'));

// ---------------------------------------------------------------------------
// Authenticated application
// ---------------------------------------------------------------------------
const Dashboard = lazy(() => import('@/pages/Authenticated/Dashboard'));
const Keys = lazy(() => import('@/pages/Authenticated/Keys'));
const KeyDetail = lazy(() => import('@/pages/Authenticated/KeyDetail'));
const Usage = lazy(() => import('@/pages/Authenticated/Usage'));
const Profile = lazy(() => import('@/pages/Authentication/Profile'));
const ProfileForm = lazy(() => import('@/pages/Authentication/ProfileForm'));
const SettingsAccount = lazy(() => import('@/pages/Authenticated/SettingsAccount'));
const SettingsSecurity = lazy(() => import('@/pages/Authenticated/SettingsSecurity'));
const SettingsBilling = lazy(() => import('@/pages/Authenticated/SettingsBilling'));
const SettingsDanger = lazy(() => import('@/pages/Authenticated/SettingsDanger'));
const Checkout = lazy(() => import('@/pages/Business/Checkout'));
const PaymentSuccess = lazy(() => import('@/pages/Business/PaymentSuccess'));

// ---------------------------------------------------------------------------
// Site administration
// ---------------------------------------------------------------------------
const AdminUsers = lazy(() => import('@/pages/Admin/Users'));
const AdminUserDetail = lazy(() => import('@/pages/Admin/UserDetail'));
const AdminKeys = lazy(() => import('@/pages/Admin/Keys'));
const AdminSubscriptions = lazy(() => import('@/pages/Admin/Subscriptions'));
const AdminMetrics = lazy(() => import('@/pages/Admin/Metrics'));
const AdminAuditLogs = lazy(() => import('@/pages/Admin/AuditLogs'));
const AdminSecurityEvents = lazy(() => import('@/pages/Admin/SecurityEvents'));

const LayoutWrapper = () => {
  const location = useLocation();

  React.useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  return (
    <Suspense
      fallback={
        <div className="flex h-screen items-center justify-center">
          <Spinner />
        </div>
      }
    >
      <Outlet />
    </Suspense>
  );
};

/** Marketing shell: navbar + footer, readable whether or not you are signed in. */
const PublicLayout = () => (
  <Layout>
    <Outlet />
  </Layout>
);

const AuthShell = () => (
  <Layout>
    <Outlet />
  </Layout>
);

const AuthenticatedShell = () => (
  <AuthenticatedLayout>
    <Outlet />
  </AuthenticatedLayout>
);

const AdminShell = () => (
  <AdminLayout>
    <Outlet />
  </AdminLayout>
);

const router = createBrowserRouter([
  {
    element: <LayoutWrapper />,
    children: [
      // --- Marketing -----------------------------------------------------
      {
        element: <PublicLayout />,
        children: [
          { path: '/', element: <Home /> },
          { path: '/features', element: <Features /> },
          { path: '/pricing', element: <Pricing /> },
          { path: '/docs', element: <Docs /> },
          { path: '/about', element: <About /> },
          { path: '/contact', element: <Contact /> },
          { path: '/legal', element: <Legal /> },
          { path: '/privacy', element: <Legal section="privacy" /> },
          { path: '/terms', element: <Legal section="terms" /> },
          { path: '/cookies', element: <Legal section="cookies" /> },
          { path: '/blog', element: <BlogIndex /> },
          { path: '/blog/:slug', element: <BlogPost /> },
        ],
      },

      // --- Authentication (redirects out when already signed in) ----------
      {
        element: <AuthShell />,
        children: [
          { path: '/login', element: <PublicRoute><Login /></PublicRoute> },
          { path: '/signup', element: <PublicRoute><Signup /></PublicRoute> },
          { path: '/verify-email', element: <PublicRoute><VerifyEmail /></PublicRoute> },
          { path: '/2fa', element: <PublicRoute><TwoFA /></PublicRoute> },
          { path: '/forgot-password', element: <PublicRoute><ForgotPassword /></PublicRoute> },
          { path: '/reset-password', element: <PublicRoute><ResetPassword /></PublicRoute> },
          // Historical alias — several links and bookmarks point at /register.
          { path: '/register', element: <Navigate to="/signup" replace /> },
        ],
      },

      // --- Authenticated application -------------------------------------
      {
        element: <ProtectedRoute><AuthenticatedShell /></ProtectedRoute>,
        children: [
          { path: '/dashboard', element: <Dashboard /> },
          { path: '/keys', element: <Keys /> },
          { path: '/keys/:keyId', element: <KeyDetail /> },
          { path: '/usage', element: <Usage /> },
          // Historical alias for the API-key manager, which now lives at /keys.
          { path: '/api-credentials', element: <Navigate to="/keys" replace /> },
          { path: '/profile', element: <Profile /> },
          { path: '/profile/edit', element: <ProfileForm /> },
          { path: '/settings/account', element: <SettingsAccount /> },
          { path: '/settings/security', element: <SettingsSecurity /> },
          { path: '/settings/billing', element: <SettingsBilling /> },
          { path: '/settings/danger', element: <SettingsDanger /> },
          { path: '/checkout', element: <Checkout /> },
          { path: '/payment-success', element: <PaymentSuccess /> },
        ],
      },

      // --- Site administration -------------------------------------------
      {
        element: <ProtectedRoute adminOnly><AdminShell /></ProtectedRoute>,
        children: [
          { path: '/admin', element: <Navigate to="/admin/users" replace /> },
          { path: '/admin/users', element: <AdminUsers /> },
          { path: '/admin/users/:userId', element: <AdminUserDetail /> },
          { path: '/admin/keys', element: <AdminKeys /> },
          { path: '/admin/subscriptions', element: <AdminSubscriptions /> },
          { path: '/admin/metrics', element: <AdminMetrics /> },
          { path: '/admin/audit-logs', element: <AdminAuditLogs /> },
          { path: '/admin/security-events', element: <AdminSecurityEvents /> },
        ],
      },

      // --- 404 ------------------------------------------------------------
      { path: '*', element: <NotFound /> },
    ],
  },
]);

export default function App() {
  return (
    <AuthProvider>
      <RouterProvider router={router} />
    </AuthProvider>
  );
}
