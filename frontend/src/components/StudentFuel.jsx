import { Link } from 'react-router-dom'
import './StudentFuel.css'

function StudentFuel() {
return (
<section className="student-fuel-section">
<div className="container">
<div className="student-fuel-content">

      <div className="student-fuel-text">
        <span className="student-fuel-badge">
          STUDENT FUEL
        </span>

        <h2>
          Hungry between classes or late at night?
        </h2>

        <p>
          Explore our complete list of local restaurants
          in New Nubaria City.
        </p>
      </div>

      <Link to="/restaurants" className="student-fuel-button">
        Explore Restaurants
      </Link>

    </div>
  </div>
</section>

)
}

export default StudentFuel