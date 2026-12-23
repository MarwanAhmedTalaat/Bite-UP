import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import { getStoredUser } from '../services/api'
import { getCurrentUser } from '../services/authService'
import {
  activateOwnerAccount,
  clearDraftToken,
  createGuestApplicationDraft,
  createMyApplicationDraft,
  deleteDraftApplication,
  getDraftToken,
  getMyApplications,
  presignDocumentUpload,
  resendOwnerActivation,
  saveDraftToken,
  submitApplication,
  uploadFileToS3,
} from '../services/applicationService'
import './RestaurantApplicationPage.css'

const CITY = 'New Nubaria City'
const EGYPTIAN_PHONE_PATTERN = /^(?:01[0125][0-9]{8}|\+201[0125][0-9]{8})$/
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const ALLOWED_MIME_TYPES = ['application/pdf', 'image/jpeg', 'image/png']
const MAX_DOCUMENT_BYTES = 10 * 1024 * 1024
const MAX_PHOTO_BYTES = 5 * 1024 * 1024
const MAX_DOCUMENTS = 8
const MIN_DOCUMENTS = 2

const DOCUMENT_KINDS = [
  {
    value: 'business_document',
    label: 'Business Document',
    hint: 'Business license or registration. PDF, JPG, or PNG. Max 10 MB.',
  },
  {
    value: 'owner_identity_document',
    label: 'Owner Identity Document',
    hint: 'National ID or passport. PDF, JPG, or PNG. Max 10 MB.',
  },
  {
    value: 'restaurant_photo',
    label: 'Restaurant Photo (optional)',
    hint: 'JPG or PNG. Max 5 MB.',
  },
]

const KIND_LABELS = {
  business_document: 'Business Document',
  owner_identity_document: 'Owner Identity Document',
  restaurant_photo: 'Restaurant Photo',
}

const STATUS_LABELS = {
  pending_upload: 'Pending upload',
  uploading: 'Uploading',
  uploaded: 'Uploaded',
  failed: 'Failed',
}

const EMPTY_FORM = {
  firstName: '',
  lastName: '',
  email: '',
  phone: '',
  restaurantName: '',
  description: '',
  contactPhone: '',
  district: '',
  street: '',
  building: '',
  landmark: '',
  latitude: '',
  longitude: '',
}

function normalizePhone(value) {
  return String(value ?? '')
    .replace(/[\s-]/g, '')
    .trim()
}

function normalizeText(value) {
  return String(value ?? '').trim()
}

function getErrorMessage(error) {
  const status = error?.status
  const message = normalizeText(error?.message)

  // Upload errors already include the HTTP status, storage error code/message,
  // or network/CORS reason. Show them as they are.
  if (error?.upload) {
    return message || 'The file upload failed.'
  }

  if (status === 400) {
    return (
      message ||
      'Some details are not valid. Check the form and the uploaded files, then try again.'
    )
  }
  if (status === 403) {
    if (/draft token/i.test(message)) {
      return 'This draft is not valid in this browser. Delete it and start a new draft.'
    }
    return message || 'This action is not allowed for this application.'
  }
  if (status === 404) {
    return message || 'The application or document was not found.'
  }
  if (status === 409) {
    return (
      message ||
      'An open application already exists for this email, or this draft was already submitted.'
    )
  }
  if (status === 410) {
    return 'This draft expired after 48 hours. Start a new draft to apply again.'
  }
  if (status === 429) {
    return 'Too many requests. Please wait a few minutes and try again.'
  }
  if (status >= 500) {
    return 'The server is not responding right now. Please try again later.'
  }
  if (!status) {
    if (message && error?.name !== 'TypeError') return message
    return 'We could not reach the server. Check your connection and try again.'
  }
  return message || 'Something went wrong. Please try again.'
}

function isDraftExpiredError(error) {
  return error?.status === 410
}

function validateDetails(form, signedInEmail) {
  const errors = {}
  const firstName = normalizeText(form.firstName)
  const lastName = normalizeText(form.lastName)
  const email = normalizeText(form.email).toLowerCase()
  const phone = normalizePhone(form.phone)
  const restaurantName = normalizeText(form.restaurantName)
  const description = normalizeText(form.description)
  const contactPhone = normalizePhone(form.contactPhone)
  const district = normalizeText(form.district)
  const street = normalizeText(form.street)
  const building = normalizeText(form.building)
  const landmark = normalizeText(form.landmark)
  const latitude = normalizeText(form.latitude)
  const longitude = normalizeText(form.longitude)

  if (firstName.length < 3 || firstName.length > 20) {
    errors.firstName = 'First name must be 3 to 20 characters.'
  }
  if (lastName.length < 3 || lastName.length > 40) {
    errors.lastName = 'Last name must be 3 to 40 characters.'
  }
  if (!EMAIL_PATTERN.test(email)) {
    errors.email = 'Enter a valid email address.'
  } else if (signedInEmail && email !== signedInEmail.toLowerCase()) {
    errors.email = 'Email must match the signed-in account.'
  }
  if (!EGYPTIAN_PHONE_PATTERN.test(phone)) {
    errors.phone = 'Enter a valid Egyptian phone number, for example 01012345678.'
  }
  if (restaurantName.length < 2 || restaurantName.length > 100) {
    errors.restaurantName = 'Restaurant name must be 2 to 100 characters.'
  }
  if (description.length < 1 || description.length > 1000) {
    errors.description = 'Description must be 1 to 1000 characters.'
  }
  if (!EGYPTIAN_PHONE_PATTERN.test(contactPhone)) {
    errors.contactPhone =
      'Enter a valid Egyptian phone number, for example 01012345678.'
  }
  if (district.length < 2 || district.length > 100) {
    errors.district = 'District must be 2 to 100 characters.'
  }
  if (street.length < 2 || street.length > 150) {
    errors.street = 'Street must be 2 to 150 characters.'
  }
  if (building.length > 50) {
    errors.building = 'Building must be 50 characters or fewer.'
  }
  if (landmark.length > 150) {
    errors.landmark = 'Landmark must be 150 characters or fewer.'
  }

  if (Boolean(latitude) !== Boolean(longitude)) {
    errors.latitude = 'Enter latitude and longitude together, or leave both empty.'
    errors.longitude = 'Enter latitude and longitude together, or leave both empty.'
  } else if (latitude && longitude) {
    const lat = Number(latitude)
    const lng = Number(longitude)
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
      errors.latitude = 'Latitude must be a number from -90 to 90.'
    }
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
      errors.longitude = 'Longitude must be a number from -180 to 180.'
    }
  }

  return errors
}

