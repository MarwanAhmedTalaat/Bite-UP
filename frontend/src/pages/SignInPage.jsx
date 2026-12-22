import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import logo from '../assets/logo.jpg'
import { login } from '../services/authService'
import { apiRequest } from '../services/api'
import './SignInPage.css'
import { Link } from 'react-router-dom'

function SignInPage() {
  const navigate = useNavigate()
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')
    const handleSubmit = async (e) => {
  e.preventDefault()

  setError('')
  setSuccess('')
  setLoading(true)

  try {
    // Step 1: Login
    const response = await login(identifier, password)

    const authData = response.data ?? response

    if (!authData.accessToken) {
      throw new Error('Login failed: Access token is missing.')
    }

    // Step 2: Store tokens
    sessionStorage.setItem('accessToken', authData.accessToken)

    if (authData.csrfToken) {
      sessionStorage.setItem('csrfToken', authData.csrfToken)
    }

    // Step 3: Check Admin capability
    try {
      await apiRequest('/admin/dashboard/overview')

      // Admin access granted
      navigate('/admin/dashboard')
      return

    } catch (error) {
      if (error.status !== 403) {
        throw error
      }
    }

    // Step 4: Check Owner capability
    try {
      await apiRequest('/restaurants/mine')

      // Owner access granted
      navigate('/owner/dashboard')
      return

    } catch (error) {
      if (error.status !== 403) {
        throw error
      }
    }

    // Step 5: Default Customer
    navigate('/')

  } catch (err) {
    setError(err.message || 'Login failed. Please try again.')
  } finally {
    setLoading(false)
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
                <input type="checkbox" />
                Remember this device
              </label>

              <Link to="/forgot-password">Forgot Password?</Link>
            </div>

            <button
              type="submit"
               className="signin-button"
               disabled={loading} >
             {loading ? 'Signing In...' : 'Sign In'}
            </button>

          </form>

          <div className="signin-divider">
            Or continue with
          </div>

          <button type="button" className="google-button">
            <span className="google-icon">G</span>
                Continue with Google
          </button>

          <div className="create-account">
            Don't have an account?
            <a href="#create-account"> Create Account</a>
          </div>

        </div>

      </main>

      <Footer />

    </div>
  )
}

export default SignInPage