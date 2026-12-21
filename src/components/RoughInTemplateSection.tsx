import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckSquare,
  Copy,
  ImagePlus,
  MapPin,
  MousePointer,
  Plus,
  Printer,
  Square,
  Trash2,
  Upload,
} from 'lucide-react';
import { readPhotoBinary } from '../lib/storage';
import {
  ROUGH_IN_CATEGORIES,
  ROUGH_IN_STATUS_OPTIONS,
  RoughInCategory,
  RoughInCheckItem,
  RoughInPin,
  RoughInStatus,
  RoughInTemplate,
} from '../lib/types';

interface RoughInTemplateSectionProps {
  templates: RoughInTemplate[];
  onAddTemplate: (name: string, officeRange: string) => string;
  onDeleteTemplate: (templateId: string) => void;
  onUpdateTemplate: (templateId: string, updater: (tpl: RoughInTemplate) => RoughInTemplate) => void;
  onUploadTemplateImage: (templateId: string, file: File) => Promise<void>;
  onRemoveTemplateImage: (templateId: string) => void;
  onPrintTemplateSheet: () => void;
}

function getDefaultPinPreset(cat: RoughInCategory): { label: string; kotSpec: string } {
  switch (cat) {
    case 'elektrik':
      return { label: 'Anahtar / Priz noktası', kotSpec: 'h=+30 / +110 cm' };
    case 'temiz-su':
      return { label: 'Temiz su çıkışı (Sıcak/Soğuk)', kotSpec: '6-8 bar · Kılıflı' };
    case 'pis-su':
      return { label: 'Pis su gider aksı', kotSpec: 'Ø50/100 · %1-2 meyil' };
    case 'tavan-klima':
      return { label: 'Tavan / Klima / Pano sortisi', kotSpec: 'Tavan / Drenaj %1.5' };
  }
}

function getNextPinCode(pins: RoughInPin[], category: RoughInCategory): string {
  const meta = ROUGH_IN_CATEGORIES.find((c) => c.id === category)!;
  const existingNums = pins
    .filter((p) => p.category === category)
    .map((p) => {
      const m = p.code.match(/-(\d+)$/);
      return m ? parseInt(m[1], 10) : 0;
    });
  const maxNum = existingNums.length > 0 ? Math.max(...existingNums) : 0;
  return `${meta.prefix}-${String(maxNum + 1).padStart(2, '0')}`;
}

function statusPillTone(status: RoughInStatus): string {
  switch (status) {
    case 'Uygun':
      return 'border-emerald-300 bg-emerald-50 text-emerald-800';
    case 'Eksik / Revizyon':
      return 'border-red-300 bg-red-50 text-red-800';
    case 'Beklemede':
    default:
      return 'border-slate-200 bg-slate-50 text-slate-700';
  }
}

