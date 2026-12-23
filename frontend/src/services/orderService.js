import { apiRequest, unwrapEnvelope } from './api'

/**
 * Fetches a single customer order by ID from the orders API.
 * The backend exposes this read only under the restaurant-scoped route,
 * so both orderId and restaurantId are required.
 * Returns null when either ID is missing to avoid calling a dead endpoint.
 */
export async function getMyOrderById({ orderId, restaurantId }) {
  if (!orderId || !restaurantId) return null

  const endpoint = `/restaurants/${encodeURIComponent(restaurantId)}/orders/mine/${encodeURIComponent(orderId)}`

  const response = await apiRequest(endpoint, {
    method: 'GET',
  })

  const data = unwrapEnvelope(response, 'Failed to load order details.')
  return data?.order ?? data
}
