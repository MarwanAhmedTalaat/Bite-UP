import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { HERO_IMAGE } from '../utils/foodAssets'
import './Hero.css'

function Hero() {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')

  function handleSubmit(event) {
    event.preventDefault()

    const trimmed = query.trim()
    if (trimmed) {
      navigate(`/restaurants?q=${encodeURIComponent(trimmed)}`)
    } else {
      navigate('/restaurants')
    }
  }

  return (
    <section className="hero-section">
      <div className="container">
        <div className="row align-items-center">

          {/* Hero Content */}
          <div className="col-lg-7">
            <span className="hero-badge">
              Student Dining &amp; Local Favorites • New Nubaria City
            </span>

            <h1 className="hero-title">
              Your Favorite Food,
              <br />
              Just Around the Corner
            </h1>

            <p className="hero-description">
              Simple, student-friendly local food discovery with Fill the Tank
              across New Nubaria City and West Nubaria.
            </p>

            {/* Search Bar */}
            <form className="hero-search" onSubmit={handleSubmit} role="search">
              <input
                type="text"
                placeholder="Search by restaurant name or food category"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                aria-label="Search restaurants"
              />

              <button type="submit">
                Search
              </button>
            </form>

            {/* Buttons */}
            <div className="hero-buttons">
              <Link to="/restaurants" className="btn btn-primary">
                Explore Restaurants
              </Link>

              <a href="#categories" className="btn btn-outline-secondary">
                Browse Categories
              </a>
            </div>
          </div>

          {/* Hero Image */}
          <div className="col-lg-5">
            <div className="hero-image-frame">
              <img
                src={HERO_IMAGE}
                alt="Fresh local meals from Fill the Tank"
                className="hero-image"
                loading="eager"
                decoding="async"
              />
              <span className="hero-image-badge">Fresh local favorites</span>
            </div>
          </div>

        </div>
      </div>
    </section>
  )
}

export default Hero
