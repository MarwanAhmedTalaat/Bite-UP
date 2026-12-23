import { useParams, Link, useNavigate } from 'react-router-dom'
import { useEffect, useState } from 'react'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import FoodImage from '../components/FoodImage'
import { getStoredUser } from '../services/api'
import { getMenuItemImage, getRestaurantImage } from '../utils/foodAssets'
import {
  getRestaurants,
  getPublicRestaurant,
  getPublicMenuItems,
  getPublicMenuCategories,
  getPublicRestaurantOffers,
  getPublicRestaurantReviews,
  createCart,
  addCartItem,
  removeCartItem,
  getCart,
  checkoutCart,
  createOrder,
} from '../services/restaurantService'
import './RestaurantDetailsPage.css'

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i
const PERMISSION_PATTERN = /permission to access this route/i

function isAuthError(error) {
  return error?.status === 401 || error?.status === 403
}

function friendlyError(error, fallback) {
  const message = String(error?.message || '').trim()
  if (!message || PERMISSION_PATTERN.test(message)) return fallback
  if (isAuthError(error)) return fallback
  return message
}

function toSlug(value) {
  return String(value || '').toLowerCase().replace(/\s+/g, '-')
}

// Menu item prices come as decimal EGP. Cart amounts come as *Cents.
function formatMenuPrice(item) {
  if (item?.priceCents != null && Number.isFinite(Number(item.priceCents))) {
    return (Number(item.priceCents) / 100).toFixed(2)
  }
  if (item?.finalPriceCents != null && Number.isFinite(Number(item.finalPriceCents))) {
    return (Number(item.finalPriceCents) / 100).toFixed(2)
  }
  const amount = Number(item?.price ?? 0)
  return Number.isFinite(amount) ? amount.toFixed(2) : '0.00'
}

function formatCents(cents) {
  const amount = Number(cents || 0)
  return Number.isFinite(amount) ? (amount / 100).toFixed(2) : '0.00'
}

function formatDiscount(offer) {
  if (!offer) return ''
  if (offer.discountType === 'percentage') {
    return `${offer.discountValue}% off`
  }
  if (offer.discountValue != null) {
    return `${offer.discountValue} EGP off`
  }
  return 'Offer'
}

