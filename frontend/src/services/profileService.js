import { apiRequest } from './api'

// Get logged-in user's profile
export async function getProfile() {
  return await apiRequest('/users/profile', {
    method: 'GET',
  })
}

// Update user's profile
export async function updateProfile(profileData) {
  return await apiRequest('/users/profile', {
    method: 'PATCH',
    body: JSON.stringify(profileData),
  })
}