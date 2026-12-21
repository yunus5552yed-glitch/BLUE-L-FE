import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, Check, Copy, FileUp, Layers, Search, Wrench } from 'lucide-react';
import { importMatrixRowsFromFile } from '../lib/htmlMatrixImport';
import { getRowProgressPercent } from '../lib/seedData';
import {
  MATRIX_COLUMNS,
  MATRIX_STATUS_OPTIONS,
  MatrixCheckKey,
  MatrixRow,
  MatrixStatus,
  RoughInTemplate,
  SITE_MAP,
  SiteFilter,
} from '../lib/types';
import { CollapsibleSection } from './CollapsibleSection';
import { PhotoStrip } from './PhotoStrip';
import { RoughInTemplateSection } from './RoughInTemplateSection';

interface OfficeMatrixSectionProps {
  activeSite: SiteFilter;
  rows: MatrixRow[];
  roughInTemplates: RoughInTemplate[];
  uploadingTargetId: string | null;
  isOpen: boolean;
  onToggle: () => void;
  onUpdateCheck: (rowId: string, key: MatrixCheckKey, status: MatrixStatus) => void;
  onUpdateCriticalNote: (rowId: string, note: string) => void;
  onUpdateFieldNote: (rowId: string, note: string) => void;
  onUploadRowPhoto: (rowId: string, file: File) => Promise<void>;
  onRemoveRowPhoto: (rowId: string, photoId: string) => void;
  onCopyWorkOrder: (row: MatrixRow) => Promise<void>;
  onImportMatrixRows: (nextRows: MatrixRow[], summaryMessage: string) => void;
  onAddRoughInTemplate: (name: string, officeRange: string) => string;
  onDeleteRoughInTemplate: (templateId: string) => void;
  onUpdateRoughInTemplate: (
    templateId: string,
    updater: (tpl: RoughInTemplate) => RoughInTemplate
  ) => void;
  onUploadRoughInTemplateImage: (templateId: string, file: File) => Promise<void>;
  onRemoveRoughInTemplateImage: (templateId: string) => void;
  onPrintTemplateSheet: () => void;
}

function selectTone(status: MatrixStatus): string {
  switch (status) {
    case 'Uygun':
      return 'border-emerald-300 bg-emerald-50 text-emerald-900 font-medium';
    case 'Devam Ediyor':
      return 'border-amber-300 bg-amber-50 text-amber-900 font-medium';
    case 'Eksik / Revizyon':
      return 'border-red-300 bg-red-50 text-red-800 font-semibold';
    case 'Beklemede':
    default:
      return 'border-slate-200 bg-white text-slate-600';
  }
}

type MatrixStatusFilter = 'all' | 'completed' | 'ongoing' | 'issues';

