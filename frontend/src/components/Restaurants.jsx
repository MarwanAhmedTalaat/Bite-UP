import './Restaurants.css'
import { Link } from 'react-router-dom'

const restaurants = [
  {
    name: 'Kebda El Fallah',
    category: 'Kebda & Sausage',
    description: 'Enjoy delicious Egyptian sandwiches and local favorites.',
    icon: '🥩',
  },
  {
    name: 'Harm Shawarma',
    category: 'Shawarma',
    description: 'Fresh and tasty shawarma made just the way you like.',
    icon: '🌯',
  },
  {
    name: 'Hot Chicken',
    category: 'Chicken',
    description: 'Crispy chicken meals for your hungry moments.',
    icon: '🍗',
  },
  {
    name: 'Italiano Restaurant',
    category: 'Pizza & Pasta',
    description: 'Enjoy delicious Italian food and fresh pizza.',
    icon: '🍕',
  },
  {
    name: 'Koshar El Sheikh',
    category: 'Koshary & Egyptian Food',
    description: 'Traditional Egyptian koshary with amazing taste.',
    icon: '🍲',
  },
  {
    name: 'Safi El Sham',
    category: 'Shawarma',
    description: 'Discover delicious Syrian meals and sandwiches.',
    icon: '🥙',
  },
  {
    name: 'Arous El Sham',
    category: 'Shawarma',
    description: 'Enjoy your favorite Syrian food and flavors.',
    icon: '🥙',
  },
  {
    name: 'Ahl El Sham',
    category: 'Shawarma',
    description: 'Fresh meals and tasty local favorites.',
    icon: '🍽️',
  },
]

function Restaurants() {
  return (
    <section className="restaurants-section" id="restaurants">
      <div className="container">

        <div className="restaurants-heading">
          <span>VERIFIED LOCAL DIRECTORY</span>
          <h2>Popular Picks for Students</h2>
          <p>
            Discover the most loved restaurants around New Nubaria.
          </p>
        </div>

        <div className="row g-4">
          {restaurants.map((restaurant, index) => (
            <div className="col-md-6 col-lg-3" key={index}>
              <div className="restaurant-card">

                <div className="restaurant-image">
                  <span>{restaurant.icon}</span>
                </div>

                <div className="restaurant-info">
                  <span className="restaurant-category">
                    {restaurant.category}
                  </span>

                  <h5>{restaurant.name}</h5>

                  <p>{restaurant.description}</p>

                  <Link
  to={`/restaurants/${restaurant.name.toLowerCase().replace(/\s+/g, '-')}`}
  className="restaurant-button"
>
  View Restaurant
</Link>
                </div>

              </div>
            </div>
          ))}
        </div>

      </div>
    </section>
  )
}

export default Restaurants