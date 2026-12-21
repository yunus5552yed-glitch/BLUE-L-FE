import React, { useMemo, useState } from 'react';
import {
  CalendarClock,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Flag,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import {
  ScheduleItem,
  ScheduleStatus,
  SITE_MAP,
  SiteFilter,
  SiteId,
  SITES,
  TRADE_PRESETS,
} from '../lib/types';
import { CollapsibleSection } from './CollapsibleSection';

interface WorkScheduleSectionProps {
  activeSite: SiteFilter;
  scheduleItems: ScheduleItem[];
  isOpen: boolean;
  onToggle: () => void;
  onAddScheduleItem: (item: Omit<ScheduleItem, 'id'>) => void;
  onUpdateScheduleItem: (id: string, patch: Partial<ScheduleItem>) => void;
  onDeleteScheduleItem: (id: string) => void;
}

const PHASE_PRESETS: string[] = [
  '1. Kaba & Altyapı',
  '1. Tesisat & Altyapı',
  '2. Duvar & Tesisat',
  '2. Sıva & Çatı',
  '3. Sıva & Yalıtım',
  '3. İnce İşler & Cephe',
  '4. Son Montaj',
  '4. Test & Devreye Alma',
  '5. İskan Aşaması',
];

const SCHEDULE_STATUSES: ScheduleStatus[] = [
  'Planlandı',
  'Devam Ediyor',
  'Tamamlandı',
  'Gecikmede',
];

function parseIsoUtc(iso: string): Date {
  const [y, m, d] = iso.split('-').map((n) => parseInt(n, 10));
  if (!y || !m || !d) return new Date();
  return new Date(Date.UTC(y, m - 1, d));
}

function formatShortTr(iso: string): string {
  const dt = parseIsoUtc(iso);
  return dt.toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  });
}

