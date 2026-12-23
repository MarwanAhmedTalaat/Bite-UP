import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import logo from '../assets/logo.jpg'
import { login, googleLogin, getCurrentUser } from '../services/authService'
import {
  apiRequest,
  clearAuth,
  getRoleFromAccessToken,
  isAccountUnavailableError,
  normalizeRole,
  storeUser,
  unwrapEnvelope,
} from '../services/api'
import './SignInPage.css'

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || ''
const GOOGLE_SCRIPT_SRC = 'https://accounts.google.com/gsi/client'

let googleScriptPromise = null

function loadGoogleIdentityScript() {
  if (window.google?.accounts?.id) {
    return Promise.resolve()
  }

  if (!googleScriptPromise) {
    googleScriptPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector(`script[src="${GOOGLE_SCRIPT_SRC}"]`)

      if (existing) {
        existing.addEventListener('load', () => resolve(), { once: true })
        existing.addEventListener(
          'error',
          () => {
            googleScriptPromise = null
            reject(new Error('Google script failed to load.'))
          },
          { once: true }
        )
        return
      }

      const script = document.createElement('script')
      script.src = GOOGLE_SCRIPT_SRC
      script.async = true
      script.defer = true
      script.onload = () => resolve()
      script.onerror = () => {
        googleScriptPromise = null
        script.remove()
        reject(new Error('Google script failed to load.'))
      }
      document.head.appendChild(script)
    })
  }

  return googleScriptPromise
}

// Use probes only when the login response, profile, and token have no role.
// A 403 or an error on a probe means "not that role". It is not a login failure.
async function probeUserRole() {
  try {
    await apiRequest('/admin/dashboard/overview', { method: 'GET' })
    return 'admin'
  } catch {
    // Not an admin, or the probe failed. Continue to the next probe.
  }

  try {
    const response = await apiRequest('/restaurants/mine', { method: 'GET' })
    const data = unwrapEnvelope(response)
    const restaurants = Array.isArray(data?.restaurants)
      ? data.restaurants
      : Array.isArray(data)
        ? data
        : []

    if (restaurants.length > 0) {
      return 'owner'
    }
  } catch {
    // Not an owner, or the probe failed. Continue to the default role.
  }

  return 'customer'
}

function getLoginErrorMessage(err) {
  const status = err?.status
  const message = err?.message

  if (status === 400) {
    return message || 'Please check your email, mobile number, and password.'
  }
  if (status === 401) {
    return message || 'Wrong email or mobile number, or wrong password. Please try again.'
  }
  if (status === 403) {
    return message || 'This account is not available. Please contact support.'
  }
  if (status === 409) {
    return message || 'This account already exists. Please sign in with your usual method.'
  }
  if (status === 429) {
    return message || 'Too many attempts. Please wait a moment and try again.'
  }
  if (status >= 500) {
    return 'The server is not responding right now. Please try again later.'
  }
  if (!status) {
    if (message && err?.name !== 'TypeError') return message
    return 'We could not reach the server. Check your connection and try again.'
  }
  return message || 'Login failed. Please try again.'
}

function getGoogleErrorMessage(err) {
  const status = err?.status
  const message = err?.message

  if (status === 400) {
    return message || 'Google sign-in failed. Please try again.'
  }
  if (status === 401) {
    return message || 'Google sign-in was rejected. Please try again.'
  }
  if (status === 403) {
    return message || 'This account is not allowed to sign in.'
  }
  if (status === 409) {
    return (
      message ||
      'An account with this email already exists. Please sign in with your password.'
    )
  }
  if (status === 429) {
    return message || 'Too many attempts. Please wait a moment and try again.'
  }
  if (status >= 500) {
    return 'The server is not responding right now. Please try again later.'
  }
  if (!status) {
    if (message && err?.name !== 'TypeError') return message
    return 'We could not reach the server. Check your connection and try again.'
  }
  return message || 'Google sign-in failed. Please try again.'
}

