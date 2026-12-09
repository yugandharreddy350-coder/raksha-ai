import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth, UserRole } from './contexts/AuthContext';
import { LocationProvider } from './contexts/LocationContext';
import { ToastProvider } from './contexts/ToastContext';
import { AppShell } from './components/layout/AppShell';
import { RakshaAssistantWidget } from './components/ai/RakshaAssistantWidget';

import { LandingPage } from './pages/public/LandingPage';
import { AuthPage } from './pages/public/AuthPage';
import { OnboardingPage } from './pages/public/OnboardingPage';

import { CitizenDashboard } from './pages/citizen/CitizenDashboard';
import { ReportEmergencyPage } from './pages/citizen/ReportEmergencyPage';
import { NearbyHelpPage } from './pages/citizen/NearbyHelpPage';
import { LiveMapPage } from './pages/citizen/LiveMapPage';
import { SupplyRequestPage } from './pages/citizen/SupplyRequestPage';
import { MyIncidentsPage } from './pages/citizen/MyIncidentsPage';
import { SafetyGuidePage } from './pages/citizen/SafetyGuidePage';
import { CommunityHelpPage } from './pages/citizen/CommunityHelpPage';
import { NotificationsPage } from './pages/citizen/NotificationsPage';
import { ProfileSettingsPage } from './pages/citizen/ProfileSettingsPage';

import { SupplierDashboard } from './pages/supplier/SupplierDashboard';
import { DriverDashboard } from './pages/driver/DriverDashboard';
import { ResponderDashboard } from './pages/responder/ResponderDashboard';
import { HospitalDashboard } from './pages/hospital/HospitalDashboard';

import { CommandCenterPage } from './pages/admin/CommandCenterPage';
import { IncidentManagementPage } from './pages/admin/IncidentManagementPage';
import { AgentMonitorPage } from './pages/admin/AgentMonitorPage';
import { RoutePlanningPage } from './pages/admin/RoutePlanningPage';
import { AnalyticsReportsPage } from './pages/admin/AnalyticsReportsPage';
import { DirectoryUsersPage } from './pages/admin/DirectoryUsersPage';
import { AuditLogsPage } from './pages/admin/AuditLogsPage';

const ProtectedRoute: React.FC<{
  children: React.ReactNode;
  allowedRoles?: UserRole[];
  withShell?: boolean;
}> = ({ children, allowedRoles, withShell = true }) => {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center text-slate-300 text-sm">
        Loading RAKSHA AI...
      </div>
    );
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
          </LocationProvider>
        </AuthProvider>
      </ToastProvider>
    </BrowserRouter>
  );
};

export default App;
