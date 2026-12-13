import {
  createClientTxId,
  offlineDb,
  type ExtractedOcrBillPayload,
  type PendingOcrBillRecord,
} from '../db/offlineDb';
import {isCloudEnabled, supabase} from './supabase';

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

export interface CompressedBillImage {
  dataUrl: string;
  base64: string;
  mimeType: 'image/jpeg';
  fileName: string;
}

/**
 * Validates and compresses a supplier paper bill photo on an offscreen canvas
 * (max 1400px dimension, JPEG quality 0.82) for fast AI OCR & compact IndexedDB offline queueing.
 */
export async function compressBillPhotoFile(file: File): Promise<CompressedBillImage> {
  if (!ALLOWED_IMAGE_MIMES.has(file.type)) {
    throw new Error('Please upload a JPG, PNG, or WebP photo of the paper bill.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Photo file is too large (max 15MB before compression).');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ''));
    reader.onerror = () => reject(new Error('Could not read the selected image.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image file.'));
    el.src = rawDataUrl;
  });

  const maxDim = 1400;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas compression unavailable in this browser.');
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);

  const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
  const base64 = dataUrl.split(',')[1] ?? '';

  return {
    dataUrl,
    base64,
    mimeType: 'image/jpeg',
    fileName: file.name || `bill-${Date.now()}.jpg`,
  };
}

export interface AiOcrResponse {
  data: ExtractedOcrBillPayload;
  provider: 'supabase_edge' | 'server_proxy';
  quota?: {used: number; limit: number; remaining: number};
}

function sanitizeExtractedPayload(raw: unknown): ExtractedOcrBillPayload {
  const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const rawItems = Array.isArray(obj.items) ? obj.items : [];

  const items = rawItems
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((entry) => ({
      name: String(entry.name ?? '').trim(),
      qty: Math.max(0.001, Number(entry.qty) || 1),
      purchase_price: Math.max(0, Number(entry.purchase_price) || 0),
      gst_percent: Math.min(28, Math.max(0, Number(entry.gst_percent) || 0)),
      batch_no: entry.batch_no ? String(entry.batch_no).trim() : undefined,
      expiry_date:
        typeof entry.expiry_date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(entry.expiry_date)
          ? entry.expiry_date.slice(0, 10)
          : undefined,
    }))
    .filter((item) => item.name.length > 0);

  return {
    supplier: String(obj.supplier ?? '').trim() || 'Unknown Supplier',
    invoice_no: String(obj.invoice_no ?? '').trim() || `OCR-${Date.now().toString().slice(-6)}`,
    invoice_date:
      typeof obj.invoice_date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(obj.invoice_date)
        ? obj.invoice_date.slice(0, 10)
        : new Date().toISOString().slice(0, 10),
    items,
  };
}

/**
 * Calls the authenticated Supabase Edge Function (ai-proxy) when signed in with Supabase,
 * or falls back seamlessly to the local Express server-side /api/ai-proxy (never exposing GEMINI_API_KEY).
 */
export async function runPurchaseBillOcr(params: {
  businessId: string;
  base64: string;
  mimeType: string;
}): Promise<AiOcrResponse> {
  // 1. Prefer authenticated Supabase Edge Function if cloud auth session is active
  if (isCloudEnabled && supabase) {
    const {
      data: {session},
    } = await supabase.auth.getSession();

    if (session?.access_token) {
      const {data, error} = await supabase.functions.invoke('ai-proxy', {
        body: {
          action: 'ocr_purchase_bill',
          business_id: params.businessId,
          image_base64: params.base64,
          mime_type: params.mimeType,
        },
      });

      if (!error && data?.ok && data?.data) {
        return {
          data: sanitizeExtractedPayload(data.data),
          provider: 'supabase_edge',
          quota: data.quota,
        };
      }
      // If Edge Function explicitly returned 429 rate limit, surface it immediately
      if (error && String(error.message ?? '').includes('429')) {
        throw new Error('Daily AI OCR limit reached for this store. Please try again tomorrow.');
      }
    }
  }

  // 2. Fallback to secure Express server-side /api/ai-proxy route
  const response = await fetch('/api/ai-proxy', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      action: 'ocr_purchase_bill',
      business_id: params.businessId,
      image_base64: params.base64,
      mime_type: params.mimeType,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    data?: unknown;
    error?: string;
    quota?: {used: number; limit: number; remaining: number};
  };

  if (!response.ok || !payload.ok || !payload.data) {
    throw new Error(
      payload.error ||
        (response.status === 429
          ? 'Daily AI OCR limit reached. Please try again tomorrow.'
          : 'Failed to scan bill photo with AI.'),
    );
  }

  return {
    data: sanitizeExtractedPayload(payload.data),
    provider: 'server_proxy',
    quota: payload.quota,
  };
}

