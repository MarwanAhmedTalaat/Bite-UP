import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  sendResetCode,
  verifyResetCode,
  resetPassword,
} from '../services/authService'
import './ForgotPasswordPage.css'

export default function ForgotPasswordPage() {
  const navigate = useNavigate()

  const [step, setStep] = useState('email')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [infoMessage, setInfoMessage] = useState('')

  const isValidEmail = (value) =>
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())

  // Send reset code
  const handleSendCode = async (e) => {
    e.preventDefault()
    setError('')
    setInfoMessage('')

    const cleanEmail = email.trim()

    if (!isValidEmail(cleanEmail)) {
      setError('Please enter a valid email address.')
      return
    }

    try {
      setLoading(true)

      const response = await sendResetCode(cleanEmail)

      setInfoMessage(
        response?.data?.message ||
        'If an account exists with this email, a reset code has been sent.'
      )

      setStep('verify')
    } catch (err) {
      setError(err.message || 'Unable to send verification code.')
    } finally {
      setLoading(false)
    }
  }

  // Verify OTP
  const handleVerifyCode = async (e) => {
    e.preventDefault()
    setError('')

    const cleanCode = code.trim().toUpperCase()

    if (!/^[A-Z0-9]{6}$/.test(cleanCode)) {
      setError('Please enter the valid 6-character verification code.')
      return
    }

    try {
      setLoading(true)

      await verifyResetCode(email.trim(), cleanCode)

      setCode(cleanCode)
      setStep('reset')
    } catch (err) {
      setError(err.message || 'Invalid or expired verification code.')
    } finally {
      setLoading(false)
    }
  }

  // Reset password
  const handleResetPassword = async (e) => {
    e.preventDefault()
    setError('')

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.')
      return
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }

    try {
      setLoading(true)

      await resetPassword(email.trim(), code.trim(), newPassword)

      setStep('done')
    } catch (err) {
      setError(err.message || 'Unable to reset password.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <main className="auth-page forgot-password-page">

      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/">Home</Link>
        <span>/</span>
        <Link to="/signin">Sign In</Link>
        <span>/</span>
        <span aria-current="page">Forgot Password</span>
      </nav>

      <section className="auth-card" aria-labelledby="auth-title">

        {step === 'email' && (
          <>
            <h1 id="auth-title">Forgot Password?</h1>

            <p className="auth-subtitle">
              Enter your email to reset your password.
            </p>

            <form onSubmit={handleSendCode} noValidate>

              <label htmlFor="reset-email" className="field-label">
                Email Address
              </label>

              <input
                id="reset-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                autoComplete="email"
                required
              />

              {error && <p className="field-error">{error}</p>}

              <button
                type="submit"
                className="primary-btn"
                disabled={loading}
              >
                {loading ? 'Sending...' : 'Send Verification Code →'}
              </button>

            </form>
          </>
        )}

        {step === 'verify' && (
          <>
            <h1 id="auth-title">Verify Code</h1>

            <p className="auth-subtitle">{infoMessage}</p>

            <form onSubmit={handleVerifyCode} noValidate>

              <label htmlFor="verify-code" className="field-label">
                Verification Code
              </label>

              <input
                id="verify-code"
                type="text"
                value={code}
                onChange={(e) =>
                  setCode(e.target.value.toUpperCase().slice(0, 6))
                }
                placeholder="Enter 6-character code"
                maxLength={6}
                required
              />

              {error && <p className="field-error">{error}</p>}

              <button
                type="submit"
                className="primary-btn"
                disabled={loading}
              >
                {loading ? 'Verifying...' : 'Verify Code →'}
              </button>

              <button
                type="button"
                className="link-btn"
                onClick={handleSendCode}
                disabled={loading}
              >
                Resend Code
              </button>

            </form>
          </>
        )}

        {step === 'reset' && (
          <>
            <h1 id="auth-title">Set New Password</h1>

            <p className="auth-subtitle">
              Choose a new password for your account.
            </p>

            <form onSubmit={handleResetPassword} noValidate>

              <label htmlFor="new-password" className="field-label">
                New Password
              </label>

              <input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                required
              />

              <label htmlFor="confirm-password" className="field-label">
                Confirm Password
              </label>

              <input
                id="confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                required
              />

              {error && <p className="field-error">{error}</p>}

              <button
                type="submit"
                className="primary-btn"
                disabled={loading}
              >
                {loading ? 'Saving...' : 'Reset Password →'}
              </button>

            </form>
          </>
        )}

        {step === 'done' && (
          <>
            <h1 id="auth-title">Password Updated</h1>

            <p className="auth-subtitle">
              Your password has been reset successfully.
            </p>

            <button
              type="button"
              className="primary-btn"
              onClick={() => navigate('/signin')}
            >
              Back to Sign In
            </button>
          </>
        )}

        <div className="auth-footer-link">
          <Link to="/signin">← Back to Sign In</Link>
        </div>

      </section>
    </main>
  )
}