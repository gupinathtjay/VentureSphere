import dns from 'node:dns/promises';
import net from 'node:net';
import type { ImportedProductMetadata, ProductSpecification } from '../../shared/types.ts';

const MAX_HTML_BYTES = 1_500_000; // 1.5 MB
const REQUEST_TIMEOUT_MS = 8_000;
const MAX_REDIRECTS = 3;

export const FRIENDLY_IMPORT_FALLBACK =
  "We couldn't automatically retrieve all product details. You can continue by entering the information manually.";

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
  '169.254.169.254',
]);

function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 10) return true; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT 100.64.0.0/10
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a >= 224) return true; // multicast & reserved
  return false;
}

function isPrivateOrReservedIp(ip: string): boolean {
  const normalized = ip.toLowerCase().trim();
  const ipVersion = net.isIP(normalized);
  if (ipVersion === 4) {
    return isPrivateOrReservedIpv4(normalized);
  }
  if (ipVersion === 6) {
    if (normalized === '::1' || normalized === '::' || normalized === '0:0:0:0:0:0:0:1') {
      return true;
    }
    if (normalized.startsWith('::ffff:')) {
      const mapped = normalized.slice('::ffff:'.length);
      if (net.isIP(mapped) === 4) {
        return isPrivateOrReservedIpv4(mapped);
      }
    }
    if (normalized.startsWith('fc') || normalized.startsWith('fd')) {
      return true; // fc00::/7 Unique local address
    }
    if (
      normalized.startsWith('fe8') ||
      normalized.startsWith('fe9') ||
      normalized.startsWith('fea') ||
      normalized.startsWith('feb')
    ) {
      return true; // fe80::/10 link-local
    }
    if (normalized.startsWith('ff')) {
      return true; // multicast
    }
    return false;
  }
  return true;
}

export async function validateSafeExternalUrl(rawUrl: string): Promise<URL> {
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 800) {
    throw new Error('Please enter a valid product page URL.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('The URL format is invalid. Use a complete http:// or https:// product link.');
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http:// and https:// product URLs are supported.');
  }

  if (parsed.username || parsed.password) {
    throw new Error('URLs containing embedded credentials are not allowed.');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/\.$/, '');
  if (
    !hostname ||
    BLOCKED_HOSTNAMES.has(hostname) ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.localhost')
  ) {
    throw new Error('Local or internal network URLs are not permitted.');
  }

  if (net.isIP(hostname)) {
    if (isPrivateOrReservedIp(hostname)) {
      throw new Error('Private or reserved IP addresses are not permitted.');
    }
    return parsed;
  }

  const resolved = await dns.lookup(hostname, { all: true, verbatim: true });
  if (!resolved || resolved.length === 0) {
    throw new Error('Unable to resolve the product page hostname.');
  }
  for (const record of resolved) {
    if (isPrivateOrReservedIp(record.address)) {
      throw new Error('This hostname resolves to a restricted network address.');
    }
  }

  return parsed;
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#(\d+);/g, (_match, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code >= 32 && code <= 126 ? String.fromCharCode(code) : ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function stripHtmlTags(input: string): string {
  return decodeHtmlEntities(input.replace(/<[^>]+>/g, ' '));
}

function extractMetaTags(html: string): Record<string, string> {
  const metaMap: Record<string, string> = {};
  const tagRegex = /<meta\b[^>]*>/gi;
  let match: RegExpExecArray | null;
  while ((match = tagRegex.exec(html)) !== null) {
    const tag = match[0];
    const keyMatch = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag);
    const valMatch = /\bcontent\s*=\s*["']([^"']*)["']/i.exec(tag);
    if (keyMatch && valMatch) {
      const key = keyMatch[1].toLowerCase().trim();
      const val = decodeHtmlEntities(valMatch[1]);
      if (val && !metaMap[key]) {
        metaMap[key] = val;
      }
    }
  }
  return metaMap;
}

