import {
  apiRequest,
  getRoleFromAccessToken,
  getStoredUser,
  normalizeRole,
  storeUser,
  unwrapEnvelope,
} from './api'

export const AVATAR_ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024 // 5 MB

export const AVATAR_UPLOAD_STAGES = {
  PRESIGN: 'presign',
  STORAGE: 'storage',
  SAVE: 'save',
}

const FORBIDDEN_UPLOAD_HEADERS = new Set([
  'accept-charset',
  'accept-encoding',
  'access-control-request-headers',
  'access-control-request-method',
  'authorization',
  'connection',
  'content-length',
  'cookie',
  'cookie2',
  'date',
  'dnt',
  'expect',
  'host',
  'keep-alive',
  'origin',
  'proxy-authenticate',
  'proxy-authorization',
  'referer',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'user-agent',
  'via',
  'x-http-method',
  'x-http-method-override',
])

function createAvatarUploadError(stage, message, extra = {}) {
  const error = new Error(message)
  error.stage = stage
  Object.assign(error, extra)
  return error
}

function getStorageHost(url) {
  try {
    return new URL(url).host
  } catch {
    return ''
  }
}

function parseStorageError(responseText) {
  const text = String(responseText || '').trim()
  if (!text) return { code: '', message: '' }

  const codeMatch = text.match(/<Code>([^<]+)<\/Code>/i)
  const messageMatch = text.match(/<Message>([^<]+)<\/Message>/i)
  if (codeMatch || messageMatch) {
    return {
      code: codeMatch ? codeMatch[1].trim() : '',
      message: messageMatch ? messageMatch[1].trim() : '',
    }
  }

  try {
    const data = JSON.parse(text)
    return {
      code: String(data?.Code || data?.code || ''),
      message: String(data?.Message || data?.message || ''),
    }
  } catch {
    return { code: '', message: text.slice(0, 200) }
  }
}

// Only keep safe signed headers from the presign response. Drop headers the
// browser controls or forbids, and never send Authorization or cookies.
function buildSafeUploadHeaders(presignedHeaders, file) {
  const headers = {}
  const source =
    presignedHeaders && typeof presignedHeaders === 'object'
      ? presignedHeaders
      : {}
  let hasContentType = false

  Object.entries(source).forEach(([key, value]) => {
    if (value === undefined || value === null) return

    const lower = key.toLowerCase()
    if (FORBIDDEN_UPLOAD_HEADERS.has(lower)) return

    if (lower === 'content-type') {
      hasContentType = true
      headers['Content-Type'] = file?.type || String(value)
      return
    }

    headers[key] = String(value)
  })

  if (!hasContentType && file?.type) {
    headers['Content-Type'] = file.type
  }

  return headers
}

function buildStorageHttpMessage(status, { code, message, statusText }) {
  if (status === 412) {
    return 'Image storage refused the upload (HTTP 412). The upload link was already used or expired.'
  }
  const codePart = code ? ` [${code}]` : ''
  const reason = message || statusText || 'No error message from the image storage service.'
  return `Upload failed (HTTP ${status})${codePart}: ${reason}`
}

async function uploadAvatarWithFetch({ url, file, headers, host, xhrElapsedMs }) {
  try {
    const response = await fetch(url, {
      method: 'PUT',
      mode: 'cors',
      credentials: 'omit',
      headers,
      body: file,
    })

    if (response.ok) {
      if (import.meta.env.DEV) {
        console.info('[avatar upload] Storage PUT succeeded with fetch after an XHR reset.', {
          host,
          status: response.status,
        })
      }
      return
    }

    const responseText = await response.text().catch(() => '')
    const storageError = parseStorageError(responseText)
    throw createAvatarUploadError(
      AVATAR_UPLOAD_STAGES.STORAGE,
      buildStorageHttpMessage(response.status, {
        ...storageError,
        statusText: response.statusText,
      }),
      {
        kind: 'http',
        status: response.status,
        code: storageError.code,
        details: {
          host,
          status: response.status,
          code: storageError.code,
          response: responseText.slice(0, 500),
        },
      }
    )
  } catch (err) {
    if (err?.stage === AVATAR_UPLOAD_STAGES.STORAGE) throw err

    if (import.meta.env.DEV) {
      console.error('[avatar upload] Fetch fallback also failed for the storage PUT.', {
        host,
        xhrElapsedMs,
        errorName: err?.name,
        errorMessage: err?.message,
      })
    }

    throw createAvatarUploadError(
      AVATAR_UPLOAD_STAGES.STORAGE,
      'The connection to the image storage service was reset or blocked (network, firewall, VPN, or bucket CORS).',
      {
        kind: 'network',
        status: 0,
        details: { host, xhrElapsedMs, cause: err },
      }
    )
  }
}

