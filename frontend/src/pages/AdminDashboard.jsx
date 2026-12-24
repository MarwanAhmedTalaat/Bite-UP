import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import logo from '../assets/logo.jpg'
import {
  getAdminOverview,
  getAdminRestaurants,
  updateRestaurantStatus,
  getAdminOrders,
  getAdminUsers,
  getAdminProfile,
  logoutAdmin,
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
} from '../services/adminService'
import {
  listAdminApplications,
  getAdminApplication,
  getAdminApplicationDocumentUrl,
  approveAdminApplication,
  rejectAdminApplication,
} from '../services/applicationService'
import './AdminDashboard.css'

function formatNumber(value) {
  return Number(value || 0).toLocaleString('en-US')
}

function formatEgp(cents) {
  return `${(Number(cents || 0) / 100).toFixed(2)} EGP`
}

function formatRating(value) {
  return Number(value || 0).toFixed(2)
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'

  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function getInitials(name, fallback = 'RS') {
  const parts = String(name || fallback)
    .trim()
    .split(/\s+/)
    .filter(Boolean)

  if (parts.length === 0) return fallback
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

function getUserName(user) {
  const full = [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim()
  return full || user?.name || user?.email || 'Unknown user'
}

function getUserInitials(user) {
  return getInitials(getUserName(user), 'AD')
}

function getApprovalStatus(restaurant) {
  if (restaurant.approvalStatus === 'approved' || restaurant.approvalStatus === 'pending') {
    return restaurant.approvalStatus
  }
  return restaurant.isPublic ? 'approved' : 'pending'
}

function formatShortAddress(address) {
  if (!address) return '—'
  const parts = [address.district, address.city].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : '—'
}

function formatFullAddress(address) {
  if (!address) return '—'
  const parts = [
    address.building,
    address.street,
    address.landmark,
    address.district,
    address.city,
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(', ') : '—'
}

function buildListParams(filters, limit) {
  const params = { page: filters.page, limit }
  if (filters.status) params.status = filters.status
  if (filters.approval) params.approval = filters.approval
  return params
}

function buildCustomerParams(filters) {
  const params = { page: filters.page, limit: filters.limit }
  if (filters.role) params.role = filters.role
  if (filters.accountStatus) params.accountStatus = filters.accountStatus
  return params
}

function buildOrderParams(filters) {
  const params = { page: filters.page, limit: filters.limit }
  if (filters.status) params.status = filters.status
  if (filters.issue) params.issue = filters.issue
  if (filters.from) params.from = filters.from
  if (filters.to) params.to = filters.to
  return params
}

function describeError(error, fallback) {
  const status = error?.status

  if (status === 401) return 'Your session expired. Sign in again.'
  if (status === 403) return 'Admin access is required for this action.'
  if (status === 404) return error?.message || 'The record was not found.'
  if (status === 409) {
    return error?.message || 'This change conflicts with the current state.'
  }
  if (status === 400) return error?.message || 'The request is not valid.'
  if (status >= 500) return error?.message || 'The server could not complete the request. Try again.'
  return error?.message || fallback
}

function StatusBadge({ tone, children }) {
  return <span className={`admin-badge admin-badge-${tone}`}>{children}</span>
}

function Avatar({ src, label, alt, className = '' }) {
  const [failedSrc, setFailedSrc] = useState('')
  const showImage = Boolean(src) && failedSrc !== src

  return (
    <div className={`admin-avatar ${className}`.trim()}>
      {showImage ? (
        <img
          src={src}
          alt={alt || label || 'User avatar'}
          onError={() => setFailedSrc(src)}
        />
      ) : (
        label
      )}
    </div>
  )
}

function isNotificationRead(notification) {
  return (
    notification?.isRead === true ||
    notification?.read === true ||
    Boolean(notification?.readAt)
  )
}

function isSoftDeleted(user) {
  return Boolean(user?.isDeleted || user?.deletedAt)
}

function getAccountStatusTone(status) {
  if (status === 'active') return 'active'
  if (status === 'pending_activation') return 'pending'
  if (status === 'suspended' || status === 'blocked') return 'suspended'
  return 'closed'
}

function formatLabel(value) {
  return String(value || '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (char) => char.toUpperCase())
}

const ACCOUNT_STATUSES = ['active', 'pending_activation', 'suspended', 'blocked']
const USER_ROLES = ['customer', 'owner', 'admin']
const ORDER_STATUSES = [
  'pending',
  'confirmed',
  'preparing',
  'ready',
  'completed',
  'cancelled',
]

const TAB_META = {
  overview: {
    title: 'Platform Overview',
    description:
      'Monitor restaurants, users, orders, and revenue across New Nubaria City.',
  },
  restaurants: {
    title: 'Restaurant Directory',
    description:
      'Manage merchant visibility, operating status, and account trust across New Nubaria City.',
  },
  customers: {
    title: 'Customers & Users',
    description: 'Browse platform users by role and account status.',
  },
  orders: {
    title: 'Orders',
    description:
      'Review platform orders, issues, and totals. Customer personal data is not shown.',
  },
  applications: {
    title: 'Applications / Partner Requests',
    description:
      'Review submitted restaurant applications, check uploaded documents, and approve or reject them.',
  },
}

function AdminDashboard() {
  const navigate = useNavigate()
  const [accessState, setAccessState] = useState('checking')
  const [accessError, setAccessError] = useState('')
  const [accessAttempt, setAccessAttempt] = useState(0)
  const [activeTab, setActiveTab] = useState('overview')

  const [overview, setOverview] = useState(null)
  const [restaurants, setRestaurants] = useState([])
  const [pagination, setPagination] = useState({ page: 1, limit: 20, total: 0 })
  const [filters, setFilters] = useState({ status: '', approval: '', page: 1 })
  const [limit, setLimit] = useState(20)
  const [search, setSearch] = useState('')

  const [listLoading, setListLoading] = useState(false)
  const [listError, setListError] = useState('')
  const [listReloadKey, setListReloadKey] = useState(0)

  const [selectedRestaurant, setSelectedRestaurant] = useState(null)
  const [suspendReason, setSuspendReason] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [actionNotice, setActionNotice] = useState('')

  // Customers
  const [customerFilters, setCustomerFilters] = useState({
    role: '',
    accountStatus: '',
    page: 1,
    limit: 20,
  })
  const [customers, setCustomers] = useState([])
  const [customerPagination, setCustomerPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
  })
  const [customerLoading, setCustomerLoading] = useState(false)
  const [customerError, setCustomerError] = useState('')
  const [customerReloadKey, setCustomerReloadKey] = useState(0)

  // Orders
  const [orderFilters, setOrderFilters] = useState({
    status: '',
    issue: '',
    from: '',
    to: '',
    page: 1,
    limit: 20,
  })
  const [orders, setOrders] = useState([])
  const [orderPagination, setOrderPagination] = useState({
    page: 1,
    limit: 20,
    total: 0,
  })
  const [orderCounts, setOrderCounts] = useState({})
  const [orderLoading, setOrderLoading] = useState(false)
  const [orderError, setOrderError] = useState('')
  const [orderReloadKey, setOrderReloadKey] = useState(0)

  // Profile
  const [profile, setProfile] = useState(null)

  // Notifications
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [notifLoading, setNotifLoading] = useState(false)
  const [notifError, setNotifError] = useState('')
  const [notifActionError, setNotifActionError] = useState('')
  const [notifBusyId, setNotifBusyId] = useState('')
  const [notifAllBusy, setNotifAllBusy] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [notifReloadKey, setNotifReloadKey] = useState(0)

  // Applications
  const [applications, setApplications] = useState([])
  const [applicationStatusFilter, setApplicationStatusFilter] = useState('pending')
  const [applicationsLoading, setApplicationsLoading] = useState(false)
  const [applicationsError, setApplicationsError] = useState('')
  const [applicationsReloadKey, setApplicationsReloadKey] = useState(0)
  const [pendingApplicationsCount, setPendingApplicationsCount] = useState(0)
  const [pendingCountReloadKey, setPendingCountReloadKey] = useState(0)
  const [applicationDetail, setApplicationDetail] = useState(null)
  const [applicationDetailLoading, setApplicationDetailLoading] = useState(false)
  const [applicationActionBusyId, setApplicationActionBusyId] = useState('')
  const [applicationActionError, setApplicationActionError] = useState('')
  const [applicationActionNotice, setApplicationActionNotice] = useState('')
  const [rejectTargetId, setRejectTargetId] = useState('')
  const [rejectReason, setRejectReason] = useState('')
  const [documentBusyKey, setDocumentBusyKey] = useState('')

  // Access check + overview
  useEffect(() => {
    let active = true

    async function checkAccess() {
      setAccessState('checking')
      setAccessError('')

      try {
        const data = await getAdminOverview()
        if (!active) return
        setOverview(data)
        setAccessState('granted')
      } catch (error) {
        if (!active) return

        if (error?.status === 403) {
          setAccessState('unauthorized')
          setAccessError('Your account does not have admin access.')
        } else if (error?.status === 401) {
          setAccessState('unauthenticated')
          setAccessError('Please sign in with an admin account to continue.')
        } else {
          setAccessState('error')
          setAccessError(describeError(error, 'Could not load the admin overview.'))
        }
      }
    }

    checkAccess()

    return () => {
      active = false
    }
  }, [accessAttempt])

  // Restaurants list
  useEffect(() => {
    if (accessState !== 'granted') return

    let active = true

    async function loadRestaurants() {
      setListLoading(true)
      setListError('')

      try {
        const data = await getAdminRestaurants(buildListParams(filters, limit))
        if (!active) return

        const list = Array.isArray(data?.restaurants) ? data.restaurants : []
        setRestaurants(list)
        setPagination(
          data?.pagination || { page: filters.page, limit, total: list.length }
        )
        setSelectedRestaurant((current) => {
          if (current) {
            const fresh = list.find((item) => item._id === current._id)
            if (fresh) return fresh
          }
          return list[0] || null
        })
      } catch (error) {
        if (!active) return

        if (error?.status === 401) {
          setAccessState('unauthenticated')
          setAccessError('Your session expired. Sign in again.')
          return
        }
        if (error?.status === 403) {
          setAccessState('unauthorized')
          setAccessError('Your account does not have admin access.')
          return
        }
        setListError(describeError(error, 'Could not load restaurants.'))
      } finally {
        if (active) setListLoading(false)
      }
    }

    loadRestaurants()

    return () => {
      active = false
    }
  }, [accessState, filters, limit, listReloadKey])

  // Profile
  useEffect(() => {
    if (accessState !== 'granted') return

    let active = true

    async function loadProfile() {
      try {
        const user = await getAdminProfile()
        if (!active) return
        setProfile(user || null)
      } catch (error) {
        if (!active) return
        if (error?.status === 401) {
          setAccessState('unauthenticated')
          setAccessError('Your session expired. Sign in again.')
        }
      }
    }

    loadProfile()

    return () => {
      active = false
    }
  }, [accessState])

  // Notifications
  useEffect(() => {
    if (accessState !== 'granted') return

    let active = true

    async function loadNotifications() {
      setNotifLoading(true)
      setNotifError('')
      setNotifActionError('')

      try {
        const data = await getNotifications({ page: 1, limit: 20 })
        if (!active) return

        const list = Array.isArray(data?.notifications)
          ? data.notifications
          : Array.isArray(data?.items)
            ? data.items
            : []
        setNotifications(list)
        const count =
          data?.unreadCount ??
          data?.counts?.unread ??
          list.filter((item) => !isNotificationRead(item)).length
        setUnreadCount(Number(count) || 0)
      } catch (error) {
        if (!active) return
        if (error?.status === 401) {
          setAccessState('unauthenticated')
          setAccessError('Your session expired. Sign in again.')
          return
        }
        setNotifError(describeError(error, 'Could not load notifications.'))
      } finally {
        if (active) setNotifLoading(false)
      }
    }

    loadNotifications()

    return () => {
      active = false
    }
  }, [accessState, notifReloadKey])

  // Customers list
  useEffect(() => {
    if (accessState !== 'granted' || activeTab !== 'customers') return

    let active = true

    async function loadCustomers() {
      setCustomerLoading(true)
      setCustomerError('')

      try {
        const data = await getAdminUsers(buildCustomerParams(customerFilters))
        if (!active) return
        const list = Array.isArray(data?.users)
          ? data.users
          : Array.isArray(data?.items)
            ? data.items
            : []
        setCustomers(list)
        setCustomerPagination(
          data?.pagination || {
            page: customerFilters.page,
            limit: customerFilters.limit,
            total: list.length,
          }
        )
      } catch (error) {
        if (!active) return
        if (error?.status === 401) {
          setAccessState('unauthenticated')
          setAccessError('Your session expired. Sign in again.')
          return
        }
        setCustomerError(describeError(error, 'Could not load users.'))
      } finally {
        if (active) setCustomerLoading(false)
      }
    }

    loadCustomers()

    return () => {
      active = false
    }
  }, [accessState, activeTab, customerFilters, customerReloadKey])

  // Orders list
  useEffect(() => {
    if (accessState !== 'granted' || activeTab !== 'orders') return

    let active = true

    async function loadOrders() {
      setOrderLoading(true)
      setOrderError('')

      try {
        const data = await getAdminOrders(buildOrderParams(orderFilters))
        if (!active) return
        const list = Array.isArray(data?.orders)
          ? data.orders
          : Array.isArray(data?.items)
            ? data.items
            : []
        setOrders(list)
        setOrderPagination(
          data?.pagination || {
            page: orderFilters.page,
            limit: orderFilters.limit,
            total: list.length,
          }
        )
        setOrderCounts(
          data?.counts && typeof data.counts === 'object' ? data.counts : {}
        )
      } catch (error) {
        if (!active) return
        if (error?.status === 401) {
          setAccessState('unauthenticated')
          setAccessError('Your session expired. Sign in again.')
          return
        }
        setOrderError(describeError(error, 'Could not load orders.'))
      } finally {
        if (active) setOrderLoading(false)
      }
    }

    loadOrders()

    return () => {
      active = false
    }
  }, [accessState, activeTab, orderFilters, orderReloadKey])

  // Pending applications count for overview and navigation badge
  useEffect(() => {
    if (accessState !== 'granted') return

    let active = true

    async function loadPendingCount() {
      try {
        const list = await listAdminApplications({ status: 'pending', page: 1, limit: 100 })
        if (active) {
          setPendingApplicationsCount(Array.isArray(list) ? list.length : 0)
        }
      } catch {
        if (active) setPendingApplicationsCount(0)
      }
    }

    loadPendingCount()

    return () => {
      active = false
    }
  }, [accessState, pendingCountReloadKey])

  // Applications list
  useEffect(() => {
    if (accessState !== 'granted' || activeTab !== 'applications') return

    let active = true

    async function loadApplications() {
      setApplicationsLoading(true)
      setApplicationsError('')

      try {
        const list = await listAdminApplications({
          status: applicationStatusFilter,
          page: 1,
          limit: 50,
        })
        if (!active) return
        setApplications(Array.isArray(list) ? list : [])
      } catch (error) {
        if (!active) return
        if (error?.status === 401) {
          setAccessState('unauthenticated')
          setAccessError('Your session expired. Sign in again.')
          return
        }
        setApplicationsError(describeError(error, 'Could not load applications.'))
      } finally {
        if (active) setApplicationsLoading(false)
      }
    }

    loadApplications()

    return () => {
      active = false
    }
  }, [accessState, activeTab, applicationStatusFilter, applicationsReloadKey])

  function clearActionState() {
    setSuspendReason('')
    setActionError('')
    setActionNotice('')
  }

  function handleSelectRestaurant(restaurant) {
    setSelectedRestaurant(restaurant)
    clearActionState()
  }

  function handleFilterChange(key, value) {
    clearActionState()
    setFilters((current) => ({ ...current, [key]: value, page: 1 }))
  }

  function handleLimitChange(event) {
    clearActionState()
    setLimit(Number(event.target.value))
    setFilters((current) => ({ ...current, page: 1 }))
  }

  function handlePageChange(nextPage) {
    clearActionState()
    setFilters((current) => ({ ...current, page: nextPage }))
  }

  function handleResetFilters() {
    clearActionState()
    setFilters({ status: '', approval: '', page: 1 })
    setLimit(20)
    setSearch('')
  }

  async function handleSignOut() {
    try {
      await logoutAdmin()
    } catch {
      sessionStorage.removeItem('accessToken')
      sessionStorage.removeItem('csrfToken')
    }
    navigate('/signin')
  }

  function handleShowPending() {
    clearActionState()
    setActiveTab('restaurants')
    setFilters({ status: '', approval: 'pending', page: 1 })
    window.setTimeout(() => {
      document.getElementById('admin-directory')?.scrollIntoView({ behavior: 'smooth' })
    }, 0)
  }

  function handleShowApplications() {
    setApplicationActionError('')
    setApplicationActionNotice('')
    setActiveTab('applications')
    setApplicationStatusFilter('pending')
  }

  async function refreshAfterApplicationChange() {
    setApplicationsReloadKey((value) => value + 1)
    setPendingCountReloadKey((value) => value + 1)

    try {
      const [overviewData, listData] = await Promise.all([
        getAdminOverview(),
        getAdminRestaurants(buildListParams(filters, limit)),
      ])

      setOverview(overviewData)

      const list = Array.isArray(listData?.restaurants) ? listData.restaurants : []
      setRestaurants(list)
      if (listData?.pagination) setPagination(listData.pagination)
      setSelectedRestaurant((current) => {
        if (!current) return list[0] || null
        return list.find((item) => item._id === current._id) || list[0] || null
      })
    } catch (error) {
      setApplicationActionError(
        describeError(
          error,
          'Status changed, but the dashboard could not refresh. Reload to see the latest data.'
        )
      )
    }
  }

  async function handleViewApplication(application) {
    const id = application?._id
    if (!id) return

    if (applicationDetail?._id === id) {
      setApplicationDetail(null)
      return
    }

    setApplicationDetailLoading(true)
    setApplicationActionError('')

    try {
      const detail = await getAdminApplication(id)
      setApplicationDetail(detail)
    } catch (error) {
      setApplicationActionError(
        describeError(error, 'Could not load application details.')
      )
    } finally {
      setApplicationDetailLoading(false)
    }
  }

  async function handleApproveApplication(application) {
    const id = application?._id
    if (!id || applicationActionBusyId) return

    const name = application.restaurant?.name || 'this application'
    if (!window.confirm(`Approve ${name}? This creates the restaurant and owner account.`)) {
      return
    }

    setApplicationActionBusyId(id)
    setApplicationActionError('')
    setApplicationActionNotice('')

    try {
      const result = await approveAdminApplication(id)
      const emailStatus = result?.activationEmailStatus
      setApplicationActionNotice(
        emailStatus === 'retry_required'
          ? 'Application approved. The restaurant was created, but the owner activation email needs a retry.'
          : 'Application approved. The restaurant was created and owner onboarding started.'
      )
      if (applicationDetail?._id === id) setApplicationDetail(null)
      await refreshAfterApplicationChange()
    } catch (error) {
      setApplicationActionError(
        describeError(error, 'Could not approve the application.')
      )
    } finally {
      setApplicationActionBusyId('')
    }
  }

  function handleOpenReject(application) {
    setRejectTargetId(application?._id || '')
    setRejectReason('')
    setApplicationActionError('')
    setApplicationActionNotice('')
  }

  function handleCancelReject() {
    setRejectTargetId('')
    setRejectReason('')
    setApplicationActionError('')
  }

  async function handleSubmitReject(event, applicationId) {
    event.preventDefault()
    const id = applicationId || rejectTargetId
    if (!id || applicationActionBusyId) return

    const reason = rejectReason.trim()
    if (reason.length < 3 || reason.length > 500) {
      setApplicationActionError('Rejection reason must be 3 to 500 characters.')
      return
    }

    setApplicationActionBusyId(id)
    setApplicationActionError('')
    setApplicationActionNotice('')

    try {
      await rejectAdminApplication(id, reason)
      setRejectTargetId('')
      setRejectReason('')
      setApplicationActionNotice('Application rejected.')
      if (applicationDetail?._id === id) setApplicationDetail(null)
      await refreshAfterApplicationChange()
    } catch (error) {
      setApplicationActionError(
        describeError(error, 'Could not reject the application.')
      )
    } finally {
      setApplicationActionBusyId('')
    }
  }

  async function handleDownloadDocument(application, doc) {
    const appId = application?._id
    const documentId = doc?._id || doc?.documentId || doc?.id
    if (!appId || !documentId) return

    const key = `${appId}:${documentId}`
    setDocumentBusyKey(key)
    setApplicationActionError('')

    try {
      const data = await getAdminApplicationDocumentUrl(appId, documentId)
      const url = data?.downloadUrl || data?.url
      if (!url) {
        throw new Error('The server did not return a document link.')
      }
      window.open(url, '_blank', 'noopener,noreferrer')
    } catch (error) {
      setApplicationActionError(
        describeError(error, 'Could not create the document link.')
      )
    } finally {
      setDocumentBusyKey('')
    }
  }

  async function handleStatusAction(action) {
    if (!selectedRestaurant || actionBusy) return

    setActionError('')
    setActionNotice('')

    const payload = { action }

    if (action === 'suspend') {
      const reason = suspendReason.trim()
      if (reason.length > 0 && (reason.length < 3 || reason.length > 500)) {
        setActionError('Suspension reason must be 3 to 500 characters.')
        return
      }
      if (reason.length > 0) payload.reason = reason
    }

    setActionBusy(true)

    let updated
    try {
      updated = await updateRestaurantStatus(selectedRestaurant._id, payload)
    } catch (error) {
      setActionError(describeError(error, 'Could not update restaurant status.'))
      setActionBusy(false)
      return
    }

    setSelectedRestaurant(updated)
    setSuspendReason('')
    setActionNotice('Restaurant status updated. Dashboard data refreshed.')

    try {
      const [overviewData, listData] = await Promise.all([
        getAdminOverview(),
        getAdminRestaurants(buildListParams(filters, limit)),
      ])

      setOverview(overviewData)

      const list = Array.isArray(listData?.restaurants) ? listData.restaurants : []
      setRestaurants(list)
      if (listData?.pagination) setPagination(listData.pagination)

      const fresh = list.find((item) => item._id === updated._id)
      if (fresh) setSelectedRestaurant(fresh)
    } catch (error) {
      setActionError(
        describeError(
          error,
          'Status updated, but the dashboard could not refresh. Reload to see the latest data.'
        )
      )
    } finally {
      setActionBusy(false)
    }
  }

  // Customer handlers
  function handleCustomerFilterChange(key, value) {
    setCustomerFilters((current) => ({ ...current, [key]: value, page: 1 }))
  }

  function handleCustomerLimitChange(event) {
    setCustomerFilters((current) => ({
      ...current,
      limit: Number(event.target.value),
      page: 1,
    }))
  }

  function handleCustomerPageChange(nextPage) {
    setCustomerFilters((current) => ({ ...current, page: nextPage }))
  }

  function handleResetCustomerFilters() {
    setCustomerFilters({ role: '', accountStatus: '', page: 1, limit: 20 })
  }

  // Order handlers
  function handleOrderFilterChange(key, value) {
    setOrderFilters((current) => ({ ...current, [key]: value, page: 1 }))
  }

  function handleOrderLimitChange(event) {
    setOrderFilters((current) => ({
      ...current,
      limit: Number(event.target.value),
      page: 1,
    }))
  }

  function handleOrderPageChange(nextPage) {
    setOrderFilters((current) => ({ ...current, page: nextPage }))
  }

  function handleResetOrderFilters() {
    setOrderFilters({
      status: '',
      issue: '',
      from: '',
      to: '',
      page: 1,
      limit: 20,
    })
  }

  // Notification handlers
  function toggleNotifications() {
    setNotifOpen((open) => !open)
    setNotifActionError('')
  }

  async function handleMarkNotificationRead(notification) {
    const id = notification?._id || notification?.id
    if (!id || notifBusyId || notifAllBusy) return
    if (isNotificationRead(notification)) return

    setNotifBusyId(id)
    setNotifActionError('')

    try {
      const updated = await markNotificationRead(id)
      setNotifications((current) =>
        current.map((item) =>
          (item._id || item.id) === id
            ? { ...item, ...(updated || {}), isRead: true, read: true }
            : item
        )
      )
      setUnreadCount((count) => Math.max(0, count - 1))
    } catch (error) {
      setNotifActionError(describeError(error, 'Could not mark the notification as read.'))
    } finally {
      setNotifBusyId('')
    }
  }

  async function handleMarkAllNotificationsRead() {
    if (notifAllBusy) return
    setNotifAllBusy(true)
    setNotifActionError('')

    try {
      await markAllNotificationsRead()
      setNotifications((current) =>
        current.map((item) => ({ ...item, isRead: true, read: true }))
      )
      setUnreadCount(0)
    } catch (error) {
      setNotifActionError(describeError(error, 'Could not mark all notifications as read.'))
    } finally {
      setNotifAllBusy(false)
    }
  }

  if (accessState === 'checking') {
    return (
      <div className="admin-access-page">
        <div className="admin-access-card">
          <img src={logo} alt="Bite UP logo" height="52" />
          <h1>Checking admin access...</h1>
          <p>Loading the platform overview.</p>
        </div>
      </div>
    )
  }

  if (accessState === 'unauthorized' || accessState === 'unauthenticated') {
    return (
      <div className="admin-access-page">
        <div className="admin-access-card">
          <img src={logo} alt="Bite UP logo" height="52" />
          <span className="admin-access-code">
            {accessState === 'unauthorized' ? '403' : '401'}
          </span>
          <h1>
            {accessState === 'unauthorized'
              ? 'Admin access required'
              : 'Sign in required'}
          </h1>
          <p>{accessError}</p>
          <div className="admin-access-actions">
            <Link to="/signin" className="admin-btn admin-btn-primary">
              Go to Sign In
            </Link>
            <Link to="/" className="admin-btn admin-btn-ghost">
              Back to Home
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (accessState === 'error') {
    return (
      <div className="admin-access-page">
        <div className="admin-access-card">
          <img src={logo} alt="Bite UP logo" height="52" />
          <span className="admin-access-code">Error</span>
          <h1>Could not load the admin dashboard</h1>
          <p>{accessError}</p>
          <div className="admin-access-actions">
            <button
              type="button"
              className="admin-btn admin-btn-primary"
              onClick={() => setAccessAttempt((value) => value + 1)}
            >
              Try Again
            </button>
          </div>
        </div>
      </div>
    )
  }

  const restaurantTotals = overview?.restaurants || {}
  const restaurantByStatus = restaurantTotals.byStatus || {}
  const restaurantByApproval = restaurantTotals.byApproval || {}
  const userTotals = overview?.users || {}
  const userByRole = userTotals.byRole || {}
  const userByStatus = userTotals.byStatus || {}
  const orderTotals = overview?.orders || {}
  const revenueTotals = overview?.revenue || {}
  const reviewTotals = overview?.reviews || {}

  const searchValue = search.trim().toLowerCase()
  const visibleRestaurants = searchValue
    ? restaurants.filter((restaurant) => {
        const haystack = [
          restaurant.name,
          restaurant.contactPhone,
          restaurant.address?.city,
          restaurant.address?.district,
          restaurant.address?.street,
          restaurant.address?.landmark,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        return haystack.includes(searchValue)
      })
    : restaurants

  const totalPages = Math.max(
    1,
    Math.ceil(Number(pagination.total || 0) / Number(pagination.limit || limit))
  )

  const customerTotalPages = Math.max(
    1,
    Math.ceil(
      Number(customerPagination.total || 0) /
        Number(customerPagination.limit || customerFilters.limit)
    )
  )
  const customerPage = customerPagination.page || customerFilters.page

  const orderTotalPages = Math.max(
    1,
    Math.ceil(
      Number(orderPagination.total || 0) /
        Number(orderPagination.limit || orderFilters.limit)
    )
  )
  const orderPage = orderPagination.page || orderFilters.page
  const orderCountEntries = Object.entries(orderCounts).filter(
    ([, value]) => typeof value === 'number'
  )

  const selectedIsActive = selectedRestaurant?.adminStatus === 'active'
  const selectedIsSuspended = selectedRestaurant?.adminStatus === 'suspended'
  const canApprove = selectedIsActive && selectedRestaurant?.isPublic === false
  const canSuspend = selectedIsActive
  const canActivate = selectedIsSuspended
  const hasActiveFilters =
    Boolean(filters.status) || Boolean(filters.approval) || Boolean(search)
  const hasCustomerFilters = Boolean(customerFilters.role) || Boolean(customerFilters.accountStatus)
  const hasOrderFilters =
    Boolean(orderFilters.status) ||
    Boolean(orderFilters.issue) ||
    Boolean(orderFilters.from) ||
    Boolean(orderFilters.to)

  const adminName =
    [profile?.firstName, profile?.lastName].filter(Boolean).join(' ').trim() || 'Admin'
  const adminRole = profile?.role ? formatLabel(profile.role) : 'Admin Portal'
  const tabMeta = TAB_META[activeTab] || TAB_META.overview

  return (
    <div className="admin-dashboard">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <img src={logo} alt="Bite UP logo" />
          <div>
            <strong>Bite UP</strong>
            <span>Admin Operations</span>
          </div>
        </div>

        <div className="admin-site-pill">
          <span className="admin-dot" />
          Site Up Operations &amp; Directory Control
        </div>

        <div className="admin-city-label">
          <span className="admin-dot" />
          New Nubaria City
        </div>

        <nav className="admin-nav" aria-label="Admin navigation">
          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'overview' ? 'is-active' : ''}`}
            aria-current={activeTab === 'overview' ? 'page' : undefined}
            onClick={() => setActiveTab('overview')}
          >
            Overview
          </button>
          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'restaurants' ? 'is-active' : ''}`}
            aria-current={activeTab === 'restaurants' ? 'page' : undefined}
            onClick={() => setActiveTab('restaurants')}
          >
            Restaurants
            <span className="admin-nav-badge">
              {formatNumber(restaurantTotals.total)}
            </span>
          </button>
          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'applications' ? 'is-active' : ''}`}
            aria-current={activeTab === 'applications' ? 'page' : undefined}
            onClick={() => setActiveTab('applications')}
          >
            Applications
            <span className="admin-nav-badge">
              {formatNumber(pendingApplicationsCount)}
            </span>
          </button>
          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'customers' ? 'is-active' : ''}`}
            aria-current={activeTab === 'customers' ? 'page' : undefined}
            onClick={() => setActiveTab('customers')}
          >
            Customers
          </button>
          <button
            type="button"
            className={`admin-nav-item ${activeTab === 'orders' ? 'is-active' : ''}`}
            aria-current={activeTab === 'orders' ? 'page' : undefined}
            onClick={() => setActiveTab('orders')}
          >
            Orders
          </button>
        </nav>

        <div className="admin-sidebar-footer">
          <div className="admin-live-card">
            <strong>New Nubaria City • Live</strong>
            <span>Bite UP Admin Console</span>
          </div>
          <button
            type="button"
            className="admin-signout-btn"
            onClick={handleSignOut}
          >
            Sign Out
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar-title">
            <div className="admin-title-row">
              <h1>{tabMeta.title}</h1>
              <span className="admin-pill">Admin Portal</span>
            </div>
            <p>{tabMeta.description}</p>
          </div>

          <div className="admin-topbar-right">
            <div className="admin-notif">
              <button
                type="button"
                className="admin-bell-icon"
                onClick={toggleNotifications}
                aria-label={`Notifications${
                  unreadCount > 0 ? `, ${unreadCount} unread` : ''
                }`}
                aria-expanded={notifOpen}
              >
                <svg
                  viewBox="0 0 24 24"
                  width="19"
                  height="19"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" />
                  <path d="M10 21h4" />
                </svg>
                {unreadCount > 0 && (
                  <span className="admin-bell-badge">
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
              </button>

              {notifOpen && (
                <div className="admin-notif-panel" role="dialog" aria-label="Notifications">
                  <div className="admin-notif-head">
                    <div>
                      <strong>Notifications</strong>
                      <span>
                        {unreadCount > 0
                          ? `${formatNumber(unreadCount)} unread`
                          : 'All caught up'}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="admin-btn admin-btn-soft admin-notif-readall"
                      disabled={notifLoading || notifAllBusy || unreadCount === 0}
                      onClick={handleMarkAllNotificationsRead}
                    >
                      {notifAllBusy ? 'Marking...' : 'Mark all read'}
                    </button>
                  </div>

                  {notifActionError && (
                    <p className="admin-notif-action-error" role="alert">
                      {notifActionError}
                    </p>
                  )}

                  {notifLoading && (
                    <p className="admin-notif-empty">Loading notifications...</p>
                  )}

                  {!notifLoading && notifError && (
                    <div className="admin-error-box admin-notif-error" role="alert">
                      <span>{notifError}</span>
                      <button
                        type="button"
                        className="admin-btn admin-btn-soft"
                        onClick={() => setNotifReloadKey((value) => value + 1)}
                      >
                        Retry
                      </button>
                    </div>
                  )}

                  {!notifLoading && !notifError && notifications.length === 0 && (
                    <p className="admin-notif-empty">No notifications yet.</p>
                  )}

                  {!notifLoading && !notifError && notifications.length > 0 && (
                    <ul className="admin-notif-list">
                      {notifications.map((notification) => {
                        const id = notification._id || notification.id
                        const read = isNotificationRead(notification)
                        return (
                          <li
                            key={id}
                            className={`admin-notif-item ${
                              read ? '' : 'is-unread'
                            }`.trim()}
                          >
                            <div className="admin-notif-item-body">
                              <strong>
                                {notification.title ||
                                  notification.subject ||
                                  'Notification'}
                              </strong>
                              <p>
                                {notification.message ||
                                  notification.body ||
                                  notification.text ||
                                  ''}
                              </p>
                              <span>{formatDate(notification.createdAt)}</span>
                            </div>
                            {!read && (
                              <button
                                type="button"
                                className="admin-row-btn"
                                disabled={notifAllBusy || notifBusyId === id}
                                onClick={() => handleMarkNotificationRead(notification)}
                              >
                                {notifBusyId === id ? '...' : 'Mark read'}
                              </button>
                            )}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              )}
            </div>

            <div className="admin-user-chip">
              <Avatar
                src={profile?.avatar}
                label="AD"
                alt={adminName}
                className="admin-avatar-admin"
              />
              <div>
                <strong>{adminName}</strong>
                <span>{adminRole}</span>
              </div>
            </div>
          </div>
        </header>

        {activeTab === 'overview' && (
          <>
            <section
              className="admin-kpi-grid"
              id="admin-overview"
              aria-label="Platform overview"
            >
              <article className="admin-kpi-card">
                <div className="admin-kpi-top">
                  <span className="admin-kpi-label">Total Restaurants</span>
                  <span className="admin-kpi-icon">▦</span>
                </div>
                <strong className="admin-kpi-value">
                  {formatNumber(restaurantTotals.total)}
                </strong>
                <p className="admin-kpi-note">
                  New Nubaria City • {formatNumber(restaurantTotals.total)} total in
                  platform
                </p>
              </article>

              <article className="admin-kpi-card">
                <div className="admin-kpi-top">
                  <span className="admin-kpi-label">Account Status</span>
                  <span className="admin-kpi-icon">◉</span>
                </div>
                <div className="admin-kpi-split">
                  <div>
                    <strong>{formatNumber(restaurantByStatus.active)}</strong>
                    <span>Active</span>
                  </div>
                  <div>
                    <strong className="is-danger">
                      {formatNumber(restaurantByStatus.suspended)}
                    </strong>
                    <span>Suspended</span>
                  </div>
                </div>
                <p className="admin-kpi-note">Admin account status</p>
              </article>

              <article className="admin-kpi-card">
                <div className="admin-kpi-top">
                  <span className="admin-kpi-label">Approval Status</span>
                  <span className="admin-kpi-icon">✓</span>
                </div>
                <div className="admin-kpi-split">
                  <div>
                    <strong>{formatNumber(restaurantByApproval.approved)}</strong>
                    <span>Approved</span>
                  </div>
                  <div>
                    <strong className="is-warning">
                      {formatNumber(restaurantByApproval.pending)}
                    </strong>
                    <span>Pending</span>
                  </div>
                </div>
                <p className="admin-kpi-note">Derived from isPublic</p>
              </article>

              <article className="admin-kpi-card">
                <div className="admin-kpi-top">
                  <span className="admin-kpi-label">Orders &amp; Volume</span>
                  <span className="admin-kpi-icon">▤</span>
                </div>
                <strong className="admin-kpi-value">
                  {formatNumber(orderTotals.total)}
                </strong>
                <p className="admin-kpi-note">
                  {formatNumber(orderTotals.completed)} Completed •{' '}
                  {formatNumber(orderTotals.active)} Active •{' '}
                  {formatNumber(orderTotals.issue)} Issue
                </p>
                <p className="admin-kpi-revenue">
                  {formatEgp(revenueTotals.totalOrderedCents)} gross
                </p>
              </article>

              <article className="admin-kpi-card">
                <div className="admin-kpi-top">
                  <span className="admin-kpi-label">Platform Users</span>
                  <span className="admin-kpi-icon">◎</span>
                </div>
                <strong className="admin-kpi-value">
                  {formatNumber(userTotals.total)}
                </strong>
                <p className="admin-kpi-note">
                  {formatNumber(userByRole.customer)} customers •{' '}
                  {formatNumber(userByRole.owner)} owners •{' '}
                  {formatNumber(userByRole.admin)} admins
                </p>
                <p className="admin-kpi-note">
                  {formatNumber(userByStatus.active)} active •{' '}
                  {formatNumber(userByStatus.pending_activation)} pending •{' '}
                  {formatNumber(userByStatus.suspended)} suspended •{' '}
                  {formatNumber(userByStatus.blocked)} blocked
                </p>
              </article>

              <article className="admin-kpi-card">
                <div className="admin-kpi-top">
                  <span className="admin-kpi-label">Revenue</span>
                  <span className="admin-kpi-icon">₤</span>
                </div>
                <strong className="admin-kpi-value admin-kpi-value-small">
                  {formatEgp(revenueTotals.totalOrderedCents)}
                </strong>
                <p className="admin-kpi-note">
                  Completed: {formatEgp(revenueTotals.completedTotalCents)} • Active:{' '}
                  {formatEgp(revenueTotals.activeTotalCents)}
                </p>
                <p className="admin-kpi-note">
                  Average completed order:{' '}
                  {formatEgp(revenueTotals.averageCompletedOrderCents)}
                </p>
              </article>

              <article className="admin-kpi-card">
                <div className="admin-kpi-top">
                  <span className="admin-kpi-label">Reviews</span>
                  <span className="admin-kpi-icon">★</span>
                </div>
                <strong className="admin-kpi-value">
                  {formatRating(reviewTotals.averageRating)}
                </strong>
                <p className="admin-kpi-note">
                  {formatNumber(reviewTotals.reviewCount)} platform reviews
                </p>
              </article>
            </section>

            <div className="admin-queue-banner">
              <div className="admin-queue-left">
                <span className="admin-queue-icon">✦</span>
                <div>
                  <strong>
                    Merchant Onboarding Queue{' '}
                    <span className="admin-queue-count">
                      {formatNumber(restaurantByApproval.pending)} Pending
                    </span>
                  </strong>
                  <p>
                    Restaurants wait for public approval. New restaurants are created
                    only when an application is approved.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="admin-btn admin-btn-soft"
                onClick={handleShowPending}
              >
                Show Pending Restaurants
              </button>
            </div>

            <div className="admin-queue-banner">
              <div className="admin-queue-left">
                <span className="admin-queue-icon">📝</span>
                <div>
                  <strong>
                    Partner Applications{' '}
                    <span className="admin-queue-count">
                      {formatNumber(pendingApplicationsCount)} Pending
                    </span>
                  </strong>
                  <p>
                    Submitted restaurant applications wait for review. Check
                    documents, then approve or reject each request.
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="admin-btn admin-btn-soft"
                onClick={handleShowApplications}
              >
                Review Applications
              </button>
            </div>
          </>
        )}

        {activeTab === 'restaurants' && (
          <>
            <section className="admin-filter-card" aria-label="Directory filters">
              <div className="admin-search-box">
                <span className="admin-search-icon" aria-hidden="true">
                  <svg
                    viewBox="0 0 24 24"
                    width="16"
                    height="16"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  >
                    <circle cx="11" cy="11" r="7" />
                    <path d="m20 20-3.5-3.5" />
                  </svg>
                </span>
                <input
                  type="search"
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search by restaurant name, district, or phone..."
                  aria-label="Search loaded restaurants"
                />
              </div>

              <div className="admin-filter-controls">
                <label className="admin-filter-field">
                  <span>Status</span>
                  <select
                    value={filters.status}
                    onChange={(event) => handleFilterChange('status', event.target.value)}
                    aria-label="Filter by account status"
                  >
                    <option value="">All Statuses</option>
                    <option value="active">Active</option>
                    <option value="suspended">Suspended</option>
                  </select>
                </label>

                <label className="admin-filter-field">
                  <span>Approval</span>
                  <select
                    value={filters.approval}
                    onChange={(event) =>
                      handleFilterChange('approval', event.target.value)
                    }
                    aria-label="Filter by approval status"
                  >
                    <option value="">All Approvals</option>
                    <option value="approved">Approved</option>
                    <option value="pending">Pending</option>
                  </select>
                </label>

                <label className="admin-filter-field">
                  <span>Rows</span>
                  <select
                    value={limit}
                    onChange={handleLimitChange}
                    aria-label="Rows per page"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                </label>

                {hasActiveFilters && (
                  <button
                    type="button"
                    className="admin-btn admin-btn-ghost admin-reset-btn"
                    onClick={handleResetFilters}
                  >
                    Reset
                  </button>
                )}
              </div>
            </section>

            <div className="admin-directory-layout" id="admin-directory">
              <section className="admin-directory-card" aria-label="Restaurants directory">
                <div className="admin-section-head">
                  <div>
                    <h2>New Nubaria City Merchant Records</h2>
                    <p>
                      Showing {formatNumber(visibleRestaurants.length)} of{' '}
                      {formatNumber(pagination.total)} records from the backend
                      directory.
                    </p>
                  </div>
                  <span className="admin-section-count">
                    {formatNumber(pagination.total)} total
                  </span>
                </div>

                {listError && (
                  <div className="admin-error-box" role="alert">
                    <span>{listError}</span>
                    <button
                      type="button"
                      className="admin-btn admin-btn-soft"
                      onClick={() => setListReloadKey((value) => value + 1)}
                    >
                      Retry
                    </button>
                  </div>
                )}

                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>Restaurant</th>
                        <th>Status</th>
                        <th>Approval Status</th>
                        <th>Account Status</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {listLoading && (
                        <tr>
                          <td colSpan={5} className="admin-table-message">
                            Loading restaurants...
                          </td>
                        </tr>
                      )}

                      {!listLoading &&
                        !listError &&
                        visibleRestaurants.length === 0 && (
                          <tr>
                            <td colSpan={5} className="admin-table-message">
                              {restaurants.length === 0
                                ? 'No restaurants found for these filters.'
                                : 'No restaurants on this page match your search.'}
                            </td>
                          </tr>
                        )}

                      {!listLoading &&
                        visibleRestaurants.map((restaurant) => {
                          const approval = getApprovalStatus(restaurant)
                          const isSelected = selectedRestaurant?._id === restaurant._id

                          return (
                            <tr
                              key={restaurant._id}
                              className={isSelected ? 'is-selected' : undefined}
                            >
                              <td>
                                <div className="admin-restaurant-cell">
                                  <div className="admin-avatar">
                                    {getInitials(restaurant.name)}
                                  </div>
                                  <div>
                                    <strong>
                                      {restaurant.name || 'Unnamed restaurant'}
                                    </strong>
                                    <span>{formatShortAddress(restaurant.address)}</span>
                                  </div>
                                </div>
                              </td>
                              <td>
                                <StatusBadge tone={restaurant.isOpen ? 'open' : 'closed'}>
                                  {restaurant.isOpen ? 'Open' : 'Closed'}
                                </StatusBadge>
                              </td>
                              <td>
                                <StatusBadge
                                  tone={approval === 'approved' ? 'approved' : 'pending'}
                                >
                                  {approval === 'approved' ? 'Approved' : 'Pending'}
                                </StatusBadge>
                              </td>
                              <td>
                                <StatusBadge
                                  tone={
                                    restaurant.adminStatus === 'active'
                                      ? 'active'
                                      : 'suspended'
                                  }
                                >
                                  {restaurant.adminStatus === 'active'
                                    ? 'Active'
                                    : 'Suspended'}
                                </StatusBadge>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="admin-row-btn"
                                  onClick={() => handleSelectRestaurant(restaurant)}
                                >
                                  View Record
                                </button>
                              </td>
                            </tr>
                          )
                        })}
                    </tbody>
                  </table>
                </div>

                <div className="admin-pagination">
                  <span>
                    Page {pagination.page || filters.page} of {totalPages} •{' '}
                    {formatNumber(pagination.total)} total records
                  </span>
                  <div className="admin-pagination-actions">
                    <button
                      type="button"
                      className="admin-btn admin-btn-ghost"
                      disabled={listLoading || (pagination.page || filters.page) <= 1}
                      onClick={() =>
                        handlePageChange(
                          Math.max(1, (pagination.page || filters.page) - 1)
                        )
                      }
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      className="admin-btn admin-btn-ghost"
                      disabled={
                        listLoading || (pagination.page || filters.page) >= totalPages
                      }
                      onClick={() =>
                        handlePageChange(
                          Math.min(totalPages, (pagination.page || filters.page) + 1)
                        )
                      }
                    >
                      Next
                    </button>
                  </div>
                </div>
              </section>

              <aside
                className="admin-detail-card"
                aria-label="Selected restaurant details"
              >
                {selectedRestaurant ? (
                  <>
                    <div className="admin-detail-head">
                      <div>
                        <span className="admin-detail-eyebrow">Selected Restaurant</span>
                        <h2>{selectedRestaurant.name || 'Unnamed restaurant'}</h2>
                      </div>
                      <div className="admin-avatar admin-avatar-lg">
                        {getInitials(selectedRestaurant.name)}
                      </div>
                    </div>

                    <div className="admin-badge-row">
                      <StatusBadge
                        tone={
                          getApprovalStatus(selectedRestaurant) === 'approved'
                            ? 'approved'
                            : 'pending'
                        }
                      >
                        {getApprovalStatus(selectedRestaurant) === 'approved'
                          ? 'Approved'
                          : 'Pending'}
                      </StatusBadge>
                      <StatusBadge tone={selectedIsActive ? 'active' : 'suspended'}>
                        {selectedIsActive ? 'Active' : 'Suspended'}
                      </StatusBadge>
                      <StatusBadge tone={selectedRestaurant.isOpen ? 'open' : 'closed'}>
                        {selectedRestaurant.isOpen ? 'Open' : 'Closed'}
                      </StatusBadge>
                    </div>

                    <div className="admin-live-strip">
                      <span
                        className={`admin-live-dot ${
                          selectedRestaurant.isOpen ? 'is-open' : 'is-closed'
                        }`}
                      />
                      <div>
                        <strong>
                          {selectedRestaurant.isOpen
                            ? 'Restaurant is open for orders'
                            : 'Restaurant is closed'}
                        </strong>
                        <p>
                          {selectedRestaurant.isOpen
                            ? 'Customers can place orders from this restaurant.'
                            : 'Customers cannot place new orders right now.'}
                        </p>
                      </div>
                    </div>

                    <div className="admin-detail-section">
                      <div className="admin-detail-section-head">
                        <h3>Account Actions</h3>
                        <span>Approve / suspend / activate</span>
                      </div>

                      <label
                        className="admin-reason-label"
                        htmlFor="admin-suspend-reason"
                      >
                        Suspension Reason (optional)
                      </label>
                      <textarea
                        id="admin-suspend-reason"
                        value={suspendReason}
                        onChange={(event) => setSuspendReason(event.target.value)}
                        placeholder="3 to 500 characters when provided"
                        disabled={!canSuspend || actionBusy}
                        maxLength={500}
                      />

                      <div className="admin-action-buttons">
                        <button
                          type="button"
                          className="admin-btn admin-btn-approve"
                          disabled={!canApprove || actionBusy}
                          onClick={() => handleStatusAction('approve')}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          className="admin-btn admin-btn-suspend"
                          disabled={!canSuspend || actionBusy}
                          onClick={() => handleStatusAction('suspend')}
                        >
                          Suspend
                        </button>
                        <button
                          type="button"
                          className="admin-btn admin-btn-activate"
                          disabled={!canActivate || actionBusy}
                          onClick={() => handleStatusAction('activate')}
                        >
                          Activate
                        </button>
                      </div>

                      {actionBusy && (
                        <p className="admin-action-info">Updating restaurant status...</p>
                      )}
                      {actionError && (
                        <p className="admin-action-error" role="alert">
                          {actionError}
                        </p>
                      )}
                      {actionNotice && (
                        <p className="admin-action-success" role="status">
                          {actionNotice}
                        </p>
                      )}
                    </div>

                    <div className="admin-detail-section">
                      <div className="admin-detail-section-head">
                        <h3>Merchant Record</h3>
                        <span>Identity and contact data</span>
                      </div>

                      <dl className="admin-record-list">
                        <div>
                          <dt>Restaurant ID</dt>
                          <dd>{selectedRestaurant._id || '—'}</dd>
                        </div>
                        <div>
                          <dt>Owner ID</dt>
                          <dd>{selectedRestaurant.ownerId || '—'}</dd>
                        </div>
                        <div>
                          <dt>Contact Phone</dt>
                          <dd>{selectedRestaurant.contactPhone || '—'}</dd>
                        </div>
                        <div>
                          <dt>Address</dt>
                          <dd>{formatFullAddress(selectedRestaurant.address)}</dd>
                        </div>
                        <div>
                          <dt>Created</dt>
                          <dd>{formatDate(selectedRestaurant.createdAt)}</dd>
                        </div>
                        <div>
                          <dt>Updated</dt>
                          <dd>{formatDate(selectedRestaurant.updatedAt)}</dd>
                        </div>
                        {selectedRestaurant.suspendedAt && (
                          <div>
                            <dt>Suspended At</dt>
                            <dd>{formatDate(selectedRestaurant.suspendedAt)}</dd>
                          </div>
                        )}
                        {selectedRestaurant.suspensionReason && (
                          <div>
                            <dt>Suspension Reason</dt>
                            <dd>{selectedRestaurant.suspensionReason}</dd>
                          </div>
                        )}
                      </dl>
                    </div>
                  </>
                ) : (
                  <div className="admin-detail-empty">
                    <h2>No restaurant selected</h2>
                    <p>
                      Select a restaurant from the directory to see its record and
                      status actions.
                    </p>
                  </div>
                )}
              </aside>
            </div>
          </>
        )}

        {activeTab === 'customers' && (
          <section className="admin-directory-card" aria-label="Customers and users">
            <div className="admin-section-head">
              <div>
                <h2>Platform Users</h2>
                <p>
                  Showing {formatNumber(customers.length)} of{' '}
                  {formatNumber(customerPagination.total)} users.{' '}
                  Soft-deleted accounts stay visible and are marked as deleted.
                </p>
              </div>
              <span className="admin-section-count">
                {formatNumber(customerPagination.total)} total
              </span>
            </div>

            <div className="admin-filter-card admin-filter-card-inline">
              <div className="admin-filter-controls">
                <label className="admin-filter-field">
                  <span>Role</span>
                  <select
                    value={customerFilters.role}
                    onChange={(event) =>
                      handleCustomerFilterChange('role', event.target.value)
                    }
                    aria-label="Filter by role"
                  >
                    <option value="">All Roles</option>
                    {USER_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {formatLabel(role)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="admin-filter-field">
                  <span>Account Status</span>
                  <select
                    value={customerFilters.accountStatus}
                    onChange={(event) =>
                      handleCustomerFilterChange('accountStatus', event.target.value)
                    }
                    aria-label="Filter by account status"
                  >
                    <option value="">All Statuses</option>
                    {ACCOUNT_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {formatLabel(status)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="admin-filter-field">
                  <span>Rows</span>
                  <select
                    value={customerFilters.limit}
                    onChange={handleCustomerLimitChange}
                    aria-label="Rows per page"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                </label>

                {hasCustomerFilters && (
                  <button
                    type="button"
                    className="admin-btn admin-btn-ghost admin-reset-btn"
                    onClick={handleResetCustomerFilters}
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {customerError && (
              <div className="admin-error-box" role="alert">
                <span>{customerError}</span>
                <button
                  type="button"
                  className="admin-btn admin-btn-soft"
                  onClick={() => setCustomerReloadKey((value) => value + 1)}
                >
                  Retry
                </button>
              </div>
            )}

            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>User</th>
                    <th>Role</th>
                    <th>Account Status</th>
                    <th>Deleted</th>
                    <th>Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {customerLoading && (
                    <tr>
                      <td colSpan={5} className="admin-table-message">
                        Loading users...
                      </td>
                    </tr>
                  )}

                  {!customerLoading &&
                    !customerError &&
                    customers.length === 0 && (
                      <tr>
                        <td colSpan={5} className="admin-table-message">
                          No users found for these filters.
                        </td>
                      </tr>
                    )}

                  {!customerLoading &&
                    customers.map((user) => {
                      const id = user._id || user.id
                      const deleted = isSoftDeleted(user)
                      return (
                        <tr key={id} className={deleted ? 'is-deleted' : undefined}>
                          <td>
                            <div className="admin-restaurant-cell">
                              <Avatar
                                src={user.avatar}
                                label={getUserInitials(user)}
                                alt={getUserName(user)}
                              />
                              <div>
                                <strong>{getUserName(user)}</strong>
                                <span>{user.email || '—'}</span>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span className="admin-role-tag">
                              {formatLabel(user.role || '—')}
                            </span>
                          </td>
                          <td>
                            <StatusBadge tone={getAccountStatusTone(user.accountStatus)}>
                              {formatLabel(user.accountStatus || 'unknown')}
                            </StatusBadge>
                          </td>
                          <td>
                            {deleted ? (
                              <div className="admin-deleted-cell">
                                <StatusBadge tone="suspended">Deleted</StatusBadge>
                                {user.deletedAt && (
                                  <span>{formatDate(user.deletedAt)}</span>
                                )}
                              </div>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td>{formatDate(user.createdAt)}</td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </div>

            <div className="admin-pagination">
              <span>
                Page {customerPage} of {customerTotalPages} •{' '}
                {formatNumber(customerPagination.total)} total users
              </span>
              <div className="admin-pagination-actions">
                <button
                  type="button"
                  className="admin-btn admin-btn-ghost"
                  disabled={customerLoading || customerPage <= 1}
                  onClick={() => handleCustomerPageChange(Math.max(1, customerPage - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="admin-btn admin-btn-ghost"
                  disabled={customerLoading || customerPage >= customerTotalPages}
                  onClick={() =>
                    handleCustomerPageChange(
                      Math.min(customerTotalPages, customerPage + 1)
                    )
                  }
                >
                  Next
                </button>
              </div>
            </div>
          </section>
        )}

        {activeTab === 'orders' && (
          <section className="admin-directory-card" aria-label="Orders">
            <div className="admin-section-head">
              <div>
                <h2>Order Records</h2>
                <p>
                  Showing {formatNumber(orders.length)} of{' '}
                  {formatNumber(orderPagination.total)} orders. Customer personal
                  data is not included.
                </p>
              </div>
              <span className="admin-section-count">
                {formatNumber(orderPagination.total)} total
              </span>
            </div>

            {orderCountEntries.length > 0 && (
              <div className="admin-counts-row" aria-label="Order counts">
                {orderCountEntries.map(([key, value]) => (
                  <div key={key} className="admin-count-chip">
                    <strong>{formatNumber(value)}</strong>
                    <span>{formatLabel(key)}</span>
                  </div>
                ))}
              </div>
            )}

            <div className="admin-filter-card admin-filter-card-inline">
              <div className="admin-filter-controls">
                <label className="admin-filter-field">
                  <span>Status</span>
                  <select
                    value={orderFilters.status}
                    onChange={(event) =>
                      handleOrderFilterChange('status', event.target.value)
                    }
                    aria-label="Filter by order status"
                  >
                    <option value="">All Statuses</option>
                    {ORDER_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {formatLabel(status)}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="admin-filter-field">
                  <span>Issue</span>
                  <select
                    value={orderFilters.issue}
                    onChange={(event) =>
                      handleOrderFilterChange('issue', event.target.value)
                    }
                    aria-label="Filter by issue"
                  >
                    <option value="">All Orders</option>
                    <option value="true">Issue</option>
                    <option value="false">No Issue</option>
                  </select>
                </label>

                <label className="admin-filter-field">
                  <span>From</span>
                  <input
                    type="date"
                    value={orderFilters.from}
                    onChange={(event) =>
                      handleOrderFilterChange('from', event.target.value)
                    }
                    aria-label="From date"
                  />
                </label>

                <label className="admin-filter-field">
                  <span>To</span>
                  <input
                    type="date"
                    value={orderFilters.to}
                    onChange={(event) =>
                      handleOrderFilterChange('to', event.target.value)
                    }
                    aria-label="To date"
                  />
                </label>

                <label className="admin-filter-field">
                  <span>Rows</span>
                  <select
                    value={orderFilters.limit}
                    onChange={handleOrderLimitChange}
                    aria-label="Rows per page"
                  >
                    <option value={10}>10</option>
                    <option value={20}>20</option>
                    <option value={50}>50</option>
                  </select>
                </label>

                {hasOrderFilters && (
                  <button
                    type="button"
                    className="admin-btn admin-btn-ghost admin-reset-btn"
                    onClick={handleResetOrderFilters}
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>

            {orderError && (
              <div className="admin-error-box" role="alert">
                <span>{orderError}</span>
                <button
                  type="button"
                  className="admin-btn admin-btn-soft"
                  onClick={() => setOrderReloadKey((value) => value + 1)}
                >
                  Retry
                </button>
              </div>
            )}

            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Order</th>
                    <th>Status</th>
                    <th>Issue</th>
                    <th>Total</th>
                    <th>Items</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {orderLoading && (
                    <tr>
                      <td colSpan={6} className="admin-table-message">
                        Loading orders...
                      </td>
                    </tr>
                  )}

                  {!orderLoading && !orderError && orders.length === 0 && (
                    <tr>
                      <td colSpan={6} className="admin-table-message">
                        No orders found for these filters.
                      </td>
                    </tr>
                  )}

                  {!orderLoading &&
                    orders.map((order) => {
                      const id = order._id || order.id || '—'
                      const hasIssue =
                        order.issue === true ||
                        order.isIssue === true ||
                        order.hasIssue === true
                      const itemCount = Array.isArray(order.items)
                        ? order.items.length
                        : order.itemsCount ?? order.itemCount ?? '—'

                      return (
                        <tr key={id}>
                          <td>
                            <span className="admin-order-id">{id}</span>
                          </td>
                          <td>
                            <StatusBadge
                              tone={
                                order.status === 'completed'
                                  ? 'active'
                                  : order.status === 'cancelled'
                                    ? 'suspended'
                                    : 'pending'
                              }
                            >
                              {formatLabel(order.status || 'unknown')}
                            </StatusBadge>
                          </td>
                          <td>
                            {hasIssue ? (
                              <StatusBadge tone="suspended">Issue</StatusBadge>
                            ) : (
                              <span className="admin-muted">None</span>
                            )}
                          </td>
                          <td>{formatEgp(order.totalCents)}</td>
                          <td>{itemCount}</td>
                          <td>{formatDate(order.createdAt)}</td>
                        </tr>
                      )
                    })}
                </tbody>
              </table>
            </div>

            <div className="admin-pagination">
              <span>
                Page {orderPage} of {orderTotalPages} •{' '}
                {formatNumber(orderPagination.total)} total orders
              </span>
              <div className="admin-pagination-actions">
                <button
                  type="button"
                  className="admin-btn admin-btn-ghost"
                  disabled={orderLoading || orderPage <= 1}
                  onClick={() => handleOrderPageChange(Math.max(1, orderPage - 1))}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="admin-btn admin-btn-ghost"
                  disabled={orderLoading || orderPage >= orderTotalPages}
                  onClick={() =>
                    handleOrderPageChange(Math.min(orderTotalPages, orderPage + 1))
                  }
                >
                  Next
                </button>
              </div>
            </div>
          </section>
        )}

        {activeTab === 'applications' && (
          <>
            {applicationDetail && (
              <section
                className="admin-directory-card"
                aria-label="Application details"
              >
                <div className="admin-section-head">
                  <div>
                    <h2>Application Details</h2>
                    <p>
                      {applicationDetail.restaurant?.name || 'Restaurant application'}{' '}
                      • {applicationDetail.applicant?.email || '—'}
                    </p>
                  </div>
                  <button
                    type="button"
                    className="admin-btn admin-btn-ghost"
                    onClick={() => setApplicationDetail(null)}
                  >
                    Close
                  </button>
                </div>

                <dl className="admin-record-list">
                  <div>
                    <dt>Application ID</dt>
                    <dd>{applicationDetail._id || '—'}</dd>
                  </div>
                  <div>
                    <dt>Applicant</dt>
                    <dd>
                      {[applicationDetail.applicant?.firstName, applicationDetail.applicant?.lastName]
                        .filter(Boolean)
                        .join(' ') || '—'}{' '}
                      • {applicationDetail.applicant?.email || '—'} •{' '}
                      {applicationDetail.applicant?.phone || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Restaurant</dt>
                    <dd>
                      {applicationDetail.restaurant?.name || '—'} •{' '}
                      {applicationDetail.restaurant?.contactPhone || '—'}
                    </dd>
                  </div>
                  <div>
                    <dt>Description</dt>
                    <dd>{applicationDetail.restaurant?.description || '—'}</dd>
                  </div>
                  <div>
                    <dt>Address</dt>
                    <dd>
                      {formatFullAddress(applicationDetail.restaurant?.address)}{' '}
                      ({applicationDetail.restaurant?.address?.city || 'New Nubaria City'})
                    </dd>
                  </div>
                  <div>
                    <dt>Status</dt>
                    <dd>{formatLabel(applicationDetail.status || 'pending')}</dd>
                  </div>
                  <div>
                    <dt>Submitted</dt>
                    <dd>{formatDate(applicationDetail.submittedAt || applicationDetail.createdAt)}</dd>
                  </div>
                  {applicationDetail.rejectionReason && (
                    <div>
                      <dt>Rejection Reason</dt>
                      <dd>{applicationDetail.rejectionReason}</dd>
                    </div>
                  )}
                  {applicationDetail.restaurantId && (
                    <div>
                      <dt>Restaurant ID</dt>
                      <dd>{applicationDetail.restaurantId}</dd>
                    </div>
                  )}
                </dl>

                <div className="admin-detail-section">
                  <div className="admin-detail-section-head">
                    <h3>Documents</h3>
                    <span>
                      {Array.isArray(applicationDetail.documents)
                        ? applicationDetail.documents.length
                        : 0}{' '}
                      file(s)
                    </span>
                  </div>
                  {Array.isArray(applicationDetail.documents) &&
                    applicationDetail.documents.map((doc) => {
                      const docId = doc?._id || doc?.documentId || doc?.id
                      const docKey = `${applicationDetail._id}:${docId}`
                      const uploaded =
                        doc?.status === 'uploaded' || Boolean(doc?.uploadedAt)
                      return (
                        <div
                          key={docId || doc?.originalName}
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: '8px',
                            marginBottom: '8px',
                          }}
                        >
                          <div>
                            <strong style={{ fontSize: '12px' }}>
                              {formatLabel(doc?.kind)}: {doc?.originalName || 'Document'}
                            </strong>
                            <div className="admin-kpi-note">
                              {doc?.contentType || '—'} •{' '}
                              {doc?.sizeBytes
                                ? `${(Number(doc.sizeBytes) / (1024 * 1024)).toFixed(2)} MB`
                                : '—'}
                            </div>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <StatusBadge tone={uploaded ? 'approved' : 'pending'}>
                              {uploaded ? 'Uploaded' : formatLabel(doc?.status || 'pending upload')}
                            </StatusBadge>
                            <button
                              type="button"
                              className="admin-row-btn"
                              disabled={!uploaded || !docId || documentBusyKey === docKey}
                              onClick={() => handleDownloadDocument(applicationDetail, doc)}
                            >
                              {documentBusyKey === docKey ? 'Opening...' : 'Open Document'}
                            </button>
                          </div>
                        </div>
                      )
                    })}
                </div>
              </section>
            )}

            <section
              className="admin-directory-card"
              aria-label="Partner applications"
            >
              <div className="admin-section-head">
                <div>
                  <h2>Partner Applications</h2>
                  <p>
                    Restaurant partner requests. Approving creates the restaurant
                    and owner onboarding. Showing {formatNumber(applications.length)}{' '}
                    request(s).
                  </p>
                </div>
                <span className="admin-section-count">
                  {formatNumber(pendingApplicationsCount)} pending
                </span>
              </div>

              <div className="admin-filter-card admin-filter-card-inline">
                <div className="admin-filter-controls">
                  <label className="admin-filter-field">
                    <span>Status</span>
                    <select
                      value={applicationStatusFilter}
                      onChange={(event) => {
                        setApplicationStatusFilter(event.target.value)
                        setApplicationActionError('')
                        setApplicationActionNotice('')
                      }}
                      aria-label="Filter applications by status"
                    >
                      <option value="pending">Pending</option>
                      <option value="approved">Approved</option>
                      <option value="rejected">Rejected</option>
                      <option value="">All</option>
                    </select>
                  </label>

                  <button
                    type="button"
                    className="admin-btn admin-btn-soft"
                    disabled={applicationsLoading}
                    onClick={() => setApplicationsReloadKey((value) => value + 1)}
                  >
                    {applicationsLoading ? 'Refreshing...' : 'Refresh'}
                  </button>
                </div>
              </div>

              {applicationsError && (
                <div className="admin-error-box" role="alert">
                  <span>{applicationsError}</span>
                  <button
                    type="button"
                    className="admin-btn admin-btn-soft"
                    onClick={() => setApplicationsReloadKey((value) => value + 1)}
                  >
                    Retry
                  </button>
                </div>
              )}

              {applicationActionError && (
                <p className="admin-action-error" role="alert">
                  {applicationActionError}
                </p>
              )}
              {applicationActionNotice && (
                <p className="admin-action-success" role="status">
                  {applicationActionNotice}
                </p>
              )}

              {applicationsLoading && applications.length === 0 && (
                <p className="admin-table-message">Loading applications...</p>
              )}

              {!applicationsLoading &&
                !applicationsError &&
                applications.length === 0 && (
                  <p className="admin-table-message">
                    No applications found for this filter.
                  </p>
                )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                {applications.map((application) => {
                  const id = application?._id
                  const status = String(application?.status || 'pending')
                  const applicantName =
                    [application?.applicant?.firstName, application?.applicant?.lastName]
                      .filter(Boolean)
                      .join(' ') || '—'
                  const address = application?.restaurant?.address || null
                  const documents = Array.isArray(application?.documents)
                    ? application.documents
                    : []
                  const busy = applicationActionBusyId === id
                  const statusTone =
                    status === 'approved'
                      ? 'approved'
                      : status === 'rejected'
                        ? 'suspended'
                        : 'pending'

                  return (
                    <article
                      key={id}
                      className="admin-detail-card"
                      aria-label={`Application ${
                        application?.restaurant?.name || id
                      }`}
                    >
                      <div
                        className="admin-detail-head"
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'flex-start',
                          gap: '12px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <span className="admin-detail-eyebrow">
                            Restaurant Application
                          </span>
                          <h2>{application?.restaurant?.name || 'Unnamed restaurant'}</h2>
                        </div>
                        <StatusBadge tone={statusTone}>
                          {formatLabel(status)}
                        </StatusBadge>
                      </div>

                      <dl className="admin-record-list">
                        <div>
                          <dt>Applicant</dt>
                          <dd>
                            {applicantName} • {application?.applicant?.email || '—'}
                          </dd>
                        </div>
                        <div>
                          <dt>Applicant Phone</dt>
                          <dd>{application?.applicant?.phone || '—'}</dd>
                        </div>
                        <div>
                          <dt>Address</dt>
                          <dd>
                            {formatFullAddress(address)} •{' '}
                            {address?.city || 'New Nubaria City'}
                          </dd>
                        </div>
                        <div>
                          <dt>Submitted</dt>
                          <dd>
                            {formatDate(application?.submittedAt || application?.createdAt)}
                          </dd>
                        </div>
                        {application?.reviewedAt && (
                          <div>
                            <dt>Reviewed</dt>
                            <dd>{formatDate(application.reviewedAt)}</dd>
                          </div>
                        )}
                        {application?.rejectionReason && (
                          <div>
                            <dt>Rejection Reason</dt>
                            <dd>{application.rejectionReason}</dd>
                          </div>
                        )}
                        {application?.restaurantId && (
                          <div>
                            <dt>Restaurant ID</dt>
                            <dd>{application.restaurantId}</dd>
                          </div>
                        )}
                      </dl>

                      <div className="admin-detail-section">
                        <div className="admin-detail-section-head">
                          <h3>Documents</h3>
                          <span>{documents.length} file(s)</span>
                        </div>

                        {documents.length === 0 ? (
                          <p className="admin-kpi-note">
                            No documents on this application.
                          </p>
                        ) : (
                          <div
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '8px',
                            }}
                          >
                            {documents.map((doc) => {
                              const docId = doc?._id || doc?.documentId || doc?.id
                              const docKey = `${id}:${docId}`
                              const uploaded =
                                doc?.status === 'uploaded' || Boolean(doc?.uploadedAt)
                              return (
                                <div
                                  key={docId || doc?.originalName}
                                  style={{
                                    display: 'flex',
                                    flexWrap: 'wrap',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    gap: '8px',
                                  }}
                                >
                                  <div>
                                    <strong style={{ fontSize: '12px' }}>
                                      {formatLabel(doc?.kind)}:{' '}
                                      {doc?.originalName || 'Document'}
                                    </strong>
                                    <div className="admin-kpi-note">
                                      {doc?.contentType || '—'} •{' '}
                                      {doc?.sizeBytes
                                        ? `${(
                                            Number(doc.sizeBytes) /
                                            (1024 * 1024)
                                          ).toFixed(2)} MB`
                                        : '—'}
                                    </div>
                                  </div>
                                  <div
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '8px',
                                    }}
                                  >
                                    <StatusBadge tone={uploaded ? 'approved' : 'pending'}>
                                      {uploaded
                                        ? 'Uploaded'
                                        : formatLabel(doc?.status || 'pending upload')}
                                    </StatusBadge>
                                    <button
                                      type="button"
                                      className="admin-row-btn"
                                      disabled={
                                        !uploaded || !docId || documentBusyKey === docKey
                                      }
                                      onClick={() => handleDownloadDocument(application, doc)}
                                    >
                                      {documentBusyKey === docKey
                                        ? 'Opening...'
                                        : 'Open Document'}
                                    </button>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        )}
                      </div>

                      <div className="admin-detail-section">
                        <div className="admin-detail-section-head">
                          <h3>Actions</h3>
                          <span>Approve or reject this partner request</span>
                        </div>

                        {status === 'pending' && rejectTargetId !== id && (
                          <div className="admin-action-buttons">
                            <button
                              type="button"
                              className="admin-btn admin-btn-approve"
                              disabled={Boolean(applicationActionBusyId)}
                              onClick={() => handleApproveApplication(application)}
                            >
                              {busy ? 'Approving...' : 'Approve'}
                            </button>
                            <button
                              type="button"
                              className="admin-btn admin-btn-suspend"
                              disabled={Boolean(applicationActionBusyId)}
                              onClick={() => handleOpenReject(application)}
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              className="admin-btn admin-btn-ghost"
                              disabled={applicationDetailLoading}
                              onClick={() => handleViewApplication(application)}
                            >
                              {applicationDetailLoading ? 'Loading...' : 'View Details'}
                            </button>
                          </div>
                        )}

                        {status === 'pending' && rejectTargetId === id && (
                          <form onSubmit={(event) => handleSubmitReject(event, id)} noValidate>
                            <label
                              className="admin-reason-label"
                              htmlFor={`admin-reject-reason-${id}`}
                            >
                              Rejection Reason
                            </label>
                            <textarea
                              id={`admin-reject-reason-${id}`}
                              value={rejectReason}
                              onChange={(event) => setRejectReason(event.target.value)}
                              placeholder="3 to 500 characters. The applicant will see this reason."
                              maxLength={500}
                              disabled={busy}
                            />
                            <div className="admin-action-buttons">
                              <button
                                type="submit"
                                className="admin-btn admin-btn-suspend"
                                disabled={busy}
                              >
                                {busy ? 'Rejecting...' : 'Confirm Reject'}
                              </button>
                              <button
                                type="button"
                                className="admin-btn admin-btn-ghost"
                                disabled={busy}
                                onClick={handleCancelReject}
                              >
                                Cancel
                              </button>
                            </div>
                          </form>
                        )}

                        {status !== 'pending' && (
                          <p className="admin-kpi-note">
                            This application was already {formatLabel(status).toLowerCase()}.
                          </p>
                        )}
                      </div>
                    </article>
                  )
                })}
              </div>
            </section>
          </>
        )}

      </main>
    </div>
  )
}

export default AdminDashboard
