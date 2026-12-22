import './Categories.css'

const categories = [
  { icon: '🥩', name: 'Kebda & Sausage' },
  { icon: '🌯', name: 'Shawarma' },
  { icon: '🍔', name: 'Burgers' },
  { icon: '🍗', name: 'Chicken' },
  { icon: '🍕', name: 'Pizza' },
  { icon: '🍲', name: 'Koshary & Egyptian Food' },
  { icon: '🍟', name: 'Fast Food' },
  { icon: '🍽️', name: 'All Restaurants' },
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
          {categories.map((category, index) => (
            <div className="col-6 col-md-4 col-lg-3" key={index}>
              <div className="category-card">
                <div className="category-icon">
                  {category.icon}
                </div>

                <h5>{category.name}</h5>
              </div>
            </div>
          ))}
        </div>

      </div>
    </section>
  )
}

export default Categories