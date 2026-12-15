import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Database,
  ExternalLink,
  ImagePlus,
  Loader2,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type {
  AccountStatus,
  ContactInquiry,
  Order,
  PaymentRecord,
  Product,
  ProductStatus,
  Startup,
  StartupStatus,
  UserProfile,
  UserRole,
} from '../../shared/types.ts';
import { ConfirmDialog } from '../components/ConfirmDialog.tsx';
import { ResilientImage } from '../components/ResilientImage.tsx';
import { EmptyState, StatusText } from '../components/StateViews.tsx';
import { useAuth } from '../context/AuthContext.tsx';
import { useToast } from '../context/ToastContext.tsx';
import {
  formatCurrency,
  formatDateLabel,
  isLegacyEphemeralUploadUrl,
  normalizeToPoisha,
  poishaToTaka,
  sanitizeExternalUrl,
  takaToPoisha,
} from '../lib/validation.ts';
import {
  adminUpdateUserAccount,
  deleteProduct,
  deleteStartup,
  getPlatformSettings,
  savePlatformSettingsAdmin,
  seedSampleEcosystemData,
  subscribeAllOrdersAdmin,
  subscribeAllPaymentsAdmin,
  subscribeAllProductsAdmin,
  subscribeAllStartupsAdmin,
  subscribeAllUsersAdmin,
  subscribeContactInquiriesAdmin,
  updateInquiryStatusAdmin,
  updateProduct,
  updateStartup,
} from '../services/firestoreService.ts';
import {
  deleteStorageFileByUrl,
  uploadProductImage,
  validateImageFile,
} from '../services/storageService.ts';

function getInitials(name?: string): string {
  const parts = (name || 'U').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'U';
}

