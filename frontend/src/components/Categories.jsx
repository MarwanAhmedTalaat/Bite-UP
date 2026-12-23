import { Link } from 'react-router-dom'
import { CATEGORY_IMAGES } from '../utils/foodAssets'
import './Categories.css'

const categories = [
  {
    icon: '🥩',
    name: 'Kebda & Sandwiches',
    filter: 'Kebda & Sandwiches',
    image: CATEGORY_IMAGES['Kebda & Sandwiches'],
  },
  {
    icon: '🌯',
    name: 'Shawarma',
    filter: 'Shawarma',
    image: CATEGORY_IMAGES.Shawarma,
  },
  {
    icon: '🍔',
    name: 'Burgers',
    filter: 'Burgers',
    image: CATEGORY_IMAGES.Burgers,
  },
  {
    icon: '🍗',
    name: 'Chicken',
    filter: 'Chicken',
    image: CATEGORY_IMAGES.Chicken,
  },
  {
    icon: '🍕',
    name: 'Pizza',
    filter: 'Pizza',
    image: CATEGORY_IMAGES.Pizza,
  },
  {
    icon: '🍲',
    name: 'Koshary & Egyptian Food',
    filter: 'Koshary',
    image: CATEGORY_IMAGES['Koshary & Egyptian Food'],
  },
  {
    icon: '🍟',
    name: 'Fast Food',
    filter: 'Fast Food',
    image: CATEGORY_IMAGES['Fast Food'],
  },
  {
    icon: '🍽️',
    name: 'All Restaurants',
    filter: '',
    image: CATEGORY_IMAGES['All Restaurants'],
  },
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
                  <div className="category-image">
                    <img
                      src={category.image}
                      alt=""
                      loading="lazy"
                      decoding="async"
                    />
                  </div>

                  <div className="category-body">
                    <span className="category-icon" aria-hidden="true">
                      {category.icon}
                    </span>

                    <h5>{category.name}</h5>
                  </div>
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
