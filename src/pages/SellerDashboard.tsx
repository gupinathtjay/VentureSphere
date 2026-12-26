import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  Edit2,
  ExternalLink,
  Eye,
  Link2,
  Loader2,
  Package,
  Plus,
  Sparkles,
  Star,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type {
  FeaturedProduct,
  ImportedProductMetadata,
  Order,
  OrderStatus,
  Product,
  ProductSourceType,
  ProductSpecification,
  ProductStatus,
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
  productFormSchema,
  sanitizeExternalUrl,
  takaToPoisha,
} from '../lib/validation.ts';
import {
  createProduct,
  deleteProduct,
  subscribeFeaturedProductsPublic,
  subscribeSellerOrders,
  subscribeSellerProducts,
  updateProduct,
  updateSellerOrderStatus,
} from '../services/firestoreService.ts';
import {
  deleteStorageFileByUrl,
  uploadProductImage,
  validateImageFile,
} from '../services/storageService.ts';

const PRESET_IMAGES = [
  { label: 'Workstation Hardware', url: '/src/assets/images/product_hardware_node_1795940888887.jpg' },
  { label: 'Studio Audio System', url: '/src/assets/images/product_audio_studio_1795940889474.jpg' },
  { label: 'Executive Desk System', url: '/src/assets/images/product_desk_system_1795940890249.jpg' },
];

const PRODUCT_CATEGORIES = [
  'Hardware & Compute',
  'Audio & Studio',
  'Workspace & Design',
  'Electronics & Gadgets',
  'Business Software',
  'Industrial Supplies',
  'Fashion & Apparel',
  'Home & Living',
  'General Merchandise',
];

const FRIENDLY_IMPORT_FALLBACK =
  "We couldn't automatically retrieve all product details. You can continue by entering the information manually.";

function matchCategory(rawCategory?: string): string {
  if (!rawCategory) return 'Hardware & Compute';
  const lower = rawCategory.toLowerCase();
  const exact = PRODUCT_CATEGORIES.find((c) => c.toLowerCase() === lower);
  if (exact) return exact;
  if (lower.includes('audio') || lower.includes('headphone') || lower.includes('speaker')) return 'Audio & Studio';
  if (lower.includes('compute') || lower.includes('laptop') || lower.includes('hardware')) return 'Hardware & Compute';
  if (lower.includes('desk') || lower.includes('chair') || lower.includes('office')) return 'Workspace & Design';
  if (lower.includes('software') || lower.includes('saas')) return 'Business Software';
  if (lower.includes('electronic') || lower.includes('phone') || lower.includes('tech')) return 'Electronics & Gadgets';
  if (lower.includes('fashion') || lower.includes('apparel') || lower.includes('clothing')) return 'Fashion & Apparel';
  if (lower.includes('home') || lower.includes('kitchen') || lower.includes('furniture')) return 'Home & Living';
  return 'General Merchandise';
}

