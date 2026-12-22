import logo from '../../assets/logo.jpg'
import { Link } from 'react-router-dom'
import './Navbar.css'

function Navbar() {
  return (
    <nav className="navbar navbar-expand-lg bg-white px-4 py-3">
      <div className="container-fluid">

        {/* Logo */}
        <Link
          className="navbar-brand d-flex align-items-center gap-2"
          to="/"
        >
          <img src={logo} alt="Fill the Tank Logo" height="55" />

          <div>
            <strong>Fill the Tank</strong>
            <small className="d-block text-muted">
              NUBARIA FOOD HUB
            </small>
          </div>
        </Link>

        {/* Mobile Toggle */}
        <button
          className="navbar-toggler"
          type="button"
          data-bs-toggle="collapse"
          data-bs-target="#navbarContent"
          aria-controls="navbarContent"
          aria-expanded="false"
          aria-label="Toggle navigation"
        >
          <span className="navbar-toggler-icon"></span>
        </button>

        {/* Navbar Links */}
        <div className="collapse navbar-collapse" id="navbarContent">

          <ul className="navbar-nav mx-auto mb-2 mb-lg-0">

            <li className="nav-item">
              <Link className="nav-link" to="/restaurants">
                Restaurants
              </Link>
            </li>

            <li className="nav-item">
              <a className="nav-link" href="#about">About Us</a>
            </li>

            <li className="nav-item">
              <a className="nav-link" href="#contact">Contact</a>
            </li>

          </ul>

          {/* Right Side */}
          <div className="d-flex align-items-center gap-3">

            <span className="text-muted small">
              New Nubaria & West
            </span>

            <a href="#cart" className="nav-link">
              Cart
            </a>

            <Link to="/signin" className="nav-link">
                Sign In
            </Link>

            <Link to="/signup" className="btn signup-nav-btn">
             Create Account
            </Link>

            <Link to="/restaurants" className="btn btn-danger">
              Explore Restaurants
            </Link>

          </div>
        </div>
      </div>
    </nav>
  )
}

export default Navbar