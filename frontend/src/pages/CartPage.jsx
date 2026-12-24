import { useEffect, useState } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'

import {
  getCart,
  updateCartItemQuantity,
  removeCartItem,
  checkoutCart,
  createOrder,
} from '../services/restaurantService'

import FoodImage from '../components/FoodImage'
import { getMenuItemImage } from '../utils/foodAssets'
import './CartPage.css'

const formatEGP = (cents) =>
  `${(Number(cents || 0) / 100).toFixed(2)} EGP`

export default function CartPage() {
  const navigate = useNavigate()
  const location = useLocation()

  const restaurantId = location.state?.restaurantId

  const [cart, setCart] = useState(null)
  const [loading, setLoading] = useState(true)
  const [updating, setUpdating] = useState(false)
  const [checkoutLoading, setCheckoutLoading] = useState(false)
  const [error, setError] = useState('')
  const [successMessage, setSuccessMessage] = useState('')

  // Load cart
  useEffect(() => {
    async function loadCart() {
      if (!restaurantId) {
        setError('Restaurant information is missing. Please return to restaurants.')
        setLoading(false)
        return
      }

      try {
        setLoading(true)
        setError('')

        const data = await getCart(restaurantId)
        setCart(data)
      } catch (err) {
        setError(err.message || 'Could not load your cart')
      } finally {
        setLoading(false)
      }
    }

    loadCart()
  }, [restaurantId])

  // Update quantity
  async function updateQuantity(itemId, quantity) {
    if (!cart || cart.status !== 'active') return

    if (quantity < 1 || quantity > 99) return

    try {
      setUpdating(true)
      setError('')

      const updatedCart = await updateCartItemQuantity(
        restaurantId,
        itemId,
        quantity
      )

      setCart(updatedCart)
    } catch (err) {
      setError(err.message || 'Could not update quantity')
    } finally {
      setUpdating(false)
    }
  }

  // Remove item
  async function removeItem(itemId) {
    if (!cart || cart.status !== 'active') return

    try {
      setUpdating(true)
      setError('')

      await removeCartItem(restaurantId, itemId)

      const updatedCart = await getCart(restaurantId)
      setCart(updatedCart)
    } catch (err) {
      setError(err.message || 'Could not remove item')
    } finally {
      setUpdating(false)
    }
  }

  // Checkout
  async function handleCheckout() {
    if (!cart?.items?.length || cart.status !== 'active') return

    try {
      setCheckoutLoading(true)
      setError('')
      setSuccessMessage('')

      await checkoutCart(restaurantId)

      const order = await createOrder(restaurantId)

      setCart(null)

      setSuccessMessage(
        `Order placed successfully! Order ID: ${order._id}`
      )
      navigate(`/restaurants/${restaurantId}/orders/${order._id}/confirmation`, {
        state: { order, restaurantId },
      })
    } catch (err) {
      setError(err.message || 'Checkout failed')
    } finally {
      setCheckoutLoading(false)
    }
  }

  const totalCount = cart?.totals?.quantity || 0
  const subtotal = cart?.totals?.subtotalCents || 0
  const discount = cart?.totals?.discountCents || 0
  const total = cart?.totals?.totalCents || 0

  if (loading) {
    return (
      <main className="cart-page">
        <p>Loading your cart...</p>
      </main>
    )
  }

  return (
    <main className="cart-page">

      <header className="cart-header">
        <div>
          <h1>Your Cart</h1>
          <p>Review your selected items before checkout.</p>
        </div>

        <div className="cart-meta">
          <span>Items ({totalCount})</span>
        </div>
      </header>

      {error && (
        <p className="error-message">{error}</p>
      )}

      {successMessage && (
        <p className="success-message">{successMessage}</p>
      )}

      {!cart?.items?.length ? (
        <section className="empty-cart">
          <p>Your cart is empty.</p>

          <Link to="/restaurants" className="primary-btn">
            Continue Shopping
          </Link>
        </section>
      ) : (
        <div className="cart-grid">

          <section className="cart-items" aria-label="Cart items">

            {cart.items.map((item) => {
              const image = getMenuItemImage(item)

              return (
              <article
                key={item.itemId}
                className="cart-item-card"
              >

                <div className="cart-item-main">
                  <div className="cart-item-thumb">
                    <FoodImage
                      src={image.src}
                      fallback={image.fallback}
                      alt={item.name || 'Cart item'}
                      loading="lazy"
                    />
                  </div>

                  <div className="item-info">
                    <h2>{item.name}</h2>

                    <p>
                      {formatEGP(item.unitFinalPriceCents)} per item
                    </p>

                    {item.unitDiscountCents > 0 && (
                      <small>
                        Discount: {formatEGP(item.unitDiscountCents)}
                      </small>
                    )}
                  </div>
                </div>

                <div className="item-controls">

                  <div
                    className="qty-stepper"
                    role="group"
                    aria-label={item.name}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        updateQuantity(item.itemId, item.quantity - 1)
                      }
                      disabled={
                        updating ||
                        cart.status !== 'active' ||
                        item.quantity <= 1
                      }
                    >
                      −
                    </button>

                    <span>{item.quantity}</span>

                    <button
                      type="button"
                      onClick={() =>
                        updateQuantity(item.itemId, item.quantity + 1)
                      }
                      disabled={
                        updating ||
                        cart.status !== 'active' ||
                        item.quantity >= 99
                      }
                    >
                      +
                    </button>
                  </div>

                  <strong className="line-total">
                    {formatEGP(item.lineFinalPriceCents)}
                  </strong>

                  <button
                    type="button"
                    onClick={() => removeItem(item.itemId)}
                    className="remove-btn"
                    disabled={
                      updating || cart.status !== 'active'
                    }
                  >
                    Remove
                  </button>

                </div>

              </article>
              )
            })}

          </section>

          <aside className="order-summary" aria-label="Order Summary">

            <h2>Order Summary</h2>

            <dl>

              <div>
                <dt>Subtotal ({totalCount} items)</dt>
                <dd>{formatEGP(subtotal)}</dd>
              </div>

              <div>
                <dt>Discount</dt>
                <dd>- {formatEGP(discount)}</dd>
              </div>

              <div className="summary-total">
                <dt>Total</dt>
                <dd>{formatEGP(total)}</dd>
              </div>

            </dl>

            <button
              type="button"
              onClick={handleCheckout}
              className="primary-btn"
              disabled={
                !cart.items.length ||
                cart.status !== 'active' ||
                checkoutLoading
              }
            >
              {checkoutLoading
                ? 'Processing...'
                : 'Proceed to Checkout'}
            </button>

            {cart.status !== 'active' && (
              <p className="error-message">
                This cart is no longer active.
              </p>
            )}

            <Link to="/restaurants" className="secondary-link">
              Continue Shopping
            </Link>

          </aside>

        </div>
      )}

    </main>
  )
}