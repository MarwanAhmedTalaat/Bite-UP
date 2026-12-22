import { apiRequest, clearAuth } from './api'

export async function login(identifier, password) {
  const response = await apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      identifier,
      password,
    }),
  })

  return response
}
export async function getCurrentUser() {
  const response = await apiRequest('/users/profile', {
    method: 'GET',
  })

  return response
}
export async function register(userData) {
  const response = await apiRequest('/auth/register', {
    method: 'POST',
    body: JSON.stringify(userData),
  });

  return response;
}
export async function logout() {
  try {
    await apiRequest('/sessions', {
      method: 'DELETE',
    })
  } finally {
    sessionStorage.removeItem('accessToken')
    sessionStorage.removeItem('csrfToken')
  }
}
// Send password reset code
export async function sendResetCode(email) {
  return await apiRequest('/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })
}

// Verify password reset OTP
export async function verifyResetCode(email, otp) {
  return await apiRequest('/auth/verify-reset-otp', {
    method: 'POST',
    body: JSON.stringify({ email, otp }),
  })
}

// Reset password
export async function resetPassword(email, otp, newPassword) {
  return await apiRequest('/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ email, otp, newPassword }),
  })
}