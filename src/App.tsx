/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Check,
  ChevronsDownUp,
  ChevronsUpDown,
  Cloud,
  Copy,
  Loader2,
  Printer,
  Settings,
} from 'lucide-react';
import { BoqCalculatorsSection } from './components/BoqCalculatorsSection';
import { DailyTradesSection } from './components/DailyTradesSection';
import { DriveArchiveSection, PendingLocalPhotoItem } from './components/DriveArchiveSection';
import { GeminiWorkshopSection } from './components/GeminiWorkshopSection';
import { OfficeMatrixSection } from './components/OfficeMatrixSection';
import { SettingsArchiveModal } from './components/SettingsArchiveModal';
import { SiteNotebookSection } from './components/SiteNotebookSection';
import { WorkScheduleSection } from './components/WorkScheduleSection';
import {
  computeDashboardCounts,
  createDashboardZip,
  CreatedBackupPackage,
  inspectDashboardZip,
  revokeRestorePreviewUrls,
  triggerZipDownload,
} from './lib/backupEngine';
import {
  compressImageToJpeg,
  loadCloudUrl,
  pullFromCloud,
  pushToCloud,
  resetCloudUrl,
  saveCloudUrl,
  uploadPhotoToCloud,
} from './lib/cloudSync';
import {
  buildStandardPhotoFileName,
  deleteDriveArchiveFile,
  DriveAuthExpiredError,
  initDriveAuth,
  listDriveArchiveFiles,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  uploadPhotoToGoogleDrive,
  uploadZipToGoogleDrive,
} from './lib/googleDrive';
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
  computeSiteBoqSummary,
  createDefaultRoughInChecklist,
  createInitialRoughInTemplates,
  createInitialScheduleItems,
  ensureRoughInTemplates,
  ensureScheduleItems,
  ensureSiteWorkTrackingRows,
  getRowProgressPercent,
} from './lib/seedData';
import {
  clearAllPhotoBinaries,
  loadAttachmentBytes,
  loadLocalDashboardState,
  resetLocalDashboardState,
  saveLocalDashboardState,
  savePhotoBinary,
} from './lib/storage';
import {
  CloudSyncStatus,
  DashboardState,
  DriveArchiveFile,
  GeneralBoqItem,
  MATRIX_COLUMNS,
  MatrixCheckKey,
  MatrixRow,
  MatrixStatus,
  PhotoAttachment,
  RebarItem,
  RestorePreviewResult,
  RoughInTemplate,
  ScheduleItem,
  SITE_MAP,
  SiteFilter,
  SiteId,
  SiteNote,
  SITES,
} from './lib/types';

async function copyToClipboardSafe(text: string): Promise<boolean> {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below
    }
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.focus();
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return ok;
  } catch {
    return false;
  }
}

function buildDailyWhatsAppReport(
  state: DashboardState,
  activeSite: SiteFilter,
  expandedCompletedIds: Record<string, boolean>
): string {
  const dateStr = new Date().toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  const targetSites = activeSite === 'all' ? SITES : [SITE_MAP[activeSite]];
  const headerTitle =
    activeSite === 'all'
      ? `BLUE LİFE & PRİME OFİS — Günlük Şantiye Raporu (${dateStr})`
      : `${SITE_MAP[activeSite].label} (${SITE_MAP[activeSite].tag}) — Günlük Şantiye Raporu (${dateStr})`;

  const lines: string[] = [`🏗️ *${headerTitle}*`, ''];

  for (const s of targetSites) {
    const groups = state.tradeGroups.filter((g) => g.site === s.id);
    const activeGroups = groups.filter((g) => {
      const hasVisibleCompleted =
        Boolean(expandedCompletedIds[g.id]) && g.completedTasks.length > 0;
      return (
        g.headcount > 0 ||
        g.activeTasks.length > 0 ||
        hasVisibleCompleted ||
        g.fieldNote.trim().length > 0
      );
    });
    const totalPeople = groups.reduce((acc, g) => acc + g.headcount, 0);

    lines.push(`📍 *${s.label} (${s.tag})* — Toplam ${totalPeople} Kişi`);
    const siteMatrixRows = state.matrixRows.filter((r) => (r.site ?? 'prime-ofis') === s.id);
    if (siteMatrixRows.length > 0) {
      const unitPool = siteMatrixRows.filter((r) => r.kind === 'ofis');
      const pool = unitPool.length > 0 ? unitPool : siteMatrixRows;
      const avgPct = Math.round(
        pool.reduce((sum, r) => sum + getRowProgressPercent(r), 0) / pool.length
      );
      let openIssueCount = 0;
      for (const r of siteMatrixRows) {
        for (const col of MATRIX_COLUMNS) {
          if (r.checks[col.key] === 'Eksik / Revizyon') openIssueCount += 1;
        }
      }
      lines.push(
        `📊 İş Takibi Kabul: *%${avgPct}* (${siteMatrixRows.length} birim) · Açık Eksik: *${openIssueCount}*`
      );
    }

    if (activeGroups.length === 0) {
      lines.push('• Kayıtlı aktif imalat grubu yok.');
    } else {
      for (const g of activeGroups) {
        const showCompleted =
          g.completedTasks.length > 0 && Boolean(expandedCompletedIds[g.id]);
        lines.push(`🔹 *${g.tradeName.toLocaleUpperCase('tr-TR')}* (${g.headcount} kişi)`);
        if (g.activeTasks.length > 0) {
          lines.push('  ⏳ *Devam Eden / Planlanan:*');
          g.activeTasks.forEach((t) =>
            lines.push(`   - ${t.isChiefNote ? '👷 *[ŞEF]* ' : ''}${t.text}`)
          );
        }
        if (showCompleted) {
          lines.push('  ✅ *Tamamlananlar:*');
          g.completedTasks.forEach((c) =>
            lines.push(`   - ${c.isChiefNote ? '👷 *[ŞEF]* ' : ''}${c.text} (${c.completedAt})`)
          );
        }
        if (g.fieldNote.trim()) {
          lines.push(`  📝 _Not:_ ${g.fieldNote.trim()}`);
        }
      }
    }

    const urgentNotes = state.siteNotes.filter((n) => n.site === s.id && n.category === 'Acil');
    if (urgentNotes.length > 0) {
      lines.push('  🚨 *Acil Notlar:*');
      urgentNotes.forEach((n) =>
        lines.push(`   - *${n.title}:*${n.body ? ` ${n.body}` : ''}`)
      );
    }

    const pinnedOtherNotes = state.siteNotes.filter(
      (n) => n.site === s.id && n.pinned && n.category !== 'Acil'
    );
    if (pinnedOtherNotes.length > 0) {
      lines.push('  📌 *Sabit Notlar:*');
      pinnedOtherNotes.forEach((n) =>
        lines.push(`   - *${n.title}:*${n.body ? ` ${n.body}` : ''}`)
      );
    }

    if (siteMatrixRows.length > 0) {
      const matrixIssues = siteMatrixRows
        .map((r) => ({
          row: r,
          cols: MATRIX_COLUMNS.filter((c) => r.checks[c.key] === 'Eksik / Revizyon').map(
            (c) => c.shortLabel
          ),
        }))
        .filter((x) => x.cols.length > 0);
      if (matrixIssues.length > 0) {
        lines.push('  🔧 *İş Takibi Açık Eksikler:*');
        matrixIssues.slice(0, 10).forEach(({ row, cols }) => {
          lines.push(`   - ${row.floorLabel} ${row.unitLabel} (${row.bbCode}): ${cols.join(', ')}`);
        });
      }
    }

    const siteBoq = computeSiteBoqSummary(state, s.id);
    if (siteBoq.m2WithWaste > 0 || siteBoq.m3WithWaste > 0 || siteBoq.tonWithWaste > 0) {
      lines.push(
        `  📐 *Metraj:* ${siteBoq.m2WithWaste.toLocaleString('tr-TR', {
          minimumFractionDigits: 1,
          maximumFractionDigits: 2,
        })} m² · ${siteBoq.m3WithWaste.toLocaleString('tr-TR', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })} m³ · ${siteBoq.tonWithWaste.toLocaleString('tr-TR', {
          minimumFractionDigits: 3,
          maximumFractionDigits: 3,
        })} ton`
      );
    }

    lines.push('');
  }

  return lines.join('\n').trim();
}

function buildMatrixRowWorkOrder(row: MatrixRow): string {
  const issues = MATRIX_COLUMNS.filter((c) => row.checks[c.key] === 'Eksik / Revizyon').map(
    (c) => c.label
  );
  const ongoing = MATRIX_COLUMNS.filter((c) => row.checks[c.key] === 'Devam Ediyor').map(
    (c) => c.label
  );
  const pct = getRowProgressPercent(row);
  const siteMeta = SITE_MAP[row.site ?? 'prime-ofis'];

  const lines: string[] = [
    `🔧 *${siteMeta.label} (${siteMeta.tag}) — WA İŞ EMRİ*`,
    `📍 *Birim:* ${row.floorLabel} · ${row.unitLabel} (${row.bbCode})`,
    `📊 *Kabul İlerlemesi:* %${pct}`,
  ];
  if (row.criticalNote.trim()) {
    lines.push(`⚠️ *Kritik Kontrol:* ${row.criticalNote.trim()}`);
  }
  if (issues.length > 0) {
    lines.push(`🚨 *Eksik / Revizyon:* ${issues.join(', ')}`);
  }
  if (ongoing.length > 0) {
    lines.push(`⏳ *Devam Eden:* ${ongoing.join(', ')}`);
  }
  if (row.fieldNote.trim()) {
    lines.push(`📝 *Saha Notu:* ${row.fieldNote.trim()}`);
  }
  lines.push(`📅 *Tarih:* ${new Date().toLocaleDateString('tr-TR')}`);
  return lines.join('\n');
}

