/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import type { UserRole } from '../shared/types.ts';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { CartProvider } from './context/CartContext.tsx';
import { ToastProvider } from './context/ToastContext.tsx';
import { DashboardLayout, GoogleRoleCompletionModal } from './layouts/DashboardLayout.tsx';
import { PublicLayout, getDashboardHomeForRole } from './layouts/PublicLayout.tsx';
import {
  AdminOrdersView,
  AdminOverview,
  AdminProductsView,
  AdminReportsView,
  AdminSettingsView,
  AdminStartupsView,
  AdminUsersView,
} from './pages/AdminDashboard.tsx';
import { AdminFeaturedView } from './pages/AdminFeaturedView.tsx';
import { LoginPage, RegisterPage } from './pages/AuthPages.tsx';
import { CartCheckoutPage } from './pages/CartCheckoutPage.tsx';
import { MessagesPage, NotificationsPage, ProfileSettingsPage } from './pages/CollaborationPages.tsx';
import {
  CustomerOrdersView,
  CustomerOverview,
  CustomerWishlistView,
} from './pages/CustomerDashboard.tsx';
import {
  EntrepreneurDocumentsView,
  EntrepreneurInterestsView,
  EntrepreneurInvestorDirectoryView,
  EntrepreneurOverview,
  EntrepreneurStartupsView,
} from './pages/EntrepreneurDashboard.tsx';
import {
  InvestorInterestsView,
  InvestorOverview,
  InvestorSavedView,
} from './pages/InvestorDashboard.tsx';
import { LandingPage } from './pages/LandingPage.tsx';
import { MarketplacePage } from './pages/MarketplacePage.tsx';
import { ProductDetailsPage } from './pages/ProductDetailsPage.tsx';
import { AboutPage, ContactPage, PrivacyPage, TermsPage } from './pages/PublicInfoPages.tsx';
import {
  SellerAnalyticsView,
  SellerOrdersView,
  SellerOverview,
  SellerProductsView,
} from './pages/SellerDashboard.tsx';
import { SellerPortalPage } from './pages/SellerPortalPage.tsx';
import { SellerPromotionView } from './pages/SellerPromotionView.tsx';
import { StartupDetailsPage } from './pages/StartupDetailsPage.tsx';
import { StartupHubPage } from './pages/StartupHubPage.tsx';

function FullScreenLoader() {
  return (
    <div className="min-h-screen bg-[#080B14] flex items-center justify-center">
      <div className="flex flex-col items-center gap-3">
        <div className="w-8 h-8 rounded-full border-2 border-[#6654F1] border-t-transparent animate-spin" />
        <span className="text-xs text-[#94A3B8]">Loading VentureSphere...</span>
      </div>
    </div>
  );
}

function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { firebaseUser, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!firebaseUser) return <Navigate to="/login" replace />;
  return <>{children}</>;
}

