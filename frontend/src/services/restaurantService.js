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

// Get all public restaurants
export async function getRestaurants() {
  const response = await apiRequest('/restaurants', {
    method: 'GET',
  })

  return unwrapEnvelope(response)?.restaurants || []
}

// Get a public restaurant by ID
export async function getPublicRestaurant(restaurantId) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}`,
    {
      method: 'GET',
    }
  )

  const data = unwrapEnvelope(response)
  return data?.restaurant ?? data
}

// Public menu categories (customer and guest discovery)
export async function getPublicMenuCategories(restaurantId) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/menu/categories`,
    {
      method: 'GET',
    }
  )

  return unwrapEnvelope(response)?.categories || []
}

// Public menu items and combos (customer and guest discovery)
export async function getPublicMenuItems(restaurantId, filters = {}) {
  const query = buildQuery({
    categoryId: filters.categoryId,
  })

  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/menu/items${query}`,
    {
      method: 'GET',
    }
  )

  return unwrapEnvelope(response)?.items || []
}

// Public offers for a restaurant
export async function getPublicRestaurantOffers(restaurantId) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/offers/public`,
    {
      method: 'GET',
    }
  )

  return unwrapEnvelope(response)?.offers || []
}

// Public reviews for a restaurant
export async function getPublicRestaurantReviews(restaurantId, filters = {}) {
  const query = buildQuery({
    page: filters.page,
    limit: filters.limit,
  })

  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/reviews${query}`,
    {
      method: 'GET',
    }
  )

  const data = unwrapEnvelope(response)
  return {
    reviews: data?.reviews || [],
    summary: data?.summary || null,
    pagination: data?.pagination || null,
  }
}

// Get restaurants owned by the logged-in user
export async function getMyRestaurants() {
  const response = await apiRequest('/restaurants/mine', {
    method: 'GET',
  })

  return unwrapEnvelope(response)?.restaurants || []
}

// Get owner dashboard overview (no query params)
export async function getOwnerDashboardOverview(restaurantId) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/dashboard/overview`,
    {
      method: 'GET',
    }
  )

  const data = unwrapEnvelope(response)
  return data?.overview ?? data
}

// Get owner dashboard insights (strict params: from, to, limit)
export async function getOwnerDashboardInsights(restaurantId, filters = {}) {
  const query = buildQuery({
    from: filters.from,
    to: filters.to,
    limit: filters.limit,
  })

  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/dashboard/insights${query}`,
    {
      method: 'GET',
    }
  )

  const data = unwrapEnvelope(response)
  return data?.insights ?? data
}

// Get orders for a specific restaurant (returns { orders, pagination, counts })
export async function getRestaurantOrders(restaurantId, filters = {}) {
  const query = buildQuery({
    status: filters.status,
    issue: filters.issue,
    from: filters.from,
    to: filters.to,
    page: filters.page,
    limit: filters.limit,
  })

  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/dashboard/orders${query}`,
    {
      method: 'GET',
    }
  )

  return unwrapEnvelope(response)
}

// Update restaurant order status
export async function updateOrderStatus(restaurantId, orderId, status) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/orders/${encodeURIComponent(orderId)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }
  )

  return unwrapEnvelope(response)?.order
}

// Get restaurant menu items for management
export async function getRestaurantMenuItems(restaurantId, filters = {}) {
  const query = buildQuery({
    categoryId: filters.categoryId,
    type: filters.type,
  })

  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/menu/management/items${query}`,
    {
      method: 'GET',
    }
  )

  return unwrapEnvelope(response)?.items || []
}

// Get restaurant menu categories
export async function getRestaurantMenuCategories(restaurantId) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/menu/management/categories`,
    {
      method: 'GET',
    }
  )

  return unwrapEnvelope(response)?.categories || []
}

// Create a new restaurant menu item
export async function createRestaurantMenuItem(restaurantId, itemData) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/menu/management/items`,
    {
      method: 'POST',
      body: JSON.stringify(itemData),
    }
  )

  return unwrapEnvelope(response)?.item
}

// Create a restaurant menu category
export async function createRestaurantMenuCategory(restaurantId, categoryData) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/menu/management/categories`,
    {
      method: 'POST',
      body: JSON.stringify(categoryData),
    }
  )

  return unwrapEnvelope(response)?.category
}

// Update menu item availability
export async function updateMenuItemAvailability(
  restaurantId,
  itemId,
  isAvailable
) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/menu/management/items/${encodeURIComponent(itemId)}/availability`,
    {
      method: 'PATCH',
      body: JSON.stringify({ isAvailable }),
    }
  )

  return unwrapEnvelope(response)?.item
}

// Update menu item
export async function updateRestaurantMenuItem(
  restaurantId,
  itemId,
  itemData
) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/menu/management/items/${encodeURIComponent(itemId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(itemData),
    }
  )

  return unwrapEnvelope(response)?.item
}

// Delete menu item
export async function deleteRestaurantMenuItem(restaurantId, itemId) {
  await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/menu/management/items/${encodeURIComponent(itemId)}`,
    {
      method: 'DELETE',
    }
  )
}

