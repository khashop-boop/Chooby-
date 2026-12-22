export const ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const CODE_PATTERN = /^[a-zA-Z0-9_\- ]+$/;
export const DATE_PATTERN = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
export const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
export const CURRENCY_CODE_PATTERN = /^[A-Z]{3}$/;

export const LIMITS = {
  businessName: 120,
  tagline: 180,
  email: 160,
  phone: 60,
  address: 400,
  website: 200,
  code: 40,
  fullName: 160,
  productName: 200,
  paymentMethod: 60,
  reference: 120,
  notes: 2000,
  shortNotes: 1000,
  trackingCarrier: 100,
  trackingNumber: 120,
  trackingUrl: 500,
  footer: 500,
  imageUrl: 28000,
  title: 160,
  vendor: 120,
  location: 160,
  trackingNote: 500,
  summary: 500,
  categoryName: 80,
  categoryDescription: 300,
} as const;

export function sanitizeImageUrl(raw: string | undefined | null): string {
  const value = (raw ?? '').trim();
  if (!value) return '';
  if (value.length > LIMITS.imageUrl) return '';
  if (
    value.startsWith('https://') ||
    value.startsWith('http://') ||
    value.startsWith('/src/assets/images/') ||
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)
  ) {
    return value;
  }
  return '';
}

export function sanitizeHttpUrl(raw: string | undefined | null): string {
  const value = (raw ?? '').trim();
  if (!value) return '';
  if (value.length > LIMITS.trackingUrl) return '';
  if (value.startsWith('https://') || value.startsWith('http://')) {
    return value;
  }
  return '';
}

export function isValidImageInput(raw: string): boolean {
  const value = raw.trim();
  if (!value) return true;
  if (value.length > LIMITS.imageUrl) return false;
  return (
    value.startsWith('https://') ||
    value.startsWith('http://') ||
    value.startsWith('/src/assets/images/') ||
    /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(value)
  );
}

export function clampStr(raw: string | undefined | null, maxLen: number): string {
  return (raw ?? '').trim().slice(0, maxLen);
}

export function cleanCode(raw: string, fallback: string): string {
  const stripped = raw.replace(/[^a-zA-Z0-9_\- ]/g, '').trim().slice(0, LIMITS.code);
  return stripped || fallback;
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function ensureValidDate(raw: string | undefined): string {
  if (raw && DATE_PATTERN.test(raw)) return raw;
  return todayISO();
}

export function generateDocId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_-]/g, '');
  return `${safePrefix}_${Date.now().toString(36)}_${rand}`.slice(0, 120);
}

/**
 * Formats a user-typed money string with thousand-separator commas while
 * keeping optional decimal digits (max 2) intact during typing.
 */
export function formatAmountInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9.]/g, '');
  if (!cleaned) return '';

  const firstDot = cleaned.indexOf('.');
  let intPart = firstDot === -1 ? cleaned : cleaned.slice(0, firstDot);
  const decPart =
    firstDot === -1
      ? null
      : cleaned
          .slice(firstDot + 1)
          .replace(/\./g, '')
          .slice(0, 2);

  intPart = intPart.replace(/^0+(?=\d)/, '');
  if (!intPart && decPart !== null) intPart = '0';

  const withCommas = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decPart !== null ? `${withCommas}.${decPart}` : withCommas;
}

/**
 * Parses a comma-formatted money input string into a finite number (NaN if empty/invalid).
 */
export function parseAmountInput(raw: string): number {
  const cleaned = raw.replace(/,/g, '').trim();
  if (!cleaned) return NaN;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) ? parsed : NaN;
}

/**
 * Compresses an uploaded image file on the client into a compact JPEG data URL
 * strictly under 24,000 characters so Firestore documents stay lightweight.
 */
export async function compressImageToDataUrl(file: File, maxDimension = 180): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (PNG, JPG, or WebP).');
  }
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not read the selected image.'));
      el.src = objectUrl;
    });

    const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is unavailable in this browser.');

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    for (const quality of [0.76, 0.62, 0.48, 0.35]) {
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      if (dataUrl.length <= LIMITS.imageUrl - 500) {
        return dataUrl;
      }
    }

    // Fallback smaller resize if image is highly detailed
    const smallCanvas = document.createElement('canvas');
    const s = Math.min(1, 112 / Math.max(img.width, img.height));
    smallCanvas.width = Math.max(1, Math.round(img.width * s));
    smallCanvas.height = Math.max(1, Math.round(img.height * s));
    const sCtx = smallCanvas.getContext('2d');
    if (!sCtx) throw new Error('Canvas resize failed.');
    sCtx.fillStyle = '#FFFFFF';
    sCtx.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
    sCtx.drawImage(img, 0, 0, smallCanvas.width, smallCanvas.height);
    const tiny = smallCanvas.toDataURL('image/jpeg', 0.55);
    if (tiny.length <= LIMITS.imageUrl) {
      return tiny;
    }
    throw new Error('Image is still too large. Try a smaller photo or paste an HTTPS image link.');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
