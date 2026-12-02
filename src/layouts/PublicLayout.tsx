import React, { useState } from 'react';
import { Link, NavLink, Outlet } from 'react-router-dom';
import { Menu, ShoppingBag, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useCart } from '../context/CartContext.tsx';

export function getDashboardHomeForRole(role?: string): string {
  switch (role) {
    case 'seller':
      return '/dashboard/seller';
    case 'entrepreneur':
      return '/dashboard/entrepreneur';
    case 'investor':
      return '/dashboard/investor';
    case 'admin':
      return '/dashboard/admin';
    default:
      return '/dashboard/customer';
  }
}

export function PublicLayout({ children }: { children?: React.ReactNode }) {
  const { firebaseUser, profile } = useAuth();
  const { itemCount } = useCart();
  const [mobileOpen, setMobileOpen] = useState(false);

  const navLinkClass = ({ isActive }: { isActive: boolean }) =>
    `text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 ${
      isActive ? 'text-[#F8FAFC]' : 'text-[#94A3B8] hover:text-[#F8FAFC]'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-[#080B14] text-[#F8FAFC]">
      <header className="sticky top-0 z-40 bg-[#080B14]/90 backdrop-blur-md border-b border-slate-800/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Brand Wordmark */}
          <Link
            to="/"
            className="font-display text-lg font-bold tracking-tight text-[#F8FAFC] whitespace-nowrap shrink-0"
          >
            VentureSphere
          </Link>

          {/* Zone 2: Navigation Links */}
          <nav className="hidden md:flex items-center gap-6" aria-label="Primary Navigation">
            <NavLink to="/" end className={navLinkClass}>
              Home
            </NavLink>
            <NavLink to="/marketplace" className={navLinkClass}>
              Marketplace
            </NavLink>
            <NavLink to="/startup-hub" className={navLinkClass}>
              Startup Hub
            </NavLink>
            <NavLink to="/about" className={navLinkClass}>
              About Us
            </NavLink>
            <NavLink to="/contact" className={navLinkClass}>
              Contact
            </NavLink>
          </nav>

          {/* Zone 3: Primary Action */}
          <div className="hidden md:flex items-center gap-4 shrink-0">
            <Link
              to="/cart"
              className="relative inline-flex items-center gap-1.5 text-sm font-medium text-[#94A3B8] hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
              aria-label="Shopping cart"
            >
              <ShoppingBag className="w-4 h-4" />
              <span className="font-mono-tabular text-xs">{itemCount}</span>
            </Link>
            {firebaseUser ? (
              <Link
                to={getDashboardHomeForRole(profile?.role)}
                className="px-4 py-2 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
              >
                Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="text-sm font-medium text-[#94A3B8] hover:text-[#F8FAFC] transition-colors whitespace-nowrap shrink-0"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="px-4 py-2 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>

          {/* Mobile Menu Toggle */}
          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            className="md:hidden p-2 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-slate-800/60"
            aria-label="Toggle navigation menu"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {/* Mobile Drawer */}
        {mobileOpen && (
          <div className="md:hidden border-t border-slate-800 bg-[#111827] px-4 py-4 space-y-3">
            <nav className="flex flex-col space-y-2.5">
              <Link to="/" onClick={() => setMobileOpen(false)} className="text-sm font-medium text-[#F8FAFC] py-1.5">
                Home
              </Link>
              <Link to="/marketplace" onClick={() => setMobileOpen(false)} className="text-sm font-medium text-[#94A3B8] py-1.5">
                Marketplace
              </Link>
              <Link to="/startup-hub" onClick={() => setMobileOpen(false)} className="text-sm font-medium text-[#94A3B8] py-1.5">
                Startup Hub
              </Link>
              <Link to="/about" onClick={() => setMobileOpen(false)} className="text-sm font-medium text-[#94A3B8] py-1.5">
                About Us
              </Link>
              <Link to="/contact" onClick={() => setMobileOpen(false)} className="text-sm font-medium text-[#94A3B8] py-1.5">
                Contact
              </Link>
              <Link to="/cart" onClick={() => setMobileOpen(false)} className="text-sm font-medium text-[#94A3B8] py-1.5">
                Cart ({itemCount})
              </Link>
            </nav>
            <div className="pt-3 border-t border-slate-800 flex items-center gap-3">
              {firebaseUser ? (
                <Link
                  to={getDashboardHomeForRole(profile?.role)}
                  onClick={() => setMobileOpen(false)}
                  className="w-full text-center px-4 py-2.5 rounded-lg bg-[#6654F1] text-white text-sm font-medium"
                >
                  Open Dashboard
                </Link>
              ) : (
                <>
                  <Link
                    to="/login"
                    onClick={() => setMobileOpen(false)}
                    className="flex-1 text-center px-4 py-2.5 rounded-lg border border-slate-700 text-sm font-medium text-[#F8FAFC]"
                  >
                    Sign In
                  </Link>
                  <Link
                    to="/register"
                    onClick={() => setMobileOpen(false)}
                    className="flex-1 text-center px-4 py-2.5 rounded-lg bg-[#6654F1] text-white text-sm font-medium"
                  >
                    Get Started
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">{children ?? <Outlet />}</main>

      <footer className="border-t border-slate-800/80 bg-[#080B14]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
            <div className="md:col-span-2 space-y-3">
              <span className="font-display text-lg font-bold text-[#F8FAFC]">VentureSphere</span>
              <p className="text-sm text-[#94A3B8] max-w-md leading-relaxed">
                Connecting Ideas, Empowering Entrepreneurs, Building the Future. A unified ecosystem for verified commerce, startup discovery, and investor collaboration.
              </p>
            </div>
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Ecosystem</h3>
              <ul className="space-y-2 text-sm text-[#94A3B8]">
                <li>
                  <Link to="/about" className="hover:text-[#F8FAFC] transition-colors">
                    About VentureSphere
                  </Link>
                </li>
                <li>
                  <Link to="/marketplace" className="hover:text-[#F8FAFC] transition-colors">
                    Marketplace
                  </Link>
                </li>
                <li>
                  <Link to="/startup-hub" className="hover:text-[#F8FAFC] transition-colors">
                    Startup Hub
                  </Link>
                </li>
                <li>
                  <Link to="/contact" className="hover:text-[#F8FAFC] transition-colors">
                    Contact
                  </Link>
                </li>
              </ul>
            </div>
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-[#F8FAFC]">Legal</h3>
              <ul className="space-y-2 text-sm text-[#94A3B8]">
                <li>
                  <Link to="/privacy" className="hover:text-[#F8FAFC] transition-colors">
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className="hover:text-[#F8FAFC] transition-colors">
                    Terms and Conditions
                  </Link>
                </li>
              </ul>
            </div>
          </div>
          <div className="mt-10 pt-6 border-t border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#94A3B8]">
            <span>© {new Date().getFullYear()} VentureSphere. All rights reserved.</span>
            <span>Role-based commerce, startup discovery &amp; collaboration platform</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
