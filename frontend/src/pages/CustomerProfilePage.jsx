import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import { getProfile, updateProfile } from '../services/profileService'
import './CustomerProfilePage.css'

function CustomerProfilePage() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [isEditing, setIsEditing] = useState(false)
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [saving, setSaving] = useState(false)
  const [editMessage, setEditMessage] = useState('')

  useEffect(() => {
    async function loadProfile() {
      const token = sessionStorage.getItem('accessToken')

      if (!token) {
  setError('Please sign in to view your profile.')
  setLoading(false)
  return
}

      try {
        const response = await getProfile()
        setUser(response.data.user)
      } catch (err) {
        setError(err.message || 'Failed to load your profile.')
      } finally {
        setLoading(false)
      }
    }

    loadProfile()
  }, [])

  function handleEdit() {
    setFirstName(user.firstName || '')
    setLastName(user.lastName || '')
    setEditMessage('')
    setIsEditing(true)
  }

  async function handleSave(e) {
    e.preventDefault()

    if (firstName.trim().length < 3 || firstName.trim().length > 20) {
  setEditMessage('First name must be between 3 and 20 characters.')
  return
}

if (lastName.trim().length < 3 || lastName.trim().length > 40) {
  setEditMessage('Last name must be between 3 and 40 characters.')
  return
}

    try {
      setSaving(true)
      setEditMessage('')

      const response = await updateProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
      })

      setUser(response.data.user)
      setIsEditing(false)
      setEditMessage('Profile updated successfully!')
    } catch (err) {
      setEditMessage(err.message || 'Failed to update profile.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="customer-profile-page">
      <Navbar />

      <main className="container">
        <div className="profile-page-header">
          <h1>My Account</h1>
          <p>Manage your profile and track your orders.</p>
        </div>

        {loading && (
          <div className="profile-message">
            Loading your profile...
          </div>
        )}

        {error && (
          <div className="profile-message">
            <p>{error}</p>
            <Link to="/signin" className="profile-signin-btn">
              Sign In
            </Link>
          </div>
        )}

      {user && (
  <section className="profile-info-card">
    <div className="profile-avatar">
      {user.avatar ? (
        <img src={user.avatar} alt="Profile" />
      ) : (
        `${user.firstName?.[0] || ''}${user.lastName?.[0] || ''}`
      )}
    </div>

    <div className="profile-user-info">
      {isEditing ? (
        <form onSubmit={handleSave} className="profile-edit-form">
          <h2>Edit Your Profile</h2>
          <p className="profile-subtitle">
            Update your personal information.
          </p>

          <div className="mb-3">
            <label>First Name</label>
            <input
              type="text"
              className="form-control"
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
            />
          </div>

          <div className="mb-3">
            <label>Last Name</label>
            <input
              type="text"
              className="form-control"
              value={lastName}
              onChange={(e) => setLastName(e.target.value)}
            />
          </div>

          {editMessage && (
            <p className="profile-edit-message">{editMessage}</p>
          )}

          <div className="profile-actions">
            <button
              type="submit"
              className="profile-btn profile-save-btn"
              disabled={saving}
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>

            <button
              type="button"
              className="profile-btn profile-cancel-btn"
              onClick={() => {
                setIsEditing(false)
                setEditMessage('')
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <h2>{user.firstName} {user.lastName}</h2>

          <span className="profile-role">{user.role}</span>

          <div className="profile-details">
            <p>
              <strong>Account Status:</strong> {user.accountStatus}
            </p>

            <p>
              <strong>Member Since:</strong>{' '}
              {user.createdAt
                ? new Date(user.createdAt).toLocaleDateString()
                : 'Not available'}
            </p>
          </div>

          <button
            className="profile-btn profile-edit-btn"
            onClick={handleEdit}
          >
            Edit Profile
          </button>

          {editMessage && (
            <p className="profile-edit-message">{editMessage}</p>
          )}
        </>
      )}
    </div>
  </section>
)}
      </main>

      <Footer />
    </div>
  )
}

export default CustomerProfilePage