export type SiteId = 'prime-ofis' | 'aydinlik' | 'toybelen' | 'tadilat';
export type SiteFilter = SiteId | 'all';

export interface SiteMeta {
  id: SiteId;
  label: string;
  tag: string;
}

export const SITES: SiteMeta[] = [
  { id: 'prime-ofis', label: 'PRİME OFİS', tag: '#BLS2' },
  { id: 'aydinlik', label: 'AYDINLIK', tag: '#BLA' },
  { id: 'toybelen', label: 'TOYBELEN', tag: '#BLS' },
  { id: 'tadilat', label: 'TADİLAT', tag: '#BLT' },
];

export const SITE_MAP: Record<SiteId, SiteMeta> = {
  'prime-ofis': SITES[0],
  aydinlik: SITES[1],
  toybelen: SITES[2],
  tadilat: SITES[3],
};

export const TRADE_PRESETS: string[] = [
  'SU & SIHHİ TESİSAT İMALATI',
  'ELEKTRİK TESİSATI İMALATI',
  'KABA SIVA İMALATI',
  'ALÇI SIVA İMALATI',
  'ÇELİK ÇATI İMALATI',
  'YALITIM İMALATI',
  'KALIP & BETON İMALATI',
  'DEMİR DONATI İMALATI',
  'DUVAR İMALATI',
  'DIŞ CEPHE İMALATI',
  'İŞ GÜVENLİĞİ',
];

export interface PhotoAttachment {
  id: string;
  fileName: string;
  date: string;
  site: SiteId;
  thumbUrl?: string;
  viewUrl?: string;
  localId?: string;
  archivePath?: string;
  driveFileId?: string;
  driveFolderPath?: string;
  tradeOrUnit?: string;
  caption?: string;
  source: 'drive' | 'local' | 'bundled';
}

export interface DriveArchiveFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  createdTime: string;
  webViewLink?: string;
  thumbnailLink?: string;
  folderPath?: string;
  site?: SiteId;
  tradeOrUnit?: string;
  date?: string;
  caption?: string;
  kind: 'photo' | 'zip';
}

export interface ActiveTask {
  id: string;
  text: string;
  createdAt: string;
  isChiefNote?: boolean;
}

export interface CompletedTask {
  id: string;
  text: string;
  completedAt: string;
  isChiefNote?: boolean;
}

export interface TradeGroup {
  id: string;
  site: SiteId;
  tradeName: string;
  headcount: number;
  activeTasks: ActiveTask[];
  completedTasks: CompletedTask[];
  fieldNote: string;
  photos: PhotoAttachment[];
  updatedAt: string;
}

export type MatrixStatus = 'Uygun' | 'Devam Ediyor' | 'Eksik / Revizyon' | 'Beklemede';

export const MATRIX_STATUS_OPTIONS: MatrixStatus[] = [
  'Beklemede',
  'Devam Ediyor',
  'Uygun',
  'Eksik / Revizyon',
];

export type MatrixCheckKey =
  | 'barTest'
  | 'giderKorleme'
  | 'kotWc'
  | 'elektrikSivaAlti'
  | 'elektrikPanoSorti';

export interface MatrixCheckColumn {
  key: MatrixCheckKey;
  label: string;
  shortLabel: string;
}

export const MATRIX_COLUMNS: MatrixCheckColumn[] = [
  { key: 'barTest', label: '6-8 Bar Test', shortLabel: '6-8 Bar' },
  { key: 'giderKorleme', label: 'Gider Körleme', shortLabel: 'Gider Körl.' },
  { key: 'kotWc', label: '+100 Kot/WC', shortLabel: '+100 Kot/WC' },
  { key: 'elektrikSivaAlti', label: 'Elektrik Sıva Altı', shortLabel: 'Elk. Sıva Altı' },
  { key: 'elektrikPanoSorti', label: 'Pano / Sorti', shortLabel: 'Pano / Sorti' },
];

export interface MatrixRow {
  id: string;
  site?: SiteId;
  floorNumber: 1 | 2 | 3;
  floorLabel: string;
  unitLabel: string;
  bbCode: string;
  kind: 'ofis' | 'kollektor';
  criticalNote: string;
  checks: Record<MatrixCheckKey, MatrixStatus>;
  fieldNote: string;
  photos: PhotoAttachment[];
  updatedAt: string | null;
}

export interface ConcreteItem {
  id: string;
  site: SiteId;
  date: string;
  elementName: string;
  count: number;
  widthM: number;
  lengthM: number;
  heightM: number;
}

export interface RebarItem {
  id: string;
  site: SiteId;
  date: string;
  posName: string;
  diameterMm: number;
  count: number;
  lengthM: number;
}

export type NoteCategory = 'Normal' | 'Acil' | 'Malzeme' | 'Talimat';

export const NOTE_CATEGORIES: NoteCategory[] = ['Normal', 'Acil', 'Malzeme', 'Talimat'];

export interface SiteNote {
  id: string;
  site: SiteId;
  date: string;
  category: NoteCategory;
  title: string;
  body: string;
  pinned: boolean;
  photos: PhotoAttachment[];
  createdAt: string;
}

export type RoughInCategory = 'elektrik' | 'temiz-su' | 'pis-su' | 'tavan-klima';

export interface RoughInCategoryMeta {
  id: RoughInCategory;
  prefix: 'E' | 'S' | 'P' | 'T';
  label: string;
  shortLabel: string;
  badgeColor: string;
  dotBgClass: string;
  dotRingClass: string;
  pillTextClass: string;
}