type SectionKey =
  | 'bolum-1'
  | 'bolum-2'
  | 'bolum-3'
  | 'bolum-4'
  | 'bolum-5'
  | 'bolum-6'
  | 'bolum-7';

const SECTION_PREF_KEY = 'bluelife_panel_open_sections_v1';

const DEFAULT_OPEN_SECTIONS: Record<SectionKey, boolean> = {
  'bolum-1': true,
  'bolum-2': false,
  'bolum-3': false,
  'bolum-4': false,
  'bolum-5': false,
  'bolum-6': false,
  'bolum-7': false,
};

function loadSectionOpenPrefs(): Record<SectionKey, boolean> {
  try {
    const raw = localStorage.getItem(SECTION_PREF_KEY);
    if (!raw) return DEFAULT_OPEN_SECTIONS;
    const parsed = JSON.parse(raw) as Partial<Record<SectionKey, boolean>>;
    return { ...DEFAULT_OPEN_SECTIONS, ...parsed };
  } catch {
    return DEFAULT_OPEN_SECTIONS;
  }
}

export default function App() {
  const [state, setState] = useState<DashboardState>(() => loadLocalDashboardState());
  const [activeSite, setActiveSite] = useState<SiteFilter>('prime-ofis');
  const [openSections, setOpenSections] = useState<Record<SectionKey, boolean>>(() =>
    loadSectionOpenPrefs()
  );
  const [expandedCompletedIds, setExpandedCompletedIds] = useState<Record<string, boolean>>({});
  const [cloudUrl, setCloudUrl] = useState<string>(() => loadCloudUrl());
  const [syncStatus, setSyncStatus] = useState<CloudSyncStatus>('idle');
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [uploadingTargetId, setUploadingTargetId] = useState<string | null>(null);
  const [waCopied, setWaCopied] = useState(false);
  const [printTemplateMode, setPrintTemplateMode] = useState(false);

  // Settings & ZIP Archive modal state
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isInspecting, setIsInspecting] = useState(false);
  const [lastExport, setLastExport] = useState<CreatedBackupPackage | null>(null);
  const [restorePreview, setRestorePreview] = useState<RestorePreviewResult | null>(null);

  // Direct Google Drive OAuth & Archive state (access token held strictly in memory)
  const [isCheckingDriveAuth, setIsCheckingDriveAuth] = useState(true);
  const [isSigningInDrive, setIsSigningInDrive] = useState(false);
  const [driveUser, setDriveUser] = useState<User | null>(null);
  const [driveToken, setDriveToken] = useState<string | null>(null);
  const [driveAuthNotice, setDriveAuthNotice] = useState<string | null>(null);
  const [driveRootFolderUrl, setDriveRootFolderUrl] = useState<string | undefined>(undefined);
  const [drivePhotos, setDrivePhotos] = useState<DriveArchiveFile[]>([]);
  const [driveZips, setDriveZips] = useState<DriveArchiveFile[]>([]);
  const [isLoadingDrive, setIsLoadingDrive] = useState(false);
  const [driveError, setDriveError] = useState<string | null>(null);
  const [isUploadingBatch, setIsUploadingBatch] = useState(false);
  const [batchProgressText, setBatchProgressText] = useState<string | null>(null);
  const [isSyncingPending, setIsSyncingPending] = useState(false);
  const [pendingSyncProgressText, setPendingSyncProgressText] = useState<string | null>(null);
  const [isUploadingZipToDrive, setIsUploadingZipToDrive] = useState(false);

  const hasMountedRef = useRef(false);
  const skipNextAutoSaveRef = useRef(true);
  const autoSaveTimerRef = useRef<number | null>(null);

  const showTemporaryNotice = useCallback((message: string) => {
    setSyncNotice(message);
  }, []);

  // Auto-pull latest cloud state on initial load
  const handleManualPull = useCallback(async () => {
    setSyncStatus('pulling');
    try {
      const result = await pullFromCloud(cloudUrl);
      if (result.state) {
        const alciCloudFlag = 'bluelife_prime_alci_cloud_synced_20261215';
        const kabaCloudFlag = 'bluelife_prime_kaba_cloud_synced_20261215';
        const sihhiCloudFlag = 'bluelife_prime_sihhi_cloud_synced_20261215';
        const elektrikCloudFlag = 'bluelife_prime_elektrik_cloud_synced_20261215';
        const sefCloudFlag = 'bluelife_prime_sef_cloud_synced_20261215';
        const orderCloudFlag = 'bluelife_prime_order_cloud_synced_20261215';
        const catiYalitimCloudFlag = 'bluelife_prime_cati_yalitim_cloud_synced_20261215';
        const suSihhiImalatCloudFlag = 'bluelife_prime_su_sihhi_imalat_cloud_synced_20261215';
        const sixStepOrderCloudFlag = 'bluelife_prime_six_step_order_cloud_synced_20261215';
        const sihhiIadeAydinlikCloudFlag = 'bluelife_sihhi_iade_aydinlik_dirsek_cloud_20261215';
        const primeMatrixCsvCloudFlag = 'bluelife_prime_matrix_csv_cloud_20261216';
        const elektrikSuOnlyCloudFlag = 'bluelife_elektrik_su_only_cloud_20261216';
        const needsAlciSync = (() => {
          try {
            return localStorage.getItem(alciCloudFlag) !== '1';
          } catch {
            return false;
          }
        })();
        const needsKabaSync = (() => {
          try {
            return localStorage.getItem(kabaCloudFlag) !== '1';
          } catch {
            return false;
          }
        })();
        const needsSihhiSync = (() => {
          try {
            return localStorage.getItem(sihhiCloudFlag) !== '1';
          } catch {
            return false;
          }
        })();
        const needsElektrikSync = (() => {
          try {
            return localStorage.getItem(elektrikCloudFlag) !== '1';
          } catch {
            return false;
          }
        })();
        const needsSefSync = (() => {
          try {
            return localStorage.getItem(sefCloudFlag) !== '1';
          } catch {
            return false;
          }
        })();
        const needsOrderSync = (() => {
          try {
            return localStorage.getItem(orderCloudFlag) !== '1';
          } catch {
            return false;
          }
        })();
        const needsCatiYalitimSync = (() => {
          try {
            return localStorage.getItem(catiYalitimCloudFlag) !== '1';
          } catch {
            return false;
          }
        })();
        const needsSuSihhiImalatSync = (() => {
          try {
            return localStorage.getItem(suSihhiImalatCloudFlag) !== '1';
          } catch {
            return false;
          }
        })();
        const needsSixStepOrderSync = (() => {
          try {
            return localStorage.getItem(sixStepOrderCloudFlag) !== '1';
          } catch {
            return false;
          }
        })();
        const needsSihhiIadeAydinlikSync = (() => {
          try {
            return localStorage.getItem(sihhiIadeAydinlikCloudFlag) !== '1';
          } catch {
            return false;
          }
        })();
        const needsPrimeMatrixCsvSync = (() => {
          try {
            return localStorage.getItem(primeMatrixCsvCloudFlag) !== '1';
          } catch {
            return false;
          }
        })();
        const needsElektrikSuOnlySync = (() => {
          try {
            return localStorage.getItem(elektrikSuOnlyCloudFlag) !== '1';
          } catch {
            return false;
          }
        })();

        let nextState = result.state;
        if (needsAlciSync) {
          nextState = applyPrimeAlciStatusUpdate(nextState);
          try {
            localStorage.setItem(alciCloudFlag, '1');
          } catch {
            // ignore
          }
        }
        if (needsKabaSync) {
          nextState = applyPrimeKabaSivaUpdate(nextState);
          try {
            localStorage.setItem(kabaCloudFlag, '1');
          } catch {
            // ignore
          }
        }
        if (needsSihhiSync) {
          nextState = applyPrimeSihhiUpdate(nextState);
          try {
            localStorage.setItem(sihhiCloudFlag, '1');
          } catch {
            // ignore
          }
        }
        if (needsElektrikSync) {
          nextState = applyPrimeElektrikUpdate(nextState);
          try {
            localStorage.setItem(elektrikCloudFlag, '1');
          } catch {
            // ignore
          }
        }
        if (needsSefSync) {
          nextState = applyPrimeSefChecksUpdate(nextState);
          try {
            localStorage.setItem(sefCloudFlag, '1');
          } catch {
            // ignore
          }
        }
        if (needsOrderSync) {
          nextState = applyPrimeTradeOrderUpdate(nextState);
          try {
            localStorage.setItem(orderCloudFlag, '1');
          } catch {
            // ignore
          }
        }
        if (needsCatiYalitimSync) {
          nextState = applyPrimeCatiYalitimUpdate(nextState);
          try {
            localStorage.setItem(catiYalitimCloudFlag, '1');
          } catch {
            // ignore
          }
        }
        if (needsSuSihhiImalatSync) {
          nextState = applyPrimeSuSihhiMergeAndImalatTitlesUpdate(nextState);
          try {
            localStorage.setItem(suSihhiImalatCloudFlag, '1');
          } catch {
            // ignore
          }
        }
        if (needsSixStepOrderSync) {
          nextState = applyPrimeSiteOrderSixStepsUpdate(nextState);
          try {
            localStorage.setItem(sixStepOrderCloudFlag, '1');
          } catch {
            // ignore
          }
        }
        if (needsSihhiIadeAydinlikSync) {
          nextState = applySihhiIadeAndAydinlikDirsekNoteUpdate(nextState);
          try {
            localStorage.setItem(sihhiIadeAydinlikCloudFlag, '1');
          } catch {
            // ignore
          }
        }
        if (needsPrimeMatrixCsvSync) {
          nextState = applyPrimeMatrixCsvSyncUpdate(nextState);
          try {
            localStorage.setItem(primeMatrixCsvCloudFlag, '1');
          } catch {
            // ignore
          }
        }
        if (needsElektrikSuOnlySync) {
          nextState = applyElektrikSuOnlyMatrixUpdate(nextState);
          try {
            localStorage.setItem(elektrikSuOnlyCloudFlag, '1');
          } catch {
            // ignore
          }
        }

        const needsAnySync =
          needsAlciSync ||
          needsKabaSync ||
          needsSihhiSync ||
          needsElektrikSync ||
          needsSefSync ||
          needsOrderSync ||
          needsCatiYalitimSync ||
          needsSuSihhiImalatSync ||
          needsSixStepOrderSync ||
          needsSihhiIadeAydinlikSync ||
          needsPrimeMatrixCsvSync ||
          needsElektrikSuOnlySync;
        skipNextAutoSaveRef.current = !needsAnySync;

        nextState = ensureRoughInTemplates(nextState);
        nextState = ensureSiteWorkTrackingRows(nextState);
        nextState = ensureScheduleItems(nextState);
        nextState = {
          ...nextState,
          boqItems: Array.isArray(nextState.boqItems) ? nextState.boqItems : [],
        };
        setState(nextState);
        saveLocalDashboardState(nextState);
        setSyncStatus('synced');
        showTemporaryNotice(
          needsAnySync
            ? 'Prime Ofis güncel imalat kayıtları uygulandı ve buluta kaydediliyor.'
            : 'Bulut E-Tablo verileri çekildi.'
        );
      } else {
        setSyncStatus('synced');
        if (result.rawMessage) showTemporaryNotice(result.rawMessage);
      }
    } catch {
      setSyncStatus('offline');
      showTemporaryNotice('Bulut bağlantısına ulaşılamadı; yerel yedek ile devam ediliyor.');
    }
  }, [cloudUrl, showTemporaryNotice]);

  useEffect(() => {
    void handleManualPull();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Immediate localStorage backup + 1.5s debounced cloud POST on any data change
  useEffect(() => {
    saveLocalDashboardState(state);

    if (!hasMountedRef.current) {
      hasMountedRef.current = true;
      return;
    }

    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }

    if (autoSaveTimerRef.current) {
      window.clearTimeout(autoSaveTimerRef.current);
    }

    setSyncStatus('saving');
    autoSaveTimerRef.current = window.setTimeout(async () => {
      try {
        await pushToCloud(cloudUrl, state);
        setSyncStatus('synced');
        showTemporaryNotice(`Buluta kaydedildi (${new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })})`);
      } catch {
        setSyncStatus('offline');
        showTemporaryNotice('Bulut kaydı başarısız; değişiklikler yerelde saklandı.');
      }
    }, 1500);

    return () => {
      if (autoSaveTimerRef.current) {
        window.clearTimeout(autoSaveTimerRef.current);
      }
    };
  }, [state, cloudUrl, showTemporaryNotice]);

  useEffect(() => {
    return () => {
      revokeRestorePreviewUrls(restorePreview);
    };
  }, [restorePreview]);

  useEffect(() => {
    const onAfterPrint = () => {
      setPrintTemplateMode(false);
    };
    window.addEventListener('afterprint', onAfterPrint);
    return () => window.removeEventListener('afterprint', onAfterPrint);
  }, []);

  const mutateState = useCallback((updater: (prev: DashboardState) => DashboardState) => {
    setState((prev) => ({
      ...updater(prev),
      updatedAt: new Date().toISOString(),
    }));
  }, []);

  const handleManualPush = async () => {
    setSyncStatus('saving');
    try {
      await pushToCloud(cloudUrl, state);
      setSyncStatus('synced');
      showTemporaryNotice('Bulut senkronizasyonu tamamlandı.');
    } catch {
      setSyncStatus('error');
      showTemporaryNotice('Bulut senkronizasyonu başarısız; URL veya interneti kontrol edin.');
    }
  };

  const handleDriveSessionExpired = useCallback((message?: string) => {
    setDriveToken(null);
    setDriveUser(null);
    setDriveError(null);
    setDriveAuthNotice(
      message || 'Google Drive oturum süresi doldu. Devam etmek için yeniden giriş yapın.'
    );
  }, []);

  const refreshDriveArchive = useCallback(
    async (tokenOverride?: string) => {
      const activeToken = tokenOverride || driveToken;
      if (!activeToken) return;
      setIsLoadingDrive(true);
      setDriveError(null);
      try {
        const result = await listDriveArchiveFiles(activeToken);
        setDriveRootFolderUrl(result.rootFolderUrl);
        setDrivePhotos(result.photos);
        setDriveZips(result.zips);
      } catch (err) {
        if (err instanceof DriveAuthExpiredError) {
          handleDriveSessionExpired(err.message);
        } else {
          setDriveError(
            err instanceof Error ? err.message : 'Google Drive arşivi yüklenemedi.'
          );
        }
      } finally {
        setIsLoadingDrive(false);
      }
    },
    [driveToken, handleDriveSessionExpired]
  );

  useEffect(() => {
    const unsubscribe = initDriveAuth(
      (signedInUser, accessToken) => {
        setDriveUser(signedInUser);
        setDriveToken(accessToken);
        setDriveAuthNotice(null);
        setIsCheckingDriveAuth(false);
        void refreshDriveArchive(accessToken);
      },
      () => {
        setDriveUser(null);
        setDriveToken(null);
        setDrivePhotos([]);
        setDriveZips([]);
        setDriveRootFolderUrl(undefined);
        setIsCheckingDriveAuth(false);
      }
    );
    return unsubscribe;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSignInDrive = async () => {
    setIsSigningInDrive(true);
    setDriveAuthNotice(null);
    setDriveError(null);
    try {
      const result = await signInWithGoogleDrive();
      setDriveUser(result.user);
      setDriveToken(result.accessToken);
      showTemporaryNotice('Google Drive bağlantısı kuruldu.');
      await refreshDriveArchive(result.accessToken);
    } catch {
      setDriveAuthNotice(
        'Google girişi iptal edildi veya açılır pencere engellendi. Lütfen tekrar deneyin.'
      );
    } finally {
      setIsSigningInDrive(false);
    }
  };

  const handleSignOutDrive = async () => {
    await signOutGoogleDrive();
    setDriveUser(null);
    setDriveToken(null);
    setDrivePhotos([]);
    setDriveZips([]);
    setDriveRootFolderUrl(undefined);
    showTemporaryNotice('Google Drive oturumu kapatıldı.');
  };

  // Shared compressed photo upload:
  // 1) If Google Drive is connected -> uploads straight to BLUE LİFE ŞANTİYE ARŞİVİ / Şantiye / YYYY-MM / İmalat
  // 2) Otherwise falls back to Apps Script uploadPhoto or local IndexedDB queue ("Drive Bekliyor")
  const processAndUploadPhoto = async (
    targetId: string,
    site: SiteId,
    file: File,
    tradeOrUnit = 'Genel Saha',
    caption?: string
  ): Promise<PhotoAttachment> => {
    setUploadingTargetId(targetId);
    const today = new Date().toISOString().slice(0, 10);
    const photoId = `ph-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    try {
      const compressed = await compressImageToJpeg(file, 1400, 0.82);
      const standardFileName = buildStandardPhotoFileName(site, today, tradeOrUnit);
      await savePhotoBinary(photoId, compressed.bytes, 'image/jpeg');

      if (driveToken) {
        try {
          const uploaded = await uploadPhotoToGoogleDrive(driveToken, {
            site,
            date: today,
            tradeOrUnit,
            fileName: standardFileName,
            caption,
            bytes: compressed.bytes,
          });
          setDrivePhotos((prev) => [uploaded, ...prev]);
          showTemporaryNotice(
            `Google Drive'a arşivlendi: ${uploaded.folderPath || tradeOrUnit}`
          );
          return {
            id: photoId,
            localId: photoId,
            fileName: uploaded.name,
            date: today,
            site,
            driveFileId: uploaded.id,
            driveFolderPath: uploaded.folderPath,
            tradeOrUnit,
            caption,
            thumbUrl: uploaded.thumbnailLink,
            viewUrl: uploaded.webViewLink,
            archivePath: `photos/${uploaded.name}`,
            source: 'drive',
          };
        } catch (err) {
          if (err instanceof DriveAuthExpiredError) {
            handleDriveSessionExpired(err.message);
          } else {
            showTemporaryNotice(
              'Drive yüklemesi tamamlanamadı; fotoğraf yerelde kuyruğa alındı.'
            );
          }
          return {
            id: photoId,
            localId: photoId,
            fileName: standardFileName,
            date: today,
            site,
            tradeOrUnit,
            caption,
            archivePath: `photos/${standardFileName}`,
            source: 'local',
          };
        }
      }

      const uploadRes = await uploadPhotoToCloud(cloudUrl, {
        site,
        date: today,
        fileName: standardFileName,
        dataUrl: compressed.dataUrl,
      });

      if (uploadRes.uploadedToDrive) {
        showTemporaryNotice(`Fotoğraf Drive'a yüklendi: ${standardFileName}`);
        return {
          id: photoId,
          localId: photoId,
          fileName: standardFileName,
          date: today,
          site,
          tradeOrUnit,
          caption,
          thumbUrl: uploadRes.thumbUrl,
          viewUrl: uploadRes.viewUrl,
          archivePath: `photos/${standardFileName}`,
          source: 'drive',
        };
      } else {
        if (uploadRes.errorMessage) showTemporaryNotice(uploadRes.errorMessage);
        return {
          id: photoId,
          localId: photoId,
          fileName: standardFileName,
          date: today,
          site,
          tradeOrUnit,
          caption,
          archivePath: `photos/${standardFileName}`,
          source: 'local',
        };
      }
    } finally {
      setUploadingTargetId(null);
    }
  };

  // Pending offline/local photos across all cards waiting to be archived to Google Drive
  const pendingLocalPhotos = useMemo<PendingLocalPhotoItem[]>(() => {
    const items: PendingLocalPhotoItem[] = [];
    for (const g of state.tradeGroups) {
      for (const p of g.photos) {
        if (p.source === 'local') {
          items.push({
            photo: p,
            section: 'trade',
            targetId: g.id,
            targetLabel: p.tradeOrUnit || g.tradeName,
          });
        }
      }
    }
    for (const r of state.matrixRows) {
      for (const p of r.photos) {
        if (p.source === 'local') {
          items.push({
            photo: p,
            section: 'matrix',
            targetId: r.id,
            targetLabel: p.tradeOrUnit || `${r.floorLabel} ${r.unitLabel} (${r.bbCode})`,
          });
        }
      }
    }
    for (const n of state.siteNotes) {
      for (const p of n.photos) {
        if (p.source === 'local') {
          items.push({
            photo: p,
            section: 'note',
            targetId: n.id,
            targetLabel: p.tradeOrUnit || `Şantiye Notları - ${n.category}`,
          });
        }
      }
    }
    return items;
  }, [state.tradeGroups, state.matrixRows, state.siteNotes]);

  const handleSyncPendingLocalPhotos = async () => {
    if (!driveToken || pendingLocalPhotos.length === 0) return;
    setIsSyncingPending(true);
    let uploadedCount = 0;
    const total = pendingLocalPhotos.length;
    try {
      for (let i = 0; i < total; i++) {
        const item = pendingLocalPhotos[i];
        setPendingSyncProgressText(
          `${i + 1} / ${total} fotoğraf Drive'a aktarılıyor (${item.targetLabel})...`
        );
        const binary = await loadAttachmentBytes(item.photo);
        if (!binary || binary.bytes.byteLength === 0) continue;

        const uploaded = await uploadPhotoToGoogleDrive(driveToken, {
          site: item.photo.site,
          date: item.photo.date,
          tradeOrUnit: item.targetLabel,
          fileName: item.photo.fileName,
          caption: item.photo.caption,
          bytes: binary.bytes,
        });
        uploadedCount++;
        setDrivePhotos((prev) => [uploaded, ...prev]);

        const upgradePhoto = (p: PhotoAttachment): PhotoAttachment =>
          p.id === item.photo.id
            ? {
                ...p,
                fileName: uploaded.name,
                driveFileId: uploaded.id,
                driveFolderPath: uploaded.folderPath,
                tradeOrUnit: item.targetLabel,
                thumbUrl: uploaded.thumbnailLink,
                viewUrl: uploaded.webViewLink,
                source: 'drive',
              }
            : p;

        mutateState((prev) => ({
          ...prev,
          tradeGroups:
            item.section === 'trade'
              ? prev.tradeGroups.map((g) =>
                  g.id === item.targetId ? { ...g, photos: g.photos.map(upgradePhoto) } : g
                )
              : prev.tradeGroups,
          matrixRows:
            item.section === 'matrix'
              ? prev.matrixRows.map((r) =>
                  r.id === item.targetId ? { ...r, photos: r.photos.map(upgradePhoto) } : r
                )
              : prev.matrixRows,
          siteNotes:
            item.section === 'note'
              ? prev.siteNotes.map((n) =>
                  n.id === item.targetId ? { ...n, photos: n.photos.map(upgradePhoto) } : n
                )
              : prev.siteNotes,
        }));
      }
      showTemporaryNotice(`${uploadedCount} bekleyen fotoğraf Google Drive'a arşivlendi.`);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        handleDriveSessionExpired(err.message);
      } else {
        setDriveError(
          err instanceof Error ? err.message : 'Bekleyen fotoğraflar aktarılırken hata oluştu.'
        );
      }
    } finally {
      setIsSyncingPending(false);
      setPendingSyncProgressText(null);
    }
  };

  const handleBatchUploadPhotos = async (params: {
    site: SiteId;
    date: string;
    tradeOrUnit: string;
    caption: string;
    files: File[];
  }) => {
    if (!driveToken || params.files.length === 0) return;
    setIsUploadingBatch(true);
    setDriveError(null);
    const total = params.files.length;
    let uploadedCount = 0;
    try {
      for (let i = 0; i < total; i++) {
        const f = params.files[i];
        setBatchProgressText(
          `${i + 1} / ${total} fotoğraf sıkıştırılıp Drive'a yükleniyor (${f.name})...`
        );
        const compressed = await compressImageToJpeg(f, 1400, 0.82);
        const standardName = buildStandardPhotoFileName(
          params.site,
          params.date,
          params.tradeOrUnit
        );
        const uploaded = await uploadPhotoToGoogleDrive(driveToken, {
          site: params.site,
          date: params.date,
          tradeOrUnit: params.tradeOrUnit,
          fileName: standardName,
          caption: params.caption,
          bytes: compressed.bytes,
        });
        uploadedCount++;
        setDrivePhotos((prev) => [uploaded, ...prev]);
      }
      showTemporaryNotice(
        `${uploadedCount} fotoğraf Google Drive'da "${params.tradeOrUnit}" klasörüne arşivlendi.`
      );
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        handleDriveSessionExpired(err.message);
      } else {
        setDriveError(
          err instanceof Error ? err.message : 'Toplu fotoğraf yükleme sırasında hata oluştu.'
        );
      }
    } finally {
      setIsUploadingBatch(false);
      setBatchProgressText(null);
    }
  };

  const handleUploadMonthlyZipToDrive = async () => {
    if (!driveToken) return;
    setIsUploadingZipToDrive(true);
    setDriveError(null);
    try {
      const pkg = await createDashboardZip(state);
      setLastExport(pkg);
      const counts = computeDashboardCounts(state);
      const summaryText = `BLUE LIFE & PRIME OFIS Tam Arşiv (${counts.tradeGroups} imalat, ${counts.matrixRows} matris, ${counts.siteNotes} not, ${counts.photoFiles} yerel fotoğraf)`;
      const uploadedZip = await uploadZipToGoogleDrive(driveToken, {
        fileName: pkg.fileName,
        bytes: pkg.uint8Array,
        sha256: pkg.manifestSha256,
        summaryText,
      });
      setDriveZips((prev) => [uploadedZip, ...prev]);
      showTemporaryNotice(`Aylık tam ZIP arşivi Google Drive'a kaydedildi: ${uploadedZip.name}`);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        handleDriveSessionExpired(err.message);
      } else {
        setDriveError(
          err instanceof Error ? err.message : "ZIP arşivi Google Drive'a yüklenemedi."
        );
      }
    } finally {
      setIsUploadingZipToDrive(false);
    }
  };

  const handleDeleteDriveFile = async (file: DriveArchiveFile) => {
    if (!driveToken) return;
    try {
      await deleteDriveArchiveFile(driveToken, file.id);
      if (file.kind === 'zip') {
        setDriveZips((prev) => prev.filter((z) => z.id !== file.id));
      } else {
        setDrivePhotos((prev) => prev.filter((p) => p.id !== file.id));
        mutateState((prev) => ({
          ...prev,
          tradeGroups: prev.tradeGroups.map((g) => ({
            ...g,
            photos: g.photos.filter((p) => p.driveFileId !== file.id),
          })),
          matrixRows: prev.matrixRows.map((r) => ({
            ...r,
            photos: r.photos.filter((p) => p.driveFileId !== file.id),
          })),
          siteNotes: prev.siteNotes.map((n) => ({
            ...n,
            photos: n.photos.filter((p) => p.driveFileId !== file.id),
          })),
        }));
      }
      showTemporaryNotice(`Dosya Google Drive'dan silindi: ${file.name}`);
    } catch (err) {
      if (err instanceof DriveAuthExpiredError) {
        handleDriveSessionExpired(err.message);
      } else {
        setDriveError(err instanceof Error ? err.message : "Dosya Drive'dan silinemedi.");
      }
    }
  };

  // Live 4 KPI computations
  const kpis = useMemo(() => {
    const activeMatrixRows =
      activeSite === 'all'
        ? state.matrixRows
        : state.matrixRows.filter((r) => (r.site ?? 'prime-ofis') === activeSite);
    const officeRows = activeMatrixRows.filter((r) => r.kind === 'ofis');
    const percentPool = officeRows.length > 0 ? officeRows : activeMatrixRows;
    const avgOfficeAccept = percentPool.length
      ? Math.round(
          percentPool.reduce((acc, row) => acc + getRowProgressPercent(row), 0) / percentPool.length
        )
      : 0;

    let openIssues = 0;
    for (const r of activeMatrixRows) {
      for (const c of MATRIX_COLUMNS) {
        if (r.checks[c.key] === 'Eksik / Revizyon') openIssues++;
      }
    }

    const activeTradeGroups =
      activeSite === 'all'
        ? state.tradeGroups
        : state.tradeGroups.filter((g) => g.site === activeSite);
    const totalPeople = activeTradeGroups.reduce((sum, g) => sum + g.headcount, 0);

    const { m2WithWaste, m3WithWaste, tonWithWaste } = computeSiteBoqSummary(state, activeSite);

    return {
      avgOfficeAccept,
      matrixRowCount: activeMatrixRows.length,
      openIssues,
      activeTradeCount: activeTradeGroups.length,
      totalPeople,
      m2WithWaste,
      m3WithWaste,
      tonWithWaste,
    };
  }, [state, activeSite]);

  // Persist collapsible section preferences
  useEffect(() => {
    try {
      localStorage.setItem(SECTION_PREF_KEY, JSON.stringify(openSections));
    } catch {
      // ignore
    }
  }, [openSections]);

  const toggleSection = useCallback((key: SectionKey) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  }, []);

  const allSectionsOpen = useMemo(
    () => Object.values(openSections).every(Boolean),
    [openSections]
  );

  const toggleAllSections = useCallback(() => {
    setOpenSections((prev) => {
      const nextOpen = !Object.values(prev).every(Boolean);
      return {
        'bolum-1': true,
        'bolum-2': nextOpen,
        'bolum-3': nextOpen,
        'bolum-4': nextOpen,
        'bolum-5': nextOpen,
        'bolum-6': nextOpen,
        'bolum-7': nextOpen,
      };
    });
  }, []);

  const jumpToSection = useCallback((key: SectionKey) => {
    setOpenSections((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        document.getElementById(key)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 40);
    });
  }, []);

  const handleToggleCompletedGroup = useCallback((groupId: string) => {
    setExpandedCompletedIds((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  }, []);

  const handleToggleAllCompleted = useCallback((show: boolean, groupIds: string[]) => {
    setExpandedCompletedIds((prev) => {
      const next = { ...prev };
      for (const id of groupIds) {
        next[id] = show;
      }
      return next;
    });
  }, []);

  // Top Bar WhatsApp copy
  const handleCopyDailyWhatsApp = async () => {
    const text = buildDailyWhatsAppReport(state, activeSite, expandedCompletedIds);
    const ok = await copyToClipboardSafe(text);
    if (ok) {
      setWaCopied(true);
      showTemporaryNotice('WhatsApp günlük şantiye raporu panoya kopyalandı.');
      window.setTimeout(() => setWaCopied(false), 2200);
    }
  };

  // Section 1 handlers
  const handleAddTradeGroup = (site: SiteId, tradeName: string, headcount: number) => {
    mutateState((prev) => ({
      ...prev,
      tradeGroups: [
        {
          id: `tg-${Date.now().toString(36)}`,
          site,
          tradeName,
          headcount,
          activeTasks: [],
          completedTasks: [],
          fieldNote: '',
          photos: [],
          updatedAt: new Date().toISOString(),
        },
        ...prev.tradeGroups,
      ],
    }));
  };

  const handleDeleteTradeGroup = (groupId: string) => {
    mutateState((prev) => ({
      ...prev,
      tradeGroups: prev.tradeGroups.filter((g) => g.id !== groupId),
    }));
  };

  const handleReorderTradeGroup = useCallback(
    (sourceId: string, targetId: string) => {
      if (!sourceId || !targetId || sourceId === targetId) return;
      mutateState((prev) => {
        const visibleIndices: number[] = [];
        prev.tradeGroups.forEach((g, idx) => {
          if (activeSite === 'all' || g.site === activeSite) {
            visibleIndices.push(idx);
          }
        });

        const visibleItems = visibleIndices.map((idx) => prev.tradeGroups[idx]);
        const fromPos = visibleItems.findIndex((g) => g.id === sourceId);
        const toPos = visibleItems.findIndex((g) => g.id === targetId);
        if (fromPos < 0 || toPos < 0 || fromPos === toPos) return prev;

        const [moved] = visibleItems.splice(fromPos, 1);
        visibleItems.splice(toPos, 0, moved);

        const nextGroups = [...prev.tradeGroups];
        visibleIndices.forEach((origIdx, k) => {
          nextGroups[origIdx] = visibleItems[k];
        });

        return {
          ...prev,
          tradeGroups: nextGroups,
        };
      });
    },
    [activeSite, mutateState]
  );

  const handleUpdateHeadcount = (groupId: string, headcount: number) => {
    mutateState((prev) => ({
      ...prev,
      tradeGroups: prev.tradeGroups.map((g) =>
        g.id === groupId ? { ...g, headcount, updatedAt: new Date().toISOString() } : g
      ),
    }));
  };

  const handleAddTask = (groupId: string, text: string, isChiefNote = false) => {
    const today = new Date().toISOString().slice(0, 10);
    mutateState((prev) => ({
      ...prev,
      tradeGroups: prev.tradeGroups.map((g) =>
        g.id === groupId
          ? {
              ...g,
              activeTasks: [
                ...g.activeTasks,
                {
                  id: `task-${Date.now().toString(36)}`,
                  text,
                  createdAt: today,
                  ...(isChiefNote ? { isChiefNote: true } : {}),
                },
              ],
              updatedAt: new Date().toISOString(),
            }
          : g
      ),
    }));
  };

  const handleCompleteTask = (groupId: string, taskId: string) => {
    const stamp = new Date().toLocaleDateString('tr-TR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
    });
    mutateState((prev) => ({
      ...prev,
      tradeGroups: prev.tradeGroups.map((g) => {
        if (g.id !== groupId) return g;
        const found = g.activeTasks.find((t) => t.id === taskId);
        if (!found) return g;
        return {
          ...g,
          activeTasks: g.activeTasks.filter((t) => t.id !== taskId),
          completedTasks: [
            {
              id: `done-${Date.now().toString(36)}`,
              text: found.text,
              completedAt: stamp,
              ...(found.isChiefNote ? { isChiefNote: true } : {}),
            },
            ...g.completedTasks,
          ],
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  };

  const handleUndoCompletedTask = (groupId: string, completedId: string) => {
    const today = new Date().toISOString().slice(0, 10);
    mutateState((prev) => ({
      ...prev,
      tradeGroups: prev.tradeGroups.map((g) => {
        if (g.id !== groupId) return g;
        const found = g.completedTasks.find((c) => c.id === completedId);
        if (!found) return g;
        return {
          ...g,
          completedTasks: g.completedTasks.filter((c) => c.id !== completedId),
          activeTasks: [
            ...g.activeTasks,
            {
              id: `task-${Date.now().toString(36)}`,
              text: found.text,
              createdAt: today,
              ...(found.isChiefNote ? { isChiefNote: true } : {}),
            },
          ],
          updatedAt: new Date().toISOString(),
        };
      }),
    }));
  };

  const handleDeleteTask = (groupId: string, taskId: string, isCompleted: boolean) => {
    mutateState((prev) => ({
      ...prev,
      tradeGroups: prev.tradeGroups.map((g) => {
        if (g.id !== groupId) return g;
        return isCompleted
          ? { ...g, completedTasks: g.completedTasks.filter((c) => c.id !== taskId) }
          : { ...g, activeTasks: g.activeTasks.filter((t) => t.id !== taskId) };
      }),
    }));
  };

  const handleUpdateTradeFieldNote = (groupId: string, fieldNote: string) => {
    mutateState((prev) => ({
      ...prev,
      tradeGroups: prev.tradeGroups.map((g) =>
        g.id === groupId ? { ...g, fieldNote, updatedAt: new Date().toISOString() } : g
      ),
    }));
  };

  const handleUploadTradePhoto = async (groupId: string, site: SiteId, file: File) => {
    const group = state.tradeGroups.find((g) => g.id === groupId);
    const tradeLabel = group?.tradeName || 'Günlük İmalat';
    const attachment = await processAndUploadPhoto(groupId, site, file, tradeLabel);
    mutateState((prev) => ({
      ...prev,
      tradeGroups: prev.tradeGroups.map((g) =>
        g.id === groupId ? { ...g, photos: [...g.photos, attachment] } : g
      ),
    }));
  };

  const handleRemoveTradePhoto = (groupId: string, photoId: string) => {
    mutateState((prev) => ({
      ...prev,
      tradeGroups: prev.tradeGroups.map((g) =>
        g.id === groupId ? { ...g, photos: g.photos.filter((p) => p.id !== photoId) } : g
      ),
    }));
  };

  // Section 2 handlers
  const handleUpdateMatrixCheck = (rowId: string, key: MatrixCheckKey, status: MatrixStatus) => {
    const now = new Date().toISOString();
    mutateState((prev) => ({
      ...prev,
      matrixRows: prev.matrixRows.map((r) =>
        r.id === rowId ? { ...r, checks: { ...r.checks, [key]: status }, updatedAt: now } : r
      ),
    }));
  };

  const handleUpdateMatrixCriticalNote = (rowId: string, criticalNote: string) => {
    mutateState((prev) => ({
      ...prev,
      matrixRows: prev.matrixRows.map((r) => (r.id === rowId ? { ...r, criticalNote } : r)),
    }));
  };

  const handleUpdateMatrixFieldNote = (rowId: string, fieldNote: string) => {
    mutateState((prev) => ({
      ...prev,
      matrixRows: prev.matrixRows.map((r) => (r.id === rowId ? { ...r, fieldNote } : r)),
    }));
  };

  const handleUploadMatrixPhoto = async (rowId: string, file: File) => {
    const row = state.matrixRows.find((r) => r.id === rowId);
    const rowSite: SiteId = row?.site ?? 'prime-ofis';
    const unitFolder = row
      ? `${row.floorLabel} ${row.unitLabel} (${row.bbCode})`
      : 'İş Takibi Matrisi';
    const attachment = await processAndUploadPhoto(rowId, rowSite, file, unitFolder);
    mutateState((prev) => ({
      ...prev,
      matrixRows: prev.matrixRows.map((r) =>
        r.id === rowId ? { ...r, photos: [...r.photos, attachment] } : r
      ),
    }));
  };

  const handleRemoveMatrixPhoto = (rowId: string, photoId: string) => {
    mutateState((prev) => ({
      ...prev,
      matrixRows: prev.matrixRows.map((r) =>
        r.id === rowId ? { ...r, photos: r.photos.filter((p) => p.id !== photoId) } : r
      ),
    }));
  };

  const handleCopyRowWorkOrder = async (row: MatrixRow) => {
    const text = buildMatrixRowWorkOrder(row);
    const ok = await copyToClipboardSafe(text);
    if (ok) showTemporaryNotice(`${row.unitLabel} (${row.bbCode}) WA İş Emri kopyalandı.`);
  };

  const handleImportMatrixRows = (nextRows: MatrixRow[], summaryMessage: string) => {
    mutateState((prev) => ({
      ...prev,
      matrixRows: nextRows,
    }));
    showTemporaryNotice(summaryMessage);
  };

  // Rough-in template handlers (Şablon Ofis Sıva Altı Planı & A4 Föy)
  const effectiveRoughInTemplates = useMemo(
    () =>
      state.roughInTemplates && state.roughInTemplates.length > 0
        ? state.roughInTemplates
        : createInitialRoughInTemplates(),
    [state.roughInTemplates]
  );

  const handleAddRoughInTemplate = (name: string, officeRange: string): string => {
    const newId = `tpl-${Date.now().toString(36)}`;
    const nowIso = new Date().toISOString();
    const newTpl: RoughInTemplate = {
      id: newId,
      site: activeSite === 'all' ? 'prime-ofis' : activeSite,
      name,
      officeRange,
      pins: [],
      checklist: createDefaultRoughInChecklist(),
      fieldRecommendationNote:
        'Sıva öncesi +100 cm lazer kotu çekilip priz (+30 cm) / anahtar (+110 cm) kasaları ve tesisat körlemeleri fotoğraflanacak.',
      updatedAt: nowIso,
    };
    mutateState((prev) => ({
      ...prev,
      roughInTemplates: [...(prev.roughInTemplates || createInitialRoughInTemplates()), newTpl],
    }));
    return newId;
  };

  const handleDeleteRoughInTemplate = (templateId: string) => {
    mutateState((prev) => {
      const current = prev.roughInTemplates || createInitialRoughInTemplates();
      const target = current.find((t) => t.id === templateId);
      const targetSite = target?.site ?? 'prime-ofis';
      const sameSiteCount = current.filter((t) => (t.site ?? 'prime-ofis') === targetSite).length;
      if (current.length <= 1 || sameSiteCount <= 1) return prev;
      return {
        ...prev,
        roughInTemplates: current.filter((t) => t.id !== templateId),
      };
    });
  };

  const handleUpdateRoughInTemplate = (
    templateId: string,
    updater: (tpl: RoughInTemplate) => RoughInTemplate
  ) => {
    const nowIso = new Date().toISOString();
    mutateState((prev) => {
      const current = prev.roughInTemplates || createInitialRoughInTemplates();
      return {
        ...prev,
        roughInTemplates: current.map((t) =>
          t.id === templateId ? { ...updater(t), updatedAt: nowIso } : t
        ),
      };
    });
  };

  const handleUploadRoughInTemplateImage = async (templateId: string, file: File) => {
    const hiRes = await compressImageToJpeg(file, 1600, 0.86);
    const preview = await compressImageToJpeg(file, 900, 0.68);
    const imageLocalId = `tpl-img-${templateId}-${Date.now().toString(36)}`;
    await savePhotoBinary(imageLocalId, hiRes.bytes, 'image/jpeg');

    handleUpdateRoughInTemplate(templateId, (tpl) => ({
      ...tpl,
      imageLocalId,
      imagePreviewDataUrl: preview.dataUrl,
      imageFileName: file.name,
    }));
    showTemporaryNotice(`Kat planı yüklendi: ${file.name}`);
  };

  const handleRemoveRoughInTemplateImage = (templateId: string) => {
    handleUpdateRoughInTemplate(templateId, (tpl) => ({
      ...tpl,
      imageLocalId: undefined,
      imagePreviewDataUrl: undefined,
      imageFileName: undefined,
    }));
  };

  const handlePrintTemplateSheet = () => {
    setPrintTemplateMode(true);
    window.requestAnimationFrame(() => {
      window.setTimeout(() => {
        window.print();
      }, 60);
    });
  };

  // Section 3 handlers
  const handleAddBoqItem = (item: Omit<GeneralBoqItem, 'id'>) => {
    mutateState((prev) => ({
      ...prev,
      boqItems: [
        { ...item, id: `boq-${Date.now().toString(36)}` },
        ...(prev.boqItems || []),
      ],
    }));
  };

  const handleDeleteBoqItem = (id: string) => {
    mutateState((prev) => ({
      ...prev,
      boqItems: (prev.boqItems || []).filter((b) => b.id !== id),
    }));
  };

  const handleDeleteConcrete = (id: string) => {
    mutateState((prev) => ({
      ...prev,
      concreteItems: prev.concreteItems.filter((c) => c.id !== id),
    }));
  };

  const handleAddRebar = (item: Omit<RebarItem, 'id'>) => {
    mutateState((prev) => ({
      ...prev,
      rebarItems: [{ ...item, id: `reb-${Date.now().toString(36)}` }, ...prev.rebarItems],
    }));
  };

  const handleDeleteRebar = (id: string) => {
    mutateState((prev) => ({
      ...prev,
      rebarItems: prev.rebarItems.filter((r) => r.id !== id),
    }));
  };

  // Section 7 handlers (Haftalık Program & İskan)
  const effectiveScheduleItems = useMemo(
    () =>
      state.scheduleItems && state.scheduleItems.length > 0
        ? state.scheduleItems
        : createInitialScheduleItems(),
    [state.scheduleItems]
  );

  const handleAddScheduleItem = (item: Omit<ScheduleItem, 'id'>) => {
    mutateState((prev) => ({
      ...prev,
      scheduleItems: [
        ...(prev.scheduleItems && prev.scheduleItems.length > 0
          ? prev.scheduleItems
          : createInitialScheduleItems()),
        { ...item, id: `sch-${Date.now().toString(36)}` },
      ],
    }));
  };

  const handleUpdateScheduleItem = (id: string, patch: Partial<ScheduleItem>) => {
    mutateState((prev) => {
      const current =
        prev.scheduleItems && prev.scheduleItems.length > 0
          ? prev.scheduleItems
          : createInitialScheduleItems();
      return {
        ...prev,
        scheduleItems: current.map((it) => (it.id === id ? { ...it, ...patch } : it)),
      };
    });
  };

  const handleDeleteScheduleItem = (id: string) => {
    mutateState((prev) => {
      const current =
        prev.scheduleItems && prev.scheduleItems.length > 0
          ? prev.scheduleItems
          : createInitialScheduleItems();
      return {
        ...prev,
        scheduleItems: current.filter((it) => it.id !== id),
      };
    });
  };

  // Section 4 handlers
  const handleAddNote = async (
    note: Omit<SiteNote, 'id' | 'createdAt' | 'photos'>,
    initialPhotoFile?: File | null
  ) => {
    const noteId = `note-${Date.now().toString(36)}`;
    let photos: PhotoAttachment[] = [];
    if (initialPhotoFile) {
      const uploaded = await processAndUploadPhoto(
        noteId,
        note.site,
        initialPhotoFile,
        `Şantiye Notları - ${note.category}`,
        note.title
      );
      photos = [uploaded];
    }
    mutateState((prev) => ({
      ...prev,
      siteNotes: [
        { ...note, id: noteId, photos, createdAt: new Date().toISOString() },
        ...prev.siteNotes,
      ],
    }));
  };

  const handleToggleNotePin = (noteId: string) => {
    mutateState((prev) => ({
      ...prev,
      siteNotes: prev.siteNotes.map((n) => (n.id === noteId ? { ...n, pinned: !n.pinned } : n)),
    }));
  };

  const handleDeleteNote = (noteId: string) => {
    mutateState((prev) => ({
      ...prev,
      siteNotes: prev.siteNotes.filter((n) => n.id !== noteId),
    }));
  };

  const handleUploadNotePhoto = async (noteId: string, site: SiteId, file: File) => {
    const note = state.siteNotes.find((n) => n.id === noteId);
    const folderLabel = note ? `Şantiye Notları - ${note.category}` : 'Şantiye Notları';
    const attachment = await processAndUploadPhoto(noteId, site, file, folderLabel, note?.title);
    mutateState((prev) => ({
      ...prev,
      siteNotes: prev.siteNotes.map((n) =>
        n.id === noteId ? { ...n, photos: [...n.photos, attachment] } : n
      ),
    }));
  };

  const handleRemoveNotePhoto = (noteId: string, photoId: string) => {
    mutateState((prev) => ({
      ...prev,
      siteNotes: prev.siteNotes.map((n) =>
        n.id === noteId ? { ...n, photos: n.photos.filter((p) => p.id !== photoId) } : n
      ),
    }));
  };

  // Settings & ZIP Archive handlers
  const handleDownloadZip = async () => {
    setIsExporting(true);
    try {
      const pkg = await createDashboardZip(state);
      setLastExport(pkg);
      triggerZipDownload(pkg.blob, pkg.fileName);
    } finally {
      setIsExporting(false);
    }
  };

  const handleRoundTripZip = async () => {
    setIsExporting(true);
    setIsInspecting(true);
    try {
      const pkg = await createDashboardZip(state);
      setLastExport(pkg);
      const preview = await inspectDashboardZip(pkg.uint8Array, pkg.fileName);
      setRestorePreview((prev) => {
        revokeRestorePreviewUrls(prev);
        return preview;
      });
    } finally {
      setIsExporting(false);
      setIsInspecting(false);
    }
  };

  const handleImportZip = async (file: File) => {
    setIsInspecting(true);
    try {
      const preview = await inspectDashboardZip(await file.arrayBuffer(), file.name);
      setRestorePreview((prev) => {
        revokeRestorePreviewUrls(prev);
        return preview;
      });
    } finally {
      setIsInspecting(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!restorePreview?.valid || !restorePreview.parsedState) return;
    await clearAllPhotoBinaries();
    for (const p of restorePreview.restoredPhotos) {
      await savePhotoBinary(p.id, p.bytes, p.mimeType);
    }
    setState(restorePreview.parsedState);
    saveLocalDashboardState(restorePreview.parsedState);
    setRestorePreview((prev) => {
      revokeRestorePreviewUrls(prev);
      return null;
    });
    showTemporaryNotice('ZIP arşivi doğrulandı ve panele geri yüklendi.');
  };

  const handleResetToDefaults = async () => {
    const fresh = await resetLocalDashboardState();
    setState(fresh);
    showTemporaryNotice('Varsayılan şantiye kayıtları geri yüklendi.');
  };

  const syncLabel =
    syncStatus === 'pulling'
      ? 'Buluttan çekiliyor...'
      : syncStatus === 'saving'
      ? 'Buluta kaydediliyor...'
      : syncStatus === 'synced'
      ? 'Bulutla eşitlendi'
      : syncStatus === 'offline'
      ? 'Yerel yedek aktif'
      : syncStatus === 'error'
      ? 'Senkronizasyon hatası'
      : 'Hazır';

  return (
    <div
      className={`min-h-screen bg-[#f8fafc] text-[#0f172a] ${
        printTemplateMode ? 'print-template-only' : ''
      }`}
    >
      {/* Compact Sticky Top Bar (3-zone contract, 56px height) */}
      <header className="sticky top-0 z-40 h-14 border-b border-slate-800 bg-[#0f172a] text-white">
        <div className="mx-auto flex h-full max-w-[1360px] items-center justify-between gap-4 sm:gap-8 px-3 sm:px-6">
          <a
            href="#ust"
            className="font-display text-sm sm:text-base font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            BLUE LİFE &amp; PRİME OFİS
          </a>

          <nav
            aria-label="Bölümlere hızlı git"
            className="hidden lg:flex items-center gap-4 xl:gap-6 text-xs xl:text-sm font-medium text-slate-300"
          >
            <a
              href="#bolum-1"
              onClick={(e) => {
                e.preventDefault();
                jumpToSection('bolum-1');
              }}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Saha İmalat Takibi
            </a>
            <a
              href="#bolum-2"
              onClick={(e) => {
                e.preventDefault();
                jumpToSection('bolum-2');
              }}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              İş Takibi
            </a>
            <a
              href="#bolum-3"
              onClick={(e) => {
                e.preventDefault();
                jumpToSection('bolum-3');
              }}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              İmalat Metrajları
            </a>
            <a
              href="#bolum-4"
              onClick={(e) => {
                e.preventDefault();
                jumpToSection('bolum-4');
              }}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Notlar
            </a>
            <a
              href="#bolum-5"
              onClick={(e) => {
                e.preventDefault();
                jumpToSection('bolum-5');
              }}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              AI &amp; Drive
            </a>
            <a
              href="#bolum-7"
              onClick={(e) => {
                e.preventDefault();
                jumpToSection('bolum-7');
              }}
              className="hover:text-white text-amber-300 transition-colors whitespace-nowrap shrink-0"
            >
              İş Programı
            </a>
          </nav>

          <button
            type="button"
            onClick={handleCopyDailyWhatsApp}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-md bg-[#d97706] px-3.5 py-2 text-xs font-semibold text-white hover:bg-amber-600 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {waCopied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {waCopied ? 'Kopyalandı' : 'WhatsApp Raporu'}
          </button>
        </div>
      </header>

      <main id="ust" className="mx-auto max-w-[1360px] space-y-5 px-3 py-4 sm:space-y-6 sm:px-6 sm:py-6">
        {/* Clean Print-Only Executive Header */}
        <div className="print-exec-header hidden print:block border-b-2 border-[#0f172a] pb-3 mb-4">
          <div className="flex items-baseline justify-between gap-4">
            <div>
              <h1 className="font-display text-lg font-bold text-[#0f172a]">
                BLUE LİFE &amp; PRİME OFİS — Günlük Şantiye Raporu
              </h1>
              <p className="text-xs text-slate-600">
                Şantiye:{' '}
                <strong>
                  {activeSite === 'all'
                    ? 'TÜM ŞANTİYELER'
                    : `${SITE_MAP[activeSite].label} (${SITE_MAP[activeSite].tag})`}
                </strong>
              </p>
            </div>
            <div className="font-mono text-xs text-slate-700 tabular-nums">
              Tarih: {new Date().toLocaleDateString('tr-TR')}
            </div>
          </div>
        </div>

        {/* Simplified Site Selector & Action Toolbar */}
        <div className="no-print rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div>
              <h1 className="font-display text-lg sm:text-xl font-bold tracking-tight text-[#0f172a]">
                Şantiye Yönetim Paneli
              </h1>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500">
                <span className="font-medium text-[#0f172a]">{syncLabel}</span>
                {syncNotice && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>{syncNotice}</span>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleAllSections}
                className="inline-flex min-h-[42px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0f172a] hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                {allSectionsOpen ? (
                  <ChevronsDownUp className="h-3.5 w-3.5 text-slate-500" />
                ) : (
                  <ChevronsUpDown className="h-3.5 w-3.5 text-[#d97706]" />
                )}
                {allSectionsOpen ? 'Sadeleştir' : 'Tümünü Aç'}
              </button>

              <button
                type="button"
                onClick={handleManualPush}
                disabled={syncStatus === 'saving' || syncStatus === 'pulling'}
                className="inline-flex min-h-[42px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0f172a] hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                {syncStatus === 'saving' || syncStatus === 'pulling' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#d97706]" />
                ) : (
                  <Cloud className="h-3.5 w-3.5 text-[#d97706]" />
                )}
                Bulut Eşitle
              </button>

              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex min-h-[42px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0f172a] hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5 text-slate-500" />
                PDF / Yazdır
              </button>

              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                className="inline-flex min-h-[42px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs font-semibold text-[#0f172a] hover:bg-slate-100 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5 text-slate-600" />
                Ayarlar
              </button>
            </div>
          </div>

          {/* Site Selector Segmented Bar */}
          <div className="mt-3.5 border-t border-slate-100 pt-3.5 space-y-2.5">
            <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1">
              {SITES.map((s) => {
                const active = activeSite === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setActiveSite(s.id)}
                    className={`min-h-[42px] sm:min-h-[34px] rounded-md px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-[#0f172a] text-white shadow-xs'
                        : 'text-slate-700 hover:bg-white hover:text-[#0f172a]'
                    }`}
                  >
                    {s.label}{' '}
                    <span className={`font-mono text-[11px] ${active ? 'text-amber-400' : 'text-slate-500'}`}>
                      ({s.tag})
                    </span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => setActiveSite('all')}
                className={`min-h-[42px] sm:min-h-[34px] rounded-md px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeSite === 'all'
                    ? 'bg-[#d97706] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white hover:text-[#0f172a]'
                }`}
              >
                TÜMÜ
              </button>
            </div>

            {/* Quick Jump Strip directly under site selector (uniform headings across all sites) */}
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 text-xs font-medium text-slate-600">
              {(
                [
                  { id: 'bolum-1', label: '1. Saha İmalat Takibi' },
                  { id: 'bolum-2', label: '2. İş Takibi' },
                  { id: 'bolum-3', label: '3. İmalat Metrajları' },
                  { id: 'bolum-4', label: '4. Notlar' },
                  { id: 'bolum-5', label: '5. AI' },
                  { id: 'bolum-6', label: '6. Drive' },
                  { id: 'bolum-7', label: '7. İş Programı' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => jumpToSection(item.id)}
                  className={`min-h-[38px] rounded-md border px-2.5 py-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                    openSections[item.id]
                      ? 'border-[#0f172a] bg-[#0f172a] text-white'
                      : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* 4 Live KPI Cards */}
        <div className="print-kpi-grid grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
            <div className="text-xs font-medium text-slate-500">
              {activeSite === 'all' ? 'Genel' : SITE_MAP[activeSite].label} İş Takibi
            </div>
            <div className="mt-1 font-mono text-xl sm:text-2xl font-bold tabular-nums text-[#0f172a]">
              %{kpis.avgOfficeAccept}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full bg-emerald-600 transition-all"
                style={{ width: `${kpis.avgOfficeAccept}%` }}
              />
            </div>
            <div className="mt-1.5 text-[11px] text-slate-500">
              {kpis.matrixRowCount} kontrol birimi ortalaması
            </div>
          </div>

          <div
            className={`rounded-xl border p-3.5 sm:p-4 ${
              kpis.openIssues > 0
                ? 'border-red-300 bg-red-50/40'
                : 'border-slate-200 bg-white'
            }`}
          >
            <div className="text-xs font-medium text-red-700">Açık Eksik / Revizyon</div>
            <div className="mt-1 font-mono text-xl sm:text-2xl font-bold tabular-nums text-red-700">
              {kpis.openIssues}
            </div>
            <div className="mt-2 text-[11px] text-red-800/80">
              {activeSite === 'all' ? 'Tüm şantiyeler' : SITE_MAP[activeSite].label} kontrol matrisi
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
            <div className="text-xs font-medium text-slate-500">
              Sahadaki Ekip &amp; İmalat
            </div>
            <div className="mt-1 font-mono text-xl sm:text-2xl font-bold tabular-nums text-[#0f172a]">
              {kpis.totalPeople} Kişi
            </div>
            <div className="mt-2 text-[11px] text-slate-500 tabular-nums">
              <strong className="font-mono text-[#0f172a]">{kpis.activeTradeCount}</strong> imalat grubu (
              {activeSite === 'all' ? 'Tümü' : SITE_MAP[activeSite].label})
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3.5 sm:p-4">
            <div className="text-xs font-medium text-slate-500">
              Metraj (m² · m³ · Ton)
            </div>
            <div className="mt-1 font-mono text-base sm:text-lg font-bold tabular-nums text-[#0f172a] leading-snug">
              <span>
                {kpis.m2WithWaste.toLocaleString('tr-TR', {
                  minimumFractionDigits: 1,
                  maximumFractionDigits: 2,
                })}{' '}
                m²
              </span>{' '}
              <span className="text-slate-300">/</span>{' '}
              <span>
                {kpis.m3WithWaste.toLocaleString('tr-TR', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}{' '}
                m³
              </span>{' '}
              <span className="text-slate-300">/</span>{' '}
              <span className="text-[#d97706]">
                {kpis.tonWithWaste.toLocaleString('tr-TR', {
                  minimumFractionDigits: 3,
                  maximumFractionDigits: 3,
                })}{' '}
                ton
              </span>
            </div>
            <div className="mt-2 text-[11px] text-slate-500">
              Seçili görünüm fireli metraj toplamı
            </div>
          </div>
        </div>

        {/* BÖLÜM 1 — Günlük İmalat, Ekip & Eksik Takibi */}
        <DailyTradesSection
          activeSite={activeSite}
          tradeGroups={state.tradeGroups}
          uploadingTargetId={uploadingTargetId}
          isOpen={openSections['bolum-1']}
          onToggle={() => toggleSection('bolum-1')}
          expandedCompletedIds={expandedCompletedIds}
          onToggleCompletedGroup={handleToggleCompletedGroup}
          onToggleAllCompleted={handleToggleAllCompleted}
          onAddTradeGroup={handleAddTradeGroup}
          onDeleteTradeGroup={handleDeleteTradeGroup}
          onReorderTradeGroup={handleReorderTradeGroup}
          onUpdateHeadcount={handleUpdateHeadcount}
          onAddTask={handleAddTask}
          onCompleteTask={handleCompleteTask}
          onUndoCompletedTask={handleUndoCompletedTask}
          onDeleteTask={handleDeleteTask}
          onUpdateFieldNote={handleUpdateTradeFieldNote}
          onUploadPhoto={handleUploadTradePhoto}
          onRemovePhoto={handleRemoveTradePhoto}
        />

        {/* BÖLÜM 2 — İş Takibi (Kontrol Matrisi & Kat Planı) */}
        <OfficeMatrixSection
          activeSite={activeSite}
          rows={state.matrixRows}
          roughInTemplates={effectiveRoughInTemplates}
          uploadingTargetId={uploadingTargetId}
          isOpen={openSections['bolum-2']}
          onToggle={() => toggleSection('bolum-2')}
          onUpdateCheck={handleUpdateMatrixCheck}
          onUpdateCriticalNote={handleUpdateMatrixCriticalNote}
          onUpdateFieldNote={handleUpdateMatrixFieldNote}
          onUploadRowPhoto={handleUploadMatrixPhoto}
          onRemoveRowPhoto={handleRemoveMatrixPhoto}
          onCopyWorkOrder={handleCopyRowWorkOrder}
          onImportMatrixRows={handleImportMatrixRows}
          onAddRoughInTemplate={handleAddRoughInTemplate}
          onDeleteRoughInTemplate={handleDeleteRoughInTemplate}
          onUpdateRoughInTemplate={handleUpdateRoughInTemplate}
          onUploadRoughInTemplateImage={handleUploadRoughInTemplateImage}
          onRemoveRoughInTemplateImage={handleRemoveRoughInTemplateImage}
          onPrintTemplateSheet={handlePrintTemplateSheet}
        />

        {/* BÖLÜM 3 — Hızlı Metraj (m² · m³ · Ton) */}
        <BoqCalculatorsSection
          activeSite={activeSite}
          boqItems={state.boqItems || []}
          concreteItems={state.concreteItems}
          rebarItems={state.rebarItems}
          isOpen={openSections['bolum-3']}
          onToggle={() => toggleSection('bolum-3')}
          onAddBoqItem={handleAddBoqItem}
          onDeleteBoqItem={handleDeleteBoqItem}
          onDeleteConcrete={handleDeleteConcrete}
          onAddRebar={handleAddRebar}
          onDeleteRebar={handleDeleteRebar}
        />

        {/* BÖLÜM 4 — Şantiye Not Defteri */}
        <SiteNotebookSection
          activeSite={activeSite}
          notes={state.siteNotes}
          uploadingTargetId={uploadingTargetId}
          isOpen={openSections['bolum-4']}
          onToggle={() => toggleSection('bolum-4')}
          onAddNote={handleAddNote}
          onTogglePin={handleToggleNotePin}
          onDeleteNote={handleDeleteNote}
          onUploadNotePhoto={handleUploadNotePhoto}
          onRemoveNotePhoto={handleRemoveNotePhoto}
        />

        {/* BÖLÜM 5 — Gemini AI Şantiye Asistanı & Atölyesi */}
        <GeminiWorkshopSection
          state={state}
          activeSite={activeSite}
          isOpen={openSections['bolum-5']}
          onToggle={() => toggleSection('bolum-5')}
          onCopyText={copyToClipboardSafe}
        />

        {/* BÖLÜM 6 — Doğrudan Google Drive Fotoğraf & Aylık ZIP Arşivi */}
        <DriveArchiveSection
          activeSite={activeSite}
          isOpen={openSections['bolum-6']}
          onToggle={() => toggleSection('bolum-6')}
          isCheckingAuth={isCheckingDriveAuth}
          isSigningIn={isSigningInDrive}
          driveConnected={Boolean(driveToken)}
          driveUserName={driveUser?.displayName || null}
          driveUserEmail={driveUser?.email || null}
          driveAccessToken={driveToken}
          driveAuthNotice={driveAuthNotice}
          driveRootFolderUrl={driveRootFolderUrl}
          drivePhotos={drivePhotos}
          driveZips={driveZips}
          isLoadingDrive={isLoadingDrive}
          driveError={driveError}
          pendingLocalPhotos={pendingLocalPhotos}
          isUploadingBatch={isUploadingBatch}
          batchProgressText={batchProgressText}
          isSyncingPending={isSyncingPending}
          pendingSyncProgressText={pendingSyncProgressText}
          isUploadingZip={isUploadingZipToDrive}
          onSignInDrive={handleSignInDrive}
          onSignOutDrive={handleSignOutDrive}
          onRefreshDrive={() => refreshDriveArchive()}
          onBatchUploadPhotos={handleBatchUploadPhotos}
          onSyncPendingLocalPhotos={handleSyncPendingLocalPhotos}
          onUploadMonthlyZipToDrive={handleUploadMonthlyZipToDrive}
          onDeleteDriveFile={handleDeleteDriveFile}
        />

        {/* BÖLÜM 7 — Şantiye İmalat & Haftalık İş Programı (İskan) */}
        <WorkScheduleSection
          activeSite={activeSite}
          scheduleItems={effectiveScheduleItems}
          isOpen={openSections['bolum-7']}
          onToggle={() => toggleSection('bolum-7')}
          onAddScheduleItem={handleAddScheduleItem}
          onUpdateScheduleItem={handleUpdateScheduleItem}
          onDeleteScheduleItem={handleDeleteScheduleItem}
        />
      </main>

      <footer className="no-print mt-8 border-t border-slate-200 bg-white">
        <div className="mx-auto flex max-w-[1360px] flex-col gap-2 px-4 py-5 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <span>
            <strong className="text-[#0f172a]">BLUE LİFE &amp; PRİME OFİS</strong> — Tek Sayfa Şantiye Yönetim Paneli
          </span>
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="self-start sm:self-auto font-medium text-[#0f172a] hover:text-[#d97706] cursor-pointer"
          >
            Bulut Ayarları ve SHA-256 ZIP Arşivi
          </button>
        </div>
      </footer>

      <SettingsArchiveModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        cloudUrl={cloudUrl}
        onSaveCloudUrl={(url) => {
          const normalized = saveCloudUrl(url);
          setCloudUrl(normalized);
        }}
        onResetCloudUrl={() => {
          const def = resetCloudUrl();
          setCloudUrl(def);
        }}
        onManualPull={handleManualPull}
        onManualPush={handleManualPush}
        state={state}
        isExporting={isExporting}
        isInspecting={isInspecting}
        lastExport={lastExport}
        restorePreview={restorePreview}
        onDownloadZip={handleDownloadZip}
        onRoundTripZip={handleRoundTripZip}
        onImportZip={handleImportZip}
        onConfirmRestore={handleConfirmRestore}
        onCancelRestore={() => {
          setRestorePreview((prev) => {
            revokeRestorePreviewUrls(prev);
            return null;
          });
        }}
        onResetToDefaults={handleResetToDefaults}
        driveConnected={Boolean(driveToken)}
        isUploadingZipToDrive={isUploadingZipToDrive}
        onUploadZipToDrive={handleUploadMonthlyZipToDrive}
        onConnectDrive={handleSignInDrive}
      />
    </div>
  );
}
