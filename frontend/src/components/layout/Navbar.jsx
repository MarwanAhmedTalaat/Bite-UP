import { useEffect, useRef, useState } from 'react'
import logo from '../../assets/logo.jpg'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  clearAuth,
  getRoleFromAccessToken,
  getStoredUser,
  isAccountUnavailableError,
  normalizeRole,
  storeUser,
} from '../../services/api'
import { getCurrentUser, logout } from '../../services/authService'
import { isValidAvatarUrl } from '../../services/profileService'
import './Navbar.css'

function getInitials(user) {
  const first = user?.firstName?.[0] || ''
  const last = user?.lastName?.[0] || ''
  const initials = `${first}${last}`.toUpperCase()

  if (initials) return initials

  const fallback = user?.email?.[0] || user?.name?.[0] || ''
  return fallback ? fallback.toUpperCase() : 'U'
}

function getDisplayName(user) {
  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ')
  return fullName || user?.name || user?.email || 'Account'
}

function getRoleLabel(user) {
  const role = String(user?.role || '').toLowerCase()
  if (!role) return 'Member'
  return role.charAt(0).toUpperCase() + role.slice(1)
}

function getDashboardPath(user) {
  const role = String(user?.role || '').toLowerCase()
  if (role === 'owner') return '/owner/dashboard'
  if (role === 'admin') return '/admin/dashboard'
  return null
}

function getDashboardLabel(role) {
  return role === 'admin' ? 'Admin Dashboard' : 'Owner Dashboard'
}

function readStoredUserWithRole() {
  const stored = getStoredUser()
  if (!stored) return null

  const role = normalizeRole(stored.role) || getRoleFromAccessToken()
  return role ? { ...stored, role } : stored
}