export const OfficeMatrixSection: React.FC<OfficeMatrixSectionProps> = ({
  activeSite,
  rows,
  roughInTemplates,
  uploadingTargetId,
  isOpen,
  onToggle,
  onUpdateCheck,
  onUpdateCriticalNote,
  onUpdateFieldNote,
  onUploadRowPhoto,
  onRemoveRowPhoto,
  onCopyWorkOrder,
  onImportMatrixRows,
  onAddRoughInTemplate,
  onDeleteRoughInTemplate,
  onUpdateRoughInTemplate,
  onUploadRoughInTemplateImage,
  onRemoveRoughInTemplateImage,
  onPrintTemplateSheet,
}) => {
  const [subView, setSubView] = useState<'matrix' | 'template'>('matrix');
  const [floorFilter, setFloorFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<MatrixStatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedRowId, setCopiedRowId] = useState<string | null>(null);
  const [htmlImportNote, setHtmlImportNote] = useState<string | null>(null);
  const fileInputsRef = useRef<Record<string, HTMLInputElement | null>>({});
  const htmlImportRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setFloorFilter('all');
    setStatusFilter('all');
    setSearchQuery('');
  }, [activeSite]);

  const siteRows = useMemo(() => {
    if (activeSite === 'all') return rows;
    return rows.filter((r) => (r.site ?? 'prime-ofis') === activeSite);
  }, [rows, activeSite]);

  const siteTemplates = useMemo(() => {
    if (activeSite === 'all') return roughInTemplates;
    const matched = roughInTemplates.filter((t) => (t.site ?? 'prime-ofis') === activeSite);
    return matched.length > 0 ? matched : roughInTemplates;
  }, [roughInTemplates, activeSite]);

  const distinctFloorLabels = useMemo(() => {
    const seen = new Set<string>();
    const list: string[] = [];
    for (const r of siteRows) {
      if (!seen.has(r.floorLabel)) {
        seen.add(r.floorLabel);
        list.push(r.floorLabel);
      }
    }
    return list;
  }, [siteRows]);

  const summary = useMemo(() => {
    const offices = siteRows.filter((r) => r.kind === 'ofis');
    const collectors = siteRows.filter((r) => r.kind === 'kollektor');
    let issueCount = 0;
    let totalPercent = 0;
    const percentPool = offices.length > 0 ? offices : siteRows;
    for (const r of siteRows) {
      for (const c of MATRIX_COLUMNS) {
        if (r.checks[c.key] === 'Eksik / Revizyon') issueCount++;
      }
    }
    for (const r of percentPool) {
      totalPercent += getRowProgressPercent(r);
    }
    return {
      officeCount: offices.length,
      collectorCount: collectors.length,
      totalCount: siteRows.length,
      avgOfficePercent: percentPool.length ? Math.round(totalPercent / percentPool.length) : 0,
      issueCount,
    };
  }, [siteRows]);

  const statusCounts = useMemo(() => {
    let completed = 0;
    let ongoing = 0;
    let issues = 0;
    for (const r of siteRows) {
      if (getRowProgressPercent(r) === 100) completed++;
      if (MATRIX_COLUMNS.some((c) => r.checks[c.key] === 'Devam Ediyor')) ongoing++;
      if (MATRIX_COLUMNS.some((c) => r.checks[c.key] === 'Eksik / Revizyon')) issues++;
    }
    return {
      all: siteRows.length,
      completed,
      ongoing,
      issues,
    };
  }, [siteRows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase('tr-TR');
    return siteRows.filter((row) => {
      if (floorFilter === 'kollektor' && row.kind !== 'kollektor') return false;
      if (
        (floorFilter === '1' || floorFilter === '2' || floorFilter === '3') &&
        String(row.floorNumber) !== floorFilter
      ) {
        return false;
      }
      if (floorFilter.startsWith('label:')) {
        const expected = floorFilter.slice(6);
        if (row.floorLabel !== expected) return false;
      }
      if (statusFilter === 'completed' && getRowProgressPercent(row) !== 100) {
        return false;
      }
      if (
        statusFilter === 'ongoing' &&
        !MATRIX_COLUMNS.some((c) => row.checks[c.key] === 'Devam Ediyor')
      ) {
        return false;
      }
      if (
        statusFilter === 'issues' &&
        !MATRIX_COLUMNS.some((c) => row.checks[c.key] === 'Eksik / Revizyon')
      ) {
        return false;
      }
      if (q) {
        const siteName = SITE_MAP[row.site ?? 'prime-ofis'].label;
        const hay = `${siteName} ${row.floorLabel} ${row.unitLabel} ${row.bbCode} ${row.criticalNote} ${row.fieldNote}`.toLocaleLowerCase('tr-TR');
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [siteRows, floorFilter, statusFilter, searchQuery]);

  const handleCopyWa = async (row: MatrixRow) => {
    await onCopyWorkOrder(row);
    setCopiedRowId(row.id);
    window.setTimeout(() => setCopiedRowId(null), 1800);
  };

  const handleHtmlFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const content = await file.text();
      const { nextRows, updatedCount } = importMatrixRowsFromFile(file.name, content, rows);
      if (updatedCount > 0) {
        onImportMatrixRows(
          nextRows,
          `${file.name} dosyasından ${updatedCount} ofis/kollektör satırı matrise aktarıldı.`
        );
        setHtmlImportNote(
          `${file.name} içinden ${updatedCount} satır güncellendi ve kaydedildi.`
        );
      } else {
        setHtmlImportNote(
          `${file.name} okundu ancak eşleşen matris verisi bulunamadı (dosya yerel tarayıcı belleği kullanıyorsa buradan yüklenemeyebilir).`
        );
      }
    } catch {
      setHtmlImportNote('HTML dosyası okunamadı. Lütfen geçerli bir .html dosyası seçin.');
    }
  };

  const siteLabel =
    activeSite === 'all'
      ? 'Tüm Şantiyeler'
      : `${SITE_MAP[activeSite].label} (${SITE_MAP[activeSite].tag})`;

  const summaryText =
    activeSite === 'prime-ofis'
      ? `${summary.officeCount} Ofis + ${summary.collectorCount} Kollektör · Genel Kabul %${summary.avgOfficePercent} · ${summary.issueCount} açık eksik`
      : `${siteLabel} · ${summary.totalCount} kontrol birimi · Genel Kabul %${summary.avgOfficePercent} · ${summary.issueCount} açık eksik`;

  return (
    <CollapsibleSection
      id="bolum-2"
      kicker={`Bölüm 2 · ${siteLabel} · Elektrik & Su Kontrol Matrisi & Kat Planı`}
      title="İş Takibi"
      icon={<Wrench className="h-5 w-5 text-[#d97706] shrink-0" />}
      summaryText={summaryText}
      isOpen={isOpen}
      onToggle={onToggle}
    >
      {/* Sub-view Switcher: İş Takibi Matrisi vs. Şablon Kat Planı */}
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setSubView('matrix')}
            className={`inline-flex min-h-[40px] sm:min-h-[34px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              subView === 'matrix'
                ? 'bg-white text-[#0f172a] shadow-xs'
                : 'text-slate-600 hover:text-[#0f172a]'
            }`}
          >
            <Wrench className="h-3.5 w-3.5 text-[#d97706]" />
            Kontrol Matrisi ({siteRows.length})
          </button>
          <button
            type="button"
            onClick={() => setSubView('template')}
            className={`inline-flex min-h-[40px] sm:min-h-[34px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              subView === 'template'
                ? 'bg-white text-[#0f172a] shadow-xs'
                : 'text-slate-600 hover:text-[#0f172a]'
            }`}
          >
            <Layers className="h-3.5 w-3.5 text-[#d97706]" />
            Kat Planı &amp; Şablon ({siteTemplates.length})
          </button>
        </div>

        <span className="text-xs text-slate-500">
          {subView === 'template'
            ? `${siteLabel} için kat planı yükleyip E/S/P/T noktalarını işaretleyin ve A4 çıktı alın.`
            : `${siteLabel} · ${siteRows.length} satırlık saha kontrol ve kabul takibi.`}
        </span>
      </div>

      {subView === 'template' ? (
        <RoughInTemplateSection
          templates={siteTemplates}
          onAddTemplate={onAddRoughInTemplate}
          onDeleteTemplate={onDeleteRoughInTemplate}
          onUpdateTemplate={onUpdateRoughInTemplate}
          onUploadTemplateImage={onUploadRoughInTemplateImage}
          onRemoveTemplateImage={onRemoveRoughInTemplateImage}
          onPrintTemplateSheet={onPrintTemplateSheet}
        />
      ) : (
        <>
      {/* Filters Row (Compact, matching screenshot toolbar + HTML Import) */}
      <div className="no-print flex flex-wrap items-center gap-2.5">
        <select
          value={floorFilter}
          onChange={(e) => setFloorFilter(e.target.value)}
          aria-label="Bölüm veya kat filtresi"
          className="min-h-[40px] sm:min-h-[36px] rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0f172a] focus:border-[#d97706] focus:outline-none cursor-pointer"
        >
          <option value="all">Tüm Bölümler ({siteRows.length})</option>
          {activeSite === 'prime-ofis' ? (
            <>
              <option value="1">1. Kat (No 1–12)</option>
              <option value="2">2. Kat (No 13–24)</option>
              <option value="3">3. Kat (No 25–36)</option>
              <option value="kollektor">6 Kollektör</option>
            </>
          ) : (
            distinctFloorLabels.map((lbl) => (
              <option key={lbl} value={`label:${lbl}`}>
                {lbl}
              </option>
            ))
          )}
        </select>

        <div
          role="group"
          aria-label="Elektrik ve su iş durumu filtresi"
          className="inline-flex flex-wrap items-center gap-1 rounded-lg bg-slate-100 p-1"
        >
          {(
            [
              { key: 'all', label: 'Tümü', count: statusCounts.all },
              { key: 'completed', label: 'Biten (Tamam)', count: statusCounts.completed },
              { key: 'ongoing', label: 'Devam Eden', count: statusCounts.ongoing },
              { key: 'issues', label: 'Eksik / Revizyon', count: statusCounts.issues },
            ] as const
          ).map((item) => {
            const active = statusFilter === item.key;
            const activeTone =
              item.key === 'completed'
                ? 'bg-emerald-600 text-white shadow-xs'
                : item.key === 'ongoing'
                ? 'bg-amber-600 text-white shadow-xs'
                : item.key === 'issues'
                ? 'bg-red-600 text-white shadow-xs'
                : 'bg-[#0f172a] text-white shadow-xs';
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setStatusFilter(item.key)}
                className={`inline-flex min-h-[40px] sm:min-h-[34px] items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  active ? activeTone : 'text-slate-600 hover:bg-white hover:text-[#0f172a]'
                }`}
              >
                <span>{item.label}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    active ? 'text-white/90' : 'text-slate-500'
                  }`}
                >
                  ({item.count})
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative flex-1 min-w-[200px]">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="BB / No / not ara..."
            aria-label="Tesisat matrisinde ara"
            className="min-h-[40px] sm:min-h-[36px] w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-[#0f172a] placeholder:text-slate-400 focus:border-[#d97706] focus:outline-none"
          />
        </div>

        <button
          type="button"
          onClick={() => htmlImportRef.current?.click()}
          title="Masaüstündeki .html veya .csv dosyasından matris verilerini içe aktar"
          className="inline-flex min-h-[40px] sm:min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-[#0f172a] hover:bg-slate-100 whitespace-nowrap cursor-pointer"
        >
          <FileUp className="h-3.5 w-3.5 text-[#d97706]" />
          HTML / CSV İçe Aktar
        </button>
        <input
          ref={htmlImportRef}
          type="file"
          accept=".html,.htm,.csv"
          onChange={handleHtmlFileSelected}
          className="hidden"
        />
      </div>

      {htmlImportNote && (
        <div className="no-print mt-2.5 flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
          <span>{htmlImportNote}</span>
          <button
            type="button"
            onClick={() => setHtmlImportNote(null)}
            className="font-semibold text-amber-800 hover:underline cursor-pointer shrink-0"
          >
            Kapat
          </button>
        </div>
      )}

      {/* Mobile Touch-First Card Layout (<768px, hidden on print) */}
      <div className="no-print mt-4 space-y-3 md:hidden">
        {filteredRows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
            Seçili filtrelere uyan kontrol satırı yok.
          </div>
        ) : (
          filteredRows.map((row) => {
            const pct = getRowProgressPercent(row);
            const hasIssue = MATRIX_COLUMNS.some((c) => row.checks[c.key] === 'Eksik / Revizyon');
            const isUploading = uploadingTargetId === row.id;

            return (
              <article
                key={`${row.id}-mobile`}
                className={`rounded-lg border p-3.5 ${
                  hasIssue
                    ? 'border-red-300 bg-red-50/35'
                    : row.kind === 'kollektor'
                    ? 'border-slate-300 bg-slate-50'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-2 border-b border-slate-200/80 pb-2.5">
                  <div>
                    <div className="text-sm font-bold text-[#0f172a]">
                      {row.unitLabel}{' '}
                      <span className="font-mono text-xs font-semibold text-[#d97706]">
                        ({row.bbCode})
                      </span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {activeSite === 'all' ? `${SITE_MAP[row.site ?? 'prime-ofis'].label} · ` : ''}
                      {row.floorLabel}
                    </div>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <span
                      className={`text-sm font-bold ${
                        pct === 100
                          ? 'text-emerald-700'
                          : hasIssue
                          ? 'text-red-700'
                          : 'text-[#0f172a]'
                      }`}
                    >
                      %{pct}
                    </span>
                  </div>
                </div>

                <div className="mt-2.5">
                  <label className="block text-[11px] font-medium text-slate-500">
                    Kritik Kontrol Notu
                  </label>
                  <input
                    type="text"
                    value={row.criticalNote}
                    onChange={(e) => onUpdateCriticalNote(row.id, e.target.value)}
                    className="mt-1 min-h-[42px] w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:border-[#d97706] focus:outline-none"
                  />
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  {MATRIX_COLUMNS.map((col) => {
                    const val = row.checks[col.key];
                    return (
                      <div key={col.key}>
                        <label className="block truncate text-[11px] font-medium text-slate-600">
                          {col.shortLabel}
                        </label>
                        <select
                          value={val}
                          onChange={(e) =>
                            onUpdateCheck(row.id, col.key, e.target.value as MatrixStatus)
                          }
                          className={`mt-1 min-h-[42px] w-full rounded-md border px-2 py-1.5 text-xs focus:border-[#d97706] focus:outline-none ${selectTone(val)}`}
                        >
                          {MATRIX_STATUS_OPTIONS.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3">
                  <input
                    type="text"
                    value={row.fieldNote}
                    onChange={(e) => onUpdateFieldNote(row.id, e.target.value)}
                    placeholder="Saha notu ekle..."
                    className="min-h-[42px] w-full rounded-md border border-slate-200 bg-white px-2.5 py-2 text-xs text-[#0f172a] placeholder:text-slate-400 focus:border-[#d97706] focus:outline-none"
                  />
                  <PhotoStrip
                    photos={row.photos}
                    compact
                    onRemove={(pid) => onRemoveRowPhoto(row.id, pid)}
                  />
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <button
                    type="button"
                    disabled={isUploading}
                    onClick={() => fileInputsRef.current[row.id]?.click()}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-[#0f172a] hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                  >
                    <Camera className="h-3.5 w-3.5 text-[#d97706]" />
                    {isUploading ? 'Yükleniyor...' : '+ Foto'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyWa(row)}
                    className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-md bg-[#0f172a] px-3 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
                  >
                    {copiedRowId === row.id ? (
                      <Check className="h-3.5 w-3.5 text-amber-400" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedRowId === row.id ? 'Kopyalandı' : 'WA İş Emri'}
                  </button>
                </div>
              </article>
            );
          })
        )}
      </div>

      {/* Desktop & Print 6-Column Matrix Table (Zero horizontal scroll) */}
      <div className="print-unclamp mt-4 hidden max-h-[600px] overflow-y-auto overflow-x-hidden rounded-lg border border-slate-200 md:block print:block">
        {filteredRows.length === 0 ? (
          <div className="px-6 py-10 text-center text-sm text-slate-500">
            Seçili filtrelere uyan kontrol satırı yok.
          </div>
        ) : (
          <table className="w-full table-fixed border-collapse text-left text-xs">
            <thead className="sticky top-0 z-20 bg-[#0f172a] text-white">
              <tr>
                <th className="w-[92px] px-2.5 py-2.5 font-semibold whitespace-nowrap">Bölüm/No</th>
                <th className="w-[74px] px-2 py-2.5 font-semibold whitespace-nowrap">Kod/BB</th>
                <th className="w-[18%] px-2.5 py-2.5 font-semibold">Kritik Not</th>
                <th className="px-2.5 py-2.5 font-semibold">5 Kontrol (Elektrik &amp; Su)</th>
                <th className="w-[58px] px-2 py-2.5 font-semibold text-center whitespace-nowrap">
                  %
                </th>
                <th className="w-[188px] px-2.5 py-2.5 font-semibold whitespace-nowrap">
                  Not + Foto + WA
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 bg-white">
              {filteredRows.map((row) => {
                const pct = getRowProgressPercent(row);
                const hasIssue = MATRIX_COLUMNS.some((c) => row.checks[c.key] === 'Eksik / Revizyon');
                const isUploading = uploadingTargetId === row.id;

                return (
                  <tr
                    key={row.id}
                    className={`align-top transition-colors ${
                      hasIssue
                        ? 'bg-red-50/30 hover:bg-red-50/50'
                        : row.kind === 'kollektor'
                        ? 'bg-slate-50/70 hover:bg-slate-100/70'
                        : 'hover:bg-slate-50/80'
                    }`}
                  >
                    <td className="border-r border-slate-100 px-2.5 py-2.5">
                      {activeSite === 'all' && (
                        <div className="mb-0.5 text-[10px] font-bold uppercase tracking-wide text-[#d97706]">
                          {SITE_MAP[row.site ?? 'prime-ofis'].label}
                        </div>
                      )}
                      <div className="font-bold text-[#0f172a] leading-tight">
                        {row.floorLabel}
                      </div>
                      <div className="mt-0.5 text-[11px] font-medium text-slate-500">
                        {row.unitLabel}
                      </div>
                    </td>

                    <td className="border-r border-slate-100 px-2 py-2.5 font-mono font-semibold text-[#0f172a] whitespace-nowrap">
                      {row.bbCode}
                    </td>

                    <td className="border-r border-slate-100 px-2 py-2">
                      <textarea
                        rows={2}
                        value={row.criticalNote}
                        onChange={(e) => onUpdateCriticalNote(row.id, e.target.value)}
                        aria-label={`${row.unitLabel} kritik kontrol notu`}
                        className="w-full resize-none rounded border border-transparent bg-transparent px-1.5 py-1 text-[11.5px] leading-snug text-slate-700 hover:border-slate-300 focus:border-[#d97706] focus:bg-white focus:outline-none"
                      />
                    </td>

                    <td className="border-r border-slate-100 px-2.5 py-2">
                      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-1.5 print:hidden">
                        {MATRIX_COLUMNS.map((col) => {
                          const val = row.checks[col.key];
                          return (
                            <div key={col.key} className="min-w-0">
                              <label className="block truncate text-[10.5px] font-medium text-slate-600">
                                {col.shortLabel}
                              </label>
                              <select
                                value={val}
                                onChange={(e) =>
                                  onUpdateCheck(row.id, col.key, e.target.value as MatrixStatus)
                                }
                                aria-label={`${row.unitLabel} ${col.label}`}
                                className={`mt-0.5 w-full rounded border px-1.5 py-1 text-[11px] font-medium focus:border-[#d97706] focus:outline-none cursor-pointer ${selectTone(val)}`}
                              >
                                {MATRIX_STATUS_OPTIONS.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            </div>
                          );
                        })}
                      </div>

                      <div className="hidden print:grid print:grid-cols-2 print:gap-1 print:text-[9.5px]">
                        {MATRIX_COLUMNS.map((col) => (
                          <div key={col.key}>
                            <span className="text-slate-500">{col.shortLabel}:</span>{' '}
                            <span className="font-semibold text-[#0f172a]">
                              {row.checks[col.key]}
                            </span>
                          </div>
                        ))}
                      </div>
                    </td>

                    <td className="border-r border-slate-100 px-2 py-2.5 text-center font-mono tabular-nums">
                      <span
                        className={`inline-block rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          pct === 100
                            ? 'bg-emerald-100 text-emerald-800'
                            : hasIssue
                            ? 'bg-red-100 text-red-700'
                            : pct > 0
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {pct}%
                      </span>
                      <div className="mx-auto mt-1.5 h-1.5 w-10 overflow-hidden rounded-full bg-slate-200">
                        <div
                          className={`h-full ${
                            pct === 100
                              ? 'bg-emerald-600'
                              : hasIssue
                              ? 'bg-red-600'
                              : 'bg-[#d97706]'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </td>

                    <td className="px-2.5 py-2">
                      <input
                        type="text"
                        value={row.fieldNote}
                        onChange={(e) => onUpdateFieldNote(row.id, e.target.value)}
                        placeholder="Saha notu"
                        aria-label={`${row.unitLabel} saha notu`}
                        className="w-full rounded-md border border-slate-200 bg-white px-2 py-1.5 text-xs text-[#0f172a] placeholder:text-slate-400 focus:border-[#d97706] focus:outline-none"
                      />

                      <div className="no-print mt-1.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isUploading}
                          onClick={() => fileInputsRef.current[row.id]?.click()}
                          className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-medium text-[#0f172a] hover:bg-slate-100 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          <Camera className="h-3 w-3 text-[#d97706]" />
                          {isUploading ? '...' : '+ Foto'}
                        </button>
                        <input
                          ref={(el) => {
                            fileInputsRef.current[row.id] = el;
                          }}
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              await onUploadRowPhoto(row.id, file);
                              e.target.value = '';
                            }
                          }}
                        />

                        <button
                          type="button"
                          onClick={() => handleCopyWa(row)}
                          className="inline-flex items-center justify-center gap-1 rounded-full bg-[#0f172a] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                        >
                          {copiedRowId === row.id ? (
                            <Check className="h-3 w-3 text-amber-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          {copiedRowId === row.id ? 'OK' : 'WA'}
                        </button>
                      </div>

                      <PhotoStrip
                        photos={row.photos}
                        compact
                        onRemove={(pid) => onRemoveRowPhoto(row.id, pid)}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
        </>
      )}
    </CollapsibleSection>
  );
};
