import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation, useParams, useSearchParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import { getMyOrderById } from '../services/orderService'
import FoodImage from '../components/FoodImage'
import { getMenuItemImage } from '../utils/foodAssets'
import './OrderConfirmationPage.css'

const STATUS_META = {
  pending: {
    label: 'ORDER PLACED',
    tone: 'success',
    title: 'Thank You for Your Order!',
    subtitle:
      'Your order has been received by the kitchen. Keep your reference handy for hand-off in New Nubaria City.',
  },
  accepted: {
    label: 'ORDER ACCEPTED',
    tone: 'success',
    title: 'Your Order Is Confirmed!',
    subtitle:
      'The kitchen has accepted your order. Keep your reference handy for hand-off in New Nubaria City.',
  },
  preparing: {
    label: 'PREPARING',
    tone: 'success',
    title: 'Your Order Is Being Prepared!',
    subtitle:
      'The kitchen is preparing your food. Keep your reference handy for hand-off in New Nubaria City.',
  },
  ready: {
    label: 'READY FOR HAND-OFF',
    tone: 'success',
    title: 'Your Order Is Ready!',
    subtitle:
      'Head to the hand-off counter and share your order reference to collect your order.',
  },
  completed: {
    label: 'COMPLETED',
    tone: 'success',
    title: 'Order Completed!',
    subtitle:
      'Thank you for ordering with Bite UP. Here is your completed order summary.',
  },
  cancelled: {
    label: 'CANCELLED',
    tone: 'danger',
    title: 'Order Cancelled',
    subtitle: 'This order has been cancelled.',
  },
  rejected: {
    label: 'REJECTED',
    tone: 'danger',
    title: 'Order Unavailable',
    subtitle: 'Unfortunately the restaurant could not fulfill this order.',
  },
}

function formatCents(cents) {
  const numeric = Number(cents)
  if (!Number.isFinite(numeric)) return null
  return (numeric / 100).toFixed(2)
}

function getHydratedOrder(state) {
  if (!state || typeof state !== 'object') return null
  if (state.order && typeof state.order === 'object') return state.order
  if (state.createdOrder && typeof state.createdOrder === 'object') {
    return state.createdOrder
  }
  if (state._id || state.id || Array.isArray(state.items)) return state
  return null
}

function getErrorInfo(err) {
  const status = err?.status
  if (status === 401 || status === 403) {
    return {
      kind: 'unauthorized',
      title: 'Sign in required to view this order',
      message:
        err?.message ||
        'You are not authorized to view this order. Please sign in with the account that placed it.',
    }
  }
  if (status === 404) {
    return {
      kind: 'missing',
      title: 'Order not found',
      message:
        err?.message ||
        'We could not find an order matching this reference.',
    }
  }
  return {
    kind: 'error',
    title: 'Unable to load order details',
    message:
      err?.message ||
      'Something went wrong while retrieving your order confirmation.',
  }
}

/**
 * Generates a deterministic 11x11 visual QR-style matrix from the order reference
 * so the hand-off accordion renders a crisp SVG without external dependencies.
 */
function buildQrMatrix(seedText) {
  const size = 11
  const text = String(seedText || 'ORDER')
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }

  const cells = []
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      const inTopLeft = r < 3 && c < 3
      const inTopRight = r < 3 && c >= size - 3
      const inBottomLeft = r >= size - 3 && c < 3

      if (inTopLeft || inTopRight || inBottomLeft) {
        const lr = r >= size - 3 ? r - (size - 3) : r
        const lc = c >= size - 3 ? c - (size - 3) : c
        const isBorder = lr === 0 || lr === 2 || lc === 0 || lc === 2
        const isCenter = lr === 1 && lc === 1
        if (isBorder || isCenter) {
          cells.push({ r, c })
        }
        continue
      }

      hash ^= (r * 31 + c * 17) & 0xff
      hash = Math.imul(hash, 16777619)
      if ((hash >>> 0) % 2 === 0) {
        cells.push({ r, c })
      }
    }
  }
  return { size, cells }
}

