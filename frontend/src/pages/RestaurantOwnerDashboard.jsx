import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getCurrentUser, logout } from '../services/authService'
import {
  addRestaurantStaff,
  createRestaurantMenuCategory,
  createRestaurantMenuItem,
  createRestaurantOffer,
  deleteRestaurantMenuCategory,
  deleteRestaurantMenuItem,
  deleteRestaurantOffer,
  getMyRestaurants,
  getOwnerDashboardInsights,
  getOwnerDashboardOverview,
  getOwnerNotifications,
  getRestaurantMenuCategories,
  getRestaurantMenuItems,
  getRestaurantOffers,
  getRestaurantOrders,
  getRestaurantStaff,
  markAllOwnerNotificationsRead,
  markOwnerNotificationRead,
  removeRestaurantStaff,
  setRestaurantOfferStatus,
  updateMenuItemAvailability,
  updateOrderStatus,
  updateRestaurantAvailability,
  updateRestaurantMenuCategory,
  updateRestaurantMenuItem,
  updateRestaurantOffer,
  updateRestaurantProfile,
  updateRestaurantStaff,
} from '../services/restaurantService'
import './RestaurantOwnerDashboard.css'

const ORDER_STATUS_TABS = [
  { key: '', label: 'All' },
  { key: 'pending', label: 'Pending' },
  { key: 'accepted', label: 'Accepted' },
  { key: 'preparing', label: 'Preparing' },
  { key: 'ready', label: 'Ready' },
  { key: 'completed', label: 'Completed' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'rejected', label: 'Rejected' },
]

const ORDER_TRANSITIONS = {
  pending: [
    { status: 'rejected', label: 'Reject', tone: 'secondary' },
    { status: 'accepted', label: 'Accept', tone: 'primary' },
  ],
  accepted: [
    { status: 'cancelled', label: 'Cancel', tone: 'secondary' },
    { status: 'preparing', label: 'Start Preparing', tone: 'primary' },
  ],
  preparing: [
    { status: 'cancelled', label: 'Cancel', tone: 'secondary' },
    { status: 'ready', label: 'Mark Ready', tone: 'primary' },
  ],
  ready: [
    { status: 'cancelled', label: 'Cancel', tone: 'secondary' },
    { status: 'completed', label: 'Complete', tone: 'outline' },
  ],
  completed: [],
  cancelled: [],
  rejected: [],
}

function formatCents(cents) {
  const numeric = Number(cents)
  if (!Number.isFinite(numeric)) return '0.00'
  return (numeric / 100).toFixed(2)
}

function getInitials(name, fallback = 'FT') {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) return fallback
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase()
}

function formatRelativeTime(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const diffMinutes = Math.floor((Date.now() - date.getTime()) / 60000)
  if (diffMinutes < 1) return 'Just now'
  if (diffMinutes < 60) return `${diffMinutes} mins ago`
  const diffHours = Math.floor(diffMinutes / 60)
  if (diffHours < 24) return `${diffHours}h ago`
  return date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
  })
}

function describeOwnerError(error, fallback) {
  const status = error?.status
  if (status === 400) return error?.message || 'Invalid request details.'
  if (status === 401) return 'Your session has expired. Please sign in again.'
  if (status === 403) {
    return error?.message || 'You do not have permission for this action.'
  }
  if (status === 404) return error?.message || 'Requested record was not found.'
  if (status === 409) {
    return (
      error?.message ||
      'This action conflicts with existing data (e.g. linked items or combos).'
    )
  }
  if (status === 429) {
    return 'Too many requests. Please wait a moment and try again.'
  }
  if (status >= 500) {
    return error?.message || 'Server error while completing the request.'
  }
  return error?.message || fallback
}

function getNowTimestamp() {
  return Date.now()
}

function isNotificationRead(item) {
  return Boolean(item?.isRead || item?.read || item?.readAt)
}

