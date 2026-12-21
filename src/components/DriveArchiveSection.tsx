import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Camera,
  CheckCircle2,
  CloudUpload,
  ExternalLink,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { formatBytesTr } from '../lib/backupEngine';
import { isSafeHttpUrl } from '../lib/cloudSync';
import {
  DRIVE_ROOT_FOLDER_NAME,
  DRIVE_ZIP_FOLDER_NAME,
  fetchDrivePhotoObjectUrl,
  getSiteFolderLabel,
  sanitizeFolderSegment,
} from '../lib/googleDrive';
import {
  DriveArchiveFile,
  PhotoAttachment,
  SITE_MAP,
  SiteFilter,
  SiteId,
  SITES,
  TRADE_PRESETS,
} from '../lib/types';
import { CollapsibleSection } from './CollapsibleSection';

export interface PendingLocalPhotoItem {
  photo: PhotoAttachment;
  section: 'trade' | 'matrix' | 'note';
  targetId: string;
  targetLabel: string;
}

interface DriveArchiveSectionProps {
  activeSite: SiteFilter;
  isOpen: boolean;
  onToggle: () => void;
  isCheckingAuth: boolean;
  isSigningIn: boolean;
  driveConnected: boolean;
  driveUserName: string | null;
  driveUserEmail: string | null;
  driveAccessToken: string | null;
  driveAuthNotice: string | null;
  driveRootFolderUrl?: string;
  drivePhotos: DriveArchiveFile[];
  driveZips: DriveArchiveFile[];
  isLoadingDrive: boolean;
  driveError: string | null;
  pendingLocalPhotos: PendingLocalPhotoItem[];
  isUploadingBatch: boolean;
  batchProgressText: string | null;
  isSyncingPending: boolean;
  pendingSyncProgressText: string | null;
  isUploadingZip: boolean;
  onSignInDrive: () => Promise<void>;
  onSignOutDrive: () => Promise<void>;
  onRefreshDrive: () => Promise<void>;
  onBatchUploadPhotos: (params: {
    site: SiteId;
    date: string;
    tradeOrUnit: string;
    caption: string;
    files: File[];
  }) => Promise<void>;
  onSyncPendingLocalPhotos: () => Promise<void>;
  onUploadMonthlyZipToDrive: () => Promise<void>;
  onDeleteDriveFile: (file: DriveArchiveFile) => Promise<void>;
}

const ARCHIVE_CATEGORY_OPTIONS = [
  ...TRADE_PRESETS,
  '36 Ofis & Kollektör Matrisi',
  'Şantiye Notları',
  'Genel Saha',
];

const DriveThumbnail: React.FC<{
  file: DriveArchiveFile;
  token: string | null;
  onClick: (resolvedUrl: string | null) => void;
}> = ({ file, token, onClick }) => {
  const [imgSrc, setImgSrc] = useState<string | null>(
    file.thumbnailLink && isSafeHttpUrl(file.thumbnailLink) ? file.thumbnailLink : null
  );
  const [loadingBlob, setLoadingBlob] = useState(false);
  const [failed, setFailed] = useState(false);
  const blobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    setFailed(false);
    setImgSrc(file.thumbnailLink && isSafeHttpUrl(file.thumbnailLink) ? file.thumbnailLink : null);
    return () => {
      if (blobUrlRef.current) {
        URL.revokeObjectURL(blobUrlRef.current);
        blobUrlRef.current = null;
      }
    };
  }, [file.id, file.thumbnailLink]);

  const loadAuthenticatedBlob = async () => {
    if (!token || loadingBlob || blobUrlRef.current) return;
    setLoadingBlob(true);
    try {
      const objectUrl = await fetchDrivePhotoObjectUrl(token, file.id);
      blobUrlRef.current = objectUrl;
      setImgSrc(objectUrl);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoadingBlob(false);
    }
  };

  useEffect(() => {
    if (!imgSrc && token && !failed) {
      void loadAuthenticatedBlob();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imgSrc, token]);

  return (
    <button
      type="button"
      onClick={() => onClick(imgSrc)}
      className="relative block h-40 w-full overflow-hidden bg-slate-100 text-left cursor-pointer"
      title={`${file.name} — önizlemek için tıklayın`}
    >
      {imgSrc && !failed ? (
        <img
          src={imgSrc}
          alt={file.name}
          referrerPolicy="no-referrer"
          onError={() => {
            if (!blobUrlRef.current && token) {
              void loadAuthenticatedBlob();
            } else {
              setFailed(true);
            }
          }}
          className="h-full w-full object-cover transition-transform duration-200 hover:scale-[1.03]"
        />
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-slate-100 text-slate-400">
          {loadingBlob ? (
            <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
          ) : (
            <ImageIcon className="h-6 w-6" />
          )}
          <span className="max-w-[85%] truncate text-[11px] text-slate-500">{file.name}</span>
        </div>
      )}
    </button>
  );
};

