import { useParams, Link, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import {
  getRestaurants,
  getRestaurantMenuItems,
  getRestaurantMenuCategories,
  createCart,
  addCartItem,
  removeCartItem,
  getCart,
  checkoutCart,
  createOrder,
} from '../services/restaurantService'
import './RestaurantDetailsPage.css'

function RestaurantDetailsPage() {
  const navigate = useNavigate()
const { restaurantSlug } = useParams()
const [restaurant, setRestaurant] = useState(null)
const [categories, setCategories] = useState([])
const [menuItems, setMenuItems] = useState([])
const [cart, setCart] = useState(null)
const [activeCategory, setActiveCategory] = useState('')
const [loading, setLoading] = useState(true)
const [error, setError] = useState('')
const [checkoutLoading, setCheckoutLoading] = useState(false)
const [successMessage, setSuccessMessage] = useState('')

useEffect(() => {
  async function loadRestaurant() {
    try {
      setLoading(true)

      const restaurants = await getRestaurants()
console.log('Restaurants loaded:', restaurants)
      const selected = restaurants.find(item =>
        item.name.toLowerCase().replace(/\s+/g, '-') === restaurantSlug
      )

      if (!selected) {
        throw new Error('Restaurant not found')
      }

      setRestaurant(selected)

      const [categoriesData, itemsData] = await Promise.all([
        getRestaurantMenuCategories(selected._id),
        getRestaurantMenuItems(selected._id),
      ])

      setCategories(categoriesData)
      setMenuItems(itemsData)

      if (categoriesData.length > 0) {
        setActiveCategory(categoriesData[0]._id)
      }
    } catch (err) {
      setError(err.message || 'Failed to load restaurant')
    } finally {
      setLoading(false)
    }
  }

  loadRestaurant()
}, [restaurantSlug])

const restaurantName = restaurant?.name || ''

const filteredItems = menuItems.filter(
  item => item.categoryId === activeCategory
)

async function addToCart(item) {
  try {
    let updatedCart = cart

    if (!updatedCart || updatedCart.status !== 'active') {
      updatedCart = await createCart(restaurant._id)
    }

    const responseCart = await addCartItem(
      restaurant._id,
      item._id,
      1
    )

    setCart(responseCart)
  } catch (err) {
    setError(err.message || 'Could not add item to cart')
  }
}
async function removeFromCart(itemId) {
  try {
    await removeCartItem(restaurant._id, itemId)

    const updatedCart = await getCart(restaurant._id)
    setCart(updatedCart)
  } catch (err) {
    setError(err.message || 'Could not remove item')
  }
}
async function handleCheckout() {
  try {
    setCheckoutLoading(true)
    setError('')
    setSuccessMessage('')

    await checkoutCart(restaurant._id)

    const order = await createOrder(restaurant._id)

    setCart(null)
    setSuccessMessage(
      `Order placed successfully! Order ID: ${order._id}`
    )
    navigate(`/restaurants/${restaurant._id}/orders/${order._id}/confirmation`, {
      state: { order, restaurantId: restaurant._id },
    })
  } catch (err) {
    setError(err.message || 'Checkout failed')
  } finally {
    setCheckoutLoading(false)
  }
}
  return (
    <div className="restaurant-details-page">
      <Navbar />

      <main>
        <div className="container">

          {loading && <p>Loading restaurant menu...</p>}

{error && (
  <p style={{ color: 'red', padding: '10px' }}>
    {error}
  </p>
)}

          {/* Breadcrumb */}
          <div className="details-breadcrumb">
            <Link to="/">Home</Link>
            <span>/</span>
            <Link to="/restaurants">Restaurants</Link>
            <span>/</span>
            <span>{restaurantName}</span>
          </div>

          {/* Back Button */}
          <Link to="/restaurants" className="back-to-restaurants">
            ← Back to Restaurants
          </Link>

          {/* Restaurant Header */}
          <section className="restaurant-hero">

            <div className="restaurant-hero-info">
              <span className="restaurant-status">
                ● Verified Restaurant
              </span>

              <h1>{restaurantName}</h1>

              <p className="restaurant-description">
                Enjoy delicious meals prepared fresh for you.
                Explore the menu and find your favorite meal.
              </p>

              <div className="restaurant-meta">
                <span>📍 New Nubaria</span>
                <span>🍽️ Shawarma & Fast Food</span>
                <span>⏱️ 15-25 min</span>
              </div>
              <div className="restaurant-service-info">
  <div>
    <span>✓</span>
    <p>Verified Restaurant</p>
  </div>

  <div>
    <span>🚴</span>
    <p>Delivery Available</p>
  </div>

  <div>
    <span>🥡</span>
    <p>Takeaway Available</p>
  </div>
</div>
            </div>

          </section>
          {/* Menu Section */}
<section className="restaurant-menu">

  <div className="menu-heading">
    <span>EXPLORE OUR MENU</span>
    <h2>Our Menu</h2>
    <p>Fresh meals prepared just for you.</p>
  </div>

  <div className="menu-categories">

 {categories.map(category => (
  <button
    key={category._id}
    className={`menu-category ${
      activeCategory === category._id ? 'active' : ''
    }`}
    onClick={() => setActiveCategory(category._id)}
  >
    {category.name}
  </button>
))}

  </div>
</section>
{/* Food Items */}
<div className="menu-layout">
<section className="food-items-section">

  <div className="food-items-heading">
    <div>
      <span>FRESHLY PREPARED</span>
      <h2>
  {categories.find(category => category._id === activeCategory)?.name || 'Menu'}
</h2>
    </div>

    <p>Choose your favorite meal</p>
  </div>

  <div className="food-items-grid">

  {filteredItems.map(item => (
  <div className="food-item" key={item._id}>
    <h5>{item.name}</h5>
    <p>{item.description}</p>
    <span>EGP {item.price}</span>

    <button onClick={() => addToCart(item)}>
      + Add
    </button>
  </div>
))}

</div>

</section>
{/* Your Order Cart */}
<section className="order-cart">

  <div className="cart-heading">
    <div>
      <span>YOUR SELECTION</span>
      <h2>Your Order</h2>
    </div>

    <span className="cart-count">
      {cart?.totals?.quantity || 0} Items
    </span>
  </div>

<button
  type="button"
  className="checkout-button"
  onClick={() =>
    navigate('/cart', {
      state: {
        restaurantId: restaurant._id,
      },
    })
  }
>
  View Cart ({cart?.totals?.quantity || 0})
</button>

  {!cart?.items?.length ? (

    <div className="empty-cart">
      <span>🛒</span>
      <h3>Your cart is empty</h3>
      <p>Add some delicious meals to get started.</p>
    </div>

  ) : (

    <div className="cart-items">

      {cart.items.map(item => (
        <div className="cart-item" key={item.itemId}>

          <div className="cart-item-info">
            <h4>{item.name}</h4>
            <p>
              {item.quantity} × EGP {(item.unitFinalPriceCents / 100).toFixed(2)}
            </p>
          </div>

          <div className="cart-item-actions">
            <strong>
              EGP {(item.lineFinalPriceCents / 100).toFixed(2)}
            </strong>

            <button
              onClick={() => removeFromCart(item.itemId)}
              disabled={cart.status !== 'active'}
            >
              Remove
            </button>
          </div>

        </div>
      ))}

    </div>

  )}

  <div className="cart-summary">

    <div>
      <span>Subtotal</span>
      <strong>
        EGP {((cart?.totals?.subtotalCents || 0) / 100).toFixed(2)}
      </strong>
    </div>

    <div>
      <span>Discount</span>
      <strong>
        EGP {((cart?.totals?.discountCents || 0) / 100).toFixed(2)}
      </strong>
    </div>

    <div className="cart-total">
      <span>Total</span>
      <strong>
        EGP {((cart?.totals?.totalCents || 0) / 100).toFixed(2)}
      </strong>
    </div>

  </div>

  <button
  className="checkout-button"
  onClick={handleCheckout}
  disabled={
    !cart?.items?.length ||
    cart.status !== 'active' ||
    checkoutLoading
  }
>
  {checkoutLoading ? 'Processing...' : 'Proceed to Checkout'}
</button>

{error && <p className="error-message">{error}</p>}

{successMessage && (
  <p className="success-message">{successMessage}</p>
)}

</section>
</div>
{/* Direct Inquiry */}
<section className="direct-inquiry">

  <div className="inquiry-content">
    <span className="inquiry-label">NEED HELP?</span>

    <h2>Have a question about our menu?</h2>

    <p>
      Contact the restaurant directly for inquiries about
      meals, ingredients, availability, or special requests.
    </p>

    <div className="restaurant-contact-info">

      <div className="contact-item">
        <span>📍</span>
        <div>
          <strong>Location</strong>
          <p>New Nubariyah, Egypt</p>
        </div>
      </div>

      <div className="contact-item">
        <span>📞</span>
        <div>
          <strong>Phone</strong>
          <p>Contact information coming soon</p>
        </div>
      </div>

      <div className="contact-item">
        <span>🕒</span>
        <div>
          <strong>Preparation Time</strong>
          <p>15–25 minutes</p>
        </div>
      </div>

    </div>
  </div>

</section>
        </div>
      </main>

      <Footer />
    </div>
  )
}

export default RestaurantDetailsPage