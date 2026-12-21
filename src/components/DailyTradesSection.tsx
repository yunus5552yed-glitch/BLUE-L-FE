import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  GripVertical,
  Minus,
  Plus,
  Square,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { CollapsibleSection } from './CollapsibleSection';
import {
  PhotoAttachment,
  SITE_MAP,
  SiteFilter,
  SiteId,
  SITES,
  TRADE_PRESETS,
  TradeGroup,
} from '../lib/types';
import { PhotoStrip } from './PhotoStrip';

interface DailyTradesSectionProps {
  activeSite: SiteFilter;
  tradeGroups: TradeGroup[];
  uploadingTargetId: string | null;
  isOpen: boolean;
  onToggle: () => void;
  expandedCompletedIds: Record<string, boolean>;
  onToggleCompletedGroup: (groupId: string) => void;
  onToggleAllCompleted: (show: boolean, groupIds: string[]) => void;
  onAddTradeGroup: (site: SiteId, tradeName: string, headcount: number) => void;
  onDeleteTradeGroup: (groupId: string) => void;
  onReorderTradeGroup: (sourceId: string, targetId: string) => void;
  onUpdateHeadcount: (groupId: string, headcount: number) => void;
  onAddTask: (groupId: string, text: string, isChiefNote?: boolean) => void;
  onCompleteTask: (groupId: string, taskId: string) => void;
  onUndoCompletedTask: (groupId: string, completedId: string) => void;
  onDeleteTask: (groupId: string, taskId: string, isCompleted: boolean) => void;
  onUpdateFieldNote: (groupId: string, fieldNote: string) => void;
  onUploadPhoto: (groupId: string, site: SiteId, file: File) => Promise<void>;
  onRemovePhoto: (groupId: string, photoId: string) => void;
}

