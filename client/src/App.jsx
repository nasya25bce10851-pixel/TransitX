import { BrowserRouter, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/auth/ProtectedRoute';
import ErrorBoundary from './components/common/ErrorBoundary';
import { AuthProvider } from './context/AuthContext';
import { ThemeProvider } from './context/ThemeContext';
import AdminDashboard from './pages/AdminDashboard';
import AdminDriversPage from './pages/AdminDriversPage';
import AdminFleetMonitorPage from './pages/AdminFleetMonitorPage';
import AdminRoutesPage from './pages/AdminRoutesPage';
import DatabaseSeedPage from './pages/DatabaseSeedPage';
import DriverDashboard from './pages/DriverDashboard';
import FleetManagementPage from './pages/FleetManagementPage';
import ForgotPasswordPage from './pages/ForgotPasswordPage';
import LandingPage from './pages/LandingPage';
import LiveTrackingPage from './pages/LiveTrackingPage';
import LoginPage from './pages/LoginPage';
import NotFoundPage from './pages/NotFoundPage';
import NotificationsPage from './pages/NotificationsPage';
import PassengerDashboard from './pages/PassengerDashboard';
import ProfilePage from './pages/ProfilePage';
import RegisterPage from './pages/RegisterPage';
import RouteExplorerPage from './pages/RouteExplorerPage';
import StopDetailsPage from './pages/StopDetailsPage';
import TripDetailsPage from './pages/TripDetailsPage';

export default function App() {
  return (
    <ErrorBoundary>
      <ThemeProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              {/* Public Routes */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/login" element={<LoginPage />} />
              <Route path="/register" element={<RegisterPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />

              {/* Authenticated Routes with Role Permissions */}
              <Route
                path="/profile"
                element={
                  <ProtectedRoute allowedRoles={['passenger', 'driver', 'admin']}>
                    <ProfilePage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/passenger"
                element={
                  <ProtectedRoute allowedRoles={['passenger', 'admin']}>
                    <PassengerDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/live-tracking"
                element={
                  <ProtectedRoute allowedRoles={['passenger', 'driver', 'admin']}>
                    <LiveTrackingPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/routes"
                element={
                  <ProtectedRoute allowedRoles={['passenger', 'driver', 'admin']}>
                    <RouteExplorerPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/routes/:routeId"
                element={
                  <ProtectedRoute allowedRoles={['passenger', 'driver', 'admin']}>
                    <RouteExplorerPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/stops/:stopId"
                element={
                  <ProtectedRoute allowedRoles={['passenger', 'driver', 'admin']}>
                    <StopDetailsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/trips/:tripId"
                element={
                  <ProtectedRoute allowedRoles={['passenger', 'driver', 'admin']}>
                    <TripDetailsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/trips/vehicle/:vehicleId"
                element={
                  <ProtectedRoute allowedRoles={['passenger', 'driver', 'admin']}>
                    <TripDetailsPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/notifications"
                element={
                  <ProtectedRoute allowedRoles={['passenger', 'driver', 'admin']}>
                    <NotificationsPage />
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
                path="/admin"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AdminDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/monitor"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AdminFleetMonitorPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/routes"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AdminRoutesPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/drivers"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <AdminDriversPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/database"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <DatabaseSeedPage />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/fleet"
                element={
                  <ProtectedRoute allowedRoles={['admin']}>
                    <FleetManagementPage />
                  </ProtectedRoute>
                }
              />
              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}
