import JSZip from 'jszip';
import {
  APP_TITLE,
  BUNDLED_SAMPLE_ARCHIVE_PATH,
  getRowProgressPercent,
} from './seedData';
import { fetchBundledSampleJpegBytes, loadAttachmentBytes } from './storage';
import {
  BackupManifest,
  BackupRecordCounts,
  DashboardState,
  ManifestEntry,
  MATRIX_COLUMNS,
  PhotoAttachment,
  RestoredPhotoPreview,
  RestoreFileCheck,
  RestorePreviewResult,
  SITE_MAP,
} from './types';

const FORBIDDEN_SECRET_KEY_PATTERN =
  /(api[_-]?key|secret|token|password|passwd|bearer|oauth|private[_-]?key|gemini[_-]?key)/i;

function sha256Fallback(data: Uint8Array): string {
  const K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ]);
  let h0 = 0x6a09e667;
  let h1 = 0xbb67ae85;
  let h2 = 0x3c6ef372;
  let h3 = 0xa54ff53a;
  let h4 = 0x510e527f;
  let h5 = 0x9b05688c;
  let h6 = 0x1f83d9ab;
  let h7 = 0x5be0cd19;

  const bitLen = data.length * 8;
  const paddedLen = Math.ceil((data.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLen);
  padded.set(data);
  padded[data.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLen - 8, Math.floor(bitLen / 0x100000000), false);
  view.setUint32(paddedLen - 4, bitLen >>> 0, false);

  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLen; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = ((w[i - 15] >>> 7) | (w[i - 15] << 25)) ^ ((w[i - 15] >>> 18) | (w[i - 15] << 14)) ^ (w[i - 15] >>> 3);
      const s1 = ((w[i - 2] >>> 17) | (w[i - 2] << 15)) ^ ((w[i - 2] >>> 19) | (w[i - 2] << 13)) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + temp1) >>> 0; d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }
  return [h0, h1, h2, h3, h4, h5, h6, h7].map((n) => n.toString(16).padStart(8, '0')).join('');
}

export async function sha256Hex(data: Uint8Array): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const copy = new Uint8Array(data.byteLength);
      copy.set(data);
      const digest = await crypto.subtle.digest('SHA-256', copy.buffer);
      return Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      return sha256Fallback(data);
    }
  }
  return sha256Fallback(data);
}

function csvEscape(v: string | number | null | undefined): string {
  const str = v == null ? '' : String(v);
  return /[",\r\n;]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
}

export function buildMatrixCsv(state: DashboardState): string {
  const header = [
    'Kat',
    'No / Birim',
    'BB Kodu',
    'Kritik Kontrol Notu',
    ...MATRIX_COLUMNS.map((c) => c.label),
    'İlerleme (%)',
    'Saha Notu',
  ];
  const rows = state.matrixRows.map((r) => [
    r.floorLabel,
    r.unitLabel,
    r.bbCode,
    r.criticalNote,
    ...MATRIX_COLUMNS.map((c) => r.checks[c.key]),
    getRowProgressPercent(r),
    r.fieldNote,
  ]);
  return `\uFEFF${[header, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n')}\r\n`;
}

export function buildTradesCsv(state: DashboardState): string {
  const header = ['Şantiye', 'İmalat Grubu', 'Kişi Sayısı', 'Devam Eden İşler', 'Tamamlanan İşler', 'Saha Notu'];
  const rows = state.tradeGroups.map((g) => [
    SITE_MAP[g.site].label,
    g.tradeName,
    g.headcount,
    g.activeTasks.map((t) => t.text).join(' | '),
    g.completedTasks.map((t) => `${t.text} (${t.completedAt})`).join(' | '),
    g.fieldNote,
  ]);
  return `\uFEFF${[header, ...rows].map((row) => row.map(csvEscape).join(',')).join('\r\n')}\r\n`;
}

export function computeDashboardCounts(state: DashboardState, photoFiles = 0): BackupRecordCounts {
  let activeTasks = 0;
  let completedTasks = 0;
  for (const g of state.tradeGroups) {
    activeTasks += g.activeTasks.length;
    completedTasks += g.completedTasks.length;
  }
  let officeRows = 0;
  let collectorRows = 0;
  let openIssues = 0;
  for (const r of state.matrixRows) {
    if (r.kind === 'ofis') officeRows++;
    else collectorRows++;
    for (const c of MATRIX_COLUMNS) {
      if (r.checks[c.key] === 'Eksik / Revizyon') openIssues++;
    }
  }
  return {
    tradeGroups: state.tradeGroups.length,
    activeTasks,
    completedTasks,
    matrixRows: state.matrixRows.length,
    officeRows,
    collectorRows,
    openIssues,
    concreteItems: state.concreteItems.length,
    rebarItems: state.rebarItems.length,
    siteNotes: state.siteNotes.length,
    photoFiles,
  };
}

function collectAllPhotos(state: DashboardState): Array<{ photo: PhotoAttachment; label: string }> {
  const list: Array<{ photo: PhotoAttachment; label: string }> = [];
  for (const g of state.tradeGroups) {
    for (const p of g.photos) list.push({ photo: p, label: `${SITE_MAP[g.site].label} · ${g.tradeName}` });
  }
  for (const r of state.matrixRows) {
    for (const p of r.photos) list.push({ photo: p, label: `${r.floorLabel} ${r.unitLabel} (${r.bbCode})` });
  }
  for (const n of state.siteNotes) {
    for (const p of n.photos) list.push({ photo: p, label: `Not · ${n.title}` });
  }
  return list;
}

export function detectForbiddenSecretKeys(obj: unknown, path = ''): string[] {
  const hits: string[] = [];
  if (!obj || typeof obj !== 'object') return hits;
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => hits.push(...detectForbiddenSecretKeys(v, `${path}[${i}]`)));
    return hits;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    const next = path ? `${path}.${k}` : k;
    if (FORBIDDEN_SECRET_KEY_PATTERN.test(k)) hits.push(next);
    if (v && typeof v === 'object') hits.push(...detectForbiddenSecretKeys(v, next));
  }
  return hits;
}