function validateDocumentFile(kind, file) {
  if (!file) return 'Please choose a file.'

  if (!ALLOWED_MIME_TYPES.includes(file.type)) {
    return `${file.name}: only PDF, JPG, and PNG files are allowed.`
  }

  if (!Number.isInteger(file.size) || file.size < 1) {
    return `${file.name}: the file is empty.`
  }

  if (normalizeText(file.name).length > 150) {
    return `${file.name.slice(0, 30)}...: file name must be 150 characters or fewer.`
  }

  if (kind === 'restaurant_photo') {
    if (!file.type.startsWith('image/')) {
      return `${file.name}: restaurant photos must be JPG or PNG images.`
    }
    if (file.size > MAX_PHOTO_BYTES) {
      return `${file.name}: restaurant photos must be 5 MB or smaller.`
    }
  } else if (file.size > MAX_DOCUMENT_BYTES) {
    return `${file.name}: documents must be 10 MB or smaller.`
  }

  return ''
}

function validateDocumentSet(documents) {
  if (documents.length < MIN_DOCUMENTS) {
    return 'Add at least 2 documents.'
  }
  if (documents.length > MAX_DOCUMENTS) {
    return 'You can add at most 8 documents.'
  }

  const kinds = new Set(documents.map((doc) => doc.kind))

  if (!kinds.has('business_document')) {
    return 'Add at least one business document.'
  }
  if (!kinds.has('owner_identity_document')) {
    return 'Add at least one owner identity document.'
  }

  for (const doc of documents) {
    const error = validateDocumentFile(doc.kind, doc.file)
    if (error) return error
  }

  return ''
}

function buildDraftPayload(form, documents) {
  const address = {
    city: CITY,
    district: normalizeText(form.district),
    street: normalizeText(form.street),
  }

  const building = normalizeText(form.building)
  const landmark = normalizeText(form.landmark)
  const latitude = normalizeText(form.latitude)
  const longitude = normalizeText(form.longitude)

  if (building) address.building = building
  if (landmark) address.landmark = landmark
  if (latitude && longitude) {
    address.latitude = Number(latitude)
    address.longitude = Number(longitude)
  }

  return {
    applicant: {
      firstName: normalizeText(form.firstName),
      lastName: normalizeText(form.lastName),
      email: normalizeText(form.email).toLowerCase(),
      phone: normalizePhone(form.phone),
    },
    restaurant: {
      name: normalizeText(form.restaurantName),
      description: normalizeText(form.description),
      contactPhone: normalizePhone(form.contactPhone),
      address,
    },
    documents: documents.map((doc) => ({
      kind: doc.kind,
      originalName: normalizeText(doc.originalName || doc.file?.name).slice(0, 150),
      contentType: doc.contentType,
      sizeBytes: doc.sizeBytes,
    })),
  }
}

function extractDocumentIds(source) {
  const list = source?.documents
  if (!Array.isArray(list)) return []
  const ids = list.map((doc) =>
    String(doc?._id ?? doc?.id ?? doc?.documentId ?? '')
  )
  return ids.every(Boolean) ? ids : []
}