export function isValidAvatarUrl(url) {
  return /^https?:\/\//i.test(String(url || '').trim())
}

/**
 * Syncs an updated user object from the backend into storage without wiping
 * the resolved role or email from the previous stored user.
 */
export function syncStoredUserWithRole(serverUser) {
  if (!serverUser || typeof serverUser !== 'object') return null

  const stored = getStoredUser()
  const role =
    normalizeRole(serverUser.role) ||
    normalizeRole(stored?.role) ||
    getRoleFromAccessToken()

  const mergedUser = {
    ...(stored?._id && !serverUser._id ? { _id: stored._id } : {}),
    ...(stored?.email && !serverUser.email ? { email: stored.email } : {}),
    ...serverUser,
    ...(role ? { role } : {}),
  }

  try {
    storeUser(mergedUser)
  } catch {
    // Storage may be full or blocked. Keep the resolved user in memory.
  }

  return mergedUser
}

// Get logged-in user's profile
export async function getProfile() {
  const response = await apiRequest('/users/profile', {
    method: 'GET',
  })

  return unwrapEnvelope(response, 'Failed to load your profile.')
}

// Update user's profile (strict backend schema: firstName, lastName, avatar)
export async function updateProfile(profileData) {
  const response = await apiRequest('/users/profile', {
    method: 'PATCH',
    body: JSON.stringify(profileData),
  })

  return unwrapEnvelope(response, 'Failed to update your profile.')
}

export function validateAvatarFile(file) {
  if (!file) {
    return 'Please choose an image file.'
  }

  if (!AVATAR_ALLOWED_TYPES.includes(file.type)) {
    return 'Unsupported image format. Please choose a JPG, PNG, or WebP image.'
  }

  if (!Number.isInteger(file.size) || file.size < 1) {
    return 'The selected image file appears to be empty.'
  }

  if (file.size > AVATAR_MAX_BYTES) {
    return 'Image is too large. Maximum allowed size is 5 MB.'
  }

  return ''
}

export async function createAvatarUploadUrl({ contentType, sizeBytes }) {
  try {
    const response = await apiRequest('/users/profile/avatar/upload-url', {
      method: 'POST',
      body: JSON.stringify({ contentType, sizeBytes }),
    })

    return unwrapEnvelope(response, 'Failed to prepare avatar upload.')
  } catch (err) {
    throw createAvatarUploadError(
      AVATAR_UPLOAD_STAGES.PRESIGN,
      err?.message || 'Failed to prepare avatar upload.',
      { status: err?.status, data: err?.data, cause: err }
    )
  }
}

