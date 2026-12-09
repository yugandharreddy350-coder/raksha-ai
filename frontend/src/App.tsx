import React, { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth, UserRole } from './contexts/AuthContext';
import { LocationProvider } from './contexts/LocationContext';
import { ToastProvider } from './contexts/ToastContext';
import { AppShell } from './components/layout/AppShell';
import { RakshaAssistantWidget } from './components/ai/RakshaAssistantWidget';

import { LandingPage } from './pages/public/LandingPage';
import { AuthPage } from './pages/public/AuthPage';

const OnboardingPage = lazy(() =>
  import('./pages/public/OnboardingPage').then((m) => ({ default: m.OnboardingPage }))
);
const CitizenDashboard = lazy(() =>
  import('./pages/citizen/CitizenDashboard').then((m) => ({ default: m.CitizenDashboard }))
);
const ReportEmergencyPage = lazy(() =>
  import('./pages/citizen/ReportEmergencyPage').then((m) => ({ default: m.ReportEmergencyPage }))
);
const NearbyHelpPage = lazy(() =>
  import('./pages/citizen/NearbyHelpPage').then((m) => ({ default: m.NearbyHelpPage }))
);
const LiveMapPage = lazy(() =>
  import('./pages/citizen/LiveMapPage').then((m) => ({ default: m.LiveMapPage }))
);
const SupplyRequestPage = lazy(() =>
  import('./pages/citizen/SupplyRequestPage').then((m) => ({ default: m.SupplyRequestPage }))
);
const MyIncidentsPage = lazy(() =>
  import('./pages/citizen/MyIncidentsPage').then((m) => ({ default: m.MyIncidentsPage }))
);
const SafetyGuidePage = lazy(() =>
  import('./pages/citizen/SafetyGuidePage').then((m) => ({ default: m.SafetyGuidePage }))
);
const CommunityHelpPage = lazy(() =>
  import('./pages/citizen/CommunityHelpPage').then((m) => ({ default: m.CommunityHelpPage }))
);
const NotificationsPage = lazy(() =>
  import('./pages/citizen/NotificationsPage').then((m) => ({ default: m.NotificationsPage }))
);
const ProfileSettingsPage = lazy(() =>
  import('./pages/citizen/ProfileSettingsPage').then((m) => ({ default: m.ProfileSettingsPage }))
);
const SupplierDashboard = lazy(() =>
  import('./pages/supplier/SupplierDashboard').then((m) => ({ default: m.SupplierDashboard }))
);
const DriverDashboard = lazy(() =>
  import('./pages/driver/DriverDashboard').then((m) => ({ default: m.DriverDashboard }))
);
const ResponderDashboard = lazy(() =>
  import('./pages/responder/ResponderDashboard').then((m) => ({ default: m.ResponderDashboard }))
);
const HospitalDashboard = lazy(() =>
  import('./pages/hospital/HospitalDashboard').then((m) => ({ default: m.HospitalDashboard }))
);
const CommandCenterPage = lazy(() =>
  import('./pages/admin/CommandCenterPage').then((m) => ({ default: m.CommandCenterPage }))
);
const IncidentManagementPage = lazy(() =>
  import('./pages/admin/IncidentManagementPage').then((m) => ({ default: m.IncidentManagementPage }))
);
const AgentMonitorPage = lazy(() =>
  import('./pages/admin/AgentMonitorPage').then((m) => ({ default: m.AgentMonitorPage }))
);
const RoutePlanningPage = lazy(() =>
  import('./pages/admin/RoutePlanningPage').then((m) => ({ default: m.RoutePlanningPage }))
);
const AnalyticsReportsPage = lazy(() =>
  import('./pages/admin/AnalyticsReportsPage').then((m) => ({ default: m.AnalyticsReportsPage }))
);
const DirectoryUsersPage = lazy(() =>
  import('./pages/admin/DirectoryUsersPage').then((m) => ({ default: m.DirectoryUsersPage }))
);
const AuditLogsPage = lazy(() =>
  import('./pages/admin/AuditLogsPage').then((m) => ({ default: m.AuditLogsPage }))
);

