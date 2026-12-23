import { Component, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import FoodImage from '../components/FoodImage'
import { clearAuth } from '../services/api'
import {
  AVATAR_UPLOAD_STAGES,
  getMySessions,
  getProfile,
  isValidAvatarUrl,
  revokeAllSessions,
  revokeSession,
  syncStoredUserWithRole,
  updateProfile,
  uploadAvatar,
  validateAvatarFile,
} from '../services/profileService'
import { cancelMyOrder, getAllMyOrders } from '../services/orderService'
import { getMenuItemImage, getRestaurantImage } from '../utils/foodAssets'
import './CustomerProfilePage.css'

const ACTIVE_ORDER_STATUSES = new Set(['pending', 'accepted', 'preparing', 'ready'])

const ORDER_STEPS = [
  { key: 'pending', label: 'Pending' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready' },
  { key: 'completed', label: 'Completed' },
]

const STATUS_LABELS = {
  pending: 'Pending Confirmation',
  accepted: 'Accepted',
  preparing: 'Preparing',
  ready: 'Ready for Pickup',
  completed: 'Completed',
  cancelled: 'Cancelled',
  rejected: 'Rejected',
}

function logDevError(label, err) {
  if (import.meta.env.DEV) {
    console.error(label, err)
  }
}

function formatAvatarUploadError(err) {
  const detail = err?.message || 'Failed to upload profile photo.'

  if (err?.stage === AVATAR_UPLOAD_STAGES.PRESIGN) {
    return `The upload could not start (sign-in or server error): ${detail}`
  }

  if (err?.stage === AVATAR_UPLOAD_STAGES.STORAGE) {
    if (err?.kind === 'offline') {
      return `${detail} Your profile was not changed.`
    }
    if (err?.kind === 'network') {
      return `The file could not be sent to image storage because the connection was reset or blocked. ${detail} Your profile was not changed.`
    }
    return `Image storage rejected the upload. ${detail} Your profile was not changed.`
  }

  if (err?.stage === AVATAR_UPLOAD_STAGES.SAVE) {
    return detail
  }

  return detail
}

function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function normalizeUser(raw) {
  if (!isPlainObject(raw)) return null
  const user = raw.user
  if (isPlainObject(user)) return user
  return raw
}

function normalizeOrders(list) {
  if (!Array.isArray(list)) return []
  return list
    .filter((order) => isPlainObject(order))
    .map((order) => ({
      ...order,
      items: Array.isArray(order.items)
        ? order.items.filter((item) => isPlainObject(item))
        : [],
    }))
}

function normalizeSessions(list) {
  if (!Array.isArray(list)) return []
  return list.filter((session) => isPlainObject(session))
}

function formatEGP(cents) {
  const numeric = Number(cents)
  if (!Number.isFinite(numeric)) return '0.00 EGP'
  return `${(numeric / 100).toFixed(2)} EGP`
}

function formatDateTime(value) {
  if (!value) return 'Not available'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Not available'
  return date.toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function formatDate(value) {
  if (!value) return 'Not available'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return 'Not available'
  return date.toLocaleDateString()
}

function getInitials(user) {
  const first = String(user?.firstName || '')[0] || ''
  const last = String(user?.lastName || '')[0] || ''
  const initials = `${first}${last}`.toUpperCase()
  if (initials) return initials
  return (String(user?.email || '')[0] || 'U').toUpperCase()
}

function getDisplayName(user) {
  const fullName = [user?.firstName, user?.lastName].filter(Boolean).join(' ')
  return fullName || user?.email || 'Customer'
}

function getStepIndex(status) {
  return ORDER_STEPS.findIndex((step) => step.key === status)
}

class ProfileSectionBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, errorMessage: '' }
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected error.',
    }
  }

  componentDidCatch(error, info) {
    if (import.meta.env.DEV) {
      console.error(`Profile section crashed (${this.props.sectionName}):`, error, info)
    }
  }

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' })
    if (typeof this.props.onRetry === 'function') {
      this.props.onRetry()
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <section className="profile-section-card">
          <h2>{this.props.sectionName}</h2>
          <div className="orders-empty-state is-error" role="alert">
            <p>{this.props.sectionName} could not be shown.</p>
            <p className="profile-boundary-detail">{this.state.errorMessage}</p>
            <button
              type="button"
              className="profile-btn-sm profile-refresh-btn"
              onClick={this.handleRetry}
            >
              Retry
            </button>
          </div>
        </section>
      )
    }

    return this.props.children
  }
}

