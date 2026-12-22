import { apiRequest, unwrapEnvelope } from './api'

// The admin dashboard uses two response envelopes:
// - `{ success: true, data: ... }` (dashboard, notifications, logout)
// - `{ status: "success", data: ... }` (users, sessions legacy envelope)
// Errors arrive as `{ success: false, message }` and are thrown by apiRequest.

function buildQuery(params) {
  const search = new URLSearchParams()

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value))
    }
  })

  const query = search.toString()
  return query ? `?${query}` : ''
}

export async function getAdminOverview() {
  const response = await apiRequest('/admin/dashboard/overview', {
    method: 'GET',
  })

  return unwrapEnvelope(response)?.overview
}

export async function getAdminRestaurants(filters = {}) {
  const query = buildQuery({
    status: filters.status,
    approval: filters.approval,
    page: filters.page,
    limit: filters.limit,
  })
  const response = await apiRequest(`/admin/dashboard/restaurants${query}`, {
    method: 'GET',
  })

  return unwrapEnvelope(response)
}

export async function updateRestaurantStatus(restaurantId, payload) {
  const response = await apiRequest(
    `/admin/dashboard/restaurants/${encodeURIComponent(restaurantId)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  )

  return unwrapEnvelope(response)?.restaurant
}

// Strict query params only: status, issue, from, to, page, limit.
export async function getAdminOrders(filters = {}) {
  const query = buildQuery({
    status: filters.status,
    issue: filters.issue,
    from: filters.from,
    to: filters.to,
    page: filters.page,
    limit: filters.limit,
  })
  const response = await apiRequest(`/admin/dashboard/orders${query}`, {
    method: 'GET',
  })

  return unwrapEnvelope(response)
}

// Strict query params only: role, accountStatus, page, limit.
export async function getAdminUsers(filters = {}) {
  const query = buildQuery({
    role: filters.role,
    accountStatus: filters.accountStatus,
    page: filters.page,
    limit: filters.limit,
  })
  const response = await apiRequest(`/users${query}`, {
    method: 'GET',
  })

  return unwrapEnvelope(response)
}

export async function getAdminProfile() {
  const response = await apiRequest('/users/profile', {
    method: 'GET',
  })

  return unwrapEnvelope(response)?.user
}

export async function updateAdminProfile(payload) {
  const response = await apiRequest('/users/profile', {
    method: 'PATCH',
    body: JSON.stringify(payload),
  })

  return unwrapEnvelope(response)?.user
}

export async function getAdminSessions() {
  const response = await apiRequest('/sessions', {
    method: 'GET',
  })

  const data = unwrapEnvelope(response)
  return Array.isArray(data?.sessions) ? data.sessions : []
}

export async function revokeAdminSession(sessionId) {
  await apiRequest(`/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  })
}

export async function revokeAllAdminSessions() {
  const response = await apiRequest('/sessions', {
    method: 'DELETE',
  })

  return unwrapEnvelope(response)?.revokedCount ?? 0
}

export async function logoutAdmin() {
  const csrfToken = sessionStorage.getItem('csrfToken')

  try {
    await apiRequest('/auth/logout', {
      method: 'POST',
      headers: csrfToken ? { 'x-csrf-token': csrfToken } : {},
    })
  } finally {
    sessionStorage.removeItem('accessToken')
    sessionStorage.removeItem('csrfToken')
  }
}

// Strict query params only: page, limit, unreadOnly.
export async function getNotifications(filters = {}) {
  const query = buildQuery({
    page: filters.page,
    limit: filters.limit,
    unreadOnly: filters.unreadOnly,
  })
  const response = await apiRequest(`/notifications${query}`, {
    method: 'GET',
  })

  return unwrapEnvelope(response)
}

export async function markNotificationRead(notificationId) {
  const response = await apiRequest(
    `/notifications/${encodeURIComponent(notificationId)}/read`,
    {
      method: 'PATCH',
    }
  )

  return unwrapEnvelope(response)?.notification
}

export async function markAllNotificationsRead() {
  const response = await apiRequest('/notifications/read-all', {
    method: 'PATCH',
  })

  return unwrapEnvelope(response)
}