/**
 * Offline Queue Helper: stores compressed supplier bill photo into Dexie pending_ocr_bills
 * with status 'queued' ("Queued for AI OCR") so it auto-processes when connection returns.
 */
export async function queueOfflineOcrBill(
  compressed: CompressedBillImage,
): Promise<PendingOcrBillRecord> {
  const record: PendingOcrBillRecord = {
    ocr_id: createClientTxId(),
    supplier_name: compressed.fileName,
    invoice_number: 'Queued for AI OCR',
    captured_at: new Date().toISOString(),
    extracted_items_count: 0,
    estimated_total: 0,
    image_data_url: compressed.dataUrl,
    mime_type: compressed.mimeType,
    file_name: compressed.fileName,
    status: 'queued',
    is_demo: false,
  };
  const id = await offlineDb.pending_ocr_bills.add(record);
  return {...record, id};
}

export async function processQueuedOcrBill(
  ocrRecord: PendingOcrBillRecord,
  businessId: string,
): Promise<ExtractedOcrBillPayload> {
  if (!ocrRecord.id || !ocrRecord.image_data_url) {
    throw new Error('Queued bill photo is missing image data.');
  }

  const base64 = ocrRecord.image_data_url.split(',')[1] ?? '';
  const mimeType = ocrRecord.mime_type || 'image/jpeg';

  await offlineDb.pending_ocr_bills.update(ocrRecord.id, {
    status: 'processing',
    error_message: undefined,
  });

  try {
    const result = await runPurchaseBillOcr({
      businessId,
      base64,
      mimeType,
    });

    const estTotal = result.data.items.reduce(
      (sum, item) => sum + item.qty * item.purchase_price * (1 + item.gst_percent / 100),
      0,
    );

    await offlineDb.pending_ocr_bills.update(ocrRecord.id, {
      status: 'review_needed',
      supplier_name: result.data.supplier,
      invoice_number: result.data.invoice_no,
      extracted_items_count: result.data.items.length,
      estimated_total: Math.round(estTotal * 100) / 100,
      extracted_data: result.data,
      error_message: undefined,
    });

    return result.data;
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'OCR processing failed.';
    await offlineDb.pending_ocr_bills.update(ocrRecord.id, {
      status: 'failed',
      error_message: msg,
    });
    throw err;
  }
}

export interface AiBusinessInsightsPayload {
  summary: string;
  reorder_alerts: Array<{
    product_name: string;
    recommended_qty: number;
    reason: string;
  }>;
  dead_stock_alerts: Array<{
    product_name: string;
    action_tip: string;
  }>;
}

export async function fetchAiBusinessInsights(params: {
  businessId: string;
  inventorySnapshot: Record<string, unknown>;
}): Promise<{
  data: AiBusinessInsightsPayload;
  provider: 'supabase_edge' | 'server_proxy';
  quota?: {used: number; limit: number; remaining: number};
}> {
  if (isCloudEnabled && supabase) {
    const {
      data: {session},
    } = await supabase.auth.getSession();

    if (session?.access_token) {
      const {data, error} = await supabase.functions.invoke('ai-proxy', {
        body: {
          action: 'business_insights',
          business_id: params.businessId,
          inventory_snapshot: params.inventorySnapshot,
        },
      });

      if (!error && data?.ok && data?.data) {
        return {
          data: data.data as AiBusinessInsightsPayload,
          provider: 'supabase_edge',
          quota: data.quota,
        };
      }
      if (error && String(error.message ?? '').includes('429')) {
        throw new Error('Daily AI Insights limit reached for today.');
      }
    }
  }

  const response = await fetch('/api/ai-proxy', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({
      action: 'business_insights',
      business_id: params.businessId,
      inventory_snapshot: params.inventorySnapshot,
    }),
  });

  const payload = (await response.json().catch(() => ({}))) as {
    ok?: boolean;
    data?: AiBusinessInsightsPayload;
    error?: string;
    quota?: {used: number; limit: number; remaining: number};
  };

  if (!response.ok || !payload.ok || !payload.data) {
    throw new Error(payload.error || 'AI Business Insights proxy unavailable.');
  }

  return {
    data: payload.data,
    provider: 'server_proxy',
    quota: payload.quota,
  };
}