async function copyTextSafe(text: string): Promise<boolean> {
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

export const RoughInTemplateSection: React.FC<RoughInTemplateSectionProps> = ({
  templates,
  onAddTemplate,
  onDeleteTemplate,
  onUpdateTemplate,
  onUploadTemplateImage,
  onRemoveTemplateImage,
  onPrintTemplateSheet,
}) => {
  const [activeTemplateId, setActiveTemplateId] = useState<string>(
    () => templates[0]?.id || ''
  );
  const [activeCategory, setActiveCategory] = useState<RoughInCategory>('elektrik');
  const [interactionMode, setInteractionMode] = useState<'place' | 'select'>('place');
  const [selectedPinId, setSelectedPinId] = useState<string | null>(null);
  const [resolvedImageUrl, setResolvedImageUrl] = useState<string | null>(null);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  // Add new template inline form
  const [showAddTplForm, setShowAddTplForm] = useState(false);
  const [newTplName, setNewTplName] = useState('');
  const [newTplRange, setNewTplRange] = useState('');

  // Add checklist item inline form
  const [newCheckCategory, setNewCheckCategory] = useState<RoughInCategory>('elektrik');
  const [newCheckText, setNewCheckText] = useState('');
  const [newCheckKot, setNewCheckKot] = useState('');

  const [waCopied, setWaCopied] = useState(false);

  const canvasRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragStateRef = useRef<{
    pinId: string;
    startClientX: number;
    startClientY: number;
    moved: boolean;
  } | null>(null);
  const suppressNextCanvasClickRef = useRef(false);

  const activeTemplate = useMemo(
    () => templates.find((t) => t.id === activeTemplateId) || templates[0],
    [templates, activeTemplateId]
  );

  useEffect(() => {
    if (activeTemplate && activeTemplate.id !== activeTemplateId) {
      setActiveTemplateId(activeTemplate.id);
    }
  }, [activeTemplate, activeTemplateId]);

  useEffect(() => {
    setSelectedPinId(null);
  }, [activeTemplate?.id]);

  // Resolve high-res image from IndexedDB first, falling back to lightweight imagePreviewDataUrl
  useEffect(() => {
    let active = true;
    let createdObjectUrl: string | null = null;

    async function loadPlanImage() {
      if (!activeTemplate) {
        setResolvedImageUrl(null);
        return;
      }
      if (activeTemplate.imageLocalId) {
        const stored = await readPhotoBinary(activeTemplate.imageLocalId);
        if (!active) return;
        if (stored && stored.bytes.byteLength > 0) {
          const copy = new Uint8Array(stored.bytes.byteLength);
          copy.set(stored.bytes);
          const blob = new Blob([copy], { type: stored.mimeType || 'image/jpeg' });
          createdObjectUrl = URL.createObjectURL(blob);
          setResolvedImageUrl(createdObjectUrl);
          return;
        }
      }
      if (active) {
        setResolvedImageUrl(activeTemplate.imagePreviewDataUrl || null);
      }
    }

    void loadPlanImage();

    return () => {
      active = false;
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [activeTemplate?.id, activeTemplate?.imageLocalId, activeTemplate?.imagePreviewDataUrl]);

  const selectedPin = useMemo(
    () => activeTemplate?.pins.find((p) => p.id === selectedPinId) || null,
    [activeTemplate, selectedPinId]
  );

  const checklistStats = useMemo(() => {
    if (!activeTemplate) return { total: 0, checked: 0 };
    const total = activeTemplate.checklist.length;
    const checked = activeTemplate.checklist.filter((c) => c.checked).length;
    return { total, checked };
  }, [activeTemplate]);

  const handlePlanFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeTemplate) return;
    setIsUploadingImage(true);
    try {
      await onUploadTemplateImage(activeTemplate.id, file);
    } finally {
      setIsUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (suppressNextCanvasClickRef.current) {
      suppressNextCanvasClickRef.current = false;
      return;
    }
    if (!activeTemplate || !resolvedImageUrl || interactionMode !== 'place') return;
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;

    const rawX = ((e.clientX - rect.left) / rect.width) * 100;
    const rawY = ((e.clientY - rect.top) / rect.height) * 100;
    const xPercent = Math.round(Math.max(2, Math.min(98, rawX)) * 10) / 10;
    const yPercent = Math.round(Math.max(2, Math.min(98, rawY)) * 10) / 10;

    const preset = getDefaultPinPreset(activeCategory);
    const code = getNextPinCode(activeTemplate.pins, activeCategory);
    const newPin: RoughInPin = {
      id: `pin-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      category: activeCategory,
      code,
      xPercent,
      yPercent,
      label: preset.label,
      kotSpec: preset.kotSpec,
      status: 'Beklemede',
      note: '',
    };

    onUpdateTemplate(activeTemplate.id, (tpl) => ({
      ...tpl,
      pins: [...tpl.pins, newPin],
    }));
    setSelectedPinId(newPin.id);
  };

  const handlePinPointerDown = (e: React.PointerEvent<HTMLButtonElement>, pin: RoughInPin) => {
    e.stopPropagation();
    e.preventDefault();
    setSelectedPinId(pin.id);
    if (!activeTemplate) return;

    dragStateRef.current = {
      pinId: pin.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      moved: false,
    };

    const tplId = activeTemplate.id;

    const onWindowPointerMove = (moveEvt: PointerEvent) => {
      const ds = dragStateRef.current;
      if (!ds) return;
      const dx = moveEvt.clientX - ds.startClientX;
      const dy = moveEvt.clientY - ds.startClientY;
      if (!ds.moved && Math.hypot(dx, dy) < 4) return;
      ds.moved = true;

      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect || rect.width === 0 || rect.height === 0) return;
      const rawX = ((moveEvt.clientX - rect.left) / rect.width) * 100;
      const rawY = ((moveEvt.clientY - rect.top) / rect.height) * 100;
      const nextX = Math.round(Math.max(2, Math.min(98, rawX)) * 10) / 10;
      const nextY = Math.round(Math.max(2, Math.min(98, rawY)) * 10) / 10;

      onUpdateTemplate(tplId, (tpl) => ({
        ...tpl,
        pins: tpl.pins.map((p) =>
          p.id === ds.pinId ? { ...p, xPercent: nextX, yPercent: nextY } : p
        ),
      }));
    };

    const onWindowPointerUp = () => {
      if (dragStateRef.current?.moved) {
        suppressNextCanvasClickRef.current = true;
      }
      dragStateRef.current = null;
      window.removeEventListener('pointermove', onWindowPointerMove);
      window.removeEventListener('pointerup', onWindowPointerUp);
    };

    window.addEventListener('pointermove', onWindowPointerMove);
    window.addEventListener('pointerup', onWindowPointerUp);
  };

  const handleUpdatePin = (pinId: string, patch: Partial<RoughInPin>) => {
    if (!activeTemplate) return;
    onUpdateTemplate(activeTemplate.id, (tpl) => ({
      ...tpl,
      pins: tpl.pins.map((p) => (p.id === pinId ? { ...p, ...patch } : p)),
    }));
  };

  const handleDeletePin = (pinId: string) => {
    if (!activeTemplate) return;
    onUpdateTemplate(activeTemplate.id, (tpl) => ({
      ...tpl,
      pins: tpl.pins.filter((p) => p.id !== pinId),
    }));
    if (selectedPinId === pinId) setSelectedPinId(null);
  };

  const handleToggleChecklistItem = (itemId: string) => {
    if (!activeTemplate) return;
    onUpdateTemplate(activeTemplate.id, (tpl) => ({
      ...tpl,
      checklist: tpl.checklist.map((item) =>
        item.id === itemId ? { ...item, checked: !item.checked } : item
      ),
    }));
  };

  const handleAddChecklistItem = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeTemplate || !newCheckText.trim()) return;
    const item: RoughInCheckItem = {
      id: `rc-${Date.now().toString(36)}`,
      category: newCheckCategory,
      text: newCheckText.trim(),
      kotHint: newCheckKot.trim() || 'Saha kontrol',
      checked: false,
    };
    onUpdateTemplate(activeTemplate.id, (tpl) => ({
      ...tpl,
      checklist: [...tpl.checklist, item],
    }));
    setNewCheckText('');
    setNewCheckKot('');
  };

  const handleDeleteChecklistItem = (itemId: string) => {
    if (!activeTemplate) return;
    onUpdateTemplate(activeTemplate.id, (tpl) => ({
      ...tpl,
      checklist: tpl.checklist.filter((item) => item.id !== itemId),
    }));
  };

  const handleCreateTemplate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTplName.trim()) return;
    const createdId = onAddTemplate(
      newTplName.trim(),
      newTplRange.trim() || 'Özel Ofis Tipi'
    );
    setActiveTemplateId(createdId);
    setNewTplName('');
    setNewTplRange('');
    setShowAddTplForm(false);
  };

  const handleCopyWhatsAppIssues = async () => {
    if (!activeTemplate) return;
    const lines: string[] = [
      `📐 *PRİME OFİS — SIVA ALTI ŞABLON KONTROLÜ*`,
      `📍 *Şablon:* ${activeTemplate.name} (${activeTemplate.officeRange})`,
      `📅 *Tarih:* ${new Date().toLocaleDateString('tr-TR')}`,
      '',
    ];

    const issuePins = activeTemplate.pins.filter((p) => p.status === 'Eksik / Revizyon');
    if (issuePins.length > 0) {
      lines.push(`🚨 *Eksik / Revizyon Noktaları (${issuePins.length}):*`);
      issuePins.forEach((p) => {
        lines.push(
          ` - *[${p.code}]* ${p.label} (${p.kotSpec})${p.note ? ` · _${p.note}_` : ''}`
        );
      });
    } else if (activeTemplate.pins.length > 0) {
      lines.push(`📌 *İşaretli Noktalar (${activeTemplate.pins.length} adet):*`);
      activeTemplate.pins.forEach((p) => {
        lines.push(` - [${p.code}] ${p.label} (${p.kotSpec}) · ${p.status}`);
      });
    }

    const pendingChecks = activeTemplate.checklist.filter((c) => !c.checked);
    if (pendingChecks.length > 0) {
      lines.push('');
      lines.push(`⏳ *Kontrol Edilecek Maddeler (${pendingChecks.length}):*`);
      pendingChecks.slice(0, 12).forEach((c) => {
        const prefix = ROUGH_IN_CATEGORIES.find((cat) => cat.id === c.category)?.prefix || '-';
        lines.push(` - [${prefix}] ${c.text}`);
      });
    }

    if (activeTemplate.fieldRecommendationNote.trim()) {
      lines.push('');
      lines.push(`📝 *Saha Notu:* ${activeTemplate.fieldRecommendationNote.trim()}`);
    }

    const ok = await copyTextSafe(lines.join('\n'));
    if (ok) {
      setWaCopied(true);
      window.setTimeout(() => setWaCopied(false), 2000);
    }
  };

  if (!activeTemplate) return null;

  return (
    <div className="template-print-sheet mt-4 space-y-4">
      {/* Focused A4 Print-Only Header & Hand-Fillable Site Check Boxes */}
      <div className="hidden print:block border-b-2 border-[#0f172a] pb-3">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-slate-600">
              BLUE LİFE &amp; PRİME OFİS (#BLS2) · SIVA ALTI TESİSAT KONTROL FÖYÜ
            </div>
            <h2 className="mt-0.5 font-display text-base font-bold text-[#0f172a]">
              {activeTemplate.name}
            </h2>
            <p className="text-[11px] text-slate-600">{activeTemplate.officeRange}</p>
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded border border-slate-400 px-3 py-2 text-[11px] text-[#0f172a]">
            <div>
              Kat / Ofis No: <span className="font-mono">____________</span>
            </div>
            <div>
              BB Kodu: <span className="font-mono">________</span>
            </div>
            <div>
              Tarih: <span className="font-mono">____/____/202__</span>
            </div>
            <div>
              Kontrol Eden: <span className="font-mono">____________</span>
            </div>
          </div>
        </div>
      </div>

      {/* Screen Toolbar: Template Tabs + Actions */}
      <div className="no-print space-y-3 rounded-lg border border-slate-200 bg-slate-50 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {templates.map((tpl) => {
              const active = tpl.id === activeTemplate.id;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setActiveTemplateId(tpl.id)}
                  className={`min-h-[40px] sm:min-h-[34px] rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    active
                      ? 'bg-[#0f172a] text-white'
                      : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {tpl.name} ({tpl.pins.length})
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setShowAddTplForm((v) => !v)}
              className="inline-flex min-h-[40px] sm:min-h-[34px] items-center gap-1 rounded-md border border-dashed border-slate-400 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:border-[#d97706] hover:text-[#d97706] whitespace-nowrap cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Yeni Şablon
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyWhatsAppIssues}
              className="inline-flex min-h-[40px] sm:min-h-[34px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0f172a] hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              {waCopied ? (
                <Check className="h-3.5 w-3.5 text-emerald-600" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-[#d97706]" />
              )}
              {waCopied ? 'Kopyalandı' : 'WhatsApp Özeti'}
            </button>

            <button
              type="button"
              onClick={onPrintTemplateSheet}
              className="inline-flex min-h-[40px] sm:min-h-[34px] items-center gap-1.5 rounded-md bg-[#d97706] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 whitespace-nowrap cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Şablon Föyü Yazdır (A4)
            </button>
          </div>
        </div>

        {/* Add New Template Inline Form */}
        {showAddTplForm && (
          <form
            onSubmit={handleCreateTemplate}
            className="grid grid-cols-1 gap-2 rounded-md border border-slate-200 bg-white p-3 sm:grid-cols-12"
          >
            <div className="sm:col-span-5">
              <input
                type="text"
                value={newTplName}
                onChange={(e) => setNewTplName(e.target.value)}
                placeholder="Şablon adı (Örn. Tip D — Teraslı Ofis)"
                className="min-h-[40px] sm:min-h-[34px] w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-5">
              <input
                type="text"
                value={newTplRange}
                onChange={(e) => setNewTplRange(e.target.value)}
                placeholder="Kapsadığı ofisler (Örn. BB-7, BB-8 · 1.-3. Kat)"
                className="min-h-[40px] sm:min-h-[34px] w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
              />
            </div>
            <div className="sm:col-span-2 flex gap-1.5">
              <button
                type="submit"
                disabled={!newTplName.trim()}
                className="min-h-[40px] sm:min-h-[34px] flex-1 rounded-md bg-[#0f172a] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
              >
                Ekle
              </button>
            </div>
          </form>
        )}

        {/* Active Template Metadata + Upload Controls */}
        <div className="grid grid-cols-1 gap-2.5 border-t border-slate-200 pt-3 lg:grid-cols-12 lg:items-end">
          <div className="lg:col-span-4">
            <label className="block text-[11px] font-medium text-slate-600">Şablon Başlığı</label>
            <input
              type="text"
              value={activeTemplate.name}
              onChange={(e) =>
                onUpdateTemplate(activeTemplate.id, (tpl) => ({
                  ...tpl,
                  name: e.target.value,
                }))
              }
              className="mt-1 min-h-[40px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0f172a] focus:border-[#d97706] focus:outline-none"
            />
          </div>

          <div className="lg:col-span-4">
            <label className="block text-[11px] font-medium text-slate-600">
              Kapsadığı Ofis / Kat Aralığı
            </label>
            <input
              type="text"
              value={activeTemplate.officeRange}
              onChange={(e) =>
                onUpdateTemplate(activeTemplate.id, (tpl) => ({
                  ...tpl,
                  officeRange: e.target.value,
                }))
              }
              className="mt-1 min-h-[40px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
            />
          </div>

          <div className="lg:col-span-4 flex flex-wrap items-center gap-2 lg:justify-end">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handlePlanFileChange}
            />
            <button
              type="button"
              disabled={isUploadingImage}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[40px] sm:min-h-[34px] items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-[#0f172a] hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5 text-[#d97706]" />
              {isUploadingImage
                ? 'Yükleniyor...'
                : resolvedImageUrl
                ? 'Kat Planını Değiştir'
                : 'Kat Planı Görseli Yükle'}
            </button>

            {resolvedImageUrl && (
              <button
                type="button"
                onClick={() => onRemoveTemplateImage(activeTemplate.id)}
                className="inline-flex min-h-[40px] sm:min-h-[34px] items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Planı Sil
              </button>
            )}

            {templates.length > 1 && (
              <button
                type="button"
                onClick={() => onDeleteTemplate(activeTemplate.id)}
                title="Bu şablon sekmesini sil"
                className="inline-flex min-h-[40px] sm:min-h-[34px] items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:border-red-300 hover:bg-red-50 hover:text-red-700 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* 4-Discipline Pin Placement Palette */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-slate-600 mr-1">
              İşaretleme Grubu:
            </span>
            {ROUGH_IN_CATEGORIES.map((cat) => {
              const selected = activeCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setActiveCategory(cat.id);
                    setInteractionMode('place');
                  }}
                  className={`inline-flex min-h-[38px] sm:min-h-[32px] items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                    selected && interactionMode === 'place'
                      ? 'border-[#0f172a] bg-[#0f172a] text-white'
                      : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span
                    className={`inline-flex h-4 w-4 items-center justify-center rounded-sm font-mono text-[10px] font-bold ${cat.dotBgClass}`}
                  >
                    {cat.prefix}
                  </span>
                  {cat.shortLabel}
                </button>
              );
            })}
          </div>

          <div className="inline-flex items-center rounded-md border border-slate-300 bg-white p-0.5">
            <button
              type="button"
              onClick={() => setInteractionMode('place')}
              className={`inline-flex min-h-[34px] sm:min-h-[28px] items-center gap-1 rounded px-2.5 py-1 text-xs font-medium cursor-pointer ${
                interactionMode === 'place'
                  ? 'bg-[#d97706] text-white'
                  : 'text-slate-600 hover:text-[#0f172a]'
              }`}
            >
              <MapPin className="h-3.5 w-3.5" />
              Tıkla: Nokta Ekle
            </button>
            <button
              type="button"
              onClick={() => setInteractionMode('select')}
              className={`inline-flex min-h-[34px] sm:min-h-[28px] items-center gap-1 rounded px-2.5 py-1 text-xs font-medium cursor-pointer ${
                interactionMode === 'select'
                  ? 'bg-[#0f172a] text-white'
                  : 'text-slate-600 hover:text-[#0f172a]'
              }`}
            >
              <MousePointer className="h-3.5 w-3.5" />
              Seç / Taşı
            </button>
          </div>
        </div>
      </div>

      {/* Main Workspace: Floor Plan Canvas (Left) + Pin Inspector & Legend (Right) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-8 print:col-span-12">
          {resolvedImageUrl ? (
            <div className="space-y-1.5">
              <div
                ref={canvasRef}
                onClick={handleCanvasClick}
                className={`relative w-full overflow-hidden rounded-lg border border-slate-300 bg-white select-none ${
                  interactionMode === 'place' ? 'cursor-crosshair' : 'cursor-default'
                }`}
              >
                <img
                  src={resolvedImageUrl}
                  alt={`${activeTemplate.name} kat planı`}
                  draggable={false}
                  className="block w-full h-auto max-h-[680px] object-contain mx-auto pointer-events-none"
                />

                {activeTemplate.pins.map((pin) => {
                  const cat = ROUGH_IN_CATEGORIES.find((c) => c.id === pin.category)!;
                  const isSelected = pin.id === selectedPinId;
                  const isIssue = pin.status === 'Eksik / Revizyon';
                  const isOk = pin.status === 'Uygun';

                  return (
                    <button
                      key={pin.id}
                      type="button"
                      onPointerDown={(e) => handlePinPointerDown(e, pin)}
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        left: `${pin.xPercent}%`,
                        top: `${pin.yPercent}%`,
                      }}
                      title={`${pin.code} · ${pin.label} (${pin.kotSpec})`}
                      aria-label={`${pin.code} ${pin.label}`}
                      className={`absolute -translate-x-1/2 -translate-y-1/2 inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-bold shadow-sm transition-transform cursor-grab active:cursor-grabbing ${
                        cat.dotBgClass
                      } ${
                        isSelected
                          ? 'z-30 scale-115 ring-2 ring-offset-1 ring-[#0f172a]'
                          : 'z-20 hover:scale-110'
                      } ${
                        isIssue
                          ? 'outline-2 outline-red-500'
                          : isOk
                          ? 'outline-2 outline-emerald-400'
                          : ''
                      }`}
                    >
                      <span>{pin.code}</span>
                      {isIssue && <AlertTriangle className="h-2.5 w-2.5 text-amber-200" />}
                    </button>
                  );
                })}
              </div>
              <p className="no-print text-[11px] text-slate-500">
                İpucu: Plan üzerinde herhangi bir duvar/kolona tıklayarak <strong>{ROUGH_IN_CATEGORIES.find((c) => c.id === activeCategory)?.prefix}</strong> nokta ekleyin; mevcut pinleri sürükleyerek yerini kaydırabilirsiniz.
              </p>
            </div>
          ) : (
            <div className="no-print flex min-h-[320px] flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 bg-slate-50/70 p-6 text-center">
              <ImagePlus className="h-10 w-10 text-slate-400" />
              <h3 className="mt-3 text-sm font-bold text-[#0f172a]">
                {activeTemplate.name} için Kat Planı Görseli Yükleyin
              </h3>
              <p className="mt-1 max-w-md text-xs text-slate-500 leading-relaxed">
                Mimari/tesisat kat planı görselini (PNG, JPG veya ekran görüntüsü) yükledikten sonra üzerine tıklayıp anahtar, priz, temiz su, pis su ve tavan/klima noktalarını kodlu olarak işaretleyip A4 çıktı alabilirsiniz.
              </p>
              <button
                type="button"
                disabled={isUploadingImage}
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex min-h-[42px] items-center gap-2 rounded-md bg-[#0f172a] px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 cursor-pointer"
              >
                <Upload className="h-4 w-4 text-[#d97706]" />
                {isUploadingImage ? 'Görsel Hazırlanıyor...' : 'Kat Planı Görseli Seç'}
              </button>
            </div>
          )}
        </div>

        {/* Screen Side Panel: Selected Pin Editor + Pin List */}
        <div className="no-print space-y-3 lg:col-span-4">
          {selectedPin ? (
            <div className="rounded-lg border border-amber-300 bg-amber-50/40 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2 border-b border-amber-200 pb-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex rounded px-1.5 py-0.5 font-mono text-xs font-bold ${
                      ROUGH_IN_CATEGORIES.find((c) => c.id === selectedPin.category)?.dotBgClass
                    }`}
                  >
                    {selectedPin.code}
                  </span>
                  <span className="text-xs font-bold text-[#0f172a]">Seçili Nokta</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeletePin(selectedPin.id)}
                  className="inline-flex min-h-[32px] items-center gap-1 rounded px-2 py-1 text-xs font-medium text-red-700 hover:bg-red-100 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Sil
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600">
                  Nokta Açıklaması (Anahtar / Priz / Boru)
                </label>
                <input
                  type="text"
                  value={selectedPin.label}
                  onChange={(e) => handleUpdatePin(selectedPin.id, { label: e.target.value })}
                  className="mt-1 min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    Kot / Ölçü / Çap
                  </label>
                  <input
                    type="text"
                    value={selectedPin.kotSpec}
                    onChange={(e) => handleUpdatePin(selectedPin.id, { kotSpec: e.target.value })}
                    placeholder="h=+30 cm"
                    className="mt-1 min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600">
                    Saha Durumu
                  </label>
                  <select
                    value={selectedPin.status}
                    onChange={(e) =>
                      handleUpdatePin(selectedPin.id, {
                        status: e.target.value as RoughInStatus,
                      })
                    }
                    className={`mt-1 min-h-[38px] w-full rounded-md border px-2 py-1.5 text-xs font-semibold focus:border-[#d97706] focus:outline-none ${statusPillTone(
                      selectedPin.status
                    )}`}
                  >
                    {ROUGH_IN_STATUS_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-slate-600">
                  Kontrol / Revizyon Notu
                </label>
                <input
                  type="text"
                  value={selectedPin.note}
                  onChange={(e) => handleUpdatePin(selectedPin.id, { note: e.target.value })}
                  placeholder="Örn. Sıva payı +2 cm bırakılacak, tapalı"
                  className="mt-1 min-h-[38px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                />
              </div>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-500">
              Düzenlemek için plan üzerindeki veya aşağıdaki listedeki bir noktaya tıklayın.
            </div>
          )}

          {/* Placed Pins List */}
          <div className="rounded-lg border border-slate-200 bg-white p-3.5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2">
              <h4 className="text-xs font-bold text-[#0f172a]">
                İşaretli Noktalar ({activeTemplate.pins.length})
              </h4>
              <span className="font-mono text-[11px] text-slate-400">E · S · P · T</span>
            </div>

            {activeTemplate.pins.length === 0 ? (
              <p className="mt-2.5 text-xs text-slate-400">
                Henüz işaretlenmiş nokta yok. Kat planı üzerine tıklayarak ekleyin.
              </p>
            ) : (
              <ul className="mt-2 max-h-[360px] space-y-1.5 overflow-y-auto pr-0.5">
                {activeTemplate.pins.map((pin) => {
                  const cat = ROUGH_IN_CATEGORIES.find((c) => c.id === pin.category)!;
                  const active = pin.id === selectedPinId;
                  return (
                    <li key={pin.id}>
                      <button
                        type="button"
                        onClick={() => setSelectedPinId(pin.id)}
                        className={`flex w-full items-start justify-between gap-2 rounded-md border p-2 text-left transition-colors cursor-pointer ${
                          active
                            ? 'border-[#d97706] bg-amber-50/50'
                            : 'border-slate-100 bg-slate-50/70 hover:bg-slate-100'
                        }`}
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <span
                            className={`mt-0.5 shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-bold ${cat.dotBgClass}`}
                          >
                            {pin.code}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-[#0f172a]">
                              {pin.label}
                            </div>
                            <div className="font-mono text-[10px] text-slate-500">
                              {pin.kotSpec} · {pin.status}
                            </div>
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Print-Only Legend Table of Marked Pins */}
      {activeTemplate.pins.length > 0 && (
        <div className="hidden print:block mt-3">
          <h3 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-[#0f172a]">
            İşaretli Tesisat Noktaları Lejantı ({activeTemplate.pins.length} Nokta)
          </h3>
          <table className="w-full border-collapse text-[10px]">
            <thead>
              <tr className="bg-slate-100 text-left text-[#0f172a]">
                <th className="border border-slate-300 px-2 py-1 font-mono">Kod</th>
                <th className="border border-slate-300 px-2 py-1">Grup</th>
                <th className="border border-slate-300 px-2 py-1">Nokta Açıklaması</th>
                <th className="border border-slate-300 px-2 py-1 font-mono">Kot / Ölçü</th>
                <th className="border border-slate-300 px-2 py-1">Durum / Saha Notu</th>
                <th className="border border-slate-300 px-2 py-1 text-center w-[54px]">Saha OK</th>
              </tr>
            </thead>
            <tbody>
              {activeTemplate.pins.map((pin) => {
                const cat = ROUGH_IN_CATEGORIES.find((c) => c.id === pin.category)!;
                return (
                  <tr key={`print-pin-${pin.id}`}>
                    <td className="border border-slate-300 px-2 py-1 font-mono font-bold">
                      {pin.code}
                    </td>
                    <td className="border border-slate-300 px-2 py-1">{cat.shortLabel}</td>
                    <td className="border border-slate-300 px-2 py-1">{pin.label}</td>
                    <td className="border border-slate-300 px-2 py-1 font-mono">{pin.kotSpec}</td>
                    <td className="border border-slate-300 px-2 py-1">
                      {pin.status}
                      {pin.note ? ` · ${pin.note}` : ''}
                    </td>
                    <td className="border border-slate-300 px-2 py-1 text-center font-mono">
                      [ &nbsp; ]
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 4-Discipline Pre-Plaster Technical Checklist & Recommendations */}
      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
          <div>
            <h3 className="text-sm font-bold text-[#0f172a]">
              Sıva Altı 4 Disiplinli Teknik Kontrol Listesi
            </h3>
            <p className="text-xs text-slate-500">
              Elektrik (E), Temiz Su (S), Pis Su (P) ve Tavan / Klima / Pano (T) saha kontrol standartları
            </p>
          </div>
          <span className="font-mono text-xs font-semibold tabular-nums text-[#0f172a]">
            {checklistStats.checked} / {checklistStats.total} onaylı
          </span>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-2">
          {ROUGH_IN_CATEGORIES.map((cat) => {
            const items = activeTemplate.checklist.filter((c) => c.category === cat.id);
            return (
              <div
                key={cat.id}
                className="rounded-md border border-slate-200 bg-slate-50/60 p-3"
              >
                <div className="flex items-center gap-2 border-b border-slate-200/80 pb-2">
                  <span
                    className={`inline-flex h-5 w-5 items-center justify-center rounded font-mono text-[11px] font-bold ${cat.dotBgClass}`}
                  >
                    {cat.prefix}
                  </span>
                  <h4 className="text-xs font-bold text-[#0f172a]">{cat.label}</h4>
                </div>

                <ul className="mt-2 space-y-1.5">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-2 rounded bg-white px-2.5 py-2 border border-slate-100 text-xs"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleChecklistItem(item.id)}
                        className="flex flex-1 items-start gap-2 text-left cursor-pointer"
                      >
                        <span className="print:hidden mt-0.5 shrink-0">
                          {item.checked ? (
                            <CheckSquare className="h-4 w-4 text-emerald-600" />
                          ) : (
                            <Square className="h-4 w-4 text-slate-400" />
                          )}
                        </span>
                        <span className="hidden print:inline font-mono text-[11px] shrink-0">
                          {item.checked ? '[X]' : '[ ]'}
                        </span>
                        <span
                          className={`leading-snug ${
                            item.checked ? 'line-through text-slate-400' : 'text-[#0f172a]'
                          }`}
                        >
                          {item.text}
                          {item.kotHint && (
                            <span className="ml-1.5 font-mono text-[10px] font-semibold text-[#d97706]">
                              ({item.kotHint})
                            </span>
                          )}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteChecklistItem(item.id)}
                        aria-label="Kontrol maddesini sil"
                        className="no-print flex h-7 w-7 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>

        {/* Add Custom Checklist Item */}
        <form
          onSubmit={handleAddChecklistItem}
          className="no-print mt-3 grid grid-cols-1 gap-2 border-t border-slate-100 pt-3 sm:grid-cols-12"
        >
          <div className="sm:col-span-3">
            <select
              value={newCheckCategory}
              onChange={(e) => setNewCheckCategory(e.target.value as RoughInCategory)}
              className="min-h-[40px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
            >
              {ROUGH_IN_CATEGORIES.map((c) => (
                <option key={c.id} value={c.id}>
                  [{c.prefix}] {c.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-5">
            <input
              type="text"
              value={newCheckText}
              onChange={(e) => setNewCheckText(e.target.value)}
              placeholder="Yeni sıva altı kontrol maddesi ekle..."
              className="min-h-[40px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <input
              type="text"
              value={newCheckKot}
              onChange={(e) => setNewCheckKot(e.target.value)}
              placeholder="Kot / Ölçü"
              className="min-h-[40px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={!newCheckText.trim()}
              className="inline-flex min-h-[40px] sm:min-h-[34px] w-full items-center justify-center gap-1 rounded-md bg-[#0f172a] px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-40 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Madde Ekle
            </button>
          </div>
        </form>

        {/* Field Engineering Note & Print Sign-off */}
        <div className="mt-3 rounded-md border border-amber-300 bg-amber-50/60 p-3">
          <label
            htmlFor={`tpl-note-${activeTemplate.id}`}
            className="block text-[11px] font-bold text-amber-900"
          >
            Saha Kot &amp; Sıva Öncesi Kontrol Önerisi / Notu
          </label>
          <textarea
            id={`tpl-note-${activeTemplate.id}`}
            rows={2}
            value={activeTemplate.fieldRecommendationNote}
            onChange={(e) =>
              onUpdateTemplate(activeTemplate.id, (tpl) => ({
                ...tpl,
                fieldRecommendationNote: e.target.value,
              }))
            }
            className="print:hidden mt-1 w-full resize-none bg-transparent text-xs text-[#0f172a] focus:outline-none"
          />
          {activeTemplate.fieldRecommendationNote.trim() && (
            <p className="hidden print:block mt-1 text-xs text-[#0f172a]">
              {activeTemplate.fieldRecommendationNote}
            </p>
          )}
        </div>

        <div className="hidden print:grid grid-cols-3 gap-4 mt-4 pt-3 border-t border-slate-300 text-[10px] text-slate-700">
          <div>
            Elektrik Taşeron / Formen İmza:
            <div className="mt-5 border-b border-slate-400" />
          </div>
          <div>
            Mekanik / Sıhhi Taşeron İmza:
            <div className="mt-5 border-b border-slate-400" />
          </div>
          <div>
            Şantiye Şefi / Kontrol Onayı:
            <div className="mt-5 border-b border-slate-400" />
          </div>
        </div>
      </div>
    </div>
  );
};
