import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Heart, MessageSquare, Minus, Plus, ShoppingBag, Star, Store, Truck } from 'lucide-react';
import type { Product, PublicProfile } from '../../shared/types.ts';
import { ResilientImage } from '../components/ResilientImage.tsx';
import { EmptyState } from '../components/StateViews.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useCart } from '../context/CartContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import { formatCurrency, formatDateLabel } from '../lib/validation.ts';
import {
  getOrCreateConversation,
  getProductById,
  getPublicProfile,
  subscribeActiveProducts,
} from '../services/firestoreService.ts';

export function ProductDetailsPage() {
  const { productId } = useParams<{ productId: string }>();
  const navigate = useNavigate();
  const { firebaseUser, profile } = useAuth();
  const { addToCart, wishlistIds, toggleWishlist } = useCart();
  const { showToast } = useToast();

  const [product, setProduct] = useState<Product | null>(null);
  const [sellerProfile, setSellerProfile] = useState<PublicProfile | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedImageIdx, setSelectedImageIdx] = useState(0);
  const [qty, setQty] = useState(1);

  useEffect(() => {
    if (!productId) return;
    setLoading(true);
    setSelectedImageIdx(0);
    let active = true;

    getProductById(productId)
      .then(async (p) => {
        if (!active) return;
        setProduct(p);
        if (p?.sellerId) {
          const sp = await getPublicProfile(p.sellerId);
          if (active) setSellerProfile(sp);
        }
        setLoading(false);
      })
      .catch(() => {
        if (active) setLoading(false);
      });

    const unsub = subscribeActiveProducts((all) => {
      if (!active) return;
      setRelated(all.filter((item) => item.id !== productId).slice(0, 3));
    });

    return () => {
      active = false;
      unsub();
    };
  }, [productId]);

  const handleMessageSeller = async () => {
    if (!firebaseUser || !profile) {
      showToast('Sign in to message the seller.', 'info');
      navigate('/login');
      return;
    }
    if (!firebaseUser.emailVerified) {
      showToast('Verify your email address before sending messages.', 'info');
      return;
    }
    if (!product) return;
    if (product.sellerId === firebaseUser.uid) {
      showToast('You are the seller of this product.', 'info');
      return;
    }

    const convId = await getOrCreateConversation({
      myUid: firebaseUser.uid,
      myName: profile.fullName,
      myRole: profile.role,
      otherUid: product.sellerId,
      otherName: sellerProfile?.fullName || product.sellerName,
      otherRole: sellerProfile?.role || 'seller',
      contextLabel: `Product: ${product.name}`,
    });
    navigate(`/messages?c=${encodeURIComponent(convId)}`);
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="h-96 rounded-xl bg-[#151D2E] border border-slate-800 animate-pulse" />
      </div>
    );
  }

  if (!product) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16">
        <EmptyState
          title="Product not found"
          description="This product may have been removed or is no longer active."
          action={
            <Link to="/marketplace" className="px-4 py-2 rounded-lg bg-[#6654F1] text-white text-sm font-medium">
              Back to Marketplace
            </Link>
          }
        />
      </div>
    );
  }

  const isWishlisted = wishlistIds.includes(product.id);
  const activeImage = product.images[selectedImageIdx] || product.images[0];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-14">
      <div>
        <Link
          to="/marketplace"
          className="inline-flex items-center gap-2 text-sm text-[#94A3B8] hover:text-[#F8FAFC] transition-colors mb-6"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Marketplace
        </Link>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <div className="lg:col-span-7 space-y-3">
            <div className="rounded-xl overflow-hidden bg-[#151D2E] border border-slate-800 aspect-[4/3]">
              <ResilientImage
                src={activeImage}
                alt={product.name}
                className="w-full h-full object-cover"
                label={product.name}
                eager
              />
            </div>

            {product.images.length > 1 && (
              <div className="grid grid-cols-5 gap-2.5">
                {product.images.map((imgUrl, idx) => (
                  <button
                    key={`${imgUrl}_${idx}`}
                    type="button"
                    onClick={() => setSelectedImageIdx(idx)}
                    className={`aspect-square rounded-lg overflow-hidden border transition-colors bg-[#151D2E] ${
                      selectedImageIdx === idx
                        ? 'border-[#6654F1]'
                        : 'border-slate-800 hover:border-slate-600'
                    }`}
                  >
                    <ResilientImage src={imgUrl} alt={`${product.name} ${idx + 1}`} label={product.name} />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="lg:col-span-5 rounded-xl bg-[#151D2E] border border-slate-800 p-6 sm:p-7 space-y-6">
            <div className="space-y-2">
              <div className="text-xs text-[#94A3B8] flex flex-wrap items-center gap-1.5">
                <span>{product.category}</span>
                {product.brand && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>Brand: {product.brand}</span>
                  </>
                )}
                {product.sku && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-tabular">SKU: {product.sku}</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span>Listed {formatDateLabel(product.createdAt)}</span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#F8FAFC]">
                {product.name}
              </h1>
              <div className="flex items-baseline justify-between pt-2">
                <div className="flex items-center gap-3">
                  <span className="font-mono-tabular text-2xl font-bold text-[#F8FAFC]">
                    {formatCurrency(product.price, product.currency)}
                  </span>
                  {typeof product.rating === 'number' && product.rating > 0 && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 font-mono-tabular">
                      <Star className="w-3.5 h-3.5 fill-amber-400" />
                      {product.rating.toFixed(1)}
                      {typeof product.reviewCount === 'number' && product.reviewCount > 0
                        ? ` (${product.reviewCount})`
                        : ''}
                    </span>
                  )}
                </div>
                <span
                  className={`font-mono-tabular text-xs font-medium ${
                    product.stock > 0 ? 'text-[#10B981]' : 'text-[#EF4444]'
                  }`}
                >
                  {product.stock > 0 ? `${product.stock} available` : 'Out of stock'}
                </span>
              </div>
            </div>

            <p className="text-sm text-[#94A3B8] leading-relaxed">{product.description}</p>

            {product.shippingInfo && (
              <div className="rounded-lg bg-[#111827] border border-slate-800 p-3.5 flex items-start gap-2.5 text-xs text-[#94A3B8]">
                <Truck className="w-4 h-4 text-[#3478F6] shrink-0 mt-0.5" />
                <span>{product.shippingInfo}</span>
              </div>
            )}

            {product.specifications && product.specifications.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-800">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-[#94A3B8]">
                  Specifications
                </h2>
                <dl className="divide-y divide-slate-800/80 text-xs">
                  {product.specifications.map((spec, idx) => (
                    <div key={`${spec.label}_${idx}`} className="py-2 flex items-center justify-between gap-4">
                      <dt className="text-[#94A3B8]">{spec.label}</dt>
                      <dd className="text-[#F8FAFC] font-medium text-right">{spec.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            {/* Quantity & Purchase */}
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#94A3B8]">Quantity</span>
                <div className="inline-flex items-center rounded-lg bg-[#111827] border border-slate-700">
                  <button
                    type="button"
                    onClick={() => setQty((prev) => Math.max(1, prev - 1))}
                    className="p-2 text-[#94A3B8] hover:text-[#F8FAFC]"
                    aria-label="Decrease quantity"
                  >
                    <Minus className="w-4 h-4" />
                  </button>
                  <span className="font-mono-tabular px-4 text-sm font-semibold text-[#F8FAFC]">
                    {qty}
                  </span>
                  <button
                    type="button"
                    onClick={() => setQty((prev) => Math.min(Math.max(1, product.stock), prev + 1))}
                    className="p-2 text-[#94A3B8] hover:text-[#F8FAFC]"
                    aria-label="Increase quantity"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={product.stock <= 0 || product.status !== 'active'}
                  onClick={() => void addToCart(product, qty)}
                  className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-semibold transition-colors disabled:opacity-50"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>Add to Cart</span>
                </button>
                <button
                  type="button"
                  onClick={() => void toggleWishlist(product.id)}
                  className={`p-3 rounded-lg border transition-colors ${
                    isWishlisted
                      ? 'bg-[#EF4444]/15 border-[#EF4444]/40 text-[#EF4444]'
                      : 'bg-[#111827] border-slate-700 text-[#94A3B8] hover:text-[#F8FAFC]'
                  }`}
                  aria-label="Toggle wishlist"
                >
                  <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-current' : ''}`} />
                </button>
              </div>
            </div>

            {/* Seller Info */}
            <div className="pt-4 border-t border-slate-800 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {sellerProfile?.profileImage ? (
                    <img
                      src={sellerProfile.profileImage}
                      alt={sellerProfile.fullName}
                      className="w-9 h-9 rounded-full object-cover border border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-[#111827] border border-slate-700 flex items-center justify-center shrink-0">
                      <Store className="w-4 h-4 text-[#3478F6]" />
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-xs text-[#94A3B8]">Verified Seller</div>
                    <Link
                      to={`/sellers/${product.sellerId}`}
                      className="text-sm font-semibold text-[#F8FAFC] hover:text-[#3478F6] transition-colors truncate block"
                    >
                      {sellerProfile?.storeName || sellerProfile?.fullName || product.sellerName}
                    </Link>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    to={`/sellers/${product.sellerId}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111827] border border-slate-700 text-xs font-medium text-[#3478F6] hover:border-[#3478F6] transition-colors"
                  >
                    <Store className="w-3.5 h-3.5" />
                    <span>Visit Portal</span>
                  </Link>
                  <button
                    type="button"
                    onClick={handleMessageSeller}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-700 text-xs font-medium text-[#F8FAFC] hover:bg-slate-800 transition-colors"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Message Seller</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Related Products */}
      {related.length > 0 && (
        <section className="space-y-5 pt-6 border-t border-slate-800/80">
          <h2 className="font-display text-xl font-bold text-[#F8FAFC]">More in Marketplace</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {related.map((item) => (
              <Link
                key={item.id}
                to={`/marketplace/${item.id}`}
                className="rounded-xl bg-[#151D2E] border border-slate-800 overflow-hidden hover:border-slate-700 transition-colors"
              >
                <div className="aspect-[4/3] bg-[#111827]">
                  <ResilientImage src={item.images[0]} alt={item.name} label={item.name} />
                </div>
                <div className="p-4 space-y-1.5">
                  <div className="text-xs text-[#94A3B8]">{item.category}</div>
                  <div className="text-sm font-semibold text-[#F8FAFC] truncate">{item.name}</div>
                  <div className="font-mono-tabular text-sm font-bold text-[#3478F6]">
                    {formatCurrency(item.price, item.currency)}
                  </div>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
