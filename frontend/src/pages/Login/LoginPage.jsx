import { useState, useEffect } from 'react'
import { User, Eye, EyeOff } from 'lucide-react'
import { Link, useNavigate } from '@/routes/router'
import { useAuth } from '@/contexts/AuthContext'
import { homePathForRole } from '@/routes'
import logo from '@/assets/pea-logo.png'

const REMEMBERED_USERNAME_KEY = 'pea_remembered_username'

function readRememberedUsername() {
  try {
    return window.localStorage.getItem(REMEMBERED_USERNAME_KEY) || ''
  } catch {
    return ''
  }
}

function persistRememberedUsername(username, rememberMe) {
  try {
    if (rememberMe && username) window.localStorage.setItem(REMEMBERED_USERNAME_KEY, username)
    else window.localStorage.removeItem(REMEMBERED_USERNAME_KEY)
  } catch {
    // ignore storage errors
  }
}

export default function LoginPage() {
  const navigate = useNavigate()
  const { login, user, isAuthenticated } = useAuth()

  const [username, setUsername] = useState(readRememberedUsername)
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(() => Boolean(readRememberedUsername()))

  const [errors, setErrors] = useState({})
  const [apiError, setApiError] = useState('')
  const [isLoading, setIsLoading] = useState(false)

  useEffect(() => {
    if (isAuthenticated && user) {
      navigate(homePathForRole(user.role), { replace: true })
    }
  }, [isAuthenticated, user, navigate])

  const handleLogin = async (e) => {
    e.preventDefault()
    if (isLoading) return

    const trimmedUsername = username.trim()
    const nextErrors = {}
    if (!trimmedUsername) nextErrors.username = 'กรุณากรอกชื่อผู้ใช้งาน'
    if (!password) nextErrors.password = 'กรุณากรอกรหัสผ่าน'

    setErrors(nextErrors)
    if (Object.keys(nextErrors).length) return

    try {
      setIsLoading(true)
      setApiError('')

      const data = await login({
        username: trimmedUsername,
        password,
        rememberMe,
      })

      persistRememberedUsername(trimmedUsername, rememberMe)
      navigate(homePathForRole(data?.user?.role), { replace: true })
    } catch (err) {
      let msg = err?.message || ''
      if (msg === 'invalid credentials') {
        msg = 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง'
      } else if (msg === 'account is deactivated') {
        msg = 'บัญชีนี้ถูกปิดการใช้งาน กรุณาติดต่อผู้ดูแลระบบ'
      }
      setApiError(msg || 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="login-container">
      <style>{`
        .login-container * {
          box-sizing: border-box;
          margin: 0;
          padding: 0;
        }

        .login-container {
          position: relative;
          min-height: 100vh;
          min-height: 100dvh;
          width: 100%;
          overflow-x: hidden;
          overflow-y: auto;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 20px;
          background: linear-gradient(180deg, #660059 0%, #9c0985 50%, #e615c0 100%);
          font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Prompt', sans-serif;
          color: #ffffff;
        }

        .glass-card {
          position: relative;
          z-index: 10;
          width: 100%;
          max-width: 430px;
          margin: auto;
          border-radius: 28px;
          background: rgba(250, 250, 250, 0.48);
          backdrop-filter: blur(24px);
          -webkit-backdrop-filter: blur(24px);
          border: 1px solid rgba(255, 255, 255, 0.18);
          box-shadow:
            0 32px 64px -12px rgba(0, 0, 0, 0.6),
            inset 0 1px 0 0 rgba(255, 255, 255, 0.24);
          padding: 40px 28px 36px;
          display: flex;
          flex-direction: column;
          justify-content: center;
          transition: all 0.25s ease;
        }

        .card-inner {
          width: 100%;
          max-width: 420px;
          margin: 0 auto;
        }

        .card-header {
          text-align: center;
          margin-bottom: 28px;
        }

        .avatar-ring {
          width: 78px;
          height: 78px;
          margin: 0 auto 16px;
          border-radius: 50%;
          background: linear-gradient(145deg, rgba(255, 255, 255, 0.18), rgba(255, 255, 255, 0.04));
          border: 1px solid rgba(255, 255, 255, 0.26);
          box-shadow:
            0 10px 25px rgba(0, 0, 0, 0.32),
            inset 0 1px 0 rgba(255, 255, 255, 0.3);
          display: flex;
          align-items: center;
          justify-content: center;
          color: #ffffff;
        }

        .avatar-icon {
          width: 34px;
          height: 34px;
        }

        .card-title {
          font-size: 24px;
          font-weight: 700;
          letter-spacing: -0.02em;
          color: #000000;
        }

        .card-subtitle {
          font-size: 14px;
          color: rgb(53, 51, 51);
          margin-top: 6px;
        }

        .error-banner {
          padding: 11px 14px;
          margin-bottom: 18px;
          border-radius: 12px;
          background: rgba(239, 68, 68, 0.18);
          border: 1px solid rgba(248, 113, 113, 0.45);
          color: #ac3636;
          font-size: 13px;
          text-align: center;
        }

        .field-group {
          margin-bottom: 18px;
        }

        .field-label {
          display: block;
          font-size: 13.5px;
          font-weight: 500;
          color: rgba(32, 31, 31, 0.88);
          margin-bottom: 7px;
        }

        .glass-input {
          width: 100%;
          height: 46px;
          padding: 0 16px;
          border-radius: 12px;
          border: 1px solid rgba(255, 255, 255, 0.18);
          background: rgba(255, 255, 255, 0.08);
          color: #ffffff;
          font-size: 14.5px;
          transition: border-color 0.18s ease, background-color 0.18s ease, box-shadow 0.18s ease;
        }

        .glass-input::placeholder {
          color: rgba(255, 255, 255, 0.38);
        }

        .glass-input:focus {
          outline: none;
          background: rgba(255, 255, 255, 0.12);
          border-color: #f472b6;
          box-shadow: 0 0 0 3px rgba(230, 21, 192, 0.25);
        }

        .glass-input.has-error {
          border-color: #f87171;
          background: rgba(239, 68, 68, 0.1);
        }

        .glass-input:-webkit-autofill,
        .glass-input:-webkit-autofill:hover,
        .glass-input:-webkit-autofill:focus {
          -webkit-text-fill-color: #141313;
          -webkit-box-shadow: 0 0 0px 1000px #ffffff inset;
          transition: background-color 5000s ease-in-out 0s;
        }

        .password-wrapper {
          position: relative;
        }

        .password-wrapper .glass-input {
          padding-right: 46px;
        }

        .eye-btn {
          position: absolute;
          right: 14px;
          top: 50%;
          transform: translateY(-50%);
          background: none;
          border: none;
          color: rgba(84, 77, 77, 0.83);
          cursor: pointer;
          display: flex;
          align-items: center;
          padding: 4px;
          transition: color 0.15s ease;
        }

        .eye-btn:hover {
          color: #000000;
        }

        .field-error {
          display: block;
          font-size: 12px;
          color: #fca5a5;
          margin-top: 6px;
        }

        .form-options {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-top: 4px;
          margin-bottom: 26px;
          font-size: 13.5px;
        }

        .remember-label {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          color: rgba(255, 255, 255, 0.9);
          cursor: pointer;
          user-select: none;
        }

        .remember-checkbox {
          width: 16px;
          height: 16px;
          accent-color: #e615c0;
          cursor: pointer;
        }

        .forgot-link {
          color: #4d494b;
          text-decoration: none;
          font-weight: 500;
          transition: color 0.15s ease;
        }

        .forgot-link:hover {
          color: #141414;
          text-decoration: underline;
        }

        .submit-btn {
          width: 100%;
          height: 48px;
          border-radius: 12px;
          border: none;
          background: #660059;
          color: #ffffff;
          font-size: 15.5px;
          font-weight: 700;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.3);
          transition: transform 0.12s ease, box-shadow 0.18s ease, background-color 0.18s ease;
        }

        .submit-btn:hover:not(:disabled) {
          background: #e615c0;
          transform: translateY(-1px);
          box-shadow: 0 12px 28px rgba(230, 21, 192, 0.38);
        }

        .submit-btn:active:not(:disabled) {
          transform: translateY(0);
        }

        .submit-btn:disabled {
          opacity: 0.65;
          cursor: not-allowed;
        }

        .btn-spinner {
          width: 18px;
          height: 18px;
          border-radius: 50%;
          border: 2.5px solid rgba(102, 0, 89, 0.25);
          border-top-color: #660059;
          animation: spin 0.8s linear infinite;
        }

        @keyframes spin {
          to {
            transform: rotate(360deg);
          }
        }

        @media (min-width: 640px) and (min-height: 561px) {
          .login-container {
            padding: 28px;
          }

          .glass-card {
            max-width: 540px;
            padding: 48px 48px;
          }
        }

        @media (min-width: 768px) and (min-height: 561px) {
          .login-container {
            padding: 36px;
          }

          .glass-card {
            max-width: 740px;
            min-height: 550px;
            border-radius: 32px;
            padding: 56px 72px;
          }

          .card-header {
            margin-bottom: 32px;
          }

          .avatar-ring {
            width: 104px;
            height: 104px;
            margin-bottom: 20px;
          }

          .avatar-icon {
            width: 46px;
            height: 46px;
          }

          .card-title {
            font-size: 28px;
          }

          .card-subtitle {
            font-size: 15px;
          }

          .field-group {
            margin-bottom: 20px;
          }

          .field-label {
            font-size: 14px;
          }

          .glass-input {
            height: 50px;
            font-size: 15px;
          }

          .form-options {
            font-size: 14px;
            margin-bottom: 28px;
          }

          .submit-btn {
            height: 50px;
            font-size: 16px;
          }
        }

        @media (max-height: 560px) {
          .login-container {
            padding: 12px;
          }
          .glass-card {
            max-width: 480px;
            padding: 22px 28px;
          }
          .card-header {
            margin-bottom: 14px;
          }
          .avatar-ring {
            width: 48px;
            height: 48px;
            margin-bottom: 8px;
          }
          .avatar-icon {
            width: 24px;
            height: 24px;
          }
          .field-group {
            margin-bottom: 12px;
          }
          .form-options {
            margin-bottom: 14px;
          }
        }
        .login-container {
          background: #fff;
          color: #241b24;
          padding: 0;
        }

        .login-layout {
          position: relative;
          width: 100%;
          min-height: 100dvh;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #fff;
          padding: 24px;
        }

        .login-container .glass-card {
          width: 100%;
          max-width: 520px;
          min-height: 0;
          padding: 48px 40px;
          border: 0;
          border-radius: 0;
          background: #fff;
          box-shadow: none;
          backdrop-filter: none;
        }
        .login-container .card-inner { max-width: 440px; }
        .login-brand { display: flex; align-items: center; justify-content: center; gap: 10px; margin-bottom: 22px; font-weight: 800; color: #530046; }
        .login-brand img { width: 38px; height: 38px; object-fit: contain; }
        .login-container .avatar-ring { display: none; }
        .login-container .card-title { font-size: 30px; }
        .login-container .card-subtitle { color: #737079; }
        .login-container .field-label { color: #3a3340; }
        .login-container .glass-input { background: #f5f6f8; border-color: #e7e4eb; color: #241b24; }
        .login-container .glass-input::placeholder { color: #85808a; }
        .login-container .glass-input:focus { background: #fff; }
        .login-container .remember-label { color: #514957; }
        .login-container .forgot-link { color: #74045f; }
        .login-container .submit-btn { background: #74045f; }
        .login-container .submit-btn:hover:not(:disabled) { background: #9c0985; }

        @media (max-width: 760px) {
          .login-container { padding: 0; background: #f8f3f9; }
          .login-layout { min-height: 100dvh; display: flex; flex-direction: column; gap: 0; padding: 0; border-radius: 0; box-shadow: none; overflow: hidden; background: #fcf9fd; }
          .login-layout::before, .login-layout::after { content: ''; position: absolute; z-index: 0; width: 70vw; height: 70vw; max-width: 330px; max-height: 330px; border-radius: 50%; pointer-events: none; filter: blur(36px); }
          .login-layout::before { top: -8%; right: -20%; background: rgba(222, 124, 199, .28); animation: login-drift-a 13s ease-in-out infinite alternate; }
          .login-layout::after { bottom: -8%; left: -24%; background: rgba(116, 4, 95, .14); animation: login-drift-b 17s ease-in-out infinite alternate; }
          @keyframes login-drift-a { to { transform: translate(-22vw, 18vh); } }
          @keyframes login-drift-b { to { transform: translate(30vw, -20vh); } }
          .login-container .glass-card { z-index: 1; max-width: none; padding: clamp(64px, 10vh, 100px) 26px 42px; margin: 0; flex: 1; justify-content: flex-start; background: transparent; }
          .login-brand { width: fit-content; margin: 0 auto 24px; padding: 8px 14px 8px 8px; border: 1px solid rgba(116, 4, 95, .12); border-radius: 999px; background: rgba(255,255,255,.78); box-shadow: 0 8px 24px rgba(116,4,95,.07); }
          .login-container .card-title { font-size: 28px; }
          .login-container .card-header { margin-bottom: 32px; }
          .login-container .card-header::after { content: ''; display: block; width: 48px; height: 3px; margin: 20px auto 0; border-radius: 99px; background: #a70b8a; }
          .login-container .field-label { font-size: 15px; }
          .login-container .glass-input { height: 52px; font-size: 16px; background: rgba(255,255,255,.9); border-color: #e7dce9; box-shadow: 0 4px 14px rgba(72,28,66,.04); }
          .login-container .form-options { font-size: 14px; }
          .login-container .submit-btn { height: 52px; font-size: 16px; box-shadow: 0 12px 24px rgba(116,4,95,.24); }
          @media (prefers-reduced-motion: reduce) { .login-layout::before, .login-layout::after { animation: none; } }
        }
      `}</style>

      <div className="login-layout">
      <div className="glass-card">
        <div className="card-inner">
          <div className="login-brand"><img src={logo} alt="" /><span>AI Dashcam Patrol</span></div>
          <div className="card-header">
            <div className="avatar-ring">
              <User className="avatar-icon" strokeWidth={1.7} />
            </div>
            <h1 className="card-title">เข้าสู่ระบบ</h1>
            <p className="card-subtitle">กรอกชื่อผู้ใช้และรหัสผ่านเพื่อเข้าใช้งานระบบ</p>
          </div>

          {apiError && (
            <div className="error-banner" role="alert">
              {apiError}
            </div>
          )}

          <form onSubmit={handleLogin} noValidate>
            <div className="field-group">
              <label htmlFor="username" className="field-label">
                ชื่อผู้ใช้งาน
              </label>
              <input
                id="username"
                type="text"
                autoComplete="username"
                placeholder="กรอกชื่อผู้ใช้งาน หรืออีเมล"
                value={username}
                onChange={(e) => {
                  setUsername(e.target.value)
                  setErrors((prev) => ({ ...prev, username: '' }))
                  setApiError('')
                }}
                className={`glass-input ${errors.username ? 'has-error' : ''}`}
              />
              {errors.username && <span className="field-error">{errors.username}</span>}
            </div>

            <div className="field-group">
              <label htmlFor="password" className="field-label">
                รหัสผ่าน
              </label>
              <div className="password-wrapper">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="กรอกรหัสผ่าน"
                  value={password}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    setErrors((prev) => ({ ...prev, password: '' }))
                    setApiError('')
                  }}
                  className={`glass-input ${errors.password ? 'has-error' : ''}`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'ซ่อนรหัสผ่าน' : 'แสดงรหัสผ่าน'}
                  className="eye-btn"
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {errors.password && <span className="field-error">{errors.password}</span>}
            </div>

            <div className="form-options">
              <label className="remember-label">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="remember-checkbox"
                />
                <span>จดจำชื่อผู้ใช้</span>
              </label>

              <Link to="/reset-password" className="forgot-link">
                ลืมรหัสผ่าน?
              </Link>
            </div>

            <button type="submit" className="submit-btn" disabled={isLoading}>
              {isLoading && <span className="btn-spinner" />}
              {isLoading ? 'กำลังเข้าสู่ระบบ...' : 'เข้าสู่ระบบ'}
            </button>
          </form>
        </div>
      </div>
      </div>
    </div>
  )
}