export function uploadAvatarToPresignedUrl(presigned, file, onProgress) {
  return new Promise((resolve, reject) => {
    if (!presigned?.url) {
      reject(
        createAvatarUploadError(
          AVATAR_UPLOAD_STAGES.STORAGE,
          'Upload URL is missing.',
          { status: 0, details: {} }
        )
      )
      return
    }

    const url = presigned.url
    const host = getStorageHost(url)
    const headers = buildSafeUploadHeaders(presigned.headers, file)
    const headerNames = Object.keys(headers)
    const startedAt = Date.now()

    const xhr = new XMLHttpRequest()
    xhr.open('PUT', url)
    xhr.withCredentials = false

    headerNames.forEach((name) => {
      try {
        xhr.setRequestHeader(name, headers[name])
      } catch {
        // Ignore any header rejected by the browser runtime.
      }
    })

    xhr.upload.onprogress = (event) => {
      if (typeof onProgress === 'function' && event.lengthComputable && event.total > 0) {
        onProgress(Math.round((event.loaded / event.total) * 100))
      }
    }

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve()
        return
      }

      const storageError = parseStorageError(xhr.responseText)
      reject(
        createAvatarUploadError(
          AVATAR_UPLOAD_STAGES.STORAGE,
          buildStorageHttpMessage(xhr.status, {
            ...storageError,
            statusText: xhr.statusText,
          }),
          {
            kind: 'http',
            status: xhr.status,
            code: storageError.code,
            details: {
              host,
              status: xhr.status,
              code: storageError.code,
              response: String(xhr.responseText || '').slice(0, 500),
            },
          }
        )
      )
    }

    xhr.onerror = () => {
      const elapsedMs = Date.now() - startedAt
      const offline =
        typeof navigator !== 'undefined' && navigator.onLine === false

      if (import.meta.env.DEV) {
        console.error('[avatar upload] Storage PUT failed at XHR level.', {
          host,
          readyState: xhr.readyState,
          status: xhr.status,
          elapsedMs,
          headersSent: headerNames,
          online: !offline,
        })
      }

      if (offline) {
        reject(
          createAvatarUploadError(
            AVATAR_UPLOAD_STAGES.STORAGE,
            'You appear to be offline. Check your connection and try again.',
            {
              kind: 'offline',
              status: 0,
              details: { host, readyState: xhr.readyState, elapsedMs },
            }
          )
        )
        return
      }

      // Try one clean fetch request with the same signed URL and safe headers.
      // There are no further retries after this.
      uploadAvatarWithFetch({
        url,
        file,
        headers,
        host,
        xhrElapsedMs: elapsedMs,
      }).then(resolve, reject)
    }

    xhr.send(file)
  })
}

export async function uploadAvatar(file, onProgress) {
  const validationError = validateAvatarFile(file)
  if (validationError) {
    throw new Error(validationError)
  }

  const presigned = await createAvatarUploadUrl({
    contentType: file.type,
    sizeBytes: file.size,
  })

  await uploadAvatarToPresignedUrl(presigned, file, onProgress)

  if (!presigned?.publicUrl) {
    throw createAvatarUploadError(
      AVATAR_UPLOAD_STAGES.STORAGE,
      'The upload finished, but the backend did not return the public avatar URL.',
      { status: 0, details: {} }
    )
  }

  try {
    const result = await updateProfile({ avatar: presigned.publicUrl })
    return result?.user ?? result
  } catch (err) {
    throw createAvatarUploadError(
      AVATAR_UPLOAD_STAGES.SAVE,
      `The photo was uploaded, but saving it to your profile failed: ${
        err?.message || 'Profile update failed.'
      }`,
      { status: err?.status, data: err?.data, cause: err }
    )
  }
}

// Active sessions management
export async function getMySessions() {
  const response = await apiRequest('/sessions', {
    method: 'GET',
  })

  const data = unwrapEnvelope(response, 'Failed to load active sessions.')
  if (!Array.isArray(data?.sessions)) return []
  return data.sessions.filter(
    (session) => session && typeof session === 'object' && !Array.isArray(session)
  )
}

export async function revokeSession(sessionId) {
  await apiRequest(`/sessions/${encodeURIComponent(sessionId)}`, {
    method: 'DELETE',
  })
}

export async function revokeAllSessions() {
  const response = await apiRequest('/sessions', {
    method: 'DELETE',
  })

  const data = unwrapEnvelope(response, 'Failed to revoke sessions.')
  return data?.revokedCount ?? 0
}