// Update menu category
export async function updateRestaurantMenuCategory(
  restaurantId,
  categoryId,
  categoryData
) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/menu/management/categories/${encodeURIComponent(categoryId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(categoryData),
    }
  )

  return unwrapEnvelope(response)?.category
}

// Delete menu category
export async function deleteRestaurantMenuCategory(
  restaurantId,
  categoryId
) {
  await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/menu/management/categories/${encodeURIComponent(categoryId)}`,
    { method: 'DELETE' }
  )
}

// Offers management
export async function getRestaurantOffers(restaurantId, filters = {}) {
  const query = buildQuery({
    targetType: filters.targetType,
    isActive: filters.isActive,
  })

  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/offers${query}`,
    {
      method: 'GET',
    }
  )

  return unwrapEnvelope(response)?.offers || []
}

export async function createRestaurantOffer(restaurantId, offerData) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/offers`,
    {
      method: 'POST',
      body: JSON.stringify(offerData),
    }
  )

  return unwrapEnvelope(response)?.offer
}

export async function updateRestaurantOffer(restaurantId, offerId, offerData) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/offers/${encodeURIComponent(offerId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(offerData),
    }
  )

  return unwrapEnvelope(response)?.offer
}

export async function setRestaurantOfferStatus(
  restaurantId,
  offerId,
  isActive
) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/offers/${encodeURIComponent(offerId)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ isActive }),
    }
  )

  return unwrapEnvelope(response)?.offer
}

export async function deleteRestaurantOffer(restaurantId, offerId) {
  await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/offers/${encodeURIComponent(offerId)}`,
    {
      method: 'DELETE',
    }
  )
}

// Staff & Roles management
export async function getRestaurantStaff(restaurantId) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/staff`,
    {
      method: 'GET',
    }
  )

  return unwrapEnvelope(response)?.staffMembers || []
}

export async function addRestaurantStaff(restaurantId, staffData) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/staff`,
    {
      method: 'POST',
      body: JSON.stringify(staffData),
    }
  )

  return unwrapEnvelope(response)?.staffMember
}

export async function updateRestaurantStaff(restaurantId, staffId, staffData) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/staff/${encodeURIComponent(staffId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(staffData),
    }
  )

  return unwrapEnvelope(response)?.staffMember
}

export async function removeRestaurantStaff(restaurantId, staffId) {
  await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/staff/${encodeURIComponent(staffId)}`,
    {
      method: 'DELETE',
    }
  )
}

// Update restaurant profile
export async function updateRestaurantProfile(restaurantId, restaurantData) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(restaurantData),
    }
  )

  return unwrapEnvelope(response)?.restaurant
}

// Update restaurant availability
export async function updateRestaurantAvailability(restaurantId, isOpen) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/availability`,
    {
      method: 'PATCH',
      body: JSON.stringify({ isOpen }),
    }
  )

  return unwrapEnvelope(response)?.restaurant
}

// Notifications
export async function getOwnerNotifications(filters = {}) {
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

export async function markOwnerNotificationRead(notificationId) {
  const response = await apiRequest(
    `/notifications/${encodeURIComponent(notificationId)}/read`,
    {
      method: 'PATCH',
    }
  )

  return unwrapEnvelope(response)?.notification
}

export async function markAllOwnerNotificationsRead() {
  const response = await apiRequest('/notifications/read-all', {
    method: 'PATCH',
  })

  return unwrapEnvelope(response)
}

// Create a cart or get the existing active cart
export async function createCart(restaurantId) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/cart`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  )

  return unwrapEnvelope(response)?.cart
}

// Get customer's latest cart
export async function getCart(restaurantId) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/cart`,
    {
      method: 'GET',
    }
  )

  return unwrapEnvelope(response)?.cart
}

// Update cart item quantity
export async function updateCartItemQuantity(
  restaurantId,
  itemId,
  quantity
) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/cart/items/${encodeURIComponent(itemId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    }
  )

  return unwrapEnvelope(response)?.cart
}

// Remove cart item
export async function removeCartItem(restaurantId, itemId) {
  await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/cart/items/${encodeURIComponent(itemId)}`,
    {
      method: 'DELETE',
    }
  )
}

// Lock cart before checkout
export async function checkoutCart(restaurantId) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/cart/checkout`,
    {
      method: 'POST',
    }
  )

  return unwrapEnvelope(response)?.summary
}

// Create order from locked cart
export async function createOrder(restaurantId) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/orders`,
    {
      method: 'POST',
      body: JSON.stringify({}),
    }
  )

  return unwrapEnvelope(response)?.order
}

// Add item to cart
export async function addCartItem(restaurantId, itemId, quantity = 1) {
  const response = await apiRequest(
    `/restaurants/${encodeURIComponent(restaurantId)}/cart/items`,
    {
      method: 'POST',
      body: JSON.stringify({ itemId, quantity }),
    }
  )

  return unwrapEnvelope(response)?.cart
}
