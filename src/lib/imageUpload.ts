import type { AttachmentMimeType, RequestAttachmentImage } from '@/domain/types';
import {
  ALLOWED_ATTACHMENT_MIME_TYPES,
  MAX_ATTACHMENT_BYTES,
  requestAttachmentImageSchema,
} from '@/domain/validation';

const MAX_RAW_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB raw file limit
const TARGET_COMPRESSED_BYTES = 450 * 1024; // 450 KB comfortable headroom below 500 KB server cap
const MAX_DIMENSION_PX = 1440;

const ALLOWED_SET = new Set<string>(ALLOWED_ATTACHMENT_MIME_TYPES);

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function sanitizeFileName(name: string): string {
  const cleaned = name
    .replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return (cleaned || 'screenshot.jpg').slice(0, 120);
}

function estimateBase64Bytes(dataUrl: string): number {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) return 0;
  const b64 = dataUrl.slice(commaIdx + 1);
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = src;
  });
}

function replaceExtension(fileName: string, mime: AttachmentMimeType): string {
  const ext = mime === 'image/png' ? '.png' : mime === 'image/webp' ? '.webp' : '.jpg';
  const base = fileName.replace(/\.[a-z0-9]+$/i, '');
  return `${base}${ext}`.slice(0, 120);
}

/**
 * Validates, resizes (max 1440px longest edge), and compresses a user-selected
 * image into a crisp <= 500 KB JPEG/PNG/WebP data URI ready for request upload.
 */
export async function prepareRequestImageUpload(
  file: File,
  lang: 'en' | 'fr' = 'en'
): Promise<RequestAttachmentImage> {
  const fr = lang === 'fr';
  const rawMime = (file.type || '').toLowerCase();

  if (!ALLOWED_SET.has(rawMime)) {
    throw new Error(
      fr
        ? 'Format non pris en charge. Utilisez une image PNG, JPG ou WebP.'
        : 'Unsupported image format. Please choose a PNG, JPG, or WebP image.'
    );
  }

  if (file.size === 0) {
    throw new Error(
      fr ? 'Le fichier image est vide.' : 'The selected image file is empty.'
    );
  }

  if (file.size > MAX_RAW_UPLOAD_BYTES) {
    throw new Error(
      fr
        ? 'L’image dépasse la limite de 10 Mo. Choisissez un fichier plus léger.'
        : 'Image exceeds the 10 MB upload limit. Please pick a smaller file.'
    );
  }

  const safeName = sanitizeFileName(file.name);
  const rawDataUrl = await readFileAsDataUrl(file);

  // Fast path: already small enough in its original lossless/native format
  if (file.size <= TARGET_COMPRESSED_BYTES) {
    const candidate: RequestAttachmentImage = {
      fileName: safeName,
      mimeType: rawMime as AttachmentMimeType,
      sizeBytes: estimateBase64Bytes(rawDataUrl),
      dataUrl: rawDataUrl,
    };
    const parsed = requestAttachmentImageSchema.safeParse(candidate);
    if (parsed.success) {
      return parsed.data;
    }
    throw new Error(
      fr
        ? 'Le fichier ne semble pas être une image PNG, JPG ou WebP valide.'
        : 'This file does not appear to be a valid PNG, JPG, or WebP image.'
    );
  }

  // Compress & downscale via HTMLCanvasElement when available
  if (typeof document === 'undefined') {
    throw new Error(
      fr
        ? 'L’image est trop volumineuse (max. 500 Ko).'
        : 'Image is too large (max 500 KB).'
    );
  }

  const img = await loadImageElement(rawDataUrl);
  const naturalW = img.naturalWidth || img.width;
  const naturalH = img.naturalHeight || img.height;
  if (!naturalW || !naturalH) {
    throw new Error(
      fr
        ? 'Impossible de lire les dimensions de l’image.'
        : 'Could not read image dimensions.'
    );
  }

  const scale = Math.min(1, MAX_DIMENSION_PX / Math.max(naturalW, naturalH));
  let targetW = Math.max(1, Math.round(naturalW * scale));
  let targetH = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error(
      fr
        ? 'Impossible de compresser l’image dans ce navigateur.'
        : 'Could not compress image in this browser.'
    );
  }

  const qualities = [0.84, 0.72, 0.58, 0.45];
  let bestDataUrl: string | null = null;
  let bestMime: AttachmentMimeType = 'image/jpeg';

  for (let pass = 0; pass < 2; pass++) {
    canvas.width = targetW;
    canvas.height = targetH;
    ctx.clearRect(0, 0, targetW, targetH);
    // White background so transparent PNGs convert cleanly to JPEG
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    for (const q of qualities) {
      const webpUrl = canvas.toDataURL('image/webp', q);
      const isWebpSupported = webpUrl.startsWith('data:image/webp;base64,');
      const outUrl = isWebpSupported ? webpUrl : canvas.toDataURL('image/jpeg', q);
      const outMime: AttachmentMimeType = isWebpSupported
        ? 'image/webp'
        : 'image/jpeg';
      const bytes = estimateBase64Bytes(outUrl);
      bestDataUrl = outUrl;
      bestMime = outMime;
      if (bytes <= MAX_ATTACHMENT_BYTES) {
        const candidate: RequestAttachmentImage = {
          fileName: replaceExtension(safeName, outMime),
          mimeType: outMime,
          sizeBytes: bytes,
          dataUrl: outUrl,
        };
        const parsed = requestAttachmentImageSchema.safeParse(candidate);
        if (parsed.success) {
          return parsed.data;
        }
      }
    }

    // Second pass: shrink further (max 960px) for huge screenshots/photos
    targetW = Math.max(1, Math.round(targetW * 0.65));
    targetH = Math.max(1, Math.round(targetH * 0.65));
  }

  if (bestDataUrl && estimateBase64Bytes(bestDataUrl) <= MAX_ATTACHMENT_BYTES) {
    const parsed = requestAttachmentImageSchema.safeParse({
      fileName: replaceExtension(safeName, bestMime),
      mimeType: bestMime,
      sizeBytes: estimateBase64Bytes(bestDataUrl),
      dataUrl: bestDataUrl,
    });
    if (parsed.success) return parsed.data;
  }

  throw new Error(
    fr
      ? 'L’image reste trop volumineuse après compression (max. 500 Ko). Essayez une image plus petite.'
      : 'Image is still too large after compression (max 500 KB). Please try a smaller image.'
  );
}
