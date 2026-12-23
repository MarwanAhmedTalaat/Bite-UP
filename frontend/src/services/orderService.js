import { apiRequest, unwrapEnvelope } from './api'

function buildQuery(params = {}) {
  const search = new URLSearchParams()

  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.set(key, String(value))
    }
  })

  const query = search.toString()
  return query ? `?${query}` : ''
}

function toSafeTime(value) {
  if (!value) return 0
  const time = new Date(value).getTime()
  return Number.isFinite(time) ? time : 0
}

function normalizeOrderList(value) {
  if (!Array.isArray(value)) return []
  return value.filter((order) => order && typeof order === 'object' && !Array.isArray(order))
}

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

/**
 * Lists the signed-in customer's orders for a specific restaurant.
 */
export async function getMyOrdersForRestaurant(restaurantId, filters = {}) {
  if (!restaurantId) return { orders: [], pagination: null }

  const query = buildQuery({
    status: filters.status,
    page: filters.page || 1,
    limit: filters.limit || 50,
  })

  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/orders/mine${query}`,
    {
      method: 'GET',
    }
  )

  const data = unwrapEnvelope(response, 'Failed to load your orders.')
  return {
    orders: normalizeOrderList(data?.orders),
    pagination: data?.pagination || null,
  }
}

/**
 * Fetches all signed-in customer orders across public restaurants,
 * attaching restaurant metadata and sorting newest first.
 */
export async function getAllMyOrders(filters = {}) {
  const restaurantsResponse = await apiRequest('/restaurants?page=1&limit=50', {
    method: 'GET',
  })
  const restaurantsData = unwrapEnvelope(
    restaurantsResponse,
    'Failed to load restaurants for order history.'
  )
  const restaurants = Array.isArray(restaurantsData?.restaurants)
    ? restaurantsData.restaurants.filter(
        (restaurant) => restaurant && typeof restaurant === 'object'
      )
    : []

  if (restaurants.length === 0) return []

  const results = await Promise.allSettled(
    restaurants.map(async (restaurant) => {
      const restaurantId = restaurant?._id || restaurant?.id
      if (!restaurantId) return []

      const { orders } = await getMyOrdersForRestaurant(restaurantId, {
        status: filters.status,
        page: 1,
        limit: 50,
      })

      return normalizeOrderList(orders).map((order) => ({
        ...order,
        restaurantId: order.restaurantId || restaurantId,
        restaurantName:
          order.restaurantName || restaurant.name || 'Restaurant',
        restaurantLogo: order.restaurantLogo ?? restaurant.logo ?? null,
      }))
    })
  )

  // If every request failed, report the error so the caller keeps old data.
  if (results.length > 0 && results.every((result) => result.status === 'rejected')) {
    const firstFailure = results.find((result) => result.status === 'rejected')
    throw firstFailure?.reason || new Error('Failed to load your orders.')
  }

  const allOrders = []
  results.forEach((result) => {
    if (result.status === 'fulfilled' && Array.isArray(result.value)) {
      allOrders.push(...normalizeOrderList(result.value))
    }
  })

  allOrders.sort((a, b) => toSafeTime(b?.createdAt) - toSafeTime(a?.createdAt))

  return allOrders
}

/**
 * Cancels a customer's pending order.
 * Backend only allows cancellation when order status is "pending".
 */
export async function cancelMyOrder({ orderId, restaurantId }) {
  if (!orderId || !restaurantId) {
    throw new Error('Order ID and restaurant ID are required to cancel an order.')
  }

  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/orders/mine/${encodeURIComponent(orderId)}/cancel`,
    {
      method: 'PATCH',
    }
  )

  const data = unwrapEnvelope(response, 'Failed to cancel your order.')
  const order = data?.order ?? data
  return order && typeof order === 'object' ? order : {}
}
