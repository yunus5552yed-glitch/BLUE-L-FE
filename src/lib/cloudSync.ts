import { createInitialDashboardState, DEFAULT_CLOUD_URL } from './seedData';
import { DashboardState, SiteId } from './types';

const CLOUD_URL_STORAGE_KEY = 'bluelife_primeofis_cloud_url_v2';

export function validateCloudUrl(url: string): { valid: boolean; normalized: string; error?: string } {
  const trimmed = url.trim();
  if (!trimmed) {
    return { valid: false, normalized: '', error: 'Bulut URL alanı boş olamaz.' };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') {
      return {
        valid: false,
        normalized: trimmed,
        error: 'Güvenlik gereği yalnızca HTTPS adresleri kabul edilir.',
      };
    }
    return { valid: true, normalized: parsed.href };
  } catch {
    return { valid: false, normalized: trimmed, error: 'Geçerli bir URL girin.' };
  }
}

export function isSafeHttpUrl(url?: string): boolean {
  if (!url) return false;
  if (url.startsWith('/') || url.startsWith('blob:') || url.startsWith('data:image/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function loadCloudUrl(): string {
  try {
    const saved = localStorage.getItem(CLOUD_URL_STORAGE_KEY);
    if (saved) {
      const check = validateCloudUrl(saved);
      if (check.valid) return check.normalized;
    }
  } catch {
    // ignore
  }
  return DEFAULT_CLOUD_URL;
}

export function saveCloudUrl(url: string): string {
  const check = validateCloudUrl(url);
  if (!check.valid) {
    throw new Error(check.error || 'Geçersiz bulut adresi.');
  }
  try {
    localStorage.setItem(CLOUD_URL_STORAGE_KEY, check.normalized);
  } catch {
    // ignore
  }
  return check.normalized;
}

export function resetCloudUrl(): string {
  try {
    localStorage.setItem(CLOUD_URL_STORAGE_KEY, DEFAULT_CLOUD_URL);
  } catch {
    // ignore
  }
  return DEFAULT_CLOUD_URL;
}

function mergeCloudPayload(raw: unknown): DashboardState | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const candidate =
    obj.data && typeof obj.data === 'object' ? (obj.data as Record<string, unknown>) : obj;

  const fallback = createInitialDashboardState();

  const hasKnownArrays =
    Array.isArray(candidate.tradeGroups) ||
    Array.isArray(candidate.matrixRows) ||
    Array.isArray(candidate.concreteItems) ||
    Array.isArray(candidate.rebarItems) ||
    Array.isArray(candidate.siteNotes);

  if (!hasKnownArrays) return null;

  return {
    schemaVersion: '2.0.0',
    appName: typeof candidate.appName === 'string' ? candidate.appName : fallback.appName,
    updatedAt:
      typeof candidate.updatedAt === 'string' ? candidate.updatedAt : new Date().toISOString(),
    tradeGroups:
      Array.isArray(candidate.tradeGroups) && candidate.tradeGroups.length > 0
        ? (candidate.tradeGroups as DashboardState['tradeGroups'])
        : fallback.tradeGroups,
    matrixRows:
      Array.isArray(candidate.matrixRows) && candidate.matrixRows.length > 0
        ? (candidate.matrixRows as DashboardState['matrixRows'])
        : fallback.matrixRows,
    concreteItems: Array.isArray(candidate.concreteItems)
      ? (candidate.concreteItems as DashboardState['concreteItems'])
      : fallback.concreteItems,
    rebarItems: Array.isArray(candidate.rebarItems)
      ? (candidate.rebarItems as DashboardState['rebarItems'])
      : fallback.rebarItems,
    boqItems: Array.isArray(candidate.boqItems)
      ? (candidate.boqItems as DashboardState['boqItems'])
      : fallback.boqItems,
    siteNotes: Array.isArray(candidate.siteNotes)
      ? (candidate.siteNotes as DashboardState['siteNotes'])
      : fallback.siteNotes,
    roughInTemplates:
      Array.isArray(candidate.roughInTemplates) && candidate.roughInTemplates.length > 0
        ? (candidate.roughInTemplates as DashboardState['roughInTemplates'])
        : fallback.roughInTemplates,
    scheduleItems:
      Array.isArray(candidate.scheduleItems) && candidate.scheduleItems.length > 0
        ? (candidate.scheduleItems as DashboardState['scheduleItems'])
        : fallback.scheduleItems,
  };
}

export async function pullFromCloud(
  cloudUrl: string
): Promise<{ state: DashboardState | null; rawMessage?: string }> {
  const separator = cloudUrl.includes('?') ? '&' : '?';
  const endpoint = `${cloudUrl}${separator}action=pull`;

  const res = await fetch(endpoint, {
    method: 'GET',
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`Bulut verisi çekilemedi (HTTP ${res.status}).`);
  }

  const text = await res.text();
  if (!text.trim()) {
    return { state: null, rawMessage: 'Bulutta henüz kayıtlı veri yok; varsayılan şablon kullanılıyor.' };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { state: null, rawMessage: 'Bulut yanıtı JSON formatında değil; yerel kayıt korunuyor.' };
  }

  const merged = mergeCloudPayload(parsed);
  return { state: merged };
}

export async function pushToCloud(cloudUrl: string, state: DashboardState): Promise<void> {
  const res = await fetch(cloudUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'text/plain;charset=utf-8',
    },
    body: JSON.stringify({ data: state }),
  });

  if (!res.ok) {
    throw new Error(`Bulut kaydı başarısız (HTTP ${res.status}).`);
  }
}