const PageLoader: React.FC = () => (
  <div
    className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-300 text-sm"
    role="status"
    aria-live="polite"
  >
    Loading RAKSHA AI...
  </div>
);

const ProtectedRoute: React.FC<{
  children: React.ReactNode;
  allowedRoles?: UserRole[];
  withShell?: boolean;
}> = ({ children, allowedRoles, withShell = true }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return <PageLoader />;
  }

  if (!user) {
    return <Navigate to="/auth" replace />;
  }

  if (allowedRoles && !user.roles.some((r) => allowedRoles.includes(r))) {
    return <Navigate to="/dashboard" replace />;
  }

  return withShell ? <AppShell>{children}</AppShell> : <>{children}</>;
};

export const App: React.FC = () => {
  return (
    <BrowserRouter>
      <ToastProvider>
        <AuthProvider>
          <LocationProvider>
            <Suspense fallback={<PageLoader />}>
              <Routes>
                {/* Public Routes */}
                <Route path="/" element={<LandingPage />} />
                <Route path="/auth" element={<AuthPage />} />
                <Route
                  path="/onboarding"
                  element={
                    <ProtectedRoute withShell={false}>
                      <OnboardingPage />
                    </ProtectedRoute>
                  }
                />

                {/* Citizen Routes */}
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedRoute>
                      <CitizenDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/report-emergency"
                  element={
                    <ProtectedRoute>
                      <ReportEmergencyPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/assistant"
                  element={
                    <ProtectedRoute>
                      <RakshaAssistantWidget embedded />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/nearby-help"
                  element={
                    <ProtectedRoute>
                      <NearbyHelpPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/live-map"
                  element={
                    <ProtectedRoute>
                      <LiveMapPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/supply-request"
                  element={
                    <ProtectedRoute>
                      <SupplyRequestPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/my-incidents"
                  element={
                    <ProtectedRoute>
                      <MyIncidentsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/safety-guide"
                  element={
                    <ProtectedRoute>
                      <SafetyGuidePage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/community"
                  element={
                    <ProtectedRoute>
                      <CommunityHelpPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/notifications"
                  element={
                    <ProtectedRoute>
                      <NotificationsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/settings"
                  element={
                    <ProtectedRoute>
                      <ProfileSettingsPage />
                    </ProtectedRoute>
                  }
                />

                {/* Role Portals */}
                <Route
                  path="/supplier"
                  element={
                    <ProtectedRoute allowedRoles={['supplier', 'admin']}>
                      <SupplierDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/driver"
                  element={
                    <ProtectedRoute allowedRoles={['driver', 'admin']}>
                      <DriverDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/responder"
                  element={
                    <ProtectedRoute allowedRoles={['responder', 'admin']}>
                      <ResponderDashboard />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/hospital"
                  element={
                    <ProtectedRoute allowedRoles={['hospital_admin', 'admin']}>
                      <HospitalDashboard />
                    </ProtectedRoute>
                  }
                />

                {/* Admin Command Center */}
                <Route
                  path="/admin/command-center"
                  element={
                    <ProtectedRoute allowedRoles={['admin']}>
                      <CommandCenterPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/incidents"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'responder']}>
                      <IncidentManagementPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/agents"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'responder']}>
                      <AgentMonitorPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/routes"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'responder', 'driver']}>
                      <RoutePlanningPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/analytics"
                  element={
                    <ProtectedRoute allowedRoles={['admin', 'responder', 'hospital_admin']}>
                      <AnalyticsReportsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/directory"
                  element={
                    <ProtectedRoute allowedRoles={['admin']}>
                      <DirectoryUsersPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/admin/audit-logs"
                  element={
                    <ProtectedRoute allowedRoles={['admin']}>
                      <AuditLogsPage />
                    </ProtectedRoute>
                  }
                />

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </LocationProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
};

export default App;
