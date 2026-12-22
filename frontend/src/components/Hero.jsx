import './Hero.css'
 function Hero() {
  return (
    <section className="hero-section">
      <div className="container">
        <div className="row align-items-center">

          {/* Hero Content */}
          <div className="col-lg-7">
            <span className="hero-badge">
              Student Dining & Local Favorites • New Nubaria
            </span>

            <h1 className="hero-title">
              Your Favorite Food,
              <br />
              Just Around the Corner
            </h1>

            <p className="hero-description">
              Simple, student-friendly local food discovery with Fill the Tank
              across New Nubaria and West Nubaria.
            </p>

            {/* Search Bar */}
            <div className="hero-search">
              <input
                type="text"
                placeholder="Search by restaurant name or food category"
              />

              <button type="button">
                Search
              </button>
            </div>

            {/* Buttons */}
            <div className="hero-buttons">
              <a href="#restaurants" className="btn btn-primary">
                Explore Restaurants
              </a>

              <a href="#categories" className="btn btn-outline-secondary">
                Browse Categories
              </a>
            </div>
          </div>

          {/* Hero Image */}
          <div className="col-lg-5">
            <div className="hero-image-placeholder">
              <span>Food Image</span>
            </div>
          </div>

        </div>
      </div>
    </section>
  )
}

export default Hero