function extractJsonLdProducts(html: string): Record<string, unknown>[] {
  const products: Record<string, unknown>[] = [];
  const scriptRegex = /<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match: RegExpExecArray | null;
  while ((match = scriptRegex.exec(html)) !== null) {
    const rawJson = match[1].trim();
    if (!rawJson || rawJson.length > 350_000) continue;
    try {
      const parsed = JSON.parse(rawJson) as unknown;
      const queue: unknown[] = Array.isArray(parsed) ? [...parsed] : [parsed];
      while (queue.length > 0) {
        const node = queue.shift();
        if (!node || typeof node !== 'object') continue;
        const obj = node as Record<string, unknown>;
        if (Array.isArray(obj['@graph'])) {
          queue.push(...obj['@graph']);
        }
        const typeVal = obj['@type'];
        const isProduct =
          typeVal === 'Product' ||
          (Array.isArray(typeVal) && typeVal.includes('Product'));
        if (isProduct) {
          products.push(obj);
        }
      }
    } catch {
      // Ignore malformed JSON-LD blocks on target pages
    }
  }
  return products;
}

function resolveHttpImageUrl(candidate: string, baseUrl: URL): string {
  const trimmed = candidate.trim();
  if (!trimmed || trimmed.startsWith('data:')) return '';
  try {
    const resolved = new URL(trimmed, baseUrl);
    if (resolved.protocol === 'http:' || resolved.protocol === 'https:') {
      return resolved.toString().slice(0, 800);
    }
    return '';
  } catch {
    return '';
  }
}

export function extractProductMetadataFromHtml(
  html: string,
  pageUrl: URL,
): ImportedProductMetadata {
  const warnings: string[] = [];
  const meta = extractMetaTags(html);
  const jsonLdList = extractJsonLdProducts(html);
  const ld = jsonLdList[0];

  const titleTagMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const h1Match = /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html);

  const rawName =
    (typeof ld?.name === 'string' ? decodeHtmlEntities(ld.name) : '') ||
    meta['og:title'] ||
    meta['twitter:title'] ||
    (h1Match ? stripHtmlTags(h1Match[1]) : '') ||
    (titleTagMatch ? stripHtmlTags(titleTagMatch[1]) : '');

  const rawDescription =
    (typeof ld?.description === 'string' ? decodeHtmlEntities(ld.description) : '') ||
    meta['og:description'] ||
    meta['description'] ||
    meta['twitter:description'] ||
    '';

  let brand = '';
  if (ld?.brand) {
    if (typeof ld.brand === 'string') {
      brand = decodeHtmlEntities(ld.brand);
    } else if (typeof ld.brand === 'object' && ld.brand !== null && 'name' in ld.brand) {
      brand = decodeHtmlEntities(String((ld.brand as { name: unknown }).name || ''));
    }
  } else if (meta['product:brand']) {
    brand = meta['product:brand'];
  }

  const sku =
    (typeof ld?.sku === 'string' ? decodeHtmlEntities(ld.sku) : '') ||
    meta['product:retailer_item_id'] ||
    '';

  const category =
    (typeof ld?.category === 'string' ? decodeHtmlEntities(ld.category) : '') ||
    meta['product:category'] ||
    '';

  const candidateImages: string[] = [];
  if (ld?.image) {
    if (typeof ld.image === 'string') {
      candidateImages.push(ld.image);
    } else if (Array.isArray(ld.image)) {
      for (const img of ld.image) {
        if (typeof img === 'string') candidateImages.push(img);
        else if (typeof img === 'object' && img !== null && 'url' in img) {
          candidateImages.push(String((img as { url: unknown }).url || ''));
        }
      }
    } else if (typeof ld.image === 'object' && ld.image !== null && 'url' in ld.image) {
      candidateImages.push(String((ld.image as { url: unknown }).url || ''));
    }
  }
  if (meta['og:image']) candidateImages.push(meta['og:image']);
  if (meta['og:image:secure_url']) candidateImages.push(meta['og:image:secure_url']);
  if (meta['twitter:image']) candidateImages.push(meta['twitter:image']);

  const images = Array.from(
    new Set(
      candidateImages
        .map((img) => resolveHttpImageUrl(img, pageUrl))
        .filter(Boolean),
    ),
  ).slice(0, 6);

  const specifications: ProductSpecification[] = [];
  if (Array.isArray(ld?.additionalProperty)) {
    for (const prop of ld.additionalProperty.slice(0, 12)) {
      if (prop && typeof prop === 'object' && 'name' in prop && 'value' in prop) {
        const label = decodeHtmlEntities(String((prop as { name: unknown }).name || '')).slice(0, 60);
        const value = decodeHtmlEntities(String((prop as { value: unknown }).value || '')).slice(0, 120);
        if (label && value) {
          specifications.push({ label, value });
        }
      }
    }
  }

  let referencePriceNote: string | undefined;
  const offers = ld?.offers;
  const offerObj = Array.isArray(offers) ? offers[0] : offers;
  if (offerObj && typeof offerObj === 'object') {
    const rec = offerObj as Record<string, unknown>;
    if (rec.price !== undefined && rec.price !== null) {
      const refCur = typeof rec.priceCurrency === 'string' ? rec.priceCurrency.toUpperCase() : '';
      referencePriceNote = `Source page listed reference price: ${refCur ? `${refCur} ` : ''}${String(rec.price)}. Please set your authoritative BDT (৳) selling price manually.`;
    }
  }

  if (!rawName || !rawDescription || images.length === 0) {
    warnings.push('Some fields could not be auto-detected from this page. Review and complete the form below.');
  }

  return {
    sourceUrl: pageUrl.toString().slice(0, 800),
    name: rawName.slice(0, 140),
    description: rawDescription.slice(0, 3000),
    category: category.slice(0, 80),
    brand: brand.slice(0, 120),
    sku: sku.slice(0, 80),
    images,
    specifications,
    referencePriceNote,
    partial: !rawName || !rawDescription || images.length === 0,
    warnings,
  };
}

