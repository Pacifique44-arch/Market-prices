import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../lib/auth.jsx'

const desktopNavLinkClass = ({ isActive }) =>
  [
    'inline-flex items-center min-h-[48px] text-[16px] font-normal leading-[1.2] transition-colors whitespace-nowrap border-b-2',
    isActive
      ? 'border-[#1A6FD4] text-[#1A6FD4]'
      : 'border-transparent text-[#0E0E0E] hover:text-[#1A6FD4]',
  ].join(' ')

const mobileNavLinkClass = ({ isActive }) =>
  [
    'flex items-center min-h-[48px] px-[14px] rounded-[4px] text-[16px] font-normal leading-[1.2] transition-colors',
    isActive
      ? 'bg-[#F5F5F5] text-[#1A6FD4] border-l-2 border-[#1A6FD4]'
      : 'text-[#0E0E0E] hover:bg-[#F5F5F5]',
  ].join(' ')

function getFirstName(profile, user) {
  const fullName =
    typeof profile?.full_name === 'string' ? profile.full_name.trim() : ''
  if (fullName) {
    return fullName.split(/\s+/)[0]
  }
  const emailPrefix =
    typeof user?.email === 'string' ? user.email.split('@')[0].trim() : ''
  return emailPrefix || 'Account'
}

export default function Layout() {
  const { user, profile, signOut } = useAuth()
  const location = useLocation()

  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const dropdownRef = useRef(null)

  const role = profile?.role || 'farmer'
  const isAdmin = role === 'admin'
  const firstName = user ? getFirstName(profile, user) : ''

  useEffect(() => {
    setDropdownOpen(false)
    setMobileMenuOpen(false)
  }, [location.pathname, location.search])

  useEffect(() => {
    if (!dropdownOpen) return undefined

    const handleMouseDown = (event) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target)
      ) {
        setDropdownOpen(false)
      }
    }

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setDropdownOpen(false)
      }
    }

    document.addEventListener('mousedown', handleMouseDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handleMouseDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [dropdownOpen])

  const handleSignOut = async () => {
    setDropdownOpen(false)
    setMobileMenuOpen(false)
    await signOut()
  }

  return (
    <div className="flex min-h-screen flex-col bg-[#FFFFFF] text-[#505050]">
      <header className="border-b border-[#E5E7EB] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-[1120px] items-center justify-between gap-[24px] px-[24px] py-[14px] md:px-[32px]">
          <div className="flex items-center gap-[36px]">
            <Link
              to="/"
              className="text-[18px] font-normal tracking-[-0.01em] text-[#0E0E0E] no-underline whitespace-nowrap"
            >
              AgriPrice Rwanda
            </Link>

            {/* Primary desktop navigation */}
            <nav
              aria-label="Primary"
              className="hidden items-center gap-[24px] md:flex"
            >
              <NavLink to="/" end className={desktopNavLinkClass}>
                Where to sell
              </NavLink>
              <NavLink to="/compare" className={desktopNavLinkClass}>
                Compare
              </NavLink>
              <NavLink to="/trends" className={desktopNavLinkClass}>
                Trends
              </NavLink>
              <NavLink to="/assistant" className={desktopNavLinkClass}>
                Ask
              </NavLink>
            </nav>
          </div>

          {/* Right actions on desktop */}
          <div className="hidden items-center gap-[14px] md:flex">
            {user ? (
              <>
                <Link to="/submit" className="btn-secondary px-[16px]">
                  Submit price
                </Link>

                <div ref={dropdownRef} className="relative">
                  <button
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={dropdownOpen}
                    onClick={() => setDropdownOpen((prev) => !prev)}
                    className="btn-secondary gap-[10px] px-[14px]"
                  >
                    <span className="text-[#0E0E0E]">{firstName}</span>
                    <span className="chip-neutral">{role}</span>
                    <svg
                      width="12"
                      height="12"
                      viewBox="0 0 12 12"
                      fill="none"
                      aria-hidden="true"
                      className="text-[#505050]"
                    >
                      <path
                        d="M2.5 4.5L6 8L9.5 4.5"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>

                  {dropdownOpen && (
                    <div
                      role="menu"
                      aria-label="Account actions"
                      className="card-surface absolute right-0 z-30 mt-[6px] min-w-[200px] py-[6px]"
                    >
                      {isAdmin && (
                        <Link
                          to="/admin"
                          role="menuitem"
                          onClick={() => setDropdownOpen(false)}
                          className="flex min-h-[44px] items-center px-[16px] text-[16px] font-normal text-[#0E0E0E] no-underline hover:bg-[#F5F5F5]"
                        >
                          Admin
                        </Link>
                      )}
                      <Link
                        to="/prices"
                        role="menuitem"
                        onClick={() => setDropdownOpen(false)}
                        className="flex min-h-[44px] items-center px-[16px] text-[16px] font-normal text-[#0E0E0E] no-underline hover:bg-[#F5F5F5]"
                      >
                        All prices
                      </Link>
                      <div className="my-[6px] border-t border-[#E5E7EB]" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={handleSignOut}
                        className="flex min-h-[44px] w-full cursor-pointer items-center px-[16px] text-left text-[16px] font-normal text-[#505050] hover:bg-[#F5F5F5] hover:text-[#0E0E0E]"
                      >
                        Sign out
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <Link to="/login" className="btn-secondary px-[20px]">
                Sign in
              </Link>
            )}
          </div>

          {/* Mobile menu button (< 768px) */}
          <div className="md:hidden">
            <button
              type="button"
              aria-expanded={mobileMenuOpen}
              aria-controls="mobile-nav-panel"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="btn-secondary px-[16px]"
            >
              {mobileMenuOpen ? 'Close' : 'Menu'}
            </button>
          </div>
        </div>

        {/* Mobile full-width navigation panel (< 768px) */}
        {mobileMenuOpen && (
          <div
            id="mobile-nav-panel"
            className="border-t border-[#E5E7EB] bg-[#FFFFFF] px-[24px] py-[24px] md:hidden"
          >
            <nav aria-label="Mobile" className="flex flex-col gap-[6px]">
              <NavLink to="/" end className={mobileNavLinkClass}>
                Where to sell
              </NavLink>
              <NavLink to="/compare" className={mobileNavLinkClass}>
                Compare
              </NavLink>
              <NavLink to="/trends" className={mobileNavLinkClass}>
                Trends
              </NavLink>
              <NavLink to="/assistant" className={mobileNavLinkClass}>
                Ask
              </NavLink>
              <NavLink to="/prices" className={mobileNavLinkClass}>
                All prices
              </NavLink>
            </nav>

            <div className="mt-[24px] border-t border-[#E5E7EB] pt-[24px]">
              {user ? (
                <div className="space-y-[14px]">
                  <div className="flex items-center justify-between px-[14px]">
                    <span className="text-[16px] font-normal text-[#0E0E0E]">
                      {firstName}
                    </span>
                    <span className="chip-neutral">{role}</span>
                  </div>

                  <div className="flex flex-col gap-[6px]">
                    <NavLink to="/submit" className={mobileNavLinkClass}>
                      Submit price
                    </NavLink>
                    {isAdmin && (
                      <NavLink to="/admin" className={mobileNavLinkClass}>
                        Admin
                      </NavLink>
                    )}
                    <button
                      type="button"
                      onClick={handleSignOut}
                      className="flex min-h-[48px] w-full cursor-pointer items-center rounded-[4px] px-[14px] text-left text-[16px] font-normal text-[#505050] hover:bg-[#F5F5F5] hover:text-[#0E0E0E]"
                    >
                      Sign out
                    </button>
                  </div>
                </div>
              ) : (
                <Link to="/login" className="btn-secondary w-full">
                  Sign in
                </Link>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-[1120px] flex-1 px-[24px] py-[36px] md:px-[32px]">
        <Outlet />
      </main>

      <footer className="border-t border-[#E5E7EB] bg-[#FFFFFF]">
        <div className="mx-auto flex max-w-[1120px] flex-col gap-[14px] px-[24px] py-[36px] text-[14px] font-normal text-[#505050] md:flex-row md:items-center md:justify-between md:px-[32px]">
          <div className="space-y-[6px]">
            <p className="text-[14px] font-medium text-[#0E0E0E]">
              AgriPrice Rwanda
            </p>
            <p className="text-[14px] font-normal text-[#505050]">
              Prices are in RWF per kg. Sample prices are made-up values for
              demonstration.
            </p>
          </div>

          <nav
            aria-label="Footer"
            className="flex flex-wrap items-center gap-x-[24px] gap-y-[6px]"
          >
            <Link
              to="/"
              className="text-[#505050] no-underline hover:text-[#1A6FD4]"
            >
              Where to sell
            </Link>
            <Link
              to="/compare"
              className="text-[#505050] no-underline hover:text-[#1A6FD4]"
            >
              Compare
            </Link>
            <Link
              to="/trends"
              className="text-[#505050] no-underline hover:text-[#1A6FD4]"
            >
              Trends
            </Link>
            <Link
              to="/assistant"
              className="text-[#505050] no-underline hover:text-[#1A6FD4]"
            >
              Ask
            </Link>
            <Link
              to="/prices"
              className="text-[#505050] no-underline hover:text-[#1A6FD4]"
            >
              All prices
            </Link>
            {user ? (
              <Link
                to="/submit"
                className="text-[#505050] no-underline hover:text-[#1A6FD4]"
              >
                Submit price
              </Link>
            ) : (
              <Link
                to="/login"
                className="text-[#505050] no-underline hover:text-[#1A6FD4]"
              >
                Sign in
              </Link>
            )}
          </nav>
        </div>
      </footer>
    </div>
  )
}