function RestaurantOwnerDashboard() {
  const navigate = useNavigate()

  const [activeTab, setActiveTab] = useState('overview')
  const [sidebarOpen, setSidebarOpen] = useState(false)

  // Auth & restaurant scope
  const [currentUser, setCurrentUser] = useState(null)
  const [selectedRestaurant, setSelectedRestaurant] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [isAuthError, setIsAuthError] = useState(false)
  const [lastSyncedAt, setLastSyncedAt] = useState(null)

  // Notifications
  const [notifications, setNotifications] = useState([])
  const [unreadCount, setUnreadCount] = useState(0)
  const [notifOpen, setNotifOpen] = useState(false)
  const [notifLoading, setNotifLoading] = useState(false)
  const [notifError, setNotifError] = useState('')
  const [notifBusyId, setNotifBusyId] = useState('')
  const [userMenuOpen, setUserMenuOpen] = useState(false)

  // Overview & Insights
  const [overview, setOverview] = useState(null)
  const [overviewLoading, setOverviewLoading] = useState(false)
  const [overviewError, setOverviewError] = useState('')
  const [insights, setInsights] = useState(null)
  const [insightsLoading, setInsightsLoading] = useState(false)
  const [insightsError, setInsightsError] = useState('')
  const [insightFilters, setInsightFilters] = useState({
    from: '',
    to: '',
    limit: 5,
  })
  const [appliedInsightFilters, setAppliedInsightFilters] = useState({
    from: '',
    to: '',
    limit: 5,
  })

  // Orders
  const [orders, setOrders] = useState([])
  const [orderPagination, setOrderPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
  })
  const [orderFilters, setOrderFilters] = useState({
    status: '',
    issue: '',
    page: 1,
    limit: 10,
  })
  const [ordersLoading, setOrdersLoading] = useState(false)
  const [ordersError, setOrdersError] = useState('')
  const [updatingOrderId, setUpdatingOrderId] = useState('')

  // Menu & Categories
  const [menuItems, setMenuItems] = useState([])
  const [menuCategories, setMenuCategories] = useState([])
  const [menuCategoryFilter, setMenuCategoryFilter] = useState('all')
  const [menuLoading, setMenuLoading] = useState(false)
  const [menuError, setMenuError] = useState('')
  const [showAddItem, setShowAddItem] = useState(false)
  const [showAddCategory, setShowAddCategory] = useState(false)
  const [addingItem, setAddingItem] = useState(false)
  const [addingCategory, setAddingCategory] = useState(false)
  const [newCategory, setNewCategory] = useState({
    name: '',
    description: '',
    sortOrder: '',
  })
  const [newItem, setNewItem] = useState({
    type: 'regular',
    name: '',
    description: '',
    categoryId: '',
    price: '',
    prepTimeMinutes: '',
    comboComponents: [
      { itemId: '', quantity: 1 },
      { itemId: '', quantity: 1 },
    ],
  })
  const [editingItem, setEditingItem] = useState(null)
  const [savingEdit, setSavingEdit] = useState(false)
  const [editingCategory, setEditingCategory] = useState(null)
  const [savingCategory, setSavingCategory] = useState(false)

  // Offers
  const [offers, setOffers] = useState([])
  const [offersLoading, setOffersLoading] = useState(false)
  const [offersError, setOffersError] = useState('')
  const [showOfferForm, setShowOfferForm] = useState(false)
  const [savingOffer, setSavingOffer] = useState(false)
  const [editingOfferId, setEditingOfferId] = useState('')
  const [offerForm, setOfferForm] = useState({
    targetType: 'restaurant',
    categoryId: '',
    itemId: '',
    title: '',
    description: '',
    discountType: 'percentage',
    discountValue: '',
    startsAt: '',
    endsAt: '',
    priority: '1',
  })

  // Staff
  const [staffMembers, setStaffMembers] = useState([])
  const [staffLoading, setStaffLoading] = useState(false)
  const [staffError, setStaffError] = useState('')
  const [addingStaff, setAddingStaff] = useState(false)
  const [newStaff, setNewStaff] = useState({ userId: '', role: 'manager' })
  const [staffBusyId, setStaffBusyId] = useState('')

  // Profile & Availability
  const [profileData, setProfileData] = useState({
    name: '',
    description: '',
    contactPhone: '',
    address: {
      city: 'New Nubaria City',
      district: '',
      street: '',
      building: '',
      landmark: '',
    },
  })
  const [savingProfile, setSavingProfile] = useState(false)
  const [profileError, setProfileError] = useState('')
  const [profileSuccess, setProfileSuccess] = useState('')
  const [updatingAvailability, setUpdatingAvailability] = useState(false)

  const syncProfileForm = useCallback((restaurant) => {
    if (!restaurant) return
    setProfileData({
      name: restaurant.name || '',
      description: restaurant.description || '',
      contactPhone: restaurant.contactPhone || '',
      address: {
        city: restaurant.address?.city || 'New Nubaria City',
        district: restaurant.address?.district || '',
        street: restaurant.address?.street || '',
        building: restaurant.address?.building || '',
        landmark: restaurant.address?.landmark || '',
      },
    })
  }, [])

  // Initial load: restaurant + current user
  useEffect(() => {
    let active = true

    async function loadInitial() {
      setLoading(true)
      setError('')
      setIsAuthError(false)

      try {
        const [restaurantsData, userRes] = await Promise.all([
          getMyRestaurants(),
          getCurrentUser().catch(() => null),
        ])

        if (!active) return

        const primary = restaurantsData[0] || null
        setSelectedRestaurant(primary)
        syncProfileForm(primary)
        setCurrentUser(userRes?.user ?? userRes ?? null)
        setLastSyncedAt(new Date())
      } catch (err) {
        if (!active) return
        if (err?.status === 401 || err?.status === 403) {
          setIsAuthError(true)
        }
        setError(describeOwnerError(err, 'Failed to load restaurant dashboard.'))
      } finally {
        if (active) setLoading(false)
      }
    }

    loadInitial()
    return () => {
      active = false
    }
  }, [syncProfileForm])

  // Notifications loader
  const loadNotifications = useCallback(async () => {
    setNotifLoading(true)
    setNotifError('')
    try {
      const data = await getOwnerNotifications({ page: 1, limit: 15 })
      const list = Array.isArray(data?.notifications)
        ? data.notifications
        : Array.isArray(data?.items)
          ? data.items
          : []
      setNotifications(list)
      const count =
        data?.unreadCount ??
        data?.counts?.unread ??
        list.filter((n) => !isNotificationRead(n)).length
      setUnreadCount(Number(count) || 0)
    } catch (err) {
      setNotifError(describeOwnerError(err, 'Could not load notifications.'))
    } finally {
      setNotifLoading(false)
    }
  }, [])

  useEffect(() => {
    if (!selectedRestaurant?._id) return
    let active = true

    async function fetchInitialNotifications() {
      try {
        const data = await getOwnerNotifications({ page: 1, limit: 15 })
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
          list.filter((n) => !isNotificationRead(n)).length
        setUnreadCount(Number(count) || 0)
      } catch (err) {
        if (!active) return
        setNotifError(describeOwnerError(err, 'Could not load notifications.'))
      }
    }

    fetchInitialNotifications()
    return () => {
      active = false
    }
  }, [selectedRestaurant?._id])

  // Overview + Insights loader
  useEffect(() => {
    if (!selectedRestaurant?._id) return
    let active = true

    async function loadOverview() {
      setOverviewLoading(true)
      setOverviewError('')
      try {
        const data = await getOwnerDashboardOverview(selectedRestaurant._id)
        if (!active) return
        setOverview(data)
        setLastSyncedAt(new Date())
      } catch (err) {
        if (!active) return
        setOverviewError(describeOwnerError(err, 'Failed to load overview.'))
      } finally {
        if (active) setOverviewLoading(false)
      }
    }

    loadOverview()
    return () => {
      active = false
    }
  }, [selectedRestaurant?._id])

  useEffect(() => {
    if (!selectedRestaurant?._id || activeTab !== 'overview') return
    let active = true

    async function loadInsights() {
      setInsightsLoading(true)
      setInsightsError('')
      try {
        const data = await getOwnerDashboardInsights(
          selectedRestaurant._id,
          appliedInsightFilters
        )
        if (!active) return
        setInsights(data)
      } catch (err) {
        if (!active) return
        setInsightsError(describeOwnerError(err, 'Failed to load insights.'))
      } finally {
        if (active) setInsightsLoading(false)
      }
    }

    loadInsights()
    return () => {
      active = false
    }
  }, [selectedRestaurant?._id, activeTab, appliedInsightFilters])

  // Orders loader
  useEffect(() => {
    if (!selectedRestaurant?._id) return
    let active = true

    async function loadOrders() {
      setOrdersLoading(true)
      setOrdersError('')
      try {
        const data = await getRestaurantOrders(selectedRestaurant._id, orderFilters)
        if (!active) return
        const list = Array.isArray(data?.orders) ? data.orders : []
        setOrders(list)
        setOrderPagination({
          page: data?.pagination?.page ?? orderFilters.page,
          limit: data?.pagination?.limit ?? orderFilters.limit,
          total: data?.pagination?.total ?? list.length,
        })
        setLastSyncedAt(new Date())
      } catch (err) {
        if (!active) return
        setOrdersError(describeOwnerError(err, 'Failed to load orders.'))
      } finally {
        if (active) setOrdersLoading(false)
      }
    }

    loadOrders()
    return () => {
      active = false
    }
  }, [selectedRestaurant?._id, orderFilters])

  // Menu & Categories loader
  useEffect(() => {
    if (!selectedRestaurant?._id) return
    let active = true

    async function loadMenu() {
      setMenuLoading(true)
      setMenuError('')
      try {
        const [items, categories] = await Promise.all([
          getRestaurantMenuItems(selectedRestaurant._id),
          getRestaurantMenuCategories(selectedRestaurant._id),
        ])
        if (!active) return
        setMenuItems(items)
        setMenuCategories(categories)
      } catch (err) {
        if (!active) return
        setMenuError(describeOwnerError(err, 'Failed to load menu.'))
      } finally {
        if (active) setMenuLoading(false)
      }
    }

    loadMenu()
    return () => {
      active = false
    }
  }, [selectedRestaurant?._id])

  // Offers loader
  useEffect(() => {
    if (!selectedRestaurant?._id || activeTab !== 'offers') return
    let active = true

    async function loadOffers() {
      setOffersLoading(true)
      setOffersError('')
      try {
        const list = await getRestaurantOffers(selectedRestaurant._id)
        if (!active) return
        setOffers(list)
      } catch (err) {
        if (!active) return
        setOffersError(describeOwnerError(err, 'Failed to load offers.'))
      } finally {
        if (active) setOffersLoading(false)
      }
    }

    loadOffers()
    return () => {
      active = false
    }
  }, [selectedRestaurant?._id, activeTab])

  // Staff loader
  useEffect(() => {
    if (!selectedRestaurant?._id || activeTab !== 'staff') return
    let active = true

    async function loadStaff() {
      setStaffLoading(true)
      setStaffError('')
      try {
        const list = await getRestaurantStaff(selectedRestaurant._id)
        if (!active) return
        setStaffMembers(list)
      } catch (err) {
        if (!active) return
        setStaffError(describeOwnerError(err, 'Failed to load staff members.'))
      } finally {
        if (active) setStaffLoading(false)
      }
    }

    loadStaff()
    return () => {
      active = false
    }
  }, [selectedRestaurant?._id, activeTab])

  // Derived metrics (strictly from real API fields)
  const regularMenuItems = useMemo(
    () => menuItems.filter((item) => item.type !== 'combo'),
    [menuItems]
  )

  const availableItemsCount = useMemo(
    () => menuItems.filter((item) => item.isAvailable).length,
    [menuItems]
  )

  const activeQueueCount = useMemo(() => {
    const counts = overview?.orders?.byStatus || overview?.orderCounts || {}
    const fromOverview =
      Number(counts.pending || 0) +
      Number(counts.accepted || 0) +
      Number(counts.preparing || 0) +
      Number(counts.ready || 0)
    if (fromOverview > 0 || overview?.orders?.active !== undefined) {
      return overview?.orders?.active ?? fromOverview
    }
    return orders.filter((o) =>
      ['pending', 'accepted', 'preparing', 'ready'].includes(o.status)
    ).length
  }, [overview, orders])

  const revenueDisplay = useMemo(() => {
    const rev = overview?.revenue || overview?.totals || {}
    const cents =
      rev.completedTotalCents ??
      rev.totalOrderedCents ??
      overview?.completedRevenueCents ??
      overview?.totalRevenueCents
    if (cents === undefined || cents === null) return null
    const label =
      rev.completedTotalCents !== undefined ||
      overview?.completedRevenueCents !== undefined
        ? 'COMPLETED REVENUE'
        : 'GROSS ORDERED REVENUE'
    const completedCount =
      overview?.orders?.completed ??
      overview?.orders?.byStatus?.completed ??
      overview?.completedOrdersCount
    return {
      label,
      formatted: `${formatCents(cents)} EGP`,
      note:
        completedCount !== undefined
          ? `${completedCount} completed orders`
          : 'Across recorded orders',
    }
  }, [overview])

  const topSellingItem = useMemo(() => {
    const list =
      insights?.topItems ||
      insights?.topSellingItems ||
      insights?.items ||
      []
    return Array.isArray(list) ? list[0] || null : null
  }, [insights])

  const topItemsList = useMemo(() => {
    const list =
      insights?.topItems ||
      insights?.topSellingItems ||
      insights?.items ||
      []
    return Array.isArray(list) ? list : []
  }, [insights])

  const filteredMenuItems = useMemo(() => {
    if (menuCategoryFilter === 'all') return menuItems
    if (menuCategoryFilter === 'combos') {
      return menuItems.filter((item) => item.type === 'combo')
    }
    return menuItems.filter((item) => item.categoryId === menuCategoryFilter)
  }, [menuItems, menuCategoryFilter])

  const totalOrderPages = Math.max(
    1,
    Math.ceil((orderPagination.total || 0) / (orderPagination.limit || 10))
  )

  const isSuspended = selectedRestaurant?.adminStatus === 'suspended'

  // Handlers
  function handleSelectTab(tab) {
    setActiveTab(tab)
    setSidebarOpen(false)
  }

  async function handleLogout() {
    try {
      await logout()
    } finally {
      navigate('/signin', { replace: true })
    }
  }

  async function handleMarkNotificationRead(notification) {
    const id = notification._id || notification.id
    if (!id) return
    setNotifBusyId(id)
    try {
      await markOwnerNotificationRead(id)
      setNotifications((prev) =>
        prev.map((item) =>
          (item._id || item.id) === id ? { ...item, isRead: true } : item
        )
      )
      setUnreadCount((prev) => Math.max(0, prev - 1))
    } catch (err) {
      setNotifError(describeOwnerError(err, 'Failed to mark notification read.'))
    } finally {
      setNotifBusyId('')
    }
  }

  async function handleMarkAllRead() {
    setNotifBusyId('all')
    try {
      await markAllOwnerNotificationsRead()
      setNotifications((prev) => prev.map((item) => ({ ...item, isRead: true })))
      setUnreadCount(0)
    } catch (err) {
      setNotifError(describeOwnerError(err, 'Failed to mark all read.'))
    } finally {
      setNotifBusyId('')
    }
  }

  function handleApplyInsights(e) {
    e.preventDefault()
    if (
      insightFilters.from &&
      insightFilters.to &&
      insightFilters.from > insightFilters.to
    ) {
      setInsightsError('Start date must be before or equal to end date.')
      return
    }
    const parsedLimit = Math.min(20, Math.max(1, Number(insightFilters.limit) || 5))
    setInsightsError('')
    setAppliedInsightFilters({
      from: insightFilters.from,
      to: insightFilters.to,
      limit: parsedLimit,
    })
  }

  async function handleUpdateOrderStatus(orderId, nextStatus) {
    if (!selectedRestaurant?._id || nextStatus === 'pending') return
    try {
      setOrdersError('')
      setUpdatingOrderId(orderId)
      const updatedOrder = await updateOrderStatus(
        selectedRestaurant._id,
        orderId,
        nextStatus
      )
      setOrders((currentOrders) =>
        currentOrders.map((order) =>
          order._id === orderId ? updatedOrder : order
        )
      )
      const refreshedOverview = await getOwnerDashboardOverview(
        selectedRestaurant._id
      ).catch(() => null)
      if (refreshedOverview) setOverview(refreshedOverview)
      setLastSyncedAt(getNowTimestamp())
    } catch (err) {
      setOrdersError(describeOwnerError(err, 'Could not update order status.'))
    } finally {
      setUpdatingOrderId('')
    }
  }

  async function handleAddMenuItem(e) {
    e.preventDefault()
    if (!newItem.name.trim() || !newItem.categoryId || !newItem.price) {
      setMenuError('Please fill in item name, category, and price.')
      return
    }

    const payload = {
      type: newItem.type,
      name: newItem.name.trim(),
      description: newItem.description.trim(),
      categoryId: newItem.categoryId,
      price: Number(newItem.price),
    }

    if (newItem.prepTimeMinutes) {
      payload.prepTimeMinutes = Number(newItem.prepTimeMinutes)
    }

    if (newItem.type === 'combo') {
      const cleaned = newItem.comboComponents
        .filter((c) => c.itemId)
        .map((c) => ({ itemId: c.itemId, quantity: Number(c.quantity) || 1 }))
      const uniqueIds = new Set(cleaned.map((c) => c.itemId))
      if (cleaned.length < 2 || cleaned.length > 20 || uniqueIds.size !== cleaned.length) {
        setMenuError(
          'Combos require 2 to 20 distinct regular menu items with valid quantities.'
        )
        return
      }
      payload.comboComponents = cleaned
    }

    try {
      setAddingItem(true)
      setMenuError('')
      await createRestaurantMenuItem(selectedRestaurant._id, payload)
      const updatedItems = await getRestaurantMenuItems(selectedRestaurant._id)
      setMenuItems(updatedItems)
      setNewItem({
        type: 'regular',
        name: '',
        description: '',
        categoryId: '',
        price: '',
        prepTimeMinutes: '',
        comboComponents: [
          { itemId: '', quantity: 1 },
          { itemId: '', quantity: 1 },
        ],
      })
      setShowAddItem(false)
    } catch (err) {
      setMenuError(describeOwnerError(err, 'Failed to add menu item.'))
    } finally {
      setAddingItem(false)
    }
  }

  async function handleEditMenuItem(e) {
    e.preventDefault()
    if (!editingItem) return
    try {
      setSavingEdit(true)
      setMenuError('')
      const payload = {
        name: editingItem.name.trim(),
        description: (editingItem.description || '').trim(),
        price: Number(editingItem.price),
      }
      if (editingItem.prepTimeMinutes) {
        payload.prepTimeMinutes = Number(editingItem.prepTimeMinutes)
      }
      await updateRestaurantMenuItem(
        selectedRestaurant._id,
        editingItem._id,
        payload
      )
      const updatedItems = await getRestaurantMenuItems(selectedRestaurant._id)
      setMenuItems(updatedItems)
      setEditingItem(null)
    } catch (err) {
      setMenuError(describeOwnerError(err, 'Failed to update menu item.'))
    } finally {
      setSavingEdit(false)
    }
  }

  async function handleToggleItemAvailability(item) {
    try {
      setMenuError('')
      const updatedItem = await updateMenuItemAvailability(
        selectedRestaurant._id,
        item._id,
        !item.isAvailable
      )
      setMenuItems((prev) =>
        prev.map((curr) => (curr._id === updatedItem._id ? updatedItem : curr))
      )
    } catch (err) {
      setMenuError(describeOwnerError(err, 'Failed to update item availability.'))
    }
  }

  async function handleDeleteMenuItem(itemId) {
    if (!window.confirm('Are you sure you want to delete this item?')) return
    try {
      setMenuError('')
      await deleteRestaurantMenuItem(selectedRestaurant._id, itemId)
      setMenuItems((prev) => prev.filter((item) => item._id !== itemId))
    } catch (err) {
      setMenuError(describeOwnerError(err, 'Failed to delete menu item.'))
    }
  }

  async function handleAddCategory(e) {
    e.preventDefault()
    if (!newCategory.name.trim()) {
      setMenuError('Category name is required.')
      return
    }
    try {
      setAddingCategory(true)
      setMenuError('')
      const payload = {
        name: newCategory.name.trim(),
        description: newCategory.description.trim(),
      }
      if (newCategory.sortOrder !== '') {
        payload.sortOrder = Number(newCategory.sortOrder)
      }
      await createRestaurantMenuCategory(selectedRestaurant._id, payload)
      const updated = await getRestaurantMenuCategories(selectedRestaurant._id)
      setMenuCategories(updated)
      setNewCategory({ name: '', description: '', sortOrder: '' })
      setShowAddCategory(false)
    } catch (err) {
      setMenuError(describeOwnerError(err, 'Failed to create category.'))
    } finally {
      setAddingCategory(false)
    }
  }

  async function handleEditCategory(e) {
    e.preventDefault()
    if (!editingCategory) return
    try {
      setSavingCategory(true)
      setMenuError('')
      await updateRestaurantMenuCategory(
        selectedRestaurant._id,
        editingCategory._id,
        {
          name: editingCategory.name.trim(),
          description: (editingCategory.description || '').trim(),
        }
      )
      const updated = await getRestaurantMenuCategories(selectedRestaurant._id)
      setMenuCategories(updated)
      setEditingCategory(null)
    } catch (err) {
      setMenuError(describeOwnerError(err, 'Failed to update category.'))
    } finally {
      setSavingCategory(false)
    }
  }

  async function handleDeleteCategory(categoryId) {
    if (!window.confirm('Delete this category?')) return
    try {
      setMenuError('')
      await deleteRestaurantMenuCategory(selectedRestaurant._id, categoryId)
      setMenuCategories((prev) => prev.filter((c) => c._id !== categoryId))
      if (menuCategoryFilter === categoryId) setMenuCategoryFilter('all')
    } catch (err) {
      setMenuError(
        describeOwnerError(
          err,
          'Cannot delete category. Remove linked menu items first.'
        )
      )
    }
  }

  // Offers handlers
  function startNewOffer() {
    setEditingOfferId('')
    setOfferForm({
      targetType: 'restaurant',
      categoryId: '',
      itemId: '',
      title: '',
      description: '',
      discountType: 'percentage',
      discountValue: '',
      startsAt: '',
      endsAt: '',
      priority: '1',
    })
    setOffersError('')
    setShowOfferForm(true)
  }

  function startEditOffer(offer) {
    setEditingOfferId(offer._id)
    setOfferForm({
      targetType: offer.targetType || 'restaurant',
      categoryId: offer.categoryId || '',
      itemId: offer.itemId || '',
      title: offer.title || '',
      description: offer.description || '',
      discountType: offer.discountType || 'percentage',
      discountValue: String(offer.discountValue ?? ''),
      startsAt: offer.startsAt ? offer.startsAt.slice(0, 16) : '',
      endsAt: offer.endsAt ? offer.endsAt.slice(0, 16) : '',
      priority: String(offer.priority ?? 1),
    })
    setOffersError('')
    setShowOfferForm(true)
  }

  async function handleSaveOffer(e) {
    e.preventDefault()
    if (!offerForm.title.trim() || !offerForm.discountValue) {
      setOffersError('Offer title and discount value are required.')
      return
    }
    const payload = {
      title: offerForm.title.trim(),
      description: offerForm.description.trim(),
      discountType: offerForm.discountType,
      discountValue: Number(offerForm.discountValue),
      priority: Number(offerForm.priority) || 1,
    }
    if (!editingOfferId) {
      payload.targetType = offerForm.targetType
      if (offerForm.targetType === 'category') payload.categoryId = offerForm.categoryId
      if (offerForm.targetType === 'item') payload.itemId = offerForm.itemId
    }
    if (offerForm.startsAt) payload.startsAt = new Date(offerForm.startsAt).toISOString()
    if (offerForm.endsAt) payload.endsAt = new Date(offerForm.endsAt).toISOString()

    try {
      setSavingOffer(true)
      setOffersError('')
      if (editingOfferId) {
        await updateRestaurantOffer(selectedRestaurant._id, editingOfferId, payload)
      } else {
        await createRestaurantOffer(selectedRestaurant._id, payload)
      }
      const list = await getRestaurantOffers(selectedRestaurant._id)
      setOffers(list)
      setShowOfferForm(false)
      setEditingOfferId('')
    } catch (err) {
      setOffersError(describeOwnerError(err, 'Failed to save offer.'))
    } finally {
      setSavingOffer(false)
    }
  }

  async function handleToggleOfferStatus(offer) {
    try {
      setOffersError('')
      const updated = await setRestaurantOfferStatus(
        selectedRestaurant._id,
        offer._id,
        !offer.isActive
      )
      setOffers((prev) =>
        prev.map((item) => (item._id === updated._id ? updated : item))
      )
    } catch (err) {
      setOffersError(describeOwnerError(err, 'Failed to update offer status.'))
    }
  }

  async function handleDeleteOffer(offerId) {
    if (!window.confirm('Delete this offer?')) return
    try {
      setOffersError('')
      await deleteRestaurantOffer(selectedRestaurant._id, offerId)
      setOffers((prev) => prev.filter((o) => o._id !== offerId))
    } catch (err) {
      setOffersError(describeOwnerError(err, 'Failed to delete offer.'))
    }
  }

  // Staff handlers
  async function handleAddStaff(e) {
    e.preventDefault()
    if (!newStaff.userId.trim()) {
      setStaffError('User ID is required.')
      return
    }
    try {
      setAddingStaff(true)
      setStaffError('')
      await addRestaurantStaff(selectedRestaurant._id, {
        userId: newStaff.userId.trim(),
        role: newStaff.role,
      })
      const list = await getRestaurantStaff(selectedRestaurant._id)
      setStaffMembers(list)
      setNewStaff({ userId: '', role: 'manager' })
    } catch (err) {
      setStaffError(describeOwnerError(err, 'Failed to add staff member.'))
    } finally {
      setAddingStaff(false)
    }
  }

  async function handleUpdateStaff(staff, updates) {
    try {
      setStaffBusyId(staff._id)
      setStaffError('')
      const updated = await updateRestaurantStaff(
        selectedRestaurant._id,
        staff._id,
        updates
      )
      setStaffMembers((prev) =>
        prev.map((item) => (item._id === updated._id ? updated : item))
      )
    } catch (err) {
      setStaffError(describeOwnerError(err, 'Failed to update staff member.'))
    } finally {
      setStaffBusyId('')
    }
  }

  async function handleRemoveStaff(staffId) {
    if (!window.confirm('Remove this staff member?')) return
    try {
      setStaffBusyId(staffId)
      setStaffError('')
      await removeRestaurantStaff(selectedRestaurant._id, staffId)
      setStaffMembers((prev) => prev.filter((item) => item._id !== staffId))
    } catch (err) {
      setStaffError(describeOwnerError(err, 'Failed to remove staff member.'))
    } finally {
      setStaffBusyId('')
    }
  }

  // Profile & Availability handlers
  async function handleSaveProfile(e) {
    e.preventDefault()
    try {
      setSavingProfile(true)
      setProfileError('')
      setProfileSuccess('')
      const updated = await updateRestaurantProfile(selectedRestaurant._id, {
        ...profileData,
        address: {
          ...profileData.address,
          city: 'New Nubaria City',
        },
      })
      setSelectedRestaurant(updated)
      syncProfileForm(updated)
      setProfileSuccess('Restaurant profile updated.')
    } catch (err) {
      setProfileError(describeOwnerError(err, 'Failed to update profile.'))
    } finally {
      setSavingProfile(false)
    }
  }

  async function handleToggleRestaurantAvailability() {
    if (!selectedRestaurant) return
    if (!selectedRestaurant.isOpen && isSuspended) {
      setProfileError('Suspended restaurants cannot be opened for orders.')
      return
    }
    try {
      setUpdatingAvailability(true)
      setProfileError('')
      const updated = await updateRestaurantAvailability(
        selectedRestaurant._id,
        !selectedRestaurant.isOpen
      )
      setSelectedRestaurant(updated)
    } catch (err) {
      setProfileError(describeOwnerError(err, 'Failed to update kitchen status.'))
    } finally {
      setUpdatingAvailability(false)
    }
  }

  const ownerDisplayName =
    [currentUser?.firstName, currentUser?.lastName].filter(Boolean).join(' ') ||
    'Restaurant Owner'
  const ownerRoleLabel = currentUser?.role
    ? currentUser.role.charAt(0).toUpperCase() + currentUser.role.slice(1)
    : 'Owner'
  const ownerInitials = getInitials(ownerDisplayName, 'RO')
  const restaurantInitials = getInitials(selectedRestaurant?.name, 'FT')

  return (
    <div className="owner-shell">
      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <button
          type="button"
          className="owner-sidebar-backdrop"
          aria-label="Close navigation"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Left Sidebar */}
      <aside className={`owner-sidebar ${sidebarOpen ? 'is-open' : ''}`}>
        <div className="owner-brand">
          <div className="owner-brand-badge" aria-hidden="true">
            🍴
          </div>
          <div>
            <strong>Fill the Tank</strong>
            <span>New Nubaria City</span>
          </div>
        </div>

        <nav className="owner-nav" aria-label="Owner dashboard sections">
          <button
            type="button"
            className={`owner-nav-item ${activeTab === 'overview' ? 'is-active' : ''}`}
            onClick={() => handleSelectTab('overview')}
          >
            <span>◔</span>
            <span>Overview &amp; Insights</span>
          </button>

          <button
            type="button"
            className={`owner-nav-item ${activeTab === 'orders' ? 'is-active' : ''}`}
            onClick={() => handleSelectTab('orders')}
          >
            <span>🧾</span>
            <span>Active Orders</span>
            <span className="owner-nav-badge">{activeQueueCount}</span>
          </button>

          <button
            type="button"
            className={`owner-nav-item ${activeTab === 'menu' ? 'is-active' : ''}`}
            onClick={() => handleSelectTab('menu')}
          >
            <span>✕</span>
            <span>Menu &amp; Categories</span>
          </button>

          <button
            type="button"
            className={`owner-nav-item ${activeTab === 'offers' ? 'is-active' : ''}`}
            onClick={() => handleSelectTab('offers')}
          >
            <span>🏷️</span>
            <span>Offers</span>
          </button>

          <button
            type="button"
            className={`owner-nav-item ${activeTab === 'staff' ? 'is-active' : ''}`}
            onClick={() => handleSelectTab('staff')}
          >
            <span>👥</span>
            <span>Staff</span>
          </button>

          <button
            type="button"
            className={`owner-nav-item ${activeTab === 'profile' ? 'is-active' : ''}`}
            onClick={() => handleSelectTab('profile')}
          >
            <span>🏪</span>
            <span>Restaurant Profile</span>
          </button>
        </nav>

        <div className="owner-sidebar-footer">
          <div className="owner-support-card">
            <span aria-hidden="true">🎧</span>
            <div>
              <strong>Fill the Tank Support</strong>
              <small>Merchant desk • 24/7</small>
            </div>
          </div>

          <div className="owner-logout-row">
            <button
              type="button"
              className="owner-logout-btn"
              onClick={handleLogout}
            >
              <span>↪</span>
              <span>Log Out</span>
            </button>
            <span className="owner-version">v1.4</span>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="owner-main-col">
        {/* Top Header */}
        <header className="owner-topbar">
          <div className="owner-topbar-left">
            <button
              type="button"
              className="owner-menu-toggle"
              aria-label="Open navigation"
              onClick={() => setSidebarOpen(true)}
            >
              ☰
            </button>

            <span className="owner-rest-avatar">{restaurantInitials}</span>
            <h1 className="owner-rest-title">
              {selectedRestaurant?.name || 'Merchant Dashboard'}
            </h1>

            {selectedRestaurant && (
              <span
                className={`owner-status-pill ${
                  isSuspended
                    ? 'is-suspended'
                    : selectedRestaurant.isOpen
                      ? 'is-open'
                      : 'is-closed'
                }`}
              >
                <span className="owner-status-dot" />
                {isSuspended
                  ? 'Suspended'
                  : selectedRestaurant.isOpen
                    ? 'Open'
                    : 'Closed'}
              </span>
            )}
          </div>

          <div className="owner-topbar-right">
            <div className="owner-live-pill">
              <span className="owner-live-dot" />
              <span>
                {ordersLoading || overviewLoading
                  ? 'Syncing...'
                  : `Live Sync • ${
                      lastSyncedAt ? formatRelativeTime(lastSyncedAt) || 'Just now' : 'Ready'
                    }`}
              </span>
            </div>

            {/* Notifications Bell */}
            <div className="owner-notif-wrap">
              <button
                type="button"
                className="owner-icon-btn"
                aria-label="Notifications"
                onClick={() => setNotifOpen((prev) => !prev)}
              >
                <span>🔔</span>
                {unreadCount > 0 && (
                  <span className="owner-notif-badge">{unreadCount}</span>
                )}
              </button>

              {notifOpen && (
                <div className="owner-popover owner-notif-popover">
                  <div className="owner-popover-head">
                    <strong>Notifications</strong>
                    <button
                      type="button"
                      className="owner-text-btn"
                      disabled={unreadCount === 0 || notifBusyId === 'all'}
                      onClick={handleMarkAllRead}
                    >
                      Mark all read
                    </button>
                  </div>

                  {notifLoading && <p className="owner-muted">Loading...</p>}
                  {notifError && (
                    <div className="owner-inline-error">
                      <span>{notifError}</span>
                      <button
                        type="button"
                        className="owner-text-btn"
                        onClick={loadNotifications}
                      >
                        Retry
                      </button>
                    </div>
                  )}
                  {!notifLoading && !notifError && notifications.length === 0 && (
                    <p className="owner-muted">No notifications yet.</p>
                  )}
                  {!notifLoading && notifications.length > 0 && (
                    <ul className="owner-notif-list">
                      {notifications.map((n) => {
                        const id = n._id || n.id
                        const read = isNotificationRead(n)
                        return (
                          <li
                            key={id}
                            className={`owner-notif-item ${read ? '' : 'is-unread'}`}
                          >
                            <div>
                              <strong>{n.title || n.subject || 'Update'}</strong>
                              <p>{n.message || n.body || n.text || ''}</p>
                            </div>
                            {!read && (
                              <button
                                type="button"
                                className="owner-text-btn"
                                disabled={notifBusyId === id}
                                onClick={() => handleMarkNotificationRead(n)}
                              >
                                Read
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

            {/* User Avatar Menu */}
            <div className="owner-user-wrap">
              <button
                type="button"
                className="owner-user-pill"
                onClick={() => setUserMenuOpen((prev) => !prev)}
              >
                <span className="owner-user-avatar">{ownerInitials}</span>
                <span className="owner-user-meta">
                  <strong>{ownerDisplayName}</strong>
                  <small>{ownerRoleLabel}</small>
                </span>
                <span className="owner-caret">▾</span>
              </button>

              {userMenuOpen && (
                <div className="owner-popover owner-user-popover">
                  <button
                    type="button"
                    onClick={() => {
                      setUserMenuOpen(false)
                      handleSelectTab('profile')
                    }}
                  >
                    Restaurant Profile
                  </button>
                  <button type="button" onClick={handleLogout}>
                    Log Out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Workspace */}
        <main className="owner-workspace">
          {loading && (
            <div className="owner-card owner-state-box">
              <p>Loading your restaurant dashboard...</p>
            </div>
          )}

          {!loading && error && (
            <div className="owner-card owner-state-box">
              <p className="owner-error-text">{error}</p>
              {isAuthError && (
                <button
                  type="button"
                  className="owner-btn owner-btn-primary"
                  onClick={() => navigate('/signin')}
                >
                  Sign In
                </button>
              )}
            </div>
          )}

          {!loading && !error && !selectedRestaurant && (
            <div className="owner-card owner-state-box">
              <h2>No restaurants found</h2>
              <p className="owner-muted">
                Your account does not have an active restaurant assigned yet.
              </p>
            </div>
          )}

          {!loading && !error && selectedRestaurant && (
            <>
              {/* OVERVIEW & INSIGHTS */}
              {activeTab === 'overview' && (
                <div className="owner-stack">
                  {overviewError && (
                    <div className="owner-alert-error">{overviewError}</div>
                  )}

                  <section className="owner-kpi-grid">
                    <article className="owner-kpi-card">
                      <span className="owner-kpi-label">
                        {revenueDisplay?.label || 'REVENUE'}
                      </span>
                      <strong className="owner-kpi-value">
                        {overviewLoading
                          ? '...'
                          : revenueDisplay?.formatted || '—'}
                      </strong>
                      <small className="owner-kpi-note">
                        {revenueDisplay?.note || 'No revenue data returned'}
                      </small>
                    </article>

                    <article className="owner-kpi-card">
                      <span className="owner-kpi-label">ACTIVE QUEUE</span>
                      <strong className="owner-kpi-value owner-kpi-maroon">
                        {overviewLoading ? '...' : activeQueueCount}
                      </strong>
                      <small className="owner-kpi-note">
                        Pending, accepted, preparing &amp; ready
                      </small>
                    </article>

                    <article className="owner-kpi-card">
                      <span className="owner-kpi-label">AVAILABLE MENU</span>
                      <strong className="owner-kpi-value">
                        {availableItemsCount} / {menuItems.length}
                      </strong>
                      <small className="owner-kpi-note">
                        {menuItems.length - availableItemsCount} marked Sold Out
                      </small>
                    </article>

                    <article className="owner-kpi-card">
                      <span className="owner-kpi-label">TOP SELLING ITEM</span>
                      <strong className="owner-kpi-value owner-kpi-sm">
                        {insightsLoading
                          ? '...'
                          : topSellingItem?.name ||
                            topSellingItem?.itemName ||
                            'No sales yet'}
                      </strong>
                      <small className="owner-kpi-note">
                        {topSellingItem?.quantitySold !== undefined
                          ? `${topSellingItem.quantitySold} units ordered`
                          : topSellingItem?.totalQuantity !== undefined
                            ? `${topSellingItem.totalQuantity} units ordered`
                            : 'Based on selected range'}
                      </small>
                    </article>
                  </section>

                  <section className="owner-card">
                    <div className="owner-card-head">
                      <div>
                        <h2>Performance Insights</h2>
                        <p>Top-selling items and revenue breakdown</p>
                      </div>

                      <form
                        className="owner-inline-filters"
                        onSubmit={handleApplyInsights}
                      >
                        <input
                          type="date"
                          aria-label="From date"
                          value={insightFilters.from}
                          onChange={(e) =>
                            setInsightFilters((p) => ({ ...p, from: e.target.value }))
                          }
                        />
                        <input
                          type="date"
                          aria-label="To date"
                          value={insightFilters.to}
                          onChange={(e) =>
                            setInsightFilters((p) => ({ ...p, to: e.target.value }))
                          }
                        />
                        <input
                          type="number"
                          min="1"
                          max="20"
                          aria-label="Top items limit"
                          value={insightFilters.limit}
                          onChange={(e) =>
                            setInsightFilters((p) => ({
                              ...p,
                              limit: e.target.value,
                            }))
                          }
                        />
                        <button type="submit" className="owner-btn owner-btn-primary">
                          Apply
                        </button>
                      </form>
                    </div>

                    {insightsError && (
                      <p className="owner-error-text">{insightsError}</p>
                    )}

                    {insightsLoading ? (
                      <p className="owner-muted">Loading insights...</p>
                    ) : topItemsList.length === 0 ? (
                      <p className="owner-muted">
                        No insights available for this period.
                      </p>
                    ) : (
                      <div className="owner-list">
                        {topItemsList.map((item, idx) => (
                          <div
                            className="owner-list-row"
                            key={item.itemId || item._id || idx}
                          >
                            <div className="owner-row-left">
                              <span className="owner-row-pill">#{idx + 1}</span>
                              <div>
                                <strong>{item.name || item.itemName}</strong>
                                <p>
                                  {item.quantitySold ?? item.totalQuantity ?? 0}{' '}
                                  sold
                                </p>
                              </div>
                            </div>
                            <strong className="owner-price-text">
                              {item.revenueCents !== undefined
                                ? `${formatCents(item.revenueCents)} EGP`
                                : item.totalCents !== undefined
                                  ? `${formatCents(item.totalCents)} EGP`
                                  : '—'}
                            </strong>
                          </div>
                        ))}
                      </div>
                    )}
                  </section>
                </div>
              )}

              {/* ACTIVE ORDERS */}
              {activeTab === 'orders' && (
                <section className="owner-card">
                  <div className="owner-card-head">
                    <div className="owner-title-with-badge">
                      <h2>Active Orders Queue</h2>
                      <span className="owner-soft-badge">
                        {orderPagination.total} Matching
                      </span>
                    </div>

                    <div className="owner-filter-pills">
                      {ORDER_STATUS_TABS.map((tab) => (
                        <button
                          key={tab.key || 'all'}
                          type="button"
                          className={`owner-pill-btn ${
                            orderFilters.status === tab.key ? 'is-active' : ''
                          }`}
                          onClick={() =>
                            setOrderFilters((prev) => ({
                              ...prev,
                              status: tab.key,
                              page: 1,
                            }))
                          }
                        >
                          {tab.label}
                        </button>
                      ))}

                      <select
                        aria-label="Issue filter"
                        className="owner-select-sm"
                        value={orderFilters.issue}
                        onChange={(e) =>
                          setOrderFilters((prev) => ({
                            ...prev,
                            issue: e.target.value,
                            page: 1,
                          }))
                        }
                      >
                        <option value="">All Issues</option>
                        <option value="true">Issues Only</option>
                        <option value="false">No Issues</option>
                      </select>
                    </div>
                  </div>

                  {ordersError && (
                    <div className="owner-alert-error">{ordersError}</div>
                  )}

                  {ordersLoading && orders.length === 0 ? (
                    <p className="owner-muted">Loading orders...</p>
                  ) : orders.length === 0 ? (
                    <p className="owner-muted">
                      No orders match the current filters.
                    </p>
                  ) : (
                    <div className="owner-list">
                      {orders.map((order) => {
                        const shortCode = `#${String(order._id || '')
                          .slice(-4)
                          .toUpperCase()}`
                        const transitions = ORDER_TRANSITIONS[order.status] || []
                        const orderRef = order.orderNumber || order._id

                        return (
                          <div className="owner-order-row" key={order._id}>
                            <div className="owner-order-left">
                              <span className="owner-order-code">
                                {shortCode}
                              </span>
                              <div>
                                <div className="owner-order-meta-top">
                                  <strong>{orderRef}</strong>
                                  <span
                                    className={`owner-order-status is-${order.status}`}
                                  >
                                    {order.status}
                                  </span>
                                  <span className="owner-order-time">
                                    • {formatRelativeTime(order.createdAt)}
                                  </span>
                                </div>

                                <p className="owner-order-items">
                                  {(order.items || [])
                                    .map((i) => `${i.quantity}x ${i.name}`)
                                    .join(', ')}
                                </p>

                                <div className="owner-order-sub">
                                  <strong>
                                    {formatCents(order.totals?.totalCents)} EGP
                                  </strong>
                                  <span> • Cash on Hand-off</span>
                                </div>
                              </div>
                            </div>

                            <div className="owner-order-actions">
                              {transitions.map((action) => (
                                <button
                                  key={action.status}
                                  type="button"
                                  disabled={updatingOrderId === order._id}
                                  className={`owner-btn ${
                                    action.tone === 'primary'
                                      ? 'owner-btn-primary'
                                      : action.tone === 'outline'
                                        ? 'owner-btn-outline'
                                        : 'owner-btn-secondary'
                                  }`}
                                  onClick={() =>
                                    handleUpdateOrderStatus(
                                      order._id,
                                      action.status
                                    )
                                  }
                                >
                                  {action.label}
                                </button>
                              ))}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}

                  {/* Pagination Footer using pagination.total */}
                  <div className="owner-pagination-bar">
                    <span className="owner-muted">
                      Showing {orders.length} of {orderPagination.total} orders
                    </span>

                    <div className="owner-page-controls">
                      <button
                        type="button"
                        className="owner-page-btn"
                        disabled={orderPagination.page <= 1 || ordersLoading}
                        onClick={() =>
                          setOrderFilters((p) => ({
                            ...p,
                            page: Math.max(1, p.page - 1),
                          }))
                        }
                      >
                        Previous
                      </button>

                      <span className="owner-page-indicator">
                        Page {orderPagination.page} of {totalOrderPages}
                      </span>

                      <button
                        type="button"
                        className="owner-page-btn"
                        disabled={
                          orderPagination.page >= totalOrderPages || ordersLoading
                        }
                        onClick={() =>
                          setOrderFilters((p) => ({
                            ...p,
                            page: Math.min(totalOrderPages, p.page + 1),
                          }))
                        }
                      >
                        Next
                      </button>
                    </div>
                  </div>
                </section>
              )}

              {/* MENU & CATEGORIES */}
              {activeTab === 'menu' && (
                <section className="owner-card">
                  <div className="owner-card-head">
                    <div>
                      <h2>Menu &amp; Categories</h2>
                      <p>{menuItems.length} items</p>
                    </div>

                    <div className="owner-head-actions">
                      <button
                        type="button"
                        className="owner-btn owner-btn-secondary"
                        onClick={() => {
                          setMenuError('')
                          setShowAddCategory((p) => !p)
                        }}
                      >
                        + Add Category
                      </button>

                      <button
                        type="button"
                        className="owner-btn owner-btn-primary"
                        onClick={() => {
                          setMenuError('')
                          setShowAddItem((p) => !p)
                        }}
                      >
                        + Add Item
                      </button>
                    </div>
                  </div>

                  {menuError && (
                    <div className="owner-alert-error">{menuError}</div>
                  )}

                  {/* Category Filter Pills */}
                  <div className="owner-filter-pills owner-mb-md">
                    <button
                      type="button"
                      className={`owner-pill-btn ${
                        menuCategoryFilter === 'all' ? 'is-active' : ''
                      }`}
                      onClick={() => setMenuCategoryFilter('all')}
                    >
                      All Categories
                    </button>

                    {menuCategories.map((cat) => (
                      <div key={cat._id} className="owner-cat-chip-group">
                        <button
                          type="button"
                          className={`owner-pill-btn ${
                            menuCategoryFilter === cat._id ? 'is-active' : ''
                          }`}
                          onClick={() => setMenuCategoryFilter(cat._id)}
                        >
                          {cat.name}
                        </button>
                        <button
                          type="button"
                          className="owner-chip-action"
                          title="Edit category"
                          onClick={() => setEditingCategory(cat)}
                        >
                          ✎
                        </button>
                        <button
                          type="button"
                          className="owner-chip-action"
                          title="Delete category"
                          onClick={() => handleDeleteCategory(cat._id)}
                        >
                          🗑
                        </button>
                      </div>
                    ))}

                    <button
                      type="button"
                      className={`owner-pill-btn ${
                        menuCategoryFilter === 'combos' ? 'is-active' : ''
                      }`}
                      onClick={() => setMenuCategoryFilter('combos')}
                    >
                      Combos
                    </button>
                  </div>

                  {/* Add Category Form */}
                  {showAddCategory && (
                    <form className="owner-subform" onSubmit={handleAddCategory}>
                      <h3>Add Category</h3>
                      <div className="owner-form-grid">
                        <div>
                          <label>Category Name *</label>
                          <input
                            value={newCategory.name}
                            onChange={(e) =>
                              setNewCategory((p) => ({ ...p, name: e.target.value }))
                            }
                            required
                          />
                        </div>
                        <div>
                          <label>Sort Order</label>
                          <input
                            type="number"
                            value={newCategory.sortOrder}
                            onChange={(e) =>
                              setNewCategory((p) => ({
                                ...p,
                                sortOrder: e.target.value,
                              }))
                            }
                          />
                        </div>
                      </div>
                      <label>Description</label>
                      <textarea
                        value={newCategory.description}
                        onChange={(e) =>
                          setNewCategory((p) => ({
                            ...p,
                            description: e.target.value,
                          }))
                        }
                      />
                      <div className="owner-form-actions">
                        <button
                          type="button"
                          className="owner-btn owner-btn-secondary"
                          onClick={() => setShowAddCategory(false)}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="owner-btn owner-btn-primary"
                          disabled={addingCategory}
                        >
                          {addingCategory ? 'Saving...' : 'Save Category'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Edit Category Form */}
                  {editingCategory && (
                    <form className="owner-subform" onSubmit={handleEditCategory}>
                      <h3>Edit Category</h3>
                      <label>Category Name *</label>
                      <input
                        value={editingCategory.name}
                        onChange={(e) =>
                          setEditingCategory((p) => ({ ...p, name: e.target.value }))
                        }
                        required
                      />
                      <label>Description</label>
                      <textarea
                        value={editingCategory.description || ''}
                        onChange={(e) =>
                          setEditingCategory((p) => ({
                            ...p,
                            description: e.target.value,
                          }))
                        }
                      />
                      <div className="owner-form-actions">
                        <button
                          type="button"
                          className="owner-btn owner-btn-secondary"
                          onClick={() => setEditingCategory(null)}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="owner-btn owner-btn-primary"
                          disabled={savingCategory}
                        >
                          {savingCategory ? 'Saving...' : 'Update Category'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Add Item Form */}
                  {showAddItem && (
                    <form className="owner-subform" onSubmit={handleAddMenuItem}>
                      <h3>Add Menu Item</h3>
                      <div className="owner-form-grid">
                        <div>
                          <label>Item Type *</label>
                          <select
                            value={newItem.type}
                            onChange={(e) =>
                              setNewItem((p) => ({ ...p, type: e.target.value }))
                            }
                          >
                            <option value="regular">Regular Item</option>
                            <option value="combo">Combo Meal</option>
                          </select>
                        </div>
                        <div>
                          <label>Category *</label>
                          <select
                            value={newItem.categoryId}
                            onChange={(e) =>
                              setNewItem((p) => ({
                                ...p,
                                categoryId: e.target.value,
                              }))
                            }
                            required
                          >
                            <option value="">Select category</option>
                            {menuCategories.map((c) => (
                              <option key={c._id} value={c._id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div>
                          <label>Item Name *</label>
                          <input
                            value={newItem.name}
                            onChange={(e) =>
                              setNewItem((p) => ({ ...p, name: e.target.value }))
                            }
                            required
                          />
                        </div>
                        <div>
                          <label>Price (EGP) *</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={newItem.price}
                            onChange={(e) =>
                              setNewItem((p) => ({ ...p, price: e.target.value }))
                            }
                            required
                          />
                        </div>
                      </div>

                      <label>Description</label>
                      <textarea
                        value={newItem.description}
                        onChange={(e) =>
                          setNewItem((p) => ({
                            ...p,
                            description: e.target.value,
                          }))
                        }
                      />

                      {newItem.type === 'combo' && (
                        <div className="owner-combo-builder">
                          <div className="owner-combo-head">
                            <strong>Combo Components (2–20 distinct items)</strong>
                            <button
                              type="button"
                              className="owner-text-btn"
                              onClick={() =>
                                setNewItem((p) => ({
                                  ...p,
                                  comboComponents: [
                                    ...p.comboComponents,
                                    { itemId: '', quantity: 1 },
                                  ],
                                }))
                              }
                            >
                              + Add Component
                            </button>
                          </div>

                          {newItem.comboComponents.map((comp, idx) => (
                            <div className="owner-combo-row" key={idx}>
                              <select
                                value={comp.itemId}
                                onChange={(e) =>
                                  setNewItem((p) => ({
                                    ...p,
                                    comboComponents: p.comboComponents.map(
                                      (c, i) =>
                                        i === idx
                                          ? { ...c, itemId: e.target.value }
                                          : c
                                    ),
                                  }))
                                }
                              >
                                <option value="">Select regular item</option>
                                {regularMenuItems.map((ri) => (
                                  <option key={ri._id} value={ri._id}>
                                    {ri.name}
                                  </option>
                                ))}
                              </select>

                              <input
                                type="number"
                                min="1"
                                value={comp.quantity}
                                onChange={(e) =>
                                  setNewItem((p) => ({
                                    ...p,
                                    comboComponents: p.comboComponents.map(
                                      (c, i) =>
                                        i === idx
                                          ? { ...c, quantity: e.target.value }
                                          : c
                                    ),
                                  }))
                                }
                              />

                              {newItem.comboComponents.length > 2 && (
                                <button
                                  type="button"
                                  className="owner-text-btn"
                                  onClick={() =>
                                    setNewItem((p) => ({
                                      ...p,
                                      comboComponents: p.comboComponents.filter(
                                        (_, i) => i !== idx
                                      ),
                                    }))
                                  }
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="owner-form-actions">
                        <button
                          type="button"
                          className="owner-btn owner-btn-secondary"
                          onClick={() => setShowAddItem(false)}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="owner-btn owner-btn-primary"
                          disabled={addingItem}
                        >
                          {addingItem ? 'Saving...' : 'Save Item'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Edit Item Form */}
                  {editingItem && (
                    <form className="owner-subform" onSubmit={handleEditMenuItem}>
                      <h3>Edit Menu Item</h3>
                      <div className="owner-form-grid">
                        <div>
                          <label>Item Name *</label>
                          <input
                            value={editingItem.name}
                            onChange={(e) =>
                              setEditingItem((p) => ({
                                ...p,
                                name: e.target.value,
                              }))
                            }
                            required
                          />
                        </div>
                        <div>
                          <label>Price (EGP) *</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={editingItem.price}
                            onChange={(e) =>
                              setEditingItem((p) => ({
                                ...p,
                                price: e.target.value,
                              }))
                            }
                            required
                          />
                        </div>
                      </div>
                      <label>Description</label>
                      <textarea
                        value={editingItem.description || ''}
                        onChange={(e) =>
                          setEditingItem((p) => ({
                            ...p,
                            description: e.target.value,
                          }))
                        }
                      />
                      <div className="owner-form-actions">
                        <button
                          type="button"
                          className="owner-btn owner-btn-secondary"
                          onClick={() => setEditingItem(null)}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="owner-btn owner-btn-primary"
                          disabled={savingEdit}
                        >
                          {savingEdit ? 'Saving...' : 'Save Changes'}
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Menu Items List */}
                  {menuLoading ? (
                    <p className="owner-muted">Loading menu...</p>
                  ) : filteredMenuItems.length === 0 ? (
                    <p className="owner-muted">No menu items found.</p>
                  ) : (
                    <div className="owner-list">
                      {filteredMenuItems.map((item) => {
                        const category = menuCategories.find(
                          (c) => c._id === item.categoryId
                        )
                        return (
                          <div className="owner-menu-row" key={item._id}>
                            <div className="owner-row-left">
                              <span className="owner-item-avatar">
                                {getInitials(item.name, 'MI')}
                              </span>
                              <div>
                                <div className="owner-menu-title-row">
                                  <strong>{item.name}</strong>
                                  <span className="owner-cat-tag">
                                    {category?.name || 'Uncategorized'}
                                  </span>
                                  {item.type === 'combo' && (
                                    <span className="owner-combo-tag">Combo</span>
                                  )}
                                </div>
                                <p className="owner-muted">
                                  {item.description || 'No description'}
                                </p>
                              </div>
                            </div>

                            <div className="owner-menu-right">
                              <strong className="owner-price-text">
                                {Number(item.price || 0).toFixed(2)} EGP
                              </strong>

                              <button
                                type="button"
                                className={`owner-switch ${
                                  item.isAvailable ? 'is-on' : ''
                                }`}
                                role="switch"
                                aria-checked={Boolean(item.isAvailable)}
                                onClick={() => handleToggleItemAvailability(item)}
                              >
                                <span className="owner-switch-knob" />
                              </button>
                              <span className="owner-switch-label">
                                {item.isAvailable ? 'Available' : 'Sold Out'}
                              </span>

                              <button
                                type="button"
                                className="owner-icon-action"
                                title="Edit item"
                                onClick={() =>
                                  setEditingItem({
                                    ...item,
                                    price: item.price,
                                    prepTimeMinutes: item.prepTimeMinutes || '',
                                  })
                                }
                              >
                                ✎
                              </button>
                              <button
                                type="button"
                                className="owner-icon-action is-danger"
                                title="Delete item"
                                onClick={() => handleDeleteMenuItem(item._id)}
                              >
                                🗑
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* OFFERS */}
              {activeTab === 'offers' && (
                <section className="owner-card">
                  <div className="owner-card-head">
                    <div>
                      <h2>Offers &amp; Promotions</h2>
                      <p>Create item, category, or restaurant-wide discounts</p>
                    </div>
                    <button
                      type="button"
                      className="owner-btn owner-btn-primary"
                      onClick={startNewOffer}
                    >
                      + Create Offer
                    </button>
                  </div>

                  {offersError && (
                    <div className="owner-alert-error">{offersError}</div>
                  )}

                  {showOfferForm && (
                    <form className="owner-subform" onSubmit={handleSaveOffer}>
                      <h3>{editingOfferId ? 'Edit Offer' : 'New Offer'}</h3>
                      <div className="owner-form-grid">
                        <div>
                          <label>Title *</label>
                          <input
                            value={offerForm.title}
                            onChange={(e) =>
                              setOfferForm((p) => ({ ...p, title: e.target.value }))
                            }
                            required
                          />
                        </div>

                        {!editingOfferId && (
                          <div>
                            <label>Target Type *</label>
                            <select
                              value={offerForm.targetType}
                              onChange={(e) =>
                                setOfferForm((p) => ({
                                  ...p,
                                  targetType: e.target.value,
                                }))
                              }
                            >
                              <option value="restaurant">Restaurant</option>
                              <option value="category">Category</option>
                              <option value="item">Menu Item</option>
                            </select>
                          </div>
                        )}

                        {!editingOfferId && offerForm.targetType === 'category' && (
                          <div>
                            <label>Category *</label>
                            <select
                              value={offerForm.categoryId}
                              onChange={(e) =>
                                setOfferForm((p) => ({
                                  ...p,
                                  categoryId: e.target.value,
                                }))
                              }
                              required
                            >
                              <option value="">Select category</option>
                              {menuCategories.map((c) => (
                                <option key={c._id} value={c._id}>
                                  {c.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        {!editingOfferId && offerForm.targetType === 'item' && (
                          <div>
                            <label>Menu Item *</label>
                            <select
                              value={offerForm.itemId}
                              onChange={(e) =>
                                setOfferForm((p) => ({
                                  ...p,
                                  itemId: e.target.value,
                                }))
                              }
                              required
                            >
                              <option value="">Select item</option>
                              {menuItems.map((i) => (
                                <option key={i._id} value={i._id}>
                                  {i.name}
                                </option>
                              ))}
                            </select>
                          </div>
                        )}

                        <div>
                          <label>Discount Type *</label>
                          <select
                            value={offerForm.discountType}
                            onChange={(e) =>
                              setOfferForm((p) => ({
                                ...p,
                                discountType: e.target.value,
                              }))
                            }
                          >
                            <option value="percentage">Percentage (%)</option>
                            <option value="fixed">Fixed Amount (EGP)</option>
                          </select>
                        </div>

                        <div>
                          <label>
                            Discount Value (
                            {offerForm.discountType === 'percentage' ? '%' : 'EGP'}) *
                          </label>
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            value={offerForm.discountValue}
                            onChange={(e) =>
                              setOfferForm((p) => ({
                                ...p,
                                discountValue: e.target.value,
                              }))
                            }
                            required
                          />
                        </div>

                        <div>
                          <label>Starts At</label>
                          <input
                            type="datetime-local"
                            value={offerForm.startsAt}
                            onChange={(e) =>
                              setOfferForm((p) => ({ ...p, startsAt: e.target.value }))
                            }
                          />
                        </div>

                        <div>
                          <label>Ends At</label>
                          <input
                            type="datetime-local"
                            value={offerForm.endsAt}
                            onChange={(e) =>
                              setOfferForm((p) => ({ ...p, endsAt: e.target.value }))
                            }
                          />
                        </div>
                      </div>

                      <label>Description</label>
                      <textarea
                        value={offerForm.description}
                        onChange={(e) =>
                          setOfferForm((p) => ({
                            ...p,
                            description: e.target.value,
                          }))
                        }
                      />

                      <div className="owner-form-actions">
                        <button
                          type="button"
                          className="owner-btn owner-btn-secondary"
                          onClick={() => setShowOfferForm(false)}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="owner-btn owner-btn-primary"
                          disabled={savingOffer}
                        >
                          {savingOffer ? 'Saving...' : 'Save Offer'}
                        </button>
                      </div>
                    </form>
                  )}

                  {offersLoading ? (
                    <p className="owner-muted">Loading offers...</p>
                  ) : offers.length === 0 ? (
                    <p className="owner-muted">No offers created yet.</p>
                  ) : (
                    <div className="owner-list">
                      {offers.map((offer) => (
                        <div className="owner-list-row" key={offer._id}>
                          <div>
                            <div className="owner-menu-title-row">
                              <strong>{offer.title}</strong>
                              <span className="owner-cat-tag">
                                {offer.targetType}
                              </span>
                            </div>
                            <p className="owner-muted">
                              {offer.discountType === 'percentage'
                                ? `${offer.discountValue}% off`
                                : `${Number(offer.discountValue || 0).toFixed(2)} EGP off`}
                              {offer.description ? ` • ${offer.description}` : ''}
                            </p>
                          </div>

                          <div className="owner-menu-right">
                            <button
                              type="button"
                              className={`owner-switch ${
                                offer.isActive ? 'is-on' : ''
                              }`}
                              role="switch"
                              aria-checked={Boolean(offer.isActive)}
                              onClick={() => handleToggleOfferStatus(offer)}
                            >
                              <span className="owner-switch-knob" />
                            </button>
                            <span className="owner-switch-label">
                              {offer.isActive ? 'Active' : 'Paused'}
                            </span>
                            <button
                              type="button"
                              className="owner-icon-action"
                              onClick={() => startEditOffer(offer)}
                            >
                              ✎
                            </button>
                            <button
                              type="button"
                              className="owner-icon-action is-danger"
                              onClick={() => handleDeleteOffer(offer._id)}
                            >
                              🗑
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* STAFF */}
              {activeTab === 'staff' && (
                <section className="owner-card">
                  <div className="owner-card-head">
                    <div>
                      <h2>Staff &amp; Roles</h2>
                      <p>Assign managers, cashiers, and kitchen staff</p>
                    </div>
                  </div>

                  {staffError && (
                    <div className="owner-alert-error">{staffError}</div>
                  )}

                  <form className="owner-subform" onSubmit={handleAddStaff}>
                    <div className="owner-form-grid">
                      <div>
                        <label>User ID *</label>
                        <input
                          placeholder="Paste staff user ID"
                          value={newStaff.userId}
                          onChange={(e) =>
                            setNewStaff((p) => ({ ...p, userId: e.target.value }))
                          }
                          required
                        />
                      </div>
                      <div>
                        <label>Role *</label>
                        <select
                          value={newStaff.role}
                          onChange={(e) =>
                            setNewStaff((p) => ({ ...p, role: e.target.value }))
                          }
                        >
                          <option value="manager">Manager</option>
                          <option value="cashier">Cashier</option>
                          <option value="kitchen">Kitchen</option>
                        </select>
                      </div>
                    </div>
                    <div className="owner-form-actions">
                      <button
                        type="submit"
                        className="owner-btn owner-btn-primary"
                        disabled={addingStaff}
                      >
                        {addingStaff ? 'Adding...' : '+ Add Staff Member'}
                      </button>
                    </div>
                  </form>

                  {staffLoading ? (
                    <p className="owner-muted">Loading staff...</p>
                  ) : staffMembers.length === 0 ? (
                    <p className="owner-muted">No staff members assigned yet.</p>
                  ) : (
                    <div className="owner-list">
                      {staffMembers.map((member) => {
                        const memberName =
                          member.user?.firstName || member.user?.lastName
                            ? `${member.user?.firstName || ''} ${member.user?.lastName || ''}`.trim()
                            : member.userId
                        return (
                          <div className="owner-list-row" key={member._id}>
                            <div className="owner-row-left">
                              <span className="owner-item-avatar">
                                {getInitials(memberName, 'ST')}
                              </span>
                              <div>
                                <strong>{memberName}</strong>
                                <p className="owner-muted">
                                  {member.user?.email || `ID: ${member.userId}`}
                                </p>
                              </div>
                            </div>

                            <div className="owner-menu-right">
                              <select
                                className="owner-select-sm"
                                value={member.role}
                                disabled={staffBusyId === member._id}
                                onChange={(e) =>
                                  handleUpdateStaff(member, {
                                    role: e.target.value,
                                  })
                                }
                              >
                                <option value="manager">Manager</option>
                                <option value="cashier">Cashier</option>
                                <option value="kitchen">Kitchen</option>
                              </select>

                              <button
                                type="button"
                                className={`owner-switch ${
                                  member.isActive ? 'is-on' : ''
                                }`}
                                role="switch"
                                aria-checked={Boolean(member.isActive)}
                                disabled={staffBusyId === member._id}
                                onClick={() =>
                                  handleUpdateStaff(member, {
                                    isActive: !member.isActive,
                                  })
                                }
                              >
                                <span className="owner-switch-knob" />
                              </button>

                              <button
                                type="button"
                                className="owner-icon-action is-danger"
                                disabled={staffBusyId === member._id}
                                onClick={() => handleRemoveStaff(member._id)}
                              >
                                🗑
                              </button>
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </section>
              )}

              {/* RESTAURANT PROFILE */}
              {activeTab === 'profile' && (
                <section className="owner-card">
                  <div className="owner-card-head">
                    <h2>Restaurant Profile</h2>

                    <div className="owner-kitchen-toggle">
                      <span>Kitchen Status</span>
                      <button
                        type="button"
                        className={`owner-switch ${
                          selectedRestaurant.isOpen ? 'is-on' : ''
                        }`}
                        role="switch"
                        aria-checked={Boolean(selectedRestaurant.isOpen)}
                        disabled={
                          updatingAvailability ||
                          (!selectedRestaurant.isOpen && isSuspended)
                        }
                        onClick={handleToggleRestaurantAvailability}
                      >
                        <span className="owner-switch-knob" />
                      </button>
                      <span className="owner-kitchen-label">
                        {isSuspended
                          ? 'Suspended'
                          : selectedRestaurant.isOpen
                            ? 'Open'
                            : 'Closed'}
                      </span>
                    </div>
                  </div>

                  {isSuspended && (
                    <div className="owner-alert-error">
                      This restaurant is currently suspended by platform
                      administration and cannot be opened.
                    </div>
                  )}
                  {profileError && (
                    <div className="owner-alert-error">{profileError}</div>
                  )}
                  {profileSuccess && (
                    <div className="owner-alert-success">{profileSuccess}</div>
                  )}

                  <form className="owner-profile-form" onSubmit={handleSaveProfile}>
                    <div className="owner-form-grid">
                      <div>
                        <label>Restaurant Name *</label>
                        <input
                          value={profileData.name}
                          onChange={(e) =>
                            setProfileData((p) => ({
                              ...p,
                              name: e.target.value,
                            }))
                          }
                          required
                        />
                      </div>

                      <div>
                        <label>Contact Phone *</label>
                        <input
                          value={profileData.contactPhone}
                          onChange={(e) =>
                            setProfileData((p) => ({
                              ...p,
                              contactPhone: e.target.value,
                            }))
                          }
                          required
                        />
                      </div>
                    </div>

                    <label>Description</label>
                    <textarea
                      value={profileData.description}
                      onChange={(e) =>
                        setProfileData((p) => ({
                          ...p,
                          description: e.target.value,
                        }))
                      }
                    />

                    <div className="owner-form-grid">
                      <div>
                        <label>City</label>
                        <input value="New Nubaria City" readOnly />
                      </div>

                      <div>
                        <label>District *</label>
                        <input
                          value={profileData.address.district}
                          onChange={(e) =>
                            setProfileData((p) => ({
                              ...p,
                              address: { ...p.address, district: e.target.value },
                            }))
                          }
                          required
                        />
                      </div>

                      <div>
                        <label>Street *</label>
                        <input
                          value={profileData.address.street}
                          onChange={(e) =>
                            setProfileData((p) => ({
                              ...p,
                              address: { ...p.address, street: e.target.value },
                            }))
                          }
                          required
                        />
                      </div>

                      <div>
                        <label>Building</label>
                        <input
                          value={profileData.address.building}
                          onChange={(e) =>
                            setProfileData((p) => ({
                              ...p,
                              address: { ...p.address, building: e.target.value },
                            }))
                          }
                        />
                      </div>
                    </div>

                    <label>Landmark</label>
                    <input
                      value={profileData.address.landmark}
                      onChange={(e) =>
                        setProfileData((p) => ({
                          ...p,
                          address: { ...p.address, landmark: e.target.value },
                        }))
                      }
                    />

                    <div className="owner-form-actions">
                      <button
                        type="submit"
                        className="owner-btn owner-btn-primary"
                        disabled={savingProfile}
                      >
                        {savingProfile ? 'Saving...' : 'Save Profile'}
                      </button>
                    </div>
                  </form>
                </section>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  )
}

export default RestaurantOwnerDashboard
