import { getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { DriveArchiveFile, SITE_MAP, SiteId } from './types';

export const DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'];
export const DRIVE_ROOT_FOLDER_NAME = 'BLUE LİFE ŞANTİYE ARŞİVİ';
export const DRIVE_ZIP_FOLDER_NAME = 'Aylık ZIP Yedekleri';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
DRIVE_SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({ prompt: 'select_account' });

// Strict in-memory token cache (never persisted to localStorage or sessionStorage)
let isSigningIn = false;
let cachedAccessToken: string | null = null;

// In-memory folder cache to avoid duplicate folders & redundant lookups
const folderIdCache = new Map<string, string>();
const inflightFolderLookups = new Map<string, Promise<{ id: string; webViewLink?: string }>>();
const folderWebLinkCache = new Map<string, string>();

export class DriveAuthExpiredError extends Error {
  constructor(message = 'Google Drive oturum süresi doldu. Lütfen yeniden giriş yapın.') {
    super(message);
    this.name = 'DriveAuthExpiredError';
  }
}

export function clearDriveSessionCache(): void {
  cachedAccessToken = null;
  folderIdCache.clear();
  inflightFolderLookups.clear();
  folderWebLinkCache.clear();
}

export function initDriveAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        clearDriveSessionCache();
        onAuthFailure?.();
      }
    } else {
      clearDriveSessionCache();
      onAuthFailure?.();
    }
  });
}

export async function signInWithGoogleDrive(): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Google Drive erişim belirteci alınamadı.');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
}

export function getDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export async function signOutGoogleDrive(): Promise<void> {
  await auth.signOut();
  clearDriveSessionCache();
}

