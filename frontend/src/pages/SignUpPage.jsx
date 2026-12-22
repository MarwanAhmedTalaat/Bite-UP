import { useState } from 'react'
import { register } from '../services/authService'
import { Link } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import logo from '../assets/logo.jpg'

import './SignUpPage.css'

function SignUpPage() {
  const [firstName, setFirstName] = useState('')
  const [lastName, setLastName] = useState('')
  const [email, setEmail] = useState('')
  const [phone, setPhone] = useState('')
  const [password, setPassword] = useState('')
  const [acceptedTerms, setAcceptedTerms] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState('')

  const handleSubmit = async (e) => {
  e.preventDefault();

  setError('');
  setSuccess('');

  // Check password length
  if (password.length < 8) {
    setError('Password must be at least 8 characters.');
    return;
  }

  // Check terms
  if (!acceptedTerms) {
    setError('Please accept the Terms of Service and Privacy Policy.');
    return;
  }

 // Validate first and last name
if (firstName.trim().length < 2 || lastName.trim().length < 2) {
  setError('First name and last name must be at least 2 characters.');
  return;
}

  try {
    setLoading(true);

    await register({
  firstName: firstName.trim(),
  lastName: lastName.trim(),
  email: email.trim(),
  phone: phone.trim(),
  password,
});

    setSuccess('Account created successfully! You can now sign in.');

  } catch (err) {
    setError(err.message || 'Something went wrong. Please try again.');
  } finally {
    setLoading(false);
  }
};

  return (
    <div className="signup-page">
      <Navbar />

      <section className="signup-section">
        <div className="signup-card">

          <img
            src={logo}
            alt="Fill the Tank Logo"
            className="signup-logo"
          />

          <h2>Create Your Account</h2>

          <form onSubmit={handleSubmit}>
            
            {error && (
  <div className="alert alert-danger" role="alert">
    {error}
  </div>
)}

{success && (
  <div className="alert alert-success" role="alert">
    {success}
  </div>
)}

            <div className="signup-form-group">
  <label>First Name *</label>
  <input
    type="text"
    placeholder="Enter your first name"
    value={firstName}
    onChange={(e) => setFirstName(e.target.value)}
    required
  />
</div>

<div className="signup-form-group">
  <label>Last Name *</label>
  <input
    type="text"
    placeholder="Enter your last name"
    value={lastName}
    onChange={(e) => setLastName(e.target.value)}
    required
  />
</div>

            <div className="signup-form-group">
  <label>Email Address *</label>
  <input
    type="email"
    placeholder="Enter your email address"
    value={email}
    onChange={(e) => setEmail(e.target.value)}
    required
  />
</div>

<div className="signup-form-group">
  <label>Mobile Number *</label>
  <input
    type="tel"
    placeholder="Enter your mobile number"
    value={phone}
    onChange={(e) => setPhone(e.target.value)}
    required
  />
</div>

            <div className="signup-form-group">
              <label>Password *</label>
              <input
                type="password"
                placeholder="Create a password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            <div className="signup-terms">
              <input
                type="checkbox"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                required
              />

              <label>
                I agree all <a href="/terms">Terms of Service</a> and
                <a href="/privacy"> Privacy Policy</a>.
              </label>
            </div>

            <button
          type="submit"
          className="signup-submit-btn"
          disabled={loading}>
           {loading ? 'Creating Account...' : 'Create Account'}
            </button>
          </form>

          <div className="signup-divider">
            <span>Or continue with</span>
          </div>

          <button type="button" className="signup-google-btn">
            Sign up with Google
          </button>

          <p className="signup-login-text">
            Already have an account?
            <Link to="/signin"> Sign In</Link>
          </p>

        </div>
      </section>

      <Footer />
    </div>
  )
}

export default SignUpPage