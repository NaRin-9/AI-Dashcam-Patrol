import { useAuth } from '@/contexts/AuthContext'
import { Link, Navigate } from '@/routes/router'

// แสดง children เฉพาะเมื่อ user ล็อกอินแล้วและมี role ที่กำหนด
// ถ้าไม่ระบุ roles จะตรวจแค่ว่าล็อกอินแล้วหรือยัง
export default function ProtectedRoute({ roles, children }) {
  const { isAuthenticated, loading, user } = useAuth()

  if (loading) return <LoadingSpinner />

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />
  }

  if (roles && roles.length > 0 && !roles.includes(user.role)) {
    return <AccessDenied role={user?.role} />
  }

  return children
}

function LoadingSpinner() {
  return (
    <div style={{
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      minHeight: '60vh',
    }}>
      <div style={{
        width: 48,
        height: 48,
        border: '4px solid rgba(116, 4, 95, 0.15)',
        borderTopColor: 'var(--ui-accent, var(--purple, #74045f))',
        borderRadius: '50%',
        animation: 'spin 0.8s linear infinite',
      }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg) } }`}</style>
    </div>
  )
}

function AccessDenied({ role }) {
  const homePath = role === 'superadmin' ? '/superadmin' : '/dashboard'
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'center',
      alignItems: 'center',
      minHeight: '70vh',
      color: 'var(--ui-text, #302933)',
      textAlign: 'center',
      padding: '24px',
    }}>
      <h1 style={{ fontSize: '1.75rem', marginBottom: 10 }}>ไม่มีสิทธิ์เข้าถึงหน้านี้</h1>
      <p style={{ color: 'var(--ui-muted, #6c646c)', marginBottom: 24 }}>
        บัญชีของคุณไม่มีสิทธิ์เข้าใช้งานส่วนนี้
      </p>
      <Link
        to={homePath}
        style={{
          padding: '10px 24px',
          background: 'var(--ui-accent, var(--purple, #74045f))',
          color: '#ffffff',
          borderRadius: 8,
          fontWeight: 600,
          textDecoration: 'none',
        }}
      >
        กลับสู่หน้าหลัก
      </Link>
    </div>
  )
}

