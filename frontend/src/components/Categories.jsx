import { Link } from 'react-router-dom'
import './Categories.css'

const categories = [
  { icon: '🥩', name: 'Kebda & Sandwiches', filter: 'Kebda & Sandwiches' },
  { icon: '🌯', name: 'Shawarma', filter: 'Shawarma' },
  { icon: '🍔', name: 'Burgers', filter: 'Burgers' },
  { icon: '🍗', name: 'Chicken', filter: 'Chicken' },
  { icon: '🍕', name: 'Pizza', filter: 'Pizza' },
  { icon: '🍲', name: 'Koshary & Egyptian Food', filter: 'Koshary' },
  { icon: '🍟', name: 'Fast Food', filter: 'Fast Food' },
  { icon: '🍽️', name: 'All Restaurants', filter: '' },
]

function Categories() {
  return (
    <section className="categories-section" id="categories">
      <div className="container">

        <div className="categories-heading">
          <span>DISCOVER YOUR FAVORITE</span>
          <h2>Explore Flavors</h2>
          <p>
            Find exactly what you're craving from your favorite local spots.
          </p>
        </div>

        <div className="row g-4">
          {categories.map((category) => {
            const to = category.filter
              ? `/restaurants?category=${encodeURIComponent(category.filter)}`
              : '/restaurants'

            return (
              <div className="col-6 col-md-4 col-lg-3" key={category.name}>
                <Link to={to} className="category-card">
                  <div className="category-icon">
                    {category.icon}
                  </div>

                  <h5>{category.name}</h5>
                </Link>
              </div>
            )
          })}
        </div>

      </div>
    </section>
  )
}

export default Categories
