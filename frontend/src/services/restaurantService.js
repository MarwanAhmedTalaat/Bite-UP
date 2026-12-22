import { apiRequest } from './api'

// Get all public restaurants
export async function getRestaurants() {
  const response = await apiRequest('/restaurants', {
    method: 'GET',
  })

  return response.data.restaurants
}
// Get restaurants owned by the logged-in user
export async function getMyRestaurants() {
  const response = await apiRequest('/restaurants/mine', {
    method: 'GET',
  })

  return response.data.restaurants
}
// Get orders for a specific restaurant
export async function getRestaurantOrders(restaurantId) {
  const response = await apiRequest(
    `/restaurants/${restaurantId}/dashboard/orders`,
    {
      method: 'GET',
    }
  )

  return response.data.orders
}

// Update restaurant order status
export async function updateOrderStatus(restaurantId, orderId, status) {
  const response = await apiRequest(
    `/restaurants/${restaurantId}/orders/${orderId}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }
  )

  return response.data.order
}
// Get restaurant menu items for management
export async function getRestaurantMenuItems(restaurantId) {
  const response = await apiRequest(
    `/restaurants/${restaurantId}/menu/management/items`,
    {
      method: 'GET',
    }
  )

  return response.data.items
}

// Get restaurant menu categories
export async function getRestaurantMenuCategories(restaurantId) {
  const response = await apiRequest(
    `/restaurants/${restaurantId}/menu/management/categories`,
    {
      method: 'GET',
    }
  )

  return response.data.categories
}
// Create a new restaurant menu item
export async function createRestaurantMenuItem(restaurantId, itemData) {
  const response = await apiRequest(
    `/restaurants/${restaurantId}/menu/management/items`,
    {
      method: 'POST',
      body: JSON.stringify(itemData),
    }
  )

  return response.data.item
}
// Create a restaurant menu category
export async function createRestaurantMenuCategory(restaurantId, categoryData) {
  const response = await apiRequest(
    `/restaurants/${restaurantId}/menu/management/categories`,
    {
      method: 'POST',
      body: JSON.stringify(categoryData),
    }
  )

  return response.data.category
}
// Update menu item availability
export async function updateMenuItemAvailability(
  restaurantId,
  itemId,
  isAvailable
) {
  const response = await apiRequest(
    `/restaurants/${restaurantId}/menu/management/items/${itemId}/availability`,
    {
      method: 'PATCH',
      body: JSON.stringify({ isAvailable }),
    }
  )

  return response.data.item
}
// Update menu item
export async function updateRestaurantMenuItem(
  restaurantId,
  itemId,
  itemData
) {
  const response = await apiRequest(
    `/restaurants/${restaurantId}/menu/management/items/${itemId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(itemData),
    }
  )

  return response.data.item
}

// Delete menu item
export async function deleteRestaurantMenuItem(restaurantId, itemId) {
  await apiRequest(
    `/restaurants/${restaurantId}/menu/management/items/${itemId}`,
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
    `/restaurants/${restaurantId}/menu/management/categories/${categoryId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(categoryData),
    }
  )

  return response.data.category
}

// Delete menu category
export async function deleteRestaurantMenuCategory(
  restaurantId,
  categoryId
) {
  await apiRequest(
    `/restaurants/${restaurantId}/menu/management/categories/${categoryId}`,
    { method: 'DELETE' }
  )
}
// Update restaurant profile
export async function updateRestaurantProfile(restaurantId, restaurantData) {
  const response = await apiRequest(
    `/restaurants/${restaurantId}`,
    {
      method: 'PATCH',
      body: JSON.stringify(restaurantData),
    }
  )

  return response.data.restaurant
}

// Update restaurant availability
export async function updateRestaurantAvailability(restaurantId, isOpen) {
  const response = await apiRequest(
    `/restaurants/${restaurantId}/availability`,
    {
      method: 'PATCH',
      body: JSON.stringify({ isOpen }),
    }
  )

  return response.data.restaurant
}