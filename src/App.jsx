import { Navigate, Route, Routes } from 'react-router-dom'
import Layout from './components/Layout.jsx'
import AdminPage from './pages/AdminPage.jsx'
import AssistantPage from './pages/AssistantPage.jsx'
import ComparePage from './pages/ComparePage.jsx'
import HomePage from './pages/HomePage.jsx'
import LoginPage from './pages/LoginPage.jsx'
import PricesPage from './pages/PricesPage.jsx'
import SubmitPage from './pages/SubmitPage.jsx'
import TrendsPage from './pages/TrendsPage.jsx'

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<HomePage />} />
        <Route path="/compare" element={<ComparePage />} />
        <Route path="/trends" element={<TrendsPage />} />
        <Route path="/assistant" element={<AssistantPage />} />
        <Route path="/prices" element={<PricesPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/submit" element={<SubmitPage />} />
        <Route path="/admin" element={<AdminPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  )
}
