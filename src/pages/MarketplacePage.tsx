import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Search, ShoppingBag, SlidersHorizontal } from 'lucide-react';
import type { Product } from '../../shared/types.ts';
import { ResilientImage } from '../components/ResilientImage.tsx';
import { CardGridSkeleton, EmptyState } from '../components/StateViews.tsx';
import { useCart } from '../context/CartContext.tsx';
import { formatCurrency, normalizeToPoisha, takaToPoisha } from '../lib/validation.ts';
import { subscribeActiveProducts } from '../services/firestoreService.ts';

type SortOption = 'newest' | 'price_asc' | 'price_desc';

export function MarketplacePage() {
  const { addToCart, wishlistIds, toggleWishlist } = useCart();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);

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
    return () => unsub();
  }, []);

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
        return 0; // already sorted newest from Firestore
      });
  }, [inStockOnly, maxPrice, products, searchTerm, selectedCategory, sortBy]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold text-[#F8FAFC]">Digital Marketplace</h1>
          <p className="mt-1.5 text-sm text-[#94A3B8]">
            Verified products listed by VentureSphere sellers with real-time stock and BDT pricing.
          </p>
        </div>
        <div className="text-xs text-[#94A3B8] font-mono-tabular">
          {filtered.length} {filtered.length === 1 ? 'product' : 'products'} shown
        </div>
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

        {/* Category Filter Tabs */}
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
              ? 'No sellers have published products yet. Sellers can add products from their Seller Dashboard, or administrators can seed sample listings.'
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
            return (
              <div
                key={product.id}
                className="group rounded-xl bg-[#151D2E] border border-slate-800/90 overflow-hidden flex flex-col justify-between hover:border-slate-700 transition-colors"
              >
                <div>
                  <Link to={`/marketplace/${product.id}`} className="block aspect-[4/3] bg-[#111827] overflow-hidden">
                    <ResilientImage
                      src={product.images[0]}
                      alt={product.name}
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                      label={product.name}
                    />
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
                      <span>{product.sellerName}</span>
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
    </div>
  );
}
