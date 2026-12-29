import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { NavLink, useLocation } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { BrandMark, CloseIcon, IconButton, MenuIcon } from './ui'

const SIDEBAR_STORAGE_KEY = 'medicast-sidebar-collapsed'

function DashboardIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden="true">
      <rect x="3" y="3" width="6" height="6" rx="1.4" />
      <rect x="11" y="3" width="6" height="4" rx="1.2" />
      <rect x="11" y="9" width="6" height="8" rx="1.4" />
      <rect x="3" y="11" width="6" height="6" rx="1.4" />
    </svg>
  )
}

function InventoryIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 6.5 10 3l6.5 3.5v7L10 17l-6.5-3.5v-7Z" />
      <path strokeLinecap="round" strokeLinejoin="round" d="M3.5 6.5 10 10l6.5-3.5M10 10v7" />
    </svg>
  )
}

function CalculatorIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden="true">
      <path strokeLinecap="round" d="M3.5 16.5V10m4.3 6.5V5.5m4.4 11V8m4.3 8.5v-5" />
    </svg>
  )
}

function TransfersIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 7h12m0 0-3-3m3 3-3 3M16 13H4m0 0 3-3m-3 3 3 3" />
    </svg>
  )
}

function OrganizationIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d="M4 17V4.5A1.5 1.5 0 0 1 5.5 3h9A1.5 1.5 0 0 1 16 4.5V17M2.5 17h15" />
      <path strokeLinecap="round" d="M10 6.5v3M8.5 8h3M8 13.5V17h4v-3.5" />
    </svg>
  )
}

function AdminIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden="true">
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M10 2.5 4 4.8v4.4c0 3.6 2.4 6.7 6 8.3 3.6-1.6 6-4.7 6-8.3V4.8L10 2.5Z"
      />
      <path strokeLinecap="round" strokeLinejoin="round" d="m7.5 10 1.8 1.8 3.4-3.6" />
    </svg>
  )
}

function ProfileIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden="true">
      <circle cx="10" cy="6.8" r="3" />
      <path strokeLinecap="round" d="M4.2 16.5a5.8 5.8 0 0 1 11.6 0" />
    </svg>
  )
}

function SettingsIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className={className} aria-hidden="true">
      <circle cx="10" cy="10" r="2.5" />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M10 3v1.6M10 15.4V17M3 10h1.6M15.4 10H17M5 5l1.1 1.1M13.9 13.9 15 15M15 5l-1.1 1.1M6.1 13.9 5 15"
      />
    </svg>
  )
}

function CollapseIcon({ collapsed }: { collapsed: boolean }) {
  return (
    <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-4 w-4" aria-hidden="true">
      <rect x="3" y="3.5" width="14" height="13" rx="2" />
      <path strokeLinecap="round" d="M7.5 3.5v13" />
      <path
        strokeLinecap="round"
        strokeLinejoin="round"
        d={collapsed ? 'm11 8 2 2-2 2' : 'm13 8-2 2 2 2'}
      />
    </svg>
  )
}

type NavItem = {
  to: string
  label: string
  icon: ({ className }: { className?: string }) => ReactNode
}

const WORKSPACE_NAV: NavItem[] = [
  { to: '/dashboard', label: 'Dashboard', icon: DashboardIcon },
  { to: '/inventory', label: 'Inventory', icon: InventoryIcon },
  { to: '/transfers', label: 'Transfers', icon: TransfersIcon },
  { to: '/calculator', label: 'Calculator', icon: CalculatorIcon },
  { to: '/organization-info', label: 'Organization', icon: OrganizationIcon },
]

function getInitials(name: string | undefined) {
  const trimmed = name?.trim()
  if (!trimmed) return '?'
  return trimmed
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')
}

const ROUTE_TITLES: Record<string, string> = {
  '/dashboard': 'Operations overview',
  '/inventory': 'Stock ledger & rates',
  '/transfers': 'Stock transfers',
  '/calculator': 'Scenario planner',
  '/organization-info': 'Facility record',
  '/organization': 'Facility setup',
  '/admin': 'Team & access',
  '/profile': 'Account & update history',
  '/settings': 'Preferences & security',
}

