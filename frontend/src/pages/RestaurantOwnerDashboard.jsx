import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { logout } from '../services/authService'
import {
  getMyRestaurants,
  getRestaurantOrders,
  updateOrderStatus,
  getRestaurantMenuItems,
  getRestaurantMenuCategories,
  createRestaurantMenuItem,
  createRestaurantMenuCategory,
  updateMenuItemAvailability,
  updateRestaurantMenuItem,
  deleteRestaurantMenuItem,
  updateRestaurantMenuCategory,
 deleteRestaurantMenuCategory,
 updateRestaurantProfile,
updateRestaurantAvailability,
} from '../services/restaurantService'
import './RestaurantOwnerDashboard.css'

function RestaurantOwnerDashboard() {
const navigate = useNavigate()
const [restaurants, setRestaurants] = useState([])
const [selectedRestaurant, setSelectedRestaurant] = useState(null)
const [loading, setLoading] = useState(true)
const [error, setError] = useState('')
const [orders, setOrders] = useState([])
const [ordersLoading, setOrdersLoading] = useState(false)
const [ordersError, setOrdersError] = useState('')
const [menuItems, setMenuItems] = useState([])
const [menuCategories, setMenuCategories] = useState([])
const [menuLoading, setMenuLoading] = useState(false)
const [menuError, setMenuError] = useState('')
const [showAddItem, setShowAddItem] = useState(false)

const [showAddCategory, setShowAddCategory] = useState(false)
const [newCategory, setNewCategory] = useState({
  name: '',
  description: '',
})
const [addingCategory, setAddingCategory] = useState(false)

const [newItem, setNewItem] = useState({
  name: '',
  description: '',
  categoryId: '',
  price: '',
  prepTimeMinutes: '',
})

const [addingItem, setAddingItem] = useState(false)
const [editingItem, setEditingItem] = useState(null)
const [savingEdit, setSavingEdit] = useState(false)
const [editingCategory, setEditingCategory] = useState(null)
const [savingCategory, setSavingCategory] = useState(false)
const [editingProfile, setEditingProfile] = useState(false)
const [savingProfile, setSavingProfile] = useState(false)
const [profileError, setProfileError] = useState('')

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

const [updatingAvailability, setUpdatingAvailability] = useState(false)

useEffect(() => {
  if (!selectedRestaurant?._id) return

  async function loadOrders() {
    setOrdersLoading(true)
    setOrdersError('')

    try {
      const data = await getRestaurantOrders(selectedRestaurant._id)
      setOrders(data)
    } catch (err) {
      setOrdersError(err.message || 'Failed to load orders.')
    } finally {
      setOrdersLoading(false)
    }
  }

  loadOrders()
}, [selectedRestaurant?._id])

useEffect(() => {
  async function loadRestaurants() {
    try {
      const data = await getMyRestaurants()

      setRestaurants(data)
      setSelectedRestaurant(data[0] || null)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  loadRestaurants()
}, [])

async function handleUpdateOrderStatus(orderId, nextStatus) {
  try {
    setOrdersError('')

    const updatedOrder = await updateOrderStatus(
      selectedRestaurant._id,
      orderId,
      nextStatus
    )

    setOrders(currentOrders =>
      currentOrders.map(order =>
        order._id === orderId ? updatedOrder : order
      )
    )

  } catch (err) {
    setOrdersError(err.message || 'Could not update order status.')
  }
}

useEffect(() => {
  if (!selectedRestaurant?._id) return

  async function loadMenu() {
    setMenuLoading(true)
    setMenuError('')

    try {
      const [items, categories] = await Promise.all([
        getRestaurantMenuItems(selectedRestaurant._id),
        getRestaurantMenuCategories(selectedRestaurant._id),
      ])

      setMenuItems(items)
      setMenuCategories(categories)
    } catch (err) {
      setMenuError(err.message || 'Failed to load menu.')
    } finally {
      setMenuLoading(false)
    }
  }

  loadMenu()
}, [selectedRestaurant?._id])

async function handleAddMenuItem(e) {
  e.preventDefault()

  if (!newItem.name.trim() || !newItem.categoryId || !newItem.price) {
    setMenuError('Please fill in all required fields.')
    return
  }

  try {
    setAddingItem(true)
    setMenuError('')

    const itemData = {
      type: 'regular',
      name: newItem.name.trim(),
      description: newItem.description.trim(),
      categoryId: newItem.categoryId,
      price: Number(newItem.price),
    }

    if (newItem.prepTimeMinutes) {
      itemData.prepTimeMinutes = Number(newItem.prepTimeMinutes)
    }

    await createRestaurantMenuItem(selectedRestaurant._id, itemData)

    const updatedItems = await getRestaurantMenuItems(selectedRestaurant._id)
    setMenuItems(updatedItems)

    setNewItem({
      name: '',
      description: '',
      categoryId: '',
      price: '',
      prepTimeMinutes: '',
    })

    setShowAddItem(false)
  } catch (err) {
    setMenuError(err.message || 'Failed to add menu item.')
  } finally {
    setAddingItem(false)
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

    await createRestaurantMenuCategory(
      selectedRestaurant._id,
      {
        name: newCategory.name.trim(),
        description: newCategory.description.trim(),
      }
    )

    const updatedCategories = await getRestaurantMenuCategories(
      selectedRestaurant._id
    )

    setMenuCategories(updatedCategories)

    setNewCategory({
      name: '',
      description: '',
    })

    setShowAddCategory(false)
  } catch (err) {
    setMenuError(err.message || 'Failed to create category.')
  } finally {
    setAddingCategory(false)
  }
}

async function handleToggleAvailability(item) {
  try {
    setMenuError('')

    const updatedItem = await updateMenuItemAvailability(
      selectedRestaurant._id,
      item._id,
      !item.isAvailable
    )

    setMenuItems((currentItems) =>
      currentItems.map((currentItem) =>
        currentItem._id === updatedItem._id
          ? updatedItem
          : currentItem
      )
    )
  } catch (err) {
    setMenuError(err.message || 'Failed to update item availability.')
  }
}

async function handleEditMenuItem(e) {
  e.preventDefault()

  try {
    setSavingEdit(true)
    setMenuError('')

    await updateRestaurantMenuItem(
      selectedRestaurant._id,
      editingItem._id,
      {
        name: editingItem.name.trim(),
        description: editingItem.description.trim(),
        price: Number(editingItem.price),
        prepTimeMinutes: Number(editingItem.prepTimeMinutes),
      }
    )

    const updatedItems = await getRestaurantMenuItems(selectedRestaurant._id)
    setMenuItems(updatedItems)
    setEditingItem(null)
  } catch (err) {
    setMenuError(err.message || 'Failed to update item.')
  } finally {
    setSavingEdit(false)
  }
}

async function handleDeleteMenuItem(itemId) {
  if (!window.confirm('Are you sure you want to delete this item?')) return

  try {
    setMenuError('')

    await deleteRestaurantMenuItem(selectedRestaurant._id, itemId)

    setMenuItems((items) => items.filter((item) => item._id !== itemId))
  } catch (err) {
    setMenuError(err.message || 'Failed to delete item.')
  }
}

async function handleEditCategory(e) {
  e.preventDefault()

  try {
    setSavingCategory(true)
    setMenuError('')

    await updateRestaurantMenuCategory(
      selectedRestaurant._id,
      editingCategory._id,
      {
        name: editingCategory.name.trim(),
        description: editingCategory.description.trim(),
      }
    )

    const updated = await getRestaurantMenuCategories(selectedRestaurant._id)
    setMenuCategories(updated)
    setEditingCategory(null)
  } catch (err) {
    setMenuError(err.message || 'Failed to update category.')
  } finally {
    setSavingCategory(false)
  }
}

async function handleDeleteCategory(categoryId) {
  if (!window.confirm('Delete this category?')) return

  try {
    setMenuError('')

    await deleteRestaurantMenuCategory(selectedRestaurant._id, categoryId)

    setMenuCategories((categories) =>
      categories.filter((category) => category._id !== categoryId)
    )
  } catch (err) {
    setMenuError(err.message || 'Cannot delete category. It may contain menu items.')
  }
}

function handleProfileChange(e) {
  const { name, value } = e.target
  setProfileData((prev) => ({ ...prev, [name]: value }))
}

function handleAddressChange(e) {
  const { name, value } = e.target

  setProfileData((prev) => ({
    ...prev,
    address: {
      ...prev.address,
      [name]: value,
    },
  }))
}

function startEditingProfile() {
  setProfileData({
    name: selectedRestaurant.name || '',
    description: selectedRestaurant.description || '',
    contactPhone: selectedRestaurant.contactPhone || '',
    address: {
      city: selectedRestaurant.address?.city || 'New Nubaria City',
      district: selectedRestaurant.address?.district || '',
      street: selectedRestaurant.address?.street || '',
      building: selectedRestaurant.address?.building || '',
      landmark: selectedRestaurant.address?.landmark || '',
    },
  })

  setProfileError('')
  setEditingProfile(true)
}

async function handleSaveProfile(e) {
  e.preventDefault()

  try {
    setSavingProfile(true)
    setProfileError('')

    const updated = await updateRestaurantProfile(
      selectedRestaurant._id,
      profileData
    )

    setSelectedRestaurant(updated)
    setRestaurants((prev) =>
      prev.map((r) => r._id === updated._id ? updated : r)
    )

    setEditingProfile(false)
  } catch (err) {
    setProfileError(err.message || 'Failed to update restaurant profile.')
  } finally {
    setSavingProfile(false)
  }
}

async function handleToggleRestaurantAvailability() {
  try {
    setUpdatingAvailability(true)
    setProfileError('')

    const updated = await updateRestaurantAvailability(
      selectedRestaurant._id,
      !selectedRestaurant.isOpen
    )

    setSelectedRestaurant(updated)
    setRestaurants((prev) =>
      prev.map((r) => r._id === updated._id ? updated : r)
    )
  } catch (err) {
    setProfileError(err.message || 'Failed to update availability.')
  } finally {
    setUpdatingAvailability(false)
  }
}

const activeOrdersCount = orders.filter(
  (order) => !['completed', 'rejected', 'cancelled'].includes(order.status)
).length

async function handleLogout() {
  try {
    await logout()
  } finally {
    navigate('/signin', { replace: true })
  }
}

  return (
    <div className="owner-dashboard">

      <aside className="dashboard-sidebar">
        <h2>Fill the Tank</h2>

        <nav className="sidebar-nav">
          <a href="#orders">Active Orders</a>
          <a href="#menu">Menu Items</a>
          <a href="#profile">Restaurant Profile</a>
          
        </nav>

        <button className="logout-btn" onClick={handleLogout}>Log Out</button>
      </aside>

      <main className="dashboard-content">

        {loading && <p>Loading your restaurants...</p>}

{error && <p className="dashboard-error">{error}</p>}

{!loading && !error && restaurants.length === 0 && (
  <div className="dashboard-empty">
    <h2>No restaurants found</h2>
    <p>Your account doesn't have any registered restaurants yet.</p>
  </div>
)}

  <header className="dashboard-header">

    <div className="header-breadcrumb">
      <span>Fill the Tank Merchant Hub</span>
      <span>›</span>
      <span>{selectedRestaurant?.name || 'Your Restaurant'}</span>
      <span>›</span>
      <strong>Owner Dashboard</strong>
    </div>

    <div className="header-status">
  <span className="sync-status">● Live Dashboard</span>
  <span>
    {ordersLoading ? 'Syncing Orders...' : 'Orders Synced'}
  </span>
</div>

    <div className="header-owner">
      <span className="notification-icon">♧</span>

      <div>
        <strong>Restaurant Owner</strong>
<p>{selectedRestaurant?.name || 'Your Restaurant'}</p>
      </div>
    </div>

  </header>
<section className="restaurant-info-card">

  <div className="restaurant-info-left">
    <div className="restaurant-icon">▣</div>

    <div>
      <h2>{selectedRestaurant?.name || 'Your Restaurant'}</h2>
<span className="branch-label">
  {selectedRestaurant?.address?.district ||
   selectedRestaurant?.address?.city ||
   'Restaurant Branch'}
</span>
    </div>
  </div>

 <div className="kitchen-status">
  <span className="status-dot"></span>
  {selectedRestaurant?.isOpen
    ? 'Kitchen Open for Orders'
    : 'Kitchen Closed'}
</div>

</section>
 {/* Active Orders */}

<section className="orders-section" id="orders">

  <div className="section-heading">
    <div>
      <h2>Active Orders Queue</h2>
      <p>Manage and update incoming orders</p>
    </div>

    <span className="orders-count">
  {activeOrdersCount} Active
         </span>
  </div>

  <div className="orders-list">

  {ordersLoading && <p>Loading orders...</p>}

  {ordersError && (
    <p className="dashboard-error">{ordersError}</p>
  )}

  {!ordersLoading && !ordersError && orders.length === 0 && (
    <p>No orders found for this restaurant.</p>
  )}

  {!ordersLoading && orders.map((order, index) => (
    <div className="order-card" key={order._id}>

      <div className="order-number">
        #{String(index + 1).padStart(2, '0')}
      </div>

      <div className="order-details">
        <h3>
          Order #{order._id.slice(-6).toUpperCase()}
          <span> • {new Date(order.createdAt).toLocaleString()}</span>
        </h3>

        <p>
          {order.items.map(item =>
            `${item.quantity}x ${item.name}`
          ).join(' + ')}
        </p>

        <strong>
          {(order.totals.totalCents / 100).toFixed(2)} EGP
        </strong>

        <p>Status: {order.status}</p>
      </div>

      <div className="order-actions">
        {order.status === 'pending' && (
          <>
            <button
              className="reject-btn"
              onClick={() => handleUpdateOrderStatus(order._id, 'rejected')}
            >
              Reject
            </button>

            <button
              className="ready-btn"
              onClick={() => handleUpdateOrderStatus(order._id, 'accepted')}
            >
              Accept
            </button>
          </>
        )}

        {order.status === 'accepted' && (
          <button
            className="ready-btn"
            onClick={() => handleUpdateOrderStatus(order._id, 'preparing')}
          >
            Start Preparing
          </button>
        )}

        {order.status === 'preparing' && (
          <button
            className="ready-btn"
            onClick={() => handleUpdateOrderStatus(order._id, 'ready')}
          >
            Mark Ready
          </button>
        )}

        {order.status === 'ready' && (
          <button
            className="complete-btn"
            onClick={() => handleUpdateOrderStatus(order._id, 'completed')}
          >
            Complete
          </button>
        )}
      </div>

    </div>
  ))}

</div>

</section>

{/* Menu Items */}
 {selectedRestaurant && (
  <section className="profile-section" id="profile">
  <div className="profile-heading">
    <div>
      <h2>Restaurant Profile</h2>
      <p>Manage your restaurant information</p>
    </div>

    {!editingProfile && (
      <button onClick={startEditingProfile}>
        Edit Profile
      </button>
    )}
  </div>

  {profileError && <p className="profile-error">{profileError}</p>}

  {editingProfile ? (
    <form onSubmit={handleSaveProfile} className="profile-form">
      <label>Restaurant Name *</label>
      <input
        name="name"
        value={profileData.name}
        onChange={handleProfileChange}
        required
      />

      <label>Description</label>
      <textarea
        name="description"
        value={profileData.description}
        onChange={handleProfileChange}
      />

      <label>Contact Phone *</label>
      <input
        name="contactPhone"
        value={profileData.contactPhone}
        onChange={handleProfileChange}
        required
      />

      <label>District *</label>
      <input
        name="district"
        value={profileData.address.district}
        onChange={handleAddressChange}
        required
      />

      <label>Street *</label>
      <input
        name="street"
        value={profileData.address.street}
        onChange={handleAddressChange}
        required
      />

      <label>Building</label>
      <input
        name="building"
        value={profileData.address.building}
        onChange={handleAddressChange}
      />

      <label>Landmark</label>
      <input
        name="landmark"
        value={profileData.address.landmark}
        onChange={handleAddressChange}
      />

      <div className="profile-actions">
        <button type="button" onClick={() => setEditingProfile(false)}>
          Cancel
        </button>

        <button type="submit" disabled={savingProfile}>
          {savingProfile ? 'Saving...' : 'Save Changes'}
        </button>
      </div>
    </form>
  ) : (
    <div className="profile-details">
      <p><strong>Name:</strong> {selectedRestaurant.name}</p>
      <p><strong>Description:</strong> {selectedRestaurant.description}</p>
      <p><strong>Phone:</strong> {selectedRestaurant.contactPhone}</p>
      <p><strong>District:</strong> {selectedRestaurant.address?.district}</p>
      <p><strong>Street:</strong> {selectedRestaurant.address?.street}</p>
      <p><strong>Building:</strong> {selectedRestaurant.address?.building || '—'}</p>
      <p><strong>Landmark:</strong> {selectedRestaurant.address?.landmark || '—'}</p>
    </div>
  )}

  <div className="availability-box">
    <div>
      <h3>Restaurant Availability</h3>
      <p>
        Current status: {selectedRestaurant.isOpen ? 'Open' : 'Closed'}
      </p>
    </div>

    <button
      type="button"
      onClick={handleToggleRestaurantAvailability}
      disabled={updatingAvailability}
    >
      {updatingAvailability
        ? 'Updating...'
        : selectedRestaurant.isOpen
          ? 'Close Restaurant'
          : 'Open Restaurant'}
    </button>
  </div>
</section>
)}
<section className="menu-section" id="menu">
  
  <div className="section-heading">

    <div>
      <h2>Menu Items</h2>
      <p>Manage your restaurant menu and item availability</p>
    </div>

   <button
  className="add-item-btn"
  onClick={() => {
    setMenuError('')
    setShowAddItem(!showAddItem)
  }}
>
  + Add Item
</button>

<button
  className="add-item-btn"
  onClick={() => {
    setMenuError('')
    setShowAddCategory(!showAddCategory)
  }}
>
  + Add Category
</button>

{showAddItem && (
  <form className="add-item-form" onSubmit={handleAddMenuItem}>
    <h3>Add New Menu Item</h3>

    <div className="form-group">
      <label>Item Name *</label>
      <input
        type="text"
        placeholder="Enter item name"
        value={newItem.name}
        onChange={(e) =>
          setNewItem({ ...newItem, name: e.target.value })
        }
        required
      />
    </div>

    <div className="form-group">
      <label>Description</label>
      <textarea
        placeholder="Describe your item"
        value={newItem.description}
        onChange={(e) =>
          setNewItem({ ...newItem, description: e.target.value })
        }
      />
    </div>

    <div className="form-group">
      <label>Category *</label>
      <p>Categories loaded: {menuCategories.length}</p>
      <select
        value={newItem.categoryId}
        onChange={(e) =>
          setNewItem({ ...newItem, categoryId: e.target.value })
        }
        required
      >
        <option value="">Select Category</option>
        {menuCategories.map((category) => (
          <option key={category._id} value={category._id}>
            {category.name}
          </option>
        ))}
      </select>
    </div>

    <div className="form-group">
      <label>Price (EGP) *</label>
      <input
        type="number"
        min="0.01"
        step="0.01"
        placeholder="Enter price"
        value={newItem.price}
        onChange={(e) =>
          setNewItem({ ...newItem, price: e.target.value })
        }
        required
      />
    </div>

    <div className="form-group">
      <label>Preparation Time (Minutes)</label>
      <input
        type="number"
        min="1"
        max="240"
        placeholder="e.g. 15"
        value={newItem.prepTimeMinutes}
        onChange={(e) =>
          setNewItem({ ...newItem, prepTimeMinutes: e.target.value })
        }
      />
    </div>

    <div className="form-actions">
      <button type="button" onClick={() => setShowAddItem(false)}>
        Cancel
      </button>

      <button type="submit" disabled={addingItem}>
        {addingItem ? 'Adding...' : 'Save Item'}
      </button>
    </div>
  </form>
)}
  </div>

  <div className="categories-list">
  <h3>Menu Categories</h3>

  {menuCategories.length === 0 ? (
    <p>No categories found.</p>
  ) : (
    menuCategories.map((category) => (
      <div className="category-row" key={category._id}>
        <div>
          <strong>{category.name}</strong>
          <p>{category.description || 'No description'}</p>
        </div>

        <div>
          <button
            type="button"
            className="edit-item-btn"
            onClick={() => setEditingCategory({ ...category })}
          >
            Edit
          </button>

          <button
            type="button"
            className="delete-item-btn"
            onClick={() => handleDeleteCategory(category._id)}
          >
            Delete
          </button>
        </div>
      </div>
    ))
  )}
</div>

  {showAddCategory && (
  <form className="add-category-form" onSubmit={handleAddCategory}>
    <h3>Add New Category</h3>

    <div className="form-group">
      <label>Category Name *</label>
      <input
        type="text"
        placeholder="e.g. Burgers, Pizza, Drinks"
        value={newCategory.name}
        onChange={(e) =>
          setNewCategory({
            ...newCategory,
            name: e.target.value,
          })
        }
        required
      />
    </div>

    <div className="form-group">
      <label>Description</label>
      <textarea
        placeholder="Describe this category..."
        value={newCategory.description}
        onChange={(e) =>
          setNewCategory({
            ...newCategory,
            description: e.target.value,
          })
        }
      />
    </div>

    <div className="form-actions">
      <button
        type="button"
        onClick={() => setShowAddCategory(false)}
      >
        Cancel
      </button>

      <button type="submit" disabled={addingCategory}>
        {addingCategory ? 'Saving...' : 'Save Category'}
      </button>
    </div>
  </form>
)}

{editingCategory && (
  <form className="add-category-form" onSubmit={handleEditCategory}>
    <h3>Edit Category</h3>

    <div className="form-group">
      <label>Category Name *</label>
      <input
        value={editingCategory.name}
        onChange={(e) =>
          setEditingCategory({
            ...editingCategory,
            name: e.target.value,
          })
        }
        required
      />
    </div>

    <div className="form-group">
      <label>Description</label>
      <textarea
        value={editingCategory.description || ''}
        onChange={(e) =>
          setEditingCategory({
            ...editingCategory,
            description: e.target.value,
          })
        }
      />
    </div>

    <div className="form-actions">
      <button
        type="button"
        onClick={() => setEditingCategory(null)}
      >
        Cancel
      </button>

      <button type="submit" disabled={savingCategory}>
        {savingCategory ? 'Saving...' : 'Save Changes'}
      </button>
    </div>
  </form>
)}

{editingItem && (
  <form className="add-item-form" onSubmit={handleEditMenuItem}>
    <h3>Edit Menu Item</h3>

    <label>Item Name</label>
    <input
      value={editingItem.name}
      onChange={(e) =>
        setEditingItem({ ...editingItem, name: e.target.value })
      }
      required
    />

    <label>Description</label>
    <textarea
      value={editingItem.description || ''}
      onChange={(e) =>
        setEditingItem({ ...editingItem, description: e.target.value })
      }
    />

    <label>Price (EGP)</label>
    <input
      type="number"
      min="0.01"
      step="0.01"
      value={editingItem.price}
      onChange={(e) =>
        setEditingItem({ ...editingItem, price: e.target.value })
      }
      required
    />

    <label>Preparation Time (Minutes)</label>
    <input
      type="number"
      min="1"
      max="240"
      value={editingItem.prepTimeMinutes}
      onChange={(e) =>
        setEditingItem({
          ...editingItem,
          prepTimeMinutes: e.target.value,
        })
      }
    />

    <div className="form-actions">
      <button type="button" onClick={() => setEditingItem(null)}>
        Cancel
      </button>
      <button type="submit" disabled={savingEdit}>
        {savingEdit ? 'Saving...' : 'Save Changes'}
      </button>
    </div>
  </form>
)}

  <div className="menu-list">
  {menuLoading && <p>Loading menu...</p>}

  {menuError && (
    <p className="dashboard-error">{menuError}</p>
  )}

  {!menuLoading && !menuError && menuItems.length === 0 && (
    <p>No menu items found.</p>
  )}

  {!menuLoading && menuItems.map((item) => {
    const category = menuCategories.find(
      (cat) => cat._id === item.categoryId
    )

    return (
      <div className="menu-item" key={item._id}>
        <div className="menu-item-info">
          <h3>{item.name}</h3>

          <p>{item.description || 'No description available.'}</p>

          <span>{category?.name || 'Uncategorized'}</span>
        </div>

        <div className="menu-item-actions">
          <strong>
            {Number(item.price).toFixed(2)} EGP
          </strong>

          <span className={item.isAvailable ? 'available' : 'unavailable'}>
            {item.isAvailable ? 'Available' : 'Unavailable'}
          </span>
          <button
  type="button"
  className="availability-toggle-btn"
  onClick={() => handleToggleAvailability(item)}
>
  {item.isAvailable ? 'Mark Unavailable' : 'Mark Available'}
</button>

<button
  className="edit-item-btn"
  onClick={() =>
    setEditingItem({
      ...item,
      price: item.price,
      prepTimeMinutes: item.prepTimeMinutes || '',
    })
  }
>
  Edit
</button>

<button
  className="delete-item-btn"
  onClick={() => handleDeleteMenuItem(item._id)}
>
  Delete
</button>

        </div>
      </div>
    )
  })}
</div>

</section>
</main>

    </div>
  )
}

export default RestaurantOwnerDashboard