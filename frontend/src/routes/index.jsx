// รายการหน้าทั้งหมดของเว็บ (คู่กับ backend/internal/routes) เพิ่มหน้าใหม่ที่นี่ที่เดียว
// phoneElement = หน้าที่แสดงแทนบนมือถือ (กว้างไม่เกิน 760px)
import DashboardPage from '@/pages/Dashboard'
import RiskCasesPage from '@/pages/RiskCases'
import CaseReviewsPage from '@/pages/CaseReviews/CaseReviewsPage'
import AIStatusPage from '@/pages/AIStatus/AIStatusPage'
import ReviewsPage from '@/pages/Reviews/ReviewsPage'
import LiveMapPage from '@/pages/LiveMap'
import LoginPage from '@/pages/Login'
import RegisterPage from '@/pages/Register'
import ResetPasswordPage from '@/pages/ResetPassword'
import MyVideosPage from '@/pages/MyVideos'
import NotificationsPage from '@/pages/Notifications'
import ProfilePage from '@/pages/Profile'
import SettingPage from '@/pages/Setting'
import SuperadminDashboardPage from '@/pages/SuperadminDashboard'
import SuperadminUsersPage from '@/pages/SuperadminUsers'
import SuperadminDepartmentsPage from '@/pages/SuperadminDepartments'
import ProtectedRoute from '@/components/auth/ProtectedRoute'
import { Navigate } from './router'

export function homePathForRole(role) {
  return role === 'superadmin' ? '/superadmin' : '/dashboard'
}

function protectedRoute(path, element, roles) {
  return {
    path,
    element: <ProtectedRoute roles={roles}>{element}</ProtectedRoute>,
  }
}

function settingRoute(path, section, roles) {
  return protectedRoute(path, <SettingPage key={section} section={section} />, roles)
}

export const routes = [
  { path: '/', element: <Navigate to="/login" replace /> },
  protectedRoute('/live-map', <LiveMapPage />),
  protectedRoute('/dashboard', <DashboardPage />),
  protectedRoute('/risk-cases', <RiskCasesPage />, ['user', 'superadmin']),
  protectedRoute('/case-reviews', <CaseReviewsPage />, ['admin']),
  protectedRoute('/ai-status', <AIStatusPage />, ['admin']),
  protectedRoute('/reviews', <ReviewsPage />, ['admin']),
  protectedRoute('/my-videos', <MyVideosPage />),
  protectedRoute('/notifications', <NotificationsPage />, ['user', 'admin']),
  protectedRoute('/profile', <ProfilePage />),

  settingRoute('/settings', 'home'),
  settingRoute('/settings/appearance', 'appearance'),
  settingRoute('/settings/security', 'security'),
  settingRoute('/settings/notifications', 'notifications', ['user', 'admin']),
  settingRoute('/settings/security/password', 'password'),

  protectedRoute('/superadmin', <SuperadminDashboardPage />, ['superadmin']),
  protectedRoute('/superadmin/users', <SuperadminUsersPage />, ['superadmin']),
  protectedRoute('/superadmin/departments', <SuperadminDepartmentsPage />, ['superadmin']),

  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
]
