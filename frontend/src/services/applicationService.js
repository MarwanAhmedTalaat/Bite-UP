import { apiRequest, unwrapEnvelope } from './api'

const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  'https://filltank-api-production.up.railway.app/api'

const DRAFT_TOKEN_KEY_PREFIX = 'restaurantApplicationDraftToken:'

export function saveDraftToken(applicationId, draftToken) {
  if (!applicationId || !draftToken) return
  sessionStorage.setItem(`${DRAFT_TOKEN_KEY_PREFIX}${applicationId}`, draftToken)
}

export function getDraftToken(applicationId) {
  if (!applicationId) return ''
  return sessionStorage.getItem(`${DRAFT_TOKEN_KEY_PREFIX}${applicationId}`) || ''
}

export function clearDraftToken(applicationId) {
  if (!applicationId) return
  sessionStorage.removeItem(`${DRAFT_TOKEN_KEY_PREFIX}${applicationId}`)
}

function buildError(data, status) {
  const error = new Error(
    data?.message || data?.error || `Request failed with status ${status}`
  )
  error.status = status
  error.data = data
  return error
}

async function parseBody(response) {
  const text = await response.text()
  try {
    return text ? JSON.parse(text) : null
  } catch {
    return { message: text }
  }
}

// Guest calls must not send an Authorization header. The backend rejects a
// guest draft when a signed-in user is attached.
async function guestRequest(endpoint, { method = 'GET', body, draftToken } = {}) {
  const headers = { 'x-client-type': 'web' }

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  if (draftToken) {
    headers['x-application-draft-token'] = draftToken
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })

  if (response.status === 204) return null

  const data = await parseBody(response)

  if (!response.ok) {
    throw buildError(data, response.status)
  }

  return data
}

export async function createGuestApplicationDraft(payload) {
  const response = await guestRequest('/restaurant-applications', {
    method: 'POST',
    body: payload,
  })

  const data = unwrapEnvelope(response, 'Could not create the application draft.')
  saveDraftToken(data?.applicationId, data?.draftToken)
  return data
}

export async function createMyApplicationDraft(payload) {
  const response = await apiRequest('/restaurant-applications/mine', {
    method: 'POST',
    body: JSON.stringify(payload),
  })

  const data = unwrapEnvelope(response, 'Could not create the application draft.')
  if (data?.draftToken) {
    saveDraftToken(data.applicationId, data.draftToken)
  }
  return data
}

export async function getMyApplications() {
  const response = await apiRequest('/restaurant-applications/mine', {
    method: 'GET',
  })

  return unwrapEnvelope(response, 'Could not load your applications.')?.applications || []
}

export async function presignDocumentUpload({
  applicationId,
  documentId,
  authenticated = false,
  draftToken = '',
}) {
  const endpoint = `/restaurant-applications/${encodeURIComponent(
    applicationId
  )}/uploads/${encodeURIComponent(documentId)}/presign`

  const response = authenticated
    ? await apiRequest(endpoint, { method: 'POST' })
    : await guestRequest(endpoint, {
        method: 'POST',
        draftToken: draftToken || getDraftToken(applicationId),
      })

  return unwrapEnvelope(response, 'Could not prepare the document upload.')
}

// Upload the raw file to S3 with the exact presigned headers.
// No Authorization header and no cookies are sent.
export function uploadFileToS3(presigned, file, onProgress) {
  return new Promise((resolve, reject) => {
    if (!presigned?.url) {
      reject(new Error('The upload link is missing.'))
      return
    }

    const xhr = new XMLHttpRequest()
    xhr.open('PUT', presigned.url)

    const headers = presigned.headers || {}
    Object.entries(headers).forEach(([key, value]) => {
      if (value === undefined || value === null) return
      if (key.toLowerCase() === 'authorization') return
      try {
        xhr.setRequestHeader(key, String(value))
      } catch {
        // The browser sets Content-Length itself from the file size.
      }
    })

    if (xhr.upload && typeof onProgress === 'function') {
      xhr.upload.onprogress = (event) => {
        if (event.lengthComputable && event.total > 0) {
          onProgress(Math.round((event.loaded / event.total) * 100))
        }
      }
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve()
      } else {
        reject(
          buildError(
            { message: `The file upload failed with status ${xhr.status}.` },
            xhr.status
          )
        )
      }
    }

    xhr.onerror = () => {
      reject(new Error('The file upload failed. Check your connection and try again.'))
    }

    xhr.onabort = () => {
      reject(new Error('The file upload was cancelled.'))
    }

    xhr.send(file)
  })
}

export async function submitApplication(
  applicationId,
  { authenticated = false, draftToken = '' } = {}
) {
  const endpoint = `/restaurant-applications/${encodeURIComponent(
    applicationId
  )}/submit`

  const response = authenticated
    ? await apiRequest(endpoint, { method: 'POST' })
    : await guestRequest(endpoint, {
        method: 'POST',
        draftToken: draftToken || getDraftToken(applicationId),
      })

  return unwrapEnvelope(response, 'Could not submit the application.')
}

export async function deleteDraftApplication(
  applicationId,
  { authenticated = false, draftToken = '' } = {}
) {
  const endpoint = `/restaurant-applications/${encodeURIComponent(
    applicationId
  )}/draft`

  if (authenticated) {
    await apiRequest(endpoint, { method: 'DELETE' })
  } else {
    await guestRequest(endpoint, {
      method: 'DELETE',
      draftToken: draftToken || getDraftToken(applicationId),
    })
  }

  clearDraftToken(applicationId)
}

export async function activateOwnerAccount({ token, newPassword }) {
  const response = await apiRequest('/auth/owner-activation/activate', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
  })

  return unwrapEnvelope(response, 'Could not activate the owner account.')
}

export async function resendOwnerActivation({ email }) {
  const response = await apiRequest('/auth/owner-activation/resend', {
    method: 'POST',
    body: JSON.stringify({ email }),
  })

  return unwrapEnvelope(response, 'Could not resend the activation email.')
}