export async function compressImageToJpeg(
  file: File,
  maxDimension = 1400,
  quality = 0.82
): Promise<{ dataUrl: string; bytes: Uint8Array; fileName: string }> {
  const imageBitmapOrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Görsel dosyası tarayıcıda açılamadı.'));
    };
    img.src = objectUrl;
  });

  let targetW = imageBitmapOrImg.naturalWidth || imageBitmapOrImg.width;
  let targetH = imageBitmapOrImg.naturalHeight || imageBitmapOrImg.height;
  if (targetW > maxDimension || targetH > maxDimension) {
    if (targetW >= targetH) {
      targetH = Math.round((targetH * maxDimension) / targetW);
      targetW = maxDimension;
    } else {
      targetW = Math.round((targetW * maxDimension) / targetH);
      targetH = maxDimension;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, targetW);
  canvas.height = Math.max(1, targetH);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Tarayıcı görsel sıkıştırma bağlamı oluşturulamadı.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(imageBitmapOrImg, 0, 0, canvas.width, canvas.height);

  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  const base64 = dataUrl.split(',')[1] || '';
  const binaryStr = atob(base64);
  const bytes = new Uint8Array(binaryStr.length);
  for (let i = 0; i < binaryStr.length; i++) {
    bytes[i] = binaryStr.charCodeAt(i);
  }

  const baseName = file.name.replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '_') || 'santiye_foto';
  const fileName = `${baseName}_${Date.now().toString(36)}.jpg`;

  return { dataUrl, bytes, fileName };
}

export interface UploadedDrivePhotoResult {
  uploadedToDrive: boolean;
  thumbUrl?: string;
  viewUrl?: string;
  errorMessage?: string;
}

export async function uploadPhotoToCloud(
  cloudUrl: string,
  params: {
    site: SiteId;
    date: string;
    fileName: string;
    dataUrl: string;
  }
): Promise<UploadedDrivePhotoResult> {
  try {
    const res = await fetch(cloudUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action: 'uploadPhoto',
        site: params.site,
        date: params.date,
        fileName: params.fileName,
        mimeType: 'image/jpeg',
        dataUrl: params.dataUrl,
      }),
    });

    if (!res.ok) {
      return {
        uploadedToDrive: false,
        errorMessage: `Drive yükleme yanıtı başarısız (HTTP ${res.status}). Fotoğraf yerelde saklandı.`,
      };
    }

    const text = await res.text();
    const parsed = JSON.parse(text) as Record<string, unknown>;
    const rawThumb =
      typeof parsed.thumbUrl === 'string'
        ? parsed.thumbUrl
        : typeof parsed.thumbnailUrl === 'string'
        ? parsed.thumbnailUrl
        : typeof parsed.url === 'string'
        ? parsed.url
        : undefined;
    const rawView =
      typeof parsed.viewUrl === 'string'
        ? parsed.viewUrl
        : typeof parsed.fileUrl === 'string'
        ? parsed.fileUrl
        : rawThumb;

    const thumbUrl = rawThumb && isSafeHttpUrl(rawThumb) ? rawThumb : undefined;
    const viewUrl = rawView && isSafeHttpUrl(rawView) ? rawView : undefined;

    if (thumbUrl || viewUrl) {
      return {
        uploadedToDrive: true,
        thumbUrl: thumbUrl || viewUrl,
        viewUrl: viewUrl || thumbUrl,
      };
    }

    return {
      uploadedToDrive: false,
      errorMessage: 'Drive yanıtında önizleme adresi dönmedi; fotoğraf yerelde saklandı.',
    };
  } catch {
    return {
      uploadedToDrive: false,
      errorMessage: 'Bulut fotoğraf bağlantısına ulaşılamadı; fotoğraf yerelde saklandı.',
    };
  }
}
