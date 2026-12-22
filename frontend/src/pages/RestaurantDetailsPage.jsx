import { useParams, Link } from 'react-router-dom'
import { useState } from 'react'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import './RestaurantDetailsPage.css'

function RestaurantDetailsPage() {
  const { restaurantSlug } = useParams()
const [cart, setCart] = useState([])

const foodItems = [
  {
    id: 1,
    name: 'Chicken Shawarma',
    price: 85,
  },
  {
    id: 2,
    name: 'Beef Shawarma',
    price: 100,
  },
  {
    id: 3,
    name: 'Mixed Shawarma',
    price: 110,
  },
]
const categories = [
  'Shawarma Sandwiches',
  'Fattah & Rice Platters',
  'Side Bites & Garlic Dip',
  'Beverages & Pickles',
]

const [activeCategory, setActiveCategory] = useState(
  'Shawarma Sandwiches'
)
const menuItems = {
  'Shawarma Sandwiches': foodItems,

  'Fattah & Rice Platters': [
    { id: 4, name: 'Chicken Fattah', price: 130 },
    { id: 5, name: 'Beef Fattah', price: 150 },
  ],

  'Side Bites & Garlic Dip': [
    { id: 6, name: 'French Fries', price: 35 },
    { id: 7, name: 'Garlic Dip', price: 20 },
  ],

  'Beverages & Pickles': [
    { id: 8, name: 'Fresh Juice', price: 45 },
    { id: 9, name: 'Pickles', price: 15 },
  ],
}
function addToCart(item) {
  setCart(prevCart => {
    const existingItem = prevCart.find(
      cartItem => cartItem.id === item.id
    )

    if (existingItem) {
      return prevCart.map(cartItem =>
        cartItem.id === item.id
          ? { ...cartItem, quantity: cartItem.quantity + 1 }
          : cartItem
      )
    }

    return [...prevCart, { ...item, quantity: 1 }]
  })
}

function removeFromCart(itemId) {
  setCart(prevCart =>
    prevCart.filter(item => item.id !== itemId)
  )
}

const subtotal = cart.reduce(
  (total, item) => total + item.price * item.quantity,
  0
)

const deliveryFee = cart.length > 0 ? 15 : 0
const total = subtotal + deliveryFee
  const restaurantName = restaurantSlug
    .split('-')
    .map(word => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')

  return (
    <div className="restaurant-details-page">
      <Navbar />

      <main>
        <div className="container">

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
    key={category}
    className={`menu-category ${
      activeCategory === category ? 'active' : ''
    }`}
    onClick={() => setActiveCategory(category)}
  >
    {category}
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
      <h2>{activeCategory}</h2>
    </div>

    <p>Choose your favorite meal</p>
  </div>

  <div className="food-items-grid">

  {menuItems[activeCategory].map(item => (
    <div className="food-card" key={item.id}>

      <div className="food-image">
        {item.id === 1 ? '🌯' : item.id === 2 ? '🥙' : '🌮'}
      </div>

      <div className="food-info">
        <span className="food-tag">POPULAR</span>

        <h3>{item.name}</h3>

        <p>
          Freshly prepared and served with delicious sauce.
        </p>

        <div className="food-card-bottom">
          <strong>EGP {item.price}</strong>

          <button onClick={() => addToCart(item)}>
            + Add
          </button>
        </div>
      </div>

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
      {cart.reduce((sum, item) => sum + item.quantity, 0)} Items
    </span>
  </div>

  {cart.length === 0 ? (

    <div className="empty-cart">
      <span>🛒</span>
      <h3>Your cart is empty</h3>
      <p>Add some delicious meals to get started.</p>
    </div>

  ) : (

    <div className="cart-items">

      {cart.map(item => (
        <div className="cart-item" key={item.id}>

          <div className="cart-item-info">
            <h4>{item.name}</h4>
            <p>
              {item.quantity} × EGP {item.price}
            </p>
          </div>

          <div className="cart-item-actions">
            <strong>
              EGP {item.price * item.quantity}
            </strong>

            <button
              onClick={() => removeFromCart(item.id)}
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
      <strong>EGP {subtotal}</strong>
    </div>

    <div>
      <span>Delivery Fee</span>
      <strong>EGP {deliveryFee}</strong>
    </div>

    <div className="cart-total">
      <span>Total</span>
      <strong>EGP {total}</strong>
    </div>

  </div>

  <button
    className="checkout-button"
    disabled={cart.length === 0}
  >
    Proceed to Checkout
  </button>

  <p className="cart-note">
    Delivery fees are estimated.
  </p>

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