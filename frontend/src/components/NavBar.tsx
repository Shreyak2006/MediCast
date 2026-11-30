import { useEffect, useRef, useState } from 'react'
import { NavLink } from 'react-router-dom'
import { useAuth } from '../context/useAuth'

function linkClass(isActive: boolean) {
  return `rounded-lg px-3 py-2 text-sm font-medium transition-colors motion-reduce:transition-none ${
    isActive ? 'bg-accent-soft/80 text-accent' : 'text-muted hover:bg-surface hover:text-ink'
  }`
}

function getInitials(name: string | undefined) {
  const trimmed = name?.trim()

  if (!trimmed) return '?'

  return trimmed
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

function NavBar() {
  const { user, organization, role, logout } = useAuth()
  const menuRef = useRef<HTMLDivElement>(null)
  const [isMenuOpen, setIsMenuOpen] = useState(false)

  useEffect(() => {
    if (!isMenuOpen) return

    function handleMouseDown(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false)
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setIsMenuOpen(false)
      }
    }

    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)

    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isMenuOpen])

  async function handleLogout() {
    setIsMenuOpen(false)
    try {
      await logout()
    } finally {
      window.location.replace('/')
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-surface backdrop-blur-xl">
      <nav className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-4 sm:gap-6">
          <NavLink to="/dashboard" className="group flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-md bg-accent text-sm font-bold text-canvas ">
              M
            </span>
            <span className="text-lg font-semibold tracking-tight text-ink">MediCast</span>
          </NavLink>

          {organization && (
            <div className="flex flex-wrap items-center gap-1 rounded-md bg-paper p-1">
              <NavLink to="/dashboard" className={({ isActive }) => linkClass(isActive)}>
                Dashboard
              </NavLink>
              <NavLink to="/inventory" className={({ isActive }) => linkClass(isActive)}>
                Inventory
              </NavLink>
              <NavLink to="/calculator" className={({ isActive }) => linkClass(isActive)}>
                Calculate
              </NavLink>
              <NavLink to="/organization-info" className={({ isActive }) => linkClass(isActive)}>
                Organization
              </NavLink>
              {role === 'admin' && (
                <NavLink to="/admin" className={({ isActive }) => linkClass(isActive)}>
                  Admin
                </NavLink>
              )}
            </div>
          )}
        </div>

        <div ref={menuRef} className="relative">
          <button
            type="button"
            onClick={() => setIsMenuOpen((open) => !open)}
            aria-label="Open profile menu"
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            className="flex items-center gap-2 rounded-md border border-line bg-surface p-1 pr-2.5 transition-colors hover:bg-surface focus:ring-2 focus:ring-accent/20 focus:outline-none motion-reduce:transition-none"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-soft text-xs font-semibold text-accent">
              {getInitials(user?.name)}
            </span>
            <span className="hidden max-w-28 truncate text-sm font-medium text-ink sm:block">
              {user?.name?.split(/\s+/)[0] || 'Account'}
            </span>
            <svg
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              className="h-4 w-4 text-muted"
              aria-hidden="true"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="m6 8 4 4 4-4" />
            </svg>
          </button>

          {isMenuOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-60 rounded-lg border border-line bg-surface p-1.5 shadow-panel backdrop-blur-xl"
            >
              <div className="mb-1 rounded-md bg-paper px-3 py-2.5">
                <p className="truncate text-sm font-medium text-ink">{user?.name}</p>
                <p className="truncate text-xs text-muted">{user?.email}</p>
              </div>

              <NavLink
                to="/profile"
                role="menuitem"
                onClick={() => setIsMenuOpen(false)}
                className="block rounded-lg px-3 py-2 text-sm text-ink transition-colors hover:bg-paper motion-reduce:transition-none"
              >
                Profile
              </NavLink>
              <NavLink
                to="/settings"
                role="menuitem"
                onClick={() => setIsMenuOpen(false)}
                className="block rounded-lg px-3 py-2 text-sm text-ink transition-colors hover:bg-paper motion-reduce:transition-none"
              >
                Settings
              </NavLink>

              <div className="my-1 border-t border-line/60" />
              <button
                type="button"
                role="menuitem"
                onClick={handleLogout}
                className="block w-full rounded-lg px-3 py-2 text-left text-sm text-ink transition-colors hover:bg-paper motion-reduce:transition-none"
              >
                Logout
              </button>
            </div>
          )}
        </div>
      </nav>
    </header>
  )
}

export default NavBar
