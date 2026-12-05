import { AdminAuthProvider } from './context/AdminAuthProvider';
import React, { useState } from 'react';
import { createBrowserRouter, RouterProvider, Routes, Route, Navigate } from 'react-router-dom';
import { ClerkProvider } from '@clerk/clerk-react';
import { CLERK_PUBLISHABLE_KEY, isClerkConfigured } from './config/clerk';
import ScrollToTop from './components/common/ScrollToTop';
import RouteSeo from './components/common/RouteSeo';
import NotFoundPage from './pages/NotFoundPage';
import MainLayout from './layouts/MainLayout';
import AdminLayout from './layouts/AdminLayout';



















import AdminProtectedRoute from './components/admin/AdminProtectedRoute';
import AdminSuperAdminRoute from './components/admin/AdminSuperAdminRoute';

const HomePage = React.lazy(() => import('./pages/HomePage'));
const PropertiesPage = React.lazy(() => import('./pages/PropertiesPage'));
const PropertyDetailPage = React.lazy(() => import('./pages/PropertyDetailPage'));
const AboutUsPage = React.lazy(() => import('./pages/AboutUsPage'));
const AdminLoginPage = React.lazy(() => import('./pages/admin/AdminLoginPage'));
const AdminDashboardPage = React.lazy(() => import('./pages/admin/AdminDashboardPage'));
const AdminPropertiesListPage = React.lazy(() => import('./pages/admin/AdminPropertiesListPage'));
const AdminPropertyFormPage = React.lazy(() => import('./pages/admin/AdminPropertyFormPage'));
const AdminEnquiriesListPage = React.lazy(() => import('./pages/admin/AdminEnquiriesListPage'));
const AdminEnquiryDetailPage = React.lazy(() => import('./pages/admin/AdminEnquiryDetailPage'));
const AdminAmenitiesPage = React.lazy(() => import('./pages/admin/AdminAmenitiesPage'));
const AdminPropertyTypesPage = React.lazy(() => import('./pages/admin/AdminPropertyTypesPage'));
const AdminTagsPage = React.lazy(() => import('./pages/admin/AdminTagsPage'));
const AdminProjectsPage = React.lazy(() => import('./pages/admin/AdminProjectsPage'));
const AdminProjectDetailPage = React.lazy(() => import('./pages/admin/AdminProjectDetailPage'));
const AdminSettingsPage = React.lazy(() => import('./pages/admin/AdminSettingsPage'));
const AdminAuditLogsPage = React.lazy(() => import('./pages/admin/AdminAuditLogsPage'));
const AdminSecurityEventsPage = React.lazy(() => import('./pages/admin/AdminSecurityEventsPage'));

function RouteLoading() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="flex min-h-[40vh] items-center justify-center p-6"
    >
      <div className="text-center">
        <div className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-4 border-gray-200 border-t-[#19134F]" />
        <p className="text-sm font-medium text-gray-600">
          Loading page...
        </p>
      </div>
    </div>
  );
}

function DeferredPage({ children }) {
  return (
    <React.Suspense fallback={<RouteLoading />}>
      {children}
    </React.Suspense>
  );
}

