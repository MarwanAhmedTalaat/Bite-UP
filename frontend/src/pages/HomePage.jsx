import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import Navbar from '../components/layout/Navbar'
import Hero from '../components/Hero'
import Categories from '../components/Categories'
import Restaurants from '../components/Restaurants'
import StudentFuel from '../components/StudentFuel'
import { AboutSection, ContactSection } from '../components/AboutContact'
import Footer from '../components/layout/Footer'

function HomePage() {
  const location = useLocation()

  // Scroll to #about or #contact after navigation from another page.
  useEffect(() => {
    if (!location.hash) return undefined

    const id = decodeURIComponent(location.hash.slice(1))
    if (!id) return undefined

    const frame = requestAnimationFrame(() => {
      const target = document.getElementById(id)
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' })
      }
    })

    return () => cancelAnimationFrame(frame)
  }, [location.hash])

  return (
    <div className="app">
      <Navbar />
      <Hero />
      <Categories />
      <Restaurants />
      <StudentFuel />
      <AboutSection />
      <ContactSection />
      <Footer />
    </div>
  )
}

export default HomePage
