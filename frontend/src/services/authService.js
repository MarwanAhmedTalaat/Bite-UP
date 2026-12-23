import { apiRequest, clearAuth, unwrapEnvelope } from './api'

export async function login(identifier, password) {
  const response = await apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      identifier,
      password,
    }),
  })

  return unwrapEnvelope(response, 'Login failed. Please try again.')
}

export async function googleLogin(idToken) {
  const response = await apiRequest('/auth/google', {
    method: 'POST',
    body: JSON.stringify({ idToken }),
  })

  return unwrapEnvelope(response, 'Google sign-in failed. Please try again.')
}

export async function getCurrentUser() {
  const response = await apiRequest('/users/profile', {
    method: 'GET',
  })

  return unwrapEnvelope(response, 'Failed to load the current user.')
}
export async function register(userData) {
  const response = await apiRequest('/auth/register', {
    method: 'POST',
    body: JSON.stringify(userData),
  });

  return unwrapEnvelope(response, 'Registration failed. Please try again.');
}
export async function logout() {
  const csrfToken = sessionStorage.getItem('csrfToken')

  try {
    await apiRequest('/auth/logout', {
      method: 'POST',
      headers: csrfToken ? { 'x-csrf-token': csrfToken } : {},
    })
  } finally {
    clearAuth()
  }
}
// Send password reset code
export async function sendResetCode(email) {
  const response = await apiRequest('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })

  return unwrapEnvelope(response, 'Could not send the reset code. Please try again.')
}

// Verify password reset OTP
export async function verifyResetCode(email, otp) {
  const response = await apiRequest('/auth/verify-reset-otp', {
    method: 'POST',
    body: JSON.stringify({ email, otp }),
  })

  return unwrapEnvelope(response, 'Invalid or expired verification code.')
}

// Reset password
export async function resetPassword(email, otp, newPassword) {
  const response = await apiRequest('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ email, otp, newPassword }),
  })

  return unwrapEnvelope(response, 'Unable to reset password.')
}