export function AdminOverview() {
  const { firebaseUser, profile } = useAuth();
  const { showToast } = useToast();

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [startups, setStartups] = useState<Startup[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [seeding, setSeeding] = useState(false);

  useEffect(() => {
    const u1 = subscribeAllUsersAdmin(setUsers);
    const u2 = subscribeAllProductsAdmin(setProducts);
    const u3 = subscribeAllStartupsAdmin(setStartups);
    const u4 = subscribeAllOrdersAdmin(setOrders);
    return () => {
      u1();
      u2();
      u3();
      u4();
    };
  }, []);

  const paidOrders = orders.filter((o) => o.paymentStatus === 'paid' || o.paymentStatus === 'successful');
  const pendingPayments = orders.filter((o) => o.paymentStatus === 'pending' || o.paymentStatus === 'processing').length;
  const totalRevenuePoisha = paidOrders.reduce((s, o) => s + normalizeToPoisha(o.total, o.currency), 0);

  const roleChartData = useMemo(() => {
    const counts: Record<string, number> = {
      customer: 0,
      seller: 0,
      entrepreneur: 0,
      investor: 0,
      admin: 0,
    };
    for (const u of users) {
      counts[u.role] = (counts[u.role] || 0) + 1;
    }
    return Object.entries(counts).map(([role, count]) => ({ role, count }));
  }, [users]);

  const handleSeedSamples = async () => {
    if (!firebaseUser || !profile) return;
    setSeeding(true);
    try {
      await seedSampleEcosystemData(firebaseUser.uid, profile.fullName);
      showToast('Sample BDT marketplace products and startups seeded into Firestore.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to seed sample data.', 'error');
    } finally {
      setSeeding(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Administrator Platform Overview</h1>
          <p className="text-sm text-[#94A3B8]">
            Verified real-time metrics sourced directly from Firestore collections (BDT).
          </p>
        </div>

        <button
          type="button"
          disabled={seeding}
          onClick={handleSeedSamples}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-medium whitespace-nowrap disabled:opacity-60"
        >
          <Database className="w-4 h-4" />
          <span>{seeding ? 'Seeding Sample Data...' : 'Seed Sample Catalog & Startups'}</span>
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Registered Users</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#F8FAFC]">{users.length}</div>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Total Products</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#3478F6]">{products.length}</div>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Startups Listed</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#6654F1]">{startups.length}</div>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Verified Paid Revenue (BDT)</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#10B981]">
            {formatCurrency(totalRevenuePoisha, 'BDT')}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#F8FAFC]">Registered Users by Role</h2>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={roleChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="role" stroke="#94A3B8" fontSize={12} />
                <YAxis allowDecimals={false} stroke="#94A3B8" fontSize={12} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#111827', borderColor: '#334155', color: '#F8FAFC' }}
                />
                <Bar dataKey="count" fill="#6654F1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4">
          <h2 className="text-base font-semibold text-[#F8FAFC]">Transaction Health</h2>
          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between py-2 border-b border-slate-800">
              <span className="text-[#94A3B8]">Total Orders</span>
              <span className="font-mono-tabular font-semibold">{orders.length}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-slate-800">
              <span className="text-[#94A3B8]">Verified Paid Orders</span>
              <span className="font-mono-tabular font-semibold text-[#10B981]">{paidOrders.length}</span>
            </div>
            <div className="flex items-center justify-between py-2 border-b border-slate-800">
              <span className="text-[#94A3B8]">Pending Payments</span>
              <span className="font-mono-tabular font-semibold text-amber-400">{pendingPayments}</span>
            </div>
            <div className="flex items-center justify-between py-2">
              <span className="text-[#94A3B8]">Sample Listings Seeded</span>
              <span className="font-mono-tabular font-semibold">
                {products.filter((p) => p.isSample).length + startups.filter((s) => s.isSample).length}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminUsersView() {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [roleFilter, setRoleFilter] = useState<'all' | UserRole>('all');

  useEffect(() => {
    const unsub = subscribeAllUsersAdmin(setUsers);
    return () => unsub();
  }, []);

  const filtered = roleFilter === 'all' ? users : users.filter((u) => u.role === roleFilter);

  const handleUpdate = async (target: UserProfile, updates: { role?: UserRole; accountStatus?: AccountStatus }) => {
    if (!firebaseUser) return;
    try {
      await adminUpdateUserAccount(firebaseUser.uid, target, updates);
      showToast(`Updated ${target.fullName}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update user.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">User &amp; Role Management</h1>
          <p className="text-sm text-[#94A3B8]">
            View member avatars, moderate account status, and manage verified administrator privileges.
          </p>
        </div>
        <select
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value as 'all' | UserRole)}
          className="rounded-lg bg-[#151D2E] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC]"
        >
          <option value="all">All Roles ({users.length})</option>
          <option value="customer">Customers</option>
          <option value="seller">Sellers</option>
          <option value="entrepreneur">Entrepreneurs</option>
          <option value="investor">Investors</option>
          <option value="admin">Administrators</option>
        </select>
      </div>

      <div className="rounded-xl bg-[#151D2E] border border-slate-800 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-800 text-xs text-[#94A3B8]">
            <tr>
              <th className="px-4 py-3 font-medium">Member</th>
              <th className="px-4 py-3 font-medium">Role</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Joined</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {filtered.map((u) => {
              const avatar = sanitizeExternalUrl(u.profileImage);
              return (
                <tr key={u.uid}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-full overflow-hidden bg-[#111827] border border-slate-700 flex items-center justify-center shrink-0">
                        {avatar ? (
                          <img src={avatar} alt={u.fullName} className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-xs font-bold text-[#94A3B8]">{getInitials(u.fullName)}</span>
                        )}
                      </div>
                      <div>
                        <div className="font-medium text-[#F8FAFC]">{u.fullName}</div>
                        <div className="text-xs text-[#94A3B8]">{u.email}</div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={u.role}
                      disabled={u.uid === firebaseUser?.uid}
                      onChange={(e) => void handleUpdate(u, { role: e.target.value as UserRole })}
                      className="rounded bg-[#111827] border border-slate-700 px-2.5 py-1 text-xs text-[#F8FAFC] disabled:opacity-60"
                    >
                      <option value="customer">customer</option>
                      <option value="seller">seller</option>
                      <option value="entrepreneur">entrepreneur</option>
                      <option value="investor">investor</option>
                      <option value="admin">admin</option>
                    </select>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={u.accountStatus}
                      disabled={u.uid === firebaseUser?.uid}
                      onChange={(e) => void handleUpdate(u, { accountStatus: e.target.value as AccountStatus })}
                      className="rounded bg-[#111827] border border-slate-700 px-2.5 py-1 text-xs text-[#F8FAFC] disabled:opacity-60"
                    >
                      <option value="active">active</option>
                      <option value="suspended">suspended</option>
                      <option value="pending">pending</option>
                    </select>
                  </td>
                  <td className="px-4 py-3 text-xs text-[#94A3B8]">{formatDateLabel(u.createdAt)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function AdminProductsView() {
  const { firebaseUser, getIdToken } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [deletingProduct, setDeletingProduct] = useState(false);

  // Admin Image Management Modal state
  const [imageEditTarget, setImageEditTarget] = useState<Product | null>(null);
  const [editImages, setEditImages] = useState<string[]>([]);
  const [initialImages, setInitialImages] = useState<string[]>([]);
  const [sessionUploadedUrls, setSessionUploadedUrls] = useState<string[]>([]);
  const [newImageUrl, setNewImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStage, setUploadStage] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [savingImages, setSavingImages] = useState(false);

  useEffect(() => {
    const unsub = subscribeAllProductsAdmin(setProducts);
    return () => unsub();
  }, []);

  const handleStatus = async (p: Product, status: ProductStatus) => {
    await updateProduct(p.id, { status });
    showToast(`Product "${p.name}" updated to ${status}.`, 'success');
  };

  const openImageEditor = (p: Product) => {
    const current = p.images && p.images.length > 0 ? p.images : [];
    setImageEditTarget(p);
    setEditImages(current);
    setInitialImages(current);
    setSessionUploadedUrls([]);
    setNewImageUrl('');
    setUploadingImage(false);
    setUploadProgress(0);
    setUploadStage('');
    setUploadError('');
  };

  const closeImageEditor = () => {
    if (uploadingImage || savingImages) return;
    const orphanUrls = sessionUploadedUrls.filter((u) => !initialImages.includes(u));
    if (orphanUrls.length > 0) {
      void Promise.allSettled(orphanUrls.map((u) => deleteStorageFileByUrl(u)));
    }
    setImageEditTarget(null);
    setSessionUploadedUrls([]);
  };

  const handleAdminUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setUploadError('');
    if (!file || uploadingImage || !firebaseUser) return;

    if (editImages.length >= 6) {
      const msg = 'Maximum 6 images per product.';
      setUploadError(msg);
      showToast(msg, 'info');
      return;
    }

    const validationError = validateImageFile(file);
    if (validationError) {
      setUploadError(validationError);
      showToast(validationError, 'error');
      return;
    }

    setUploadingImage(true);
    setUploadProgress(5);
    setUploadStage('Validating image...');
    try {
      const idToken = await getIdToken().catch(() => null);
      const permanentUrl = await uploadProductImage(
        firebaseUser.uid,
        file,
        idToken || undefined,
        (pct, stage) => {
          setUploadProgress(pct);
          setUploadStage(stage);
        },
      );
      setSessionUploadedUrls((prev) => (prev.includes(permanentUrl) ? prev : [...prev, permanentUrl]));
      setEditImages((prev) => (prev.includes(permanentUrl) ? prev : [...prev, permanentUrl].slice(0, 6)));
      showToast('Image uploaded to permanent storage.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to upload image.';
      setUploadError(msg);
      showToast(msg, 'error');
    } finally {
      setUploadingImage(false);
      setUploadProgress(0);
      setUploadStage('');
    }
  };

  const handleAdminAddImageUrl = () => {
    setUploadError('');
    const safe = sanitizeExternalUrl(newImageUrl);
    if (!safe) {
      setUploadError('Enter a valid http:// or https:// image URL.');
      return;
    }
    if (editImages.length >= 6) {
      setUploadError('Maximum 6 images per product.');
      return;
    }
    if (!editImages.includes(safe)) {
      setEditImages((prev) => [...prev, safe]);
    }
    setNewImageUrl('');
  };

  const handleAdminRemoveImage = (idx: number) => {
    const targetUrl = editImages[idx];
    setEditImages((prev) => prev.filter((_, i) => i !== idx));
    if (targetUrl && sessionUploadedUrls.includes(targetUrl) && !initialImages.includes(targetUrl)) {
      setSessionUploadedUrls((prev) => prev.filter((u) => u !== targetUrl));
      void deleteStorageFileByUrl(targetUrl);
    }
  };

  const handleSaveAdminImages = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!imageEditTarget || savingImages || uploadingImage) return;
    const cleanImages = editImages.map((u) => sanitizeExternalUrl(u)).filter(Boolean).slice(0, 6);
    setSavingImages(true);
    try {
      await updateProduct(imageEditTarget.id, { images: cleanImages });
      const removedOldUrls = initialImages.filter((u) => !cleanImages.includes(u));
      if (removedOldUrls.length > 0) {
        void Promise.allSettled(removedOldUrls.map((u) => deleteStorageFileByUrl(u)));
      }
      showToast(`Images updated for "${imageEditTarget.name}".`, 'success');
      setImageEditTarget(null);
      setSessionUploadedUrls([]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save product images.', 'error');
    } finally {
      setSavingImages(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Product Moderation</h1>
        <p className="text-sm text-[#94A3B8]">
          Review, update product images, suspend, or remove marketplace listings and inspect imported source links.
        </p>
      </div>

      {products.length === 0 ? (
        <EmptyState title="No products in catalog" description="Products created by sellers will appear here." />
      ) : (
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs text-[#94A3B8]">
              <tr>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Seller</th>
                <th className="px-4 py-3 font-medium">Source</th>
                <th className="px-4 py-3 font-medium text-right">Price (BDT)</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {products.map((p) => {
                const safeSource = sanitizeExternalUrl(p.sourceUrl);
                const hasLegacyImage = p.images?.some((img) => isLegacyEphemeralUploadUrl(img));
                return (
                  <tr key={p.id}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#111827] border border-slate-800 shrink-0">
                          <ResilientImage src={p.images?.[0]} alt={p.name} label={p.name} />
                        </div>
                        <div className="min-w-0">
                          <div className="font-medium text-[#F8FAFC] truncate max-w-[220px]">{p.name}</div>
                          <div className="text-xs text-[#94A3B8] flex items-center gap-2">
                            {p.isSample && <span>(Sample Listing)</span>}
                            {hasLegacyImage && (
                              <span className="text-amber-400 font-medium">Re-upload image</span>
                            )}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-[#94A3B8]">{p.sellerName}</td>
                    <td className="px-4 py-3 text-xs">
                      {p.sourceType === 'url_import' ? (
                        safeSource ? (
                          <a
                            href={safeSource}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-[#3478F6] hover:underline"
                          >
                            <span>URL Import</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        ) : (
                          <span className="text-[#3478F6]">URL Import</span>
                        )
                      ) : (
                        <span className="text-[#94A3B8]">Manual</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono-tabular">
                      {formatCurrency(p.price, p.currency)}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        value={p.status}
                        onChange={(e) => void handleStatus(p, e.target.value as ProductStatus)}
                        className="rounded bg-[#111827] border border-slate-700 px-2.5 py-1 text-xs text-[#F8FAFC]"
                      >
                        <option value="active">active</option>
                        <option value="draft">draft</option>
                        <option value="out_of_stock">out_of_stock</option>
                        <option value="suspended">suspended</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openImageEditor(p)}
                          className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#3478F6] hover:bg-slate-800"
                          aria-label={`Manage images for ${p.name}`}
                          title="Manage Product Images"
                        >
                          <ImagePlus className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#EF4444] hover:bg-slate-800"
                          aria-label="Delete product"
                          title="Delete Product"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {imageEditTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 overflow-y-auto">
          <form
            onSubmit={handleSaveAdminImages}
            className="w-full max-w-xl rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <h2 className="text-base font-bold text-[#F8FAFC]">Manage Product Images</h2>
                <p className="text-xs text-[#94A3B8] truncate max-w-md">{imageEditTarget.name}</p>
              </div>
              <button
                type="button"
                disabled={uploadingImage || savingImages}
                onClick={closeImageEditor}
                className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC] disabled:opacity-50"
                aria-label="Close image manager"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-[#94A3B8]">
                Images ({editImages.length}/6 — JPG, PNG, WebP up to 5 MB)
              </span>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/jpg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                onChange={(e) => void handleAdminUploadImage(e)}
                className="hidden"
              />
              <button
                type="button"
                disabled={uploadingImage || editImages.length >= 6}
                onClick={() => {
                  setUploadError('');
                  fileInputRef.current?.click();
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#111827] border border-slate-700 hover:border-[#3478F6] text-xs font-medium text-[#F8FAFC] disabled:opacity-50"
              >
                <Upload className="w-3.5 h-3.5 text-[#3478F6]" />
                <span>{uploadingImage ? 'Uploading...' : 'Upload Image'}</span>
              </button>
            </div>

            {uploadingImage && (
              <div className="rounded-lg bg-[#111827] border border-[#3478F6]/40 px-3.5 py-2.5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-2 text-[#F8FAFC]">
                    <Loader2 className="w-3.5 h-3.5 text-[#3478F6] animate-spin" />
                    <span>{uploadStage || 'Uploading...'}</span>
                  </span>
                  <span className="font-mono-tabular text-[#3478F6] font-semibold">{uploadProgress}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                  <div
                    className="h-full bg-[#3478F6] transition-all duration-200"
                    style={{ width: `${Math.max(6, Math.min(100, uploadProgress))}%` }}
                  />
                </div>
              </div>
            )}

            {uploadError && (
              <div className="rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 px-3 py-2 text-xs text-red-200 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                <span>{uploadError}</span>
              </div>
            )}

            {editImages.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {editImages.map((imgUrl, idx) => {
                  const isLegacy = isLegacyEphemeralUploadUrl(imgUrl);
                  return (
                    <div
                      key={`${imgUrl}_${idx}`}
                      className={`relative aspect-square rounded-lg overflow-hidden bg-[#111827] border ${
                        isLegacy ? 'border-amber-500/70' : 'border-slate-800'
                      }`}
                    >
                      <ResilientImage src={imgUrl} alt={`Image ${idx + 1}`} label={`Image ${idx + 1}`} />
                      {idx === 0 && !isLegacy && (
                        <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/75 text-[10px] font-medium text-[#F8FAFC]">
                          Main
                        </span>
                      )}
                      {isLegacy && (
                        <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-amber-500/90 text-[10px] font-semibold text-black">
                          Re-upload
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => handleAdminRemoveImage(idx)}
                        className="absolute top-1 right-1 p-1 rounded-full bg-black/75 text-white hover:bg-[#EF4444]"
                        aria-label={`Remove image ${idx + 1}`}
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex gap-2">
              <input
                type="url"
                value={newImageUrl}
                onChange={(e) => setNewImageUrl(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAdminAddImageUrl();
                  }
                }}
                placeholder="https://... (add external image URL)"
                className="flex-1 rounded-lg bg-[#111827] border border-slate-700 px-3 py-1.5 text-xs text-[#F8FAFC]"
              />
              <button
                type="button"
                onClick={handleAdminAddImageUrl}
                className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-[#F8FAFC] hover:bg-slate-800"
              >
                Add URL
              </button>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                disabled={uploadingImage || savingImages}
                onClick={closeImageEditor}
                className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-[#94A3B8] disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={uploadingImage || savingImages}
                className="px-4 py-2 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-semibold disabled:opacity-60"
              >
                {uploadingImage ? 'Uploading Image...' : savingImages ? 'Saving...' : 'Save Images'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Product"
        description={`Permanently delete "${deleteTarget?.name}" and its stored product images?`}
        confirmLabel="Delete"
        loading={deletingProduct}
        onConfirm={async () => {
          if (!deleteTarget) return;
          const imagesToCleanup = [...(deleteTarget.images || [])];
          setDeletingProduct(true);
          try {
            await deleteProduct(deleteTarget.id);
            if (imagesToCleanup.length > 0) {
              void Promise.allSettled(imagesToCleanup.map((u) => deleteStorageFileByUrl(u)));
            }
            showToast('Product deleted.', 'info');
            setDeleteTarget(null);
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'Unable to delete product.', 'error');
          } finally {
            setDeletingProduct(false);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export function AdminStartupsView() {
  const { showToast } = useToast();
  const [startups, setStartups] = useState<Startup[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<Startup | null>(null);

  useEffect(() => {
    const unsub = subscribeAllStartupsAdmin(setStartups);
    return () => unsub();
  }, []);

  const handleStatus = async (s: Startup, status: StartupStatus) => {
    await updateStartup(s.id, { status });
    showToast(`Startup "${s.name}" updated to ${status}.`, 'success');
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Startup Moderation</h1>
        <p className="text-sm text-[#94A3B8]">Approve, suspend, or remove Startup Hub profiles.</p>
      </div>

      {startups.length === 0 ? (
        <EmptyState title="No startups published" description="Startup profiles submitted by founders appear here." />
      ) : (
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs text-[#94A3B8]">
              <tr>
                <th className="px-4 py-3 font-medium">Startup</th>
                <th className="px-4 py-3 font-medium">Founder</th>
                <th className="px-4 py-3 font-medium text-right">Target (BDT)</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {startups.map((s) => (
                <tr key={s.id}>
                  <td className="px-4 py-3 font-medium text-[#F8FAFC]">
                    {s.name}
                    {s.isSample && <span className="ml-2 text-xs text-[#94A3B8]">(Sample)</span>}
                  </td>
                  <td className="px-4 py-3 text-[#94A3B8]">{s.founderName}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular">
                    {formatCurrency(s.fundingTarget, s.currency)}
                  </td>
                  <td className="px-4 py-3">
                    <select
                      value={s.status}
                      onChange={(e) => void handleStatus(s, e.target.value as StartupStatus)}
                      className="rounded bg-[#111827] border border-slate-700 px-2.5 py-1 text-xs text-[#F8FAFC]"
                    >
                      <option value="active">active</option>
                      <option value="draft">draft</option>
                      <option value="suspended">suspended</option>
                    </select>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(s)}
                      className="p-1.5 text-[#94A3B8] hover:text-[#EF4444]"
                      aria-label="Delete startup"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Startup"
        description={`Permanently delete "${deleteTarget?.name}"?`}
        confirmLabel="Delete"
        onConfirm={async () => {
          if (deleteTarget) {
            await deleteStartup(deleteTarget.id);
            showToast('Startup deleted.', 'info');
            setDeleteTarget(null);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export function AdminOrdersView() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);

  useEffect(() => {
    const u1 = subscribeAllOrdersAdmin(setOrders);
    const u2 = subscribeAllPaymentsAdmin(setPayments);
    return () => {
      u1();
      u2();
    };
  }, []);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Orders &amp; Payment Ledger</h1>
        <p className="text-sm text-[#94A3B8]">
          Platform-wide BDT order statuses and verified payment records ({payments.length} settled records).
        </p>
      </div>

      {orders.length === 0 ? (
        <EmptyState title="No orders recorded" description="Customer orders and payment states will appear here." />
      ) : (
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs text-[#94A3B8]">
              <tr>
                <th className="px-4 py-3 font-medium">Order ID</th>
                <th className="px-4 py-3 font-medium">Customer</th>
                <th className="px-4 py-3 font-medium">Gateway</th>
                <th className="px-4 py-3 font-medium">Transaction Ref</th>
                <th className="px-4 py-3 font-medium">Payment</th>
                <th className="px-4 py-3 font-medium">Fulfillment</th>
                <th className="px-4 py-3 font-medium text-right">Total (BDT)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {orders.map((o) => (
                <tr key={o.id}>
                  <td className="px-4 py-3 font-mono-tabular text-xs text-[#F8FAFC]">{o.id}</td>
                  <td className="px-4 py-3 text-[#94A3B8]">{o.customerName}</td>
                  <td className="px-4 py-3 uppercase text-xs text-[#94A3B8]">{o.paymentProvider}</td>
                  <td className="px-4 py-3 font-mono-tabular text-xs text-[#94A3B8]">
                    {o.transactionId || o.stripeSessionId || '—'}
                  </td>
                  <td className="px-4 py-3"><StatusText status={o.paymentStatus} /></td>
                  <td className="px-4 py-3"><StatusText status={o.orderStatus} /></td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-[#F8FAFC]">
                    {formatCurrency(o.total, o.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {payments.length > 0 && (
        <div className="space-y-3">
          <h2 className="text-base font-semibold text-[#F8FAFC]">Verified Payment Records (`payments`)</h2>
          <div className="rounded-xl bg-[#151D2E] border border-slate-800 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-800 text-xs text-[#94A3B8]">
                <tr>
                  <th className="px-4 py-3 font-medium">Payment ID</th>
                  <th className="px-4 py-3 font-medium">Order ID</th>
                  <th className="px-4 py-3 font-medium">Provider</th>
                  <th className="px-4 py-3 font-medium">Transaction ID</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium text-right">Amount (BDT)</th>
                  <th className="px-4 py-3 font-medium">Verified At</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {payments.map((p) => (
                  <tr key={p.id}>
                    <td className="px-4 py-3 font-mono-tabular text-xs text-[#F8FAFC]">{p.id}</td>
                    <td className="px-4 py-3 font-mono-tabular text-xs text-[#94A3B8]">{p.orderId}</td>
                    <td className="px-4 py-3 uppercase text-xs text-[#94A3B8]">{p.provider}</td>
                    <td className="px-4 py-3 font-mono-tabular text-xs text-[#94A3B8]">
                      {p.transactionId || p.providerSessionId || '—'}
                    </td>
                    <td className="px-4 py-3"><StatusText status={p.status} /></td>
                    <td className="px-4 py-3 text-right font-mono-tabular text-[#10B981]">
                      {formatCurrency(p.amount, p.currency)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#94A3B8]">
                      {formatDateLabel(p.verifiedAt || p.createdAt)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function AdminReportsView() {
  const { showToast } = useToast();
  const [inquiries, setInquiries] = useState<ContactInquiry[]>([]);

  useEffect(() => {
    const unsub = subscribeContactInquiriesAdmin(setInquiries);
    return () => unsub();
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Reports &amp; Contact Inquiries</h1>
        <p className="text-sm text-[#94A3B8]">Messages submitted from the public Contact page.</p>
      </div>

      {inquiries.length === 0 ? (
        <EmptyState
          title="No contact inquiries yet"
          description="Submissions from the public Contact Us page appear here for administrative review."
          icon={<ShieldAlert className="w-5 h-5" />}
        />
      ) : (
        <div className="space-y-4">
          {inquiries.map((inq) => (
            <div key={inq.id} className="rounded-xl bg-[#151D2E] border border-slate-800 p-5 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-base font-semibold text-[#F8FAFC]">{inq.subject}</div>
                  <div className="text-xs text-[#94A3B8]">
                    {inq.name} ({inq.email}) · {formatDateLabel(inq.createdAt)}
                  </div>
                </div>
                <select
                  value={inq.status}
                  onChange={async (e) => {
                    await updateInquiryStatusAdmin(inq, e.target.value as ContactInquiry['status']);
                    showToast('Inquiry status updated.', 'success');
                  }}
                  className="rounded-lg bg-[#111827] border border-slate-700 px-3 py-1.5 text-xs text-[#F8FAFC]"
                >
                  <option value="new">New</option>
                  <option value="reviewed">Reviewed</option>
                  <option value="resolved">Resolved</option>
                </select>
              </div>
              <p className="text-sm text-[#94A3B8]">{inq.message}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function AdminSettingsView() {
  const { showToast } = useToast();
  const [shippingFeeFlatTaka, setShippingFeeFlatTaka] = useState('120');
  const [freeShippingThresholdTaka, setFreeShippingThresholdTaka] = useState('5000');
  const [taxPercent, setTaxPercent] = useState('0');
  const [platformFeePercent, setPlatformFeePercent] = useState('5');
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [stripeEnabled, setStripeEnabled] = useState(true);
  const [sslcommerzEnabled, setSslcommerzEnabled] = useState(false);
  const [bkashEnabled, setBkashEnabled] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getPlatformSettings().then((s) => {
      setShippingFeeFlatTaka(String(poishaToTaka(normalizeToPoisha(s.shippingFeeFlat, s.currency))));
      setFreeShippingThresholdTaka(String(poishaToTaka(normalizeToPoisha(s.freeShippingThreshold, s.currency))));
      setTaxPercent(String(s.taxPercent ?? 0));
      setPlatformFeePercent(String(s.platformFeePercent));
      setMaintenanceMode(s.maintenanceMode);
      setStripeEnabled(Boolean(s.stripeEnabled ?? true));
      setSslcommerzEnabled(Boolean(s.sslcommerzEnabled ?? false));
      setBkashEnabled(Boolean(s.bkashEnabled ?? false));
    });
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await savePlatformSettingsAdmin({
        currency: 'BDT',
        shippingFeeFlat: takaToPoisha(Number(shippingFeeFlatTaka)),
        freeShippingThreshold: takaToPoisha(Number(freeShippingThresholdTaka)),
        taxPercent: Number(taxPercent),
        platformFeePercent: Number(platformFeePercent),
        maintenanceMode,
        stripeEnabled,
        sslcommerzEnabled,
        bkashEnabled,
      });
      showToast('BDT platform settings saved.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save settings.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Platform Settings (BDT)</h1>
        <p className="text-sm text-[#94A3B8]">
          Configure Bangladeshi Taka shipping fees, thresholds, tax rate, and payment gateway toggles.
        </p>
      </div>

      <form onSubmit={handleSave} className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="space-y-1">
            <label className="text-xs text-[#94A3B8]">Flat Shipping (BDT ৳)</label>
            <input
              type="number"
              min="0"
              value={shippingFeeFlatTaka}
              onChange={(e) => setShippingFeeFlatTaka(e.target.value)}
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] font-mono-tabular"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[#94A3B8]">Free Shipping Over (৳)</label>
            <input
              type="number"
              min="0"
              value={freeShippingThresholdTaka}
              onChange={(e) => setFreeShippingThresholdTaka(e.target.value)}
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] font-mono-tabular"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[#94A3B8]">Tax / VAT (%)</label>
            <input
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={taxPercent}
              onChange={(e) => setTaxPercent(e.target.value)}
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] font-mono-tabular"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs text-[#94A3B8]">Platform Fee (%)</label>
            <input
              type="number"
              min="0"
              max="100"
              value={platformFeePercent}
              onChange={(e) => setPlatformFeePercent(e.target.value)}
              className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] font-mono-tabular"
            />
          </div>
        </div>

        <div className="space-y-2.5 pt-2 border-t border-slate-800 text-sm">
          <label className="flex items-center gap-2.5 text-[#F8FAFC]">
            <input
              type="checkbox"
              checked={stripeEnabled}
              onChange={(e) => setStripeEnabled(e.target.checked)}
              className="rounded border-slate-700 bg-[#111827]"
            />
            <span>Enable Stripe Checkout (requires STRIPE_SECRET_KEY)</span>
          </label>
          <label className="flex items-center gap-2.5 text-[#F8FAFC]">
            <input
              type="checkbox"
              checked={sslcommerzEnabled}
              onChange={(e) => setSslcommerzEnabled(e.target.checked)}
              className="rounded border-slate-700 bg-[#111827]"
            />
            <span>Enable SSLCOMMERZ Gateway (requires Bangladesh merchant credentials)</span>
          </label>
          <label className="flex items-center gap-2.5 text-[#F8FAFC]">
            <input
              type="checkbox"
              checked={bkashEnabled}
              onChange={(e) => setBkashEnabled(e.target.checked)}
              className="rounded border-slate-700 bg-[#111827]"
            />
            <span>Enable bKash Tokenized Checkout (requires bKash merchant credentials)</span>
          </label>
          <label className="flex items-center gap-2.5 text-[#F8FAFC]">
            <input
              type="checkbox"
              checked={maintenanceMode}
              onChange={(e) => setMaintenanceMode(e.target.checked)}
              className="rounded border-slate-700 bg-[#111827]"
            />
            <span>Maintenance Mode Notice</span>
          </label>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-semibold disabled:opacity-60"
        >
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </form>
    </div>
  );
}
