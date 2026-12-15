import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BarChart3,
  Briefcase,
  Building2,
  Lock,
  MessageSquare,
  ShoppingBag,
} from 'lucide-react';
import type { Product, PublicProfile, Startup } from '../../shared/types.ts';
import { ResilientImage } from '../components/ResilientImage.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { getDashboardHomeForRole } from '../layouts/PublicLayout.tsx';
import { formatCurrency } from '../lib/validation.ts';
import {
  subscribeActiveProducts,
  subscribeActiveStartups,
  subscribePublicProfiles,
} from '../services/firestoreService.ts';

export function LandingPage() {
  const { firebaseUser, profile } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [startups, setStartups] = useState<Startup[]>([]);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [loadingStats, setLoadingStats] = useState(true);

  useEffect(() => {
    const unsubP = subscribeActiveProducts((list) => {
      setProducts(list);
      setLoadingStats(false);
    });
    const unsubS = subscribeActiveStartups((list) => {
      setStartups(list);
      setLoadingStats(false);
    });
    const unsubU = subscribePublicProfiles((list) => {
      setProfiles(list);
      setLoadingStats(false);
    });
    return () => {
      unsubP();
      unsubS();
      unsubU();
    };
  }, []);

  const features = [
    {
      num: '01.',
      title: 'Digital Marketplace',
      desc: 'Browse verified seller catalogs with live stock tracking, persistent carts, wishlists, and transparent checkout.',
      icon: <ShoppingBag className="w-5 h-5 text-[#6654F1]" />,
    },
    {
      num: '02.',
      title: 'Startup Discovery',
      desc: 'Explore emerging ventures filtered by industry, business stage, and capital goals across the Startup Hub.',
      icon: <Building2 className="w-5 h-5 text-[#3478F6]" />,
    },
    {
      num: '03.',
      title: 'Investor Connections',
      desc: 'Connect founders with verified investors through structured interest inquiries and permissioned pitch documents.',
      icon: <Briefcase className="w-5 h-5 text-[#6654F1]" />,
    },
    {
      num: '04.',
      title: 'Business Collaboration',
      desc: 'Real-time one-to-one messaging and event-driven notifications keep buyers, sellers, and founders aligned.',
      icon: <MessageSquare className="w-5 h-5 text-[#3478F6]" />,
    },
    {
      num: '05.',
      title: 'Secure Transactions',
      desc: 'Server-validated pricing, Stripe Checkout session integrity, webhook signature checks, and strict role isolation.',
      icon: <Lock className="w-5 h-5 text-[#6654F1]" />,
    },
    {
      num: '06.',
      title: 'Business Analytics',
      desc: 'Role-tailored operational dashboards built exclusively on live database records with zero fabricated metrics.',
      icon: <BarChart3 className="w-5 h-5 text-[#3478F6]" />,
    },
  ];

  const howItWorks = [
    {
      role: 'Customers',
      summary: 'Discover verified products, manage persistent carts and wishlists, complete checkout, and track order fulfillment.',
      cta: 'Browse Marketplace',
      to: '/marketplace',
    },
    {
      role: 'Sellers',
      summary: 'Launch storefronts, publish inventory with real-time stock control, fulfill customer orders, and analyze revenue.',
      cta: 'Start Selling',
      to: '/register?role=seller',
    },
    {
      role: 'Entrepreneurs',
      summary: 'Publish startup profiles, share validated pitch summaries, guard private due-diligence files, and engage investors.',
      cta: 'Launch Startup Profile',
      to: '/register?role=entrepreneur',
    },
    {
      role: 'Investors',
      summary: 'Filter opportunities by industry and stage, bookmark promising startups, express interest, and message founders directly.',
      cta: 'Explore Startup Hub',
      to: '/startup-hub',
    },
  ];

  return (
    <div className="bg-[#080B14] text-[#F8FAFC]">
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-20 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <p className="text-xs font-medium tracking-wider uppercase text-[#3478F6]">
              Connecting Ideas · Empowering Entrepreneurs · Building the Future
            </p>
            <h1 className="font-display text-4xl sm:text-5xl font-bold tracking-tight text-[#F8FAFC] leading-[1.1]">
              Where Business Ideas Meet Opportunity.
            </h1>
            <p className="text-base sm:text-lg text-[#94A3B8] leading-relaxed max-w-xl">
              Discover products, connect with entrepreneurs, explore investment opportunities, and grow your business with one connected ecosystem.
            </p>
            <div className="flex flex-wrap items-center gap-4 pt-2">
              <Link
                to="/marketplace"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-semibold transition-colors whitespace-nowrap"
              >
                Explore Marketplace
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to={firebaseUser ? getDashboardHomeForRole(profile?.role) : '/register'}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#151D2E] border border-slate-700 hover:border-slate-500 text-[#F8FAFC] text-sm font-semibold transition-colors whitespace-nowrap"
              >
                {firebaseUser ? 'Open My Workspace' : 'Join VentureSphere'}
              </Link>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="h-full min-h-[280px] lg:min-h-[380px] rounded-xl overflow-hidden border border-slate-800 bg-[#151D2E]">
              <ResilientImage
                src="/src/assets/images/hero_ecosystem_network_1795940888847.jpg"
                alt="Connected global business ecosystem architecture"
                className="w-full h-full object-cover"
                fallbackKind="startup"
                eager
              />
            </div>
          </div>
        </div>

        {/* Live Firestore Platform Statistics */}
        <div className="mt-12 rounded-xl bg-[#151D2E] border border-slate-800/90 p-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-4 mb-5 border-b border-slate-800/80">
            <h2 className="text-sm font-semibold text-[#F8FAFC]">Live Platform Totals</h2>
            <span className="text-xs text-[#94A3B8]">
              Calculated directly from active Firestore collections
            </span>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
            <div>
              <div className="text-xs text-[#94A3B8]">Active Products</div>
              <div className="mt-1 font-mono-tabular text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
                {loadingStats ? '—' : products.length}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#94A3B8]">Published Startups</div>
              <div className="mt-1 font-mono-tabular text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
                {loadingStats ? '—' : startups.length}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#94A3B8]">Registered Members</div>
              <div className="mt-1 font-mono-tabular text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
                {loadingStats ? '—' : profiles.length}
              </div>
            </div>
            <div>
              <div className="text-xs text-[#94A3B8]">Founders &amp; Investors</div>
              <div className="mt-1 font-mono-tabular text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
                {loadingStats
                  ? '—'
                  : profiles.filter((p) => p.role === 'entrepreneur' || p.role === 'investor').length}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Features Section */}
      <section className="border-t border-slate-800/70 bg-[#111827]/40 py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl mb-12">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
              One Unified Ecosystem for Commerce and Capital
            </h2>
            <p className="mt-3 text-sm sm:text-base text-[#94A3B8] leading-relaxed">
              Every role operates inside a dedicated workspace backed by real-time Firestore records, isolated privacy controls, and verified transaction workflows.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((feat) => (
              <div
                key={feat.num}
                className="rounded-xl bg-[#151D2E] border border-slate-800/90 p-6 flex flex-col justify-between space-y-4"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono-tabular text-xs font-medium text-[#94A3B8]">
                    {feat.num}
                  </span>
                  {feat.icon}
                </div>
                <div>
                  <h3 className="text-lg font-semibold text-[#F8FAFC]">{feat.title}</h3>
                  <p className="mt-2 text-sm text-[#94A3B8] leading-relaxed">{feat.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How It Works */}
      <section className="border-t border-slate-800/70 py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10">
            <div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
                How VentureSphere Works
              </h2>
              <p className="mt-2 text-sm sm:text-base text-[#94A3B8]">
                Purpose-built dashboards tailored to each participant in the business lifecycle.
              </p>
            </div>
            <Link
              to="/register"
              className="text-sm font-medium text-[#3478F6] hover:text-[#6654F1] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              Create an account
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {howItWorks.map((item) => (
              <div
                key={item.role}
                className="rounded-xl bg-[#151D2E] border border-slate-800/90 p-6 flex flex-col justify-between gap-5"
              >
                <div>
                  <h3 className="text-lg font-semibold text-[#F8FAFC]">{item.role}</h3>
                  <p className="mt-2 text-sm text-[#94A3B8] leading-relaxed">{item.summary}</p>
                </div>
                <div>
                  <Link
                    to={item.to}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-[#3478F6] hover:text-[#F8FAFC] transition-colors"
                  >
                    {item.cta}
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Live Preview of Marketplace & Startup Hub (only populated when real records exist) */}
      {(products.length > 0 || startups.length > 0) && (
        <section className="border-t border-slate-800/70 bg-[#111827]/30 py-16 lg:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
            {products.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-6">
                  <h2 className="font-display text-2xl font-bold text-[#F8FAFC]">
                    Latest Marketplace Listings
                  </h2>
                  <Link
                    to="/marketplace"
                    className="text-sm font-medium text-[#3478F6] hover:text-[#F8FAFC] whitespace-nowrap"
                  >
                    View all products
                  </Link>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {products.slice(0, 3).map((product) => (
                    <Link
                      key={product.id}
                      to={`/marketplace/${product.id}`}
                      className="group rounded-xl bg-[#151D2E] border border-slate-800/90 overflow-hidden hover:border-slate-700 transition-colors"
                    >
                      <div className="aspect-[4/3] bg-[#111827] overflow-hidden">
                        <ResilientImage
                          src={product.images[0]}
                          alt={product.name}
                          className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                          label={product.name}
                        />
                      </div>
                      <div className="p-5 space-y-2">
                        <div className="text-xs text-[#94A3B8]">
                          <span>{product.category}</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{product.sellerName}</span>
                        </div>
                        <h3 className="text-base font-semibold text-[#F8FAFC] truncate">
                          {product.name}
                        </h3>
                        <div className="font-mono-tabular text-sm font-semibold text-[#3478F6]">
                          {formatCurrency(product.price, product.currency)}
                        </div>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}

            {startups.length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-6">
                  <h2 className="font-display text-2xl font-bold text-[#F8FAFC]">
                    Active Startup Opportunities
                  </h2>
                  <Link
                    to="/startup-hub"
                    className="text-sm font-medium text-[#3478F6] hover:text-[#F8FAFC] whitespace-nowrap"
                  >
                    Explore Startup Hub
                  </Link>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {startups.slice(0, 2).map((startup) => (
                    <Link
                      key={startup.id}
                      to={`/startup-hub/${startup.id}`}
                      className="rounded-xl bg-[#151D2E] border border-slate-800/90 p-6 hover:border-slate-700 transition-colors flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2">
                        <div className="text-xs text-[#94A3B8]">
                          <span>{startup.industry}</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{startup.businessStage}</span>
                          <span className="mx-1.5" aria-hidden="true">·</span>
                          <span>{startup.fundingStatus}</span>
                        </div>
                        <h3 className="text-lg font-semibold text-[#F8FAFC]">{startup.name}</h3>
                        <p className="text-sm text-[#94A3B8] line-clamp-2 leading-relaxed">
                          {startup.shortDescription}
                        </p>
                      </div>
                      <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
                        <span className="text-[#94A3B8]">Founder: {startup.founderName}</span>
                        <span className="font-mono-tabular font-semibold text-[#10B981]">
                          Target {formatCurrency(startup.fundingTarget, startup.currency)}
                        </span>
                      </div>
                    </Link>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
