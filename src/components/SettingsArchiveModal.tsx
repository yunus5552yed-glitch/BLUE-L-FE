import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  CheckCircle2,
  Cloud,
  CloudUpload,
  Download,
  Eye,
  RotateCcw,
  ShieldCheck,
  Upload,
  X,
} from 'lucide-react';
import {
  computeDashboardCounts,
  CreatedBackupPackage,
  formatBytesTr,
} from '../lib/backupEngine';
import { DEFAULT_CLOUD_URL } from '../lib/seedData';
import { DashboardState, RestorePreviewResult } from '../lib/types';

interface SettingsArchiveModalProps {
  open: boolean;
  onClose: () => void;
  cloudUrl: string;
  onSaveCloudUrl: (url: string) => void;
  onResetCloudUrl: () => void;
  onManualPull: () => Promise<void>;
  onManualPush: () => Promise<void>;
  state: DashboardState;
  isExporting: boolean;
  isInspecting: boolean;
  lastExport: CreatedBackupPackage | null;
  restorePreview: RestorePreviewResult | null;
  onDownloadZip: () => Promise<void>;
  onRoundTripZip: () => Promise<void>;
  onImportZip: (file: File) => Promise<void>;
  onConfirmRestore: () => Promise<void>;
  onCancelRestore: () => void;
  onResetToDefaults: () => Promise<void>;
  driveConnected: boolean;
  isUploadingZipToDrive: boolean;
  onUploadZipToDrive: () => Promise<void>;
  onConnectDrive: () => Promise<void>;
}

