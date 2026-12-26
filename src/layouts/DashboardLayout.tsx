import React, { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Bell,
  Bookmark,
  Briefcase,
  Building2,
  Compass,
  CreditCard,
  FileText,
  Heart,
  LayoutDashboard,
  LogOut,
  MailWarning,
  Menu,
  MessageSquare,
  Package,
  PackageCheck,
  RefreshCw,
  Settings,
  ShieldCheck,
  ShoppingBag,
  ShoppingCart,
  Sparkles,
  Star,
  Store,
  Users,
  X,
} from 'lucide-react';
import type { NotificationItem, PublicRole, UserRole } from '../../shared/types.ts';
import { useAuth } from '../context/AuthContext.tsx';
import { useCart } from '../context/CartContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { subscribeMyConversations, subscribeMyNotifications } from '../services/firestoreService.ts';

interface NavItem {
  label: string;
  to: string;
  icon: React.ReactNode;
  badge?: number;
}

function getRoleNavItems(role: UserRole, cartCount: number, unreadMessages: number, unreadAlerts: number): NavItem[] {
  const shared: NavItem[] = [
    { label: 'Messages', to: '/messages', icon: <MessageSquare className="w-4 h-4" />, badge: unreadMessages },
    { label: 'Notifications', to: '/notifications', icon: <Bell className="w-4 h-4" />, badge: unreadAlerts },
    { label: 'Profile Settings', to: '/profile', icon: <Settings className="w-4 h-4" /> },
  ];

  switch (role) {
    case 'customer':
      return [
        { label: 'Overview', to: '/dashboard/customer', icon: <LayoutDashboard className="w-4 h-4" /> },
        { label: 'Marketplace', to: '/marketplace', icon: <ShoppingBag className="w-4 h-4" /> },
        { label: 'Shopping Cart', to: '/cart', icon: <ShoppingCart className="w-4 h-4" />, badge: cartCount },
        { label: 'Wishlist', to: '/dashboard/customer/wishlist', icon: <Heart className="w-4 h-4" /> },
        { label: 'My Orders', to: '/dashboard/customer/orders', icon: <PackageCheck className="w-4 h-4" /> },
        ...shared,
      ];
    case 'seller':
      return [
        { label: 'Seller Overview', to: '/dashboard/seller', icon: <LayoutDashboard className="w-4 h-4" /> },
        { label: 'Products & Inventory', to: '/dashboard/seller/products', icon: <Package className="w-4 h-4" /> },
        { label: 'Promotions', to: '/dashboard/seller/promotions', icon: <Sparkles className="w-4 h-4" /> },
        { label: 'Orders', to: '/dashboard/seller/orders', icon: <PackageCheck className="w-4 h-4" /> },
        { label: 'Sales Analytics', to: '/dashboard/seller/analytics', icon: <BarChart3 className="w-4 h-4" /> },
        { label: 'Store Settings', to: '/profile', icon: <Store className="w-4 h-4" /> },
        { label: 'Messages', to: '/messages', icon: <MessageSquare className="w-4 h-4" />, badge: unreadMessages },
        { label: 'Notifications', to: '/notifications', icon: <Bell className="w-4 h-4" />, badge: unreadAlerts },
      ];
    case 'entrepreneur':
      return [
        { label: 'Founder Overview', to: '/dashboard/entrepreneur', icon: <LayoutDashboard className="w-4 h-4" /> },
        { label: 'My Startups', to: '/dashboard/entrepreneur/startups', icon: <Building2 className="w-4 h-4" /> },
        { label: 'Pitch Documents', to: '/dashboard/entrepreneur/documents', icon: <FileText className="w-4 h-4" /> },
        { label: 'Investor Interests', to: '/dashboard/entrepreneur/interests', icon: <Briefcase className="w-4 h-4" /> },
        { label: 'Investor Directory', to: '/dashboard/entrepreneur/investors', icon: <Users className="w-4 h-4" /> },
        ...shared,
      ];
    case 'investor':
      return [
        { label: 'Investor Overview', to: '/dashboard/investor', icon: <LayoutDashboard className="w-4 h-4" /> },
        { label: 'Startup Discovery', to: '/startup-hub', icon: <Compass className="w-4 h-4" /> },
        { label: 'Saved Startups', to: '/dashboard/investor/saved', icon: <Bookmark className="w-4 h-4" /> },
        { label: 'My Interests', to: '/dashboard/investor/interests', icon: <Briefcase className="w-4 h-4" /> },
        ...shared,
      ];
    case 'admin':
      return [
        { label: 'Platform Overview', to: '/dashboard/admin', icon: <ShieldCheck className="w-4 h-4" /> },
        { label: 'User Management', to: '/dashboard/admin/users', icon: <Users className="w-4 h-4" /> },
        { label: 'Product Moderation', to: '/dashboard/admin/products', icon: <Package className="w-4 h-4" /> },
        { label: 'Featured Products', to: '/dashboard/admin/featured', icon: <Star className="w-4 h-4" /> },
        { label: 'Startup Moderation', to: '/dashboard/admin/startups', icon: <Building2 className="w-4 h-4" /> },
        { label: 'Orders & Payments', to: '/dashboard/admin/orders', icon: <CreditCard className="w-4 h-4" /> },
        { label: 'Reports & Inquiries', to: '/dashboard/admin/reports', icon: <BarChart3 className="w-4 h-4" /> },
        { label: 'Platform Settings', to: '/dashboard/admin/settings', icon: <Settings className="w-4 h-4" /> },
        { label: 'Messages', to: '/messages', icon: <MessageSquare className="w-4 h-4" />, badge: unreadMessages },
        { label: 'Notifications', to: '/notifications', icon: <Bell className="w-4 h-4" />, badge: unreadAlerts },
      ];
  }
}