function formatFullTr(iso: string): string {
  const dt = parseIsoUtc(iso);
  return dt.toLocaleDateString('tr-TR', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

function addDays(iso: string, delta: number): string {
  const dt = parseIsoUtc(iso);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

function diffDaysInclusive(startIso: string, endIso: string): number {
  const s = parseIsoUtc(startIso).getTime();
  const e = parseIsoUtc(endIso).getTime();
  return Math.max(1, Math.round((e - s) / 86400000) + 1);
}

function startOfWeekMondayIso(iso: string): string {
  const dt = parseIsoUtc(iso);
  const day = dt.getUTCDay();
  const diff = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diff);
  return dt.toISOString().slice(0, 10);
}

function statusBadgeTone(status: ScheduleStatus): string {
  switch (status) {
    case 'Tamamlandı':
      return 'border-emerald-300 bg-emerald-50 text-emerald-800';
    case 'Devam Ediyor':
      return 'border-amber-300 bg-amber-50 text-amber-900';
    case 'Gecikmede':
      return 'border-red-300 bg-red-50 text-red-800';
    case 'Planlandı':
    default:
      return 'border-slate-300 bg-white text-slate-700';
  }
}

function barColor(status: ScheduleStatus): string {
  switch (status) {
    case 'Tamamlandı':
      return 'bg-emerald-600';
    case 'Devam Ediyor':
      return 'bg-[#d97706]';
    case 'Gecikmede':
      return 'bg-red-600';
    case 'Planlandı':
    default:
      return 'bg-[#0f172a]';
  }
}

async function copySafe(text: string): Promise<boolean> {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // fallback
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

export const WorkScheduleSection: React.FC<WorkScheduleSectionProps> = ({
  activeSite,
  scheduleItems,
  isOpen,
  onToggle,
  onAddScheduleItem,
  onUpdateScheduleItem,
  onDeleteScheduleItem,
}) => {
  const [viewMode, setViewMode] = useState<'timeline' | 'weekly'>('timeline');
  const [quickFilter, setQuickFilter] = useState<'all' | 'this-week' | 'active' | 'iskan'>('all');
  const [showAddForm, setShowAddForm] = useState(false);
  const [waCopied, setWaCopied] = useState(false);

  const todayIso = useMemo(() => new Date().toISOString().slice(0, 10), []);
  const currentWeekStartIso = useMemo(() => startOfWeekMondayIso(todayIso), [todayIso]);
  const currentWeekEndIso = useMemo(() => addDays(currentWeekStartIso, 6), [currentWeekStartIso]);

  // Add item form state
  const [newSite, setNewSite] = useState<SiteId>(activeSite === 'all' ? 'prime-ofis' : activeSite);
  const [newPhase, setNewPhase] = useState(PHASE_PRESETS[0]);
  const [newTitle, setNewTitle] = useState('');
  const [newTrade, setNewTrade] = useState(TRADE_PRESETS[0]);
  const [newStart, setNewStart] = useState(todayIso);
  const [newEnd, setNewEnd] = useState(() => addDays(todayIso, 14));
  const [newStatus, setNewStatus] = useState<ScheduleStatus>('Planlandı');
  const [newNote, setNewNote] = useState('');

  const siteItems = useMemo(() => {
    const base =
      activeSite === 'all'
        ? scheduleItems
        : scheduleItems.filter((item) => item.site === activeSite);
    return [...base].sort((a, b) => a.startDate.localeCompare(b.startDate));
  }, [scheduleItems, activeSite]);

  const filteredItems = useMemo(() => {
    return siteItems.filter((item) => {
      if (quickFilter === 'this-week') {
        return item.startDate <= currentWeekEndIso && item.endDate >= currentWeekStartIso;
      }
      if (quickFilter === 'active') {
        return item.status === 'Devam Ediyor' || item.status === 'Gecikmede';
      }
      if (quickFilter === 'iskan') {
        return (
          item.phase.toLocaleLowerCase('tr-TR').includes('iskan') ||
          item.title.toLocaleLowerCase('tr-TR').includes('iskan')
        );
      }
      return true;
    });
  }, [siteItems, quickFilter, currentWeekStartIso, currentWeekEndIso]);

  const stats = useMemo(() => {
    const total = siteItems.length;
    const completed = siteItems.filter((i) => i.status === 'Tamamlandı').length;
    const ongoing = siteItems.filter((i) => i.status === 'Devam Ediyor').length;
    const delayed = siteItems.filter((i) => i.status === 'Gecikmede').length;
    const avgProgress = total
      ? Math.round(siteItems.reduce((s, i) => s + (i.progress || 0), 0) / total)
      : 0;
    const latestEnd = siteItems.reduce(
      (max, i) => (i.endDate > max ? i.endDate : max),
      ''
    );
    const weeksToIskan = latestEnd
      ? Math.max(1, Math.ceil(diffDaysInclusive(todayIso, latestEnd) / 7))
      : 0;
    return { total, completed, ongoing, delayed, avgProgress, latestEnd, weeksToIskan };
  }, [siteItems, todayIso]);

  const weeks = useMemo(() => {
    if (filteredItems.length === 0) return [];
    let minStart = filteredItems[0].startDate;
    let maxEnd = filteredItems[0].endDate;
    for (const item of filteredItems) {
      if (item.startDate < minStart) minStart = item.startDate;
      if (item.endDate > maxEnd) maxEnd = item.endDate;
    }

    const firstMonday = startOfWeekMondayIso(minStart);
    const result: Array<{
      index: number;
      startIso: string;
      endIso: string;
      label: string;
      isCurrent: boolean;
    }> = [];

    let cursor = firstMonday;
    let idx = 1;
    // Cap at 36 weeks so arbitrary distant dates never lock rendering
    while (cursor <= maxEnd && idx <= 36) {
      const endIso = addDays(cursor, 6);
      const dt = parseIsoUtc(cursor);
      const dd = String(dt.getUTCDate()).padStart(2, '0');
      const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
      result.push({
        index: idx,
        startIso: cursor,
        endIso,
        label: `${dd}.${mm}`,
        isCurrent: cursor === currentWeekStartIso,
      });
      cursor = addDays(cursor, 7);
      idx++;
    }
    return result;
  }, [filteredItems, currentWeekStartIso]);

  const weeklyGroups = useMemo(() => {
    const thisWeek: ScheduleItem[] = [];
    const nextTwoWeeks: ScheduleItem[] = [];
    const upcomingAndIskan: ScheduleItem[] = [];
    const completedList: ScheduleItem[] = [];
    const twoWeeksOutIso = addDays(currentWeekEndIso, 14);

    for (const item of filteredItems) {
      if (item.status === 'Tamamlandı') {
        completedList.push(item);
      } else if (item.startDate <= currentWeekEndIso && item.endDate >= currentWeekStartIso) {
        thisWeek.push(item);
      } else if (item.startDate > currentWeekEndIso && item.startDate <= twoWeeksOutIso) {
        nextTwoWeeks.push(item);
      } else {
        upcomingAndIskan.push(item);
      }
    }

    return { thisWeek, nextTwoWeeks, upcomingAndIskan, completedList };
  }, [filteredItems, currentWeekStartIso, currentWeekEndIso]);

  const handleShiftDates = (item: ScheduleItem, deltaDays: number) => {
    const nextStart = addDays(item.startDate, deltaDays);
    const nextEnd = addDays(item.endDate, deltaDays);
    onUpdateScheduleItem(item.id, { startDate: nextStart, endDate: nextEnd });
  };

  const handleDateChange = (
    item: ScheduleItem,
    field: 'startDate' | 'endDate',
    value: string
  ) => {
    if (!value) return;
    if (field === 'startDate') {
      const adjustedEnd = value > item.endDate ? value : item.endDate;
      onUpdateScheduleItem(item.id, { startDate: value, endDate: adjustedEnd });
    } else {
      const adjustedStart = value < item.startDate ? value : item.startDate;
      onUpdateScheduleItem(item.id, { startDate: adjustedStart, endDate: value });
    }
  };

  const handleStatusChange = (item: ScheduleItem, status: ScheduleStatus) => {
    const patch: Partial<ScheduleItem> = { status };
    if (status === 'Tamamlandı') patch.progress = 100;
    else if (status === 'Planlandı' && item.progress === 100) patch.progress = 0;
    else if (status === 'Devam Ediyor' && item.progress === 0) patch.progress = 25;
    onUpdateScheduleItem(item.id, patch);
  };

  const handleProgressChange = (item: ScheduleItem, val: number) => {
    const clamped = Math.max(0, Math.min(100, val));
    let nextStatus = item.status;
    if (clamped === 100) nextStatus = 'Tamamlandı';
    else if (clamped > 0 && item.status === 'Tamamlandı') nextStatus = 'Devam Ediyor';
    else if (clamped > 0 && item.status === 'Planlandı') nextStatus = 'Devam Ediyor';
    onUpdateScheduleItem(item.id, { progress: clamped, status: nextStatus });
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const siteToUse: SiteId = activeSite === 'all' ? newSite : activeSite;
    const safeEnd = newEnd < newStart ? newStart : newEnd;
    onAddScheduleItem({
      site: siteToUse,
      phase: newPhase,
      title: newTitle.trim(),
      tradeName: newTrade,
      startDate: newStart,
      endDate: safeEnd,
      progress: newStatus === 'Tamamlandı' ? 100 : newStatus === 'Devam Ediyor' ? 25 : 0,
      status: newStatus,
      note: newNote.trim(),
    });
    setNewTitle('');
    setNewNote('');
    setShowAddForm(false);
  };

  const handleCopyScheduleWa = async () => {
    const siteLabel =
      activeSite === 'all'
        ? 'TÜM ŞANTİYELER'
        : `${SITE_MAP[activeSite].label} (${SITE_MAP[activeSite].tag})`;
    const lines: string[] = [
      `📅 *${siteLabel} — Haftalık İmalat & İskan Programı*`,
      stats.latestEnd
        ? `🏁 *Hedef İskan Tarihi:* ${formatFullTr(stats.latestEnd)} (~${stats.weeksToIskan} hafta)`
        : '',
      '',
    ].filter((l) => l !== undefined);

    if (weeklyGroups.thisWeek.length > 0) {
      lines.push('🔨 *Bu Hafta Sahada Aktif İmalatlar:*');
      weeklyGroups.thisWeek.forEach((it) => {
        lines.push(
          `- [${SITE_MAP[it.site].label}] ${it.title} (${formatShortTr(it.startDate)} – ${formatShortTr(it.endDate)} · %${it.progress})`
        );
      });
      lines.push('');
    }

    lines.push('📋 *İskana Kadar Tüm Aşamalar:*');
    siteItems.forEach((it) => {
      lines.push(
        `• *${it.phase}:* ${it.title} | ${formatShortTr(it.startDate)} → ${formatShortTr(it.endDate)} | ${it.status} (%${it.progress})`
      );
    });

    const ok = await copySafe(lines.join('\n').trim());
    if (ok) {
      setWaCopied(true);
      window.setTimeout(() => setWaCopied(false), 2000);
    }
  };

  const siteLabel =
    activeSite === 'all'
      ? 'Tüm Şantiyeler'
      : `${SITE_MAP[activeSite].label} (${SITE_MAP[activeSite].tag})`;

  return (
    <CollapsibleSection
      id="bolum-7"
      kicker={`Bölüm 7 · ${siteLabel} · Haftalık Çalışma Planı & İskan Yol Haritası`}
      title="İş Programı (İskan)"
      icon={<CalendarRange className="h-5 w-5 text-[#d97706] shrink-0" />}
      summaryText={`${stats.total} aşama · ${stats.ongoing} devam ediyor · ${stats.completed} tamamlandı · Genel %${stats.avgProgress}${
        stats.latestEnd ? ` · Hedef İskan: ${formatShortTr(stats.latestEnd)} (~${stats.weeksToIskan} hf)` : ''
      }`}
      isOpen={isOpen}
      onToggle={onToggle}
      headerRight={
        isOpen ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyScheduleWa}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0f172a] hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              {waCopied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[#d97706]" />
              )}
              {waCopied ? 'Program Kopyalandı' : 'Programı WA Kopyala'}
            </button>

            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0f172a] hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              {showAddForm ? (
                <X className="h-3.5 w-3.5 text-slate-500" />
              ) : (
                <Plus className="h-3.5 w-3.5 text-[#d97706]" />
              )}
              {showAddForm ? 'Formu Kapat' : 'Yeni Aşama Ekle'}
            </button>
          </div>
        ) : undefined
      }
    >
      {/* Top Program Summary & Milestone Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="text-[11px] font-medium text-slate-500">Bu Hafta Aktif İşler</div>
          <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#0f172a]">
            {weeklyGroups.thisWeek.length} kalem
          </div>
          <div className="text-[11px] text-slate-500">
            {formatShortTr(currentWeekStartIso)} – {formatShortTr(currentWeekEndIso)}
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="text-[11px] font-medium text-slate-500">Program İlerlemesi</div>
          <div className="mt-0.5 font-mono text-lg font-bold tabular-nums text-[#0f172a]">
            %{stats.avgProgress}
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
            <div
              className="h-full bg-[#d97706]"
              style={{ width: `${stats.avgProgress}%` }}
            />
          </div>
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <div className="text-[11px] font-medium text-slate-500">Aşama Dağılımı</div>
          <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-[#0f172a]">
            {stats.ongoing} Devam · {stats.completed} Bitti
          </div>
          <div className="text-[11px] text-slate-500">
            {stats.delayed > 0 ? (
              <span className="font-semibold text-red-700">{stats.delayed} gecikmede</span>
            ) : (
              'Geciken iş yok'
            )}
          </div>
        </div>

        <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-3">
          <div className="flex items-center gap-1 text-[11px] font-semibold text-amber-900">
            <Flag className="h-3.5 w-3.5 text-[#d97706]" />
            Hedef İskan Teslimi
          </div>
          <div className="mt-0.5 font-mono text-sm sm:text-base font-bold tabular-nums text-[#0f172a]">
            {stats.latestEnd ? formatFullTr(stats.latestEnd) : '—'}
          </div>
          <div className="text-[11px] text-amber-900/80">
            {stats.weeksToIskan > 0 ? `Yaklaşık ${stats.weeksToIskan} hafta` : 'Tarih girin'}
          </div>
        </div>
      </div>

      {/* Add Schedule Row Form */}
      {showAddForm && (
        <form
          onSubmit={handleCreateSubmit}
          className="no-print mt-4 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 md:grid-cols-12"
        >
          {activeSite === 'all' && (
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-slate-600">Şantiye</label>
              <select
                value={newSite}
                onChange={(e) => setNewSite(e.target.value as SiteId)}
                className="mt-1 min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
              >
                {SITES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} ({s.tag})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={activeSite === 'all' ? 'md:col-span-2' : 'md:col-span-3'}>
            <label className="block text-xs font-medium text-slate-600">Aşama</label>
            <select
              value={newPhase}
              onChange={(e) => setNewPhase(e.target.value)}
              className="mt-1 min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
            >
              {PHASE_PRESETS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>

          <div className={activeSite === 'all' ? 'md:col-span-4' : 'md:col-span-5'}>
            <label className="block text-xs font-medium text-slate-600">
              İmalat / İskan Kalemi
            </label>
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Örn: Asansör Montaj & TSE Muayenesi..."
              className="mt-1 min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600">Başlangıç</label>
            <input
              type="date"
              value={newStart}
              onChange={(e) => setNewStart(e.target.value)}
              className="mt-1 min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs font-mono text-[#0f172a] focus:border-[#d97706] focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600">Bitiş</label>
            <input
              type="date"
              value={newEnd}
              onChange={(e) => setNewEnd(e.target.value)}
              className="mt-1 min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs font-mono text-[#0f172a] focus:border-[#d97706] focus:outline-none"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-medium text-slate-600">İlgili İmalat Grubu</label>
            <select
              value={newTrade}
              onChange={(e) => setNewTrade(e.target.value)}
              className="mt-1 min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
            >
              {TRADE_PRESETS.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-medium text-slate-600">Durum</label>
            <select
              value={newStatus}
              onChange={(e) => setNewStatus(e.target.value as ScheduleStatus)}
              className="mt-1 min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
            >
              {SCHEDULE_STATUSES.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-5">
            <label className="block text-xs font-medium text-slate-600">Not / Bağlı Koşul</label>
            <input
              type="text"
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="İlgili test, evrak veya saha detayı..."
              className="mt-1 min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
            />
          </div>

          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              className="min-h-[38px] w-full rounded-md bg-[#0f172a] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
            >
              Programa Ekle
            </button>
          </div>
        </form>
      )}

      {/* Sub-view Switcher & Filters */}
      <div className="no-print mt-4 flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 pb-3">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1">
          <button
            type="button"
            onClick={() => setViewMode('timeline')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'timeline'
                ? 'bg-white text-[#0f172a] shadow-xs'
                : 'text-slate-600 hover:text-[#0f172a]'
            }`}
          >
            <CalendarRange className="h-3.5 w-3.5 text-[#d97706]" />
            Haftalık Zaman Çizelgesi
          </button>
          <button
            type="button"
            onClick={() => setViewMode('weekly')}
            className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
              viewMode === 'weekly'
                ? 'bg-white text-[#0f172a] shadow-xs'
                : 'text-slate-600 hover:text-[#0f172a]'
            }`}
          >
            <CalendarClock className="h-3.5 w-3.5 text-[#d97706]" />
            Haftalık Odak Görünümü
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: 'all', label: `Tümü (${siteItems.length})` },
            { id: 'this-week', label: 'Bu Hafta' },
            { id: 'active', label: 'Devam / Geciken' },
            { id: 'iskan', label: 'İskan Aşaması' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setQuickFilter(f.id as 'all' | 'this-week' | 'active' | 'iskan')}
              className={`min-h-[34px] rounded-md border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                quickFilter === f.id
                  ? 'border-[#0f172a] bg-[#0f172a] text-white'
                  : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* View 1: Weekly Timeline / Gantt + Editable Dates */}
      {viewMode === 'timeline' ? (
        <>
          {/* Mobile Cards (<768px) */}
          <div className="no-print mt-4 space-y-3 md:hidden">
            {filteredItems.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                Seçili filtreye uyan program kalemi yok.
              </div>
            ) : (
              filteredItems.map((item) => {
                const days = diffDaysInclusive(item.startDate, item.endDate);
                return (
                  <article
                    key={`${item.id}-m`}
                    className="rounded-lg border border-slate-200 bg-white p-3.5 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {activeSite === 'all' && (
                            <span className="rounded bg-[#0f172a] px-1.5 py-0.5 text-[10px] font-bold text-white">
                              {SITE_MAP[item.site].label}
                            </span>
                          )}
                          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900">
                            {item.phase}
                          </span>
                        </div>
                        <h3 className="mt-1 text-xs font-bold text-[#0f172a]">{item.title}</h3>
                      </div>
                      <button
                        type="button"
                        onClick={() => onDeleteScheduleItem(item.id)}
                        aria-label="Program kalemini sil"
                        className="p-1.5 text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="block text-[10px] font-medium text-slate-500">
                          Başlangıç
                        </label>
                        <input
                          type="date"
                          value={item.startDate}
                          onChange={(e) => handleDateChange(item, 'startDate', e.target.value)}
                          className="mt-0.5 min-h-[38px] w-full rounded border border-slate-300 px-2 py-1 text-xs font-mono text-[#0f172a]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-medium text-slate-500">
                          Bitiş ({days} gün)
                        </label>
                        <input
                          type="date"
                          value={item.endDate}
                          onChange={(e) => handleDateChange(item, 'endDate', e.target.value)}
                          className="mt-0.5 min-h-[38px] w-full rounded border border-slate-300 px-2 py-1 text-xs font-mono text-[#0f172a]"
                        />
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleShiftDates(item, -7)}
                        className="inline-flex min-h-[34px] items-center gap-0.5 rounded border border-slate-300 bg-slate-50 px-2 text-[11px] font-medium text-slate-700"
                      >
                        <ChevronLeft className="h-3 w-3" /> 1 Hf
                      </button>
                      <button
                        type="button"
                        onClick={() => handleShiftDates(item, 7)}
                        className="inline-flex min-h-[34px] items-center gap-0.5 rounded border border-slate-300 bg-slate-50 px-2 text-[11px] font-medium text-slate-700"
                      >
                        1 Hf <ChevronRight className="h-3 w-3" />
                      </button>
                      <select
                        value={item.status}
                        onChange={(e) =>
                          handleStatusChange(item, e.target.value as ScheduleStatus)
                        }
                        className={`min-h-[34px] flex-1 rounded border px-2 py-1 text-xs font-semibold ${statusBadgeTone(item.status)}`}
                      >
                        {SCHEDULE_STATUSES.map((st) => (
                          <option key={st} value={st}>
                            {st}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={item.progress}
                        onChange={(e) =>
                          handleProgressChange(item, parseInt(e.target.value, 10) || 0)
                        }
                        aria-label="İlerleme yüzdesi"
                        className="min-h-[34px] w-14 rounded border border-slate-300 px-1.5 text-center font-mono text-xs font-bold"
                      />
                    </div>
                  </article>
                );
              })
            )}
          </div>

          {/* Desktop & Print Weekly Gantt Table */}
          <div className="print-unclamp mt-4 hidden overflow-x-auto rounded-lg border border-slate-200 md:block print:block">
            {filteredItems.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-slate-500">
                Seçili filtreye uyan program kalemi yok.
              </div>
            ) : (
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-[#0f172a] text-white">
                  <tr>
                    <th className="sticky left-0 z-20 min-w-[250px] bg-[#0f172a] px-3 py-2.5 font-semibold">
                      Aşama &amp; İmalat Kalemi
                    </th>
                    <th className="min-w-[235px] px-2.5 py-2.5 font-semibold whitespace-nowrap">
                      Tarihler (Düzenlenebilir)
                    </th>
                    <th className="min-w-[148px] px-2 py-2.5 font-semibold whitespace-nowrap">
                      Durum &amp; %
                    </th>
                    {weeks.map((w) => (
                      <th
                        key={w.index}
                        className={`min-w-[46px] border-l border-slate-700 px-1 py-2 text-center font-mono text-[10px] leading-tight whitespace-nowrap ${
                          w.isCurrent ? 'bg-[#d97706] text-white' : 'text-slate-200'
                        }`}
                        title={`${w.startIso} – ${w.endIso}`}
                      >
                        <div>H{w.index}</div>
                        <div className="text-[9px] opacity-85">{w.label}</div>
                      </th>
                    ))}
                    <th className="no-print w-[40px] px-2 py-2.5 text-center font-semibold">Sil</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white">
                  {filteredItems.map((item) => {
                    const days = diffDaysInclusive(item.startDate, item.endDate);
                    const isIskan =
                      item.phase.toLocaleLowerCase('tr-TR').includes('iskan') ||
                      item.title.toLocaleLowerCase('tr-TR').includes('iskan');

                    return (
                      <tr
                        key={item.id}
                        className={`align-middle transition-colors ${
                          isIskan ? 'bg-amber-50/40 hover:bg-amber-50/70' : 'hover:bg-slate-50/80'
                        }`}
                      >
                        <td className="sticky left-0 z-10 border-r border-slate-200 bg-inherit px-3 py-2.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {activeSite === 'all' && (
                              <span className="rounded bg-[#0f172a] px-1.5 py-0.5 text-[10px] font-bold text-white">
                                {SITE_MAP[item.site].label}
                              </span>
                            )}
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                isIskan
                                  ? 'bg-[#d97706] text-white'
                                  : 'bg-slate-100 text-slate-700'
                              }`}
                            >
                              {item.phase}
                            </span>
                          </div>
                          <input
                            type="text"
                            value={item.title}
                            onChange={(e) =>
                              onUpdateScheduleItem(item.id, { title: e.target.value })
                            }
                            aria-label="Program kalemi başlığı"
                            className="mt-1 w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-xs font-bold text-[#0f172a] hover:border-slate-300 focus:border-[#d97706] focus:bg-white focus:outline-none"
                          />
                          <input
                            type="text"
                            value={item.note}
                            onChange={(e) =>
                              onUpdateScheduleItem(item.id, { note: e.target.value })
                            }
                            placeholder="Not ekle..."
                            aria-label="Program kalemi notu"
                            className="mt-0.5 w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-[11px] text-slate-500 hover:border-slate-300 focus:border-[#d97706] focus:bg-white focus:outline-none"
                          />
                        </td>

                        <td className="border-r border-slate-100 px-2.5 py-2 whitespace-nowrap">
                          <div className="flex items-center gap-1">
                            <input
                              type="date"
                              value={item.startDate}
                              onChange={(e) =>
                                handleDateChange(item, 'startDate', e.target.value)
                              }
                              aria-label={`${item.title} başlangıç tarihi`}
                              className="w-[112px] rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[11px] text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                            />
                            <span className="text-slate-400">→</span>
                            <input
                              type="date"
                              value={item.endDate}
                              onChange={(e) =>
                                handleDateChange(item, 'endDate', e.target.value)
                              }
                              aria-label={`${item.title} bitiş tarihi`}
                              className="w-[112px] rounded border border-slate-300 bg-white px-1.5 py-1 font-mono text-[11px] text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                            />
                          </div>
                          <div className="no-print mt-1 flex items-center justify-between gap-2 text-[10.5px] text-slate-500">
                            <span className="font-mono tabular-nums">
                              {days} gün (~{Math.max(1, Math.round(days / 7))} hf)
                            </span>
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleShiftDates(item, -7)}
                                title="1 hafta geri al"
                                className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                -1 Hf
                              </button>
                              <button
                                type="button"
                                onClick={() => handleShiftDates(item, 7)}
                                title="1 hafta ileri kaydır"
                                className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                              >
                                +1 Hf
                              </button>
                            </div>
                          </div>
                        </td>

                        <td className="border-r border-slate-100 px-2 py-2 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <select
                              value={item.status}
                              onChange={(e) =>
                                handleStatusChange(item, e.target.value as ScheduleStatus)
                              }
                              aria-label={`${item.title} durumu`}
                              className={`rounded border px-1.5 py-1 text-[11px] font-semibold focus:border-[#d97706] focus:outline-none cursor-pointer ${statusBadgeTone(item.status)}`}
                            >
                              {SCHEDULE_STATUSES.map((st) => (
                                <option key={st} value={st}>
                                  {st}
                                </option>
                              ))}
                            </select>
                            <div className="flex items-center rounded border border-slate-300 bg-white px-1">
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={item.progress}
                                onChange={(e) =>
                                  handleProgressChange(
                                    item,
                                    parseInt(e.target.value, 10) || 0
                                  )
                                }
                                aria-label={`${item.title} ilerleme yüzdesi`}
                                className="w-9 py-0.5 text-right font-mono text-[11px] font-bold text-[#0f172a] focus:outline-none"
                              />
                              <span className="text-[10px] text-slate-400">%</span>
                            </div>
                          </div>
                        </td>

                        {weeks.map((w) => {
                          const overlaps =
                            item.startDate <= w.endIso && item.endDate >= w.startIso;
                          const isStartWeek =
                            item.startDate >= w.startIso && item.startDate <= w.endIso;
                          const isEndWeek =
                            item.endDate >= w.startIso && item.endDate <= w.endIso;

                          return (
                            <td
                              key={w.index}
                              className={`border-l border-slate-100 px-0.5 py-2 ${
                                w.isCurrent ? 'bg-amber-50/60' : ''
                              }`}
                              title={`${item.title} (${formatShortTr(item.startDate)} – ${formatShortTr(item.endDate)})`}
                            >
                              {overlaps && (
                                <div
                                  className={`h-4 w-full ${barColor(item.status)} ${
                                    isStartWeek ? 'rounded-l-full' : ''
                                  } ${isEndWeek ? 'rounded-r-full' : ''}`}
                                />
                              )}
                            </td>
                          );
                        })}

                        <td className="no-print px-2 py-2 text-center">
                          <button
                            type="button"
                            onClick={() => onDeleteScheduleItem(item.id)}
                            aria-label={`${item.title} sil`}
                            className="inline-flex h-7 w-7 items-center justify-center rounded border border-slate-200 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </>
      ) : (
        /* View 2: Weekly Focus Cards */
        <div className="mt-4 space-y-5">
          {[
            {
              title: `Bu Hafta Sahada Aktif (${formatShortTr(currentWeekStartIso)} – ${formatShortTr(currentWeekEndIso)})`,
              tone: 'border-amber-300 bg-amber-50/40',
              items: weeklyGroups.thisWeek,
            },
            {
              title: 'Önümüzdeki 2 Hafta Başlayacak İmalatlar',
              tone: 'border-slate-200 bg-slate-50/60',
              items: weeklyGroups.nextTwoWeeks,
            },
            {
              title: 'Sonraki Aşamalar & İskan Yol Haritası',
              tone: 'border-slate-200 bg-white',
              items: weeklyGroups.upcomingAndIskan,
            },
            ...(weeklyGroups.completedList.length > 0
              ? [
                  {
                    title: 'Tamamlanan Aşamalar',
                    tone: 'border-emerald-200 bg-emerald-50/30',
                    items: weeklyGroups.completedList,
                  },
                ]
              : []),
          ].map((bucket) => (
            <div key={bucket.title} className={`rounded-lg border p-3.5 ${bucket.tone}`}>
              <h3 className="text-xs font-bold uppercase tracking-wide text-[#0f172a]">
                {bucket.title} ({bucket.items.length})
              </h3>
              {bucket.items.length === 0 ? (
                <p className="mt-2 text-xs text-slate-500">Bu aralıkta kayıtlı aşama yok.</p>
              ) : (
                <div className="mt-2.5 grid grid-cols-1 gap-2.5 lg:grid-cols-2">
                  {bucket.items.map((item) => (
                    <div
                      key={item.id}
                      className="rounded-md border border-slate-200 bg-white p-3 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {activeSite === 'all' && (
                              <span className="rounded bg-[#0f172a] px-1.5 py-0.5 text-[10px] font-bold text-white">
                                {SITE_MAP[item.site].label}
                              </span>
                            )}
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-700">
                              {item.phase}
                            </span>
                          </div>
                          <div className="mt-1 text-xs font-bold text-[#0f172a]">
                            {item.title}
                          </div>
                          {item.note && (
                            <div className="mt-0.5 text-[11px] text-slate-500">{item.note}</div>
                          )}
                        </div>
                        <span
                          className={`rounded border px-2 py-0.5 text-[10px] font-semibold whitespace-nowrap ${statusBadgeTone(item.status)}`}
                        >
                          {item.status} · %{item.progress}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100">
                        <input
                          type="date"
                          value={item.startDate}
                          onChange={(e) => handleDateChange(item, 'startDate', e.target.value)}
                          className="rounded border border-slate-300 px-2 py-1 font-mono text-[11px]"
                        />
                        <span className="text-slate-400">→</span>
                        <input
                          type="date"
                          value={item.endDate}
                          onChange={(e) => handleDateChange(item, 'endDate', e.target.value)}
                          className="rounded border border-slate-300 px-2 py-1 font-mono text-[11px]"
                        />
                        <button
                          type="button"
                          onClick={() => handleShiftDates(item, -7)}
                          className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
                        >
                          -1 Hf
                        </button>
                        <button
                          type="button"
                          onClick={() => handleShiftDates(item, 7)}
                          className="rounded border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
                        >
                          +1 Hf
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </CollapsibleSection>
  );
};
