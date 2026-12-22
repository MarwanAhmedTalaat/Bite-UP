import { apiRequest } from './api'

export async function getAdminOverview() {
  const response = await apiRequest('/admin/dashboard/overview', {
    method: 'GET',
  })

  return response.data.overview
}

export async function getAdminRestaurants(filters = {}) {
  const params = new URLSearchParams()

  if (filters.status) params.set('status', filters.status)
  if (filters.approval) params.set('approval', filters.approval)
  if (filters.page) params.set('page', String(filters.page))
  if (filters.limit) params.set('limit', String(filters.limit))

  const query = params.toString()
  const response = await apiRequest(
    `/admin/dashboard/restaurants${query ? `?${query}` : ''}`,
    {
      method: 'GET',
    }
  )

  return response.data
}

export async function updateRestaurantStatus(restaurantId, payload) {
  const response = await apiRequest(
    `/admin/dashboard/restaurants/${encodeURIComponent(restaurantId)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  )

  return response.data.restaurant
}
