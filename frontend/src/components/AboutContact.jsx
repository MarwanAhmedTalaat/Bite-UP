import { useState } from 'react'
import { Link } from 'react-router-dom'
import './AboutContact.css'

export function AboutSection() {
  return (
    <section className="about-section" id="about">
      <div className="container">
        <div className="about-grid">
          <div className="about-copy">
            <span className="about-eyebrow">ABOUT FILL THE TANK</span>
            <h2>Local Food Made Simple in New Nubaria City</h2>
            <p>
              Fill the Tank helps students and residents in New Nubaria City and
              West Nubaria find trusted local restaurants, compare quick meals,
              and order with less effort.
            </p>
            <p>
              We focus on the spots people come back to: kebda sandwiches,
              shawarma, burgers, koshary, and late-night student favorites.
            </p>

            <div className="about-actions">
              <Link to="/restaurants" className="about-primary-btn">
                Explore Restaurants
              </Link>
              <Link to="/contact" className="about-secondary-btn">
                Contact Us
              </Link>
            </div>
          </div>

          <div className="about-highlights">
            <div className="about-highlight-card">
              <strong>New Nubaria City</strong>
              <span>Local restaurants and student favorites near you.</span>
            </div>
            <div className="about-highlight-card">
              <strong>One Simple Hub</strong>
              <span>Browse, filter, and choose your next meal in one place.</span>
            </div>
            <div className="about-highlight-card">
              <strong>Built for Students</strong>
              <span>Quick bites, clear prices in EGP, and fast ordering.</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}

const initialForm = {
  name: '',
  email: '',
  message: '',
}

export function ContactSection() {
  const [form, setForm] = useState(initialForm)
  const [errors, setErrors] = useState({})
  const [feedback, setFeedback] = useState('')
  const [submitting, setSubmitting] = useState(false)

  function handleChange(event) {
    const { name, value } = event.target
    setForm((current) => ({ ...current, [name]: value }))
    setErrors((current) => ({ ...current, [name]: '' }))
    setFeedback('')
  }

  function validate() {
    const nextErrors = {}
    const name = form.name.trim()
    const email = form.email.trim()
    const message = form.message.trim()

    if (name.length < 2) {
      nextErrors.name = 'Please enter your name.'
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      nextErrors.email = 'Please enter a valid email address.'
    }

    if (message.length < 10) {
      nextErrors.message = 'Please write a message of at least 10 characters.'
    }

    return nextErrors
  }

  async function handleSubmit(event) {
    event.preventDefault()

    const nextErrors = validate()
    setErrors(nextErrors)

    if (Object.keys(nextErrors).length > 0) {
      setFeedback('')
      return
    }

    setSubmitting(true)
    setFeedback('')

    // No backend endpoint for contact messages yet. Show a local confirmation.
    await new Promise((resolve) => setTimeout(resolve, 300))

    setSubmitting(false)
    setForm(initialForm)
    setFeedback('Thank you! Your message is ready. Our team will contact you soon.')
  }

  return (
    <section className="contact-section" id="contact">
      <div className="container">
        <div className="contact-grid">
          <div className="contact-info">
            <span className="contact-eyebrow">CONTACT FILL THE TANK</span>
            <h2>We Are Here to Help</h2>
            <p>
              Have a question about a restaurant, an order, or a partnership?
              Send us a message and we will get back to you.
            </p>

            <ul className="contact-info-list">
              <li>
                <strong>Address</strong>
                <span>New Nubaria City, Beheira, Egypt</span>
              </li>
              <li>
                <strong>Email</strong>
                <span>support@fillthetank.com</span>
              </li>
              <li>
                <strong>Hours</strong>
                <span>Daily, 10:00 AM – 2:00 AM</span>
              </li>
            </ul>
          </div>

          <form className="contact-form" onSubmit={handleSubmit} noValidate>
            <h3>Send a Message</h3>

            {feedback && (
              <div className="contact-feedback" role="status">
                {feedback}
              </div>
            )}

            <div className="contact-field">
              <label htmlFor="contact-name">Name</label>
              <input
                id="contact-name"
                name="name"
                type="text"
                value={form.name}
                onChange={handleChange}
                placeholder="Your full name"
              />
              {errors.name && <small className="contact-error">{errors.name}</small>}
            </div>

            <div className="contact-field">
              <label htmlFor="contact-email">Email</label>
              <input
                id="contact-email"
                name="email"
                type="email"
                value={form.email}
                onChange={handleChange}
                placeholder="you@example.com"
              />
              {errors.email && <small className="contact-error">{errors.email}</small>}
            </div>

            <div className="contact-field">
              <label htmlFor="contact-message">Message</label>
              <textarea
                id="contact-message"
                name="message"
                rows="4"
                value={form.message}
                onChange={handleChange}
                placeholder="How can we help?"
              />
              {errors.message && (
                <small className="contact-error">{errors.message}</small>
              )}
            </div>

            <button type="submit" className="contact-submit-btn" disabled={submitting}>
              {submitting ? 'Sending...' : 'Send Message'}
            </button>
          </form>
        </div>
      </div>
    </section>
  )
}