function RestaurantDetailsPage() {
  const navigate = useNavigate()
  const { restaurantSlug } = useParams()
  const [restaurant, setRestaurant] = useState(null)
  const [categories, setCategories] = useState([])
  const [menuItems, setMenuItems] = useState([])
  const [offers, setOffers] = useState([])
  const [reviews, setReviews] = useState([])
  const [cart, setCart] = useState(null)
  const [activeCategory, setActiveCategory] = useState('all')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [cartNotice, setCartNotice] = useState('')
  const [checkoutLoading, setCheckoutLoading] = useState(false)
  const [successMessage, setSuccessMessage] = useState('')

  useEffect(() => {
    let active = true

    async function resolveRestaurantId() {
      const slug = String(restaurantSlug || '').trim()
      if (OBJECT_ID_PATTERN.test(slug)) return slug

      const list = await getRestaurants()
      const restaurants = Array.isArray(list) ? list : []
      const match = restaurants.find(
        (item) => toSlug(item?.name) === slug || String(item?._id) === slug
      )
      return match?._id || ''
    }

    async function loadInitialData(restaurantId) {
      if (!restaurantId) return

      // Secondary public data. Ignore failures so the menu still shows.
      Promise.allSettled([
        getPublicMenuCategories(restaurantId),
        getPublicMenuItems(restaurantId),
        getPublicRestaurantOffers(restaurantId),
        getPublicRestaurantReviews(restaurantId, { page: 1, limit: 6 }),
      ]).then(([categoriesResult, itemsResult, offersResult, reviewsResult]) => {
        if (!active) return
        if (categoriesResult.status === 'fulfilled') {
          const nextCategories = Array.isArray(categoriesResult.value)
            ? categoriesResult.value
            : []
          setCategories(nextCategories)
          setActiveCategory(nextCategories[0]?._id || 'all')
        }
        if (itemsResult.status === 'fulfilled') {
          setMenuItems(Array.isArray(itemsResult.value) ? itemsResult.value : [])
        }
        if (offersResult.status === 'fulfilled') {
          setOffers(Array.isArray(offersResult.value) ? offersResult.value : [])
        }
        if (reviewsResult.status === 'fulfilled') {
          const value = reviewsResult.value
          setReviews(Array.isArray(value?.reviews) ? value.reviews : [])
        }
      })

      // Customer cart sync is optional. Guests and 401/403 do not show an error.
      if (getStoredUser()) {
        getCart(restaurantId)
          .then((data) => {
            if (active) setCart(data || null)
          })
          .catch(() => {
            if (active) setCart(null)
          })
      }
    }

    async function loadRestaurant() {
      try {
        setLoading(true)
        setError('')

        const restaurantId = await resolveRestaurantId()
        if (!restaurantId) {
          throw new Error('Restaurant not found')
        }

        const details = await getPublicRestaurant(restaurantId)
        if (!active) return
        if (!details) {
          throw new Error('Restaurant not found')
        }

        setRestaurant({ ...details, _id: details._id || restaurantId })
        loadInitialData(restaurantId)
      } catch (err) {
        if (active) {
          setError(friendlyError(err, 'Failed to load restaurant. Please try again.'))
        }
      } finally {
        if (active) setLoading(false)
      }
    }

    loadRestaurant()

    return () => {
      active = false
    }
  }, [restaurantSlug])

  const restaurantName = restaurant?.name || ''
  const restaurantId = restaurant?._id || ''
  const isSignedIn = Boolean(getStoredUser())
  const heroImage = getRestaurantImage(restaurant, { name: restaurantName })

  const filteredItems =
    activeCategory && activeCategory !== 'all'
      ? menuItems.filter((item) => item.categoryId === activeCategory)
      : menuItems

  async function addToCart(item) {
    setSuccessMessage('')
    setCartNotice('')

    if (!isSignedIn) {
      setCartNotice('Please sign in to add items to your cart.')
      return
    }

    try {
      if (!restaurantId) return

      let updatedCart = cart

      if (!updatedCart || updatedCart.status !== 'active') {
        updatedCart = await createCart(restaurantId)
      }

      const responseCart = await addCartItem(restaurantId, item._id, 1)
      setCart(responseCart || updatedCart)
    } catch (err) {
      if (isAuthError(err)) {
        setCartNotice('Please sign in to add items to your cart.')
      } else {
        setCartNotice(friendlyError(err, 'Could not add this item to your cart.'))
      }
    }
  }

  async function removeFromCart(itemId) {
    if (!restaurantId) return

    try {
      await removeCartItem(restaurantId, itemId)
      const updatedCart = await getCart(restaurantId)
      setCart(updatedCart)
    } catch (err) {
      if (isAuthError(err)) {
        setCartNotice('Please sign in to manage your cart.')
      } else {
        setCartNotice(friendlyError(err, 'Could not remove this item.'))
      }
    }
  }

  async function handleCheckout() {
    if (!restaurantId) return

    try {
      setCheckoutLoading(true)
      setCartNotice('')
      setSuccessMessage('')

      await checkoutCart(restaurantId)
      const order = await createOrder(restaurantId)

      setCart(null)
      setSuccessMessage(`Order placed successfully! Order ID: ${order._id}`)
      navigate(`/restaurants/${restaurantId}/orders/${order._id}/confirmation`, {
        state: { order, restaurantId },
      })
    } catch (err) {
      if (isAuthError(err)) {
        setCartNotice('Please sign in to place your order.')
      } else {
        setCartNotice(friendlyError(err, 'Checkout failed. Please try again.'))
      }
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
            <p style={{ color: 'red', padding: '10px' }} role="alert">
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
          <section
            className="restaurant-hero"
            style={{ '--restaurant-hero-image': `url("${heroImage.src}")` }}
          >
            <div className="restaurant-hero-info">
              <span className="restaurant-status">● Verified Restaurant</span>

              <h1>{restaurantName}</h1>

              <p className="restaurant-description">
                {restaurant?.description ||
                  'Enjoy delicious meals prepared fresh for you. Explore the menu and find your favorite meal.'}
              </p>

              <div className="restaurant-meta">
                <span>📍 {restaurant?.address?.city || 'New Nubaria City'}</span>
                <span>🍽️ Shawarma &amp; Fast Food</span>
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

          {offers.length > 0 && (
            <section className="restaurant-menu">
              <div className="menu-heading">
                <span>SPECIAL OFFERS</span>
                <h2>Offers</h2>
              </div>
              <div className="menu-categories">
                {offers.map((offer) => (
                  <span
                    key={offer._id}
                    className="restaurant-meta"
                    style={{ padding: '8px 12px' }}
                  >
                    {offer.title || formatDiscount(offer)}
                    {offer.title && offer.discountValue != null
                      ? ` — ${formatDiscount(offer)}`
                      : ''}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Menu Section */}
          <section className="restaurant-menu">
            <div className="menu-heading">
              <span>EXPLORE OUR MENU</span>
              <h2>Our Menu</h2>
              <p>Fresh meals prepared just for you.</p>
            </div>

            <div className="menu-categories">
              <button
                type="button"
                className={`menu-category ${activeCategory === 'all' ? 'active' : ''}`}
                onClick={() => setActiveCategory('all')}
              >
                All
              </button>
              {categories.map((category) => (
                <button
                  key={category._id}
                  type="button"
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
                    {categories.find((category) => category._id === activeCategory)?.name ||
                      'Menu'}
                  </h2>
                </div>
                <p>Choose your favorite meal</p>
              </div>

              <div className="food-items-grid">
                {!loading && filteredItems.length === 0 && (
                  <p>No menu items are available yet.</p>
                )}

                {filteredItems.map((item) => {
                  const image = getMenuItemImage(item)

                  return (
                    <article className="food-card" key={item._id}>
                      <div className="food-image">
                        <FoodImage
                          src={image.src}
                          fallback={image.fallback}
                          alt={item.name || 'Menu item'}
                          loading="lazy"
                        />
                      </div>

                      <div className="food-info">
                        <h3>
                          {item.name}
                          {item.type === 'combo' && (
                            <span className="food-tag"> COMBO</span>
                          )}
                        </h3>
                        <p>{item.description}</p>

                        <div className="food-card-bottom">
                          <strong>EGP {formatMenuPrice(item)}</strong>
                          <button
                            type="button"
                            onClick={() => addToCart(item)}
                          >
                            + Add
                          </button>
                        </div>
                      </div>
                    </article>
                  )
                })}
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
                      restaurantId,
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
                  {cart.items.map((item) => {
                    const image = getMenuItemImage(item)

                    return (
                      <div className="cart-item" key={item.itemId}>
                        <div className="cart-item-thumb">
                          <FoodImage
                            src={image.src}
                            fallback={image.fallback}
                            alt={item.name || 'Cart item'}
                            loading="lazy"
                          />
                        </div>

                        <div className="cart-item-info">
                          <h4>{item.name}</h4>
                          <p>
                            {item.quantity} × EGP {formatCents(item.unitFinalPriceCents)}
                          </p>
                        </div>

                        <div className="cart-item-actions">
                          <strong>
                            EGP {formatCents(item.lineFinalPriceCents)}
                          </strong>

                          <button
                            type="button"
                            onClick={() => removeFromCart(item.itemId)}
                            disabled={cart.status !== 'active'}
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}

              <div className="cart-summary">
                <div>
                  <span>Subtotal</span>
                  <strong>EGP {formatCents(cart?.totals?.subtotalCents)}</strong>
                </div>

                <div>
                  <span>Discount</span>
                  <strong>EGP {formatCents(cart?.totals?.discountCents)}</strong>
                </div>

                <div className="cart-total">
                  <span>Total</span>
                  <strong>EGP {formatCents(cart?.totals?.totalCents)}</strong>
                </div>
              </div>

              <button
                type="button"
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

              {cartNotice && (
                <p className="cart-note" role="status">
                  {cartNotice}
                </p>
              )}

              {successMessage && (
                <p className="success-message">{successMessage}</p>
              )}
            </section>
          </div>

          {reviews.length > 0 && (
            <section className="direct-inquiry">
              <div className="inquiry-content">
                <span className="inquiry-label">CUSTOMER REVIEWS</span>
                <h2>What customers say</h2>
                <div className="restaurant-contact-info">
                  {reviews.map((review) => (
                    <div className="contact-item" key={review._id}>
                      <span>⭐</span>
                      <div>
                        <strong>{review.rating} / 5</strong>
                        <p>{review.comment || 'No comment.'}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          )}

          {/* Direct Inquiry */}
          <section className="direct-inquiry">
            <div className="inquiry-content">
              <span className="inquiry-label">NEED HELP?</span>

              <h2>Have a question about our menu?</h2>

              <p>
                Contact the restaurant directly for inquiries about meals,
                ingredients, availability, or special requests.
              </p>

              <div className="restaurant-contact-info">
                <div className="contact-item">
                  <span>📍</span>
                  <div>
                    <strong>Location</strong>
                    <p>
                      {restaurant?.address?.street
                        ? `${restaurant.address.street}, ${
                            restaurant.address.district || ''
                          }, ${restaurant.address.city || 'New Nubaria City'}`
                        : 'New Nubaria City, Egypt'}
                    </p>
                  </div>
                </div>

                <div className="contact-item">
                  <span>📞</span>
                  <div>
                    <strong>Phone</strong>
                    <p>{restaurant?.contactPhone || 'Contact information coming soon'}</p>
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