export function GoogleRoleCompletionModal() {
  const { firebaseUser, needsRoleSelection, completeGoogleRoleSelection, logout } = useAuth();
  const { showToast } = useToast();
  const [role, setRole] = useState<PublicRole>('customer');
  const [fullName, setFullName] = useState(firebaseUser?.displayName || '');
  const [saving, setSaving] = useState(false);

  if (!needsRoleSelection || !firebaseUser) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await completeGoogleRoleSelection(role, fullName);
      showToast('Account setup completed.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save account role.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-xs p-4">
      <form
        onSubmit={handleConfirm}
        className="w-full max-w-md rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-5"
      >
        <div>
          <h2 className="text-xl font-bold text-[#F8FAFC]">Complete Your VentureSphere Account</h2>
          <p className="mt-1 text-sm text-[#94A3B8]">
            Choose your primary workspace role to initialize your profile.
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium text-[#94A3B8]" htmlFor="google-fullname">
            Full Name
          </label>
          <input
            id="google-fullname"
            type="text"
            required
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Your full name"
            className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3.5 py-2.5 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
          />
        </div>

        <div className="space-y-2">
          <span className="text-xs font-medium text-[#94A3B8]">Account Role</span>
          <div className="grid grid-cols-2 gap-2.5">
            {(
              [
                { value: 'customer', label: 'Customer', desc: 'Shop & track orders' },
                { value: 'seller', label: 'Seller', desc: 'List & manage products' },
                { value: 'entrepreneur', label: 'Entrepreneur', desc: 'Launch & pitch startups' },
                { value: 'investor', label: 'Investor', desc: 'Discover ventures' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setRole(opt.value)}
                className={`text-left rounded-lg border p-3 transition-colors ${
                  role === opt.value
                    ? 'bg-[#6654F1]/15 border-[#6654F1] text-[#F8FAFC]'
                    : 'bg-[#111827] border-slate-800 text-[#94A3B8] hover:border-slate-700'
                }`}
              >
                <div className="text-sm font-semibold">{opt.label}</div>
                <div className="text-xs opacity-80 mt-0.5">{opt.desc}</div>
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 pt-2">
          <button
            type="button"
            onClick={() => void logout()}
            className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-[#94A3B8] hover:text-[#F8FAFC]"
          >
            Sign Out
          </button>
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-medium transition-colors disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Continue to Workspace'}
          </button>
        </div>
      </form>
    </div>
  );
}

export function DashboardLayout({ title, children }: { title?: string; children?: React.ReactNode }) {
  const { firebaseUser, profile, resendVerificationEmail, refreshVerificationStatus, logout } = useAuth();
  const { itemCount } = useCart();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsubNotif = subscribeMyNotifications(firebaseUser.uid, setNotifications);
    const unsubConv = subscribeMyConversations(firebaseUser.uid, (convs) => {
      const total = convs.reduce((sum, c) => sum + Number(c.unreadCounts?.[firebaseUser.uid] || 0), 0);
      setUnreadMessages(total);
    });
    return () => {
      unsubNotif();
      unsubConv();
    };
  }, [firebaseUser]);

  useEffect(() => {
    let robotsMeta = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
    const created = !robotsMeta;
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.name = 'robots';
      document.head.appendChild(robotsMeta);
    }
    const previous = robotsMeta.content || 'index, follow';
    robotsMeta.content = 'noindex, nofollow';
    return () => {
      if (created && robotsMeta?.parentNode) {
        robotsMeta.parentNode.removeChild(robotsMeta);
      } else if (robotsMeta) {
        robotsMeta.content = previous;
      }
    };
  }, []);

  const unreadAlerts = notifications.filter((n) => !n.read).length;
  const role: UserRole = profile?.role || 'customer';
  const navItems = getRoleNavItems(role, itemCount, unreadMessages, unreadAlerts);

  const handleResend = async () => {
    setVerifying(true);
    try {
      await resendVerificationEmail();
      showToast('Verification email sent. Check your inbox and spam folder.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to resend verification email.', 'error');
    } finally {
      setVerifying(false);
    }
  };

  const handleRefreshVerification = async () => {
    setVerifying(true);
    try {
      const ok = await refreshVerificationStatus();
      if (ok) {
        showToast('Email verified. Full write permissions are now active.', 'success');
      } else {
        showToast('Email is not verified yet. Please click the link sent to your inbox.', 'info');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to refresh verification status.', 'error');
    } finally {
      setVerifying(false);
    }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/');
    showToast('Signed out securely.', 'info');
  };

  const navClass = ({ isActive }: { isActive: boolean }) =>
    `flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
      isActive
        ? 'bg-[#6654F1] text-white'
        : 'text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#151D2E]'
    }`;

  return (
    <div className="min-h-screen bg-[#080B14] text-[#F8FAFC] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-[#111827] border-r border-slate-800/80">
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800/80">
          <Link to="/" className="font-display text-lg font-bold tracking-tight text-[#F8FAFC]">
            VentureSphere
          </Link>
        </div>

        <div className="px-4 py-4 border-b border-slate-800/80 flex items-center gap-3">
          {profile?.profileImage ? (
            <img
              src={profile.profileImage}
              alt={profile.fullName || 'Profile avatar'}
              className="w-10 h-10 rounded-full object-cover border border-slate-700 shrink-0"
            />
          ) : (
            <div className="w-10 h-10 rounded-full bg-[#6654F1]/20 border border-[#6654F1]/40 flex items-center justify-center text-sm font-bold text-[#F8FAFC] shrink-0">
              {(profile?.fullName || firebaseUser?.displayName || 'V').charAt(0).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-xs text-[#94A3B8]">Signed in as</div>
            <div className="text-sm font-semibold text-[#F8FAFC] truncate mt-0.5">
              {profile?.fullName || firebaseUser?.displayName || 'Member'}
            </div>
            <div className="text-xs text-[#6654F1] font-medium capitalize mt-0.5">
              {role} Workspace
            </div>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1" aria-label="Dashboard Navigation">
          {navItems.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.to.split('/').length <= 3} className={navClass}>
              <span className="flex items-center gap-2.5 truncate">
                {item.icon}
                <span className="truncate">{item.label}</span>
              </span>
              {typeof item.badge === 'number' && item.badge > 0 && (
                <span className="font-mono-tabular text-xs px-1.5 py-0.5 rounded bg-black/25 text-white">
                  {item.badge}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-slate-800/80 space-y-1">
          <Link
            to="/"
            className="flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-sm text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-[#151D2E] transition-colors"
          >
            <Compass className="w-4 h-4" />
            <span>Public Website</span>
          </Link>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-sm text-[#94A3B8] hover:text-[#EF4444] hover:bg-[#151D2E] transition-colors"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Sidebar Overlay */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setSidebarOpen(false)} />
          <aside className="relative w-72 max-w-[85vw] bg-[#111827] border-r border-slate-800 flex flex-col h-full z-10">
            <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
              <Link to="/" onClick={() => setSidebarOpen(false)} className="font-display text-lg font-bold">
                VentureSphere
              </Link>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                className="p-1.5 text-[#94A3B8] hover:text-[#F8FAFC]"
                aria-label="Close sidebar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.to.split('/').length <= 3}
                  onClick={() => setSidebarOpen(false)}
                  className={navClass}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    {item.icon}
                    <span className="truncate">{item.label}</span>
                  </span>
                  {typeof item.badge === 'number' && item.badge > 0 && (
                    <span className="font-mono-tabular text-xs">{item.badge}</span>
                  )}
                </NavLink>
              ))}
            </nav>
            <div className="p-3 border-t border-slate-800">
              <button
                type="button"
                onClick={handleLogout}
                className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-sm text-[#EF4444] hover:bg-[#151D2E]"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign Out</span>
              </button>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-16 bg-[#080B14]/90 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-slate-800/60"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-[#94A3B8] truncate">
              <span className="hidden sm:inline capitalize">{role} Dashboard</span>
              {title && (
                <>
                  <span className="hidden sm:inline mx-2 text-slate-600">/</span>
                  <span className="text-[#F8FAFC] font-medium">{title}</span>
                </>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {role === 'customer' && (
              <Link
                to="/cart"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#151D2E] border border-slate-800 text-xs font-medium text-[#F8FAFC] hover:border-slate-700"
              >
                <ShoppingBag className="w-3.5 h-3.5 text-[#3478F6]" />
                <span className="font-mono-tabular">{itemCount}</span>
              </Link>
            )}
            <Link
              to="/notifications"
              className="relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#151D2E] border border-slate-800 text-xs font-medium text-[#F8FAFC] hover:border-slate-700"
              aria-label="View notifications"
            >
              <Bell className="w-3.5 h-3.5 text-[#94A3B8]" />
              {unreadAlerts > 0 && (
                <span className="font-mono-tabular text-[#6654F1] font-semibold">{unreadAlerts}</span>
              )}
            </Link>
          </div>
        </header>

        {firebaseUser && !firebaseUser.emailVerified && (
          <div className="bg-amber-500/10 border-b border-amber-500/30 px-4 sm:px-6 lg:px-8 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start sm:items-center gap-2.5 text-sm text-amber-200">
              <MailWarning className="w-4 h-4 text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
              <span>
                Verify your email address (<span className="font-medium">{firebaseUser.email}</span>) to unlock writing products, publishing startups, messaging, and orders.
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={verifying}
                onClick={handleResend}
                className="px-3 py-1.5 rounded-lg border border-amber-400/40 text-xs font-medium text-amber-100 hover:bg-amber-500/20 whitespace-nowrap"
              >
                Resend Email
              </button>
              <button
                type="button"
                disabled={verifying}
                onClick={handleRefreshVerification}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                I&apos;ve Verified
              </button>
            </div>
          </div>
        )}

        {profile?.accountStatus === 'suspended' && (
          <div className="bg-[#EF4444]/10 border-b border-[#EF4444]/30 px-4 sm:px-6 lg:px-8 py-3 text-sm text-red-200">
            Your account status is currently suspended by platform administration. Contact support for review.
          </div>
        )}

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children ?? <Outlet />}
        </main>
      </div>
    </div>
  );
}
