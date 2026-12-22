import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import logo from '../assets/logo.jpg'
import {
  getAdminOverview,
  getAdminRestaurants,
  updateRestaurantStatus,
} from '../services/adminService'
import './AdminDashboard.css'

function formatNumber(value) {
  return Number(value || 0).toLocaleString('en-US')
}

function formatEgp(cents) {
  const amount = Number(cents || 0) / 100
  return `${amount.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} EGP`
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

function getInitials(name) {
  const parts = String(name || 'Restaurant')
    .trim()
    .split(/\s+/)
    .filter(Boolean)

  if (parts.length === 0) return 'RS'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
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

function describeError(error, fallback) {
  const status = error?.status

  if (status === 401) return 'Your session expired. Sign in again.'
  if (status === 403) return 'Admin access is required for this action.'
  if (status === 404) return error?.message || 'Restaurant not found.'
  if (status === 409) {
    return error?.message || 'This status change conflicts with the current restaurant state.'
  }
  if (status === 400) return error?.message || 'The request is not valid.'
  if (status >= 500) return error?.message || 'The server could not complete the request. Try again.'
  return error?.message || fallback
}

function StatusBadge({ tone, children }) {
  return <span className={`admin-badge admin-badge-${tone}`}>{children}</span>
}

function AdminDashboard() {
  const navigate = useNavigate()
  const [accessState, setAccessState] = useState('checking')
  const [accessError, setAccessError] = useState('')
  const [accessAttempt, setAccessAttempt] = useState(0)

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

  function handleSignOut() {
    sessionStorage.removeItem('accessToken')
    sessionStorage.removeItem('csrfToken')
    navigate('/signin')
  }

  function handleShowPending() {
    clearActionState()
    setFilters({ status: '', approval: 'pending', page: 1 })
    window.setTimeout(() => {
      document.getElementById('admin-directory')?.scrollIntoView({ behavior: 'smooth' })
    }, 0)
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

  const selectedIsActive = selectedRestaurant?.adminStatus === 'active'
  const selectedIsSuspended = selectedRestaurant?.adminStatus === 'suspended'
  const canApprove = selectedIsActive && selectedRestaurant?.isPublic === false
  const canSuspend = selectedIsActive
  const canActivate = selectedIsSuspended
  const hasActiveFilters =
    Boolean(filters.status) || Boolean(filters.approval) || Boolean(search)

  return (
    <div className="admin-dashboard">
      <aside className="admin-sidebar">
        <div className="admin-brand">
          <img src={logo} alt="Bite UP logo" />
          <div>
            <strong>Bite UP</strong>
            <span>Merchant Operations Admin</span>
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
          <a href="#admin-overview" className="admin-nav-item">
            Overview
          </a>
          <a
            href="#admin-directory"
            className="admin-nav-item is-active"
            aria-current="page"
          >
            Restaurants
            <span className="admin-nav-badge">
              {formatNumber(restaurantTotals.total)}
            </span>
          </a>
          <span className="admin-nav-item is-disabled" aria-disabled="true">
            Customers
          </span>
          <span className="admin-nav-item is-disabled" aria-disabled="true">
            Orders
          </span>
          <span className="admin-nav-item is-disabled" aria-disabled="true">
            Categories
          </span>
          <span className="admin-nav-item is-disabled" aria-disabled="true">
            Settings
          </span>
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
              <h1>Restaurant Directory</h1>
              <span className="admin-pill">Admin Portal</span>
            </div>
            <p>
              Manage merchant visibility, operating status, and account trust
              across New Nubaria City.
            </p>
          </div>

          <div className="admin-topbar-right">
            <span className="admin-bell-icon" aria-hidden="true">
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
            </span>
            <div className="admin-user-chip">
              <div className="admin-avatar admin-avatar-admin">AD</div>
              <div>
                <strong>Admin</strong>
                <span>Admin Portal</span>
              </div>
            </div>
          </div>
        </header>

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
                onChange={(event) => handleFilterChange('approval', event.target.value)}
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
                                <strong>{restaurant.name || 'Unnamed restaurant'}</strong>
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
                    handlePageChange(Math.max(1, (pagination.page || filters.page) - 1))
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
                    handlePageChange(Math.min(totalPages, (pagination.page || filters.page) + 1))
                  }
                >
                  Next
                </button>
              </div>
            </div>
          </section>

          <aside className="admin-detail-card" aria-label="Selected restaurant details">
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
      </main>
    </div>
  )
}

export default AdminDashboard