function CustomerProfilePage() {
  const navigate = useNavigate()
  const fileInputRef = useRef(null)
  const mountedRef = useRef(true)
  const ordersInFlightRef = useRef(false)
  const sessionsInFlightRef = useRef(false)
  const avatarUploadInFlightRef = useRef(false)

  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  // Profile edit state
  const [isEditing, setIsEditing] = useState(false)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [saving, setSaving] = useState(false)
  const [editFeedback, setEditFeedback] = useState({ type: '', text: '' })

  // Avatar upload state
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState('')
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [avatarProgress, setAvatarProgress] = useState(0)
  const [avatarFeedback, setAvatarFeedback] = useState({ type: '', text: '' })

  // Orders state
  const [orders, setOrders] = useState([])
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [ordersError, setOrdersError] = useState('')
  const [orderFilter, setOrderFilter] = useState('all')
  const [confirmCancelId, setConfirmCancelId] = useState('')
  const [cancellingOrderId, setCancellingOrderId] = useState('')
  const [orderActionFeedback, setOrderActionFeedback] = useState({
    type: '',
    text: '',
  })

  // Sessions state
  const [sessions, setSessions] = useState([])
  const [sessionsLoaded, setSessionsLoaded] = useState(false)
  const [sessionsError, setSessionsError] = useState('')
  const [sessionsLoading, setSessionsLoading] = useState(false)
  const [revokingSessionId, setRevokingSessionId] = useState('')
  const [revokingAll, setRevokingAll] = useState(false)
  const [sessionFeedback, setSessionFeedback] = useState({ type: '', text: '' })

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  const loadOrders = useCallback(async ({ silent = false } = {}) => {
    // Skip a poll tick while a previous request is still running.
    if (ordersInFlightRef.current) return
    ordersInFlightRef.current = true

    try {
      if (!silent && mountedRef.current) {
        setOrdersLoading(true)
      }
      const list = await getAllMyOrders()
      if (!mountedRef.current) return
      setOrders(normalizeOrders(list))
      setOrdersError('')
    } catch (err) {
      logDevError('Failed to load profile orders:', err)
      if (!mountedRef.current) return
      setOrdersError(err?.message || 'Failed to load your orders.')
    } finally {
      ordersInFlightRef.current = false
      if (mountedRef.current && !silent) {
        setOrdersLoading(false)
      }
    }
  }, [])

  const loadSessions = useCallback(async () => {
    if (sessionsInFlightRef.current) return
    sessionsInFlightRef.current = true

    try {
      if (mountedRef.current) {
        setSessionsLoading(true)
      }
      const list = await getMySessions()
      if (!mountedRef.current) return
      setSessions(normalizeSessions(list))
      setSessionsError('')
    } catch (err) {
      logDevError('Failed to load active sessions:', err)
      if (!mountedRef.current) return
      setSessionsError(err?.message || 'Failed to load active sessions.')
    } finally {
      sessionsInFlightRef.current = false
      if (mountedRef.current) {
        setSessionsLoading(false)
        setSessionsLoaded(true)
      }
    }
  }, [])

  useEffect(() => {
    let active = true

    async function loadProfileData() {
      try {
        const response = await getProfile()
        if (!active || !mountedRef.current) return

        const loadedUser = normalizeUser(response)
        if (!loadedUser) {
          setError('Could not load your profile.')
          return
        }

        let resolvedUser = loadedUser
        try {
          resolvedUser = normalizeUser(syncStoredUserWithRole(loadedUser)) || loadedUser
        } catch (syncErr) {
          logDevError('Failed to sync stored user:', syncErr)
        }

        if (!active || !mountedRef.current) return
        setUser(resolvedUser)
        setError('')
      } catch (err) {
        logDevError('Failed to load profile:', err)
        if (!active || !mountedRef.current) return
        if (err?.status === 401 || err?.status === 403) {
          setError('Please sign in to view your profile.')
        } else {
          setError(err?.message || 'Failed to load your profile.')
        }
      } finally {
        if (active && mountedRef.current) {
          setLoading(false)
        }
      }
    }

    loadProfileData()

    return () => {
      active = false
    }
  }, [])

  // Load secondary sections. Failures stay local and never clear the profile.
  useEffect(() => {
    if (!user) return undefined

    const timerId = window.setTimeout(() => {
      loadOrders()
      loadSessions()
    }, 0)

    return () => window.clearTimeout(timerId)
  }, [user, loadOrders, loadSessions])

  // Clean up object URL on unmount or change
  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) {
        URL.revokeObjectURL(avatarPreviewUrl)
      }
    }
  }, [avatarPreviewUrl])

  const hasActiveOrders = useMemo(
    () =>
      orders.some(
        (order) => order && ACTIVE_ORDER_STATUSES.has(order.status)
      ),
    [orders]
  )

  // Poll active orders every 15 seconds
  useEffect(() => {
    if (!user || !hasActiveOrders) return undefined

    const intervalId = window.setInterval(() => {
      if (!mountedRef.current) return
      loadOrders({ silent: true })
    }, 15000)

    return () => window.clearInterval(intervalId)
  }, [user, hasActiveOrders, loadOrders])

  const filteredOrders = useMemo(() => {
    if (orderFilter === 'active') {
      return orders.filter(
        (order) => order && ACTIVE_ORDER_STATUSES.has(order.status)
      )
    }
    if (orderFilter === 'completed') {
      return orders.filter((order) => order?.status === 'completed')
    }
    if (orderFilter === 'closed') {
      return orders.filter(
        (order) => order?.status === 'cancelled' || order?.status === 'rejected'
      )
    }
    return orders
  }, [orders, orderFilter])

  const orderCounts = useMemo(
    () => ({
      all: orders.length,
      active: orders.filter(
        (order) => order && ACTIVE_ORDER_STATUSES.has(order.status)
      ).length,
      completed: orders.filter((order) => order?.status === 'completed').length,
      closed: orders.filter(
        (order) => order?.status === 'cancelled' || order?.status === 'rejected'
      ).length,
    }),
    [orders]
  )

  const secondaryBannerText = [
    ordersError ? `Orders: ${ordersError}` : '',
    sessionsError ? `Sessions: ${sessionsError}` : '',
  ]
    .filter(Boolean)
    .join(' · ')

  function handleEdit() {
    setFirstName(user?.firstName || '')
    setLastName(user?.lastName || '')
    setEditFeedback({ type: '', text: '' })
    setIsEditing(true)
  }

  async function handleSave(e) {
    e.preventDefault()

    const trimmedFirst = firstName.trim()
    const trimmedLast = lastName.trim()

    if (trimmedFirst.length < 3 || trimmedFirst.length > 20) {
      setEditFeedback({
        type: 'error',
        text: 'First name must be between 3 and 20 characters.',
      })
      return
    }

    if (trimmedLast.length < 3 || trimmedLast.length > 40) {
      setEditFeedback({
        type: 'error',
        text: 'Last name must be between 3 and 40 characters.',
      })
      return
    }

    try {
      setSaving(true)
      setEditFeedback({ type: '', text: '' })

      const response = await updateProfile({
        firstName: trimmedFirst,
        lastName: trimmedLast,
      })

      if (!mountedRef.current) return

      const updatedUser = normalizeUser(response)
      if (!updatedUser) {
        setEditFeedback({
          type: 'error',
          text: 'Could not read the updated profile.',
        })
        return
      }

      let resolvedUser = updatedUser
      try {
        resolvedUser = normalizeUser(syncStoredUserWithRole(updatedUser)) || updatedUser
      } catch (syncErr) {
        logDevError('Failed to sync stored user:', syncErr)
      }

      setUser(resolvedUser)
      setIsEditing(false)
      setEditFeedback({
        type: 'success',
        text: 'Profile updated successfully!',
      })
    } catch (err) {
      logDevError('Failed to update profile:', err)
      if (!mountedRef.current) return
      setEditFeedback({
        type: 'error',
        text: err?.message || 'Failed to update profile.',
      })
    } finally {
      if (mountedRef.current) {
        setSaving(false)
      }
    }
  }

  function handlePickAvatar() {
    setAvatarFeedback({ type: '', text: '' })
    fileInputRef.current?.click()
  }

  async function handleAvatarChange(e) {
    if (avatarUploadInFlightRef.current) {
      e.target.value = ''
      return
    }

    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    const validationError = validateAvatarFile(file)
    if (validationError) {
      setAvatarFeedback({ type: 'error', text: validationError })
      return
    }

    avatarUploadInFlightRef.current = true
    const objectUrl = URL.createObjectURL(file)
    setAvatarPreviewUrl(objectUrl)
    setAvatarUploading(true)
    setAvatarProgress(0)
    setAvatarFeedback({ type: '', text: '' })

    try {
      const updatedUser = normalizeUser(await uploadAvatar(file, setAvatarProgress))
      if (!mountedRef.current) return
      if (!updatedUser) {
        throw new Error('Could not read the updated profile.')
      }

      let resolvedUser = updatedUser
      try {
        resolvedUser = normalizeUser(syncStoredUserWithRole(updatedUser)) || updatedUser
      } catch (syncErr) {
        logDevError('Failed to sync stored user:', syncErr)
      }

      setUser(resolvedUser)
      setAvatarFeedback({
        type: 'success',
        text: 'Profile photo updated.',
      })
    } catch (err) {
      logDevError('Failed to upload profile photo:', {
        stage: err?.stage || 'unknown',
        kind: err?.kind || '',
        status: err?.status,
        message: err?.message,
        details: err?.details,
      })
      if (!mountedRef.current) return
      setAvatarFeedback({
        type: 'error',
        text: formatAvatarUploadError(err),
      })
    } finally {
      avatarUploadInFlightRef.current = false
      if (mountedRef.current) {
        setAvatarUploading(false)
        setAvatarProgress(0)
        setAvatarPreviewUrl('')
      }
      URL.revokeObjectURL(objectUrl)
    }
  }

  async function handleRemoveAvatar() {
    if (avatarUploadInFlightRef.current) return
    avatarUploadInFlightRef.current = true

    try {
      setAvatarUploading(true)
      setAvatarFeedback({ type: '', text: '' })
      const response = await updateProfile({ avatar: null })
      if (!mountedRef.current) return

      const updatedUser = normalizeUser(response)
      if (!updatedUser) {
        throw new Error('Could not read the updated profile.')
      }

      let resolvedUser = updatedUser
      try {
        resolvedUser = normalizeUser(syncStoredUserWithRole(updatedUser)) || updatedUser
      } catch (syncErr) {
        logDevError('Failed to sync stored user:', syncErr)
      }

      setUser(resolvedUser)
      setAvatarFeedback({
        type: 'success',
        text: 'Profile photo removed.',
      })
    } catch (err) {
      logDevError('Failed to remove profile photo:', err)
      if (!mountedRef.current) return
      setAvatarFeedback({
        type: 'error',
        text: err?.message || 'Failed to remove profile photo.',
      })
    } finally {
      avatarUploadInFlightRef.current = false
      if (mountedRef.current) {
        setAvatarUploading(false)
      }
    }
  }

  async function handleCancelOrder(order) {
    if (!isPlainObject(order)) return
    const orderId = order._id
    const restaurantId = order.restaurantId
    if (!orderId || !restaurantId || order.status !== 'pending') return

    try {
      setCancellingOrderId(orderId)
      setOrderActionFeedback({ type: '', text: '' })

      const updatedOrder = await cancelMyOrder({ orderId, restaurantId })
      if (!mountedRef.current) return

      if (isPlainObject(updatedOrder)) {
        setOrders((prev) =>
          prev.map((item) =>
            item?._id === orderId
              ? {
                  ...item,
                  ...updatedOrder,
                  restaurantName: item.restaurantName,
                  restaurantLogo: item.restaurantLogo,
                }
              : item
          )
        )
      }
      setConfirmCancelId('')
      setOrderActionFeedback({
        type: 'success',
        text: `Order #${String(orderId).slice(-8).toUpperCase()} has been cancelled.`,
      })
      loadOrders({ silent: true })
    } catch (err) {
      logDevError('Failed to cancel order:', err)
      if (!mountedRef.current) return
      setOrderActionFeedback({
        type: 'error',
        text: err?.message || 'Could not cancel this order.',
      })
    } finally {
      if (mountedRef.current) {
        setCancellingOrderId('')
      }
    }
  }

  async function handleRevokeSession(sessionId) {
    if (!sessionId) {
      setSessionFeedback({
        type: 'error',
        text: 'This session has no ID and cannot be revoked.',
      })
      return
    }

    try {
      setRevokingSessionId(sessionId)
      setSessionFeedback({ type: '', text: '' })
      await revokeSession(sessionId)
      if (!mountedRef.current) return
      setSessions((prev) => prev.filter((item) => item?._id !== sessionId))
      setSessionFeedback({
        type: 'success',
        text: 'Session revoked.',
      })
    } catch (err) {
      logDevError('Failed to revoke session:', err)
      if (!mountedRef.current) return
      setSessionFeedback({
        type: 'error',
        text: err?.message || 'Failed to revoke session.',
      })
    } finally {
      if (mountedRef.current) {
        setRevokingSessionId('')
      }
    }
  }

  async function handleRevokeAllSessions() {
    try {
      setRevokingAll(true)
      setSessionFeedback({ type: '', text: '' })
      await revokeAllSessions()
      clearAuth()
      navigate('/signin', { replace: true })
    } catch (err) {
      logDevError('Failed to revoke all sessions:', err)
      if (!mountedRef.current) return
      setSessionFeedback({
        type: 'error',
        text: err?.message || 'Failed to sign out of all sessions.',
      })
    } finally {
      if (mountedRef.current) {
        setRevokingAll(false)
      }
    }
  }

  const safeUser = isPlainObject(user) ? user : null
  const displayedAvatar =
    avatarPreviewUrl || (isValidAvatarUrl(safeUser?.avatar) ? safeUser.avatar : '')
  const displayName = getDisplayName(safeUser)

  const ordersSection = (
    <section className="profile-section-card">
      <div className="profile-section-header">
        <div>
          <h2>My Orders</h2>
          <p className="profile-section-subtitle">
            Track active orders in real time or review past orders.
            {hasActiveOrders && (
              <span className="orders-live-pill">Live updates on</span>
            )}
          </p>
        </div>

        <button
          type="button"
          className="profile-btn-sm profile-refresh-btn"
          onClick={() => loadOrders()}
          disabled={ordersLoading}
        >
          {ordersLoading ? 'Refreshing...' : 'Refresh Orders'}
        </button>
      </div>

      <div className="orders-filter-bar" role="tablist" aria-label="Filter orders">
        {[
          { id: 'all', label: `All (${orderCounts.all})` },
          { id: 'active', label: `Active (${orderCounts.active})` },
          { id: 'completed', label: `Completed (${orderCounts.completed})` },
          { id: 'closed', label: `Cancelled / Rejected (${orderCounts.closed})` },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={orderFilter === tab.id}
            className={`orders-filter-tab ${
              orderFilter === tab.id ? 'is-active' : ''
            }`}
            onClick={() => setOrderFilter(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {orderActionFeedback.text && (
        <p
          className={`profile-inline-feedback mb-3 ${
            orderActionFeedback.type === 'error' ? 'is-error' : 'is-success'
          }`}
        >
          {orderActionFeedback.text}
        </p>
      )}

      {ordersLoading && orders.length === 0 ? (
        <div className="orders-empty-state">Loading your orders...</div>
      ) : ordersError && orders.length === 0 ? (
        <div className="orders-empty-state is-error" role="alert">
          <p>{ordersError}</p>
          <button
            type="button"
            className="profile-btn-sm profile-refresh-btn"
            onClick={() => loadOrders()}
            disabled={ordersLoading}
          >
            Retry
          </button>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="orders-empty-state">
          <p>
            {orders.length === 0
              ? 'You have not placed any orders yet.'
              : 'No orders match this filter.'}
          </p>
          {orders.length === 0 && (
            <Link to="/restaurants" className="profile-signin-btn">
              Browse Restaurants
            </Link>
          )}
        </div>
      ) : (
        <div className="orders-list">
          {filteredOrders.map((order, orderIndex) => {
            const orderKey = order?._id || `order-${orderIndex}`
            const status = order?.status || 'unknown'
            const isFailedTerminal = status === 'cancelled' || status === 'rejected'
            const currentStep = getStepIndex(status)
            const isPending = status === 'pending'
            const isConfirming = confirmCancelId === order?._id
            const isCancelling = cancellingOrderId === order?._id
            const items = Array.isArray(order?.items) ? order.items : []
            const shortRef = order?._id
              ? String(order._id).slice(-8).toUpperCase()
              : 'ORDER'
            const canViewOrder = Boolean(order?._id && order?.restaurantId)
            const restaurantImage = getRestaurantImage(order, {
              name: order?.restaurantName || 'Restaurant',
            })

            return (
              <article key={orderKey} className="order-card">
                <div className="order-card-top">
                  <div>
                    <div className="order-restaurant-row">
                      <span className="order-restaurant-thumb">
                        <FoodImage
                          src={restaurantImage.src}
                          fallback={restaurantImage.fallback}
                          alt={order?.restaurantName || 'Restaurant'}
                          loading="lazy"
                        />
                      </span>
                      <h3>{order?.restaurantName || 'Restaurant'}</h3>
                      <span className="order-ref-chip">#{shortRef}</span>
                    </div>
                    <p className="order-timestamp">
                      Placed {formatDateTime(order?.createdAt)}
                    </p>
                  </div>

                  <span className={`order-status-badge status-${status}`}>
                    {STATUS_LABELS[status] || status}
                  </span>
                </div>

                {/* Status progression */}
                {isFailedTerminal ? (
                  <div className="order-terminal-banner">
                    {status === 'cancelled'
                      ? 'This order was cancelled.'
                      : 'This order was rejected by the restaurant.'}
                    {order?.statusUpdatedAt && (
                      <span> ({formatDateTime(order.statusUpdatedAt)})</span>
                    )}
                  </div>
                ) : (
                  <ol className="order-stepper" aria-label="Order progress">
                    {ORDER_STEPS.map((step, index) => {
                      const isDone = currentStep >= index && currentStep !== -1
                      const isCurrent = currentStep === index

                      return (
                        <li
                          key={step.key}
                          className={`order-step ${isDone ? 'is-done' : ''} ${
                            isCurrent ? 'is-current' : ''
                          }`}
                        >
                          <span className="order-step-dot" />
                          <span className="order-step-label">{step.label}</span>
                        </li>
                      )
                    })}
                  </ol>
                )}

                {/* Itemized items */}
                <ul className="order-items-list">
                  {items.map((item, idx) => {
                    const lineDiscount = Number(item?.lineDiscountCents)
                    const hasLineDiscount =
                      Number.isFinite(lineDiscount) && lineDiscount > 0
                    const quantity = Number(item?.quantity)
                    const itemImage = getMenuItemImage(item)

                    return (
                      <li
                        key={`${item?.itemId || idx}-${idx}`}
                        className="order-item-row"
                      >
                        <div className="order-item-info">
                          <span className="order-item-thumb">
                            <FoodImage
                              src={itemImage.src}
                              fallback={itemImage.fallback}
                              alt={item?.name || 'Item'}
                              loading="lazy"
                            />
                          </span>
                          <span className="order-item-qty">
                            {Number.isFinite(quantity) ? quantity : 1}x
                          </span>
                          <span className="order-item-name">
                            {item?.name || 'Item'}
                          </span>
                          {item?.offer?.title && (
                            <span className="order-offer-tag">
                              {String(item.offer.title)}
                            </span>
                          )}
                        </div>
                        <div className="order-item-price">
                          {hasLineDiscount && (
                            <span className="order-price-strike">
                              {formatEGP(item?.lineOriginalPriceCents)}
                            </span>
                          )}
                          <span>{formatEGP(item?.lineFinalPriceCents)}</span>
                        </div>
                      </li>
                    )
                  })}
                </ul>

                <div className="order-card-footer">
                  <div className="order-totals">
                    {Number(order?.totals?.discountCents) > 0 && (
                      <span className="order-discount-note">
                        Saved {formatEGP(order.totals.discountCents)}
                      </span>
                    )}
                    <strong>
                      Total: {formatEGP(order?.totals?.totalCents)}
                    </strong>
                  </div>

                  <div className="order-card-actions">
                    {isPending && !isConfirming && order?._id && (
                      <button
                        type="button"
                        className="profile-btn-sm order-cancel-btn"
                        onClick={() => setConfirmCancelId(order._id)}
                        disabled={isCancelling}
                      >
                        Cancel Order
                      </button>
                    )}

                    {isPending && isConfirming && order?._id && (
                      <div className="order-confirm-inline">
                        <button
                          type="button"
                          className="profile-btn-sm order-cancel-confirm-btn"
                          onClick={() => handleCancelOrder(order)}
                          disabled={isCancelling}
                        >
                          {isCancelling ? 'Cancelling...' : 'Confirm Cancel'}
                        </button>
                        <button
                          type="button"
                          className="profile-btn-sm order-keep-btn"
                          onClick={() => setConfirmCancelId('')}
                          disabled={isCancelling}
                        >
                          Keep
                        </button>
                      </div>
                    )}

                    {canViewOrder && (
                      <Link
                        to={`/restaurants/${encodeURIComponent(
                          order.restaurantId
                        )}/orders/${encodeURIComponent(
                          order._id
                        )}/confirmation`}
                        state={{
                          order,
                          restaurantId: order.restaurantId,
                        }}
                        className="profile-btn-sm order-details-link"
                      >
                        View Confirmation
                      </Link>
                    )}
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}
    </section>
  )

  const sessionsSection = (
    <section className="profile-section-card">
      <div className="profile-section-header">
        <div>
          <h2>Security &amp; Active Sessions</h2>
          <p className="profile-section-subtitle">
            Reset your password via email OTP or manage signed-in devices.
          </p>
        </div>

        <div className="profile-session-actions">
          <button
            type="button"
            className="profile-btn-sm profile-refresh-btn"
            onClick={() => loadSessions()}
            disabled={sessionsLoading}
          >
            {sessionsLoading ? 'Refreshing...' : 'Refresh Sessions'}
          </button>
          <Link
            to="/forgot-password"
            className="profile-btn-sm profile-refresh-btn"
          >
            Reset Password
          </Link>
        </div>
      </div>

      {sessionFeedback.text && (
        <p
          className={`profile-inline-feedback mb-3 ${
            sessionFeedback.type === 'error' ? 'is-error' : 'is-success'
          }`}
        >
          {sessionFeedback.text}
        </p>
      )}

      {!sessionsLoaded ? (
        <p className="profile-muted-note">Loading active sessions...</p>
      ) : sessionsError && sessions.length === 0 ? (
        <div className="orders-empty-state is-error" role="alert">
          <p>{sessionsError}</p>
          <button
            type="button"
            className="profile-btn-sm profile-refresh-btn"
            onClick={() => loadSessions()}
            disabled={sessionsLoading}
          >
            Retry
          </button>
        </div>
      ) : sessions.length === 0 ? (
        <p className="profile-muted-note">No active sessions reported.</p>
      ) : (
        <>
          <ul className="sessions-list">
            {sessions.map((session, index) => {
              const sessionId = session?._id
              const sessionKey = sessionId || `session-${index}`
              const deviceInfo = String(
                session?.deviceInfo || 'Web Browser Session'
              )
              const ipAddress = String(session?.ipAddress || '')

              return (
                <li key={sessionKey} className="session-row">
                  <div>
                    <strong className="session-device">{deviceInfo}</strong>
                    <span className="session-meta">
                      {ipAddress ? `IP ${ipAddress} · ` : ''}
                      Started {formatDateTime(session?.createdAt)}
                    </span>
                  </div>

                  <button
                    type="button"
                    className="profile-btn-sm order-cancel-btn"
                    onClick={() => handleRevokeSession(sessionId)}
                    disabled={
                      !sessionId ||
                      revokingSessionId === sessionId ||
                      revokingAll
                    }
                  >
                    {revokingSessionId === sessionId ? 'Revoking...' : 'Revoke'}
                  </button>
                </li>
              )
            })}
          </ul>

          <div className="sessions-footer">
            <button
              type="button"
              className="profile-btn-sm order-cancel-btn"
              onClick={handleRevokeAllSessions}
              disabled={revokingAll}
            >
              {revokingAll
                ? 'Signing out all devices...'
                : 'Sign Out All Devices'}
            </button>
          </div>
        </>
      )}
    </section>
  )

  return (
    <div className="customer-profile-page">
      <Navbar />

      <main className="container">
        <div className="profile-page-header">
          <h1>My Account</h1>
          <p>
            Manage your profile, security sessions, and track your New Nubaria
            City orders.
          </p>
        </div>

        {loading && (
          <div className="profile-message">Loading your profile...</div>
        )}

        {error && (
          <div className="profile-message" role="alert">
            <p>{error}</p>
            <Link to="/signin" className="profile-signin-btn">
              Sign In
            </Link>
          </div>
        )}

        {safeUser && (
          <div className="profile-layout-stack">
            {secondaryBannerText && (
              <div className="profile-banner is-error" role="alert">
                <span>
                  Some sections could not refresh. Your profile is still
                  available. {secondaryBannerText}
                </span>
                <button
                  type="button"
                  className="profile-btn-sm profile-refresh-btn"
                  onClick={() => {
                    loadOrders()
                    loadSessions()
                  }}
                >
                  Retry All
                </button>
              </div>
            )}

            {/* Profile & Avatar Card */}
            <section className="profile-info-card">
              <div className="profile-avatar-column">
                <div className="profile-avatar">
                  {displayedAvatar ? (
                    <img src={displayedAvatar} alt={displayName} />
                  ) : (
                    <span>{getInitials(safeUser)}</span>
                  )}
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="d-none"
                  disabled={avatarUploading}
                  onChange={handleAvatarChange}
                />

                <div className="profile-avatar-actions">
                  <button
                    type="button"
                    className="profile-btn-sm profile-avatar-btn"
                    onClick={handlePickAvatar}
                    disabled={avatarUploading}
                  >
                    {avatarUploading
                      ? avatarProgress > 0
                        ? `Uploading ${avatarProgress}%`
                        : 'Uploading...'
                      : displayedAvatar
                        ? 'Change Photo'
                        : 'Upload Photo'}
                  </button>

                  {isValidAvatarUrl(safeUser.avatar) && !avatarUploading && (
                    <button
                      type="button"
                      className="profile-btn-sm profile-avatar-remove-btn"
                      onClick={handleRemoveAvatar}
                    >
                      Remove
                    </button>
                  )}
                </div>

                <p className="profile-avatar-hint">JPG, PNG, WebP · Max 5 MB</p>

                {avatarFeedback.text && (
                  <p
                    className={`profile-inline-feedback ${
                      avatarFeedback.type === 'error' ? 'is-error' : 'is-success'
                    }`}
                  >
                    {avatarFeedback.text}
                  </p>
                )}
              </div>

              <div className="profile-user-info">
                {isEditing ? (
                  <form onSubmit={handleSave} className="profile-edit-form">
                    <h2>Edit Your Profile</h2>
                    <p className="profile-subtitle">
                      Update your display name.
                    </p>

                    <div className="mb-3">
                      <label htmlFor="profile-first-name">First Name</label>
                      <input
                        id="profile-first-name"
                        type="text"
                        className="form-control"
                        value={firstName}
                        minLength={3}
                        maxLength={20}
                        required
                        onChange={(e) => setFirstName(e.target.value)}
                      />
                    </div>

                    <div className="mb-3">
                      <label htmlFor="profile-last-name">Last Name</label>
                      <input
                        id="profile-last-name"
                        type="text"
                        className="form-control"
                        value={lastName}
                        minLength={3}
                        maxLength={40}
                        required
                        onChange={(e) => setLastName(e.target.value)}
                      />
                    </div>

                    {editFeedback.text && (
                      <p
                        className={`profile-inline-feedback ${
                          editFeedback.type === 'error'
                            ? 'is-error'
                            : 'is-success'
                        }`}
                      >
                        {editFeedback.text}
                      </p>
                    )}

                    <div className="profile-actions">
                      <button
                        type="submit"
                        className="profile-btn profile-save-btn"
                        disabled={saving}
                      >
                        {saving ? 'Saving...' : 'Save Changes'}
                      </button>

                      <button
                        type="button"
                        className="profile-btn profile-cancel-btn"
                        disabled={saving}
                        onClick={() => {
                          setIsEditing(false)
                          setEditFeedback({ type: '', text: '' })
                        }}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <>
                    <div className="profile-heading-row">
                      <div>
                        <h2>{displayName}</h2>
                        <span className="profile-role">
                          {safeUser.role || 'customer'}
                        </span>
                      </div>

                      <button
                        type="button"
                        className="profile-btn profile-edit-btn"
                        onClick={handleEdit}
                      >
                        Edit Profile
                      </button>
                    </div>

                    <div className="profile-details">
                      {safeUser.email && (
                        <p>
                          <strong>Email:</strong> {String(safeUser.email)}
                        </p>
                      )}
                      <p>
                        <strong>Account Status:</strong>{' '}
                        <span className="text-capitalize">
                          {safeUser.accountStatus || 'active'}
                        </span>
                      </p>
                      <p>
                        <strong>City:</strong> New Nubaria City
                      </p>
                      <p>
                        <strong>Member Since:</strong>{' '}
                        {formatDate(safeUser.createdAt)}
                      </p>
                    </div>

                    {editFeedback.text && (
                      <p
                        className={`profile-inline-feedback ${
                          editFeedback.type === 'error'
                            ? 'is-error'
                            : 'is-success'
                        }`}
                      >
                        {editFeedback.text}
                      </p>
                    )}
                  </>
                )}
              </div>
            </section>

            {/* Orders & Live Tracking */}
            <ProfileSectionBoundary
              key={`orders-${orders.length}-${ordersError}`}
              sectionName="My Orders"
              onRetry={() => loadOrders()}
            >
              {ordersSection}
            </ProfileSectionBoundary>

            {/* Account & Security Settings */}
            <ProfileSectionBoundary
              key={`sessions-${sessions.length}-${sessionsError}-${sessionsLoaded}`}
              sectionName="Security & Active Sessions"
              onRetry={() => loadSessions()}
            >
              {sessionsSection}
            </ProfileSectionBoundary>
          </div>
        )}
      </main>

      <Footer />
    </div>
  )
}

export default CustomerProfilePage