function readCollapsedState() {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === 'true'
  } catch {
    return false
  }
}

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const { user, organization, role, logout } = useAuth()
  const { pathname } = useLocation()
  const menuRef = useRef<HTMLDivElement>(null)
  const [isMenuOpen, setIsMenuOpen] = useState(false)
  const [isMobileOpen, setIsMobileOpen] = useState(false)
  const [isCollapsed, setIsCollapsed] = useState(readCollapsedState)

  useEffect(() => {
    setIsMobileOpen(false)
    setIsMenuOpen(false)
  }, [pathname])

  useEffect(() => {
    if (!isMenuOpen) return
    function handleMouseDown(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setIsMenuOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsMenuOpen(false)
    }
    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [isMenuOpen])

  useEffect(() => {
    if (!isMobileOpen) return
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setIsMobileOpen(false)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isMobileOpen])

  function toggleCollapsed() {
    setIsCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(next))
      } catch {
        // Ignore storage errors.
      }
      return next
    })
  }

  async function handleLogout() {
    setIsMenuOpen(false)
    setIsMobileOpen(false)
    try {
      await logout()
    } finally {
      window.location.replace('/')
    }
  }

  const navItems: NavItem[] = [
    ...WORKSPACE_NAV,
    ...(role === 'admin' ? [{ to: '/admin', label: 'Admin', icon: AdminIcon }] : []),
  ]

  const routeTitle = ROUTE_TITLES[pathname] ?? 'Workspace'
  const orgLocation = [organization?.district, organization?.state].filter(Boolean).join(', ')

  function renderNavLink(item: NavItem, compact: boolean, onNavigate?: () => void) {
    const Icon = item.icon
    return (
      <NavLink
        key={item.to}
        to={item.to}
        onClick={onNavigate}
        title={compact ? item.label : undefined}
        className={({ isActive }) =>
          `group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors motion-reduce:transition-none ${
            compact ? 'justify-center px-2' : ''
          } ${
            isActive
              ? 'bg-accent text-white shadow-sm'
              : 'text-muted hover:bg-accent-soft hover:text-accent-dark'
          }`
        }
      >
        <Icon className="h-4 w-4 shrink-0" />
        {!compact && <span className="truncate">{item.label}</span>}
      </NavLink>
    )
  }

  function renderSidebarContent(compact: boolean, onNavigate?: () => void) {
    return (
      <div className="flex h-full flex-col">
        {/* Brand header */}
        <div
          className={`flex h-16 shrink-0 items-center border-b border-line px-4 ${
            compact ? 'justify-center' : 'justify-between gap-2'
          }`}
        >
          <NavLink
            to={organization ? '/dashboard' : '/organization'}
            onClick={onNavigate}
            className="flex min-w-0 items-center gap-2.5 rounded-lg focus:outline-none"
            title="MediCast"
          >
            <BrandMark size="sm" />
            {!compact && (
              <span className="flex min-w-0 flex-col leading-tight">
                <span className="truncate text-[15px] font-bold tracking-tight text-ink">
                  MediCast
                </span>
                <span className="truncate text-[10px] font-semibold tracking-wide text-muted">
                  Supply forecasting
                </span>
              </span>
            )}
          </NavLink>
          {!compact && !onNavigate && (
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label="Collapse sidebar"
              title="Collapse sidebar"
              className="hidden h-7 w-7 items-center justify-center rounded-lg text-muted transition-colors hover:bg-accent-soft hover:text-accent-dark lg:inline-flex motion-reduce:transition-none"
            >
              <CollapseIcon collapsed={false} />
            </button>
          )}
        </div>

        {/* Hospital context badge */}
        <div className="border-b border-line p-3">
          {organization ? (
            compact ? (
              <div
                title={`${organization.name}${orgLocation ? ` · ${orgLocation}` : ''} (${organization.code})`}
                className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl border border-accent/20 bg-accent-soft font-mono text-xs font-semibold text-accent-dark"
              >
                {getInitials(organization.name)}
              </div>
            ) : (
              <div className="relative overflow-hidden rounded-xl border border-line bg-gradient-to-br from-accent-soft/90 to-paper p-3 pl-4">
                <span className="absolute inset-y-2 left-0 w-1 rounded-full bg-accent/70" aria-hidden="true" />
                <div className="flex items-start justify-between gap-2">
                  <p className="truncate text-xs font-semibold text-ink" title={organization.name}>
                    {organization.name}
                  </p>
                  {organization.hospital_type && (
                    <span className="shrink-0 rounded-md bg-surface px-1.5 py-0.5 text-[10px] font-medium capitalize text-muted ring-1 ring-line">
                      {organization.hospital_type}
                    </span>
                  )}
                </div>
                {orgLocation && (
                  <p className="mt-1 truncate text-[11px] text-muted" title={orgLocation}>
                    {orgLocation}
                  </p>
                )}
                <div className="mt-2 flex items-center justify-between gap-2 border-t border-line/70 pt-2">
                  <span className="tabular-data text-[11px] font-semibold text-accent-dark">
                    {organization.code}
                  </span>
                  {role && (
                    <span className="text-[11px] font-medium capitalize text-muted">{role}</span>
                  )}
                </div>
              </div>
            )
          ) : (
            <div
              className={`rounded-xl border border-dashed border-line bg-paper/60 ${
                compact ? 'p-2 text-center' : 'p-3'
              }`}
            >
              {compact ? (
                <span className="font-mono text-[11px] font-semibold text-muted" title="No facility linked">
                  --
                </span>
              ) : (
                <>
                  <p className="text-xs font-semibold text-ink">No facility linked</p>
                  <p className="mt-0.5 text-[11px] text-muted">
                    Create or join a hospital workspace to continue.
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        {/* Navigation links */}
        <nav aria-label="Main" className="flex-1 space-y-1 overflow-y-auto p-2.5">
          {!compact && (
            <p className="px-3 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">
              Workspace
            </p>
          )}
          {organization ? (
            navItems.map((item) => renderNavLink(item, compact, onNavigate))
          ) : (
            <NavLink
              to="/organization"
              onClick={onNavigate}
              title={compact ? 'Setup facility' : undefined}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors motion-reduce:transition-none ${
                  compact ? 'justify-center px-2' : ''
                } ${
                  isActive
                    ? 'bg-accent text-white shadow-sm'
                    : 'text-muted hover:bg-accent-soft hover:text-accent-dark'
                }`
              }
            >
              <OrganizationIcon className="h-4 w-4 shrink-0" />
              {!compact && <span className="truncate">Facility setup</span>}
            </NavLink>
          )}
        </nav>

        {/* Bottom utility links */}
        <div className="space-y-1 border-t border-line p-2.5">
          {!compact && (
            <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted">Account</p>
          )}
          {compact && !onNavigate && (
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-label="Expand sidebar"
              title="Expand sidebar"
              className="hidden w-full items-center justify-center rounded-xl px-2 py-2.5 text-muted transition-colors hover:bg-accent-soft hover:text-accent-dark lg:flex motion-reduce:transition-none"
            >
              <CollapseIcon collapsed />
            </button>
          )}
          {organization && (
            <NavLink
              to="/profile"
              onClick={onNavigate}
              title={compact ? 'Profile' : undefined}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors motion-reduce:transition-none ${
                  compact ? 'justify-center px-2' : ''
                } ${
                  isActive
                    ? 'bg-accent text-white shadow-sm'
                    : 'text-muted hover:bg-accent-soft hover:text-accent-dark'
                }`
              }
            >
              <ProfileIcon className="h-4 w-4 shrink-0" />
              {!compact && <span className="truncate">Profile</span>}
            </NavLink>
          )}
          <NavLink
            to="/settings"
            onClick={onNavigate}
            title={compact ? 'Settings' : undefined}
            className={({ isActive }) =>
              `flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition-colors motion-reduce:transition-none ${
                compact ? 'justify-center px-2' : ''
              } ${
                isActive
                  ? 'bg-accent text-white shadow-sm'
                  : 'text-muted hover:bg-accent-soft hover:text-accent-dark'
              }`
            }
          >
            <SettingsIcon className="h-4 w-4 shrink-0" />
            {!compact && <span className="truncate">Settings</span>}
          </NavLink>
        </div>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen">
      {/* Desktop collapsible sidebar */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 border-r border-line bg-surface transition-[width] duration-200 lg:block motion-reduce:transition-none ${
          isCollapsed ? 'w-[76px]' : 'w-[17rem]'
        }`}
      >
        {renderSidebarContent(isCollapsed)}
      </aside>

      {/* Mobile slide-over drawer */}
      {isMobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <div
            aria-hidden="true"
            className="fixed inset-0 bg-ink/40 backdrop-blur-sm"
            onClick={() => setIsMobileOpen(false)}
          />
          <aside
            id="app-nav-mobile"
            className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col border-r border-line bg-surface shadow-elevated"
          >
            <div className="absolute right-2.5 top-3 z-20">
              <IconButton label="Close navigation menu" onClick={() => setIsMobileOpen(false)}>
                <CloseIcon />
              </IconButton>
            </div>
            {renderSidebarContent(false, () => setIsMobileOpen(false))}
          </aside>
        </div>
      )}

      {/* Main content area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-line/80 bg-surface/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <IconButton
              label="Open navigation menu"
              onClick={() => setIsMobileOpen(true)}
              aria-expanded={isMobileOpen}
              aria-controls="app-nav-mobile"
              className="lg:hidden"
            >
              <MenuIcon />
            </IconButton>
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-ink">{routeTitle}</p>
              <p className="hidden truncate text-[11px] text-muted sm:block">
                {organization?.name ?? 'No facility linked'}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {organization?.state && (
              <span className="hidden rounded-full border border-line bg-paper px-2.5 py-1 text-xs font-medium text-muted sm:inline-flex">
                {organization.state}
              </span>
            )}

            <div ref={menuRef} className="relative">
              <button
                type="button"
                onClick={() => setIsMenuOpen((open) => !open)}
                aria-label="Open profile menu"
                aria-haspopup="menu"
                aria-expanded={isMenuOpen}
                className="flex items-center gap-2 rounded-xl border border-line bg-surface p-1 pr-2.5 transition-colors hover:border-accent/30 hover:bg-accent-soft/50 focus:ring-2 focus:ring-accent/20 focus:outline-none motion-reduce:transition-none"
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent text-xs font-semibold text-white">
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
                  className="absolute right-0 mt-2 w-60 rounded-xl border border-line bg-surface p-1.5 shadow-elevated"
                >
                  <div className="mb-1 rounded-lg bg-paper px-3 py-2.5">
                    <p className="truncate text-sm font-semibold text-ink">{user?.name}</p>
                    <p className="truncate text-xs text-muted">{user?.email}</p>
                  </div>

                  {organization && (
                    <NavLink
                      to="/profile"
                      role="menuitem"
                      onClick={() => setIsMenuOpen(false)}
                      className="block rounded-lg px-3 py-2 text-sm text-ink transition-colors hover:bg-accent-soft hover:text-accent-dark motion-reduce:transition-none"
                    >
                      Profile
                    </NavLink>
                  )}
                  <NavLink
                    to="/settings"
                    role="menuitem"
                    onClick={() => setIsMenuOpen(false)}
                    className="block rounded-lg px-3 py-2 text-sm text-ink transition-colors hover:bg-accent-soft hover:text-accent-dark motion-reduce:transition-none"
                  >
                    Settings
                  </NavLink>

                  <div className="my-1 border-t border-line/70" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={handleLogout}
                    className="block w-full rounded-lg px-3 py-2 text-left text-sm font-medium text-danger-ink transition-colors hover:bg-danger-bg motion-reduce:transition-none"
                  >
                    Log out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 outline-none sm:px-6 sm:py-8 lg:px-10"
        >
          {children}
        </main>
      </div>
    </div>
  )
}

export default WorkspaceShell