export const DailyTradesSection: React.FC<DailyTradesSectionProps> = ({
  activeSite,
  tradeGroups,
  uploadingTargetId,
  isOpen,
  onToggle,
  expandedCompletedIds,
  onToggleCompletedGroup,
  onToggleAllCompleted,
  onAddTradeGroup,
  onDeleteTradeGroup,
  onReorderTradeGroup,
  onUpdateHeadcount,
  onAddTask,
  onCompleteTask,
  onUndoCompletedTask,
  onDeleteTask,
  onUpdateFieldNote,
  onUploadPhoto,
  onRemovePhoto,
}) => {
  const [showAddForm, setShowAddForm] = useState(false);
  const [newSite, setNewSite] = useState<SiteId>(activeSite === 'all' ? 'prime-ofis' : activeSite);
  const [selectedPreset, setSelectedPreset] = useState<string>(TRADE_PRESETS[0]);
  const [customTradeName, setCustomTradeName] = useState('');
  const [newHeadcount, setNewHeadcount] = useState('2');
  const [taskDrafts, setTaskDrafts] = useState<Record<string, string>>({});
  const [taskChiefDrafts, setTaskChiefDrafts] = useState<Record<string, boolean>>({});
  const [draggedGroupId, setDraggedGroupId] = useState<string | null>(null);
  const [dragOverGroupId, setDragOverGroupId] = useState<string | null>(null);
  const fileInputsRef = useRef<Record<string, HTMLInputElement | null>>({});
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});

  const visibleGroups = useMemo(() => {
    if (activeSite === 'all') return tradeGroups;
    return tradeGroups.filter((g) => g.site === activeSite);
  }, [tradeGroups, activeSite]);

  const totalPeople = useMemo(
    () => visibleGroups.reduce((sum, g) => sum + g.headcount, 0),
    [visibleGroups]
  );

  const handleCreateGroup = (e: React.FormEvent) => {
    e.preventDefault();
    const rawName = customTradeName.trim() || selectedPreset;
    if (!rawName) return;
    const tradeName = rawName.toLocaleUpperCase('tr-TR');
    const siteToUse: SiteId = activeSite === 'all' ? newSite : activeSite;
    const parsedPeople = Math.max(0, Math.min(200, parseInt(newHeadcount, 10) || 0));
    onAddTradeGroup(siteToUse, tradeName, parsedPeople);
    setCustomTradeName('');
    setNewHeadcount('2');
    setShowAddForm(false);
  };

  const handleTaskSubmit = (groupId: string, e: React.FormEvent) => {
    e.preventDefault();
    const draft = (taskDrafts[groupId] || '').trim();
    if (!draft) return;
    onAddTask(groupId, draft, Boolean(taskChiefDrafts[groupId]));
    setTaskDrafts((prev) => ({ ...prev, [groupId]: '' }));
    setTaskChiefDrafts((prev) => ({ ...prev, [groupId]: false }));
  };

  const activeTaskCount = useMemo(
    () => visibleGroups.reduce((sum, g) => sum + g.activeTasks.length, 0),
    [visibleGroups]
  );

  const completedGroups = useMemo(
    () => visibleGroups.filter((g) => g.completedTasks.length > 0),
    [visibleGroups]
  );

  const totalCompletedCount = useMemo(
    () => completedGroups.reduce((sum, g) => sum + g.completedTasks.length, 0),
    [completedGroups]
  );

  const anyCompletedOpen = useMemo(
    () => completedGroups.some((g) => Boolean(expandedCompletedIds[g.id])),
    [completedGroups, expandedCompletedIds]
  );

  const siteSummaryPrefix =
    activeSite === 'all'
      ? 'Tüm şantiyeler'
      : `${SITE_MAP[activeSite].label} (${SITE_MAP[activeSite].tag})`;

  return (
    <CollapsibleSection
      id="bolum-1"
      kicker={`Bölüm 1 · ${siteSummaryPrefix} · İmalat ve Ekip Operasyonu`}
      title="Saha İmalat Takibi"
      icon={<ClipboardList className="h-5 w-5 text-[#d97706] shrink-0" />}
      summaryText={`${siteSummaryPrefix} · ${visibleGroups.length} imalat grubu · ${activeTaskCount} açık iş · ${totalPeople} kişi sahada`}
      isOpen={isOpen}
      onToggle={onToggle}
      headerRight={
        isOpen ? (
          <div className="flex flex-wrap items-center gap-2">
            {totalCompletedCount > 0 && (
              <button
                type="button"
                onClick={() =>
                  onToggleAllCompleted(
                    !anyCompletedOpen,
                    completedGroups.map((g) => g.id)
                  )
                }
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  anyCompletedOpen
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                {anyCompletedOpen
                  ? 'Tamamlananları Gizle'
                  : `Tamamlananları Göster (${totalCompletedCount})`}
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowAddForm((v) => !v)}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0f172a] hover:bg-slate-50 whitespace-nowrap cursor-pointer"
            >
              {showAddForm ? <X className="h-3.5 w-3.5 text-slate-500" /> : <Plus className="h-3.5 w-3.5 text-[#d97706]" />}
              {showAddForm ? 'Formu Kapat' : 'Yeni İmalat Grubu'}
            </button>
          </div>
        ) : undefined
      }
    >
      {/* Add New Trade Group Form (Collapsible) */}
      {showAddForm && (
        <form
          onSubmit={handleCreateGroup}
          className="no-print mb-5 grid grid-cols-1 gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5 md:grid-cols-12"
        >
          {activeSite === 'all' && (
            <div className="md:col-span-2">
              <label htmlFor="new-tg-site" className="block text-xs font-medium text-slate-600">
                Şantiye
              </label>
              <select
                id="new-tg-site"
                value={newSite}
                onChange={(e) => setNewSite(e.target.value as SiteId)}
                className="mt-1 min-h-[44px] sm:min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
              >
                {SITES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} ({s.tag})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className={activeSite === 'all' ? 'md:col-span-3' : 'md:col-span-4'}>
            <label htmlFor="new-tg-preset" className="block text-xs font-medium text-slate-600">
              Hazır İmalat Grubu
            </label>
            <select
              id="new-tg-preset"
              value={selectedPreset}
              onChange={(e) => setSelectedPreset(e.target.value)}
              className="mt-1 min-h-[44px] sm:min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
            >
              {TRADE_PRESETS.map((trade) => (
                <option key={trade} value={trade}>
                  {trade}
                </option>
              ))}
            </select>
          </div>

          <div className={activeSite === 'all' ? 'md:col-span-3' : 'md:col-span-4'}>
            <label htmlFor="new-tg-custom" className="block text-xs font-medium text-slate-600">
              Özel İmalat Adı (Opsiyonel)
            </label>
            <input
              id="new-tg-custom"
              type="text"
              value={customTradeName}
              onChange={(e) => setCustomTradeName(e.target.value)}
              placeholder="Örn. Asansör Montaj / Seramik"
              className="mt-1 min-h-[44px] sm:min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-[#0f172a] placeholder:text-slate-400 focus:border-[#d97706] focus:outline-none"
            />
          </div>

          <div className="md:col-span-2">
            <label htmlFor="new-tg-people" className="block text-xs font-medium text-slate-600">
              Ekip (Kişi)
            </label>
            <input
              id="new-tg-people"
              type="number"
              min={0}
              max={200}
              value={newHeadcount}
              onChange={(e) => setNewHeadcount(e.target.value)}
              className="mt-1 min-h-[44px] sm:min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs tabular-nums text-[#0f172a] focus:border-[#d97706] focus:outline-none"
            />
          </div>

          <div className="flex items-end md:col-span-2">
            <button
              type="submit"
              className="inline-flex min-h-[44px] sm:min-h-[38px] w-full items-center justify-center gap-1.5 rounded-md bg-[#0f172a] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Grubu Ekle
            </button>
          </div>
        </form>
      )}

      {/* Trade Group Cards Grid */}
      {visibleGroups.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500">
          Bu şantiye için henüz imalat grubu yok. Sağ üstteki &ldquo;Yeni İmalat Grubu&rdquo; butonundan ekleyebilirsiniz.
        </div>
      ) : (
        <>
          {visibleGroups.length > 1 && (
            <p className="no-print mb-3 flex items-center gap-1.5 text-xs text-slate-500">
              <GripVertical className="h-3.5 w-3.5 shrink-0 text-slate-400" />
              Sıralamayı değiştirmek için kart başlığındaki tutamaçtan mouse ile sürükleyip bırakın veya okları kullanın.
            </p>
          )}
          <div className="grid grid-cols-1 gap-4 sm:gap-5 lg:grid-cols-2">
            {visibleGroups.map((group, groupIndex) => {
              const siteMeta = SITE_MAP[group.site];
              const isUploading = uploadingTargetId === group.id;
              const isDragging = draggedGroupId === group.id;
              const isDropTarget =
                draggedGroupId !== null &&
                draggedGroupId !== group.id &&
                dragOverGroupId === group.id;

              return (
                <article
                  key={group.id}
                  ref={(el) => {
                    cardRefs.current[group.id] = el;
                  }}
                  onDragOver={(e) => {
                    if (!draggedGroupId || draggedGroupId === group.id) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (dragOverGroupId !== group.id) {
                      setDragOverGroupId(group.id);
                    }
                  }}
                  onDragLeave={(e) => {
                    const related = e.relatedTarget as Node | null;
                    if (related && e.currentTarget.contains(related)) return;
                    if (dragOverGroupId === group.id) {
                      setDragOverGroupId(null);
                    }
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    const sourceId = draggedGroupId || e.dataTransfer.getData('text/plain');
                    if (sourceId && sourceId !== group.id) {
                      onReorderTradeGroup(sourceId, group.id);
                    }
                    setDraggedGroupId(null);
                    setDragOverGroupId(null);
                  }}
                  className={`flex flex-col justify-between rounded-lg border p-4 transition-all duration-150 ${
                    isDragging
                      ? 'border-slate-300 bg-slate-50 opacity-50 scale-[0.99]'
                      : isDropTarget
                      ? 'border-[#d97706] bg-amber-50/30 ring-2 ring-[#d97706]/60'
                      : 'border-slate-200 bg-white'
                  }`}
                >
                  <div>
                    {/* Card Header */}
                    <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-100 pb-3">
                      <div className="flex items-start gap-2 min-w-0">
                        {visibleGroups.length > 1 && (
                          <button
                            type="button"
                            draggable
                            onDragStart={(e) => {
                              setDraggedGroupId(group.id);
                              setDragOverGroupId(null);
                              e.dataTransfer.effectAllowed = 'move';
                              e.dataTransfer.setData('text/plain', group.id);
                              const cardEl = cardRefs.current[group.id];
                              if (cardEl && e.dataTransfer.setDragImage) {
                                e.dataTransfer.setDragImage(cardEl, 28, 24);
                              }
                            }}
                            onDragEnd={() => {
                              setDraggedGroupId(null);
                              setDragOverGroupId(null);
                            }}
                            title="Mouse ile sürükleyip sıralayın"
                            aria-label={`${group.tradeName} kartını sürükleyip sırala`}
                            className="no-print mt-0.5 flex h-9 w-7 sm:h-8 sm:w-6 shrink-0 items-center justify-center rounded-md border border-slate-200 bg-slate-50 text-slate-400 hover:border-amber-300 hover:bg-amber-50 hover:text-[#d97706] cursor-grab active:cursor-grabbing"
                          >
                            <GripVertical className="h-4 w-4" />
                          </button>
                        )}
                        <div className="min-w-0">
                          <div className="text-[11px] font-medium text-slate-500">
                            {siteMeta.label} · {siteMeta.tag}
                          </div>
                          <h3 className="mt-0.5 text-lg font-extrabold tracking-tight text-[#0f172a]">
                            {group.tradeName.toLocaleUpperCase('tr-TR')}
                          </h3>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {visibleGroups.length > 1 && (
                          <div className="no-print inline-flex items-center rounded-md border border-slate-200 bg-white">
                            <button
                              type="button"
                              disabled={groupIndex === 0}
                              onClick={() => {
                                if (groupIndex > 0) {
                                  onReorderTradeGroup(group.id, visibleGroups[groupIndex - 1].id);
                                }
                              }}
                              title="Yukarı taşı"
                              aria-label={`${group.tradeName} grubunu yukarı taşı`}
                              className="flex h-11 w-9 sm:h-8 sm:w-7 items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-[#0f172a] disabled:opacity-30 disabled:pointer-events-none rounded-l-md cursor-pointer"
                            >
                              <ArrowUp className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={groupIndex === visibleGroups.length - 1}
                              onClick={() => {
                                if (groupIndex < visibleGroups.length - 1) {
                                  onReorderTradeGroup(group.id, visibleGroups[groupIndex + 1].id);
                                }
                              }}
                              title="Aşağı taşı"
                              aria-label={`${group.tradeName} grubunu aşağı taşı`}
                              className="flex h-11 w-9 sm:h-8 sm:w-7 items-center justify-center border-l border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-[#0f172a] disabled:opacity-30 disabled:pointer-events-none rounded-r-md cursor-pointer"
                            >
                              <ArrowDown className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        )}

                        {/* Headcount Control (>=44px touch height on mobile) */}
                        <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50">
                          <button
                            type="button"
                            onClick={() => onUpdateHeadcount(group.id, Math.max(0, group.headcount - 1))}
                            aria-label="Kişi sayısını azalt"
                            className="no-print flex h-11 w-10 sm:h-8 sm:w-8 items-center justify-center text-slate-600 hover:bg-slate-200/70 rounded-l-md cursor-pointer"
                          >
                            <Minus className="h-3.5 w-3.5" />
                          </button>
                          <span className="px-2.5 font-mono text-xs font-semibold tabular-nums text-[#0f172a] whitespace-nowrap">
                            {group.headcount} kişi
                          </span>
                          <button
                            type="button"
                            onClick={() => onUpdateHeadcount(group.id, group.headcount + 1)}
                            aria-label="Kişi sayısını artır"
                            className="no-print flex h-11 w-10 sm:h-8 sm:w-8 items-center justify-center text-slate-600 hover:bg-slate-200/70 rounded-r-md cursor-pointer"
                          >
                            <Plus className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <button
                          type="button"
                          onClick={() => onDeleteTradeGroup(group.id)}
                          aria-label={`${group.tradeName} grubunu sil`}
                          className="no-print flex h-11 w-10 sm:h-8 sm:w-8 items-center justify-center rounded-md text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>

                  {/* Active Tasks */}
                  <div className="mt-3">
                    <div className="text-xs font-semibold text-slate-700">
                      Devam Eden İşler ({group.activeTasks.length})
                    </div>
                    {group.activeTasks.length === 0 ? (
                      <p className="mt-1.5 text-xs text-slate-400">Aktif iş maddesi yok.</p>
                    ) : (
                      <ul className="mt-2 space-y-1.5">
                        {group.activeTasks.map((task) => (
                          <li
                            key={task.id}
                            className={`flex items-start justify-between gap-2 rounded-md border px-2.5 py-2 text-xs ${
                              task.isChiefNote
                                ? 'border-amber-300 bg-amber-50/70'
                                : 'border-slate-100 bg-slate-50/70'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => onCompleteTask(group.id, task.id)}
                              className="flex min-h-[36px] sm:min-h-0 flex-1 items-start gap-2 py-0.5 text-left text-[#0f172a] hover:text-emerald-700 cursor-pointer"
                            >
                              <Square className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                              <span className="leading-snug">
                                {task.isChiefNote && (
                                  <strong className="mr-1.5 font-mono text-[11px] font-bold text-[#d97706]">
                                    ŞEF ·
                                  </strong>
                                )}
                                {task.text}
                              </span>
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteTask(group.id, task.id, false)}
                              aria-label="Maddeyi sil"
                              className="no-print flex h-9 w-9 sm:h-6 sm:w-6 shrink-0 items-center justify-center rounded text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}

                    {/* Inline Add Task Row */}
                    <form
                      onSubmit={(e) => handleTaskSubmit(group.id, e)}
                      className="no-print mt-2.5 flex items-center gap-1.5"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setTaskChiefDrafts((prev) => ({
                            ...prev,
                            [group.id]: !prev[group.id],
                          }))
                        }
                        title="Bu maddeyi ŞEF kontrolü olarak işaretle"
                        className={`min-h-[42px] sm:min-h-[32px] rounded-md px-2.5 py-1.5 font-mono text-[11px] font-bold transition-colors whitespace-nowrap cursor-pointer ${
                          taskChiefDrafts[group.id]
                            ? 'bg-[#0f172a] text-amber-400'
                            : 'border border-slate-300 bg-white text-slate-500 hover:border-amber-400 hover:text-[#d97706]'
                        }`}
                      >
                        ŞEF
                      </button>
                      <input
                        type="text"
                        value={taskDrafts[group.id] || ''}
                        onChange={(e) =>
                          setTaskDrafts((prev) => ({ ...prev, [group.id]: e.target.value }))
                        }
                        placeholder={
                          taskChiefDrafts[group.id]
                            ? 'ŞEF kontrol maddesi veya talimatı ekle...'
                            : 'Yeni iş veya eksik maddesi ekle...'
                        }
                        className="min-h-[42px] sm:min-h-[32px] flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0f172a] placeholder:text-slate-400 focus:border-[#d97706] focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={!(taskDrafts[group.id] || '').trim()}
                        className="inline-flex min-h-[42px] sm:min-h-[32px] items-center gap-1 rounded-md bg-[#d97706] px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 disabled:opacity-40 whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        Ekle
                      </button>
                    </form>
                  </div>

                  {/* Collapsible Completed Tasks (default hidden; excluded from print when hidden) */}
                  {group.completedTasks.length > 0 && (() => {
                    const isCompletedOpen = Boolean(expandedCompletedIds[group.id]);
                    return (
                      <div
                        className={`mt-3.5 border-t border-slate-100 pt-2.5 ${
                          !isCompletedOpen ? 'no-print' : ''
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onToggleCompletedGroup(group.id)}
                          aria-expanded={isCompletedOpen}
                          className="no-print flex min-h-[40px] sm:min-h-[30px] w-full items-center justify-between gap-2 rounded-md px-1.5 py-1 text-left text-xs font-semibold text-emerald-700 hover:bg-emerald-50/70 transition-colors cursor-pointer"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            {isCompletedOpen ? (
                              <ChevronDown className="h-3.5 w-3.5 text-emerald-700" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5 text-emerald-700" />
                            )}
                            <Check className="h-3.5 w-3.5" />
                            Tamamlananlar ({group.completedTasks.length})
                          </span>
                          <span className="text-[11px] font-medium text-slate-500">
                            {isCompletedOpen ? 'Gizle' : 'Göster'}
                          </span>
                        </button>

                        {isCompletedOpen && (
                          <>
                            <div className="hidden print:flex items-center gap-1 text-xs font-semibold text-emerald-700">
                              <Check className="h-3.5 w-3.5" />
                              Tamamlananlar ({group.completedTasks.length})
                            </div>
                            <ul className="mt-1.5 space-y-1.5">
                              {group.completedTasks.map((done) => (
                                <li
                                  key={done.id}
                                  className="flex items-start justify-between gap-2 text-xs text-slate-500"
                                >
                                  <div className="flex items-start gap-1.5 py-0.5">
                                    <CheckSquare className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                                    <span className="line-through">
                                      {done.isChiefNote && (
                                        <strong className="mr-1 font-mono text-[10px] text-amber-700">
                                          ŞEF ·
                                        </strong>
                                      )}
                                      {done.text}
                                    </span>
                                    <span className="font-mono text-[11px] tabular-nums text-slate-400 whitespace-nowrap">
                                      ({done.completedAt})
                                    </span>
                                  </div>
                                  <div className="no-print flex shrink-0 items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => onUndoCompletedTask(group.id, done.id)}
                                      title="Devam edenlere geri al"
                                      className="flex h-9 w-9 sm:h-6 sm:w-6 items-center justify-center rounded text-slate-400 hover:text-[#0f172a] cursor-pointer"
                                    >
                                      <Undo2 className="h-3.5 w-3.5" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => onDeleteTask(group.id, done.id, true)}
                                      title="Sil"
                                      className="flex h-9 w-9 sm:h-6 sm:w-6 items-center justify-center rounded text-slate-400 hover:text-red-600 cursor-pointer"
                                    >
                                      <Trash2 className="h-3.5 w-3.5" />
                                    </button>
                                  </div>
                                </li>
                              ))}
                            </ul>
                          </>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Yellow-Framed Field Note & + Foto */}
                <div className="mt-4 space-y-2.5 border-t border-slate-100 pt-3">
                  <div
                    className={`rounded-md border border-amber-300 bg-amber-50/60 p-2.5 ${
                      !group.fieldNote.trim() ? 'no-print' : ''
                    }`}
                  >
                    <label
                      htmlFor={`fn-${group.id}`}
                      className="block text-[11px] font-semibold text-amber-900"
                    >
                      Saha / Şef Notu
                    </label>
                    <textarea
                      id={`fn-${group.id}`}
                      rows={2}
                      value={group.fieldNote}
                      onChange={(e) => onUpdateFieldNote(group.id, e.target.value)}
                      placeholder="Saha mühendisi notu, malzeme veya teknik uyarı..."
                      className="print:hidden mt-1 w-full resize-none bg-transparent text-xs text-[#0f172a] placeholder:text-amber-800/50 focus:outline-none"
                    />
                    {group.fieldNote.trim() && (
                      <p className="hidden print:block mt-1 whitespace-pre-wrap text-xs text-[#0f172a]">
                        {group.fieldNote}
                      </p>
                    )}
                  </div>

                  <div className="no-print flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={isUploading}
                      onClick={() => fileInputsRef.current[group.id]?.click()}
                      className="inline-flex min-h-[42px] sm:min-h-[34px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-[#0f172a] hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                    >
                      <Camera className="h-3.5 w-3.5 text-[#d97706]" />
                      {isUploading ? 'Drive Yükleniyor...' : '+ Foto'}
                    </button>
                    <input
                      ref={(el) => {
                        fileInputsRef.current[group.id] = el;
                      }}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (file) {
                          await onUploadPhoto(group.id, group.site, file);
                          e.target.value = '';
                        }
                      }}
                    />
                    <span className="font-mono text-[11px] text-slate-400">
                      {group.photos.length} fotoğraf
                    </span>
                  </div>

                  <PhotoStrip
                    photos={group.photos as PhotoAttachment[]}
                    onRemove={(photoId) => onRemovePhoto(group.id, photoId)}
                  />
                </div>
              </article>
            );
          })}
        </div>
        </>
      )}
    </CollapsibleSection>
  );
};
