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

// Headers the browser controls, or that must never go to the storage host.
const FORBIDDEN_UPLOAD_HEADERS = new Set([
  'authorization',
  'cookie',
  'cookie2',
  'host',
  'content-length',
  'connection',
  'keep-alive',
  'transfer-encoding',
  'upgrade',
  'via',
  'te',
  'trailer',
  'proxy-authorization',
  'proxy-authenticate',
  'accept-charset',
  'accept-encoding',
  'access-control-request-headers',
  'access-control-request-method',
  'date',
  'dnt',
  'expect',
  'origin',
  'referer',
  'user-agent',
  'x-http-method',
  'x-http-method-override',
])

function parseStorageError(responseText) {
  const text = String(responseText || '').trim()
  if (!text) return { code: '', message: '' }

  try {
    const data = JSON.parse(text)

    if (typeof data === 'string') return { code: '', message: data }

    const nestedError =
      data?.error && typeof data.error === 'object' ? data.error : null
    const code =
      data?.Code ||
      data?.code ||
      data?.errorCode ||
      nestedError?.code ||
      (typeof data?.error === 'string' ? data.error : '') ||
      ''
    const message =
      data?.Message ||
      data?.message ||
      nestedError?.message ||
      (typeof data?.error === 'string' ? data?.message || '' : '') ||
      ''

    return { code: String(code), message: String(message) }
  } catch {
    // Not JSON. S3 and R2 usually return an XML error body.
  }

  const codeMatch = text.match(/<Code>([^<]+)<\/Code>/i)
  const messageMatch = text.match(/<Message>([^<]+)<\/Message>/i)

  return {
    code: codeMatch ? codeMatch[1].trim() : '',
    message: messageMatch ? messageMatch[1].trim() : '',
  }
}

function buildUploadError({ status, statusText, responseText, code, message, network }) {
  const error = new Error(message)
  error.upload = true
  error.status = status
  error.code = code || ''
  error.details = {
    status,
    statusText: statusText || '',
    code: code || '',
    message: message || '',
    response: String(responseText || '').slice(0, 500),
    ...(network ? { network: true } : {}),
  }
  return error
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
    // Never attach cookies or credentials to the storage request.
    xhr.withCredentials = false

    const fileContentType = String(file?.type || '').trim()
    const presignedHeaders =
      presigned.headers && typeof presigned.headers === 'object'
        ? presigned.headers
        : {}

    // Only use headers from the presign response. Drop headers the browser
    // forbids and never send Authorization. Keep Content-Type aligned with the
    // file type that was used to create and presign the document.
    let hasContentType = false

    Object.entries(presignedHeaders).forEach(([key, value]) => {
      if (value === undefined || value === null) return

      const lower = key.toLowerCase()

      if (FORBIDDEN_UPLOAD_HEADERS.has(lower)) {
        if (lower !== 'content-length') {
          console.warn(`Skipped upload header "${key}" (not allowed by the browser).`)
        }
        return
      }

      let headerValue = String(value)
      if (lower === 'content-type') {
        hasContentType = true
        if (fileContentType) headerValue = fileContentType
      }

      try {
        xhr.setRequestHeader(key, headerValue)
      } catch (err) {
        console.warn(
          `Could not set upload header "${key}": ${err?.message || err}`
        )
      }
    })

    if (fileContentType && !hasContentType) {
      try {
        xhr.setRequestHeader('Content-Type', fileContentType)
      } catch (err) {
        console.warn(
          `Could not set upload Content-Type: ${err?.message || err}`
        )
      }
    }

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
        return
      }

      const storageError = parseStorageError(xhr.responseText)
      const codePart = storageError.code ? ` [${storageError.code}]` : ''
      const reason =
        storageError.message ||
        xhr.statusText ||
        'No error message from the storage service.'

      reject(
        buildUploadError({
          status: xhr.status,
          statusText: xhr.statusText,
          responseText: xhr.responseText,
          code: storageError.code,
          message: `Upload failed (HTTP ${xhr.status})${codePart}: ${reason}`,
        })
      )
    }

    xhr.onerror = () => {
      const offline =
        typeof navigator !== 'undefined' && navigator.onLine === false
      const message = offline
        ? 'Upload failed: you appear to be offline. Check your connection and try again.'
        : 'Upload failed: network or CORS error (HTTP status 0). Check the storage bucket CORS rules and your connection.'

      reject(
        buildUploadError({
          status: 0,
          statusText: xhr.statusText,
          responseText: xhr.responseText,
          message,
          network: true,
        })
      )
    }

    xhr.onabort = () => {
      reject(
        buildUploadError({
          status: 0,
          statusText: 'aborted',
          message: 'Upload was cancelled.',
        })
      )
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

// Admin review helpers. Backend routes live under /restaurant-applications/admin.
const ADMIN_APPLICATION_STATUSES = ['pending', 'approved', 'rejected']

export async function listAdminApplications({
  status = '',
  page = 1,
  limit = 20,
} = {}) {
  const search = new URLSearchParams()
  const statusValue = String(status || '').toLowerCase()

  if (ADMIN_APPLICATION_STATUSES.includes(statusValue)) {
    search.set('status', statusValue)
  }
  if (page) search.set('page', String(page))
  if (limit) search.set('limit', String(limit))

  const query = search.toString()
  const response = await apiRequest(
    `/restaurant-applications/admin${query ? `?${query}` : ''}`,
    {
      method: 'GET',
    }
  )

  return unwrapEnvelope(response, 'Could not load applications.')?.applications || []
}

export async function getAdminApplication(applicationId) {
  const response = await apiRequest(
    `/restaurant-applications/admin/${encodeURIComponent(applicationId)}`,
    {
      method: 'GET',
    }
  )

  return unwrapEnvelope(response, 'Could not load the application.')?.application || null
}

export async function getAdminApplicationDocumentUrl(applicationId, documentId) {
  const response = await apiRequest(
    `/restaurant-applications/admin/${encodeURIComponent(
      applicationId
    )}/documents/${encodeURIComponent(documentId)}/download-url`,
    {
      method: 'POST',
    }
  )

  return unwrapEnvelope(response, 'Could not create the document link.')
}

export async function approveAdminApplication(applicationId) {
  const response = await apiRequest(
    `/restaurant-applications/admin/${encodeURIComponent(applicationId)}/approve`,
    {
      method: 'POST',
    }
  )

  return unwrapEnvelope(response, 'Could not approve the application.')
}

export async function rejectAdminApplication(applicationId, reason) {
  const response = await apiRequest(
    `/restaurant-applications/admin/${encodeURIComponent(applicationId)}/reject`,
    {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }
  )

  return unwrapEnvelope(response, 'Could not reject the application.')?.application || null
}