export const ROUGH_IN_CATEGORIES: RoughInCategoryMeta[] = [
  {
    id: 'elektrik',
    prefix: 'E',
    label: 'Elektrik & Zayıf Akım',
    shortLabel: 'Anahtar / Priz / Data',
    badgeColor: '#d97706',
    dotBgClass: 'bg-[#d97706] text-white',
    dotRingClass: 'border-amber-600',
    pillTextClass: 'text-amber-800',
  },
  {
    id: 'temiz-su',
    prefix: 'S',
    label: 'Temiz Su & Kollektör',
    shortLabel: 'Temiz Su / Kollektör',
    badgeColor: '#2563eb',
    dotBgClass: 'bg-blue-600 text-white',
    dotRingClass: 'border-blue-600',
    pillTextClass: 'text-blue-800',
  },
  {
    id: 'pis-su',
    prefix: 'P',
    label: 'Pis Su & Islak Hacim',
    shortLabel: 'Pis Su / Gider Aksı',
    badgeColor: '#059669',
    dotBgClass: 'bg-emerald-600 text-white',
    dotRingClass: 'border-emerald-600',
    pillTextClass: 'text-emerald-800',
  },
  {
    id: 'tavan-klima',
    prefix: 'T',
    label: 'Tavan, Klima & Pano',
    shortLabel: 'Tavan / Klima / Pano',
    badgeColor: '#0f172a',
    dotBgClass: 'bg-[#0f172a] text-white',
    dotRingClass: 'border-[#0f172a]',
    pillTextClass: 'text-[#0f172a]',
  },
];

export type RoughInStatus = 'Beklemede' | 'Uygun' | 'Eksik / Revizyon';

export const ROUGH_IN_STATUS_OPTIONS: RoughInStatus[] = [
  'Beklemede',
  'Uygun',
  'Eksik / Revizyon',
];

export interface RoughInPin {
  id: string;
  category: RoughInCategory;
  code: string;
  xPercent: number;
  yPercent: number;
  label: string;
  kotSpec: string;
  status: RoughInStatus;
  note: string;
}

export interface RoughInCheckItem {
  id: string;
  category: RoughInCategory;
  text: string;
  kotHint: string;
  checked: boolean;
}

export interface RoughInTemplate {
  id: string;
  site?: SiteId;
  name: string;
  officeRange: string;
  imageLocalId?: string;
  imagePreviewDataUrl?: string;
  imageFileName?: string;
  pins: RoughInPin[];
  checklist: RoughInCheckItem[];
  fieldRecommendationNote: string;
  updatedAt: string;
}

export type BoqUnit = 'm2' | 'm3' | 'ton';

export interface GeneralBoqItem {
  id: string;
  site: SiteId;
  date: string;
  unit: BoqUnit;
  category: string;
  itemName: string;
  count: number;
  widthM?: number;
  lengthM?: number;
  heightM?: number;
  deductionM2?: number;
  unitWeightKg?: number;
  wastePercent: number;
}

export type ScheduleStatus = 'Planlandı' | 'Devam Ediyor' | 'Tamamlandı' | 'Gecikmede';

export interface ScheduleItem {
  id: string;
  site: SiteId;
  phase: string;
  title: string;
  tradeName: string;
  startDate: string;
  endDate: string;
  progress: number;
  status: ScheduleStatus;
  note: string;
}

export interface DashboardState {
  schemaVersion: '2.0.0';
  appName: string;
  updatedAt: string;
  tradeGroups: TradeGroup[];
  matrixRows: MatrixRow[];
  concreteItems: ConcreteItem[];
  rebarItems: RebarItem[];
  boqItems?: GeneralBoqItem[];
  siteNotes: SiteNote[];
  roughInTemplates?: RoughInTemplate[];
  scheduleItems?: ScheduleItem[];
}

export type CloudSyncStatus = 'idle' | 'pulling' | 'saving' | 'synced' | 'offline' | 'error';

export interface ManifestEntry {
  path: string;
  sha256: string;
  bytes: number;
  mimeType: string;
}

export interface BackupRecordCounts {
  tradeGroups: number;
  activeTasks: number;
  completedTasks: number;
  matrixRows: number;
  officeRows: number;
  collectorRows: number;
  openIssues: number;
  concreteItems: number;
  rebarItems: number;
  siteNotes: number;
  photoFiles: number;
}

export interface BackupManifest {
  schemaVersion: '2.0.0';
  appName: string;
  createdAt: string;
  archiveType: 'local-zip-archive';
  containsSecrets: false;
  recordCounts: BackupRecordCounts;
  files: ManifestEntry[];
}

export interface RestoreFileCheck {
  path: string;
  expectedSha256: string | null;
  actualSha256: string | null;
  expectedBytes: number | null;
  actualBytes: number | null;
  status: 'ok' | 'mismatch' | 'missing' | 'extra';
}

export interface RestoredPhotoPreview {
  id: string;
  label: string;
  archivePath: string;
  mimeType: string;
  bytes: Uint8Array;
  objectUrl: string;
  sha256: string;
}

export interface RestorePreviewResult {
  valid: boolean;
  archiveFileName: string;
  archiveSizeBytes: number;
  manifestFound: boolean;
  manifestValid: boolean;
  schemaVersion: string | null;
  exportedAt: string | null;
  errors: string[];
  fileChecks: RestoreFileCheck[];
  manifest: BackupManifest | null;
  parsedState: DashboardState | null;
  restoredPhotos: RestoredPhotoPreview[];
  secretCheckPassed: boolean;
}
