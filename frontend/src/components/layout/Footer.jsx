import './Footer.css'
import logo from '../../assets/logo.jpg'

 function Footer() {
  return (
    <footer className="footer-section">
      <div className="container">

        <div className="row g-4">

          {/* Brand */}
          <div className="footer-brand">
  <img src={logo} alt="Fill the Tank Logo" />

  <div>
    <h3 className="footer-logo">Fill the Tank</h3>
    <span className="footer-subtitle">NUBARIA FOOD HUB</span>
  </div>


            <p className="footer-description">
              Your favorite local food destination.
              Discover restaurants and enjoy the best
              flavors around New Nubaria.
            </p>
          </div>

          {/* Explore */}
          <div className="col-lg-2 col-md-6">
            <h5>Explore</h5>
            <ul>
              <li><a href="#restaurants">Restaurants</a></li>
              <li><a href="#categories">Categories</a></li>
              <li><a href="#about">About Us</a></li>
            </ul>
          </div>

          {/* Student Access */}
          <div className="col-lg-3 col-md-6">
            <h5>Student Access</h5>
            <ul>
              <li><a href="#signin">Sign In</a></li>
              <li><a href="#cart">My Cart</a></li>
              <li><a href="#restaurants">Explore Food</a></li>
            </ul>
          </div>

          {/* Support */}
          <div className="col-lg-3 col-md-6">
            <h5>Support</h5>
            <ul>
              <li><a href="#contact">Contact Us</a></li>
              <li><a href="#help">Help Center</a></li>
              <li><a href="#partner">Partner With Us</a></li>
            </ul>
          </div>

        </div>

        <hr />

        <div className="footer-bottom">
          <p>© 2026 Fill the Tank. All rights reserved.</p>
          <p>Made with ❤️ for Nubaria Students</p>
        </div>

      </div>
    </footer>
  )
}

export default Footer