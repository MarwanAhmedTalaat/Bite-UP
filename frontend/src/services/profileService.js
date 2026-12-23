import { apiRequest, unwrapEnvelope } from './api'

// Get logged-in user's profile
export async function getProfile() {
  const response = await apiRequest('/users/profile', {
    method: 'GET',
  })

  return unwrapEnvelope(response, 'Failed to load your profile.')
}

// Update user's profile
export async function updateProfile(profileData) {
  const response = await apiRequest('/users/profile', {
    method: 'PATCH',
    body: JSON.stringify(profileData),
  })

  return unwrapEnvelope(response, 'Failed to update your profile.')
}