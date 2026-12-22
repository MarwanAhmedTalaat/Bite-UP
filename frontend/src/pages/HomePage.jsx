import Navbar from '../components/layout/Navbar'
import Hero from '../components/Hero'
import Categories from '../components/Categories'
import Restaurants from '../components/Restaurants'
import StudentFuel from '../components/StudentFuel'
import Footer from '../components/layout/Footer'

function HomePage() {
  return (
    <div className="app">
      <Navbar />
      <Hero />
      <Categories />
      <Restaurants />
      <StudentFuel />
      <Footer />
    </div>
  )
}

export default HomePage