export interface CreatedBackupPackage {
  blob: Blob;
  uint8Array: Uint8Array;
  fileName: string;
  manifest: BackupManifest;
  manifestSha256: string;
}

export async function createDashboardZip(state: DashboardState): Promise<CreatedBackupPackage> {
  const zip = new JSZip();
  const encoder = new TextEncoder();
  const createdAt = new Date().toISOString();
  const manifestFiles: ManifestEntry[] = [];

  const secretHits = detectForbiddenSecretKeys(state);
  if (secretHits.length > 0) {
    throw new Error(`Güvenlik kontrolü: yedekte yasaklı alan bulundu (${secretHits.join(', ')}).`);
  }

  // Embed real photo bytes (bundled sample JPEG + any locally cached attachments)
  const embeddedPaths = new Set<string>();
  const allPhotos = collectAllPhotos(state);

  for (const item of allPhotos) {
    const archivePath = item.photo.archivePath || `photos/${item.photo.fileName}`;
    if (embeddedPaths.has(archivePath)) continue;
    const loaded = await loadAttachmentBytes(item.photo);
    if (!loaded || loaded.bytes.byteLength === 0) continue;

    zip.file(archivePath, loaded.bytes, { binary: true });
    manifestFiles.push({
      path: archivePath,
      sha256: await sha256Hex(loaded.bytes),
      bytes: loaded.bytes.byteLength,
      mimeType: loaded.mimeType || 'image/jpeg',
    });
    embeddedPaths.add(archivePath);
  }

  // Always guarantee bundled sample JPEG is included for archive verification
  if (!embeddedPaths.has(BUNDLED_SAMPLE_ARCHIVE_PATH)) {
    const sampleBytes = await fetchBundledSampleJpegBytes();
    zip.file(BUNDLED_SAMPLE_ARCHIVE_PATH, sampleBytes, { binary: true });
    manifestFiles.push({
      path: BUNDLED_SAMPLE_ARCHIVE_PATH,
      sha256: await sha256Hex(sampleBytes),
      bytes: sampleBytes.byteLength,
      mimeType: 'image/jpeg',
    });
    embeddedPaths.add(BUNDLED_SAMPLE_ARCHIVE_PATH);
  }

  const jsonPayload = {
    ...state,
    schemaVersion: '2.0.0' as const,
    appName: APP_TITLE,
    exportedAt: createdAt,
    containsSecrets: false as const,
  };
  const jsonBytes = encoder.encode(JSON.stringify(jsonPayload, null, 2));
  zip.file('data/santiye-yedek.json', jsonBytes);
  manifestFiles.push({
    path: 'data/santiye-yedek.json',
    sha256: await sha256Hex(jsonBytes),
    bytes: jsonBytes.byteLength,
    mimeType: 'application/json; charset=utf-8',
  });

  const matrixCsvBytes = encoder.encode(buildMatrixCsv(state));
  zip.file('data/tesisat-matrisi.csv', matrixCsvBytes);
  manifestFiles.push({
    path: 'data/tesisat-matrisi.csv',
    sha256: await sha256Hex(matrixCsvBytes),
    bytes: matrixCsvBytes.byteLength,
    mimeType: 'text/csv; charset=utf-8',
  });

  const tradesCsvBytes = encoder.encode(buildTradesCsv(state));
  zip.file('data/gunluk-imalat.csv', tradesCsvBytes);
  manifestFiles.push({
    path: 'data/gunluk-imalat.csv',
    sha256: await sha256Hex(tradesCsvBytes),
    bytes: tradesCsvBytes.byteLength,
    mimeType: 'text/csv; charset=utf-8',
  });

  manifestFiles.sort((a, b) => a.path.localeCompare(b.path));

  const manifest: BackupManifest = {
    schemaVersion: '2.0.0',
    appName: APP_TITLE,
    createdAt,
    archiveType: 'local-zip-archive',
    containsSecrets: false,
    recordCounts: computeDashboardCounts(state, embeddedPaths.size),
    files: manifestFiles,
  };

  const manifestBytes = encoder.encode(JSON.stringify(manifest, null, 2));
  const manifestSha256 = await sha256Hex(manifestBytes);
  zip.file('manifest.sha256.json', manifestBytes);

  const uint8Array = await zip.generateAsync({
    type: 'uint8array',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });

  const copy = new Uint8Array(uint8Array.byteLength);
  copy.set(uint8Array);
  const blob = new Blob([copy], { type: 'application/zip' });
  const stamp = createdAt.replace(/[:.]/g, '-').slice(0, 19);

  return {
    blob,
    uint8Array,
    fileName: `bluelife-primeofis-arsiv-${stamp}.zip`,
    manifest,
    manifestSha256,
  };
}