function Navbar() {
  const navigate = useNavigate()
  const location = useLocation()
  const [user, setUser] = useState(() => readStoredUserWithRole())
  const [menuOpen, setMenuOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const menuRef = useRef(null)

  // Sync auth state with storage changes made by sign-in or logout.
  useEffect(() => {
    function handleAuthChange() {
      setUser(readStoredUserWithRole())
    }

    window.addEventListener('authchange', handleAuthChange)
    return () => window.removeEventListener('authchange', handleAuthChange)
  }, [])

  // Recover the session through the refresh cookie, or confirm the stored user.
  useEffect(() => {
    let active = true

    async function syncUser() {
      try {
        const profile = await getCurrentUser()
        const serverUser = profile?.user ?? profile ?? null

        if (!active) return

        if (serverUser) {
          // Keep the role resolved at sign-in when the profile response omits it.
          const role =
            normalizeRole(serverUser.role) ||
            getRoleFromAccessToken() ||
            normalizeRole(getStoredUser()?.role)
          const mergedUser = role ? { ...serverUser, role } : serverUser

          storeUser(mergedUser)
          setUser(mergedUser)
        }
      } catch (err) {
        if (!active) return

        if (import.meta.env.DEV) {
          console.error('Navbar session sync failed:', err)
        }

        // Only clear the session when the account itself is unavailable.
        // A transient 401/403 or network error keeps the stored user.
        if (isAccountUnavailableError(err)) {
          clearAuth()
          setUser(null)
        } else {
          setUser(readStoredUserWithRole())
        }
      }
    }

    syncUser()

    return () => {
      active = false
    }
  }, [])

  // Close the avatar menu on outside click or Escape.
  useEffect(() => {
    if (!menuOpen) return undefined

    function handleMouseDown(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false)
      }
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setMenuOpen(false)
      }
    }

    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [menuOpen])

  function handleSectionClick(section) {
    return (event) => {
      setMobileOpen(false)

      if (location.pathname === '/') {
        event.preventDefault()
        const target = document.getElementById(section)

        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' })
          window.history.replaceState(null, '', `/#${section}`)
        }
      }
    }
  }

  async function handleLogout() {
    setLoggingOut(true)

    try {
      await logout()
    } catch {
      // The logout helper clears local auth state even when the request fails.
    } finally {
      clearAuth()
      setUser(null)
      setMenuOpen(false)
      setLoggingOut(false)
      navigate('/', { replace: true })
    }
  }

  const dashboardPath = getDashboardPath(user)
  const role = String(user?.role || '').toLowerCase()
  const isHome = location.pathname === '/'
  const isRestaurants = location.pathname.startsWith('/restaurants')
  const isProfile = location.pathname === '/profile'
  const isCart = location.pathname === '/cart'
  const isAbout = location.pathname === '/about'
  const isContact = location.pathname === '/contact'
  const isPartner =
    location.pathname === '/partner-with-us' ||
    location.pathname === '/owner/activate'

  return (
    <nav className="navbar navbar-expand-lg bg-white px-4 py-3 site-navbar">
      <div className="container-fluid">

        {/* Logo */}
        <Link
          className="navbar-brand d-flex align-items-center gap-2"
          to="/"
          onClick={() => setMobileOpen(false)}
        >
          <img src={logo} alt="Fill the Tank Logo" height="55" />

          <div>
            <strong>Fill the Tank</strong>
            <small className="d-block text-muted">
              NUBARIA FOOD HUB
            </small>
          </div>
        </Link>

        {/* Mobile Toggle */}
        <button
          className="navbar-toggler"
          type="button"
          aria-controls="navbarContent"
          aria-expanded={mobileOpen}
          aria-label="Toggle navigation"
          onClick={() => setMobileOpen((open) => !open)}
        >
          <span className="navbar-toggler-icon"></span>
        </button>

        {/* Navbar Links */}
        <div
          className={`collapse navbar-collapse navbar-drawer ${
            mobileOpen ? 'drawer-open' : ''
          }`}
          id="navbarContent"
        >

          <ul className="navbar-nav mx-auto mb-2 mb-lg-0">

            <li className="nav-item">
              <Link
                className={`nav-link nav-underline ${isHome ? 'active' : ''}`}
                to="/"
                onClick={() => setMobileOpen(false)}
              >
                Home
              </Link>
            </li>

            <li className="nav-item">
              <Link
                className={`nav-link nav-underline ${isRestaurants ? 'active' : ''}`}
                to="/restaurants"
                onClick={() => setMobileOpen(false)}
              >
                Restaurants
              </Link>
            </li>

            <li className="nav-item">
              <Link
                className={`nav-link nav-underline ${isAbout ? 'active' : ''}`}
                to="/about"
                onClick={handleSectionClick('about')}
              >
                About Us
              </Link>
            </li>

            <li className="nav-item">
              <Link
                className={`nav-link nav-underline ${isContact ? 'active' : ''}`}
                to="/contact"
                onClick={handleSectionClick('contact')}
              >
                Contact
              </Link>
            </li>

            <li className="nav-item">
              <Link
                className={`nav-link nav-underline ${isPartner ? 'active' : ''}`}
                to="/partner-with-us"
                onClick={() => setMobileOpen(false)}
              >
                Partner With Us
              </Link>
            </li>

          </ul>

          {/* Right Side */}
          <div className="d-flex align-items-center gap-3 navbar-actions">

            <Link
              to="/cart"
              className={`nav-link nav-underline ${isCart ? 'active' : ''}`}
              onClick={() => setMobileOpen(false)}
            >
              Cart
            </Link>

            {user ? (
              <div className="position-relative" ref={menuRef}>
                <button
                  type="button"
                  className="btn p-0 border-0 d-flex align-items-center gap-2 navbar-avatar-btn"
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  aria-label="Account menu"
                  onClick={() => setMenuOpen((open) => !open)}
                >
                  {isValidAvatarUrl(user.avatar) ? (
                    <img
                      src={user.avatar}
                      alt={getDisplayName(user)}
                      width="40"
                      height="40"
                      className="navbar-avatar"
                    />
                  ) : (
                    <span aria-hidden="true" className="navbar-avatar navbar-avatar-initials">
                      {getInitials(user)}
                    </span>
                  )}
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="position-absolute end-0 mt-2 bg-white border rounded shadow-sm py-2 navbar-user-menu"
                  >
                    <div className="px-3 pb-2 border-bottom">
                      <strong className="d-block text-truncate">
                        {getDisplayName(user)}
                      </strong>
                      <small className="text-muted">{getRoleLabel(user)}</small>
                    </div>

                    <Link
                      role="menuitem"
                      to="/profile"
                      className={`dropdown-item px-3 py-2 ${isProfile ? 'active' : ''}`}
                      onClick={() => {
                        setMenuOpen(false)
                        setMobileOpen(false)
                      }}
                    >
                      My Profile
                    </Link>

                    {dashboardPath && (
                      <Link
                        role="menuitem"
                        to={dashboardPath}
                        className="dropdown-item px-3 py-2"
                        onClick={() => {
                          setMenuOpen(false)
                          setMobileOpen(false)
                        }}
                      >
                        {getDashboardLabel(role)}
                      </Link>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      className="dropdown-item px-3 py-2 text-danger"
                      onClick={handleLogout}
                      disabled={loggingOut}
                    >
                      {loggingOut ? 'Logging Out...' : 'Log Out'}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <>
                <Link
                  to="/signin"
                  className="nav-link nav-underline"
                  onClick={() => setMobileOpen(false)}
                >
                  Sign In
                </Link>

                <Link
                  to="/signup"
                  className="btn signup-nav-btn"
                  onClick={() => setMobileOpen(false)}
                >
                  Create Account
                </Link>
              </>
            )}

          </div>
        </div>
      </div>
    </nav>
  )
}

export default Navbar
