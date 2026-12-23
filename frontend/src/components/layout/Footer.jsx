import { Link } from 'react-router-dom'
import logo from '../../assets/logo.jpg'
import './Footer.css'

function Footer() {
  return (
    <footer className="footer-section">
      <div className="container">

        <div className="row g-4">

          {/* Brand */}
          <div className="col-lg-4 col-md-12 footer-brand-col">
            <div className="footer-brand">
              <img src={logo} alt="Fill the Tank Logo" />

              <div>
                <h3 className="footer-logo">Fill the Tank</h3>
                <span className="footer-subtitle">NUBARIA FOOD HUB</span>
              </div>
            </div>

            <p className="footer-description">
              Your favorite local food destination with Fill the Tank.
              Discover restaurants around New Nubaria City and West Nubaria.
            </p>

            <p className="footer-address">
              New Nubaria City, Beheira, Egypt
            </p>
          </div>

          {/* Explore */}
          <div className="col-lg-2 col-md-4 col-6">
            <h5>Explore</h5>
            <ul>
              <li><Link to="/">Home</Link></li>
              <li><Link to="/restaurants">Restaurants</Link></li>
              <li><Link to="/about">About Us</Link></li>
              <li><Link to="/contact">Contact</Link></li>
            </ul>
          </div>

          {/* Account */}
          <div className="col-lg-3 col-md-4 col-6">
            <h5>Account</h5>
            <ul>
              <li><Link to="/signin">Sign In</Link></li>
              <li><Link to="/signup">Create Account</Link></li>
              <li><Link to="/profile">My Profile</Link></li>
              <li><Link to="/cart">My Cart</Link></li>
            </ul>
          </div>

          {/* Support */}
          <div className="col-lg-3 col-md-4 col-6">
            <h5>Support</h5>
            <ul>
              <li><Link to="/contact">Contact Us</Link></li>
              <li><Link to="/partner-with-us">Partner With Us</Link></li>
              <li><Link to="/about">About Fill the Tank</Link></li>
              <li><Link to="/restaurants">Explore Food</Link></li>
            </ul>
          </div>

        </div>

        <hr />

        <div className="footer-bottom">
          <p>© 2026 Fill the Tank. All rights reserved.</p>
          <p>Made with ❤️ for Nubaria Students • New Nubaria City</p>
        </div>

      </div>
    </footer>
  )
}

export default Footer
