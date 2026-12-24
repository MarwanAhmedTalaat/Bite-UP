const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  'https://filltank-api-production.up.railway.app/api'

let refreshPromise = null

const AUTH_USER_KEY = 'authUser'
const AUTH_ENDPOINTS = new Set([
  '/auth/login',
  '/auth/google',
  '/auth/register',
  '/auth/refresh',
  '/auth/logout',
  '/auth/forgot-password',
  '/auth/verify-reset-otp',
  '/auth/reset-password',
])

function notifyAuthChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('authchange'))
  }
}

export function normalizeRole(role) {
  const value = String(role || '').trim().toLowerCase()
  if (value === 'admin' || value === 'owner' || value === 'customer') {
    return value
  }
  return ''
}

// Decode a JWT payload on the client as a role hint only. The server still enforces access.
export function decodeAccessToken(token) {
  if (typeof token !== 'string') return null

  const parts = token.split('.')
  if (parts.length < 2) return null

  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/')
    const padded = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=')
    const payload = JSON.parse(atob(padded))

    if (!payload || typeof payload !== 'object') return null

    if (typeof payload.exp === 'number' && payload.exp * 1000 < Date.now()) {
      return null
    }

    return payload
  } catch {
    return null
  }
}

// Read the role hint from the current access token, if one exists.
export function getRoleFromAccessToken() {
  const token = sessionStorage.getItem('accessToken')
  const payload = decodeAccessToken(token)
  if (!payload) return ''
  return normalizeRole(payload.role ?? payload.user?.role)
}

// True only for a 403 that says the account itself is disabled, inactive, or deleted.
export function isAccountUnavailableError(error) {
  if (error?.status !== 403) return false

  const message = String(error?.message || '').toLowerCase()
  return /disabled|inactive|deleted|unavailable|suspended|blocked|banned|not available/.test(
    message
  )
}

export function getStoredUser() {
  try {
    const raw =
      sessionStorage.getItem(AUTH_USER_KEY) ||
      localStorage.getItem(AUTH_USER_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

export function storeUser(user, remember) {
  const keepInLocalStorage =
    remember === undefined
      ? Boolean(localStorage.getItem(AUTH_USER_KEY))
      : Boolean(remember)

  sessionStorage.removeItem(AUTH_USER_KEY)
  localStorage.removeItem(AUTH_USER_KEY)

  if (user) {
    const raw = JSON.stringify(user)
    if (keepInLocalStorage) {
      localStorage.setItem(AUTH_USER_KEY, raw)
    } else {
      sessionStorage.setItem(AUTH_USER_KEY, raw)
    }
  }

  notifyAuthChange()
}

export function unwrapEnvelope(response, fallbackMessage = 'Request failed.') {
  if (!response) return null

  if (response.success === false) {
    throw new Error(response.message || fallbackMessage)
  }

  return response.data ?? response
}

async function parseResponse(response) {
  const responseText = await response.text()

  try {
    return responseText ? JSON.parse(responseText) : null
  } catch {
    return { message: responseText }
  }
}

export function clearAuth() {
  sessionStorage.removeItem('accessToken')
  sessionStorage.removeItem('csrfToken')
  sessionStorage.removeItem(AUTH_USER_KEY)
  localStorage.removeItem(AUTH_USER_KEY)
  notifyAuthChange()
}

async function refreshAccessToken() {
  if (refreshPromise) {
    return refreshPromise
  }

  refreshPromise = (async () => {
    try {
      const csrfToken = sessionStorage.getItem('csrfToken')

      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'x-client-type': 'web',
          ...(csrfToken ? { 'x-csrf-token': csrfToken } : {}),
        },
      })

      const data = await parseResponse(response)

      if (!response.ok) {
        const error = new Error(data?.message || 'Token refresh failed.')
        error.status = response.status
        error.data = data
        error.isAuthRejected =
          response.status === 400 ||
          response.status === 401 ||
          response.status === 403
        throw error
      }

      const authData = data?.data ?? data

      if (!authData?.accessToken) {
        throw new Error('Refresh response did not include an access token.')
      }

      sessionStorage.setItem('accessToken', authData.accessToken)

      if (authData.csrfToken) {
        sessionStorage.setItem('csrfToken', authData.csrfToken)
      }

      return authData.accessToken
    } catch (error) {
      // Clear stored auth only when the server rejects the refresh itself.
      // Network errors and 5xx responses must not wipe the local session.
      if (error?.isAuthRejected) {
        clearAuth()
      }
      throw error
    } finally {
      refreshPromise = null
    }
  })()

  return refreshPromise
}

export async function apiRequest(endpoint, options = {}) {
  const makeRequest = (token) => {
    const headers = {
      'Content-Type': 'application/json',
      'x-client-type': 'web',
      ...options.headers,
    }

    if (token) {
      headers.Authorization = `Bearer ${token}`
    }

    return fetch(`${API_BASE_URL}${endpoint}`, {
      ...options,
      credentials: 'include',
      headers,
    })
  }

  let accessToken = sessionStorage.getItem('accessToken')
  let response = await makeRequest(accessToken)

  const canRefresh = !AUTH_ENDPOINTS.has(endpoint)

  if (response.status === 401 && canRefresh) {
    try {
      accessToken = await refreshAccessToken()
      response = await makeRequest(accessToken)
    } catch {
      // Keep the original 401 response when the session cannot be refreshed.
    }
  }

  const data = await parseResponse(response)

  if (!response.ok) {
    const error = new Error(
      data?.message ||
      data?.error ||
      `Request failed with status ${response.status}`
    )

    error.status = response.status
    error.data = data

    throw error
  }

  return data
}
