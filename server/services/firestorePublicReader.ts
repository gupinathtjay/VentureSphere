import { normalizeToPoisha, takaToPoisha } from '../../shared/currency.ts';
import { getAdminFirestore, getFirebaseAppletConfig } from '../config/firebaseAdmin.ts';

export interface AuthoritativeProductRecord {
  id: string;
  sellerId: string;
  sellerName: string;
  name: string;
  pricePoisha: number;
  stock: number;
  status: string;
  image: string;
}

export interface AuthoritativePlatformSettings {
  shippingFeeFlatPoisha: number;
  freeShippingThresholdPoisha: number;
  taxPercent: number;
  platformFeePercent: number;
  maintenanceMode: boolean;
  stripeEnabled: boolean;
  sslcommerzEnabled: boolean;
  bkashEnabled: boolean;
}

interface FirestoreValue {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
  arrayValue?: { values?: FirestoreValue[] };
}

function decodeScalar(val?: FirestoreValue): string | number | boolean | undefined {
  if (!val) return undefined;
  if (typeof val.stringValue === 'string') return val.stringValue;
  if (typeof val.integerValue === 'string') return Number(val.integerValue);
  if (typeof val.doubleValue === 'number') return val.doubleValue;
  if (typeof val.booleanValue === 'boolean') return val.booleanValue;
  return undefined;
}

function decodeStringArray(val?: FirestoreValue): string[] {
  const list = val?.arrayValue?.values;
  if (!Array.isArray(list)) return [];
  return list
    .map((entry) => (typeof entry.stringValue === 'string' ? entry.stringValue : ''))
    .filter(Boolean);
}

async function fetchDocumentViaRest(
  collectionPath: string,
  documentId: string,
  idToken?: string,
): Promise<Record<string, FirestoreValue> | null> {
  const config = getFirebaseAppletConfig();
  if (!config) return null;

  const databaseId = config.firestoreDatabaseId || '(default)';
  const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${collectionPath}/${encodeURIComponent(documentId)}`;

  const headers: Record<string, string> = {};
  if (idToken) {
    headers.Authorization = `Bearer ${idToken}`;
  }

  const res = await fetch(endpoint, { headers, signal: AbortSignal.timeout(6000) });
  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`Firestore REST fetch failed (${res.status}) for ${collectionPath}/${documentId}`);
  }
  const body = (await res.json()) as { fields?: Record<string, FirestoreValue> };
  return body.fields ?? null;
}

export async function readAuthoritativeProduct(
  productId: string,
  idToken?: string,
): Promise<AuthoritativeProductRecord | null> {
  const adminDb = getAdminFirestore();
  if (adminDb) {
    try {
      const snap = await adminDb.collection('products').doc(productId).get();
      if (!snap.exists) return null;
      const data = snap.data() as Record<string, unknown>;
      const currency = typeof data.currency === 'string' ? data.currency : undefined;
      const images = Array.isArray(data.images) ? data.images.map(String) : [];
      return {
        id: productId,
        sellerId: String(data.sellerId || ''),
        sellerName: String(data.sellerName || ''),
        name: String(data.name || ''),
        pricePoisha: normalizeToPoisha(Number(data.price || 0), currency),
        stock: Math.max(0, Math.floor(Number(data.stock || 0))),
        status: String(data.status || 'draft'),
        image: images[0] || '',
      };
    } catch {
      // Fallback to authenticated REST API on Starter Tier projects
    }
  }

  const fields = await fetchDocumentViaRest('products', productId, idToken);
  if (!fields) return null;
  const rawPrice = Number(decodeScalar(fields.price) || 0);
  const currency = typeof fields.currency?.stringValue === 'string' ? fields.currency.stringValue : undefined;
  const images = decodeStringArray(fields.images);

  return {
    id: productId,
    sellerId: String(decodeScalar(fields.sellerId) || ''),
    sellerName: String(decodeScalar(fields.sellerName) || ''),
    name: String(decodeScalar(fields.name) || ''),
    pricePoisha: normalizeToPoisha(rawPrice, currency),
    stock: Math.max(0, Math.floor(Number(decodeScalar(fields.stock) || 0))),
    status: String(decodeScalar(fields.status) || 'draft'),
    image: images[0] || '',
  };
}

export async function readAuthoritativePlatformSettings(
  idToken?: string,
): Promise<AuthoritativePlatformSettings> {
  const defaults: AuthoritativePlatformSettings = {
    shippingFeeFlatPoisha: takaToPoisha(120),
    freeShippingThresholdPoisha: takaToPoisha(5000),
    taxPercent: 0,
    platformFeePercent: 5,
    maintenanceMode: false,
    stripeEnabled: true,
    sslcommerzEnabled: false,
    bkashEnabled: false,
  };

  const mapRaw = (data: Record<string, unknown>): AuthoritativePlatformSettings => {
    const currency = typeof data.currency === 'string' ? data.currency : undefined;
    return {
      shippingFeeFlatPoisha:
        data.shippingFeeFlat !== undefined
          ? normalizeToPoisha(Number(data.shippingFeeFlat), currency)
          : defaults.shippingFeeFlatPoisha,
      freeShippingThresholdPoisha:
        data.freeShippingThreshold !== undefined
          ? normalizeToPoisha(Number(data.freeShippingThreshold), currency)
          : defaults.freeShippingThresholdPoisha,
      taxPercent: Number(data.taxPercent ?? defaults.taxPercent),
      platformFeePercent: Number(data.platformFeePercent ?? defaults.platformFeePercent),
      maintenanceMode: Boolean(data.maintenanceMode ?? false),
      stripeEnabled: Boolean(data.stripeEnabled ?? true),
      sslcommerzEnabled: Boolean(data.sslcommerzEnabled ?? false),
      bkashEnabled: Boolean(data.bkashEnabled ?? false),
    };
  };

  const adminDb = getAdminFirestore();
  if (adminDb) {
    try {
      const snap = await adminDb.collection('platformSettings').doc('global').get();
      if (snap.exists) {
        return mapRaw(snap.data() as Record<string, unknown>);
      }
    } catch {
      // Fallback to REST API
    }
  }

  try {
    const fields = await fetchDocumentViaRest('platformSettings', 'global', idToken);
    if (fields) {
      return mapRaw({
        currency: decodeScalar(fields.currency),
        shippingFeeFlat: decodeScalar(fields.shippingFeeFlat),
        freeShippingThreshold: decodeScalar(fields.freeShippingThreshold),
        taxPercent: decodeScalar(fields.taxPercent),
        platformFeePercent: decodeScalar(fields.platformFeePercent),
        maintenanceMode: decodeScalar(fields.maintenanceMode),
        stripeEnabled: decodeScalar(fields.stripeEnabled),
        sslcommerzEnabled: decodeScalar(fields.sslcommerzEnabled),
        bkashEnabled: decodeScalar(fields.bkashEnabled),
      });
    }
  } catch {
    // Use defaults if global settings doc hasn't been created yet
  }

  return defaults;
}
