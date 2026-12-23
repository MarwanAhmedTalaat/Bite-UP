import { BrowserRouter, Routes, Route } from 'react-router-dom'
import HomePage from './pages/HomePage'
import RestaurantsPage from './pages/RestaurantsPage'
import SignInPage from './pages/SignInPage'
import SignUpPage from './pages/SignUpPage'
import CustomerProfilePage from './pages/CustomerProfilePage'
import RestaurantDetailsPage from './pages/RestaurantDetailsPage'
import RestaurantOwnerDashboard from './pages/RestaurantOwnerDashboard'
import AdminDashboard from './pages/AdminDashboard'
import OrderConfirmationPage from './pages/OrderConfirmationPage'
import ForgotPasswordPage from './pages/ForgotPasswordPage'
import CartPage from './pages/CartPage'
import AboutContactPage from './pages/AboutContactPage'
import RestaurantApplicationPage from './pages/RestaurantApplicationPage'

function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/restaurants" element={<RestaurantsPage />} />
        <Route path="/about" element={<AboutContactPage section="about" />} />
        <Route path="/contact" element={<AboutContactPage section="contact" />} />
        <Route path="/partner-with-us" element={<RestaurantApplicationPage />} />
        <Route path="/owner/activate" element={<RestaurantApplicationPage />} />
        <Route path="/signin" element={<SignInPage />} />
        <Route path="/signup" element={<SignUpPage />} />
        <Route path="/profile" element={<CustomerProfilePage />} />
        <Route
          path="/restaurants/:restaurantSlug"
          element={<RestaurantDetailsPage />}
        />
        <Route path="/owner/dashboard" element={<RestaurantOwnerDashboard />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />
        <Route path="/admin/dashboard" element={<AdminDashboard />} />
        <Route path="/orders/confirmation" element={<OrderConfirmationPage />} />
        <Route
          path="/orders/:orderId/confirmation"
          element={<OrderConfirmationPage />}
        />
        <Route
          path="/restaurants/:restaurantId/orders/:orderId/confirmation"
          element={<OrderConfirmationPage />}
        />
        <Route path="/cart" element={<CartPage />} />
      </Routes>
    </BrowserRouter>
  )
}

export default App