function formatDate(value) {
  if (!value) return 'Not submitted yet'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Not submitted yet'
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function getActivationToken(location) {
  const hash = location.hash.startsWith('#') ? location.hash.slice(1) : location.hash
  const hashParams = new URLSearchParams(hash)
  const queryParams = new URLSearchParams(location.search)
  return hashParams.get('token') || queryParams.get('token') || ''
}

function OwnerActivationPanel({ token }) {
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [activating, setActivating] = useState(false)
  const [activationError, setActivationError] = useState('')
  const [activationSuccess, setActivationSuccess] = useState('')
  const [resendEmail, setResendEmail] = useState('')
  const [resending, setResending] = useState(false)
  const [resendMessage, setResendMessage] = useState('')
  const [resendError, setResendError] = useState('')

  async function handleActivate(event) {
    event.preventDefault()
    setActivationError('')
    setActivationSuccess('')

    if (newPassword.length < 8) {
      setActivationError('Password must be at least 8 characters.')
      return
    }
    if (newPassword !== confirmPassword) {
      setActivationError('Passwords do not match.')
      return
    }

    setActivating(true)
    try {
      await activateOwnerAccount({ token, newPassword })
      setNewPassword('')
      setConfirmPassword('')
      setActivationSuccess(
        'Your owner account is active. You can now sign in with your email and new password.'
      )
    } catch (error) {
      setActivationError(getErrorMessage(error))
    } finally {
      setActivating(false)
    }
  }

  async function handleResend(event) {
    event.preventDefault()
    setResendError('')
    setResendMessage('')

    const email = normalizeText(resendEmail).toLowerCase()

    if (!EMAIL_PATTERN.test(email)) {
      setResendError('Enter a valid email address.')
      return
    }

    setResending(true)
    try {
      await resendOwnerActivation({ email })
      setResendMessage('If this owner email exists, a new activation link was sent.')
    } catch (error) {
      setResendError(getErrorMessage(error))
    } finally {
      setResending(false)
    }
  }

  return (
    <main className="application-page">
      <div className="container application-shell">
        <div className="application-breadcrumb">
          <Link to="/">Home</Link>
          <span>/</span>
          <span>Owner Activation</span>
        </div>

        <div className="application-card activation-card">
          <h2>Activate Owner Account</h2>

          {token ? (
            <>
              <p className="text-muted">
                Set a password to finish activating your Fill the Tank owner account.
              </p>

              {activationError && (
                <div className="application-alert error" role="alert">
                  {activationError}
                </div>
              )}
              {activationSuccess && (
                <div className="application-alert success" role="status">
                  {activationSuccess}
                </div>
              )}

              <form onSubmit={handleActivate} noValidate>
                <div className="application-field">
                  <label htmlFor="activation-password">New Password</label>
                  <input
                    id="activation-password"
                    type="password"
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                  />
                </div>

                <div className="application-field">
                  <label htmlFor="activation-confirm">Confirm Password</label>
                  <input
                    id="activation-confirm"
                    type="password"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </div>

                <div className="application-actions">
                  <button
                    type="submit"
                    className="application-primary-btn"
                    disabled={activating}
                  >
                    {activating ? 'Activating...' : 'Activate Account'}
                  </button>
                  <Link to="/signin" className="application-secondary-btn">
                    Go to Sign In
                  </Link>
                </div>
              </form>
            </>
          ) : (
            <p className="text-muted">
              This activation link has no token. Enter your email to request a new
              activation link, or open the link from your email again.
            </p>
          )}

          <hr className="my-4" />

          <h3>Resend Activation Email</h3>

          {resendError && (
            <div className="application-alert error" role="alert">
              {resendError}
            </div>
          )}
          {resendMessage && (
            <div className="application-alert success" role="status">
              {resendMessage}
            </div>
          )}

          <form onSubmit={handleResend} noValidate>
            <div className="application-field">
              <label htmlFor="activation-resend-email">Owner Email</label>
              <input
                id="activation-resend-email"
                type="email"
                value={resendEmail}
                onChange={(event) => setResendEmail(event.target.value)}
                placeholder="owner@example.com"
              />
            </div>

            <button
              type="submit"
              className="application-secondary-btn"
              disabled={resending}
            >
              {resending ? 'Sending...' : 'Resend Activation Email'}
            </button>
          </form>
        </div>
      </div>
    </main>
  )
}

function RestaurantApplicationPage() {
  const location = useLocation()
  const [accountUser, setAccountUser] = useState(() => getStoredUser())
  const [profile, setProfile] = useState(null)
  const isSignedIn = Boolean(accountUser)

  const [step, setStep] = useState('details')
  const [form, setForm] = useState(EMPTY_FORM)
  const [errors, setErrors] = useState({})
  const [documents, setDocuments] = useState([])
  const [documentError, setDocumentError] = useState('')
  const [applicationId, setApplicationId] = useState('')
  const [draftToken, setDraftToken] = useState('')
  const [pageError, setPageError] = useState('')
  const [pageNotice, setPageNotice] = useState('')
  const [draftExpired, setDraftExpired] = useState(false)
  const [creatingDraft, setCreatingDraft] = useState(false)
  const [deletingDraft, setDeletingDraft] = useState(false)
  const [deletingApplicationId, setDeletingApplicationId] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [confirmation, setConfirmation] = useState(null)

  const [myApplications, setMyApplications] = useState([])
  const [appsLoading, setAppsLoading] = useState(false)
  const [appsError, setAppsError] = useState('')

  const signedInEmail = normalizeText(profile?.email || accountUser?.email).toLowerCase()
  const hasSignedInEmail = isSignedIn && signedInEmail.length > 0

  const loadMyApplications = useCallback(async () => {
    setAppsLoading(true)
    setAppsError('')
    try {
      const list = await getMyApplications()
      setMyApplications(Array.isArray(list) ? list : [])
    } catch (error) {
      if (error?.status === 409) {
        setPageNotice(
          'An open application already exists for this email. Open it from My Applications or delete the old draft.'
        )
      }
      setAppsError(getErrorMessage(error))
    } finally {
      setAppsLoading(false)
    }
  }, [])

  useEffect(() => {
    function handleAuthChange() {
      const nextUser = getStoredUser()
      setAccountUser(nextUser)

      if (!nextUser) {
        setProfile(null)
        setMyApplications([])
        setAppsError('')
      }
    }
    window.addEventListener('authchange', handleAuthChange)
    return () => window.removeEventListener('authchange', handleAuthChange)
  }, [])

  useEffect(() => {
    if (!isSignedIn) return undefined

    let active = true

    getCurrentUser()
      .then((data) => {
        if (!active) return
        const user = data?.user ?? data ?? null
        setProfile(user)

        if (user) {
          setForm((current) => ({
            ...current,
            firstName: current.firstName || user.firstName || '',
            lastName: current.lastName || user.lastName || '',
            email: user.email || current.email || '',
          }))
        }
      })
      .catch(() => {
        // Keep the stored user when the profile call fails.
      })

    const loadTimer = setTimeout(() => {
      if (active) loadMyApplications()
    }, 0)

    return () => {
      active = false
      clearTimeout(loadTimer)
    }
  }, [isSignedIn, loadMyApplications])

  const activationToken = getActivationToken(location)
  const isActivationView = location.pathname === '/owner/activate' || Boolean(activationToken)

  const uploadedCount = useMemo(
    () => documents.filter((doc) => doc.status === 'uploaded').length,
    [documents]
  )
  const allUploaded =
    documents.length > 0 && documents.every((doc) => doc.status === 'uploaded')
  const anyUploading = documents.some((doc) => doc.status === 'uploading')

  function handleFieldChange(event) {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: '' }))
  }

  function updateDocument(localId, patch) {
    setDocuments((current) =>
      current.map((doc) => (doc.localId === localId ? { ...doc, ...patch } : doc))
    )
  }

  function handleFilesSelected(kind, event) {
    const files = Array.from(event.target.files || [])
    event.target.value = ''

    if (files.length === 0) return

    const next = [...documents]
    const messages = []

    files.forEach((file) => {
      if (next.length >= MAX_DOCUMENTS) {
        messages.push('You can add at most 8 documents.')
        return
      }

      const error = validateDocumentFile(kind, file)
      if (error) {
        messages.push(error)
        return
      }

      next.push({
        localId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        kind,
        file,
        originalName: normalizeText(file.name).slice(0, 150),
        contentType: file.type,
        sizeBytes: file.size,
        status: 'pending_upload',
        progress: 0,
        error: '',
        documentId: '',
      })
    })

    setDocuments(next)
    setDocumentError(messages[0] || '')
  }

  function removeDocument(localId) {
    setDocuments((current) => current.filter((doc) => doc.localId !== localId))
    setDocumentError('')
  }

  async function uploadSingleDocument(currentApplicationId, doc, token) {
    updateDocument(doc.localId, { status: 'uploading', progress: 0, error: '' })

    try {
      const presigned = await presignDocumentUpload({
        applicationId: currentApplicationId,
        documentId: doc.documentId,
        authenticated: isSignedIn,
        draftToken: token,
      })

      await uploadFileToS3(presigned, doc.file, (percent) => {
        updateDocument(doc.localId, { progress: percent })
      })

      updateDocument(doc.localId, { status: 'uploaded', progress: 100 })
    } catch (error) {
      const failureMessage = getErrorMessage(error)

      console.error(
        `Upload failed for "${doc.originalName}":`,
        failureMessage,
        error?.details || error
      )

      updateDocument(doc.localId, {
        status: 'failed',
        error: failureMessage,
      })

      if (isDraftExpiredError(error)) {
        setDraftExpired(true)
        setPageError(failureMessage)
        clearDraftToken(currentApplicationId)
      }
    }
  }

  function handleDetailsContinue(event) {
    event.preventDefault()
    setPageError('')

    const nextErrors = validateDetails(form, signedInEmail)
    setErrors(nextErrors)

    if (Object.keys(nextErrors).length > 0) {
      return
    }

    setStep('documents')
  }

  async function handleCreateDraft() {
    setDocumentError('')
    setPageError('')
    setPageNotice('')

    const validationError = validateDocumentSet(documents)
    if (validationError) {
      setDocumentError(validationError)
      return
    }

    setCreatingDraft(true)

    try {
      const payload = buildDraftPayload(form, documents)
      const result = isSignedIn
        ? await createMyApplicationDraft(payload)
        : await createGuestApplicationDraft(payload)

      const newApplicationId = result?.applicationId
      if (!newApplicationId) {
        throw new Error('The server did not return an application ID.')
      }

      const token = result?.draftToken || getDraftToken(newApplicationId)
      if (token) {
        saveDraftToken(newApplicationId, token)
      }

      let documentIds = extractDocumentIds(result)

      if (documentIds.length !== documents.length && isSignedIn) {
        try {
          const apps = await getMyApplications()
          const match = (apps || []).find(
            (app) => String(app?._id) === String(newApplicationId)
          )
          if (match) {
            documentIds = extractDocumentIds(match)
          }
        } catch {
          // Fall through to the error below.
        }
      }

      setApplicationId(newApplicationId)
      setDraftToken(token)
      setDraftExpired(false)

      if (documentIds.length !== documents.length) {
        if (isSignedIn) {
          loadMyApplications()
        }
        throw new Error(
          'The server did not return document IDs for this draft. Delete the draft and start a new one.'
        )
      }

      const withIds = documents.map((doc, index) => ({
        ...doc,
        documentId: documentIds[index],
        status: 'pending_upload',
        progress: 0,
        error: '',
      }))

      setDocuments(withIds)

      for (const doc of withIds) {
        // Upload files one by one so progress and errors stay clear per file.
        // eslint-disable-next-line no-await-in-loop
        await uploadSingleDocument(newApplicationId, doc, token)
      }

      if (isSignedIn) {
        loadMyApplications()
      }
    } catch (error) {
      if (
        error?.status === 409 &&
        /already exists/i.test(normalizeText(error?.message))
      ) {
        await loadExistingDraftForConflict(form.email)
        if (isSignedIn) {
          loadMyApplications()
        }
        return
      }
      setPageError(getErrorMessage(error))
      if (isDraftExpiredError(error)) {
        setDraftExpired(true)
      }
    } finally {
      setCreatingDraft(false)
    }
  }

  async function handleRetryDocument(doc) {
    if (!applicationId || !doc.documentId || doc.status === 'uploading') return
    setPageError('')
    await uploadSingleDocument(applicationId, doc, draftToken)
  }

  async function handleDeleteDraft() {
    if (!applicationId) {
      setDocuments([])
      setDocumentError('')
      return
    }

    if (!window.confirm('Delete this draft application and its uploaded files?')) {
      return
    }

    setDeletingDraft(true)
    setPageError('')
    setPageNotice('')

    try {
      await deleteDraftApplication(applicationId, {
        authenticated: isSignedIn,
        draftToken,
      })
      clearDraftToken(applicationId)
      setApplicationId('')
      setDraftToken('')
      setDraftExpired(false)
      setDocuments([])
      setDocumentError('')
      setStep('documents')
      setPageNotice('Draft deleted. Add your documents again to create a new draft.')
      if (isSignedIn) {
        loadMyApplications()
      }
    } catch (error) {
      if (error?.status === 404) {
        // The draft is already gone on the server. Clear the local state.
        clearDraftToken(applicationId)
        setApplicationId('')
        setDraftToken('')
        setDraftExpired(false)
        setDocuments([])
        setDocumentError('')
        setPageNotice('This draft no longer exists. You can start a new draft.')
        if (isSignedIn) {
          loadMyApplications()
        }
      } else {
        setPageError(getErrorMessage(error))
      }
    } finally {
      setDeletingDraft(false)
    }
  }

  function handleStartNewDraft() {
    if (applicationId) {
      clearDraftToken(applicationId)
    }
    setApplicationId('')
    setDraftToken('')
    setDraftExpired(false)
    setPageError('')
    setPageNotice('')
    setDocumentError('')
    setDocuments((current) =>
      current
        .filter((doc) => doc.file)
        .map((doc) => ({
          ...doc,
          status: 'pending_upload',
          progress: 0,
          error: '',
          documentId: '',
        }))
    )
    setStep('documents')
  }

  // Load a saved draft from the server into the active form state.
  function applyDraftToState(application, notice = '') {
    const id = String(application?._id ?? application?.applicationId ?? '')
    const applicant = application?.applicant || {}
    const restaurant = application?.restaurant || {}
    const address = restaurant?.address || {}
    const serverDocuments = Array.isArray(application?.documents)
      ? application.documents
      : []

    const loadedDocuments = serverDocuments.map((doc, index) => {
      const uploaded =
        doc?.status === 'uploaded' || Boolean(doc?.uploadedAt)
      return {
        localId: `server-${id}-${doc?._id ?? index}`,
        kind: doc?.kind || 'business_document',
        file: null,
        originalName: doc?.originalName || 'Document',
        contentType: doc?.contentType || '',
        sizeBytes: Number(doc?.sizeBytes) || 0,
        status: uploaded ? 'uploaded' : 'pending_upload',
        progress: uploaded ? 100 : 0,
        error: '',
        documentId: String(doc?._id ?? doc?.id ?? doc?.documentId ?? ''),
      }
    })

    setForm({
      firstName: applicant.firstName || '',
      lastName: applicant.lastName || '',
      email: applicant.email || signedInEmail || '',
      phone: applicant.phone || '',
      restaurantName: restaurant.name || '',
      description: restaurant.description || '',
      contactPhone: restaurant.contactPhone || '',
      district: address.district || '',
      street: address.street || '',
      building: address.building || '',
      landmark: address.landmark || '',
      latitude:
        address.latitude === undefined || address.latitude === null
          ? ''
          : String(address.latitude),
      longitude:
        address.longitude === undefined || address.longitude === null
          ? ''
          : String(address.longitude),
    })
    setErrors({})
    setDocuments(loadedDocuments)
    setDocumentError('')
    setPageError('')
    setConfirmation(null)
    setDraftExpired(false)
    setApplicationId(id)
    setDraftToken('')
    setPageNotice(
      notice ||
        'Your saved draft is loaded. Check the details and upload any missing files before you submit.'
    )

    const readyToSubmit =
      loadedDocuments.length > 0 &&
      loadedDocuments.every((doc) => doc.status === 'uploaded')
    setStep(readyToSubmit ? 'review' : 'documents')
  }

  async function loadExistingDraftForConflict(email) {
    if (!isSignedIn) {
      setPageNotice(
        'An open application already exists for this email. Sign in with this email to open the draft, or wait for the old draft to expire.'
      )
      return
    }

    try {
      const apps = await getMyApplications()
      const list = Array.isArray(apps) ? apps : []
      setMyApplications(list)
      const targetEmail = normalizeText(email).toLowerCase()
      const draft = list.find((app) => {
        const status = String(app?.status || '').toLowerCase()
        if (status !== 'draft') return false
        const appEmail = normalizeText(app?.applicant?.email).toLowerCase()
        return !targetEmail || !appEmail || appEmail === targetEmail
      })

      if (draft) {
        applyDraftToState(
          draft,
          'An open application already exists for this email. Your saved draft is loaded below.'
        )
        return
      }

      setPageNotice(
        'An open application already exists for this email, but it is not in your applications list. Refresh My Applications or delete the old draft.'
      )
    } catch (error) {
      setPageError(getErrorMessage(error))
    }
  }

  function handleContinueDraft(application) {
    applyDraftToState(application)
  }

  async function handleDeleteApplicationDraft(application) {
    const targetId = String(application?._id ?? application?.applicationId ?? '')
    if (!targetId) return

    if (!window.confirm('Delete this draft application and its uploaded files?')) {
      return
    }

    setDeletingApplicationId(targetId)
    setPageError('')
    setPageNotice('')

    try {
      await deleteDraftApplication(targetId, {
        authenticated: true,
        draftToken: getDraftToken(targetId),
      })
      if (String(applicationId) === targetId) {
        setApplicationId('')
        setDraftToken('')
        setDraftExpired(false)
        setDocuments([])
        setDocumentError('')
        setStep('details')
      }
      setPageNotice('Draft deleted.')
      loadMyApplications()
    } catch (error) {
      if (error?.status === 404) {
        if (String(applicationId) === targetId) {
          setApplicationId('')
          setDraftToken('')
          setDocuments([])
        }
        setPageNotice('This draft no longer exists.')
        loadMyApplications()
      } else {
        setPageError(getErrorMessage(error))
      }
    } finally {
      setDeletingApplicationId('')
    }
  }

  async function handleAttachDraftFile(doc, event) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file || !doc.documentId || !applicationId) return

    const fileError = validateDocumentFile(doc.kind, file)
    if (fileError) {
      updateDocument(doc.localId, { error: fileError })
      return
    }

    if (doc.contentType && file.type !== doc.contentType) {
      updateDocument(doc.localId, {
        error: `Choose the same file type you used before (${doc.contentType}).`,
      })
      return
    }

    if (doc.sizeBytes && file.size !== doc.sizeBytes) {
      updateDocument(doc.localId, {
        error: 'Choose the same file you used before. The file size must match the draft.',
      })
      return
    }

    const nextDoc = { ...doc, file, error: '' }
    updateDocument(doc.localId, { file, error: '' })
    await uploadSingleDocument(applicationId, nextDoc, draftToken)
  }

  async function handleSubmitApplication() {
    if (!applicationId || !allUploaded) return

    setSubmitting(true)
    setPageError('')

    try {
      const result = await submitApplication(applicationId, {
        authenticated: isSignedIn,
        draftToken,
      })
      const application = result?.application ?? result ?? null
      clearDraftToken(applicationId)
      setConfirmation({
        applicationId: String(application?._id ?? applicationId),
        status: application?.status || 'pending',
      })
      if (isSignedIn) {
        loadMyApplications()
      }
    } catch (error) {
      setPageError(getErrorMessage(error))
      if (isDraftExpiredError(error)) {
        setDraftExpired(true)
      }
    } finally {
      setSubmitting(false)
    }
  }

  function handleResetAll() {
    if (applicationId) {
      clearDraftToken(applicationId)
    }
    setConfirmation(null)
    setStep('details')
    setForm((current) => ({
      ...EMPTY_FORM,
      firstName: isSignedIn ? profile?.firstName || current.firstName : '',
      lastName: isSignedIn ? profile?.lastName || current.lastName : '',
      email: isSignedIn ? signedInEmail : '',
    }))
    setErrors({})
    setDocuments([])
    setDocumentError('')
    setApplicationId('')
    setDraftToken('')
    setPageError('')
    setPageNotice('')
    setDraftExpired(false)
  }

  return (
    <div className="app">
      <Navbar />

      {isActivationView ? (
        <OwnerActivationPanel token={activationToken} />
      ) : (
        <main className="application-page">
          <div className="container application-shell">
            <div className="application-breadcrumb">
              <Link to="/">Home</Link>
              <span>/</span>
              <span>Partner With Us</span>
            </div>

            <div className="application-header">
              <span>PARTNER WITH US</span>
              <h1>Join as a Restaurant on Fill the Tank</h1>
              <p>
                Send your restaurant details and documents. Our team reviews every
                application before your restaurant goes live in {CITY}.
              </p>
            </div>

            {confirmation ? (
              <div className="application-card confirmation-card">
                <h2>Application Submitted</h2>
                <p className="text-muted">
                  Thank you. Your application is now waiting for review.
                </p>
                <div className="confirmation-id">{confirmation.applicationId}</div>
                <div>
                  <span className="status-badge pending">{confirmation.status}</span>
                </div>
                <div className="application-actions justify-content-center">
                  <button
                    type="button"
                    className="application-primary-btn"
                    onClick={handleResetAll}
                  >
                    Start a New Application
                  </button>
                  <Link to="/" className="application-secondary-btn">
                    Back to Home
                  </Link>
                </div>
              </div>
            ) : (
              <>
                <div className="application-steps">
                  <div
                    className={`application-step ${
                      step === 'details' ? 'active' : 'done'
                    }`}
                  >
                    <b>1</b> Details
                  </div>
                  <div
                    className={`application-step ${
                      step === 'documents'
                        ? 'active'
                        : step === 'review'
                          ? 'done'
                          : ''
                    }`}
                  >
                    <b>2</b> Documents
                  </div>
                  <div
                    className={`application-step ${step === 'review' ? 'active' : ''}`}
                  >
                    <b>3</b> Review &amp; Submit
                  </div>
                </div>

                {pageError && (
                  <div className="application-alert error" role="alert">
                    {pageError}
                  </div>
                )}
                {pageNotice && (
                  <div className="application-alert success" role="status">
                    {pageNotice}
                  </div>
                )}
                {draftExpired && (
                  <div className="application-alert error">
                    <strong>Draft expired.</strong> Drafts stay open for 48 hours.
                    Start a new draft to continue.
                    <div className="application-actions">
                      <button
                        type="button"
                        className="application-primary-btn"
                        onClick={handleStartNewDraft}
                      >
                        Start New Draft
                      </button>
                    </div>
                  </div>
                )}

                {step === 'details' && (
                  <form onSubmit={handleDetailsContinue} noValidate>
                    <div className="application-card">
                      <h2>Applicant Details</h2>

                      {hasSignedInEmail && (
                        <p className="text-muted small">
                          You are signed in. The application email must match your
                          account email.
                        </p>
                      )}

                      <div className="application-grid">
                        <div className="application-field">
                          <label htmlFor="firstName">First Name</label>
                          <input
                            id="firstName"
                            name="firstName"
                            type="text"
                            value={form.firstName}
                            onChange={handleFieldChange}
                            autoComplete="given-name"
                          />
                          {errors.firstName && (
                            <span className="application-error">{errors.firstName}</span>
                          )}
                        </div>

                        <div className="application-field">
                          <label htmlFor="lastName">Last Name</label>
                          <input
                            id="lastName"
                            name="lastName"
                            type="text"
                            value={form.lastName}
                            onChange={handleFieldChange}
                            autoComplete="family-name"
                          />
                          {errors.lastName && (
                            <span className="application-error">{errors.lastName}</span>
                          )}
                        </div>

                        <div className="application-field">
                          <label htmlFor="email">Email</label>
                          <input
                            id="email"
                            name="email"
                            type="email"
                            value={form.email}
                            onChange={handleFieldChange}
                            readOnly={hasSignedInEmail}
                            autoComplete="email"
                          />
                          {hasSignedInEmail && (
                            <small className="text-muted">
                              Locked to your signed-in account email.
                            </small>
                          )}
                          {errors.email && (
                            <span className="application-error">{errors.email}</span>
                          )}
                        </div>

                        <div className="application-field">
                          <label htmlFor="phone">Mobile Number</label>
                          <input
                            id="phone"
                            name="phone"
                            type="tel"
                            value={form.phone}
                            onChange={handleFieldChange}
                            placeholder="01012345678"
                            autoComplete="tel"
                          />
                          {errors.phone && (
                            <span className="application-error">{errors.phone}</span>
                          )}
                        </div>
                      </div>

                      <h2 className="mt-3">Restaurant Details</h2>

                      <div className="application-grid">
                        <div className="application-field">
                          <label htmlFor="restaurantName">Restaurant Name</label>
                          <input
                            id="restaurantName"
                            name="restaurantName"
                            type="text"
                            value={form.restaurantName}
                            onChange={handleFieldChange}
                          />
                          {errors.restaurantName && (
                            <span className="application-error">
                              {errors.restaurantName}
                            </span>
                          )}
                        </div>

                        <div className="application-field">
                          <label htmlFor="contactPhone">Restaurant Contact Phone</label>
                          <input
                            id="contactPhone"
                            name="contactPhone"
                            type="tel"
                            value={form.contactPhone}
                            onChange={handleFieldChange}
                            placeholder="01098765432"
                          />
                          {errors.contactPhone && (
                            <span className="application-error">
                              {errors.contactPhone}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="application-field">
                        <label htmlFor="description">Description</label>
                        <textarea
                          id="description"
                          name="description"
                          value={form.description}
                          onChange={handleFieldChange}
                          placeholder="Tell customers what your restaurant serves."
                        />
                        {errors.description && (
                          <span className="application-error">{errors.description}</span>
                        )}
                      </div>

                      <h2 className="mt-3">Restaurant Address</h2>

                      <div className="application-grid">
                        <div className="application-field">
                          <label htmlFor="city">City</label>
                          <input id="city" name="city" type="text" value={CITY} disabled />
                          <small>Service area is fixed to {CITY}.</small>
                        </div>

                        <div className="application-field">
                          <label htmlFor="district">District</label>
                          <input
                            id="district"
                            name="district"
                            type="text"
                            value={form.district}
                            onChange={handleFieldChange}
                            placeholder="District 1"
                          />
                          {errors.district && (
                            <span className="application-error">{errors.district}</span>
                          )}
                        </div>

                        <div className="application-field">
                          <label htmlFor="street">Street</label>
                          <input
                            id="street"
                            name="street"
                            type="text"
                            value={form.street}
                            onChange={handleFieldChange}
                            placeholder="Main Street"
                          />
                          {errors.street && (
                            <span className="application-error">{errors.street}</span>
                          )}
                        </div>

                        <div className="application-field">
                          <label htmlFor="building">Building (optional)</label>
                          <input
                            id="building"
                            name="building"
                            type="text"
                            value={form.building}
                            onChange={handleFieldChange}
                          />
                          {errors.building && (
                            <span className="application-error">{errors.building}</span>
                          )}
                        </div>

                        <div className="application-field">
                          <label htmlFor="landmark">Landmark (optional)</label>
                          <input
                            id="landmark"
                            name="landmark"
                            type="text"
                            value={form.landmark}
                            onChange={handleFieldChange}
                            placeholder="Near the park"
                          />
                          {errors.landmark && (
                            <span className="application-error">{errors.landmark}</span>
                          )}
                        </div>

                        <div className="application-field">
                          <label htmlFor="latitude">Latitude (optional)</label>
                          <input
                            id="latitude"
                            name="latitude"
                            type="text"
                            inputMode="decimal"
                            value={form.latitude}
                            onChange={handleFieldChange}
                            placeholder="30.9123"
                          />
                          {errors.latitude && (
                            <span className="application-error">{errors.latitude}</span>
                          )}
                        </div>

                        <div className="application-field">
                          <label htmlFor="longitude">Longitude (optional)</label>
                          <input
                            id="longitude"
                            name="longitude"
                            type="text"
                            inputMode="decimal"
                            value={form.longitude}
                            onChange={handleFieldChange}
                            placeholder="29.6789"
                          />
                          {errors.longitude && (
                            <span className="application-error">{errors.longitude}</span>
                          )}
                          <small>Enter latitude and longitude together, or leave both empty.</small>
                        </div>
                      </div>

                      <div className="application-actions">
                        <button type="submit" className="application-primary-btn">
                          Continue to Documents
                        </button>
                      </div>
                    </div>
                  </form>
                )}

                {step === 'documents' && (
                  <div className="application-card">
                    <h2>Documents</h2>
                    <p className="text-muted small">
                      Add 2 to 8 files. At least one business document and one owner
                      identity document are required. Allowed types: PDF, JPG, PNG.
                    </p>

                    {documentError && (
                      <div className="application-alert error" role="alert">
                        {documentError}
                      </div>
                    )}

                    {DOCUMENT_KINDS.map((kind) => (
                      <div className="document-kind-block" key={kind.value}>
                        <h3>{kind.label}</h3>
                        <p>{kind.hint}</p>
                        <input
                          id={`upload-${kind.value}`}
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                          multiple
                          disabled={Boolean(applicationId) || creatingDraft || anyUploading}
                          onChange={(event) => handleFilesSelected(kind.value, event)}
                        />
                      </div>
                    ))}

                    {documents.length > 0 && (
                      <ul className="document-list">
                        {documents.map((doc) => (
                          <li className="document-item" key={doc.localId}>
                            <div>
                              <strong>
                                {KIND_LABELS[doc.kind]}: {doc.originalName}
                              </strong>
                              <small>
                                {(doc.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                              </small>
                              {doc.error && (
                                <div className="application-error">{doc.error}</div>
                              )}
                              {doc.status === 'uploading' && (
                                <div className="document-progress">
                                  <span style={{ width: `${doc.progress}%` }} />
                                </div>
                              )}
                            </div>

                            <div className="d-flex align-items-center gap-2 flex-wrap">
                              <span className={`status-badge ${doc.status}`}>
                                {doc.status === 'uploading'
                                  ? `${STATUS_LABELS[doc.status]} ${doc.progress}%`
                                  : STATUS_LABELS[doc.status]}
                              </span>

                              {doc.status === 'failed' && doc.documentId && doc.file && (
                                <button
                                  type="button"
                                  className="application-secondary-btn"
                                  onClick={() => handleRetryDocument(doc)}
                                  disabled={anyUploading}
                                >
                                  Retry
                                </button>
                              )}

                              {applicationId &&
                                doc.documentId &&
                                !doc.file &&
                                doc.status !== 'uploading' &&
                                doc.status !== 'uploaded' && (
                                  <label className="application-secondary-btn mb-0">
                                    {doc.status === 'failed' ? 'Choose File Again' : 'Choose File'}
                                    <input
                                      type="file"
                                      hidden
                                      accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
                                      disabled={anyUploading}
                                      onChange={(event) => handleAttachDraftFile(doc, event)}
                                    />
                                  </label>
                                )}

                              {!applicationId && doc.status !== 'uploading' && (
                                <button
                                  type="button"
                                  className="application-danger-btn"
                                  onClick={() => removeDocument(doc.localId)}
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          </li>
                        ))}
                      </ul>
                    )}

                    <div className="application-actions">
                      {!applicationId && (
                        <button
                          type="button"
                          className="application-secondary-btn"
                          onClick={() => setStep('details')}
                          disabled={creatingDraft}
                        >
                          Back
                        </button>
                      )}

                      {!applicationId && !draftExpired && (
                        <button
                          type="button"
                          className="application-primary-btn"
                          onClick={handleCreateDraft}
                          disabled={creatingDraft || anyUploading}
                        >
                          {creatingDraft ? 'Creating Draft and Uploading...' : 'Create Draft and Upload'}
                        </button>
                      )}

                      {applicationId && (
                        <>
                          <button
                            type="button"
                            className="application-primary-btn"
                            onClick={() => setStep('review')}
                            disabled={anyUploading || creatingDraft || !allUploaded}
                          >
                            Continue to Review
                          </button>
                          <button
                            type="button"
                            className="application-danger-btn"
                            onClick={handleDeleteDraft}
                            disabled={deletingDraft || anyUploading || creatingDraft}
                          >
                            {deletingDraft ? 'Deleting...' : 'Cancel / Delete Draft'}
                          </button>
                        </>
                      )}

                      {applicationId && (
                        <span className="text-muted small align-self-center">
                          {uploadedCount} of {documents.length} files uploaded
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {step === 'review' && (
                  <>
                    <div className="application-card">
                      <h2>Review Your Application</h2>

                      <div className="review-grid">
                        <div className="review-block">
                          <h3>Applicant</h3>
                          <p>
                            {normalizeText(form.firstName)} {normalizeText(form.lastName)}
                          </p>
                          <p>{normalizeText(form.email).toLowerCase()}</p>
                          <p>{normalizePhone(form.phone)}</p>
                        </div>

                        <div className="review-block">
                          <h3>Restaurant</h3>
                          <p>{normalizeText(form.restaurantName)}</p>
                          <p>{normalizeText(form.description)}</p>
                          <p>Phone: {normalizePhone(form.contactPhone)}</p>
                        </div>

                        <div className="review-block">
                          <h3>Address</h3>
                          <p>{CITY}</p>
                          <p>
                            {normalizeText(form.district)}, {normalizeText(form.street)}
                          </p>
                          {normalizeText(form.building) && (
                            <p>Building: {normalizeText(form.building)}</p>
                          )}
                          {normalizeText(form.landmark) && (
                            <p>Landmark: {normalizeText(form.landmark)}</p>
                          )}
                          {normalizeText(form.latitude) && normalizeText(form.longitude) && (
                            <p>
                              Location: {normalizeText(form.latitude)},{' '}
                              {normalizeText(form.longitude)}
                            </p>
                          )}
                        </div>

                        <div className="review-block">
                          <h3>Documents</h3>
                          {documents.map((doc) => (
                            <p key={doc.localId}>
                              {KIND_LABELS[doc.kind]}: {doc.originalName}{' '}
                              <span className={`status-badge ${doc.status}`}>
                                {STATUS_LABELS[doc.status]}
                              </span>
                            </p>
                          ))}
                        </div>
                      </div>

                      {pageError && (
                        <div className="application-alert error mt-3" role="alert">
                          {pageError}
                        </div>
                      )}

                      <div className="application-actions">
                        <button
                          type="button"
                          className="application-secondary-btn"
                          onClick={() => setStep('documents')}
                          disabled={submitting}
                        >
                          Back to Documents
                        </button>

                        <button
                          type="button"
                          className="application-primary-btn"
                          onClick={handleSubmitApplication}
                          disabled={submitting || !allUploaded || draftExpired}
                        >
                          {submitting ? 'Submitting...' : 'Submit Application'}
                        </button>

                        <button
                          type="button"
                          className="application-danger-btn"
                          onClick={handleDeleteDraft}
                          disabled={submitting || deletingDraft}
                        >
                          {deletingDraft ? 'Deleting...' : 'Cancel / Delete Draft'}
                        </button>
                      </div>

                      {!allUploaded && (
                        <p className="text-muted small mt-2">
                          Upload every document before you submit.
                        </p>
                      )}
                    </div>
                  </>
                )}

                {isSignedIn && (
                  <div className="application-card my-applications">
                    <div className="my-applications-header">
                      <h2 className="mb-0">My Applications</h2>
                      <button
                        type="button"
                        className="application-secondary-btn"
                        onClick={loadMyApplications}
                        disabled={appsLoading}
                      >
                        {appsLoading ? 'Refreshing...' : 'Refresh'}
                      </button>
                    </div>

                    {appsError && (
                      <div className="application-alert error" role="alert">
                        {appsError}
                      </div>
                    )}

                    {!appsError && !appsLoading && myApplications.length === 0 && (
                      <p className="text-muted small mb-0">
                        You have no applications yet.
                      </p>
                    )}

                    <ul className="my-applications-list">
                      {myApplications.map((application) => {
                        const status = String(application?.status || 'draft')
                        return (
                          <li key={application?._id} className="my-application-item">
                            <div>
                              <strong>
                                {application?.restaurant?.name || 'Restaurant application'}
                              </strong>
                              <small>
                                Submitted:{' '}
                                {formatDate(application?.submittedAt)}
                              </small>
                              {status === 'rejected' && application?.rejectionReason && (
                                <p className="rejection-reason">
                                  Reason: {application.rejectionReason}
                                </p>
                              )}
                            </div>
                            <div className="d-flex align-items-center gap-2 flex-wrap">
                              <span className={`status-badge ${status}`}>{status}</span>
                              {status === 'draft' && (
                                <>
                                  <button
                                    type="button"
                                    className="application-primary-btn"
                                    onClick={() => handleContinueDraft(application)}
                                    disabled={Boolean(deletingApplicationId)}
                                  >
                                    Continue / Review
                                  </button>
                                  <button
                                    type="button"
                                    className="application-danger-btn"
                                    onClick={() => handleDeleteApplicationDraft(application)}
                                    disabled={Boolean(deletingApplicationId)}
                                  >
                                    {deletingApplicationId === String(application?._id)
                                      ? 'Deleting...'
                                      : 'Delete Draft'}
                                  </button>
                                </>
                              )}
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                )}
              </>
            )}
          </div>
        </main>
      )}

      <Footer />
    </div>
  )
}

export default RestaurantApplicationPage