function OrderConfirmationPage() {
  const location = useLocation()
  const params = useParams()
  const [searchParams] = useSearchParams()

  const hydratedOrder = useMemo(
    () => getHydratedOrder(location.state),
    [location.state]
  )

  const orderId =
    params.orderId ||
    searchParams.get('orderId') ||
    searchParams.get('id') ||
    hydratedOrder?._id ||
    hydratedOrder?.id ||
    ''

  const restaurantId =
    params.restaurantId ||
    searchParams.get('restaurantId') ||
    location.state?.restaurantId ||
    hydratedOrder?.restaurantId ||
    hydratedOrder?.restaurant?._id ||
    ''

  const shouldFetch = !hydratedOrder && Boolean(orderId)

  const [fetchedOrder, setFetchedOrder] = useState(null)
  const [fetchError, setFetchError] = useState(null)
  const [fetching, setFetching] = useState(shouldFetch)
  const [copied, setCopied] = useState(false)
  const [qrOpen, setQrOpen] = useState(false)
  const [itemsOpen, setItemsOpen] = useState(false)

  useEffect(() => {
    if (!shouldFetch) {
      return undefined
    }

    let cancelled = false

    getMyOrderById({ orderId, restaurantId })
      .then((result) => {
        if (cancelled) return
        if (!result) {
          setFetchError({
            kind: 'missing',
            title: 'Order not found',
            message: 'We could not find details for this order.',
          })
          return
        }
        setFetchError(null)
        setFetchedOrder(result)
      })
      .catch((err) => {
        if (cancelled) return
        setFetchError(getErrorInfo(err))
      })
      .finally(() => {
        if (!cancelled) setFetching(false)
      })

    return () => {
      cancelled = true
    }
  }, [shouldFetch, orderId, restaurantId])

  const order = hydratedOrder || fetchedOrder
  const loading = shouldFetch && fetching && !order && !fetchError

  let errorInfo = fetchError
  if (!hydratedOrder && !orderId) {
    errorInfo = {
      kind: 'missing',
      title: 'No order reference found',
      message:
        'We could not find an order to display. You can check your recent orders in your profile.',
    }
  }

  const orderReference =
    order?.orderNumber || order?.reference || order?._id || order?.id || ''

  const statusKey = String(order?.status || 'pending').toLowerCase()
  const statusMeta = STATUS_META[statusKey] || {
    label: String(order?.status || 'ORDER PLACED').toUpperCase(),
    tone: 'success',
    title: 'Thank You for Your Order!',
    subtitle:
      'Your order details are shown below. Keep your reference handy for hand-off in New Nubaria City.',
  }

  const restaurantName =
    order?.restaurant?.name ||
    order?.restaurantName ||
    location.state?.restaurantName ||
    'Restaurant'

  const items = Array.isArray(order?.items) ? order.items : []
  const totalItemCount = items.reduce(
    (sum, item) => sum + Number(item?.quantity || 1),
    0
  )

  const totalCents = order?.totals?.totalCents ?? order?.totalCents
  const subtotalCents = order?.totals?.subtotalCents ?? order?.subtotalCents
  const discountCents = order?.totals?.discountCents ?? order?.discountCents

  const formattedTotal = formatCents(totalCents)
  const formattedSubtotal = formatCents(subtotalCents)
  const formattedDiscount =
    Number(discountCents) > 0 ? formatCents(discountCents) : null

  const qrMatrix = useMemo(
    () => buildQrMatrix(orderReference),
    [orderReference]
  )

  async function handleCopyReference() {
    if (!orderReference) return
    try {
      await navigator.clipboard.writeText(String(orderReference))
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  function handlePrint() {
    window.print()
  }

  return (
    <div className="order-confirmation-page">
      <Navbar />

      <main className="order-confirmation-main">
        <div className="container order-confirmation-container">
          <nav className="order-breadcrumb no-print" aria-label="Breadcrumb">
            <Link to="/">Home</Link>
            <span aria-hidden="true">/</span>
            <Link to="/profile">Orders</Link>
            <span aria-hidden="true">/</span>
            <span className="order-breadcrumb-current">Order Confirmation</span>
          </nav>

          {loading && (
            <section className="order-confirmation-card order-state-card">
              <div className="order-spinner" aria-hidden="true" />
              <h1>Loading Your Order...</h1>
              <p>Fetching your order confirmation details.</p>
            </section>
          )}

          {!loading && errorInfo && (
            <section className="order-confirmation-card order-state-card">
              <div className="order-status-icon is-danger" aria-hidden="true">
                <span className="order-status-icon-circle">!</span>
              </div>
              <h1>{errorInfo.title}</h1>
              <p className="order-state-message">{errorInfo.message}</p>

              <div className="order-actions-row">
                {errorInfo.kind === 'unauthorized' ? (
                  <Link to="/signin" className="order-btn order-btn-primary">
                    Sign In
                  </Link>
                ) : (
                  <Link to="/profile" className="order-btn order-btn-primary">
                    Track in My Profile
                  </Link>
                )}

                <Link to="/" className="order-btn order-btn-secondary">
                  Back to Home
                </Link>
              </div>
            </section>
          )}

          {!loading && !errorInfo && order && (
            <section className="order-confirmation-card">
              <div
                className={`order-status-icon ${
                  statusMeta.tone === 'danger' ? 'is-danger' : 'is-success'
                }`}
                aria-hidden="true"
              >
                <span className="order-status-icon-circle">
                  {statusMeta.tone === 'danger' ? (
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
                      <path
                        d="M7 7l10 10M17 7L7 17"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                      />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 24 24" width="22" height="22" fill="none">
                      <path
                        d="M6 12.5l4 4L18 8.5"
                        stroke="currentColor"
                        strokeWidth="2.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  )}
                </span>
              </div>

              <span
                className={`order-status-pill ${
                  statusMeta.tone === 'danger' ? 'is-danger' : 'is-success'
                }`}
              >
                {statusMeta.label}
              </span>

              <h1 className="order-confirmation-title">{statusMeta.title}</h1>
              <p className="order-confirmation-subtitle">
                {statusMeta.subtitle}
              </p>

              {/* Order Reference Bar */}
              <div className="order-reference-bar">
                <div className="order-reference-label">
                  <svg
                    viewBox="0 0 24 24"
                    width="16"
                    height="16"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M6 3h12v18l-2.5-1.5L13 21l-2.5-1.5L8 21l-2-1.5V3z"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinejoin="round"
                    />
                    <path
                      d="M9 8h6M9 12h6M9 16h4"
                      stroke="currentColor"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span>ORDER REFERENCE</span>
                </div>

                <div className="order-reference-value-group">
                  <span className="order-reference-code">
                    {orderReference || '—'}
                  </span>
                  {orderReference && (
                    <button
                      type="button"
                      className="order-copy-btn no-print"
                      onClick={handleCopyReference}
                    >
                      <svg
                        viewBox="0 0 24 24"
                        width="14"
                        height="14"
                        fill="none"
                        aria-hidden="true"
                      >
                        <rect
                          x="9"
                          y="9"
                          width="11"
                          height="11"
                          rx="2"
                          stroke="currentColor"
                          strokeWidth="1.7"
                        />
                        <path
                          d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1"
                          stroke="currentColor"
                          strokeWidth="1.7"
                          strokeLinecap="round"
                        />
                      </svg>
                      <span>{copied ? 'Copied' : 'Copy'}</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Order Summary Box */}
              <div className="order-summary-box">
                <div className="order-summary-grid">
                  <div className="order-summary-cell">
                    <span className="order-summary-label">RESTAURANT</span>
                    <strong className="order-summary-value">
                      {restaurantName}
                    </strong>
                  </div>

                  <div className="order-summary-cell">
                    <span className="order-summary-label">ITEMS</span>
                    <strong className="order-summary-value">
                      {totalItemCount}{' '}
                      {totalItemCount === 1 ? 'item' : 'items'}
                    </strong>
                  </div>

                  <div className="order-summary-cell order-summary-total">
                    <span className="order-summary-label">TOTAL PAYABLE</span>
                    <strong className="order-summary-price">
                      {formattedTotal !== null ? `${formattedTotal} EGP` : '—'}
                    </strong>
                  </div>
                </div>

                <div className="order-payment-row">
                  <div className="order-payment-method">
                    <svg
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      fill="none"
                      aria-hidden="true"
                    >
                      <rect
                        x="3"
                        y="6"
                        width="18"
                        height="12"
                        rx="2"
                        stroke="currentColor"
                        strokeWidth="1.7"
                      />
                      <circle
                        cx="12"
                        cy="12"
                        r="2.5"
                        stroke="currentColor"
                        strokeWidth="1.7"
                      />
                    </svg>
                    <span>Cash on Hand-off (Info Only)</span>
                  </div>
                  <span className="order-payment-note">
                    Pay in cash when you receive your order
                  </span>
                </div>

                {items.length > 0 && (
                  <div className="order-items-section">
                    <button
                      type="button"
                      className="order-items-toggle no-print"
                      onClick={() => setItemsOpen((prev) => !prev)}
                      aria-expanded={itemsOpen}
                    >
                      <span>
                        {itemsOpen ? 'Hide Order Items' : 'View Order Items'} (
                        {items.length})
                      </span>
                      <span
                        className={`order-chevron ${itemsOpen ? 'is-open' : ''}`}
                        aria-hidden="true"
                      >
                        ▾
                      </span>
                    </button>

                    <div
                      className={`order-items-list ${
                        itemsOpen ? 'is-open' : ''
                      }`}
                    >
                      {items.map((item, idx) => {
                        const qty = Number(item?.quantity || 1)
                        const lineCents =
                          item?.lineTotalCents ??
                          item?.totalCents ??
                          (item?.unitPriceCents != null
                            ? Number(item.unitPriceCents) * qty
                            : item?.priceCents != null
                              ? Number(item.priceCents) * qty
                              : null)
                        const formattedLine = formatCents(lineCents)
                        const itemImage = getMenuItemImage(item, {
                          name: item?.name || item?.itemName,
                        })

                        return (
                          <div
                            className="order-item-row"
                            key={item?._id || item?.id || `${item?.name}-${idx}`}
                          >
                            <span className="order-item-main">
                              <span className="order-item-thumb">
                                <FoodImage
                                  src={itemImage.src}
                                  fallback={itemImage.fallback}
                                  alt={item?.name || item?.itemName || 'Menu item'}
                                  loading="lazy"
                                />
                              </span>
                              <span className="order-item-name">
                                <span className="order-item-qty">{qty}×</span>{' '}
                                {item?.name || item?.itemName || 'Menu Item'}
                              </span>
                            </span>
                            {formattedLine !== null && (
                              <span className="order-item-price">
                                {formattedLine} EGP
                              </span>
                            )}
                          </div>
                        )
                      })}

                      {(formattedSubtotal !== null ||
                        formattedDiscount !== null) && (
                        <div className="order-totals-breakdown">
                          {formattedSubtotal !== null && (
                            <div className="order-item-row order-subtotal-row">
                              <span>Subtotal</span>
                              <span>{formattedSubtotal} EGP</span>
                            </div>
                          )}
                          {formattedDiscount !== null && (
                            <div className="order-item-row order-discount-row">
                              <span>Discount</span>
                              <span>-{formattedDiscount} EGP</span>
                            </div>
                          )}
                          {formattedTotal !== null && (
                            <div className="order-item-row order-grand-total-row">
                              <span>Total</span>
                              <span>{formattedTotal} EGP</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Hand-off QR Reference Accordion */}
              <div className="order-qr-accordion">
                <button
                  type="button"
                  className="order-qr-trigger"
                  onClick={() => setQrOpen((prev) => !prev)}
                  aria-expanded={qrOpen}
                >
                  <span className="order-qr-trigger-left">
                    <svg
                      viewBox="0 0 24 24"
                      width="16"
                      height="16"
                      fill="none"
                      aria-hidden="true"
                    >
                      <path
                        d="M4 4h6v6H4V4zm10 0h6v6h-6V4zM4 14h6v6H4v-6zm10 2h2v2h-2v-2zm4-2h2v6h-6v-2h4v-4z"
                        fill="currentColor"
                      />
                    </svg>
                    <span>Hand-off QR Reference</span>
                  </span>
                  <span
                    className={`order-chevron ${qrOpen ? 'is-open' : ''}`}
                    aria-hidden="true"
                  >
                    ▾
                  </span>
                </button>

                {qrOpen && (
                  <div className="order-qr-panel">
                    <svg
                      className="order-qr-svg"
                      viewBox={`0 0 ${qrMatrix.size} ${qrMatrix.size}`}
                      width="120"
                      height="120"
                      role="img"
                      aria-label={`Hand-off reference code for ${orderReference}`}
                    >
                      <rect
                        width={qrMatrix.size}
                        height={qrMatrix.size}
                        fill="#ffffff"
                      />
                      {qrMatrix.cells.map((cell) => (
                        <rect
                          key={`${cell.r}-${cell.c}`}
                          x={cell.c}
                          y={cell.r}
                          width="1"
                          height="1"
                          fill="#29212A"
                        />
                      ))}
                    </svg>
                    <div className="order-qr-meta">
                      <strong>{orderReference || '—'}</strong>
                      <span>
                        Show this reference at hand-off for {restaurantName}.
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="order-actions-row no-print">
                <Link to="/profile" className="order-btn order-btn-primary">
                  <svg
                    viewBox="0 0 24 24"
                    width="16"
                    height="16"
                    fill="none"
                    aria-hidden="true"
                  >
                    <rect
                      x="4"
                      y="5"
                      width="16"
                      height="14"
                      rx="2"
                      stroke="currentColor"
                      strokeWidth="1.8"
                    />
                    <path
                      d="M8 9h8M8 13h5"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                    />
                  </svg>
                  <span>Track in My Profile</span>
                </Link>

                <Link to="/" className="order-btn order-btn-secondary">
                  <svg
                    viewBox="0 0 24 24"
                    width="16"
                    height="16"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M4 10.5L12 4l8 6.5V20a1 1 0 01-1 1h-5v-6h-4v6H5a1 1 0 01-1-1v-9.5z"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinejoin="round"
                    />
                  </svg>
                  <span>Back to Home</span>
                </Link>

                <button
                  type="button"
                  className="order-btn order-btn-ghost"
                  onClick={handlePrint}
                >
                  <svg
                    viewBox="0 0 24 24"
                    width="16"
                    height="16"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M7 8V4h10v4M6 17H4a2 2 0 01-2-2v-4a2 2 0 012-2h16a2 2 0 012 2v4a2 2 0 01-2 2h-2"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                    <rect
                      x="7"
                      y="14"
                      width="10"
                      height="6"
                      rx="1"
                      stroke="currentColor"
                      strokeWidth="1.7"
                    />
                  </svg>
                  <span>Print Receipt</span>
                </button>
              </div>
            </section>
          )}
        </div>
      </main>

      <Footer />
    </div>
  )
}

export default OrderConfirmationPage
