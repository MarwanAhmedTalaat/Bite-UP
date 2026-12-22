import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import './RestaurantsPage.css'
import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { getRestaurants } from '../services/restaurantService'

function RestaurantsPage() {
    console.log('RestaurantsPage is rendering')
    const [restaurants, setRestaurants] = useState([])
    const [loading, setLoading] = useState(true)
    const [error, setError] = useState('')
    const [searchTerm, setSearchTerm] = useState('')
    const [selectedCategory, setSelectedCategory] = useState('All Restaurants')
    const [selectedDistrict, setSelectedDistrict] = useState('All Districts')
    const [sortOption, setSortOption] = useState('recommended')
    
    useEffect(() => {
  console.log('Restaurants useEffect started')


  async function fetchRestaurants() {
    console.log('Starting API request')

    try {
      setLoading(true)
      const data = await getRestaurants()

      console.log('Restaurants API Data:', data)
      setRestaurants(data)
    } catch (err) {
      console.error('Restaurants API Error:', err)
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  fetchRestaurants()
}, [])
    const filteredRestaurants = restaurants.filter((restaurant) => {
  const matchesSearch =
    restaurant.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
    restaurant.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
    restaurant.description.toLowerCase().includes(searchTerm.toLowerCase())

  const categoryKeywords = {
  'Kebda & Sandwiches': ['kebda', 'sausage'],
  'Shawarma': ['shawarma'],
  'Burgers': ['burger'],
  'Chicken': ['chicken'],
  'Pizza': ['pizza'],
  'Koshary': ['koshary'],
  'Fast Food': ['fast food', 'fried chicken', 'burger'],
  'Seafood': ['seafood']
}

const matchesCategory =
  selectedCategory === 'All Restaurants' ||
  categoryKeywords[selectedCategory]?.some((keyword) =>
    restaurant.category.toLowerCase().includes(keyword) ||
    restaurant.name.toLowerCase().includes(keyword)
  )

  const matchesDistrict =
    selectedDistrict === 'All Districts' ||
    restaurant.area === selectedDistrict

  return matchesSearch && matchesCategory && matchesDistrict
})

const sortedRestaurants = [...filteredRestaurants].sort((a, b) => {
  if (sortOption === 'az') {
    return a.name.localeCompare(b.name)
  }

  if (sortOption === 'za') {
    return b.name.localeCompare(a.name)
  }

  return 0
})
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
            <span>Home</span>
            <span>/</span>
            <span>Restaurants</span>
          </div>

          {/* Page Heading */}
          <div className="page-heading">

  <div className="page-heading-content">
    <span>NUBARIA STUDENT DINING GUIDE</span>

    <h1>Find Your Favorite Meal</h1>

    <p>
      Browse verified local restaurants across New Nubariyah and West Nubaria.
      Handpicked quick bites, student classics, and regional favorites.
    </p>
  </div>

  <div className="campus-pro-tip">
    <span>💡 CAMPUS PRO-TIP</span>
    <p>
      Kebda & Shawarma joints offer the fastest prep between classes.
    </p>
  </div>

</div>
          </div>
          
{/* Search and Sort */}
<div className="container">

  <div className="restaurant-search-bar">

  <input
    type="text"
    placeholder="Search by restaurant name or food type..."
    value={searchTerm}
    onChange={(e) => setSearchTerm(e.target.value)}
  />

  <select
    value={selectedDistrict}
    onChange={(e) => setSelectedDistrict(e.target.value)}
  >
    <option value="All Districts">All Districts (14 spots)</option>
    <option value="New Nubariyah">New Nubaria</option>
    <option value="West Nubariyah">West Nubaria</option>
  </select>

  <select
  value={sortOption}
  onChange={(e) => setSortOption(e.target.value)}
>
  <option value="recommended">Sort: Recommended</option>
  <option value="az">Sort: Name A-Z</option>
  <option value="za">Sort: Name Z-A</option>
</select>

</div>

{/* Categories Filter */}
<div className="restaurant-filters">
    

  {[
    'All Restaurants',
    'Kebda & Sandwiches',
    'Shawarma',
    'Burgers',
    'Chicken',
    'Pizza',
    'Koshary',
    'Fast Food',
    'Seafood'
  ].map((category) => (
    <button
      key={category}
      className={`filter-btn ${
        selectedCategory === category ? 'active' : ''
      }`}
      onClick={() => setSelectedCategory(category)}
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
    <span>Nubaria Hub</span>

    <span>
      District: {selectedDistrict === 'All Districts' ? 'All' : selectedDistrict}
    </span>

    <span>Student Quick Bites</span>

    <button
      onClick={() => {
        setSearchTerm('')
        setSelectedCategory('All Restaurants')
        setSelectedDistrict('All Districts')
        setSortOption('recommended')
      }}
    >
      Reset All
    </button>
  </div>

</div>
{/* Restaurants Grid */}
<div className="row g-4">

  {sortedRestaurants.map((restaurant, index) =>  (
    <div className="col-lg-3 col-md-6" key={index}>

      <div className="listing-card">

        <div className="listing-image">
          <span>{restaurant.icon}</span>
          <small>{restaurant.area}</small>
        </div>

       <div className="listing-info">
  <span className="listing-category">{restaurant.category}</span>

  <h5>{restaurant.name}</h5>

  <p>{restaurant.description}</p>

  <div className="listing-details">
    <span>📍 {restaurant.area}</span>
    <span>🕒 {restaurant.prepTime}</span>
  </div>

  <Link
  to={`/restaurants/${restaurant.name.toLowerCase().replace(/\s+/g, '-')}`}
  className="listing-button"
>
  View Restaurant
</Link>
</div>

      </div>

    </div>
  ))}
       
               </div>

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