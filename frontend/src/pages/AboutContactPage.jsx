import Navbar from '../components/layout/Navbar'
import Footer from '../components/layout/Footer'
import { AboutSection, ContactSection } from '../components/AboutContact'

function AboutContactPage({ section }) {
  return (
    <div className="app">
      <Navbar />
      <main>
        {section === 'contact' ? <ContactSection /> : <AboutSection />}
      </main>
      <Footer />
    </div>
  )
}

export default AboutContactPage
