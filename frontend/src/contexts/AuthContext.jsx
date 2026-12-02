import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from '@/routes/router'
import { authApi, setAccessToken, clearAccessToken } from '@/services/api'
import { showConfirm } from '@/components/ui/ConfirmDialog'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const navigate = useNavigate()
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true) // true ขณะตรวจสอบ auth ตอน mount
  const refreshRequest = useRef(null)

  // ลอง restore session ตอน mount (ผ่าน refresh token cookie)
  useEffect(() => {
    let active = true
    // ใช้คำขอเดียวกันเมื่อ StrictMode เรียก effect ซ้ำ เพราะ refresh token เปลี่ยนหลังใช้งาน
    refreshRequest.current ??= authApi.refresh()
    refreshRequest.current.then((data) => {
      if (!active) return
      setAccessToken(data.accessToken)
      setUser(data.user)
    }).catch(() => {
      if (!active) return
      clearAccessToken()
      setUser(null)
    }).finally(() => {
      if (active) setLoading(false)
    })

    return () => {
      active = false
    }
  }, [])

  const login = useCallback(async (credentials) => {
    const data = await authApi.login(credentials)
    setAccessToken(data.accessToken)
    setUser(data.user)
    return data
  }, [])

  const register = useCallback(async (userData) => {
    const data = await authApi.register(userData)
    setAccessToken(data.accessToken)
    setUser(data.user)
    return data
  }, [])

  const logout = useCallback(async () => {
    try {
      await authApi.logout()
    } catch {
      // ignore errors
    }
    clearAccessToken()
    setUser(null)
    navigate('/login', { replace: true })
  }, [navigate])

<<<<<<< HEAD
  const logoutAll = useCallback(() => {
    showConfirm({
      title: 'ออกจากระบบทุกอุปกรณ์?',
      content: 'คุณจะออกจากระบบในอุปกรณ์นี้ อุปกรณ์อื่นต้องเข้าสู่ระบบใหม่เมื่อเซสชันปัจจุบันหมดอายุ',
      okText: 'ออกจากระบบทุกอุปกรณ์',
      onConfirm: async () => {
        try {
          await authApi.logoutAll()
        } catch {
          throw new Error('ออกจากระบบทุกอุปกรณ์ไม่สำเร็จ กรุณาลองอีกครั้ง')
        }
        clearAccessToken()
        setUser(null)
        navigate('/login', { replace: true })
      },
    })
  }, [navigate])

  const updateAccountEmail = useCallback((id, email) => {
    setUser((current) => current?.id === id ? { ...current, email } : current)
  }, [])

=======
>>>>>>> 439ada254313cc36bd62d36f81468e884043a029
  // ตรวจสอบ role
  const hasRole = useCallback((role) => {
    return user?.role === role
  }, [user])

  const hasAnyRole = useCallback((...roles) => {
    return roles.includes(user?.role)
  }, [user])

  const isAuthenticated = !!user
  const isUser = user?.role === 'user'
  const isAdmin = user?.role === 'admin'
  const isSuperadmin = user?.role === 'superadmin'
  const isAdminOrAbove = isAdmin || isSuperadmin

  const value = {
    user,
    loading,
    isAuthenticated,
    isUser,
    isAdmin,
    isSuperadmin,
    isAdminOrAbove,
    login,
    register,
    logout,
<<<<<<< HEAD
    logoutAll,
    updateAccountEmail,
=======
>>>>>>> 439ada254313cc36bd62d36f81468e884043a029
    hasRole,
    hasAnyRole,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used within AuthProvider')
  return context
}
