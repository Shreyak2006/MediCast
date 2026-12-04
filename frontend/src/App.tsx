import { useEffect } from 'react'
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom'
import NavBar from './components/NavBar'
import { useAuth } from './context/useAuth'
import AdminPage from './pages/AdminPage'
import CalculatorPage from './pages/CalculatorPage'
import DashboardPage from './pages/DashboardPage'
import InventoryPage from './pages/InventoryPage'
import LandingPage from './pages/LandingPage'
import LoginPage from './pages/LoginPage'
import OrganizationInfoPage from './pages/OrganizationInfoPage'
import OrganizationPage from './pages/OrganizationPage'
import ProfilePage from './pages/ProfilePage'
import SettingsPage from './pages/SettingsPage'
import SignupPage from './pages/SignupPage'

function LoadingScreen() {
  return (
    <div
      className="flex min-h-screen items-center justify-center px-6"
      role="status"
      aria-live="polite"
    >
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 animate-pulse items-center justify-center rounded-md bg-accent text-sm font-bold text-canvas motion-reduce:animate-none">
          M
        </span>
        <div>
          <p className="text-sm font-medium text-ink">Loading your workspace</p>
          <p className="mt-0.5 text-xs text-muted">Checking your sign-in…</p>
        </div>
      </div>
    </div>
  )
}

function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [pathname])

  return null
}

function RequireAuth() {
  const { user, isLoading } = useAuth()

  if (isLoading) {
    return <LoadingScreen />
  }

  if (!user) {
    return <Navigate to="/login" replace />
  }

  return <Outlet />
}

function AuthLayout() {
  return (
    <div className="min-h-screen">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-accent focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-canvas focus:outline-none"
      >
        Skip to content
      </a>
      <NavBar />
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-6xl px-4 py-8 outline-none sm:px-6 sm:py-10"
      >
        <Outlet />
      </main>
    </div>
  )
}

function RequireOrganization() {
  const { organization } = useAuth()

  if (!organization) {
    return <Navigate to="/organization" replace />
  }

  return <Outlet />
}

function AdminOnly() {
  const { role } = useAuth()

  if (role !== 'admin') {
    return <Navigate to="/dashboard" replace />
  }

  return <Outlet />
}

function App() {
  return (
    <div className="min-h-screen text-ink">
      <ScrollToTop />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/signup" element={<SignupPage />} />

        <Route element={<RequireAuth />}>
          <Route element={<AuthLayout />}>
            <Route path="organization" element={<OrganizationPage />} />
            <Route path="settings" element={<SettingsPage />} />

            <Route element={<RequireOrganization />}>
              <Route path="dashboard" element={<DashboardPage />} />
              <Route path="inventory" element={<InventoryPage />} />
              <Route path="calculator" element={<CalculatorPage />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="organization-info" element={<OrganizationInfoPage />} />

              <Route element={<AdminOnly />}>
                <Route path="admin" element={<AdminPage />} />
              </Route>
            </Route>
          </Route>
        </Route>

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </div>
  )
}

export default App