export function triggerZipDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function revokeRestorePreviewUrls(preview: RestorePreviewResult | null): void {
  if (!preview) return;
  for (const p of preview.restoredPhotos) {
    try {
      URL.revokeObjectURL(p.objectUrl);
    } catch {
      // ignore
    }
  }
}

export async function inspectDashboardZip(
  input: ArrayBuffer | Uint8Array,
  archiveFileName: string
): Promise<RestorePreviewResult> {
  const errors: string[] = [];
  const fileChecks: RestoreFileCheck[] = [];
  const restoredPhotos: RestoredPhotoPreview[] = [];

  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(input);
  } catch {
    return {
      valid: false,
      archiveFileName,
      archiveSizeBytes: input.byteLength,
      manifestFound: false,
      manifestValid: false,
      schemaVersion: null,
      exportedAt: null,
      errors: ['Dosya geçerli bir ZIP arşivi olarak açılamadı.'],
      fileChecks: [],
      manifest: null,
      parsedState: null,
      restoredPhotos: [],
      secretCheckPassed: true,
    };
  }

  const manifestObj = zip.file('manifest.sha256.json');
  if (!manifestObj) {
    return {
      valid: false,
      archiveFileName,
      archiveSizeBytes: input.byteLength,
      manifestFound: false,
      manifestValid: false,
      schemaVersion: null,
      exportedAt: null,
      errors: ['ZIP içinde zorunlu manifest.sha256.json dosyası bulunamadı.'],
      fileChecks: [],
      manifest: null,
      parsedState: null,
      restoredPhotos: [],
      secretCheckPassed: true,
    };
  }

  let manifest: BackupManifest | null = null;
  try {
    manifest = JSON.parse(await manifestObj.async('string')) as BackupManifest;
  } catch {
    errors.push('manifest.sha256.json bozuk JSON formatında.');
  }

  if (!manifest || !Array.isArray(manifest.files)) {
    return {
      valid: false,
      archiveFileName,
      archiveSizeBytes: input.byteLength,
      manifestFound: true,
      manifestValid: false,
      schemaVersion: null,
      exportedAt: null,
      errors: errors.length ? errors : ['Manifest dosya listesi geçersiz.'],
      fileChecks,
      manifest,
      parsedState: null,
      restoredPhotos: [],
      secretCheckPassed: true,
    };
  }

  let allHashesValid = true;
  const listedPaths = new Set<string>();
  const extracted = new Map<string, { bytes: Uint8Array; sha256: string; mimeType: string }>();

  for (const item of manifest.files) {
    listedPaths.add(item.path);
    const entry = zip.file(item.path);
    if (!entry) {
      allHashesValid = false;
      errors.push(`Eksik dosya: ${item.path}`);
      fileChecks.push({
        path: item.path,
        expectedSha256: item.sha256,
        actualSha256: null,
        expectedBytes: item.bytes,
        actualBytes: null,
        status: 'missing',
      });
      continue;
    }

    const bytes = await entry.async('uint8array');
    const actualSha256 = await sha256Hex(bytes);
    extracted.set(item.path, { bytes, sha256: actualSha256, mimeType: item.mimeType });

    if (actualSha256 !== item.sha256 || bytes.byteLength !== item.bytes) {
      allHashesValid = false;
      errors.push(`SHA-256 uyuşmazlığı: ${item.path}`);
      fileChecks.push({
        path: item.path,
        expectedSha256: item.sha256,
        actualSha256,
        expectedBytes: item.bytes,
        actualBytes: bytes.byteLength,
        status: 'mismatch',
      });
    } else {
      fileChecks.push({
        path: item.path,
        expectedSha256: item.sha256,
        actualSha256,
        expectedBytes: item.bytes,
        actualBytes: bytes.byteLength,
        status: 'ok',
      });
    }
  }

  zip.forEach((relativePath, obj) => {
    if (obj.dir || relativePath === 'manifest.sha256.json') return;
    if (!listedPaths.has(relativePath)) {
      allHashesValid = false;
      errors.push(`Manifest dışında dosya: ${relativePath}`);
      fileChecks.push({
        path: relativePath,
        expectedSha256: null,
        actualSha256: null,
        expectedBytes: null,
        actualBytes: null,
        status: 'extra',
      });
    }
  });

  let parsedState: DashboardState | null = null;
  let secretCheckPassed = true;
  const jsonEntry = extracted.get('data/santiye-yedek.json');
  if (!jsonEntry) {
    errors.push('data/santiye-yedek.json dosyası bulunamadı.');
  } else {
    try {
      const raw = JSON.parse(new TextDecoder('utf-8').decode(jsonEntry.bytes)) as DashboardState;
      const secretHits = detectForbiddenSecretKeys(raw);
      if (secretHits.length > 0) {
        secretCheckPassed = false;
        errors.push(`Yedek dosyasında yasaklı gizli anahtar algılandı: ${secretHits.join(', ')}`);
      }
      if (raw.schemaVersion !== '2.0.0' || !Array.isArray(raw.matrixRows) || raw.matrixRows.length !== 42) {
        errors.push('Yedek JSON şeması bu sürümle (v2.0.0 · 42 matris satırı) uyumlu değil.');
      } else {
        parsedState = {
          schemaVersion: '2.0.0',
          appName: raw.appName || APP_TITLE,
          updatedAt: raw.updatedAt || new Date().toISOString(),
          tradeGroups: raw.tradeGroups || [],
          matrixRows: raw.matrixRows,
          concreteItems: raw.concreteItems || [],
          rebarItems: raw.rebarItems || [],
          siteNotes: raw.siteNotes || [],
        };
      }
    } catch {
      errors.push('data/santiye-yedek.json geçerli JSON değil.');
    }
  }

  for (const [pathKey, val] of extracted.entries()) {
    if (pathKey.startsWith('photos/')) {
      const copy = new Uint8Array(val.bytes.byteLength);
      copy.set(val.bytes);
      const blob = new Blob([copy], { type: val.mimeType || 'image/jpeg' });
      restoredPhotos.push({
        id: pathKey,
        label: pathKey.replace(/^photos\//, ''),
        archivePath: pathKey,
        mimeType: val.mimeType || 'image/jpeg',
        bytes: val.bytes,
        objectUrl: URL.createObjectURL(blob),
        sha256: val.sha256,
      });
    }
  }

  return {
    valid: errors.length === 0 && allHashesValid && secretCheckPassed && parsedState !== null,
    archiveFileName,
    archiveSizeBytes: input.byteLength,
    manifestFound: true,
    manifestValid: allHashesValid,
    schemaVersion: manifest.schemaVersion,
    exportedAt: manifest.createdAt,
    errors,
    fileChecks,
    manifest,
    parsedState,
    restoredPhotos,
    secretCheckPassed,
  };
}

export function formatBytesTr(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1).replace('.', ',')} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace('.', ',')} MB`;
}