export async function fetchAndExtractProductMetadata(
  rawUrl: string,
): Promise<{ ok: true; data: ImportedProductMetadata } | { ok: false; message: string; reason: string }> {
  let currentUrl: URL;
  try {
    currentUrl = await validateSafeExternalUrl(rawUrl);
  } catch (err) {
    return {
      ok: false,
      reason: err instanceof Error ? err.message : 'Invalid URL',
      message: err instanceof Error ? err.message : FRIENDLY_IMPORT_FALLBACK,
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    let response: Response | null = null;
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'VentureSphereProductImporter/1.0 (+https://venturesphere.local)',
          Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location || hop === MAX_REDIRECTS) {
          return {
            ok: false,
            reason: 'Too many redirects or missing redirect location.',
            message: FRIENDLY_IMPORT_FALLBACK,
          };
        }
        const nextUrl = new URL(location, currentUrl);
        currentUrl = await validateSafeExternalUrl(nextUrl.toString());
        continue;
      }
      break;
    }

    if (!response || !response.ok) {
      return {
        ok: false,
        reason: `Remote site returned status ${response?.status ?? 'unknown'}.`,
        message: FRIENDLY_IMPORT_FALLBACK,
      };
    }

    const contentType = (response.headers.get('content-type') || '').toLowerCase();
    if (!contentType.includes('text/html') && !contentType.includes('application/xhtml+xml')) {
      return {
        ok: false,
        reason: `Unsupported content type: ${contentType || 'unknown'}`,
        message: FRIENDLY_IMPORT_FALLBACK,
      };
    }

    const reader = response.body?.getReader();
    if (!reader) {
      return {
        ok: false,
        reason: 'Empty response stream.',
        message: FRIENDLY_IMPORT_FALLBACK,
      };
    }

    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        totalBytes += value.byteLength;
        if (totalBytes > MAX_HTML_BYTES) {
          await reader.cancel();
          break;
        }
        chunks.push(value);
      }
    }

    const html = Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf-8');
    if (!html.trim()) {
      return {
        ok: false,
        reason: 'Page returned empty HTML.',
        message: FRIENDLY_IMPORT_FALLBACK,
      };
    }

    const extracted = extractProductMetadataFromHtml(html, currentUrl);
    if (!extracted.name && !extracted.description && (extracted.images || []).length === 0) {
      return {
        ok: false,
        reason: 'No OpenGraph or JSON-LD product metadata detected.',
        message: FRIENDLY_IMPORT_FALLBACK,
      };
    }

    return { ok: true, data: extracted };
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Unable to fetch product URL';
    return {
      ok: false,
      reason,
      message: FRIENDLY_IMPORT_FALLBACK,
    };
  } finally {
    clearTimeout(timeout);
  }
}
