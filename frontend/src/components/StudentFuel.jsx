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
          in New Nubariya City.
        </p>
      </div>

      <a href="/restaurants" className="student-fuel-button">
        Explore Restaurants
      </a>

    </div>
  </div>
</section>

)
}

export default StudentFuel