export const SettingsArchiveModal: React.FC<SettingsArchiveModalProps> = ({
  open,
  onClose,
  cloudUrl,
  onSaveCloudUrl,
  onResetCloudUrl,
  onManualPull,
  onManualPush,
  state,
  isExporting,
  isInspecting,
  lastExport,
  restorePreview,
  onDownloadZip,
  onRoundTripZip,
  onImportZip,
  onConfirmRestore,
  onCancelRestore,
  onResetToDefaults,
  driveConnected,
  isUploadingZipToDrive,
  onUploadZipToDrive,
  onConnectDrive,
}) => {
  const [urlDraft, setUrlDraft] = useState(cloudUrl);
  const [urlMessage, setUrlMessage] = useState<string | null>(null);
  const [urlError, setUrlError] = useState<string | null>(null);
  const zipInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const currentCounts = computeDashboardCounts(state);
  const previewCounts = restorePreview?.parsedState
    ? computeDashboardCounts(restorePreview.parsedState, restorePreview.restoredPhotos.length)
    : null;

  const handleSaveUrl = (e: React.FormEvent) => {
    e.preventDefault();
    setUrlError(null);
    setUrlMessage(null);
    try {
      onSaveCloudUrl(urlDraft);
      setUrlMessage('Bulut senkronizasyon adresi kaydedildi.');
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : 'Geçersiz URL.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div>
            <p className="text-xs font-medium text-slate-500">
              Bulut Senkronizasyon &amp; Çevrimdışı ZIP Arşiv Merkezi
            </p>
            <h2 className="mt-0.5 text-lg font-bold text-[#0f172a]">
              Ayarlar ve SHA-256 Arşiv Yönetimi
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Pencereyi kapat"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Cloud Sync URL Configuration */}
        <div className="mt-5 rounded-lg border border-slate-200 bg-slate-50 p-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-[#0f172a]">
            <Cloud className="h-4 w-4 text-[#d97706]" />
            Google Apps Script Bulut Bağlantısı (E-Tablo &amp; Drive Fotoğraf)
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Açılışta <code className="font-mono">GET ?action=pull</code> ile veri çekilir; değişikliklerde 1,5 sn sonra otomatik <code className="font-mono">POST</code> kaydı yapılır.
          </p>

          <form onSubmit={handleSaveUrl} className="mt-3 space-y-2.5">
            <input
              type="url"
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              placeholder={DEFAULT_CLOUD_URL}
              className="w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                className="rounded-md bg-[#0f172a] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                URL Kaydet
              </button>
              <button
                type="button"
                onClick={() => {
                  setUrlDraft(DEFAULT_CLOUD_URL);
                  onResetCloudUrl();
                  setUrlMessage('Varsayılan Apps Script adresi geri yüklendi.');
                }}
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Varsayılan URL
              </button>
              <button
                type="button"
                onClick={onManualPull}
                className="rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0f172a] hover:bg-slate-100 cursor-pointer"
              >
                Buluttan Çek (Pull)
              </button>
              <button
                type="button"
                onClick={onManualPush}
                className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
              >
                Buluta Yaz (Push)
              </button>
            </div>
            {urlMessage && <p className="text-xs font-medium text-emerald-700">{urlMessage}</p>}
            {urlError && <p className="text-xs font-medium text-red-700">{urlError}</p>}
          </form>
        </div>

        {/* Local ZIP + SHA-256 Archive & Restore Preview */}
        <div className="mt-5 rounded-lg border border-slate-200 bg-white p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#0f172a]">
              <Archive className="h-4 w-4 text-[#d97706]" />
              Yerel ZIP Arşiv &amp; SHA-256 Geri Yükleme Önizleme
            </div>
            <span className="text-[11px] text-slate-500">JSON + 2 CSV + Gerçek Fotoğraflar + Manifest</span>
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={isExporting}
              onClick={onDownloadZip}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#d97706] px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-50 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              {isExporting ? 'ZIP Hazırlanıyor...' : 'Tam Arşiv ZIP İndir'}
            </button>
            <button
              type="button"
              disabled={isInspecting}
              onClick={() => zipInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#0f172a] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              {isInspecting ? 'Doğrulanıyor...' : 'ZIP İçe Aktar ve Önizle'}
            </button>
            <button
              type="button"
              disabled={isExporting || isInspecting}
              onClick={onRoundTripZip}
              className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0f172a] hover:bg-slate-50 cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5 text-slate-500" />
              Üret ve Önizle
            </button>
            <button
              type="button"
              disabled={isUploadingZipToDrive || isExporting}
              onClick={() => (driveConnected ? void onUploadZipToDrive() : void onConnectDrive())}
              className="inline-flex items-center gap-1.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50 cursor-pointer"
            >
              <CloudUpload className="h-3.5 w-3.5 text-[#d97706]" />
              {isUploadingZipToDrive
                ? "Drive'a Yükleniyor..."
                : driveConnected
                ? "ZIP'i Google Drive'a Kaydet"
                : 'Google Drive Bağla'}
            </button>
            <input
              ref={zipInputRef}
              type="file"
              accept=".zip,application/zip"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  await onImportZip(f);
                  e.target.value = '';
                }
              }}
            />
          </div>

          {lastExport && (
            <div className="mt-3 rounded border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-600">
              Son arşiv: {lastExport.fileName} ({formatBytesTr(lastExport.uint8Array.byteLength)}) · SHA-256:{' '}
              {lastExport.manifestSha256.slice(0, 24)}…
            </div>
          )}

          {restorePreview && (
            <div className="mt-4 space-y-3 rounded-lg border border-slate-300 bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#0f172a]">
                  {restorePreview.valid ? (
                    <ShieldCheck className="h-4 w-4 text-emerald-700" />
                  ) : (
                    <AlertTriangle className="h-4 w-4 text-red-600" />
                  )}
                  {restorePreview.valid
                    ? 'SHA-256 Doğrulandı — Onaylamadan Veriler Değişmez'
                    : 'Doğrulama Başarısız'}
                </div>
                <span className="font-mono text-[11px] text-slate-500">
                  {restorePreview.archiveFileName}
                </span>
              </div>

              {!restorePreview.valid && (
                <ul className="list-disc pl-4 text-xs text-red-700">
                  {restorePreview.errors.map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                </ul>
              )}

              {previewCounts && (
                <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 font-mono tabular-nums">
                  <div className="rounded border border-slate-200 bg-white p-2">
                    <div className="font-sans text-[11px] text-slate-500">İmalat Grubu</div>
                    <strong>{previewCounts.tradeGroups}</strong> (Mevcut: {currentCounts.tradeGroups})
                  </div>
                  <div className="rounded border border-slate-200 bg-white p-2">
                    <div className="font-sans text-[11px] text-slate-500">Matris Satırı</div>
                    <strong>{previewCounts.matrixRows}</strong> (Eksik: {previewCounts.openIssues})
                  </div>
                  <div className="rounded border border-slate-200 bg-white p-2">
                    <div className="font-sans text-[11px] text-slate-500">Beton / Demir</div>
                    <strong>
                      {previewCounts.concreteItems} / {previewCounts.rebarItems}
                    </strong>
                  </div>
                  <div className="rounded border border-slate-200 bg-white p-2">
                    <div className="font-sans text-[11px] text-slate-500">Not / Fotoğraf</div>
                    <strong>
                      {previewCounts.siteNotes} / {previewCounts.photoFiles}
                    </strong>
                  </div>
                </div>
              )}

              {restorePreview.restoredPhotos.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {restorePreview.restoredPhotos.map((p) => (
                    <div key={p.id} className="w-28 overflow-hidden rounded border border-slate-200 bg-white">
                      <img
                        src={p.objectUrl}
                        alt={p.label}
                        referrerPolicy="no-referrer"
                        className="h-20 w-full object-cover"
                      />
                      <div className="truncate px-1.5 py-1 font-mono text-[10px] text-slate-600">
                        {p.label}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={onCancelRestore}
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                >
                  İptal Et
                </button>
                <button
                  type="button"
                  disabled={!restorePreview.valid}
                  onClick={onConfirmRestore}
                  className="inline-flex items-center gap-1 rounded-md bg-[#d97706] px-4 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-40 cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Onayla ve Geri Yükle
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Reset to defaults */}
        <div className="mt-5 flex items-center justify-between gap-4 border-t border-slate-200 pt-4 text-xs text-slate-500">
          <span>Tüm yerel veriler tarayıcıda ve bağlı bulut E-Tablo'da senkronize edilir.</span>
          <button
            type="button"
            onClick={onResetToDefaults}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Varsayılan Kayıtlara Dön
          </button>
        </div>
      </div>
    </div>
  );
};
