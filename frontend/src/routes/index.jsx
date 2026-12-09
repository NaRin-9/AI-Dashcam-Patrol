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

export const routes = [
  { path: '/', element: <Navigate to="/login" replace /> },
  {
    path: '/live-map',
    element: (
      <ProtectedRoute>
        <LiveMapPage />
      </ProtectedRoute>
    ),
  },

  // Dashboard routes พร้อม Role-based route protection
  {
    path: '/dashboard',
    element: (
      <ProtectedRoute>
        <DashboardPage />
      </ProtectedRoute>
    ),
  },
  {
    path: '/risk-cases',
    element: <ProtectedRoute roles={['user', 'superadmin']}><RiskCasesPage /></ProtectedRoute>,
  },
  {
    path: '/case-reviews',
    element: <ProtectedRoute roles={['admin']}><CaseReviewsPage /></ProtectedRoute>,
  },
  {
    path: '/ai-status',
    element: <ProtectedRoute roles={['admin']}><AIStatusPage /></ProtectedRoute>,
  },
  {
    path: '/reviews',
    element: <ProtectedRoute roles={['admin']}><ReviewsPage /></ProtectedRoute>,
  },
  {
    path: '/my-videos',
    element: (
      <ProtectedRoute>
        <MyVideosPage />
      </ProtectedRoute>
    ),
  },
  {
    path: '/notifications',
    element: (
      <ProtectedRoute roles={['user', 'admin']}>
        <NotificationsPage />
      </ProtectedRoute>
    ),
  },
  {
    path: '/profile',
    element: <ProtectedRoute><ProfilePage /></ProtectedRoute>,
  },
  ...[
    ['home', '/settings'],
    ['appearance', '/settings/appearance'],
    ['security', '/settings/security'],
    ['notifications', '/settings/notifications'],
    ['password', '/settings/security/password'],
  ].map(([section, path]) => ({
    path,
    element: <ProtectedRoute roles={section === 'notifications' ? ['user', 'admin'] : undefined}><SettingPage key={section} section={section} /></ProtectedRoute>,
  })),
  {
    path: '/superadmin',
    element: (
      <ProtectedRoute roles={['superadmin']}>
        <SuperadminDashboardPage />
      </ProtectedRoute>
    ),
  },
  {
    path: '/superadmin/users',
    element: (
      <ProtectedRoute roles={['superadmin']}>
        <SuperadminUsersPage />
      </ProtectedRoute>
    ),
  },
  {
    path: '/superadmin/departments',
    element: (
      <ProtectedRoute roles={['superadmin']}>
        <SuperadminDepartmentsPage />
      </ProtectedRoute>
    ),
  },

  { path: '/login', element: <LoginPage /> },
  { path: '/register', element: <RegisterPage /> },
  { path: '/reset-password', element: <ResetPasswordPage /> },
]