function AppRoutes() {
  const [enquiryModalOpen, setEnquiryModalOpen] = useState(false);

  return (
    <Routes>
      {/* Admin Authentication Login (Login Only) */}
      <Route path="/admin/login/*" element={<DeferredPage><AdminLoginPage /></DeferredPage>} />
      <Route path="/admin/login" element={<DeferredPage><AdminLoginPage /></DeferredPage>} />

      {/* Redirect all registration/signup paths to /admin/login */}
      <Route path="/admin/signup" element={<Navigate to="/admin/login" replace />} />
      <Route path="/admin/sign-up" element={<Navigate to="/admin/login" replace />} />
      <Route path="/signup" element={<Navigate to="/admin/login" replace />} />
      <Route path="/sign-up" element={<Navigate to="/admin/login" replace />} />

      {/* Protected Admin Routes wrapped in AdminProtectedRoute and AdminLayout */}
      <Route
        path="/admin"
        element={
          <AdminProtectedRoute>
            <AdminLayout>
              <DeferredPage><AdminDashboardPage /></DeferredPage>
            </AdminLayout>
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/properties"
        element={
          <AdminProtectedRoute>
            <AdminLayout>
              <DeferredPage><AdminPropertiesListPage /></DeferredPage>
            </AdminLayout>
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/properties/new"
        element={
          <AdminProtectedRoute>
            <AdminLayout>
              <DeferredPage><AdminPropertyFormPage /></DeferredPage>
            </AdminLayout>
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/properties/:id/edit"
        element={
          <AdminProtectedRoute>
            <AdminLayout>
              <DeferredPage><AdminPropertyFormPage /></DeferredPage>
            </AdminLayout>
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/enquiries"
        element={
          <AdminProtectedRoute>
            <AdminLayout>
              <DeferredPage><AdminEnquiriesListPage /></DeferredPage>
            </AdminLayout>
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/enquiries/:id"
        element={
          <AdminProtectedRoute>
            <AdminLayout>
              <DeferredPage><AdminEnquiryDetailPage /></DeferredPage>
            </AdminLayout>
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/amenities"
        element={
          <AdminProtectedRoute>
            <AdminLayout>
              <DeferredPage><AdminAmenitiesPage /></DeferredPage>
            </AdminLayout>
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/property-types"
        element={
          <AdminProtectedRoute>
            <AdminLayout>
              <DeferredPage><AdminPropertyTypesPage /></DeferredPage>
            </AdminLayout>
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/tags"
        element={
          <AdminProtectedRoute>
            <AdminLayout>
              <DeferredPage><AdminTagsPage /></DeferredPage>
            </AdminLayout>
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/projects"
        element={
          <AdminProtectedRoute>
            <AdminLayout>
              <DeferredPage><AdminProjectsPage /></DeferredPage>
            </AdminLayout>
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/projects/:id"
        element={
          <AdminProtectedRoute>
            <AdminLayout>
              <DeferredPage><AdminProjectDetailPage /></DeferredPage>
            </AdminLayout>
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/audit-logs"
        element={
          <AdminProtectedRoute>
            <AdminSuperAdminRoute>
              <AdminLayout>
                <DeferredPage><AdminAuditLogsPage /></DeferredPage>
              </AdminLayout>
            </AdminSuperAdminRoute>
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/security-events"
        element={
          <AdminProtectedRoute>
            <AdminSuperAdminRoute>
              <AdminLayout>
                <DeferredPage><AdminSecurityEventsPage /></DeferredPage>
              </AdminLayout>
            </AdminSuperAdminRoute>
          </AdminProtectedRoute>
        }
      />
      <Route
        path="/admin/settings"
        element={
          <AdminProtectedRoute>
            <AdminLayout>
              <DeferredPage><AdminSettingsPage /></DeferredPage>
            </AdminLayout>
          </AdminProtectedRoute>
        }
      />
      <Route path="/admin/*" element={<Navigate to="/admin" replace />} />

      {/* Public Real-Estate Website Routes */}
      <Route
        path="/*"
        element={
          <MainLayout onOpenEnquiry={() => setEnquiryModalOpen(true)}>
            <Routes>
              <Route
                path="/"
                element={
                  <DeferredPage><HomePage
                    enquiryModalOpen={enquiryModalOpen}
                    setEnquiryModalOpen={setEnquiryModalOpen}
                  /></DeferredPage>
                }
              />
              <Route
                path="/properties"
                element={
                  <DeferredPage><PropertiesPage
                    enquiryModalOpen={enquiryModalOpen}
                    setEnquiryModalOpen={setEnquiryModalOpen}
                  /></DeferredPage>
                }
              />
              <Route
                path="/properties/:slug"
                element={
                  <DeferredPage><PropertyDetailPage
                    enquiryModalOpen={enquiryModalOpen}
                    setEnquiryModalOpen={setEnquiryModalOpen}
                  /></DeferredPage>
                }
              />
              <Route
                path="/about-us"
                element={
                  <DeferredPage><AboutUsPage
                    enquiryModalOpen={enquiryModalOpen}
                    setEnquiryModalOpen={setEnquiryModalOpen}
                  /></DeferredPage>
                }
              />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </MainLayout>
        }
      />
    </Routes>
  );
}


function ApplicationRouteRoot() {
  return (
    <>
      <ScrollToTop />
      <RouteSeo />
      {isClerkConfigured ? (
        <AdminAuthProvider>
          <AppRoutes />
        </AdminAuthProvider>
      ) : (
        <AppRoutes />
      )}
    </>
  );
}

const applicationRouter = createBrowserRouter([
  {
    path: '/*',
    element: <ApplicationRouteRoot />
  }
]);

export default function App() {
  // Ensure www.dgatehomes.com canonicalizes to apex https://dgatehomes.com
  if (typeof window !== 'undefined' && window.location.hostname === 'www.dgatehomes.com') {
    window.location.replace(`https://dgatehomes.com${window.location.pathname}${window.location.search}${window.location.hash}`);
  }

  if (isClerkConfigured) {
    return (
      <ClerkProvider
        publishableKey={CLERK_PUBLISHABLE_KEY}
        signInUrl="/admin/login"
        signUpUrl="/admin/login"
        afterSignOutUrl="/admin/login"
      >
        <RouterProvider router={applicationRouter} />
      </ClerkProvider>
    );
  }

  return (
    <RouterProvider router={applicationRouter} />
  );
}
