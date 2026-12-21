import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  BadgeCheck,
  Heart,
  MapPin,
  MessageSquare,
  Package,
  Search,
  ShoppingBag,
  Star,
  Store,
} from 'lucide-react';
import type { FeaturedProduct, Product, PublicProfile } from '../../shared/types.ts';
import { ResilientImage } from '../components/ResilientImage.tsx';
import { CardGridSkeleton, EmptyState } from '../components/StateViews.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useCart } from '../context/CartContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { formatCurrency } from '../lib/validation.ts';
import {
  getOrCreateConversation,
  getPublicProfile,
  subscribeFeaturedProductsPublic,
  subscribeSellerActiveProducts,
} from '../services/firestoreService.ts';

export function SellerPortalPage() {
  const { sellerId } = useParams<{ sellerId: string }>();
  const navigate = useNavigate();
  const { firebaseUser, profile } = useAuth();
  const { addToCart, wishlistIds, toggleWishlist } = useCart();
  const { showToast } = useToast();

  const [seller, setSeller] = useState<PublicProfile | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [featuredIds, setFeaturedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');

  useEffect(() => {
    if (!sellerId) return;
    let active = true;
    setLoading(true);

    getPublicProfile(sellerId)
      .then((p) => {
        if (active) setSeller(p);
      })
      .catch(() => undefined);

    const unsubProducts = subscribeSellerActiveProducts(sellerId, (list) => {
      if (!active) return;
      setProducts(list);
      setLoading(false);
    });

    const unsubFeatured = subscribeFeaturedProductsPublic((items: FeaturedProduct[]) => {
      if (!active) return;
      setFeaturedIds(new Set(items.filter((fp) => fp.sellerId === sellerId).map((fp) => fp.productId)));
    });

    return () => {
      active = false;
      unsubProducts();
      unsubFeatured();
    };
  }, [sellerId]);

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category))).sort();
    return ['All', ...unique];
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.brand || '').toLowerCase().includes(q)
      );
    });
  }, [products, searchTerm, selectedCategory]);

  const storeDisplayName =
    seller?.storeName?.trim() ||
    seller?.fullName?.trim() ||
    products[0]?.sellerName ||
    'VentureSphere Seller';

  const handleMessageSeller = async () => {
    if (!firebaseUser || !profile) {
      showToast('Sign in to message this seller.', 'info');
      navigate('/login');
      return;
    }
    if (!firebaseUser.emailVerified) {
      showToast('Verify your email address before sending messages.', 'info');
      return;
    }
    if (!sellerId) return;
    if (sellerId === firebaseUser.uid) {
      showToast('This is your own seller storefront portal.', 'info');
      return;
    }

    const convId = await getOrCreateConversation({
      myUid: firebaseUser.uid,
      myName: profile.fullName,
      myRole: profile.role,
      otherUid: sellerId,
      otherName: storeDisplayName,
      otherRole: seller?.role || 'seller',
      contextLabel: `Storefront: ${storeDisplayName}`,
    });
    navigate(`/messages?c=${encodeURIComponent(convId)}`);
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      <div>
        <Link
          to="/marketplace"
          className="inline-flex items-center gap-2 text-sm text-[#94A3B8] hover:text-[#F8FAFC] transition-colors mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Marketplace
        </Link>

        {/* Seller Storefront Banner */}
        <div className="rounded-xl bg-[#151D2E] border border-slate-800/90 p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-start gap-5 min-w-0">
            {seller?.profileImage ? (
              <img
                src={seller.profileImage}
                alt={storeDisplayName}
                className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border border-slate-700 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-[#111827] border border-slate-700 flex items-center justify-center shrink-0">
                <Store className="w-8 h-8 text-[#3478F6]" />
              </div>
            )}

            <div className="space-y-2 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F8FAFC] truncate">
                  {storeDisplayName}
                </h1>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#10B981]/15 border border-[#10B981]/30 text-[11px] font-medium text-[#10B981]">
                  <BadgeCheck className="w-3.5 h-3.5" />
                  Verified Store
                </span>
              </div>

              {(seller?.storeDescription || seller?.bio) && (
                <p className="text-sm text-[#94A3B8] max-w-2xl leading-relaxed">
                  {seller.storeDescription || seller.bio}
                </p>
              )}

              <div className="flex flex-wrap items-center gap-4 text-xs text-[#94A3B8] pt-1">
                {seller?.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-[#3478F6]" />
                    {seller.location}
                  </span>
                )}
                <span className="inline-flex items-center gap-1 font-mono-tabular">
                  <Package className="w-3.5 h-3.5 text-[#6654F1]" />
                  {products.length} {products.length === 1 ? 'active product' : 'active products'}
                </span>
                {featuredIds.size > 0 && (
                  <span className="inline-flex items-center gap-1 text-amber-400">
                    <Star className="w-3.5 h-3.5 fill-amber-400" />
                    {featuredIds.size} featured
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void handleMessageSeller()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-medium transition-colors"
            >
              <MessageSquare className="w-4 h-4" />
              Message Seller
            </button>
          </div>
        </div>
      </div>

      {/* Storefront Search & Category Filter */}
      {products.length > 0 && (
        <div className="rounded-xl bg-[#151D2E] border border-slate-800/90 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 text-[#94A3B8] absolute left-3.5 top-2.5" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={`Search ${storeDisplayName} products...`}
              className="w-full rounded-lg bg-[#111827] border border-slate-700 pl-10 pr-3.5 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
            />
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto">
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
      )}

      {/* Storefront Catalog */}
      {loading ? (
        <CardGridSkeleton count={3} />
      ) : filteredProducts.length === 0 ? (
        <EmptyState
          title="No active products in this storefront"
          description={
            products.length === 0
              ? 'This seller has not published any active products yet.'
              : 'No products matched your current search or category filter.'
          }
          action={
            products.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setSearchTerm('');
                  setSelectedCategory('All');
                }}
                className="px-4 py-2 rounded-lg bg-[#6654F1] text-white text-sm font-medium"
              >
                Reset Filters
              </button>
            ) : (
              <Link
                to="/marketplace"
                className="px-4 py-2 rounded-lg bg-[#6654F1] text-white text-sm font-medium"
              >
                Browse Other Sellers
              </Link>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredProducts.map((product) => {
            const isWishlisted = wishlistIds.includes(product.id);
            const isFeatured = featuredIds.has(product.id);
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
                    <div className="flex items-center justify-between gap-2 text-xs text-[#94A3B8]">
                      <span className="truncate">{product.category}</span>
                      {typeof product.rating === 'number' && product.rating > 0 && (
                        <span className="inline-flex items-center gap-1 text-amber-400 font-mono-tabular shrink-0">
                          <Star className="w-3 h-3 fill-amber-400" />
                          {product.rating.toFixed(1)}
                        </span>
                      )}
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