export const DriveArchiveSection: React.FC<DriveArchiveSectionProps> = ({
  activeSite,
  isOpen,
  onToggle,
  isCheckingAuth,
  isSigningIn,
  driveConnected,
  driveUserName,
  driveUserEmail,
  driveAccessToken,
  driveAuthNotice,
  driveRootFolderUrl,
  drivePhotos,
  driveZips,
  isLoadingDrive,
  driveError,
  pendingLocalPhotos,
  isUploadingBatch,
  batchProgressText,
  isSyncingPending,
  pendingSyncProgressText,
  isUploadingZip,
  onSignInDrive,
  onSignOutDrive,
  onRefreshDrive,
  onBatchUploadPhotos,
  onSyncPendingLocalPhotos,
  onUploadMonthlyZipToDrive,
  onDeleteDriveFile,
}) => {
  const [uploadSite, setUploadSite] = useState<SiteId>(
    activeSite === 'all' ? 'prime-ofis' : activeSite
  );
  const [uploadDate, setUploadDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const [uploadTrade, setUploadTrade] = useState<string>('ALÇI SIVA İMALATI');
  const [customTrade, setCustomTrade] = useState<string>('');
  const [uploadCaption, setUploadCaption] = useState<string>('');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const batchFileInputRef = useRef<HTMLInputElement | null>(null);

  // Gallery filters
  const [gallerySiteFilter, setGallerySiteFilter] = useState<SiteFilter>(activeSite);
  const [monthFilter, setMonthFilter] = useState<string>('all');
  const [tradeFilter, setTradeFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Lightbox + Explicit Confirmation Modal for destructive Drive delete
  const [lightbox, setLightbox] = useState<{
    file: DriveArchiveFile;
    previewUrl: string | null;
    loadingFull: boolean;
  } | null>(null);
  const lightboxFullBlobRef = useRef<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DriveArchiveFile | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);

  useEffect(() => {
    setGallerySiteFilter(activeSite);
    if (activeSite !== 'all') {
      setUploadSite(activeSite);
    }
  }, [activeSite]);

  useEffect(() => {
    return () => {
      if (lightboxFullBlobRef.current) {
        URL.revokeObjectURL(lightboxFullBlobRef.current);
      }
    };
  }, []);

  const effectiveTradeLabel = useMemo(() => {
    const chosen = uploadTrade === '__custom__' ? customTrade.trim() : uploadTrade;
    return sanitizeFolderSegment(chosen || 'Genel Saha');
  }, [uploadTrade, customTrade]);

  const targetFolderPreview = useMemo(() => {
    const ym = /^\d{4}-\d{2}-\d{2}$/.test(uploadDate)
      ? uploadDate.slice(0, 7)
      : new Date().toISOString().slice(0, 7);
    return `${DRIVE_ROOT_FOLDER_NAME} / ${getSiteFolderLabel(uploadSite)} / ${ym} / ${effectiveTradeLabel}`;
  }, [uploadSite, uploadDate, effectiveTradeLabel]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    drivePhotos.forEach((p) => {
      const ym = (p.date || p.createdTime || '').slice(0, 7);
      if (/^\d{4}-\d{2}$/.test(ym)) set.add(ym);
    });
    return Array.from(set).sort().reverse();
  }, [drivePhotos]);

  const availableTrades = useMemo(() => {
    const set = new Set<string>();
    drivePhotos.forEach((p) => {
      if (p.tradeOrUnit) set.add(p.tradeOrUnit);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'tr'));
  }, [drivePhotos]);

  const filteredPhotos = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr');
    return drivePhotos.filter((p) => {
      if (gallerySiteFilter !== 'all' && p.site !== gallerySiteFilter) return false;
      const ym = (p.date || p.createdTime || '').slice(0, 7);
      if (monthFilter !== 'all' && ym !== monthFilter) return false;
      if (tradeFilter !== 'all' && (p.tradeOrUnit || '') !== tradeFilter) return false;
      if (q) {
        const hay = `${p.name} ${p.folderPath || ''} ${p.tradeOrUnit || ''} ${p.caption || ''} ${p.date || ''}`.toLocaleLowerCase('tr');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [drivePhotos, gallerySiteFilter, monthFilter, tradeFilter, searchQuery]);

  const handleOpenLightbox = async (file: DriveArchiveFile, initialUrl: string | null) => {
    if (lightboxFullBlobRef.current) {
      URL.revokeObjectURL(lightboxFullBlobRef.current);
      lightboxFullBlobRef.current = null;
    }
    setLightbox({ file, previewUrl: initialUrl, loadingFull: Boolean(driveAccessToken) });
    if (driveAccessToken) {
      try {
        const fullUrl = await fetchDrivePhotoObjectUrl(driveAccessToken, file.id);
        lightboxFullBlobRef.current = fullUrl;
        setLightbox((prev) =>
          prev && prev.file.id === file.id
            ? { ...prev, previewUrl: fullUrl, loadingFull: false }
            : prev
        );
      } catch {
        setLightbox((prev) =>
          prev && prev.file.id === file.id ? { ...prev, loadingFull: false } : prev
        );
      }
    }
  };

  const handleBatchSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFiles.length === 0) return;
    await onBatchUploadPhotos({
      site: uploadSite,
      date: uploadDate,
      tradeOrUnit: effectiveTradeLabel,
      caption: uploadCaption.trim(),
      files: selectedFiles,
    });
    setSelectedFiles([]);
    setUploadCaption('');
    if (batchFileInputRef.current) batchFileInputRef.current.value = '';
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeleting(true);
    try {
      await onDeleteDriveFile(deleteTarget);
      if (lightbox?.file.id === deleteTarget.id) {
        setLightbox(null);
      }
      setDeleteTarget(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const driveSummaryText = driveConnected
    ? `Bağlı (${driveUserEmail || driveUserName || 'Google Drive'}) · ${drivePhotos.length} fotoğraf · ${driveZips.length} ZIP arşivi${pendingLocalPhotos.length > 0 ? ` · ${pendingLocalPhotos.length} bekleyen` : ''}`
    : pendingLocalPhotos.length > 0
    ? `Google Drive bağlı değil · ${pendingLocalPhotos.length} yerel fotoğraf aktarım bekliyor`
    : `${DRIVE_ROOT_FOLDER_NAME} / Şantiye / Yıl-Ay / İmalat klasör arşivi`;

  const siteLabel =
    activeSite === 'all'
      ? 'Tüm Şantiyeler'
      : `${SITE_MAP[activeSite].label} (${SITE_MAP[activeSite].tag})`;

  return (
    <CollapsibleSection
      id="bolum-6"
      kicker={`Bölüm 6 · ${siteLabel} · Doğrudan Google Drive Entegrasyonu`}
      title="Drive Fotoğraf & Aylık ZIP Arşivi"
      icon={<HardDrive className="h-5 w-5 text-[#d97706] shrink-0" />}
      summaryText={driveSummaryText}
      isOpen={isOpen}
      onToggle={onToggle}
      printVisible={false}
      headerRight={
        isOpen && driveConnected ? (
          <div className="flex flex-wrap items-center gap-2">
            {driveRootFolderUrl && isSafeHttpUrl(driveRootFolderUrl) && (
              <a
                href={driveRootFolderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0f172a] hover:bg-slate-50 whitespace-nowrap"
              >
                <FolderOpen className="h-3.5 w-3.5 text-[#d97706]" />
                Drive Klasörü
              </a>
            )}
            <button
              type="button"
              onClick={() => void onRefreshDrive()}
              disabled={isLoadingDrive}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0f172a] hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoadingDrive ? 'animate-spin' : ''}`} />
              Yenile
            </button>
            <button
              type="button"
              onClick={() => void onSignOutDrive()}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              Çıkış
            </button>
          </div>
        ) : undefined
      }
    >
      {/* Signed-Out / Auth Gate State (Zero fake Drive items) */}
      {isCheckingAuth ? (
        <div className="mt-5 flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 p-6 text-sm text-slate-600">
          <Loader2 className="h-4 w-4 animate-spin text-[#d97706]" />
          Google Drive bağlantı durumu kontrol ediliyor...
        </div>
      ) : !driveConnected ? (
        <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-5 sm:p-6">
          <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
            <div className="max-w-2xl space-y-2.5">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0f172a]">
                <HardDrive className="h-4 w-4 text-[#d97706]" />
                Google Drive Hesabınızı Bağlayın
              </div>
              <p className="text-xs leading-relaxed text-slate-600">
                Google hesabınızla giriş yaptığınızda uygulama yalnızca kendi oluşturduğu{' '}
                <strong className="text-[#0f172a]">{DRIVE_ROOT_FOLDER_NAME}</strong> klasörüne
                erişir; Drive&apos;ınızdaki diğer kişisel dosyalara dokunmaz.
              </p>
              <div className="grid grid-cols-1 gap-1.5 pt-1 text-xs text-slate-700 sm:grid-cols-2">
                <span>• Kartlardaki tüm + Foto butonları doğrudan Drive&apos;a yazar</span>
                <span>• Otomatik Şantiye / Yıl-Ay / İmalat klasör düzeni</span>
                <span>• iPhone ve PC&apos;den toplu çoklu fotoğraf sıkıştırma</span>
                <span>• Aylık SHA-256 tam ZIP yedeğini Drive&apos;a kaydetme</span>
              </div>
              {pendingLocalPhotos.length > 0 && (
                <p className="pt-1 text-xs font-medium text-amber-800">
                  Şu an cihazda Drive&apos;a aktarılmayı bekleyen{' '}
                  <strong className="font-mono tabular-nums">{pendingLocalPhotos.length}</strong>{' '}
                  yerel fotoğraf bulunuyor; giriş yaptıktan sonra tek tıkla Drive&apos;a
                  gönderebilirsiniz.
                </p>
              )}
              {driveAuthNotice && (
                <p className="pt-1 text-xs font-medium text-red-700">{driveAuthNotice}</p>
              )}
            </div>

            <div className="shrink-0">
              <button
                type="button"
                disabled={isSigningIn}
                onClick={() => void onSignInDrive()}
                className="inline-flex min-h-[44px] items-center gap-3 rounded-md border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-[#0f172a] shadow-xs transition-colors hover:bg-slate-50 disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {isSigningIn ? (
                  <Loader2 className="h-5 w-5 animate-spin text-slate-500" />
                ) : (
                  <svg
                    version="1.1"
                    xmlns="http://www.w3.org/2000/svg"
                    viewBox="0 0 48 48"
                    className="h-5 w-5 shrink-0"
                    aria-hidden="true"
                  >
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                    <path fill="none" d="M0 0h48v48H0z" />
                  </svg>
                )}
                <span>{isSigningIn ? 'Bağlanıyor...' : 'Google ile Giriş Yap'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="mt-5 space-y-6">
          {/* Connected Account Summary Line (Clean unboxed metadata) */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-3 text-xs text-slate-600">
            <div className="flex flex-wrap items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-700 shrink-0" />
              <span className="font-semibold text-[#0f172a]">
                {driveUserName || driveUserEmail || 'Google Drive Bağlı'}
              </span>
              {driveUserName && driveUserEmail && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-[11px]">{driveUserEmail}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {drivePhotos.length} fotoğraf · {driveZips.length} ZIP arşivi
              </span>
            </div>
            <span className="text-[11px] text-slate-500">
              Kartlardaki tüm + Foto butonları doğrudan Drive&apos;a arşivler
            </span>
          </div>

          {driveError && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 text-red-600" />
                <span>{driveError}</span>
              </div>
              <button
                type="button"
                onClick={() => void onRefreshDrive()}
                className="rounded-md border border-red-300 bg-white px-3 py-1.5 font-semibold text-red-800 hover:bg-red-100 cursor-pointer"
              >
                Tekrar Dene
              </button>
            </div>
          )}

          {/* Pending Offline Photos Sync Banner */}
          {pendingLocalPhotos.length > 0 && (
            <div className="flex flex-col gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="text-xs font-bold text-amber-950">
                  Yerelde Drive&apos;a Aktarılmayı Bekleyen{' '}
                  <span className="font-mono tabular-nums">{pendingLocalPhotos.length}</span>{' '}
                  Fotoğraf Var
                </p>
                <p className="mt-0.5 text-xs text-amber-900">
                  {pendingSyncProgressText ||
                    'Çevrimdışı veya giriş öncesi eklenen fotoğrafları ilgili Şantiye / Yıl-Ay / İmalat klasörlerine tek tıkla gönderebilirsiniz.'}
                </p>
              </div>
              <button
                type="button"
                disabled={isSyncingPending}
                onClick={() => void onSyncPendingLocalPhotos()}
                className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-md bg-[#d97706] px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                {isSyncingPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <CloudUpload className="h-4 w-4" />
                )}
                {isSyncingPending
                  ? 'Aktarılıyor...'
                  : `Bekleyen ${pendingLocalPhotos.length} Fotoğrafı Drive'a Aktar`}
              </button>
            </div>
          )}

          {/* Two-Column Action Row: Batch Photo Upload + Monthly ZIP Archive to Drive */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
            {/* Batch Multi-Photo Upload Form */}
            <form
              onSubmit={handleBatchSubmit}
              className="rounded-lg border border-slate-200 bg-slate-50 p-4 lg:col-span-8"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#0f172a]">
                  <Camera className="h-4 w-4 text-[#d97706]" />
                  Toplu Şantiye Fotoğrafı Arşivle (iPhone / PC)
                </h3>
                <span className="text-[11px] text-slate-500">Oto 1400px JPEG sıkıştırma</span>
              </div>

              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    Şantiye
                  </label>
                  <select
                    value={uploadSite}
                    onChange={(e) => setUploadSite(e.target.value as SiteId)}
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                  >
                    {SITES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} ({s.tag})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    Tarih
                  </label>
                  <input
                    type="date"
                    value={uploadDate}
                    onChange={(e) => setUploadDate(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 font-mono text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[11px] font-medium text-slate-600">
                    İmalat / Birim Klasörü
                  </label>
                  <select
                    value={uploadTrade}
                    onChange={(e) => setUploadTrade(e.target.value)}
                    className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs font-medium text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                  >
                    {ARCHIVE_CATEGORY_OPTIONS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                    <option value="__custom__">+ Özel Klasör Adı...</option>
                  </select>
                </div>
              </div>

              {uploadTrade === '__custom__' && (
                <div className="mt-2.5">
                  <input
                    type="text"
                    value={customTrade}
                    onChange={(e) => setCustomTrade(e.target.value)}
                    placeholder="Örn: 2. Kat Kollektör, BB-5 Cephe, Çatı Yalıtım"
                    className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                  />
                </div>
              )}

              <div className="mt-2.5 flex flex-col gap-2.5 sm:flex-row">
                <input
                  type="text"
                  value={uploadCaption}
                  onChange={(e) => setUploadCaption(e.target.value)}
                  placeholder="Kısa saha açıklaması (isteğe bağlı — ör. 1. Kat koridor şap öncesi)"
                  className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                />
                <input
                  ref={batchFileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const list = e.target.files ? Array.from(e.target.files) : [];
                    setSelectedFiles(list);
                  }}
                />
                <button
                  type="button"
                  onClick={() => batchFileInputRef.current?.click()}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#0f172a] hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5 text-[#d97706]" />
                  {selectedFiles.length > 0
                    ? `${selectedFiles.length} Fotoğraf Seçildi`
                    : 'Fotoğraf Seç (Çoklu)'}
                </button>
                <button
                  type="submit"
                  disabled={selectedFiles.length === 0 || isUploadingBatch}
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-md bg-[#0f172a] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-45 whitespace-nowrap cursor-pointer"
                >
                  {isUploadingBatch ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <CloudUpload className="h-3.5 w-3.5" />
                  )}
                  {isUploadingBatch ? 'Yükleniyor...' : "Drive'a Arşivle"}
                </button>
              </div>

              <p className="mt-2.5 truncate font-mono text-[11px] text-slate-500">
                Hedef klasör: {targetFolderPreview}
              </p>
              {batchProgressText && (
                <p className="mt-1.5 text-xs font-medium text-[#d97706]">{batchProgressText}</p>
              )}
            </form>

            {/* Monthly SHA-256 ZIP Archive to Drive */}
            <div className="flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4 lg:col-span-4">
              <div>
                <h3 className="flex items-center gap-2 text-sm font-bold text-[#0f172a]">
                  <Archive className="h-4 w-4 text-[#d97706]" />
                  Aylık Tam ZIP Yedeği (Drive)
                </h3>
                <p className="mt-1 text-xs text-slate-600">
                  Tüm şantiye verileri, Excel (CSV), SHA-256 doğrulama listesi ve fotoğraflar{' '}
                  <span className="font-mono text-[11px] text-[#0f172a]">
                    {DRIVE_ZIP_FOLDER_NAME}
                  </span>{' '}
                  klasörüne kaydedilir.
                </p>

                <button
                  type="button"
                  disabled={isUploadingZip}
                  onClick={() => void onUploadMonthlyZipToDrive()}
                  className="mt-3 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-md bg-[#d97706] px-4 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
                >
                  {isUploadingZip ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <CloudUpload className="h-4 w-4" />
                  )}
                  {isUploadingZip ? "ZIP Hazırlanıp Drive'a Yükleniyor..." : "Aylık Tam ZIP'i Drive'a Kaydet"}
                </button>
              </div>

              <div className="mt-4 border-t border-slate-200 pt-3">
                <p className="text-[11px] font-semibold text-slate-600">
                  Drive&apos;daki Son ZIP Arşivleri ({driveZips.length})
                </p>
                {driveZips.length === 0 ? (
                  <p className="mt-1.5 text-xs text-slate-500">
                    Henüz Drive&apos;a kaydedilmiş ZIP arşivi yok.
                  </p>
                ) : (
                  <ul className="mt-2 max-h-36 space-y-1.5 overflow-y-auto pr-1">
                    {driveZips.slice(0, 8).map((z) => (
                      <li
                        key={z.id}
                        className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5 text-xs last:border-b-0"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-mono text-[11px] font-medium text-[#0f172a]">
                            {z.name}
                          </p>
                          <p className="font-mono text-[10px] tabular-nums text-slate-500">
                            {(z.date || z.createdTime.slice(0, 10))} · {formatBytesTr(z.sizeBytes)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1">
                          {z.webViewLink && isSafeHttpUrl(z.webViewLink) && (
                            <a
                              href={z.webViewLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              title="Drive'da Aç"
                              className="rounded p-1.5 text-slate-600 hover:bg-slate-100 hover:text-[#0f172a]"
                            >
                              <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(z)}
                            title="Drive'dan Sil"
                            className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {/* Live Drive Photo Gallery */}
          <div className="border-t border-slate-200 pt-5">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-[#0f172a]">
                <span>Drive Fotoğraf Galerisi</span>
                <span className="font-mono text-xs font-normal tabular-nums text-slate-500">
                  ({filteredPhotos.length} / {drivePhotos.length})
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={gallerySiteFilter}
                  onChange={(e) => setGallerySiteFilter(e.target.value as SiteFilter)}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                >
                  <option value="all">Tüm Şantiyeler</option>
                  {SITES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label} ({s.tag})
                    </option>
                  ))}
                </select>

                <select
                  value={monthFilter}
                  onChange={(e) => setMonthFilter(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                >
                  <option value="all">Tüm Aylar</option>
                  {availableMonths.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>

                <select
                  value={tradeFilter}
                  onChange={(e) => setTradeFilter(e.target.value)}
                  className="rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                >
                  <option value="all">Tüm İmalat / Birimler</option>
                  {availableTrades.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>

                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Klasör, tarih veya not ara..."
                    className="w-48 rounded-md border border-slate-300 bg-white py-1.5 pl-8 pr-2.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                  />
                </div>
              </div>
            </div>

            {isLoadingDrive && drivePhotos.length === 0 ? (
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="overflow-hidden rounded-lg border border-slate-200 bg-white"
                  >
                    <div className="h-40 animate-pulse bg-slate-100" />
                    <div className="space-y-2 p-3">
                      <div className="h-3 w-3/4 animate-pulse rounded bg-slate-100" />
                      <div className="h-2.5 w-1/2 animate-pulse rounded bg-slate-100" />
                    </div>
                  </div>
                ))}
              </div>
            ) : filteredPhotos.length === 0 ? (
              <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center">
                <p className="text-sm font-semibold text-[#0f172a]">
                  {drivePhotos.length === 0
                    ? "Drive arşivinde henüz fotoğraf bulunmuyor"
                    : "Seçili filtrelere uyan fotoğraf bulunamadı"}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Yukarıdaki toplu yükleme formundan veya kartlardaki + Foto düğmelerinden fotoğraf
                  eklediğinizde otomatik klasörlenerek burada listelenir.
                </p>
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {filteredPhotos.map((photo) => {
                  const siteLabel = photo.site ? SITE_MAP[photo.site].label : 'Şantiye';
                  const dateText = photo.date || photo.createdTime.slice(0, 10);
                  return (
                    <article
                      key={photo.id}
                      className="overflow-hidden rounded-lg border border-slate-200 bg-white"
                    >
                      <DriveThumbnail
                        file={photo}
                        token={driveAccessToken}
                        onClick={(url) => void handleOpenLightbox(photo, url)}
                      />
                      <div className="p-3">
                        <div className="flex items-start justify-between gap-2">
                          <p className="truncate text-xs font-semibold text-[#0f172a]">
                            {photo.tradeOrUnit || photo.name}
                          </p>
                          <div className="flex shrink-0 items-center gap-1">
                            {photo.webViewLink && isSafeHttpUrl(photo.webViewLink) && (
                              <a
                                href={photo.webViewLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                title="Google Drive'da Aç"
                                className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-[#0f172a]"
                              >
                                <ExternalLink className="h-3.5 w-3.5" />
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(photo)}
                              title="Drive'dan Sil"
                              className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                          <span>{siteLabel}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{dateText}</span>
                          {photo.sizeBytes > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                {formatBytesTr(photo.sizeBytes)}
                              </span>
                            </>
                          )}
                        </p>

                        {photo.caption && (
                          <p className="mt-1.5 line-clamp-2 text-[11px] text-slate-600">
                            {photo.caption}
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lightbox Modal */}
      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="max-h-[92vh] w-full max-w-4xl overflow-hidden rounded-xl border border-slate-700 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-xs font-bold text-[#0f172a]">{lightbox.file.name}</p>
                {lightbox.file.folderPath && (
                  <p className="truncate font-mono text-[11px] text-slate-500">
                    {DRIVE_ROOT_FOLDER_NAME} / {lightbox.file.folderPath}
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {lightbox.file.webViewLink && isSafeHttpUrl(lightbox.file.webViewLink) && (
                  <a
                    href={lightbox.file.webViewLink}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-md border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-[#0f172a] hover:bg-slate-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Drive&apos;da Aç
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setDeleteTarget(lightbox.file)}
                  className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Sil
                </button>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  aria-label="Önizlemeyi kapat"
                  className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="relative flex min-h-[280px] items-center justify-center bg-slate-900">
              {lightbox.previewUrl ? (
                <img
                  src={lightbox.previewUrl}
                  alt={lightbox.file.name}
                  referrerPolicy="no-referrer"
                  className="max-h-[75vh] w-full object-contain"
                />
              ) : (
                <div className="flex flex-col items-center gap-2 py-12 text-slate-400">
                  <Loader2 className="h-6 w-6 animate-spin" />
                  <span className="text-xs">Fotoğraf Drive&apos;dan yükleniyor...</span>
                </div>
              )}
              {lightbox.loadingFull && lightbox.previewUrl && (
                <span className="absolute bottom-3 right-3 rounded bg-slate-950/75 px-2.5 py-1 text-[11px] text-white">
                  Tam çözünürlük yükleniyor...
                </span>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Mandatory Explicit Confirmation Dialog Before Deleting from Google Drive */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/75 p-4"
          onClick={() => !isDeleting && setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
              <div>
                <h3 className="text-sm font-bold text-[#0f172a]">
                  Google Drive&apos;dan Dosya Silinsin mi?
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  Aşağıdaki dosya Google Drive arşivinizden kalıcı olarak silinecektir. Bu işlem
                  geri alınamaz:
                </p>
                <div className="mt-2.5 rounded-md border border-slate-200 bg-slate-50 p-2.5 font-mono text-[11px] text-[#0f172a]">
                  <p className="break-all font-semibold">{deleteTarget.name}</p>
                  {deleteTarget.folderPath && (
                    <p className="mt-1 text-[10px] text-slate-500">
                      Klasör: {DRIVE_ROOT_FOLDER_NAME} / {deleteTarget.folderPath}
                    </p>
                  )}
                </div>
              </div>
            </div>

            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setDeleteTarget(null)}
                className="rounded-md border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                İptal
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => void handleConfirmDelete()}
                className="inline-flex items-center gap-1.5 rounded-md bg-red-600 px-4 py-2 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-50 cursor-pointer"
              >
                {isDeleting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Trash2 className="h-3.5 w-3.5" />
                )}
                {isDeleting ? 'Siliniyor...' : "Onayla ve Drive'dan Sil"}
              </button>
            </div>
          </div>
        </div>
      )}
    </CollapsibleSection>
  );
};
