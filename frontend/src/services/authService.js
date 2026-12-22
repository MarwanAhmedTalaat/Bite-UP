import { apiRequest } from './api'

export async function login(identifier, password) {
  const response = await apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify({
      identifier,
      password,
    }),
  })

  return response
}
export async function getCurrentUser() {
  const response = await apiRequest('/users/profile', {
    method: 'GET',
  })

  return response
}
export async function register(userData) {
  const response = await apiRequest('/auth/register', {
    method: 'POST',
    body: JSON.stringify(userData),
  });

  return response;
}