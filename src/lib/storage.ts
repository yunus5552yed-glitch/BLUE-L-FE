import {
  applyElektrikSuOnlyMatrixUpdate,
  applyPrimeAlciStatusUpdate,
  applyPrimeCatiYalitimUpdate,
  applyPrimeElektrikUpdate,
  applyPrimeKabaSivaUpdate,
  applyPrimeMatrixCsvSyncUpdate,
  applyPrimeSefChecksUpdate,
  applyPrimeSihhiUpdate,
  applyPrimeSiteOrderSixStepsUpdate,
  applyPrimeSuSihhiMergeAndImalatTitlesUpdate,
  applyPrimeTradeOrderUpdate,
  applySihhiIadeAndAydinlikDirsekNoteUpdate,
  BUNDLED_SAMPLE_PHOTO_FALLBACK_URL,
  BUNDLED_SAMPLE_PHOTO_URL,
  createInitialDashboardState,
  ensureRoughInTemplates,
  ensureScheduleItems,
  ensureSiteWorkTrackingRows,
} from './seedData';
import { DashboardState, PhotoAttachment } from './types';

const STORAGE_KEY = 'bluelife_primeofis_dashboard_state_v2';
const PRIME_ALCI_LOCAL_MIGRATION_KEY = 'bluelife_prime_alci_update_20261215';
const PRIME_KABA_LOCAL_MIGRATION_KEY = 'bluelife_prime_kaba_update_20261215';
const PRIME_SIHHI_LOCAL_MIGRATION_KEY = 'bluelife_prime_sihhi_update_20261215';
const PRIME_ELEKTRIK_LOCAL_MIGRATION_KEY = 'bluelife_prime_elektrik_update_20261215';
const PRIME_SEF_LOCAL_MIGRATION_KEY = 'bluelife_prime_sef_checks_20261215';
const PRIME_ORDER_LOCAL_MIGRATION_KEY = 'bluelife_prime_trade_order_20261215';
const PRIME_CATI_YALITIM_LOCAL_MIGRATION_KEY = 'bluelife_prime_cati_yalitim_20261215';
const PRIME_SU_SIHHI_IMALAT_LOCAL_MIGRATION_KEY = 'bluelife_prime_su_sihhi_imalat_20261215';
const PRIME_SIX_STEP_ORDER_LOCAL_MIGRATION_KEY = 'bluelife_prime_six_step_order_20261215';
const SIHHI_IADE_AYDINLIK_DIRSEK_LOCAL_KEY = 'bluelife_sihhi_iade_aydinlik_dirsek_20261215';
const PRIME_MATRIX_CSV_SYNC_LOCAL_KEY = 'bluelife_prime_matrix_csv_20261216';
const ELEKTRIK_SU_ONLY_MATRIX_LOCAL_KEY = 'bluelife_elektrik_su_only_matrix_20261216';
const IDB_NAME = 'bluelife_primeofis_photo_store_v2';
const IDB_STORE = 'photo_blobs';
const IDB_VERSION = 1;

interface StoredPhotoBinary {
  id: string;
  mimeType: string;
  bytes: Uint8Array;
}

const memoryPhotoStore = new Map<string, StoredPhotoBinary>();

function openPhotoDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(IDB_NAME, IDB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function savePhotoBinary(
  photoId: string,
  bytes: Uint8Array,
  mimeType = 'image/jpeg'
): Promise<void> {
  memoryPhotoStore.set(photoId, { id: photoId, mimeType, bytes });
  const db = await openPhotoDb();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      tx.objectStore(IDB_STORE).put({ id: photoId, mimeType, bytes: copy.buffer });
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function readPhotoBinary(photoId: string): Promise<StoredPhotoBinary | null> {
  const cached = memoryPhotoStore.get(photoId);
  if (cached) return cached;

  const db = await openPhotoDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(photoId);
      req.onsuccess = () => {
        db.close();
        const res = req.result as { id: string; mimeType: string; bytes: ArrayBuffer } | undefined;
        if (!res?.bytes) {
          resolve(null);
          return;
        }
        const entry: StoredPhotoBinary = {
          id: res.id,
          mimeType: res.mimeType || 'image/jpeg',
          bytes: new Uint8Array(res.bytes),
        };
        memoryPhotoStore.set(photoId, entry);
        resolve(entry);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function clearAllPhotoBinaries(): Promise<void> {
  memoryPhotoStore.clear();
  const db = await openPhotoDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).clear();
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

let cachedBundledBytes: Uint8Array | null = null;

export async function fetchBundledSampleJpegBytes(): Promise<Uint8Array> {
  if (cachedBundledBytes) return cachedBundledBytes;
  for (const url of [BUNDLED_SAMPLE_PHOTO_URL, BUNDLED_SAMPLE_PHOTO_FALLBACK_URL]) {
    try {
      const res = await fetch(url);
      if (!res.ok) continue;
      const bytes = new Uint8Array(await res.arrayBuffer());
      if (bytes.byteLength > 100) {
        cachedBundledBytes = bytes;
        return bytes;
      }
    } catch {
      // try fallback
    }
  }
  throw new Error('Pakete dahil örnek JPEG dosyası okunamadı.');
}

export async function loadAttachmentBytes(
  photo: PhotoAttachment
): Promise<{ bytes: Uint8Array; mimeType: string } | null> {
  if (photo.localId) {
    const stored = await readPhotoBinary(photo.localId);
    if (stored && stored.bytes.byteLength > 0) {
      return { bytes: stored.bytes, mimeType: stored.mimeType };
    }
  }
  const byId = await readPhotoBinary(photo.id);
  if (byId && byId.bytes.byteLength > 0) {
    return { bytes: byId.bytes, mimeType: byId.mimeType };
  }
  if (photo.source === 'bundled') {
    const bytes = await fetchBundledSampleJpegBytes();
    return { bytes, mimeType: 'image/jpeg' };
  }
  return null;
}

export function loadLocalDashboardState(): DashboardState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(PRIME_ALCI_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(PRIME_KABA_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(PRIME_SIHHI_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(PRIME_ELEKTRIK_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(PRIME_SEF_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(PRIME_ORDER_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(PRIME_CATI_YALITIM_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(PRIME_SU_SIHHI_IMALAT_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(PRIME_SIX_STEP_ORDER_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(SIHHI_IADE_AYDINLIK_DIRSEK_LOCAL_KEY, '1');
      localStorage.setItem(PRIME_MATRIX_CSV_SYNC_LOCAL_KEY, '1');
      localStorage.setItem(ELEKTRIK_SU_ONLY_MATRIX_LOCAL_KEY, '1');
      return createInitialDashboardState();
    }
    const parsed = JSON.parse(raw) as Partial<DashboardState>;
    if (
      !parsed ||
      parsed.schemaVersion !== '2.0.0' ||
      !Array.isArray(parsed.matrixRows) ||
      parsed.matrixRows.length === 0 ||
      !Array.isArray(parsed.tradeGroups)
    ) {
      localStorage.setItem(PRIME_ALCI_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(PRIME_KABA_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(PRIME_SIHHI_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(PRIME_ELEKTRIK_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(PRIME_SEF_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(PRIME_ORDER_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(PRIME_CATI_YALITIM_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(PRIME_SU_SIHHI_IMALAT_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(PRIME_SIX_STEP_ORDER_LOCAL_MIGRATION_KEY, '1');
      localStorage.setItem(SIHHI_IADE_AYDINLIK_DIRSEK_LOCAL_KEY, '1');
      localStorage.setItem(PRIME_MATRIX_CSV_SYNC_LOCAL_KEY, '1');
      localStorage.setItem(ELEKTRIK_SU_ONLY_MATRIX_LOCAL_KEY, '1');
      return createInitialDashboardState();
    }
    let loaded = parsed as DashboardState;
    let migrated = false;
    if (localStorage.getItem(PRIME_ALCI_LOCAL_MIGRATION_KEY) !== '1') {
      loaded = applyPrimeAlciStatusUpdate(loaded);
      localStorage.setItem(PRIME_ALCI_LOCAL_MIGRATION_KEY, '1');
      migrated = true;
    }
    if (localStorage.getItem(PRIME_KABA_LOCAL_MIGRATION_KEY) !== '1') {
      loaded = applyPrimeKabaSivaUpdate(loaded);
      localStorage.setItem(PRIME_KABA_LOCAL_MIGRATION_KEY, '1');
      migrated = true;
    }
    if (localStorage.getItem(PRIME_SIHHI_LOCAL_MIGRATION_KEY) !== '1') {
      loaded = applyPrimeSihhiUpdate(loaded);
      localStorage.setItem(PRIME_SIHHI_LOCAL_MIGRATION_KEY, '1');
      migrated = true;
    }
    if (localStorage.getItem(PRIME_ELEKTRIK_LOCAL_MIGRATION_KEY) !== '1') {
      loaded = applyPrimeElektrikUpdate(loaded);
      localStorage.setItem(PRIME_ELEKTRIK_LOCAL_MIGRATION_KEY, '1');
      migrated = true;
    }
    if (localStorage.getItem(PRIME_SEF_LOCAL_MIGRATION_KEY) !== '1') {
      loaded = applyPrimeSefChecksUpdate(loaded);
      localStorage.setItem(PRIME_SEF_LOCAL_MIGRATION_KEY, '1');
      migrated = true;
    }
    if (localStorage.getItem(PRIME_ORDER_LOCAL_MIGRATION_KEY) !== '1') {
      loaded = applyPrimeTradeOrderUpdate(loaded);
      localStorage.setItem(PRIME_ORDER_LOCAL_MIGRATION_KEY, '1');
      migrated = true;
    }
    if (localStorage.getItem(PRIME_CATI_YALITIM_LOCAL_MIGRATION_KEY) !== '1') {
      loaded = applyPrimeCatiYalitimUpdate(loaded);
      localStorage.setItem(PRIME_CATI_YALITIM_LOCAL_MIGRATION_KEY, '1');
      migrated = true;
    }
    if (localStorage.getItem(PRIME_SU_SIHHI_IMALAT_LOCAL_MIGRATION_KEY) !== '1') {
      loaded = applyPrimeSuSihhiMergeAndImalatTitlesUpdate(loaded);
      localStorage.setItem(PRIME_SU_SIHHI_IMALAT_LOCAL_MIGRATION_KEY, '1');
      migrated = true;
    }
    if (localStorage.getItem(PRIME_SIX_STEP_ORDER_LOCAL_MIGRATION_KEY) !== '1') {
      loaded = applyPrimeSiteOrderSixStepsUpdate(loaded);
      localStorage.setItem(PRIME_SIX_STEP_ORDER_LOCAL_MIGRATION_KEY, '1');
      migrated = true;
    }
    if (localStorage.getItem(SIHHI_IADE_AYDINLIK_DIRSEK_LOCAL_KEY) !== '1') {
      loaded = applySihhiIadeAndAydinlikDirsekNoteUpdate(loaded);
      localStorage.setItem(SIHHI_IADE_AYDINLIK_DIRSEK_LOCAL_KEY, '1');
      migrated = true;
    }
    if (localStorage.getItem(PRIME_MATRIX_CSV_SYNC_LOCAL_KEY) !== '1') {
      loaded = applyPrimeMatrixCsvSyncUpdate(loaded);
      localStorage.setItem(PRIME_MATRIX_CSV_SYNC_LOCAL_KEY, '1');
      migrated = true;
    }
    if (localStorage.getItem(ELEKTRIK_SU_ONLY_MATRIX_LOCAL_KEY) !== '1') {
      loaded = applyElektrikSuOnlyMatrixUpdate(loaded);
      localStorage.setItem(ELEKTRIK_SU_ONLY_MATRIX_LOCAL_KEY, '1');
      migrated = true;
    }
    const withTemplates = ensureRoughInTemplates(loaded);
    if (withTemplates !== loaded) {
      loaded = withTemplates;
      migrated = true;
    }
    const withSiteRows = ensureSiteWorkTrackingRows(loaded);
    if (withSiteRows !== loaded) {
      loaded = withSiteRows;
      migrated = true;
    }
    if (!Array.isArray(loaded.scheduleItems) || loaded.scheduleItems.length === 0) {
      loaded = ensureScheduleItems(loaded);
      migrated = true;
    }
    if (!Array.isArray(loaded.boqItems)) {
      loaded = { ...loaded, boqItems: [] };
      migrated = true;
    }
    if (migrated) {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(loaded));
    }
    return loaded;
  } catch {
    return createInitialDashboardState();
  }
}

export function saveLocalDashboardState(state: DashboardState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore quota error
  }
}

export async function resetLocalDashboardState(): Promise<DashboardState> {
  const fresh = createInitialDashboardState();
  saveLocalDashboardState(fresh);
  await clearAllPhotoBinaries();
  return fresh;
}
