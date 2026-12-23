const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  'https://filltank-api-production.up.railway.app/api'

let refreshPromise = null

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
        throw new Error(data?.message || 'Token refresh failed.')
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
      clearAuth()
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

  if (response.status === 401 && accessToken && endpoint !== '/auth/refresh') {
    accessToken = await refreshAccessToken()
    response = await makeRequest(accessToken)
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
