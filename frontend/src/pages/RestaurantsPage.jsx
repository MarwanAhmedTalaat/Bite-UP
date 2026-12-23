import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import { getRestaurants } from '../services/restaurantService'
import './RestaurantsPage.css'

const CATEGORY_OPTIONS = [
  'All Restaurants',
  'Kebda & Sandwiches',
  'Shawarma',
  'Burgers',
  'Chicken',
  'Pizza',
  'Koshary',
  'Fast Food',
  'Seafood',
]

const CATEGORY_KEYWORDS = {
  'Kebda & Sandwiches': ['kebda', 'sandwich', 'sausage'],
  Shawarma: ['shawarma'],
  Burgers: ['burger'],
  Chicken: ['chicken'],
  Pizza: ['pizza'],
  Koshary: ['koshary', 'koshari'],
  'Fast Food': ['fast food', 'fried chicken', 'burger', 'sandwich', 'fries'],
  Seafood: ['seafood', 'fish', 'shrimp'],
}

const SORT_OPTIONS = [
  { value: 'recommended', label: 'Sort: Recommended' },
  { value: 'az', label: 'Sort: Name A-Z' },
  { value: 'za', label: 'Sort: Name Z-A' },
  { value: 'open', label: 'Sort: Open First' },
]

const CATEGORY_ICONS = {
  'Kebda & Sandwiches': '🥩',
  Shawarma: '🌯',
  Burgers: '🍔',
  Chicken: '🍗',
  Pizza: '🍕',
  Koshary: '🍲',
  'Fast Food': '🍟',
  Seafood: '🦐',
}

function normalizeText(value) {
  return String(value ?? '').trim()
}

// Normalize place names around "New Nubaria City".
function normalizePlace(value) {
  const text = normalizeText(value)
  if (!text) return ''

  return text
    .replace(/\bnew\s+nubari?yah?(?:\s+city)?/gi, 'New Nubaria City')
    .replace(/\bwest\s+nubari?yah?(?:\s+city)?/gi, 'West Nubaria')
    .replace(/\s+/g, ' ')
}

function getRestaurantDistrict(restaurant) {
  const address = restaurant?.address ?? {}
  return (
    normalizePlace(
      address.district ??
        restaurant?.district ??
        restaurant?.area ??
        address.city ??
        restaurant?.city
    ) || 'New Nubaria City'
  )
}

function getRestaurantArea(restaurant) {
  const address = restaurant?.address ?? {}
  const district = normalizePlace(
    address.district ?? restaurant?.district ?? restaurant?.area
  )
  const city = normalizePlace(address.city ?? restaurant?.city)

  if (district && city) {
    return district.toLowerCase() === city.toLowerCase()
      ? district
      : `${district}, ${city}`
  }

  return district || city || 'New Nubaria City'
}

function getRestaurantTags(restaurant) {
  const tags = restaurant?.tags
  if (Array.isArray(tags)) return tags.join(' ')
  return typeof tags === 'string' ? tags : ''
}

function decorateRestaurant(restaurant) {
  const name = normalizeText(restaurant?.name)
  const description = normalizeText(restaurant?.description)
  const category = normalizeText(restaurant?.category ?? restaurant?.foodType)
  const tags = getRestaurantTags(restaurant)

  return {
    raw: restaurant,
    name,
    description,
    category,
    tags,
    district: getRestaurantDistrict(restaurant),
    area: getRestaurantArea(restaurant),
    isOpen: typeof restaurant?.isOpen === 'boolean' ? restaurant.isOpen : null,
    prepTime: normalizeText(restaurant?.prepTime),
  }
}

function matchesCategory(restaurant, selectedCategory) {
  if (selectedCategory === 'All Restaurants') return true

  const keywords = CATEGORY_KEYWORDS[selectedCategory]

  if (!keywords) {
    return restaurant.category.toLowerCase() === selectedCategory.toLowerCase()
  }

  const haystack = `${restaurant.name} ${restaurant.category} ${restaurant.tags}`.toLowerCase()
  return keywords.some((keyword) => haystack.includes(keyword))
}

function RestaurantsPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [restaurants, setRestaurants] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true

    async function fetchRestaurants() {
      try {
        setLoading(true)
        const data = await getRestaurants()
        if (active) {
          setRestaurants(Array.isArray(data) ? data : [])
        }
      } catch (err) {
        if (active) {
          setError(err?.message || 'Failed to load restaurants.')
        }
      } finally {
        if (active) {
          setLoading(false)
        }
      }
    }

    fetchRestaurants()

    return () => {
      active = false
    }
  }, [])

  const query = searchParams.get('q') ?? ''
  const rawCategory = normalizeText(searchParams.get('category'))
  const selectedCategory =
    CATEGORY_OPTIONS.find(
      (option) => option.toLowerCase() === rawCategory.toLowerCase()
    ) ||
    rawCategory ||
    'All Restaurants'
  const selectedDistrict = normalizeText(searchParams.get('district')) || 'All Districts'
  const rawSort = normalizeText(searchParams.get('sort')).toLowerCase()
  const sortOption = SORT_OPTIONS.some((option) => option.value === rawSort)
    ? rawSort
    : 'recommended'

  const decoratedRestaurants = useMemo(
    () => restaurants.map((restaurant) => decorateRestaurant(restaurant)),
    [restaurants]
  )

  const districtOptions = useMemo(() => {
    const values = new Set(
      decoratedRestaurants.map((restaurant) => restaurant.district)
    )

    if (selectedDistrict !== 'All Districts') {
      values.add(selectedDistrict)
    }

    return Array.from(values).sort((a, b) => a.localeCompare(b))
  }, [decoratedRestaurants, selectedDistrict])

  const filteredRestaurants = useMemo(() => {
    const needle = query.trim().toLowerCase()

    const list = decoratedRestaurants.filter((restaurant) => {
      const matchesSearch =
        !needle ||
        restaurant.name.toLowerCase().includes(needle) ||
        restaurant.description.toLowerCase().includes(needle) ||
        restaurant.category.toLowerCase().includes(needle) ||
        restaurant.tags.toLowerCase().includes(needle)

      const matchesDistrict =
        selectedDistrict === 'All Districts' ||
        restaurant.district.toLowerCase() === selectedDistrict.toLowerCase()

      return (
        matchesSearch &&
        matchesCategory(restaurant, selectedCategory) &&
        matchesDistrict
      )
    })

    return list.sort((a, b) => {
      if (sortOption === 'az') return a.name.localeCompare(b.name)
      if (sortOption === 'za') return b.name.localeCompare(a.name)
      if (sortOption === 'open') {
        return (
          Number(Boolean(b.isOpen)) - Number(Boolean(a.isOpen)) ||
          a.name.localeCompare(b.name)
        )
      }
      return 0
    })
  }, [decoratedRestaurants, query, selectedCategory, selectedDistrict, sortOption])

  function updateFilters(updates) {
    const next = new URLSearchParams(searchParams)

    Object.entries(updates).forEach(([key, value]) => {
      const cleanValue = typeof value === 'string' ? value : ''
      const isDefault =
        (key === 'q' && !cleanValue.trim()) ||
        (key === 'category' && cleanValue === 'All Restaurants') ||
        (key === 'district' && cleanValue === 'All Districts') ||
        (key === 'sort' && cleanValue === 'recommended')

      if (isDefault) {
        next.delete(key)
      } else {
        next.set(key, cleanValue)
      }
    })

    setSearchParams(next, { replace: true })
  }

  function resetFilters() {
    setSearchParams(new URLSearchParams(), { replace: true })
  }

  if (loading) {
    return (
      <>
        <Navbar />
        <div className="container text-center py-5">
          <p>Loading restaurants...</p>
        </div>
        <Footer />
      </>
    )
  }

  if (error) {
    return (
      <>
        <Navbar />
        <div className="container text-center py-5">
          <p className="text-danger">{error}</p>
        </div>
        <Footer />
      </>
    )
  }

  return (
    <div className="app">
      <Navbar />

      <main className="restaurants-page">

        {/* Breadcrumb */}
        <div className="container">
          <div className="page-breadcrumb">
            <Link to="/">Home</Link>
            <span>/</span>
            <span>Restaurants</span>
          </div>

          {/* Page Heading */}
          <div className="page-heading">
            <div className="page-heading-content">
              <h1>Find Your Favorite Meal</h1>

              <p>
                Browse verified local restaurants across New Nubaria City.
                Handpicked quick bites, student classics, and regional favorites.
              </p>
            </div>
          </div>
        </div>

        <div className="container">

          {/* Search and Sort */}
          <div className="restaurant-search-bar">

            <input
              type="text"
              placeholder="Search by restaurant name or food type..."
              aria-label="Search restaurants"
              value={query}
              onChange={(event) => updateFilters({ q: event.target.value })}
            />

            <select
              aria-label="Filter by district"
              value={selectedDistrict}
              onChange={(event) => updateFilters({ district: event.target.value })}
            >
              <option value="All Districts">
                All Districts ({decoratedRestaurants.length} spots)
              </option>
              {districtOptions.map((district) => (
                <option key={district} value={district}>
                  {district}
                </option>
              ))}
            </select>

            <select
              aria-label="Sort restaurants"
              value={sortOption}
              onChange={(event) => updateFilters({ sort: event.target.value })}
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>

          </div>

          {/* Categories Filter */}
          <div className="restaurant-filters">
            {CATEGORY_OPTIONS.map((category) => (
              <button
                key={category}
                type="button"
                className={`filter-btn ${
                  selectedCategory === category ? 'active' : ''
                }`}
                onClick={() => updateFilters({ category })}
              >
                {category}
              </button>
            ))}
          </div>

          {/* Restaurants Count */}
          <div className="restaurants-count">

            <span>
              Showing {filteredRestaurants.length} Local Spots
            </span>

            <div className="restaurants-count-actions">
              <span>
                {filteredRestaurants.length} of {decoratedRestaurants.length} spots
              </span>

              <span>
                District: {selectedDistrict === 'All Districts' ? 'All' : selectedDistrict}
              </span>

              <span>
                {selectedCategory === 'All Restaurants'
                  ? 'All categories'
                  : selectedCategory}
              </span>

              <button type="button" onClick={resetFilters}>
                Reset All
              </button>
            </div>

          </div>

          {/* Restaurants Grid */}
          {filteredRestaurants.length === 0 ? (
            <div className="restaurants-empty">
              <p>No restaurants match your filters.</p>
              <button type="button" onClick={resetFilters}>
                Reset All
              </button>
            </div>
          ) : (
            <div className="row g-4">
              {filteredRestaurants.map((restaurant) => (
                <div className="col-lg-3 col-md-6" key={restaurant.raw?._id ?? restaurant.name}>
                  <div className="listing-card">

                    <div className="listing-image">
                      <span>
                        {restaurant.raw?.icon ||
                          CATEGORY_ICONS[restaurant.category] ||
                          CATEGORY_ICONS[
                            Object.keys(CATEGORY_ICONS).find((key) =>
                              restaurant.category
                                .toLowerCase()
                                .includes(key.toLowerCase())
                            )
                          ] ||
                          '🍽️'}
                      </span>
                      <small>{restaurant.district}</small>
                    </div>

                    <div className="listing-info">
                      <span className="listing-category">
                        {restaurant.category || 'Local Restaurant'}
                      </span>

                      <h5>{restaurant.name || 'Unnamed Restaurant'}</h5>

                      <p>
                        {restaurant.description ||
                          'A local favorite in New Nubaria City.'}
                      </p>

                      <div className="listing-details">
                        <span>📍 {restaurant.area}</span>
                        <span>
                          {restaurant.isOpen === true && '🟢 Open now'}
                          {restaurant.isOpen === false && '🔴 Closed'}
                          {restaurant.isOpen === null &&
                            `🕒 ${restaurant.prepTime || 'Local favorite'}`}
                        </span>
                      </div>

                      <Link
                        to={`/restaurants/${(restaurant.name || '')
                          .toLowerCase()
                          .replace(/\s+/g, '-')}`}
                        className="listing-button"
                      >
                        View Restaurant
                      </Link>
                    </div>

                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Delivery & Pickup Notice */}
          <div className="delivery-notice">
            <div className="delivery-icon">🛵</div>

            <div className="delivery-text">
              <h3>Hungry? We've Got You Covered!</h3>
              <p>
                Choose your favorite local restaurant and check the available
                delivery and pickup options.
              </p>
            </div>
          </div>

        </div>
      </main>

      <Footer />
    </div>
  )
}

export default RestaurantsPage
