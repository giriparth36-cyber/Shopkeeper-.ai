export type BusinessCategory =
  | 'pharmacy'
  | 'grocery'
  | 'hardware'
  | 'clothing'
  | 'electronics'
  | 'general';

export interface CategoryMeta {
  id: BusinessCategory;
  labelEn: string;
  labelHi: string;
  descriptionEn: string;
  descriptionHi: string;
  defaultBatchExpiry: boolean;
}

export const BUSINESS_CATEGORIES: CategoryMeta[] = [
  {
    id: 'pharmacy',
    labelEn: 'Medical / Pharmacy',
    labelHi: 'मेडिकल / फार्मेसी',
    descriptionEn: 'Auto-enables Batch & Expiry tracking (FEFO).',
    descriptionHi: 'बैच और एक्सपायरी ट्रैकिंग (FEFO) अपने-आप चालू होती है।',
    defaultBatchExpiry: true,
  },
  {
    id: 'grocery',
    labelEn: 'Grocery / Kirana',
    labelHi: 'किराना / ग्रोसरी',
    descriptionEn: 'Auto-enables Batch & Expiry tracking for FMCG & dairy.',
    descriptionHi: 'FMCG और डेयरी के लिए बैच और एक्सपायरी अपने-आप चालू होती है।',
    defaultBatchExpiry: true,
  },
  {
    id: 'hardware',
    labelEn: 'Hardware & Tools',
    labelHi: 'हार्डवेयर और टूल्स',
    descriptionEn: 'Hides Batch & Expiry by default for simpler stock.',
    descriptionHi: 'आसान स्टॉक के लिए बैच और एक्सपायरी डिफ़ॉल्ट रूप से बंद रहता है।',
    defaultBatchExpiry: false,
  },
  {
    id: 'clothing',
    labelEn: 'Clothing & Apparel',
    labelHi: 'कपड़े / गारमेंट्स',
    descriptionEn: 'Hides Batch & Expiry by default (can override anytime).',
    descriptionHi: 'बैच और एक्सपायरी डिफ़ॉल्ट रूप से बंद (सेटिंग्स से बदल सकते हैं)।',
    defaultBatchExpiry: false,
  },
  {
    id: 'electronics',
    labelEn: 'Electronics & Mobile',
    labelHi: 'इलेक्ट्रॉनिक्स और मोबाइल',
    descriptionEn: 'Hides Batch & Expiry by default for SKU & warranty items.',
    descriptionHi: 'SKU आइटम्स के लिए बैच और एक्सपायरी डिफ़ॉल्ट रूप से बंद।',
    defaultBatchExpiry: false,
  },
  {
    id: 'general',
    labelEn: 'General Store',
    labelHi: 'जनरल स्टोर',
    descriptionEn: 'Balanced store defaults; enable Batch & Expiry if needed.',
    descriptionHi: 'सामान्य स्टोर सेटअप; ज़रूरत हो तो बैच और एक्सपायरी चालू करें।',
    defaultBatchExpiry: false,
  },
];

export function getDefaultBatchExpiryForCategory(category: BusinessCategory): boolean {
  const found = BUSINESS_CATEGORIES.find((c) => c.id === category);
  return found ? found.defaultBatchExpiry : false;
}

const ALLOWED_LOGO_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_LOGO_BYTES = 1.5 * 1024 * 1024; // 1.5 MB

/**
 * Safely validates and resizes a raster logo image (PNG/JPEG/WebP only — blocks SVG XSS).
 */
export async function processLogoImageFile(file: File): Promise<string> {
  if (!ALLOWED_LOGO_TYPES.has(file.type)) {
    throw new Error('Please upload a PNG, JPG, or WebP image.');
  }
  if (file.size > MAX_LOGO_BYTES) {
    throw new Error('Logo file must be 1.5 MB or smaller.');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });

  // Re-encode on an offscreen canvas to sanitize metadata and keep IndexedDB lightweight
  return await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 256;
      const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const width = Math.max(1, Math.round(img.width * scale));
      const height = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable.'));
        return;
      }
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/png', 0.9));
    };
    img.onerror = () => reject(new Error('Invalid image file.'));
    img.src = rawDataUrl;
  });
}

export function isSafeLogoDataUrl(url?: string): boolean {
  if (!url) return false;
  return (
    url.startsWith('data:image/png;base64,') ||
    url.startsWith('data:image/jpeg;base64,') ||
    url.startsWith('data:image/webp;base64,') ||
    url.startsWith('https://')
  );
}