export function SellerOverview() {
  const { firebaseUser } = useAuth();
  const [products, setProducts] = useState<Product[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsubP = subscribeSellerProducts(firebaseUser.uid, setProducts);
    const unsubO = subscribeSellerOrders(firebaseUser.uid, setOrders);
    return () => {
      unsubP();
      unsubO();
    };
  }, [firebaseUser]);

  const sellerRevenuePoisha = useMemo(() => {
    if (!firebaseUser) return 0;
    return orders
      .filter((o) => o.orderStatus !== 'cancelled' && o.paymentStatus !== 'failed' && o.paymentStatus !== 'cancelled')
      .reduce((sum, o) => {
        const myLines = o.items
          .filter((i) => i.sellerId === firebaseUser.uid)
          .reduce((s, i) => s + normalizeToPoisha(i.lineTotal, o.currency), 0);
        return sum + myLines;
      }, 0);
  }, [firebaseUser, orders]);

  const lowStockCount = products.filter((p) => p.stock <= 5).length;

  const chartData = useMemo(() => {
    if (!firebaseUser) return [];
    return orders
      .slice(0, 8)
      .reverse()
      .map((o) => {
        const orderPoisha = o.items
          .filter((i) => i.sellerId === firebaseUser.uid)
          .reduce((s, i) => s + normalizeToPoisha(i.lineTotal, o.currency), 0);
        return {
          order: o.id.slice(-5),
          revenueTaka: poishaToTaka(orderPoisha),
        };
      });
  }, [firebaseUser, orders]);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Seller Overview</h1>
        <p className="text-sm text-[#94A3B8]">
          Monitor inventory health, customer orders, and Bangladeshi Taka (BDT) revenue trends.
        </p>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Listed Products</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#F8FAFC]">{products.length}</div>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Orders Received</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#3478F6]">{orders.length}</div>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Order Volume (BDT)</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-[#10B981]">
            {formatCurrency(sellerRevenuePoisha, 'BDT')}
          </div>
        </div>
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-5">
          <div className="text-xs text-[#94A3B8]">Low Stock Alerts (&le;5)</div>
          <div className="mt-1 font-mono-tabular text-2xl font-bold text-amber-400">{lowStockCount}</div>
        </div>
      </div>

      <div className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4">
        <h2 className="text-base font-semibold text-[#F8FAFC]">Sales Trend by Order (BDT ৳)</h2>
        {chartData.length === 0 ? (
          <p className="text-sm text-[#94A3B8] py-12 text-center">
            No customer orders recorded yet. Revenue analytics will populate automatically as orders arrive.
          </p>
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                <XAxis dataKey="order" stroke="#94A3B8" fontSize={12} />
                <YAxis stroke="#94A3B8" fontSize={12} />
                <Tooltip
                  formatter={(value) => [formatCurrency(takaToPoisha(Number(value ?? 0)), 'BDT'), 'Revenue']}
                  contentStyle={{ backgroundColor: '#111827', borderColor: '#334155', color: '#F8FAFC' }}
                />
                <Bar dataKey="revenueTaka" name="Revenue (৳)" fill="#3478F6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  );
}

interface PreviewProductShape {
  name: string;
  description: string;
  category: string;
  pricePoisha: number;
  stock: number;
  images: string[];
  brand?: string;
  sku?: string;
  shippingInfo?: string;
  specifications?: ProductSpecification[];
  sourceUrl?: string;
  sourceType: ProductSourceType;
  status: ProductStatus;
}

export function SellerProductsView() {
  const { firebaseUser, profile, getIdToken } = useAuth();
  const { showToast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [products, setProducts] = useState<Product[]>([]);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Product | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [previewTarget, setPreviewTarget] = useState<PreviewProductShape | null>(null);
  const [previewImgIdx, setPreviewImgIdx] = useState(0);
  const [saving, setSaving] = useState(false);

  // Entry mode & URL import state
  const [entryMode, setEntryMode] = useState<'manual' | 'url'>('manual');
  const [importUrl, setImportUrl] = useState('');
  const [importing, setImporting] = useState(false);
  const [importStatusMsg, setImportStatusMsg] = useState('');
  const [importNoticeType, setImportNoticeType] = useState<'info' | 'warning' | 'success'>('info');

  // Product form fields
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Hardware & Compute');
  const [priceTaka, setPriceTaka] = useState('1500');
  const [stock, setStock] = useState('10');
  const [brand, setBrand] = useState('');
  const [sku, setSku] = useState('');
  const [shippingInfo, setShippingInfo] = useState('Nationwide delivery across Bangladesh within 2–4 business days.');
  const [images, setImages] = useState<string[]>([PRESET_IMAGES[0].url]);
  const [initialProductImages, setInitialProductImages] = useState<string[]>([]);
  const [sessionUploadedUrls, setSessionUploadedUrls] = useState<string[]>([]);
  const sessionFileCacheRef = useRef<Map<string, string>>(new Map());
  const [newImageUrl, setNewImageUrl] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadStage, setUploadStage] = useState('');
  const [uploadingFileName, setUploadingFileName] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [specifications, setSpecifications] = useState<ProductSpecification[]>([]);
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceType, setSourceType] = useState<ProductSourceType>('manual');
  const [status, setStatus] = useState<'active' | 'draft' | 'out_of_stock'>('active');

  const [featuredProductIds, setFeaturedProductIds] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = subscribeSellerProducts(firebaseUser.uid, setProducts);
    const unsubFeatured = subscribeFeaturedProductsPublic((items: FeaturedProduct[]) => {
      setFeaturedProductIds(new Set(items.filter((fp) => fp.sellerId === firebaseUser.uid).map((fp) => fp.productId)));
    });
    return () => {
      unsub();
      unsubFeatured();
    };
  }, [firebaseUser]);

  const resetUploadState = () => {
    setNewImageUrl('');
    setUploadingImage(false);
    setUploadProgress(0);
    setUploadStage('');
    setUploadingFileName('');
    setUploadError('');
    setSessionUploadedUrls([]);
    sessionFileCacheRef.current.clear();
  };

  const openCreate = (mode: 'manual' | 'url' = 'manual') => {
    setEditing(null);
    setEntryMode(mode);
    setImportUrl('');
    setImportStatusMsg('');
    setName('');
    setDescription('');
    setCategory('Hardware & Compute');
    setPriceTaka('1500');
    setStock('10');
    setBrand('');
    setSku('');
    setShippingInfo('Nationwide delivery across Bangladesh within 2–4 business days.');
    setImages([PRESET_IMAGES[0].url]);
    setInitialProductImages([]);
    resetUploadState();
    setSpecifications([]);
    setSourceUrl('');
    setSourceType(mode === 'url' ? 'url_import' : 'manual');
    setStatus('active');
    setModalOpen(true);
  };

  const openEdit = (p: Product) => {
    const existingImgs = p.images && p.images.length > 0 ? p.images : [];
    setEditing(p);
    setEntryMode(p.sourceType === 'url_import' ? 'url' : 'manual');
    setImportUrl(p.sourceUrl || '');
    setImportStatusMsg('');
    setName(p.name);
    setDescription(p.description);
    setCategory(p.category);
    setPriceTaka(String(poishaToTaka(normalizeToPoisha(p.price, p.currency))));
    setStock(String(p.stock));
    setBrand(p.brand || '');
    setSku(p.sku || '');
    setShippingInfo(p.shippingInfo || '');
    setImages(existingImgs);
    setInitialProductImages(existingImgs);
    resetUploadState();
    setSpecifications(p.specifications || []);
    setSourceUrl(p.sourceUrl || '');
    setSourceType(p.sourceType || 'manual');
    setStatus(p.status === 'suspended' ? 'draft' : p.status);
    setModalOpen(true);
  };

  const handleCloseModal = () => {
    if (saving || uploadingImage) return;
    const orphanUrls = sessionUploadedUrls.filter((u) => !initialProductImages.includes(u));
    if (orphanUrls.length > 0) {
      void Promise.allSettled(orphanUrls.map((u) => deleteStorageFileByUrl(u)));
    }
    resetUploadState();
    setModalOpen(false);
  };

  const handleImportFromUrl = async () => {
    if (!importUrl.trim()) {
      setImportStatusMsg('Enter a valid https:// product page URL first.');
      setImportNoticeType('warning');
      return;
    }

    const token = await getIdToken();
    if (!token) {
      showToast('Please sign in again to import product metadata.', 'error');
      return;
    }

    setImporting(true);
    setImportStatusMsg('');
    try {
      const resp = await fetch('/api/products/import-url', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ url: importUrl.trim() }),
      });

      const payload = (await resp.json()) as {
        success?: boolean;
        message?: string;
        data?: ImportedProductMetadata;
      };

      if (!resp.ok || !payload.success || !payload.data) {
        setImportNoticeType('warning');
        setImportStatusMsg(payload.message || FRIENDLY_IMPORT_FALLBACK);
        setSourceUrl(sanitizeExternalUrl(importUrl.trim()));
        setSourceType('url_import');
        return;
      }

      const meta = payload.data;
      const importedTitle = meta.name || meta.title;
      if (importedTitle) setName(importedTitle);
      if (meta.description) setDescription(meta.description);
      if (meta.category) setCategory(matchCategory(meta.category));
      if (meta.brand) setBrand(meta.brand);
      if (meta.sku) setSku(meta.sku);
      if (meta.specifications && meta.specifications.length > 0) {
        setSpecifications(meta.specifications.slice(0, 12));
      }
      const importedImgs = [
        ...(meta.images || []),
        ...(meta.imageUrl ? [meta.imageUrl] : []),
      ]
        .map((img) => sanitizeExternalUrl(img))
        .filter(Boolean);
      if (importedImgs.length > 0) {
        setImages((prev) => {
          const withoutPresets = prev.filter((img) => !PRESET_IMAGES.some((preset) => preset.url === img));
          const merged = Array.from(new Set([...importedImgs, ...withoutPresets]));
          return merged.slice(0, 6);
        });
      }
      setSourceUrl(meta.sourceUrl || sanitizeExternalUrl(importUrl.trim()));
      setSourceType('url_import');

      const extraNotes = [meta.referencePriceNote, ...(meta.warnings || [])].filter(Boolean).join(' ');
      if (meta.partial) {
        setImportNoticeType('info');
        setImportStatusMsg(
          meta.message ||
            extraNotes ||
            'Partial details imported. Review every field and enter your BDT selling price before publishing.',
        );
      } else {
        setImportNoticeType('success');
        setImportStatusMsg(
          extraNotes ||
            'Product details imported for review. Set your own BDT selling price and stock before publishing.',
        );
      }
    } catch {
      setImportNoticeType('warning');
      setImportStatusMsg(FRIENDLY_IMPORT_FALLBACK);
    } finally {
      setImporting(false);
    }
  };

  const handleUploadProductImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setUploadError('');

    if (!file) {
      return;
    }

    if (uploadingImage) {
      return;
    }

    if (!firebaseUser) {
      const msg = 'Please sign in before uploading product images.';
      setUploadError(msg);
      showToast(msg, 'error');
      return;
    }

    if (!firebaseUser.emailVerified) {
      const msg = 'Verify your email address before uploading product images, or paste an image URL below.';
      setUploadError(msg);
      showToast(msg, 'info');
      return;
    }

    if (images.length >= 6) {
      const msg = 'You can attach up to 6 images per product.';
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

    const fileSignature = `${file.name}:${file.size}:${file.lastModified}`;
    const cachedUrl = sessionFileCacheRef.current.get(fileSignature);
    if (cachedUrl && images.includes(cachedUrl)) {
      showToast('This image is already attached to this product.', 'info');
      return;
    }

    setUploadingImage(true);
    setUploadProgress(5);
    setUploadStage('Validating image...');
    setUploadingFileName(file.name);

    try {
      const idToken = await getIdToken().catch(() => null);
      const downloadUrl = await uploadProductImage(
        firebaseUser.uid,
        file,
        idToken || undefined,
        (percent, stage) => {
          setUploadProgress(percent);
          setUploadStage(stage);
        },
      );
      sessionFileCacheRef.current.set(fileSignature, downloadUrl);
      setSessionUploadedUrls((prev) => (prev.includes(downloadUrl) ? prev : [...prev, downloadUrl]));
      setImages((prev) => (prev.includes(downloadUrl) ? prev : [...prev, downloadUrl].slice(0, 6)));
      setUploadError('');
      showToast('Product image uploaded to permanent storage.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to upload image. You can add an image URL below.';
      setUploadError(msg);
      showToast(msg, 'error');
    } finally {
      setUploadingImage(false);
      setUploadProgress(0);
      setUploadStage('');
      setUploadingFileName('');
    }
  };

  const handleRemoveImage = (idx: number) => {
    const targetUrl = images[idx];
    setImages((prev) => prev.filter((_, i) => i !== idx));
    if (!targetUrl) return;
    if (sessionUploadedUrls.includes(targetUrl) && !initialProductImages.includes(targetUrl)) {
      setSessionUploadedUrls((prev) => prev.filter((u) => u !== targetUrl));
      void deleteStorageFileByUrl(targetUrl);
    }
  };

  const handleAddImageUrl = () => {
    setUploadError('');
    const safe = sanitizeExternalUrl(newImageUrl);
    if (!safe) {
      const msg = 'Enter a valid http:// or https:// image URL.';
      setUploadError(msg);
      showToast(msg, 'error');
      return;
    }
    if (images.length >= 6) {
      const msg = 'Maximum 6 images per product.';
      setUploadError(msg);
      showToast(msg, 'info');
      return;
    }
    if (!images.includes(safe)) {
      setImages((prev) => [...prev, safe]);
      showToast('Image URL added.', 'success');
    }
    setNewImageUrl('');
  };

  const handleAddSpecRow = () => {
    if (specifications.length >= 15) return;
    setSpecifications((prev) => [...prev, { label: '', value: '' }]);
  };

  const handleOpenFormPreview = () => {
    setPreviewImgIdx(0);
    setPreviewTarget({
      name: name.trim() || 'Untitled Product',
      description: description.trim() || 'No product description provided yet.',
      category,
      pricePoisha: takaToPoisha(Number(priceTaka) || 0),
      stock: Math.max(0, Math.floor(Number(stock) || 0)),
      images,
      brand: brand.trim() || undefined,
      sku: sku.trim() || undefined,
      shippingInfo: shippingInfo.trim() || undefined,
      specifications: specifications.filter((s) => s.label.trim() && s.value.trim()),
      sourceUrl: sanitizeExternalUrl(sourceUrl) || undefined,
      sourceType,
      status,
    });
  };

  const handleOpenExistingPreview = (p: Product) => {
    setPreviewImgIdx(0);
    setPreviewTarget({
      name: p.name,
      description: p.description,
      category: p.category,
      pricePoisha: normalizeToPoisha(p.price, p.currency),
      stock: p.stock,
      images: p.images || [],
      brand: p.brand,
      sku: p.sku,
      shippingInfo: p.shippingInfo,
      specifications: p.specifications,
      sourceUrl: p.sourceUrl,
      sourceType: p.sourceType || 'manual',
      status: p.status,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || !profile) return;
    if (saving) return;
    if (uploadingImage) {
      showToast('Please wait for the product image upload to finish before saving.', 'info');
      return;
    }
    if (!firebaseUser.emailVerified) {
      showToast('Verify your email address before creating or editing products.', 'info');
      return;
    }

    const parsed = productFormSchema.safeParse({
      name,
      description,
      category,
      priceTaka: Number(priceTaka),
      stock: Number(stock),
      imageUrl: images[0] || '',
      brand,
      sku,
      shippingInfo,
      sourceUrl: sanitizeExternalUrl(sourceUrl),
      sourceType,
      status,
    });

    if (!parsed.success) {
      showToast(parsed.error.issues[0]?.message || 'Check product details.', 'error');
      return;
    }

    const cleanImages = images.map((img) => sanitizeExternalUrl(img)).filter(Boolean).slice(0, 6);
    const cleanSpecs = specifications
      .map((s) => ({ label: s.label.trim().slice(0, 80), value: s.value.trim().slice(0, 200) }))
      .filter((s) => s.label && s.value)
      .slice(0, 15);
    const pricePoisha = takaToPoisha(parsed.data.priceTaka);

    setSaving(true);
    try {
      if (editing) {
        await updateProduct(editing.id, {
          name: parsed.data.name,
          description: parsed.data.description,
          category: parsed.data.category,
          price: pricePoisha,
          currency: 'BDT',
          stock: parsed.data.stock,
          images: cleanImages,
          brand: parsed.data.brand || '',
          sku: parsed.data.sku || '',
          shippingInfo: parsed.data.shippingInfo || '',
          specifications: cleanSpecs,
          sourceUrl: parsed.data.sourceUrl || '',
          sourceType: parsed.data.sourceType,
          status: parsed.data.stock === 0 ? 'out_of_stock' : (parsed.data.status as ProductStatus),
        });
        const removedOldUrls = initialProductImages.filter((u) => !cleanImages.includes(u));
        if (removedOldUrls.length > 0) {
          void Promise.allSettled(removedOldUrls.map((u) => deleteStorageFileByUrl(u)));
        }
        showToast('Product updated.', 'success');
      } else {
        await createProduct({
          sellerId: firebaseUser.uid,
          sellerName: profile.storeName || profile.company || profile.fullName,
          name: parsed.data.name,
          description: parsed.data.description,
          category: parsed.data.category,
          price: pricePoisha,
          stock: parsed.data.stock,
          images: cleanImages,
          brand: parsed.data.brand || '',
          sku: parsed.data.sku || '',
          shippingInfo: parsed.data.shippingInfo || '',
          specifications: cleanSpecs,
          sourceUrl: parsed.data.sourceUrl || '',
          sourceType: parsed.data.sourceType,
          status: parsed.data.stock === 0 ? 'out_of_stock' : parsed.data.status,
        });
        showToast('Product saved to your catalog.', 'success');
      }
      resetUploadState();
      setModalOpen(false);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to save product.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    const imagesToCleanup = [...(deleteTarget.images || [])];
    setSaving(true);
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
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Products &amp; Inventory</h1>
          <p className="text-sm text-[#94A3B8]">
            Manage your Bangladeshi Taka (BDT) listings manually or import product metadata from a URL for review.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {firebaseUser && (
            <Link
              to={`/sellers/${firebaseUser.uid}`}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#151D2E] border border-slate-700 hover:border-[#3478F6] text-[#F8FAFC] text-sm font-medium whitespace-nowrap"
            >
              <ExternalLink className="w-4 h-4 text-[#3478F6]" />
              <span>View My Storefront Portal</span>
            </Link>
          )}
          <Link
            to="/dashboard/seller/promotions"
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#151D2E] border border-amber-500/40 hover:border-amber-400 text-amber-300 text-sm font-medium whitespace-nowrap"
          >
            <Sparkles className="w-4 h-4 text-amber-400" />
            <span>Promote Product</span>
          </Link>
          <button
            type="button"
            onClick={() => openCreate('url')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#151D2E] border border-slate-700 hover:border-[#3478F6] text-[#F8FAFC] text-sm font-medium whitespace-nowrap"
          >
            <Link2 className="w-4 h-4 text-[#3478F6]" />
            <span>Import from URL</span>
          </button>
          <button
            type="button"
            onClick={() => openCreate('manual')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-medium whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Product</span>
          </button>
        </div>
      </div>

      {products.length === 0 ? (
        <EmptyState
          title="No products listed yet"
          description="Add your first product manually or import product details from a supplier URL."
          icon={<Package className="w-5 h-5" />}
          action={
            <button
              type="button"
              onClick={() => openCreate('manual')}
              className="px-4 py-2 rounded-lg bg-[#6654F1] text-white text-sm font-medium"
            >
              Add New Product
            </button>
          }
        />
      ) : (
        <div className="rounded-xl bg-[#151D2E] border border-slate-800 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-800 text-xs text-[#94A3B8]">
              <tr>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Category</th>
                <th className="px-4 py-3 font-medium text-right">Price (BDT)</th>
                <th className="px-4 py-3 font-medium text-right">Stock</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Last Updated</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {products.map((p) => (
                <tr key={p.id} className="hover:bg-[#111827]/50">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-lg overflow-hidden bg-[#111827] shrink-0">
                        <ResilientImage src={p.images[0]} alt={p.name} label={p.name} />
                      </div>
                      <div className="min-w-0">
                        <div className="font-medium text-[#F8FAFC] flex items-center gap-2">
                          <span className="truncate max-w-[210px]">{p.name}</span>
                          {featuredProductIds.has(p.id) && (
                            <span
                              title="Approved by Admin and currently live on homepage Featured Products"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] font-medium text-amber-400 shrink-0"
                            >
                              <Star className="w-2.5 h-2.5 fill-amber-400" />
                              Featured
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-[#94A3B8] flex flex-wrap items-center gap-2">
                          {p.brand && <span>{p.brand}</span>}
                          {p.sku && <span className="font-mono-tabular">SKU: {p.sku}</span>}
                          {p.sourceType === 'url_import' && (
                            <span className="text-[#3478F6]">· URL Imported</span>
                          )}
                          {p.images?.some((img) => isLegacyEphemeralUploadUrl(img)) && (
                            <span className="text-amber-400 font-medium">· Re-upload image</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[#94A3B8]">{p.category}</td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-[#F8FAFC]">
                    {formatCurrency(p.price, p.currency)}
                  </td>
                  <td className="px-4 py-3 text-right font-mono-tabular text-[#F8FAFC]">{p.stock}</td>
                  <td className="px-4 py-3">
                    <StatusText status={p.status} />
                  </td>
                  <td className="px-4 py-3 text-xs text-[#94A3B8]">{formatDateLabel(p.updatedAt)}</td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenExistingPreview(p)}
                        className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#3478F6] hover:bg-slate-800"
                        aria-label={`Preview ${p.name}`}
                        title="Preview Listing"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-slate-800"
                        aria-label={`Edit ${p.name}`}
                        title="Edit Product"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(p)}
                        className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#EF4444] hover:bg-slate-800"
                        aria-label={`Delete ${p.name}`}
                        title="Delete Product"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 p-4 overflow-y-auto">
          <form
            onSubmit={handleSubmit}
            className="w-full max-w-2xl rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-5 my-8"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-[#F8FAFC]">
                {editing ? `Edit Product — ${editing.name}` : 'Add New Product'}
              </h2>
              <button
                type="button"
                disabled={saving || uploadingImage}
                onClick={handleCloseModal}
                className="text-sm text-[#94A3B8] hover:text-[#F8FAFC] disabled:opacity-50"
              >
                Close
              </button>
            </div>

            {/* Source Mode Tabs */}
            <div className="grid grid-cols-2 gap-2 p-1 rounded-lg bg-[#111827] border border-slate-800">
              <button
                type="button"
                onClick={() => {
                  setEntryMode('manual');
                  if (!sourceUrl) setSourceType('manual');
                }}
                className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                  entryMode === 'manual'
                    ? 'bg-[#6654F1] text-white'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                Manual Entry
              </button>
              <button
                type="button"
                onClick={() => setEntryMode('url')}
                className={`py-2 px-3 rounded-md text-xs font-semibold transition-colors ${
                  entryMode === 'url'
                    ? 'bg-[#3478F6] text-white'
                    : 'text-[#94A3B8] hover:text-[#F8FAFC]'
                }`}
              >
                Import Using URL
              </button>
            </div>

            {entryMode === 'url' && (
              <div className="rounded-xl bg-[#111827] border border-slate-800 p-4 space-y-3">
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="url"
                    value={importUrl}
                    onChange={(e) => setImportUrl(e.target.value)}
                    placeholder="https://example.com/product-page"
                    className="flex-1 rounded-lg bg-[#151D2E] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] focus:border-[#3478F6] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={importing}
                    onClick={() => void handleImportFromUrl()}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg bg-[#3478F6] hover:bg-[#2563eb] text-white text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>{importing ? 'Fetching Details...' : 'Fetch Product Details'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-[#94A3B8]">
                  Imports public title, description, brand, SKU, image, and specifications for your review. External prices are never copied automatically and listings are never auto-published.
                </p>
                {importStatusMsg && (
                  <div
                    className={`rounded-lg px-3 py-2 text-xs flex items-start gap-2 ${
                      importNoticeType === 'success'
                        ? 'bg-[#10B981]/10 border border-[#10B981]/30 text-emerald-200'
                        : importNoticeType === 'warning'
                          ? 'bg-amber-500/10 border border-amber-500/30 text-amber-200'
                          : 'bg-[#3478F6]/10 border border-[#3478F6]/30 text-blue-200'
                    }`}
                  >
                    {importNoticeType === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    )}
                    <span>{importStatusMsg}</span>
                  </div>
                )}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs text-[#94A3B8]" htmlFor="prod-name">
                Product Title
              </label>
              <input
                id="prod-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Axiom Compact Workstation Node"
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs text-[#94A3B8]" htmlFor="prod-cat">
                  Category
                </label>
                <select
                  id="prod-cat"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC]"
                >
                  {PRODUCT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[#94A3B8]" htmlFor="prod-brand">
                  Brand (Optional)
                </label>
                <input
                  id="prod-brand"
                  type="text"
                  value={brand}
                  onChange={(e) => setBrand(e.target.value)}
                  placeholder="e.g. Axiom"
                  className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC]"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[#94A3B8]" htmlFor="prod-sku">
                  SKU / Model (Optional)
                </label>
                <input
                  id="prod-sku"
                  type="text"
                  value={sku}
                  onChange={(e) => setSku(e.target.value)}
                  placeholder="e.g. AXM-01"
                  className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <label className="text-xs text-[#94A3B8]" htmlFor="prod-price">
                  Selling Price (BDT ৳)
                </label>
                <input
                  id="prod-price"
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={priceTaka}
                  onChange={(e) => setPriceTaka(e.target.value)}
                  className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] font-mono-tabular"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[#94A3B8]" htmlFor="prod-stock">
                  Stock Quantity
                </label>
                <input
                  id="prod-stock"
                  type="number"
                  min="0"
                  required
                  value={stock}
                  onChange={(e) => setStock(e.target.value)}
                  className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC] font-mono-tabular"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs text-[#94A3B8]" htmlFor="prod-status">
                  Listing Status
                </label>
                <select
                  id="prod-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'active' | 'draft' | 'out_of_stock')}
                  className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC]"
                >
                  <option value="active">Active (Published)</option>
                  <option value="draft">Draft (Hidden)</option>
                  <option value="out_of_stock">Out of Stock</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#94A3B8]" htmlFor="prod-shipping">
                Shipping &amp; Delivery Information
              </label>
              <input
                id="prod-shipping"
                type="text"
                value={shippingInfo}
                onChange={(e) => setShippingInfo(e.target.value)}
                placeholder="e.g. Dhaka 24h express; 2–4 business days nationwide"
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC]"
              />
            </div>

            {/* Product Images Upload + URLs */}
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs text-[#94A3B8]">
                  Product Images ({images.length}/6 — Upload from computer or add URL)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/jpg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                    onChange={(e) => void handleUploadProductImage(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingImage || images.length >= 6}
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
              </div>

              {uploadingImage && (
                <div className="rounded-lg bg-[#111827] border border-[#3478F6]/40 px-3.5 py-2.5 space-y-2">
                  <div className="flex items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2 min-w-0 text-[#F8FAFC]">
                      <Loader2 className="w-3.5 h-3.5 text-[#3478F6] animate-spin shrink-0" />
                      <span className="truncate font-medium">
                        {uploadingFileName ? `Uploading ${uploadingFileName}` : 'Uploading image...'}
                      </span>
                    </div>
                    <span className="font-mono-tabular text-[#3478F6] font-semibold shrink-0">
                      {uploadProgress}%
                    </span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-[#3478F6] transition-all duration-200"
                      style={{ width: `${Math.max(6, Math.min(100, uploadProgress))}%` }}
                    />
                  </div>
                  {uploadStage && <div className="text-[11px] text-[#94A3B8]">{uploadStage}</div>}
                </div>
              )}

              {images.some((u) => isLegacyEphemeralUploadUrl(u)) && (
                <div className="rounded-lg bg-amber-500/10 border border-amber-500/30 px-3 py-2 text-xs text-amber-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    One or more images on this listing used an older temporary upload path (`/api/uploads/`). Remove the legacy thumbnail(s) and upload fresh images to store them permanently.
                  </span>
                </div>
              )}

              {uploadError && (
                <div className="rounded-lg bg-[#EF4444]/10 border border-[#EF4444]/30 px-3 py-2 text-xs text-red-200 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-[#EF4444] shrink-0 mt-0.5" />
                  <span>{uploadError}</span>
                </div>
              )}

              {images.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {images.map((imgUrl, idx) => {
                    const isLegacy = isLegacyEphemeralUploadUrl(imgUrl);
                    return (
                      <div
                        key={`${imgUrl}_${idx}`}
                        className={`relative aspect-square rounded-lg overflow-hidden bg-[#111827] border ${
                          isLegacy ? 'border-amber-500/70' : 'border-slate-800'
                        }`}
                      >
                        <ResilientImage src={imgUrl} alt={`Product ${idx + 1}`} label={`Image ${idx + 1}`} />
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
                          onClick={() => handleRemoveImage(idx)}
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
                  onChange={(e) => {
                    setNewImageUrl(e.target.value);
                    if (uploadError) setUploadError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddImageUrl();
                    }
                  }}
                  placeholder="https://... (paste external image URL)"
                  className="flex-1 rounded-lg bg-[#111827] border border-slate-700 px-3 py-1.5 text-xs text-[#F8FAFC]"
                />
                <button
                  type="button"
                  onClick={handleAddImageUrl}
                  className="px-3 py-1.5 rounded-lg border border-slate-700 text-xs text-[#F8FAFC] hover:bg-slate-800"
                >
                  Add URL
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {PRESET_IMAGES.map((preset) => (
                  <button
                    key={preset.url}
                    type="button"
                    onClick={() => {
                      if (!images.includes(preset.url) && images.length < 6) {
                        setImages((prev) => [...prev, preset.url]);
                      }
                    }}
                    className="text-[11px] px-2.5 py-1 rounded bg-[#111827] border border-slate-700 text-[#94A3B8] hover:text-[#F8FAFC]"
                  >
                    + {preset.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Key Specifications */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs text-[#94A3B8]">Specifications (Optional)</label>
                <button
                  type="button"
                  onClick={handleAddSpecRow}
                  className="text-xs text-[#3478F6] hover:underline"
                >
                  + Add Specification
                </button>
              </div>
              {specifications.length > 0 && (
                <div className="space-y-2">
                  {specifications.map((spec, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        value={spec.label}
                        onChange={(e) =>
                          setSpecifications((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, label: e.target.value } : item)),
                          )
                        }
                        placeholder="Spec label (e.g. Warranty)"
                        className="w-2/5 rounded-lg bg-[#111827] border border-slate-700 px-2.5 py-1.5 text-xs text-[#F8FAFC]"
                      />
                      <input
                        type="text"
                        value={spec.value}
                        onChange={(e) =>
                          setSpecifications((prev) =>
                            prev.map((item, i) => (i === idx ? { ...item, value: e.target.value } : item)),
                          )
                        }
                        placeholder="Spec value (e.g. 12 Months Official)"
                        className="flex-1 rounded-lg bg-[#111827] border border-slate-700 px-2.5 py-1.5 text-xs text-[#F8FAFC]"
                      />
                      <button
                        type="button"
                        onClick={() => setSpecifications((prev) => prev.filter((_, i) => i !== idx))}
                        className="p-1.5 text-[#94A3B8] hover:text-[#EF4444]"
                        aria-label="Remove specification"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#94A3B8]" htmlFor="prod-desc">
                Product Description
              </label>
              <textarea
                id="prod-desc"
                rows={4}
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe key features, build materials, box contents, and warranty..."
                className="w-full rounded-lg bg-[#111827] border border-slate-700 px-3 py-2 text-sm text-[#F8FAFC]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
              <button
                type="button"
                onClick={handleOpenFormPreview}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-700 hover:border-[#3478F6] text-sm text-[#F8FAFC]"
              >
                <Eye className="w-4 h-4 text-[#3478F6]" />
                <span>Preview Listing</span>
              </button>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={saving || uploadingImage}
                  onClick={handleCloseModal}
                  className="px-4 py-2 rounded-lg border border-slate-700 text-sm text-[#94A3B8] disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingImage}
                  className="px-5 py-2 rounded-lg bg-[#6654F1] hover:bg-[#5543df] text-white text-sm font-semibold disabled:opacity-60"
                >
                  {uploadingImage
                    ? 'Uploading Image...'
                    : saving
                      ? 'Saving...'
                      : editing
                        ? 'Save Changes'
                        : 'Save & Publish'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Product Preview Modal */}
      {previewTarget && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-5 my-8">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div>
                <div className="text-xs text-[#3478F6] font-medium">Buyer Storefront Preview</div>
                <h3 className="text-lg font-bold text-[#F8FAFC]">{previewTarget.name}</h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewTarget(null)}
                className="p-1.5 rounded-lg text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-slate-800"
                aria-label="Close preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="space-y-2">
                <div className="aspect-[4/3] rounded-xl overflow-hidden bg-[#111827] border border-slate-800">
                  <ResilientImage
                    src={previewTarget.images[previewImgIdx]}
                    alt={previewTarget.name}
                    label={previewTarget.name}
                  />
                </div>
                {previewTarget.images.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto">
                    {previewTarget.images.map((img, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setPreviewImgIdx(i)}
                        className={`w-12 h-12 rounded-lg overflow-hidden border shrink-0 ${
                          previewImgIdx === i ? 'border-[#6654F1]' : 'border-slate-800'
                        }`}
                      >
                        <ResilientImage src={img} alt="" label="" />
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="space-y-3">
                <div className="text-xs text-[#94A3B8]">
                  {previewTarget.category}
                  {previewTarget.brand ? ` · ${previewTarget.brand}` : ''}
                </div>
                <div className="font-mono-tabular text-2xl font-bold text-[#F8FAFC]">
                  {formatCurrency(previewTarget.pricePoisha, 'BDT')}
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <StatusText status={previewTarget.status} />
                  <span className="text-[#94A3B8]">Stock: {previewTarget.stock} units</span>
                </div>
                {previewTarget.sku && (
                  <div className="text-xs text-[#94A3B8] font-mono-tabular">SKU: {previewTarget.sku}</div>
                )}
                {previewTarget.shippingInfo && (
                  <div className="rounded-lg bg-[#111827] border border-slate-800 p-3 text-xs text-[#94A3B8]">
                    <span className="text-[#F8FAFC] font-medium block mb-0.5">Shipping Info</span>
                    {previewTarget.shippingInfo}
                  </div>
                )}
                {previewTarget.sourceType === 'url_import' &&
                  previewTarget.sourceUrl &&
                  sanitizeExternalUrl(previewTarget.sourceUrl) && (
                    <a
                      href={sanitizeExternalUrl(previewTarget.sourceUrl)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 text-xs text-[#3478F6] hover:underline"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      <span>Reference Source Link</span>
                    </a>
                  )}
              </div>
            </div>

            <div className="space-y-2 border-t border-slate-800 pt-4">
              <h4 className="text-xs font-semibold text-[#F8FAFC]">Description</h4>
              <p className="text-sm text-[#94A3B8] whitespace-pre-line">{previewTarget.description}</p>
            </div>

            {previewTarget.specifications && previewTarget.specifications.length > 0 && (
              <div className="space-y-2 border-t border-slate-800 pt-4">
                <h4 className="text-xs font-semibold text-[#F8FAFC]">Specifications</h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  {previewTarget.specifications.map((spec, idx) => (
                    <div key={idx} className="rounded-lg bg-[#111827] border border-slate-800 p-2.5 flex justify-between gap-2">
                      <span className="text-[#94A3B8]">{spec.label}</span>
                      <span className="text-[#F8FAFC] font-medium text-right">{spec.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Product"
        description={`Delete "${deleteTarget?.name}" from your storefront? This cannot be undone.`}
        confirmLabel="Delete Product"
        loading={saving}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export function SellerOrdersView() {
  const { firebaseUser } = useAuth();
  const { showToast } = useToast();
  const [orders, setOrders] = useState<Order[]>([]);

  useEffect(() => {
    if (!firebaseUser) return;
    const unsub = subscribeSellerOrders(firebaseUser.uid, setOrders);
    return () => unsub();
  }, [firebaseUser]);

  const handleStatusChange = async (order: Order, nextStatus: OrderStatus) => {
    if (!firebaseUser) return;
    try {
      await updateSellerOrderStatus(order, firebaseUser.uid, nextStatus);
      showToast(`Order ${order.id} updated to ${nextStatus}.`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to update order.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl font-bold text-[#F8FAFC]">Seller Order Fulfillment</h1>
        <p className="text-sm text-[#94A3B8]">
          View customer order details in BDT, payment verification status, and manage shipment progression.
        </p>
      </div>

      {orders.length === 0 ? (
        <EmptyState
          title="No customer orders yet"
          description="Orders containing your products will appear here in real time."
        />
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const myItems = order.items.filter((i) => i.sellerId === firebaseUser?.uid);
            const myTotalPoisha = myItems.reduce(
              (sum, i) => sum + normalizeToPoisha(i.lineTotal, order.currency),
              0,
            );
            const terminal = order.orderStatus === 'delivered' || order.orderStatus === 'cancelled';

            return (
              <div key={order.id} className="rounded-xl bg-[#151D2E] border border-slate-800 p-6 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-800">
                  <div>
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="font-mono-tabular text-sm font-bold text-[#F8FAFC]">{order.id}</span>
                      <StatusText status={order.orderStatus} />
                      <span className="text-xs text-[#94A3B8]">
                        Payment: <StatusText status={order.paymentStatus} />
                      </span>
                    </div>
                    <div className="text-xs text-[#94A3B8] mt-1">
                      Customer: {order.customerName}
                      {order.shippingAddress?.phone ? ` (${order.shippingAddress.phone})` : ''} ·{' '}
                      {order.shippingAddress?.city}, {order.shippingAddress?.country} ·{' '}
                      {formatDateLabel(order.createdAt)}
                      {order.transactionId ? ` · Txn: ${order.transactionId}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono-tabular text-base font-bold text-[#10B981]">
                      {formatCurrency(myTotalPoisha, 'BDT')}
                    </span>
                    {!terminal && (
                      <select
                        value={order.orderStatus}
                        onChange={(e) => void handleStatusChange(order, e.target.value as OrderStatus)}
                        aria-label={`Update status for ${order.id}`}
                        className="rounded-lg bg-[#111827] border border-slate-700 px-3 py-1.5 text-xs text-[#F8FAFC]"
                      >
                        <option value="pending">Pending</option>
                        <option value="confirmed">Confirmed</option>
                        <option value="processing">Processing</option>
                        <option value="shipped">Shipped</option>
                        <option value="delivered">Delivered</option>
                      </select>
                    )}
                  </div>
                </div>

                <div className="divide-y divide-slate-800/70">
                  {myItems.map((item, idx) => (
                    <div key={`${item.productId}_${idx}`} className="py-2 flex items-center justify-between text-sm">
                      <span className="text-[#F8FAFC]">
                        {item.name} <span className="text-xs text-[#94A3B8]">× {item.quantity}</span>
                      </span>
                      <span className="font-mono-tabular text-[#F8FAFC]">
                        {formatCurrency(normalizeToPoisha(item.lineTotal, order.currency), 'BDT')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SellerAnalyticsView() {
  return <SellerOverview />;
}
