import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Heart,
  MapPin,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Star,
  Store,
} from 'lucide-react';
import type { FeaturedProduct, Product, PublicProfile } from '../../shared/types.ts';
import { ResilientImage } from '../components/ResilientImage.tsx';
import { CardGridSkeleton, EmptyState } from '../components/StateViews.tsx';
import { useCart } from '../context/CartContext.tsx';
import { formatCurrency, normalizeToPoisha, takaToPoisha } from '../lib/validation.ts';
import {
  incrementFeaturedClickCount,
  incrementFeaturedViewCount,
  subscribeActiveProducts,
  subscribeFeaturedProductsPublic,
  subscribePublicProfiles,
} from '../services/firestoreService.ts';

type SortOption = 'newest' | 'price_asc' | 'price_desc';

export function MarketplacePage() {
  const { addToCart, wishlistIds, toggleWishlist } = useCart();
  const [products, setProducts] = useState<Product[]>([]);
  const [featuredProducts, setFeaturedProducts] = useState<FeaturedProduct[]>([]);
  const [profiles, setProfiles] = useState<PublicProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [carouselOffset, setCarouselOffset] = useState(0);

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [maxPrice, setMaxPrice] = useState<string>('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortOption>('newest');

  useEffect(() => {
    const unsub = subscribeActiveProducts((list) => {
      setProducts(list);
      setLoading(false);
    });
    const unsubF = subscribeFeaturedProductsPublic((list) => {
      setFeaturedProducts(list);
      list.forEach((fp) => {
        const key = `vs_feat_view_${fp.id}`;
        try {
          if (!sessionStorage.getItem(key)) {
            sessionStorage.setItem(key, '1');
            void incrementFeaturedViewCount(fp.id);
          }
        } catch {
          // Ignore storage quota errors
        }
      });
    });
    const unsubProfiles = subscribePublicProfiles((list) => {
      setProfiles(list);
    });
    return () => {
      unsub();
      unsubF();
      unsubProfiles();
    };
  }, []);

  const profileMap = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    profiles.forEach((p) => map.set(p.uid, p));
    return map;
  }, [profiles]);

  const sellerDirectory = useMemo(() => {
    const counts = new Map<string, { sellerId: string; sellerName: string; count: number }>();
    for (const p of products) {
      const existing = counts.get(p.sellerId);
      if (existing) {
        existing.count += 1;
      } else {
        counts.set(p.sellerId, {
          sellerId: p.sellerId,
          sellerName: p.sellerName,
          count: 1,
        });
      }
    }

    // Include profiles explicitly registered as seller even if 0 products yet
    for (const prof of profiles) {
      if (prof.role === 'seller' && !counts.has(prof.uid)) {
        counts.set(prof.uid, {
          sellerId: prof.uid,
          sellerName: prof.storeName || prof.fullName,
          count: 0,
        });
      }
    }

    return Array.from(counts.values())
      .map((entry) => {
        const prof = profileMap.get(entry.sellerId);
        return {
          sellerId: entry.sellerId,
          storeName: prof?.storeName?.trim() || prof?.fullName?.trim() || entry.sellerName,
          description: prof?.storeDescription?.trim() || prof?.bio?.trim() || '',
          location: prof?.location?.trim() || '',
          profileImage: prof?.profileImage || '',
          productCount: entry.count,
        };
      })
      .sort((a, b) => b.productCount - a.productCount || a.storeName.localeCompare(b.storeName));
  }, [products, profiles, profileMap]);

  const featuredProductIdSet = useMemo(
    () => new Set(featuredProducts.map((fp) => fp.productId)),
    [featuredProducts],
  );

  const visibleCarousel = useMemo(() => {
    if (featuredProducts.length <= 3) return featuredProducts;
    const clamped = Math.min(carouselOffset, Math.max(0, featuredProducts.length - 3));
    return featuredProducts.slice(clamped, clamped + 3);
  }, [featuredProducts, carouselOffset]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category))).sort();
    return ['All', ...unique];
  }, [products]);

  const filtered = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const maxPoisha = maxPrice.trim() ? takaToPoisha(Number(maxPrice)) : null;

    return products
      .filter((p) => {
        const pricePoisha = normalizeToPoisha(p.price, p.currency);
        if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
        if (inStockOnly && p.stock <= 0) return false;
        if (maxPoisha !== null && !Number.isNaN(maxPoisha) && pricePoisha > maxPoisha) return false;
        if (q) {
          const match =
            p.name.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            p.sellerName.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q) ||
            (p.brand || '').toLowerCase().includes(q);
          if (!match) return false;
        }
        return true;
      })
      .sort((a, b) => {
        const priceA = normalizeToPoisha(a.price, a.currency);
        const priceB = normalizeToPoisha(b.price, b.currency);
        if (sortBy === 'price_asc') return priceA - priceB;
        if (sortBy === 'price_desc') return priceB - priceA;
        return 0;
      });
  }, [inStockOnly, maxPrice, products, searchTerm, selectedCategory, sortBy]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-12">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F8FAFC]">Digital Marketplace</h1>
          <p className="mt-1.5 text-sm text-[#94A3B8]">
            Discover Admin-curated Featured Products and browse dedicated Seller Storefront Portals with BDT pricing.
          </p>
        </div>
        <div className="text-xs text-[#94A3B8] font-mono-tabular">
          {featuredProducts.length} featured · {sellerDirectory.length} seller portals · {products.length} catalog items
        </div>
      </div>

      {/* SECTION 1: Admin-Controlled Featured Products Showcase */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="font-display text-xl font-bold text-[#F8FAFC] flex items-center gap-2">
              <Star className="w-5 h-5 text-amber-400 fill-amber-400" />
              Featured Products
            </h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Curated exclusively by VentureSphere Administration. Standard listings live inside each Seller Portal.
            </p>
          </div>
          {featuredProducts.length > 3 && (
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setCarouselOffset((prev) => Math.max(0, prev - 1))}
                disabled={carouselOffset === 0}
                aria-label="Previous featured products"
                className="p-2 rounded-lg bg-[#151D2E] border border-slate-700 text-[#F8FAFC] disabled:opacity-40 hover:border-slate-500 transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() =>
                  setCarouselOffset((prev) => Math.min(Math.max(0, featuredProducts.length - 3), prev + 1))
                }
                disabled={carouselOffset >= featuredProducts.length - 3}
                aria-label="Next featured products"
                className="p-2 rounded-lg bg-[#151D2E] border border-slate-700 text-[#F8FAFC] disabled:opacity-40 hover:border-slate-500 transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {featuredProducts.length === 0 ? (
          <div className="rounded-xl bg-[#151D2E] border border-slate-800/90 p-6 text-center space-y-2">
            <p className="text-sm font-medium text-[#F8FAFC]">No Admin-featured products are active right now.</p>
            <p className="text-xs text-[#94A3B8]">
              Browse any Seller Storefront Portal below to explore all available products.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {visibleCarousel.map((fp) => (
              <div
                key={fp.id}
                className="group rounded-xl bg-[#151D2E] border border-amber-500/30 overflow-hidden flex flex-col justify-between hover:border-amber-400/60 transition-colors"
              >
                <div>
                  <Link
                    to={`/marketplace/${fp.productId}`}
                    onClick={() => void incrementFeaturedClickCount(fp.id)}
                    className="relative block aspect-[4/3] bg-[#111827] overflow-hidden"
                  >
                    <ResilientImage
                      src={fp.productImage}
                      alt={fp.productName}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                      label={fp.productName}
                    />
                    <span className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/90 text-[#080B14] text-[11px] font-semibold">
                      <Star className="w-3 h-3 fill-[#080B14]" />
                      Featured
                    </span>
                  </Link>
                  <div className="p-5 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#94A3B8]">
                      <div className="truncate">
                        <span>{fp.productCategory}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <Link
                          to={`/sellers/${fp.sellerId}`}
                          className="hover:text-[#3478F6] transition-colors"
                        >
                          {fp.sellerName}
                        </Link>
                      </div>
                      {typeof fp.productRating === 'number' && fp.productRating > 0 && (
                        <span className="inline-flex items-center gap-1 text-amber-400 font-mono-tabular shrink-0">
                          <Star className="w-3 h-3 fill-amber-400" />
                          {fp.productRating.toFixed(1)}
                        </span>
                      )}
                    </div>
                    <Link
                      to={`/marketplace/${fp.productId}`}
                      onClick={() => void incrementFeaturedClickCount(fp.id)}
                      className="block text-base font-semibold text-[#F8FAFC] hover:text-[#3478F6] truncate"
                    >
                      {fp.productName}
                    </Link>
                    {fp.productDescription && (
                      <p className="text-xs text-[#94A3B8] line-clamp-2 leading-relaxed">
                        {fp.productDescription}
                      </p>
                    )}
                  </div>
                </div>
                <div className="px-5 pb-5 pt-2 flex items-center justify-between gap-3">
                  <span className="font-mono-tabular text-base font-bold text-[#F8FAFC]">
                    {formatCurrency(fp.productPrice, fp.productCurrency)}
                  </span>
                  <Link
                    to={`/marketplace/${fp.productId}`}
                    onClick={() => void incrementFeaturedClickCount(fp.id)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-xs font-semibold transition-colors"
                  >
                    View Product
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* SECTION 2: Dedicated Seller & Startup Directory */}
      <section className="space-y-4 pt-4 border-t border-slate-800/80">
        <div>
          <h2 className="font-display text-xl font-bold text-[#F8FAFC] flex items-center gap-2">
            <Store className="w-5 h-5 text-[#3478F6]" />
            Seller &amp; Startup Portals
          </h2>
          <p className="text-xs text-[#94A3B8] mt-0.5">
            Every registered seller maintains their own dedicated storefront portal. Free product listings appear inside each store.
          </p>
        </div>

        {sellerDirectory.length === 0 ? (
          <EmptyState
            title="No seller portals registered yet"
            description="Sellers can register and launch their storefront portal in minutes."
            action={
              <Link
                to="/register?role=seller"
                className="px-4 py-2 rounded-lg bg-[#6654F1] text-white text-sm font-medium"
              >
                Register as a Seller
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {sellerDirectory.map((s) => (
              <Link
                key={s.sellerId}
                to={`/sellers/${s.sellerId}`}
                className="group rounded-xl bg-[#151D2E] border border-slate-800/90 p-5 hover:border-[#3478F6]/60 transition-colors flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-3.5">
                  {s.profileImage ? (
                    <img
                      src={s.profileImage}
                      alt={s.storeName}
                      className="w-12 h-12 rounded-lg object-cover border border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-lg bg-[#111827] border border-slate-700 flex items-center justify-center shrink-0">
                      <Store className="w-5 h-5 text-[#3478F6]" />
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <h3 className="text-sm font-semibold text-[#F8FAFC] truncate group-hover:text-[#3478F6] transition-colors">
                        {s.storeName}
                      </h3>
                      <BadgeCheck className="w-3.5 h-3.5 text-[#10B981] shrink-0" />
                    </div>
                    {s.location && (
                      <div className="inline-flex items-center gap-1 text-[11px] text-[#94A3B8]">
                        <MapPin className="w-3 h-3" />
                        {s.location}
                      </div>
                    )}
                    {s.description && (
                      <p className="text-xs text-[#94A3B8] line-clamp-2 leading-relaxed">
                        {s.description}
                      </p>
                    )}
                  </div>
                </div>
                <div className="pt-3 border-t border-slate-800/80 flex items-center justify-between text-xs">
                  <span className="font-mono-tabular text-[#94A3B8]">
                    {s.productCount} {s.productCount === 1 ? 'product' : 'products'}
                  </span>
                  <span className="inline-flex items-center gap-1 font-medium text-[#3478F6]">
                    Visit Portal
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>

      {/* SECTION 3: Search All Seller Catalog Products */}
      <section className="space-y-5 pt-4 border-t border-slate-800/80">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="font-display text-xl font-bold text-[#F8FAFC]">All Seller Catalog Listings</h2>
            <p className="text-xs text-[#94A3B8] mt-0.5">
              Search across every seller portal. Click any seller name to open their dedicated storefront.
            </p>
          </div>
          <span className="text-xs text-[#94A3B8] font-mono-tabular">
            {filtered.length} {filtered.length === 1 ? 'item' : 'items'} shown
          </span>
        </div>

        {/* Filter & Search Bar */}
        <div className="rounded-xl bg-[#151D2E] border border-slate-800/90 p-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-5 relative">
              <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
              <input
                type="search"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search products, brands, sellers, or categories..."
                className="w-full rounded-lg bg-[#111827] border border-slate-700 pl-10 pr-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
              />
            </div>

            <div className="md:col-span-3 relative">
              <SlidersHorizontal className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-3" />
              <input
                type="number"
                min="0"
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="Max price (BDT ৳)"
                className="w-full rounded-lg bg-[#111827] border border-slate-700 pl-10 pr-3.5 py-2 text-sm text-[#F8FAFC] font-mono-tabular focus:border-[#3478F6] focus:outline-none"
              />
            </div>

            <div className="md:col-span-2">
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as SortOption)}
                aria-label="Sort products"
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
              >
                <option value="newest">Sort: Newest</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
            </div>

            <div className="md:col-span-2 flex items-center">
              <label className="inline-flex items-center gap-2 text-sm text-[#94A3B8] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                  className="rounded border-slate-700 bg-[#111827] text-[#6654F1]"
                />
                <span>In stock only</span>
              </label>
            </div>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pt-1">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  selectedCategory === cat
                    ? 'bg-[#6654F1] text-white'
                    : 'bg-[#111827] text-[#94A3B8] hover:text-[#F8FAFC] border border-slate-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {/* Product Grid */}
        {loading ? (
          <CardGridSkeleton count={6} />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No marketplace products found"
            description={
              products.length === 0
                ? 'No sellers have published products yet. Sellers can add products from their Seller Dashboard.'
                : 'Try adjusting your search query, category filter, or price limit.'
            }
            action={
              products.length > 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setSelectedCategory('All');
                    setMaxPrice('');
                    setInStockOnly(false);
                  }}
                  className="px-4 py-2 rounded-lg bg-[#6654F1] text-white text-sm font-medium"
                >
                  Reset Filters
                </button>
              ) : (
                <Link
                  to="/register?role=seller"
                  className="px-4 py-2 rounded-lg bg-[#6654F1] text-white text-sm font-medium"
                >
                  Register as a Seller
                </Link>
              )
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((product) => {
              const isWishlisted = wishlistIds.includes(product.id);
              const isFeatured = featuredProductIdSet.has(product.id);
              return (
                <div
                  key={product.id}
                  className="group rounded-xl bg-[#151D2E] border border-slate-800/90 overflow-hidden flex flex-col justify-between hover:border-slate-700 transition-colors"
                >
                  <div>
                    <Link
                      to={`/marketplace/${product.id}`}
                      className="relative block aspect-[4/3] bg-[#111827] overflow-hidden"
                    >
                      <ResilientImage
                        src={product.images[0]}
                        alt={product.name}
                        className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                        label={product.name}
                      />
                      {isFeatured && (
                        <span className="absolute top-3 left-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-500/90 text-[#080B14] text-[11px] font-semibold">
                          <Star className="w-3 h-3 fill-[#080B14]" />
                          Featured
                        </span>
                      )}
                    </Link>
                    <div className="p-5 space-y-2.5">
                      <div className="text-xs text-[#94A3B8] truncate">
                        <span>{product.category}</span>
                        {product.brand && (
                          <>
                            <span className="mx-1.5" aria-hidden="true">·</span>
                            <span>{product.brand}</span>
                          </>
                        )}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <Link
                          to={`/sellers/${product.sellerId}`}
                          className="text-[#3478F6] hover:underline"
                        >
                          {product.sellerName}
                        </Link>
                      </div>
                      <Link
                        to={`/marketplace/${product.id}`}
                        className="block text-base font-semibold text-[#F8FAFC] hover:text-[#3478F6] transition-colors truncate"
                      >
                        {product.name}
                      </Link>
                      <p className="text-sm text-[#94A3B8] line-clamp-2 leading-relaxed">
                        {product.description}
                      </p>
                    </div>
                  </div>

                  <div className="px-5 pb-5 pt-2 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="font-mono-tabular text-base font-bold text-[#F8FAFC]">
                        {formatCurrency(product.price, product.currency)}
                      </span>
                      <span
                        className={`font-mono-tabular text-xs font-medium ${
                          product.stock > 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                        }`}
                      >
                        {product.stock > 0 ? `${product.stock} in stock` : 'Out of stock'}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={product.stock <= 0}
                        onClick={() => void addToCart(product, 1)}
                        className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-medium transition-colors disabled:opacity-50"
                      >
                        <ShoppingBag className="w-4 h-4" />
                        <span>Add to Cart</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleWishlist(product.id)}
                        aria-label={isWishlisted ? 'Remove from wishlist' : 'Save to wishlist'}
                        className={`p-2 rounded-lg border transition-colors ${
                          isWishlisted
                            ? 'bg-[#EF4444]/15 border-[#EF4444]/40 text-[#EF4444]'
                            : 'bg-[#111827] border-slate-700 text-[#94A3B8] hover:text-[#F8FAFC]'
                        }`}
                      >
                        <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-current' : ''}`} />
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
