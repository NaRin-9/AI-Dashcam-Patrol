import { useState, useEffect } from 'react'
import {
  AlertCircle,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  User,
  Video,
} from 'lucide-react'
import { Link, useNavigate } from '@/routes/router'
import { useAuth } from '@/contexts/AuthContext'
import { homePathForRole } from '@/routes'
import logo from '@/assets/pea-logo.png'
import './LoginPage.css'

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
    if (!trimmedUsername) nextErrors.username = 'Username is required'
    if (!password) nextErrors.password = 'Password is required'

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
        msg = 'Invalid username/email or password'
      } else if (msg === 'account is deactivated') {
        msg = 'Account is deactivated'
      }
      setApiError(msg || 'Invalid username/email or password')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="login-container">
      <div className="login-layout">
        <aside className="login-showcase" aria-hidden="true">
          <div className="login-showcase-inner">
            <div className="showcase-topbar">
              <div className="showcase-brand">
                <div className="showcase-logo-wrap">
                  <img src={logo} alt="" />
                </div>
                <div className="showcase-brand-text">
                  <span className="showcase-brand-name">AI Dashcam Patrol</span>
                  <span className="showcase-brand-org">Provincial Electricity Authority</span>
                </div>
              </div>

              <div className="showcase-status-pill">
                <span className="showcase-status-dot" />
                <span>AI Vision Active</span>
              </div>
            </div>

            <div className="showcase-main">
              <div className="showcase-hero">
                <span className="showcase-eyebrow">Smart Fleet &amp; Grid Patrol</span>
                <h2 className="showcase-headline">
                  Smarter road patrol,{' '}
                  <span className="showcase-headline-accent">faster risk response.</span>
                </h2>
                <p className="showcase-desc">
                  Monitor patrol dashcam footage, detect power-line and roadside hazards automatically,
                  and manage field verification cases in one unified workspace.
                </p>
              </div>

              <div className="showcase-hud">
                <div className="hud-header">
                  <span className="hud-cam-id">
                    <span className="hud-rec-dot" />
                    <span>PATROL FEED · UNIT PEA-04</span>
                  </span>
                  <span className="hud-ai-badge">
                    <ShieldAlert size={12} />
                    <span>HAZARD DETECTED</span>
                  </span>
                </div>

                <div className="hud-viewport">
                  <svg
                    className="hud-scene-svg"
                    viewBox="0 0 520 172"
                    fill="none"
                    xmlns="http://www.w3.org/2000/svg"
                    preserveAspectRatio="xMidYMid slice"
                  >
                    <defs>
                      <linearGradient id="roadGlow" x1="260" y1="68" x2="260" y2="172" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#c914a8" stopOpacity="0.22" />
                        <stop offset="100%" stopColor="#1b0720" stopOpacity="0.05" />
                      </linearGradient>
                      <linearGradient id="horizonGlow" x1="260" y1="0" x2="260" y2="90" gradientUnits="userSpaceOnUse">
                        <stop offset="0%" stopColor="#74045f" stopOpacity="0.1" />
                        <stop offset="100%" stopColor="#e615c0" stopOpacity="0.32" />
                      </linearGradient>
                    </defs>

                    {/* Horizon ambient glow */}
                    <rect x="0" y="0" width="520" height="84" fill="url(#horizonGlow)" />
                    <line x1="0" y1="84" x2="520" y2="84" stroke="rgba(255,255,255,0.16)" strokeWidth="1" />

                    {/* Perspective patrol highway */}
                    <polygon points="218,84 302,84 446,172 74,172" fill="url(#roadGlow)" />
                    <line x1="218" y1="84" x2="74" y2="172" stroke="rgba(255,255,255,0.34)" strokeWidth="1.5" />
                    <line x1="302" y1="84" x2="446" y2="172" stroke="rgba(255,255,255,0.34)" strokeWidth="1.5" />
                    <line
                      x1="260"
                      y1="88"
                      x2="260"
                      y2="168"
                      stroke="#f4b120"
                      strokeOpacity="0.7"
                      strokeWidth="2"
                      strokeDasharray="8 10"
                    />

                    {/* Utility poles & power lines along right roadside */}
                    <g stroke="rgba(255,255,255,0.45)" strokeWidth="1.6" strokeLinecap="round">
                      <line x1="398" y1="26" x2="398" y2="132" />
                      <line x1="378" y1="36" x2="418" y2="36" />
                      <line x1="384" y1="48" x2="412" y2="48" />

                      <line x1="342" y1="48" x2="342" y2="108" strokeOpacity="0.65" />
                      <line x1="330" y1="54" x2="354" y2="54" strokeOpacity="0.65" />

                      <line x1="312" y1="62" x2="312" y2="94" strokeOpacity="0.4" />
                    </g>

                    {/* Power cables */}
                    <path d="M 380 36 Q 355 52 332 54 Q 320 62 306 64" stroke="rgba(255,255,255,0.28)" strokeWidth="1.2" fill="none" />
                    <path d="M 416 36 Q 380 54 352 54 Q 332 63 316 64" stroke="rgba(255,255,255,0.22)" strokeWidth="1.2" fill="none" />

                    {/* Vegetation / roadside foliage silhouette */}
                    <path
                      d="M 426 116 C 414 96 426 70 448 70 C 464 56 492 64 494 86 C 510 92 508 118 492 126 Z"
                      fill="rgba(244, 177, 32, 0.14)"
                      stroke="rgba(244, 177, 32, 0.4)"
                      strokeWidth="1.2"
                    />

                    {/* AI Detection Bounding Box around pole + encroaching branch */}
                    <g stroke="#f4b120" strokeWidth="2">
                      <rect
                        x="364"
                        y="22"
                        width="106"
                        height="98"
                        rx="6"
                        fill="rgba(244, 177, 32, 0.08)"
                        strokeOpacity="0.45"
                        strokeDasharray="4 4"
                      />
                      <path d="M 364 36 V 22 H 378" />
                      <path d="M 456 22 H 470 V 36" />
                      <path d="M 364 106 V 120 H 378" />
                      <path d="M 456 120 H 470 V 106" />
                    </g>

                    {/* Left roadside secondary pole marker */}
                    <g stroke="#e879f9" strokeWidth="1.5" strokeOpacity="0.7">
                      <rect x="122" y="56" width="54" height="54" rx="5" fill="rgba(232, 121, 249, 0.08)" strokeDasharray="3 3" />
                      <circle cx="149" cy="83" r="4" fill="#e879f9" />
                    </g>
                  </svg>

                  <div className="hud-scanline" />

                  <div className="hud-detect-tag">
                    <span>Vegetation Risk</span>
                    <span>96%</span>
                  </div>

                  <div className="hud-telemetry-bar">
                    <span className="hud-telemetry-item">
                      <MapPin size={12} />
                      <span>13.8514° N, 100.5621° E</span>
                    </span>
                    <span className="hud-telemetry-item">62 km/h · 30 FPS</span>
                  </div>
                </div>

                <div className="showcase-features">
                  <div className="showcase-feature-card">
                    <span className="showcase-feature-icon">
                      <Video size={15} />
                    </span>
                    <span className="showcase-feature-title">Auto Hazard AI</span>
                    <span className="showcase-feature-desc">Real-time dashcam video analysis</span>
                  </div>
                  <div className="showcase-feature-card">
                    <span className="showcase-feature-icon">
                      <MapPin size={15} />
                    </span>
                    <span className="showcase-feature-title">Geo-Tagged Routes</span>
                    <span className="showcase-feature-desc">Pinpointed GPS incident mapping</span>
                  </div>
                  <div className="showcase-feature-card">
                    <span className="showcase-feature-icon">
                      <ShieldCheck size={15} />
                    </span>
                    <span className="showcase-feature-title">Case Verification</span>
                    <span className="showcase-feature-desc">Streamlined review &amp; dispatch</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="showcase-footer">
              <span>© Provincial Electricity Authority (PEA)</span>
              <span className="showcase-footer-secure">
                <ShieldCheck size={14} />
                <span>Authorized Personnel Only</span>
              </span>
            </div>
          </div>
        </aside>

        <main className="login-form-panel">
          <div className="glass-card">
            <div className="card-inner">
              <div className="login-brand">
                <img src={logo} alt="" />
                <span>AI Dashcam Patrol</span>
              </div>

              <div className="card-header">
                <span className="portal-badge">
                  <ShieldCheck size={13} aria-hidden="true" />
                  <span>PEA Patrol Portal</span>
                </span>
                <h1 className="card-title">Sign in</h1>
                <p className="card-subtitle">Enter your credentials to continue</p>
              </div>

              {apiError && (
                <div className="error-banner" role="alert">
                  <AlertCircle size={16} className="error-banner-icon" aria-hidden="true" />
                  <span>{apiError}</span>
                </div>
              )}

              <form onSubmit={handleLogin} noValidate>
                <div className="field-group">
                  <label htmlFor="username" className="field-label">
                    Username
                  </label>
                  <div className="input-shell">
                    <span className="input-leading-icon" aria-hidden="true">
                      <User size={17} strokeWidth={1.9} />
                    </span>
                    <input
                      id="username"
                      type="text"
                      autoComplete="username"
                      placeholder="Enter your username or email"
                      aria-invalid={Boolean(errors.username)}
                      aria-describedby={errors.username ? 'username-error' : undefined}
                      value={username}
                      onChange={(e) => {
                        setUsername(e.target.value)
                        setErrors((prev) => ({ ...prev, username: '' }))
                        setApiError('')
                      }}
                      className={`glass-input ${errors.username ? 'has-error' : ''}`}
                    />
                  </div>
                  {errors.username && (
                    <span id="username-error" className="field-error">
                      {errors.username}
                    </span>
                  )}
                </div>

                <div className="field-group">
                  <label htmlFor="password" className="field-label">
                    Password
                  </label>
                  <div className="input-shell password-wrapper">
                    <span className="input-leading-icon" aria-hidden="true">
                      <Lock size={17} strokeWidth={1.9} />
                    </span>
                    <input
                      id="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      placeholder="Enter your password"
                      aria-invalid={Boolean(errors.password)}
                      aria-describedby={errors.password ? 'password-error' : undefined}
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
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      className="eye-btn"
                    >
                      {showPassword ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
                    </button>
                  </div>
                  {errors.password && (
                    <span id="password-error" className="field-error">
                      {errors.password}
                    </span>
                  )}
                </div>

                <div className="form-options">
                  <label className="remember-label">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="remember-checkbox"
                    />
                    <span>Remember me</span>
                  </label>

                  <Link to="/reset-password" className="forgot-link">
                    Forgot password?
                  </Link>
                </div>

                <button type="submit" className="submit-btn" disabled={isLoading}>
                  {isLoading ? (
                    <>
                      <span className="btn-spinner" aria-hidden="true" />
                      <span>Signing in...</span>
                    </>
                  ) : (
                    <>
                      <span>Sign in</span>
                      <ArrowRight size={17} className="submit-btn-arrow" aria-hidden="true" />
                    </>
                  )}
                </button>
              </form>

              <p className="card-footer-note">
                Having trouble signing in? Contact your department administrator.
              </p>
            </div>
          </div>
        </main>
      </div>
    </div>
  )
}