function SignInPage() {
  const navigate = useNavigate()
  const location = useLocation()
  const [identifier, setIdentifier] = useState(
    () => location.state?.registeredEmail || ''
  )
  const [password, setPassword] = useState('')
  const [rememberDevice, setRememberDevice] = useState(false)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(() =>
    location.state?.signupSuccess
      ? 'Account created successfully! Please sign in.'
      : ''
  )
  const credentialHandledRef = useRef(false)
  const credentialCallbackRef = useRef(null)

  const finishLogin = useCallback(
    async (response) => {
      const authData = unwrapEnvelope(response, 'Login failed. Please try again.')

      if (!authData?.accessToken) {
        throw new Error('Login failed: the server did not return a session. Please try again.')
      }

      // Store tokens
      sessionStorage.setItem('accessToken', authData.accessToken)

      if (authData.csrfToken) {
        sessionStorage.setItem('csrfToken', authData.csrfToken)
      }

      // Read the user directly from the login response. Use the profile only as a fallback.
      let user = authData.user

      if (!user) {
        try {
          const profile = await getCurrentUser()
          user = profile?.user ?? profile ?? null
        } catch {
          user = null
        }
      }

      // Role order: response user.role, then JWT payload hint, then probes.
      let role = normalizeRole(user?.role) || getRoleFromAccessToken()

      if (!role) {
        role = await probeUserRole()
      }

      // Store the resolved role with the user so the Navbar does not probe again.
      storeUser(
        {
          ...(user || {}),
          role,
        },
        rememberDevice
      )

      if (role === 'admin') {
        navigate('/admin/dashboard', { replace: true })
        return
      }

      if (role === 'owner') {
        navigate('/owner/dashboard', { replace: true })
        return
      }

      // Customer or any other non-privileged role goes to the home page.
      navigate('/', { replace: true })
    },
    [navigate, rememberDevice]
  )

  const handleGoogleCredential = useCallback(
    async (credentialResponse) => {
      credentialHandledRef.current = true

      const idToken = credentialResponse?.credential

      if (!idToken) {
        setGoogleLoading(false)
        setError('Google sign-in failed. Please try again.')
        return
      }

      try {
        const authData = await googleLogin(idToken)
        await finishLogin(authData)
      } catch (err) {
        if (isAccountUnavailableError(err)) {
          clearAuth()
        }
        setError(getGoogleErrorMessage(err))
      } finally {
        setGoogleLoading(false)
      }
    },
    [finishLogin]
  )

  useEffect(() => {
    credentialCallbackRef.current = handleGoogleCredential
  }, [handleGoogleCredential])

  useEffect(() => {
    return () => {
      window.google?.accounts?.id?.cancel?.()
    }
  }, [])

  const handleSubmit = async (e) => {
    e.preventDefault()

    setError('')
    setSuccess('')
    setLoading(true)

    try {
      // Step 1: Login
      const response = await login(identifier, password)
      await finishLogin(response)
    } catch (err) {
      if ([400, 401, 403, 409, 429].includes(err?.status)) {
        console.error('Login failed:', err.status, err.message)
      }
      if (isAccountUnavailableError(err)) {
        clearAuth()
      }
      setError(getLoginErrorMessage(err))
    } finally {
      setLoading(false)
    }
  }

  const handleGoogleClick = async () => {
    setError('')
    setSuccess('')

    if (!GOOGLE_CLIENT_ID) {
      setError(
        'Google sign-in is not configured. Add VITE_GOOGLE_CLIENT_ID to the frontend environment.'
      )
      return
    }

    setGoogleLoading(true)
    credentialHandledRef.current = false

    try {
      await loadGoogleIdentityScript()

      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: (response) => credentialCallbackRef.current?.(response),
        auto_select: false,
        cancel_on_tap_outside: true,
      })

      window.google.accounts.id.prompt((notification) => {
        if (credentialHandledRef.current) {
          return
        }

        if (notification.isNotDisplayed()) {
          setGoogleLoading(false)
          setError(
            'Google sign-in could not open. Please try again or sign in with your email and password.'
          )
          return
        }

        if (
          notification.isSkippedMoment() ||
          (notification.isDismissedMoment() &&
            notification.getDismissedReason() !== 'credential_returned')
        ) {
          setGoogleLoading(false)
          setError('Google sign-in was cancelled.')
        }
      })
    } catch {
      setGoogleLoading(false)
      setError(
        'Could not load Google sign-in. Check your connection and try again.'
      )
    }
  }

  return (
    <div className="signin-page">

      <Navbar />

      <main className="signin-container">

        <div className="signin-breadcrumb">
          Home / Sign In
        </div>

        <div className="signin-card">
          <div className="signin-logo">
            <img src={logo} alt="Fill the Tank Logo" />
          </div>
          <h1>Welcome Back!</h1>

          <p>
            Sign in to order from your favorite local restaurants.
          </p>

          {error && (
            <div className="alert alert-danger" role="alert">
              {error}
            </div>
          )}

          {success && (
            <div className="alert alert-success" role="alert">
              {success}
            </div>
          )}

          <form onSubmit={handleSubmit}>

            <label>Email or Mobile Number</label>

            <div className="signin-input-group">
              <input
                type="text"
                placeholder="Enter your email or mobile number"
                autoComplete="username"
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                required
              />
            </div>

            <label>Password</label>
            <input
              type="password"
              placeholder="Enter your password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
            <div className="signin-options">
              <label>
                <input
                  type="checkbox"
                  name="rememberDevice"
                  checked={rememberDevice}
                  onChange={(e) => setRememberDevice(e.target.checked)}
                />
                Remember this device
              </label>

              <Link to="/forgot-password">Forgot Password?</Link>
            </div>

            <button
              type="submit"
              className="signin-button"
              disabled={loading || googleLoading}
            >
              {loading ? 'Signing In...' : 'Sign In'}
            </button>

          </form>

          <div className="signin-divider">
            Or continue with
          </div>

          <button
            type="button"
            className="google-button"
            onClick={handleGoogleClick}
            disabled={googleLoading || loading}
          >
            <span className="google-icon">G</span>
            {googleLoading ? 'Signing In with Google...' : 'Continue with Google'}
          </button>

          <div className="create-account">
            Don't have an account?
            <Link to="/signup"> Create Account</Link>
          </div>

        </div>

      </main>

      <Footer />

    </div>
  )
}

export default SignInPage