function escapeDriveQueryValue(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function truncateAppProp(val: string | undefined, maxChars = 64): string {
  if (!val) return '';
  const cleaned = val.replace(/\s+/g, ' ').trim();
  return cleaned.length <= maxChars ? cleaned : cleaned.slice(0, maxChars);
}

function slugifyAscii(input: string, maxLen = 26): string {
  const trMap: Record<string, string> = {
    ç: 'c',
    Ç: 'C',
    ğ: 'g',
    Ğ: 'G',
    ı: 'i',
    İ: 'I',
    ö: 'o',
    Ö: 'O',
    ş: 's',
    Ş: 'S',
    ü: 'u',
    Ü: 'U',
  };
  const replaced = input
    .split('')
    .map((ch) => trMap[ch] ?? ch)
    .join('')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return (replaced || 'Saha').slice(0, maxLen);
}

export function sanitizeFolderSegment(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim() || 'Genel';
}

export function getSiteFolderLabel(site: SiteId): string {
  const meta = SITE_MAP[site];
  return `${meta.label} (${meta.tag})`;
}

export function buildStandardPhotoFileName(
  site: SiteId,
  date: string,
  tradeOrUnit: string
): string {
  const tag = SITE_MAP[site].tag.replace('#', '');
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : new Date().toISOString().slice(0, 10);
  const tradeSlug = slugifyAscii(tradeOrUnit || 'Genel', 24);
  const now = new Date();
  const timePart = [
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');
  const rand = Math.random().toString(36).slice(2, 5);
  return `${tag}_${safeDate}_${tradeSlug}_${timePart}_${rand}.jpg`;
}

async function driveFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(url, { ...init, headers });
  if (res.status === 401) {
    clearDriveSessionCache();
    throw new DriveAuthExpiredError();
  }
  return res;
}

async function findOrCreateFolder(
  token: string,
  folderName: string,
  parentId?: string
): Promise<{ id: string; webViewLink?: string }> {
  const cleanName = sanitizeFolderSegment(folderName);
  const cacheKey = `${parentId || 'root'}::${cleanName}`;

  const cachedId = folderIdCache.get(cacheKey);
  if (cachedId) {
    return { id: cachedId, webViewLink: folderWebLinkCache.get(cachedId) };
  }

  const inflight = inflightFolderLookups.get(cacheKey);
  if (inflight) {
    return inflight;
  }

  const task = (async () => {
    const parentQuery = parentId ? `'${escapeDriveQueryValue(parentId)}' in parents` : `'root' in parents`;
    const q = `mimeType = 'application/vnd.google-apps.folder' and name = '${escapeDriveQueryValue(cleanName)}' and ${parentQuery} and trashed = false`;
    const listUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name,webViewLink)&pageSize=5`;

    const listRes = await driveFetch(listUrl, token);
    if (!listRes.ok) {
      throw new Error(`Drive klasörü sorgulanamadı (HTTP ${listRes.status}).`);
    }
    const listJson = (await listRes.json()) as {
      files?: Array<{ id: string; name: string; webViewLink?: string }>;
    };

    if (listJson.files && listJson.files.length > 0) {
      const existing = listJson.files[0];
      folderIdCache.set(cacheKey, existing.id);
      if (existing.webViewLink) folderWebLinkCache.set(existing.id, existing.webViewLink);
      return { id: existing.id, webViewLink: existing.webViewLink };
    }

    const bodyPayload: Record<string, unknown> = {
      name: cleanName,
      mimeType: 'application/vnd.google-apps.folder',
      appProperties: { app: 'bluelife-santiye', kind: 'folder' },
    };
    if (parentId) {
      bodyPayload.parents = [parentId];
    }

    const createRes = await driveFetch(
      'https://www.googleapis.com/drive/v3/files?fields=id,name,webViewLink',
      token,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(bodyPayload),
      }
    );

    if (!createRes.ok) {
      throw new Error(`Drive klasörü oluşturulamadı (HTTP ${createRes.status}).`);
    }
    const created = (await createRes.json()) as { id: string; webViewLink?: string };
    folderIdCache.set(cacheKey, created.id);
    if (created.webViewLink) folderWebLinkCache.set(created.id, created.webViewLink);
    return { id: created.id, webViewLink: created.webViewLink };
  })();

  inflightFolderLookups.set(cacheKey, task);
  try {
    return await task;
  } finally {
    inflightFolderLookups.delete(cacheKey);
  }
}

export async function ensureArchiveRootFolder(
  token: string
): Promise<{ id: string; webViewLink?: string }> {
  return findOrCreateFolder(token, DRIVE_ROOT_FOLDER_NAME);
}

export async function ensureFolderPath(
  token: string,
  segments: string[]
): Promise<{ folderId: string; folderPath: string; webViewLink?: string }> {
  let currentParentId: string | undefined = undefined;
  let lastLink: string | undefined = undefined;
  const cleanedSegments: string[] = [];

  for (const seg of segments) {
    const clean = sanitizeFolderSegment(seg);
    cleanedSegments.push(clean);
    const folder = await findOrCreateFolder(token, clean, currentParentId);
    currentParentId = folder.id;
    lastLink = folder.webViewLink;
  }

  return {
    folderId: currentParentId!,
    folderPath: cleanedSegments.join(' / '),
    webViewLink: lastLink,
  };
}

function parseDriveFileResponse(raw: Record<string, unknown>): DriveArchiveFile {
  const props = (raw.appProperties || {}) as Record<string, string>;
  const siteCandidate = props.site as SiteId | undefined;
  const validSite: SiteId | undefined =
    siteCandidate && siteCandidate in SITE_MAP ? siteCandidate : undefined;

  return {
    id: String(raw.id || ''),
    name: String(raw.name || 'dosya'),
    mimeType: String(raw.mimeType || 'application/octet-stream'),
    sizeBytes: Number(raw.size || 0),
    createdTime: String(raw.createdTime || new Date().toISOString()),
    webViewLink: typeof raw.webViewLink === 'string' ? raw.webViewLink : undefined,
    thumbnailLink: typeof raw.thumbnailLink === 'string' ? raw.thumbnailLink : undefined,
    folderPath: props.folderPath || undefined,
    site: validSite,
    tradeOrUnit: props.tradeOrUnit || undefined,
    date: props.date || undefined,
    caption: typeof raw.description === 'string' && raw.description.trim() ? raw.description.trim() : undefined,
    kind: props.kind === 'zip' || String(raw.mimeType) === 'application/zip' ? 'zip' : 'photo',
  };
}

async function uploadMultipartOrResumable(
  token: string,
  metadata: Record<string, unknown>,
  bytes: Uint8Array,
  mimeType: string
): Promise<DriveArchiveFile> {
  const fields = 'id,name,mimeType,size,createdTime,webViewLink,thumbnailLink,description,appProperties';

  // Use resumable upload for larger files (> 4 MB) such as big monthly ZIP archives
  if (bytes.byteLength > 4 * 1024 * 1024) {
    const initRes = await driveFetch(
      `https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=${encodeURIComponent(fields)}`,
      token,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=UTF-8',
          'X-Upload-Content-Type': mimeType,
          'X-Upload-Content-Length': String(bytes.byteLength),
        },
        body: JSON.stringify(metadata),
      }
    );

    if (!initRes.ok) {
      throw new Error(`Drive yükleme oturumu başlatılamadı (HTTP ${initRes.status}).`);
    }

    const uploadUrl = initRes.headers.get('Location');
    if (!uploadUrl) {
      throw new Error('Drive yükleme adresi alınamadı.');
    }

    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const putRes = await fetch(uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Type': mimeType,
      },
      body: new Blob([copy], { type: mimeType }),
    });

    if (putRes.status === 401) {
      clearDriveSessionCache();
      throw new DriveAuthExpiredError();
    }
    if (!putRes.ok) {
      throw new Error(`Drive dosya aktarımı başarısız (HTTP ${putRes.status}).`);
    }
    const json = (await putRes.json()) as Record<string, unknown>;
    return parseDriveFileResponse(json);
  }

  // Standard multipart upload for compressed site JPEGs and small/medium ZIPs
  const boundary = `bluelife_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const encoder = new TextEncoder();
  const part1 = encoder.encode(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
      `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`
  );
  const part3 = encoder.encode(`\r\n--${boundary}--`);

  const combined = new Uint8Array(part1.byteLength + bytes.byteLength + part3.byteLength);
  combined.set(part1, 0);
  combined.set(bytes, part1.byteLength);
  combined.set(part3, part1.byteLength + bytes.byteLength);

  const res = await driveFetch(
    `https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=${encodeURIComponent(fields)}`,
    token,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: new Blob([combined], { type: `multipart/related; boundary=${boundary}` }),
    }
  );

  if (!res.ok) {
    throw new Error(`Drive yüklemesi başarısız (HTTP ${res.status}).`);
  }
  const json = (await res.json()) as Record<string, unknown>;
  return parseDriveFileResponse(json);
}

export async function uploadPhotoToGoogleDrive(
  token: string,
  params: {
    site: SiteId;
    date: string;
    tradeOrUnit: string;
    fileName?: string;
    caption?: string;
    bytes: Uint8Array;
  }
): Promise<DriveArchiveFile> {
  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(params.date)
    ? params.date
    : new Date().toISOString().slice(0, 10);
  const yearMonth = safeDate.slice(0, 7);
  const siteFolder = getSiteFolderLabel(params.site);
  const subFolder = sanitizeFolderSegment(params.tradeOrUnit || 'Genel Saha');

  const { folderId, folderPath } = await ensureFolderPath(token, [
    DRIVE_ROOT_FOLDER_NAME,
    siteFolder,
    yearMonth,
    subFolder,
  ]);

  const fileName =
    params.fileName && params.fileName.toLowerCase().endsWith('.jpg')
      ? params.fileName
      : buildStandardPhotoFileName(params.site, safeDate, subFolder);

  const metadata: Record<string, unknown> = {
    name: fileName,
    parents: [folderId],
    description: params.caption?.trim() || `${siteFolder} · ${subFolder} · ${safeDate}`,
    appProperties: {
      app: 'bluelife-santiye',
      kind: 'photo',
      site: params.site,
      date: safeDate,
      tradeOrUnit: truncateAppProp(subFolder, 56),
      folderPath: truncateAppProp(`${siteFolder} / ${yearMonth} / ${subFolder}`, 78),
    },
  };

  return uploadMultipartOrResumable(token, metadata, params.bytes, 'image/jpeg');
}

export async function uploadZipToGoogleDrive(
  token: string,
  params: {
    fileName: string;
    bytes: Uint8Array;
    sha256: string;
    summaryText: string;
  }
): Promise<DriveArchiveFile> {
  const today = new Date().toISOString().slice(0, 10);
  const yearMonth = today.slice(0, 7);

  const { folderId } = await ensureFolderPath(token, [
    DRIVE_ROOT_FOLDER_NAME,
    DRIVE_ZIP_FOLDER_NAME,
    yearMonth,
  ]);

  const metadata: Record<string, unknown> = {
    name: params.fileName,
    parents: [folderId],
    description: `${params.summaryText} | SHA-256: ${params.sha256}`,
    appProperties: {
      app: 'bluelife-santiye',
      kind: 'zip',
      date: today,
      folderPath: truncateAppProp(`${DRIVE_ZIP_FOLDER_NAME} / ${yearMonth}`, 78),
    },
  };

  return uploadMultipartOrResumable(token, metadata, params.bytes, 'application/zip');
}

export async function listDriveArchiveFiles(token: string): Promise<{
  rootFolderUrl?: string;
  photos: DriveArchiveFile[];
  zips: DriveArchiveFile[];
}> {
  const root = await ensureArchiveRootFolder(token);
  const q = `appProperties has { key='app' and value='bluelife-santiye' } and mimeType != 'application/vnd.google-apps.folder' and trashed = false`;
  const fields =
    'files(id,name,mimeType,size,createdTime,webViewLink,thumbnailLink,description,appProperties)';
  const url = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&orderBy=createdTime%20desc&pageSize=200&fields=${encodeURIComponent(fields)}`;

  const res = await driveFetch(url, token);
  if (!res.ok) {
    throw new Error(`Drive arşivi listelenemedi (HTTP ${res.status}).`);
  }

  const json = (await res.json()) as { files?: Array<Record<string, unknown>> };
  const all = (json.files || []).map(parseDriveFileResponse);
  const photos = all.filter((f) => f.kind === 'photo');
  const zips = all.filter((f) => f.kind === 'zip');

  return {
    rootFolderUrl: root.webViewLink,
    photos,
    zips,
  };
}

export async function fetchDrivePhotoObjectUrl(token: string, fileId: string): Promise<string> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`,
    token
  );
  if (!res.ok) {
    throw new Error(`Fotoğraf yüklenemedi (HTTP ${res.status}).`);
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}

export async function deleteDriveArchiveFile(token: string, fileId: string): Promise<void> {
  const res = await driveFetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}`,
    token,
    { method: 'DELETE' }
  );
  if (!res.ok && res.status !== 204 && res.status !== 404) {
    throw new Error(`Dosya Drive'dan silinemedi (HTTP ${res.status}).`);
  }
}