function RoleRoute({
  allowedRoles,
  children,
}: {
  allowedRoles: UserRole[];
  children: React.ReactNode;
}) {
  const { firebaseUser, profile, loading, needsRoleSelection } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (!firebaseUser) return <Navigate to="/login" replace />;
  if (needsRoleSelection || !profile) {
    return <FullScreenLoader />;
  }
  if (!allowedRoles.includes(profile.role)) {
    return <Navigate to={getDashboardHomeForRole(profile.role)} replace />;
  }
  return <>{children}</>;
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <CartProvider>
            <BrowserRouter>
              <GoogleRoleCompletionModal />
              <Routes>
                {/* Public Ecosystem Routes */}
                <Route element={<PublicLayout />}>
                  <Route path="/" element={<LandingPage />} />
                  <Route path="/marketplace" element={<MarketplacePage />} />
                  <Route path="/marketplace/:productId" element={<ProductDetailsPage />} />
                  <Route path="/sellers/:sellerId" element={<SellerPortalPage />} />
                  <Route path="/startup-hub" element={<StartupHubPage />} />
                  <Route path="/startup-hub/:startupId" element={<StartupDetailsPage />} />
                  <Route path="/cart" element={<CartCheckoutPage />} />
                  <Route path="/about" element={<AboutPage />} />
                  <Route path="/contact" element={<ContactPage />} />
                  <Route path="/privacy" element={<PrivacyPage />} />
                  <Route path="/terms" element={<TermsPage />} />
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/register" element={<RegisterPage />} />
                </Route>

                {/* Shared Authenticated Collaboration Routes */}
                <Route
                  element={
                    <ProtectedRoute>
                      <DashboardLayout title="Workspace" />
                    </ProtectedRoute>
                  }
                >
                  <Route path="/messages" element={<MessagesPage />} />
                  <Route path="/notifications" element={<NotificationsPage />} />
                  <Route path="/profile" element={<ProfileSettingsPage />} />
                </Route>

                {/* Customer Workspace */}
                <Route
                  path="/dashboard/customer"
                  element={
                    <RoleRoute allowedRoles={['customer', 'admin']}>
                      <DashboardLayout title="Customer" />
                    </RoleRoute>
                  }
                >
                  <Route index element={<CustomerOverview />} />
                  <Route path="wishlist" element={<CustomerWishlistView />} />
                  <Route path="orders" element={<CustomerOrdersView />} />
                </Route>

                {/* Seller Workspace */}
                <Route
                  path="/dashboard/seller"
                  element={
                    <RoleRoute allowedRoles={['seller', 'admin']}>
                      <DashboardLayout title="Seller" />
                    </RoleRoute>
                  }
                >
                  <Route index element={<SellerOverview />} />
                  <Route path="products" element={<SellerProductsView />} />
                  <Route path="promotions" element={<SellerPromotionView />} />
                  <Route path="orders" element={<SellerOrdersView />} />
                  <Route path="analytics" element={<SellerAnalyticsView />} />
                </Route>

                {/* Entrepreneur Workspace */}
                <Route
                  path="/dashboard/entrepreneur"
                  element={
                    <RoleRoute allowedRoles={['entrepreneur', 'admin']}>
                      <DashboardLayout title="Entrepreneur" />
                    </RoleRoute>
                  }
                >
                  <Route index element={<EntrepreneurOverview />} />
                  <Route path="startups" element={<EntrepreneurStartupsView />} />
                  <Route path="documents" element={<EntrepreneurDocumentsView />} />
                  <Route path="interests" element={<EntrepreneurInterestsView />} />
                  <Route path="investors" element={<EntrepreneurInvestorDirectoryView />} />
                </Route>

                {/* Investor Workspace */}
                <Route
                  path="/dashboard/investor"
                  element={
                    <RoleRoute allowedRoles={['investor', 'admin']}>
                      <DashboardLayout title="Investor" />
                    </RoleRoute>
                  }
                >
                  <Route index element={<InvestorOverview />} />
                  <Route path="saved" element={<InvestorSavedView />} />
                  <Route path="interests" element={<InvestorInterestsView />} />
                </Route>

                {/* Administrator Workspace (Protected Admin-Only) */}
                <Route
                  path="/dashboard/admin"
                  element={
                    <RoleRoute allowedRoles={['admin']}>
                      <DashboardLayout title="Administrator" />
                    </RoleRoute>
                  }
                >
                  <Route index element={<AdminOverview />} />
                  <Route path="users" element={<AdminUsersView />} />
                  <Route path="products" element={<AdminProductsView />} />
                  <Route path="featured" element={<AdminFeaturedView />} />
                  <Route path="startups" element={<AdminStartupsView />} />
                  <Route path="orders" element={<AdminOrdersView />} />
                  <Route path="reports" element={<AdminReportsView />} />
                  <Route path="settings" element={<AdminSettingsView />} />
                </Route>

                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </BrowserRouter>
          </CartProvider>
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
