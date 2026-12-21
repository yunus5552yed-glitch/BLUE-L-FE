import React, { useMemo, useState } from 'react';
import { Calculator, Check, Copy, Plus, Trash2 } from 'lucide-react';
import { computeGeneralBoqTotals } from '../lib/seedData';
import {
  BoqUnit,
  ConcreteItem,
  GeneralBoqItem,
  RebarItem,
  SITE_MAP,
  SiteFilter,
  SiteId,
} from '../lib/types';
import { CollapsibleSection } from './CollapsibleSection';

interface BoqCalculatorsSectionProps {
  activeSite: SiteFilter;
  boqItems: GeneralBoqItem[];
  concreteItems: ConcreteItem[];
  rebarItems: RebarItem[];
  isOpen: boolean;
  onToggle: () => void;
  onAddBoqItem: (item: Omit<GeneralBoqItem, 'id'>) => void;
  onDeleteBoqItem: (id: string) => void;
  onDeleteConcrete: (id: string) => void;
  onAddRebar: (item: Omit<RebarItem, 'id'>) => void;
  onDeleteRebar: (id: string) => void;
}

const M2_PRESETS: Array<{ label: string; waste: number }> = [
  { label: 'Alçı Sıva', waste: 5 },
  { label: 'Kaba Sıva', waste: 5 },
  { label: 'Boya / Astar', waste: 5 },
  { label: 'Seramik / Fayans', waste: 8 },
  { label: 'Şap Alanı', waste: 3 },
  { label: 'Su Yalıtımı / Bitüm', waste: 10 },
  { label: 'Duvar / Gazbeton', waste: 5 },
  { label: 'OSB / Çatı Kaplama', waste: 5 },
  { label: 'Dış Cephe', waste: 5 },
  { label: 'Özel Alan Kalemi', waste: 0 },
];

const M3_PRESETS: Array<{ label: string; waste: number; defaultH: string }> = [
  { label: 'Beton (Perde / Döşeme / Kiriş)', waste: 3, defaultH: '0.25' },
  { label: 'Şap Hacmi', waste: 3, defaultH: '0.07' },
  { label: 'Hafriyat / Kazı', waste: 0, defaultH: '1.50' },
  { label: 'Dolgu / Mıcır', waste: 5, defaultH: '0.20' },
  { label: 'Harç / Sıva Hacmi', waste: 5, defaultH: '0.03' },
  { label: 'Özel Hacim Kalemi', waste: 0, defaultH: '1.00' },
];

const TON_PRESETS: Array<{ label: string; unitKg: string; waste: number }> = [
  { label: 'Alçı / Sıva Torbası (25 kg)', unitKg: '25', waste: 3 },
  { label: 'Çimento / Yapıştırıcı (50 kg)', unitKg: '50', waste: 3 },
  { label: 'Çelik Profil / Makas', unitKg: '120', waste: 3 },
  { label: 'Doğrudan Ton / Kamyon (1000 kg)', unitKg: '1000', waste: 0 },
  { label: 'Özel Ağırlık Kalemi', unitKg: '1', waste: 0 },
];

const DIAMETERS = [8, 10, 12, 14, 16, 18, 20];

function fmtTr(num: number, digits = 2): string {
  return num.toLocaleString('tr-TR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function parseNum(val: string, fallback = 0): number {
  const n = parseFloat(val.replace(',', '.'));
  return Number.isFinite(n) ? n : fallback;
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

export const BoqCalculatorsSection: React.FC<BoqCalculatorsSectionProps> = ({
  activeSite,
  boqItems,
  concreteItems,
  rebarItems,
  isOpen,
  onToggle,
  onAddBoqItem,
  onDeleteBoqItem,
  onDeleteConcrete,
  onAddRebar,
  onDeleteRebar,
}) => {
  const [activeTab, setActiveTab] = useState<BoqUnit>('m2');
  const [waCopied, setWaCopied] = useState(false);

  // m2 form state
  const [m2Category, setM2Category] = useState(M2_PRESETS[0].label);
  const [m2Name, setM2Name] = useState('');
  const [m2Count, setM2Count] = useState('1');
  const [m2Width, setM2Width] = useState('5');
  const [m2Length, setM2Length] = useState('3.1');
  const [m2Deduct, setM2Deduct] = useState('0');
  const [m2Waste, setM2Waste] = useState(String(M2_PRESETS[0].waste));

  // m3 form state
  const [m3Category, setM3Category] = useState(M3_PRESETS[0].label);
  const [m3Name, setM3Name] = useState('');
  const [m3Count, setM3Count] = useState('1');
  const [m3Width, setM3Width] = useState('4');
  const [m3Length, setM3Length] = useState('10');
  const [m3Height, setM3Height] = useState(M3_PRESETS[0].defaultH);
  const [m3Waste, setM3Waste] = useState(String(M3_PRESETS[0].waste));

  // ton form state (general weight vs rebar formula)
  const [tonMode, setTonMode] = useState<'general' | 'rebar'>('general');
  const [tonCategory, setTonCategory] = useState(TON_PRESETS[0].label);
  const [tonName, setTonName] = useState('');
  const [tonCount, setTonCount] = useState('40');
  const [tonUnitKg, setTonUnitKg] = useState(TON_PRESETS[0].unitKg);
  const [tonWaste, setTonWaste] = useState(String(TON_PRESETS[0].waste));

  // rebar sub-mode state
  const [rebarPosName, setRebarPosName] = useState('');
  const [diameter, setDiameter] = useState<number>(12);
  const [rCount, setRCount] = useState('40');
  const [rLength, setRLength] = useState('12');

  const matchSite = (site: SiteId) => activeSite === 'all' || site === activeSite;
  const defaultSite: SiteId = activeSite === 'all' ? 'prime-ofis' : activeSite;

  const visibleM2Items = useMemo(
    () => boqItems.filter((item) => item.unit === 'm2' && matchSite(item.site)),
    [boqItems, activeSite]
  );

  const visibleM3General = useMemo(
    () => boqItems.filter((item) => item.unit === 'm3' && matchSite(item.site)),
    [boqItems, activeSite]
  );
  const visibleConcrete = useMemo(
    () => concreteItems.filter((item) => matchSite(item.site)),
    [concreteItems, activeSite]
  );

  const visibleTonGeneral = useMemo(
    () => boqItems.filter((item) => item.unit === 'ton' && matchSite(item.site)),
    [boqItems, activeSite]
  );
  const visibleRebar = useMemo(
    () => rebarItems.filter((item) => matchSite(item.site)),
    [rebarItems, activeSite]
  );

  // Live previews
  const m2Preview = useMemo(() => {
    const cnt = Math.max(0, parseNum(m2Count));
    const w = Math.max(0, parseNum(m2Width));
    const l = Math.max(0, parseNum(m2Length));
    const ded = Math.max(0, parseNum(m2Deduct));
    const waste = Math.max(0, parseNum(m2Waste));
    const net = Math.max(0, cnt * w * l - ded);
    return { net, withWaste: net * (1 + waste / 100), waste };
  }, [m2Count, m2Width, m2Length, m2Deduct, m2Waste]);

  const m3Preview = useMemo(() => {
    const cnt = Math.max(0, parseNum(m3Count));
    const w = Math.max(0, parseNum(m3Width));
    const l = Math.max(0, parseNum(m3Length));
    const h = Math.max(0, parseNum(m3Height));
    const waste = Math.max(0, parseNum(m3Waste));
    const net = cnt * w * l * h;
    return { net, withWaste: net * (1 + waste / 100), waste };
  }, [m3Count, m3Width, m3Length, m3Height, m3Waste]);

  const tonGeneralPreview = useMemo(() => {
    const cnt = Math.max(0, parseNum(tonCount));
    const uKg = Math.max(0, parseNum(tonUnitKg));
    const waste = Math.max(0, parseNum(tonWaste));
    const netKg = cnt * uKg;
    const withWasteKg = netKg * (1 + waste / 100);
    return { netKg, withWasteKg, ton: withWasteKg / 1000, waste };
  }, [tonCount, tonUnitKg, tonWaste]);

  const rebarPreview = useMemo(() => {
    const unitKg = (diameter * diameter) / 162;
    const cnt = Math.max(0, parseNum(rCount));
    const len = Math.max(0, parseNum(rLength));
    const kg = unitKg * cnt * len;
    return { unitKg, kg, ton: kg / 1000 };
  }, [diameter, rCount, rLength]);

  // Cumulative totals per unit
  const m2Totals = useMemo(() => {
    let net = 0;
    let withWaste = 0;
    for (const item of visibleM2Items) {
      const t = computeGeneralBoqTotals(item);
      net += t.net;
      withWaste += t.withWaste;
    }
    return { net, withWaste, count: visibleM2Items.length };
  }, [visibleM2Items]);

  const m3Totals = useMemo(() => {
    let net = 0;
    let withWaste = 0;
    for (const item of visibleM3General) {
      const t = computeGeneralBoqTotals(item);
      net += t.net;
      withWaste += t.withWaste;
    }
    for (const c of visibleConcrete) {
      const cNet = c.count * c.widthM * c.lengthM * c.heightM;
      net += cNet;
      withWaste += cNet * 1.03;
    }
    return {
      net,
      withWaste,
      count: visibleM3General.length + visibleConcrete.length,
    };
  }, [visibleM3General, visibleConcrete]);

  const tonTotals = useMemo(() => {
    let netKg = 0;
    let withWasteKg = 0;
    for (const item of visibleTonGeneral) {
      const t = computeGeneralBoqTotals(item);
      netKg += t.netKg || 0;
      withWasteKg += t.withWasteKg || 0;
    }
    for (const r of visibleRebar) {
      const kg = ((r.diameterMm * r.diameterMm) / 162) * r.count * r.lengthM;
      netKg += kg;
      withWasteKg += kg;
    }
    return {
      netKg,
      withWasteKg,
      ton: withWasteKg / 1000,
      count: visibleTonGeneral.length + visibleRebar.length,
    };
  }, [visibleTonGeneral, visibleRebar]);

  // Submit handlers
  const handleM2Submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (m2Preview.net <= 0) return;
    onAddBoqItem({
      site: defaultSite,
      date: new Date().toISOString().slice(0, 10),
      unit: 'm2',
      category: m2Category,
      itemName: m2Name.trim() || `${m2Category} (${m2Count}×${m2Width}×${m2Length}m)`,
      count: Math.max(1, parseNum(m2Count, 1)),
      widthM: Math.max(0, parseNum(m2Width)),
      lengthM: Math.max(0, parseNum(m2Length)),
      deductionM2: Math.max(0, parseNum(m2Deduct)),
      wastePercent: Math.max(0, parseNum(m2Waste)),
    });
    setM2Name('');
  };

  const handleM3Submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (m3Preview.net <= 0) return;
    onAddBoqItem({
      site: defaultSite,
      date: new Date().toISOString().slice(0, 10),
      unit: 'm3',
      category: m3Category,
      itemName:
        m3Name.trim() || `${m3Category} (${m3Width}×${m3Length}×${m3Height}m)`,
      count: Math.max(1, parseNum(m3Count, 1)),
      widthM: Math.max(0, parseNum(m3Width)),
      lengthM: Math.max(0, parseNum(m3Length)),
      heightM: Math.max(0, parseNum(m3Height)),
      wastePercent: Math.max(0, parseNum(m3Waste)),
    });
    setM3Name('');
  };

  const handleTonSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (tonMode === 'rebar') {
      if (rebarPreview.kg <= 0) return;
      onAddRebar({
        site: defaultSite,
        date: new Date().toISOString().slice(0, 10),
        posName: rebarPosName.trim() || `Ø${diameter} Poz (${rCount} × ${rLength}m)`,
        diameterMm: diameter,
        count: Math.max(1, parseNum(rCount, 1)),
        lengthM: Math.max(0, parseNum(rLength)),
      });
      setRebarPosName('');
      return;
    }

    if (tonGeneralPreview.netKg <= 0) return;
    onAddBoqItem({
      site: defaultSite,
      date: new Date().toISOString().slice(0, 10),
      unit: 'ton',
      category: tonCategory,
      itemName: tonName.trim() || `${tonCategory} (${tonCount} × ${tonUnitKg} kg)`,
      count: Math.max(0.01, parseNum(tonCount, 1)),
      unitWeightKg: Math.max(0, parseNum(tonUnitKg)),
      wastePercent: Math.max(0, parseNum(tonWaste)),
    });
    setTonName('');
  };

  const handleCopyBoqWhatsApp = async () => {
    const siteLabel =
      activeSite === 'all'
        ? 'TÜM ŞANTİYELER'
        : `${SITE_MAP[activeSite].label} (${SITE_MAP[activeSite].tag})`;
    const lines: string[] = [
      `📐 *${siteLabel} — HIZLI METRAJ ÖZETİ*`,
      `📅 *Tarih:* ${new Date().toLocaleDateString('tr-TR')}`,
      `📊 *Genel Toplam:* ${fmtTr(m2Totals.withWaste)} m² · ${fmtTr(m3Totals.withWaste)} m³ · ${fmtTr(tonTotals.ton, 3)} ton`,
      '',
    ];

    if (visibleM2Items.length > 0) {
      lines.push(`📏 *m² ALAN METRAJI (${fmtTr(m2Totals.withWaste)} m²):*`);
      visibleM2Items.forEach((item) => {
        const res = computeGeneralBoqTotals(item);
        lines.push(
          ` - ${item.itemName} [${item.category}]: ${fmtTr(res.withWaste)} m² (Net ${fmtTr(res.net)} · %${item.wastePercent} fire)`
        );
      });
      lines.push('');
    }

    if (visibleM3General.length > 0 || visibleConcrete.length > 0) {
      lines.push(`🧱 *m³ HACİM METRAJI (${fmtTr(m3Totals.withWaste)} m³):*`);
      visibleM3General.forEach((item) => {
        const res = computeGeneralBoqTotals(item);
        lines.push(
          ` - ${item.itemName} [${item.category}]: ${fmtTr(res.withWaste)} m³ (%${item.wastePercent} fire)`
        );
      });
      visibleConcrete.forEach((c) => {
        const waste = c.count * c.widthM * c.lengthM * c.heightM * 1.03;
        lines.push(` - ${c.elementName} [Beton]: ${fmtTr(waste)} m³ (%3 fire)`);
      });
      lines.push('');
    }

    if (visibleTonGeneral.length > 0 || visibleRebar.length > 0) {
      lines.push(`⚖️ *TON / AĞIRLIK METRAJI (${fmtTr(tonTotals.ton, 3)} ton):*`);
      visibleTonGeneral.forEach((item) => {
        const res = computeGeneralBoqTotals(item);
        lines.push(
          ` - ${item.itemName} [${item.category}]: ${fmtTr(res.withWaste, 3)} ton (${fmtTr(res.withWasteKg || 0, 0)} kg)`
        );
      });
      visibleRebar.forEach((r) => {
        const kg = ((r.diameterMm * r.diameterMm) / 162) * r.count * r.lengthM;
        lines.push(` - ${r.posName} [Ø${r.diameterMm}]: ${fmtTr(kg / 1000, 3)} ton (${fmtTr(kg, 1)} kg)`);
      });
    }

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
      id="bolum-3"
      kicker={`Bölüm 3 · ${siteLabel} · Alan, Hacim ve Ağırlık Hesaplayıcısı`}
      title="İmalat Metrajları (m² · m³ · Ton)"
      icon={<Calculator className="h-5 w-5 text-[#d97706] shrink-0" />}
      summaryText={`${fmtTr(m2Totals.withWaste)} m² (${m2Totals.count}) · ${fmtTr(m3Totals.withWaste)} m³ (${m3Totals.count}) · ${fmtTr(tonTotals.ton, 3)} ton (${tonTotals.count})`}
      isOpen={isOpen}
      onToggle={onToggle}
      headerRight={
        isOpen ? (
          <button
            type="button"
            onClick={handleCopyBoqWhatsApp}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-[#0f172a] hover:bg-slate-50 whitespace-nowrap cursor-pointer"
          >
            {waCopied ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5 text-[#d97706]" />
            )}
            {waCopied ? 'Metraj Kopyalandı' : 'Metrajı WA Kopyala'}
          </button>
        ) : undefined
      }
    >
      {/* Unit Totals Summary + 3-Tab Switcher */}
      <div className="no-print mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 overflow-x-auto">
          {(
            [
              {
                id: 'm2' as BoqUnit,
                label: `m² · Alan (${m2Totals.count})`,
                total: `${fmtTr(m2Totals.withWaste)} m²`,
              },
              {
                id: 'm3' as BoqUnit,
                label: `m³ · Hacim (${m3Totals.count})`,
                total: `${fmtTr(m3Totals.withWaste)} m³`,
              },
              {
                id: 'ton' as BoqUnit,
                label: `Ton · Ağırlık (${tonTotals.count})`,
                total: `${fmtTr(tonTotals.ton, 3)} t`,
              },
            ] as const
          ).map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex min-h-[42px] sm:min-h-[34px] items-center gap-2 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-[#0f172a] text-white shadow-xs'
                    : 'text-slate-700 hover:bg-white hover:text-[#0f172a]'
                }`}
              >
                <span>{tab.label}</span>
                <span
                  className={`font-mono text-[11px] tabular-nums ${
                    active ? 'text-amber-400' : 'text-[#d97706]'
                  }`}
                >
                  {tab.total}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 font-mono tabular-nums">
          <span>
            Alan: <strong className="text-[#0f172a]">{fmtTr(m2Totals.withWaste)} m²</strong>
          </span>
          <span className="text-slate-300">|</span>
          <span>
            Hacim: <strong className="text-[#0f172a]">{fmtTr(m3Totals.withWaste)} m³</strong>
          </span>
          <span className="text-slate-300">|</span>
          <span>
            Ağırlık: <strong className="text-[#d97706]">{fmtTr(tonTotals.ton, 3)} ton</strong>
          </span>
        </div>
      </div>

      {/* TAB 1: m² (Alan Metrajı) */}
      <div
        className={
          activeTab === 'm2'
            ? 'block'
            : visibleM2Items.length > 0
            ? 'hidden print:block print:mt-4'
            : 'hidden'
        }
      >
        <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-[#0f172a]">m² · Alan Metrajı</h3>
            <span className="font-mono text-xs tabular-nums text-slate-600">
              Net: <strong className="text-[#0f172a]">{fmtTr(m2Totals.net)} m²</strong> · Fireli Toplam:{' '}
              <strong className="text-[#d97706]">{fmtTr(m2Totals.withWaste)} m²</strong>
            </span>
          </div>

          <form onSubmit={handleM2Submit} className="no-print mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-12">
              <div className="col-span-2 sm:col-span-3">
                <label className="block text-[11px] font-medium text-slate-600">
                  Hazır İmalat / Kalem
                </label>
                <select
                  value={m2Category}
                  onChange={(e) => {
                    const next = e.target.value;
                    setM2Category(next);
                    const found = M2_PRESETS.find((p) => p.label === next);
                    if (found) setM2Waste(String(found.waste));
                  }}
                  className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                >
                  {M2_PRESETS.map((p) => (
                    <option key={p.label} value={p.label}>
                      {p.label} (%{p.waste} fire)
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-2 sm:col-span-3">
                <label className="block text-[11px] font-medium text-slate-600">
                  Mahalle / Açıklama
                </label>
                <input
                  type="text"
                  value={m2Name}
                  onChange={(e) => setM2Name(e.target.value)}
                  placeholder="Örn. 3. Kat Ofis 25-36 Sıva"
                  className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-[#d97706] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="block text-[11px] font-medium text-slate-600">Adet</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={m2Count}
                  onChange={(e) => setM2Count(e.target.value)}
                  className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="block text-[11px] font-medium text-slate-600">En (m)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={m2Width}
                  onChange={(e) => setM2Width(e.target.value)}
                  className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600">
                  Boy / Yükseklik (m)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={m2Length}
                  onChange={(e) => setM2Length(e.target.value)}
                  className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="block text-[11px] font-medium text-slate-600">
                  Düşüm (m²)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  value={m2Deduct}
                  onChange={(e) => setM2Deduct(e.target.value)}
                  title="Kapı / pencere boşluk düşümü (m²)"
                  className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="block text-[11px] font-medium text-slate-600">Fire (%)</label>
                <input
                  type="number"
                  min="0"
                  max="50"
                  step="1"
                  value={m2Waste}
                  onChange={(e) => setM2Waste(e.target.value)}
                  className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs">
              <div className="font-mono tabular-nums text-slate-600">
                Net Alan: <strong className="text-[#0f172a]">{fmtTr(m2Preview.net)} m²</strong> · %
                {m2Preview.waste} Fireli:{' '}
                <strong className="text-[#d97706]">{fmtTr(m2Preview.withWaste)} m²</strong>
              </div>
              <button
                type="submit"
                className="inline-flex min-h-[42px] sm:min-h-[34px] items-center gap-1 rounded-md bg-[#0f172a] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                m² Satırı Ekle
              </button>
            </div>
          </form>

          <div className="mt-4 overflow-x-auto rounded-md border border-slate-200 bg-white">
            <table className="w-full min-w-[540px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3 py-2 font-medium">İmalat / Açıklama</th>
                  <th className="px-2 py-2 text-right font-medium">Ölçü &amp; Düşüm</th>
                  <th className="px-2 py-2 text-right font-medium">Net m²</th>
                  <th className="px-2 py-2 text-right font-medium">Fire</th>
                  <th className="px-2 py-2 text-right font-medium">Fireli m²</th>
                  <th className="no-print px-2 py-2 text-right font-medium w-8"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {visibleM2Items.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center font-sans text-slate-400">
                      Kayıtlı m² alan metrajı yok. Yukarıdan hemen hesaplayıp ekleyebilirsiniz.
                    </td>
                  </tr>
                ) : (
                  visibleM2Items.map((item) => {
                    const res = computeGeneralBoqTotals(item);
                    return (
                      <tr key={item.id}>
                        <td className="px-3 py-2 font-sans">
                          <div className="font-medium text-[#0f172a]">{item.itemName}</div>
                          <div className="text-[11px] text-slate-400">
                            {item.category} · {SITE_MAP[item.site].label} · {item.date}
                          </div>
                        </td>
                        <td className="px-2 py-2 text-right text-slate-600 whitespace-nowrap">
                          {item.count}×({item.widthM}×{item.lengthM}m)
                          {item.deductionM2 ? ` − ${item.deductionM2}m²` : ''}
                        </td>
                        <td className="px-2 py-2 text-right text-[#0f172a]">{fmtTr(res.net)}</td>
                        <td className="px-2 py-2 text-right text-slate-500">%{item.wastePercent}</td>
                        <td className="px-2 py-2 text-right font-semibold text-[#d97706]">
                          {fmtTr(res.withWaste)}
                        </td>
                        <td className="no-print px-2 py-2 text-right">
                          <button
                            type="button"
                            onClick={() => onDeleteBoqItem(item.id)}
                            aria-label="Alan metrajını sil"
                            className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-mono font-semibold tabular-nums">
                <tr>
                  <td colSpan={2} className="px-3 py-2 font-sans text-[#0f172a]">
                    ALAN GENEL TOPLAM ({visibleM2Items.length} kalem)
                  </td>
                  <td className="px-2 py-2 text-right text-[#0f172a]">{fmtTr(m2Totals.net)} m²</td>
                  <td className="px-2 py-2 text-right text-slate-400">—</td>
                  <td className="px-2 py-2 text-right text-[#d97706]">
                    {fmtTr(m2Totals.withWaste)} m²
                  </td>
                  <td className="no-print"></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>

      {/* TAB 2: m³ (Hacim Metrajı — Beton, Şap, Hafriyat, Dolgu) */}
      <div
        className={
          activeTab === 'm3'
            ? 'block'
            : m3Totals.count > 0
            ? 'hidden print:block print:mt-4'
            : 'hidden'
        }
      >
        <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-[#0f172a]">
              m³ · Hacim Metrajı (Beton, Şap, Hafriyat &amp; Dolgu)
            </h3>
            <span className="font-mono text-xs tabular-nums text-slate-600">
              Net: <strong className="text-[#0f172a]">{fmtTr(m3Totals.net)} m³</strong> · Fireli Toplam:{' '}
              <strong className="text-[#d97706]">{fmtTr(m3Totals.withWaste)} m³</strong>
            </span>
          </div>

          <form onSubmit={handleM3Submit} className="no-print mt-3 space-y-3">
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-12">
              <div className="col-span-2 sm:col-span-3">
                <label className="block text-[11px] font-medium text-slate-600">
                  Hazır Hacim Kalemi
                </label>
                <select
                  value={m3Category}
                  onChange={(e) => {
                    const next = e.target.value;
                    setM3Category(next);
                    const found = M3_PRESETS.find((p) => p.label === next);
                    if (found) {
                      setM3Waste(String(found.waste));
                      setM3Height(found.defaultH);
                    }
                  }}
                  className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                >
                  {M3_PRESETS.map((p) => (
                    <option key={p.label} value={p.label}>
                      {p.label} (%{p.waste} fire)
                    </option>
                  ))}
                </select>
              </div>

              <div className="col-span-2 sm:col-span-3">
                <label className="block text-[11px] font-medium text-slate-600">
                  Eleman / İş Açıklaması
                </label>
                <input
                  type="text"
                  value={m3Name}
                  onChange={(e) => setM3Name(e.target.value)}
                  placeholder="Örn. 3. Kat Şap / Kuzey Perde"
                  className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-[#d97706] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="block text-[11px] font-medium text-slate-600">Adet</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={m3Count}
                  onChange={(e) => setM3Count(e.target.value)}
                  className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="block text-[11px] font-medium text-slate-600">En (m)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={m3Width}
                  onChange={(e) => setM3Width(e.target.value)}
                  className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="block text-[11px] font-medium text-slate-600">Boy (m)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={m3Length}
                  onChange={(e) => setM3Length(e.target.value)}
                  className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-[11px] font-medium text-slate-600">
                  Yükseklik / Kalınlık (m)
                </label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={m3Height}
                  onChange={(e) => setM3Height(e.target.value)}
                  className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
                />
              </div>

              <div className="sm:col-span-1">
                <label className="block text-[11px] font-medium text-slate-600">Fire (%)</label>
                <input
                  type="number"
                  min="0"
                  max="50"
                  step="1"
                  value={m3Waste}
                  onChange={(e) => setM3Waste(e.target.value)}
                  className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs">
              <div className="font-mono tabular-nums text-slate-600">
                Net Hacim: <strong className="text-[#0f172a]">{fmtTr(m3Preview.net)} m³</strong> · %
                {m3Preview.waste} Fireli:{' '}
                <strong className="text-[#d97706]">{fmtTr(m3Preview.withWaste)} m³</strong>
              </div>
              <button
                type="submit"
                className="inline-flex min-h-[42px] sm:min-h-[34px] items-center gap-1 rounded-md bg-[#0f172a] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                m³ Satırı Ekle
              </button>
            </div>
          </form>

          <div className="mt-4 overflow-x-auto rounded-md border border-slate-200 bg-white">
            <table className="w-full min-w-[540px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3 py-2 font-medium">Eleman / Kalem</th>
                  <th className="px-2 py-2 text-right font-medium">Ölçü</th>
                  <th className="px-2 py-2 text-right font-medium">Net m³</th>
                  <th className="px-2 py-2 text-right font-medium">Fire</th>
                  <th className="px-2 py-2 text-right font-medium">Fireli m³</th>
                  <th className="no-print px-2 py-2 text-right font-medium w-8"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {m3Totals.count === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center font-sans text-slate-400">
                      Kayıtlı m³ hacim metrajı yok.
                    </td>
                  </tr>
                ) : (
                  <>
                    {visibleM3General.map((item) => {
                      const res = computeGeneralBoqTotals(item);
                      return (
                        <tr key={item.id}>
                          <td className="px-3 py-2 font-sans">
                            <div className="font-medium text-[#0f172a]">{item.itemName}</div>
                            <div className="text-[11px] text-slate-400">
                              {item.category} · {SITE_MAP[item.site].label} · {item.date}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right text-slate-600 whitespace-nowrap">
                            {item.count}×({item.widthM}×{item.lengthM}×{item.heightM})
                          </td>
                          <td className="px-2 py-2 text-right text-[#0f172a]">{fmtTr(res.net)}</td>
                          <td className="px-2 py-2 text-right text-slate-500">
                            %{item.wastePercent}
                          </td>
                          <td className="px-2 py-2 text-right font-semibold text-[#d97706]">
                            {fmtTr(res.withWaste)}
                          </td>
                          <td className="no-print px-2 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => onDeleteBoqItem(item.id)}
                              aria-label="Hacim satırını sil"
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {visibleConcrete.map((c) => {
                      const net = c.count * c.widthM * c.lengthM * c.heightM;
                      const waste = net * 1.03;
                      return (
                        <tr key={c.id}>
                          <td className="px-3 py-2 font-sans">
                            <div className="font-medium text-[#0f172a]">{c.elementName}</div>
                            <div className="text-[11px] text-slate-400">
                              Beton · {SITE_MAP[c.site].label} · {c.date}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right text-slate-600 whitespace-nowrap">
                            {c.count}×({c.widthM}×{c.lengthM}×{c.heightM})
                          </td>
                          <td className="px-2 py-2 text-right text-[#0f172a]">{fmtTr(net)}</td>
                          <td className="px-2 py-2 text-right text-slate-500">%3</td>
                          <td className="px-2 py-2 text-right font-semibold text-[#d97706]">
                            {fmtTr(waste)}
                          </td>
                          <td className="no-print px-2 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => onDeleteConcrete(c.id)}
                              aria-label="Beton satırını sil"
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </>
                )}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-mono font-semibold tabular-nums">
                <tr>
                  <td colSpan={2} className="px-3 py-2 font-sans text-[#0f172a]">
                    HACİM GENEL TOPLAM ({m3Totals.count} kalem)
                  </td>
                  <td className="px-2 py-2 text-right text-[#0f172a]">{fmtTr(m3Totals.net)} m³</td>
                  <td className="px-2 py-2 text-right text-slate-400">—</td>
                  <td className="px-2 py-2 text-right text-[#d97706]">
                    {fmtTr(m3Totals.withWaste)} m³
                  </td>
                  <td className="no-print"></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>

      {/* TAB 3: Ton (Genel Malzeme / Çelik / Torba + İnşaat Demiri d²/162) */}
      <div
        className={
          activeTab === 'ton'
            ? 'block'
            : tonTotals.count > 0
            ? 'hidden print:block print:mt-4'
            : 'hidden'
        }
      >
        <div className="rounded-lg border border-slate-200 bg-slate-50/50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-bold text-[#0f172a]">
              Ton · Ağırlık Metrajı (Genel Malzeme, Çelik &amp; Demir)
            </h3>
            <span className="font-mono text-xs tabular-nums text-slate-600">
              Toplam:{' '}
              <strong className="text-[#0f172a]">{fmtTr(tonTotals.withWasteKg, 0)} kg</strong> ·{' '}
              <strong className="text-[#d97706]">{fmtTr(tonTotals.ton, 3)} ton</strong>
            </span>
          </div>

          <form onSubmit={handleTonSubmit} className="no-print mt-3 space-y-3">
            {/* Sub-mode Toggle: General Material Weight vs Rebar Diameter Formula */}
            <div className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white p-0.5">
              <button
                type="button"
                onClick={() => setTonMode('general')}
                className={`min-h-[34px] sm:min-h-[28px] rounded px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  tonMode === 'general'
                    ? 'bg-[#0f172a] text-white'
                    : 'text-slate-600 hover:text-[#0f172a]'
                }`}
              >
                Genel Malzeme / Torba / Çelik
              </button>
              <button
                type="button"
                onClick={() => setTonMode('rebar')}
                className={`min-h-[34px] sm:min-h-[28px] rounded px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  tonMode === 'rebar'
                    ? 'bg-[#0f172a] text-white'
                    : 'text-slate-600 hover:text-[#0f172a]'
                }`}
              >
                İnşaat Demiri (d² / 162)
              </button>
            </div>

            {tonMode === 'general' ? (
              <>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-12">
                  <div className="col-span-2 sm:col-span-3">
                    <label className="block text-[11px] font-medium text-slate-600">
                      Malzeme / Birim Şablonu
                    </label>
                    <select
                      value={tonCategory}
                      onChange={(e) => {
                        const next = e.target.value;
                        setTonCategory(next);
                        const found = TON_PRESETS.find((p) => p.label === next);
                        if (found) {
                          setTonUnitKg(found.unitKg);
                          setTonWaste(String(found.waste));
                        }
                      }}
                      className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-[#0f172a] focus:border-[#d97706] focus:outline-none"
                    >
                      {TON_PRESETS.map((p) => (
                        <option key={p.label} value={p.label}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="col-span-2 sm:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-600">
                      Malzeme / Sevkiyat Adı
                    </label>
                    <input
                      type="text"
                      value={tonName}
                      onChange={(e) => setTonName(e.target.value)}
                      placeholder="Örn. Alçı Sevkiyatı / Çatı Çeliği"
                      className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-[#d97706] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600">
                      Adet / Miktar
                    </label>
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={tonCount}
                      onChange={(e) => setTonCount(e.target.value)}
                      className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600">
                      Birim Ağırlık (kg)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={tonUnitKg}
                      onChange={(e) => setTonUnitKg(e.target.value)}
                      className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-1">
                    <label className="block text-[11px] font-medium text-slate-600">Fire (%)</label>
                    <input
                      type="number"
                      min="0"
                      max="50"
                      step="1"
                      value={tonWaste}
                      onChange={(e) => setTonWaste(e.target.value)}
                      className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs">
                  <div className="font-mono tabular-nums text-slate-600">
                    Net: <strong className="text-[#0f172a]">{fmtTr(tonGeneralPreview.netKg, 0)} kg</strong>{' '}
                    · %{tonGeneralPreview.waste} Fireli:{' '}
                    <strong className="text-[#d97706]">
                      {fmtTr(tonGeneralPreview.withWasteKg, 0)} kg ({fmtTr(tonGeneralPreview.ton, 3)} t)
                    </strong>
                  </div>
                  <button
                    type="submit"
                    className="inline-flex min-h-[42px] sm:min-h-[34px] items-center gap-1 rounded-md bg-[#0f172a] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Ton Satırı Ekle
                  </button>
                </div>
              </>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-12">
                  <div className="col-span-2 sm:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-600">Poz Adı</label>
                    <input
                      type="text"
                      value={rebarPosName}
                      onChange={(e) => setRebarPosName(e.target.value)}
                      placeholder="Etriye / Kiriş Alt / Filiz"
                      className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-[#d97706] focus:outline-none"
                    />
                  </div>

                  <div className="col-span-2 sm:col-span-4">
                    <label className="block text-[11px] font-medium text-slate-600">
                      Çap (Ø8–Ø20)
                    </label>
                    <select
                      value={diameter}
                      onChange={(e) => setDiameter(Number(e.target.value))}
                      className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
                    >
                      {DIAMETERS.map((d) => (
                        <option key={d} value={d}>
                          Ø{d} ({fmtTr((d * d) / 162, 3)} kg/m)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600">Adet</label>
                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={rCount}
                      onChange={(e) => setRCount(e.target.value)}
                      className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-medium text-slate-600">Boy (m)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.05"
                      value={rLength}
                      onChange={(e) => setRLength(e.target.value)}
                      className="mt-1 min-h-[42px] sm:min-h-[34px] w-full rounded-md border border-slate-300 bg-white px-2 py-1.5 font-mono text-xs tabular-nums focus:border-[#d97706] focus:outline-none"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs">
                  <div className="font-mono tabular-nums text-slate-600">
                    Birim: <strong className="text-[#0f172a]">{fmtTr(rebarPreview.unitKg, 3)} kg/m</strong> · Toplam:{' '}
                    <strong className="text-[#d97706]">{fmtTr(rebarPreview.kg, 1)} kg</strong> (
                    {fmtTr(rebarPreview.ton, 3)} t)
                  </div>
                  <button
                    type="submit"
                    className="inline-flex min-h-[42px] sm:min-h-[34px] items-center gap-1 rounded-md bg-[#0f172a] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Demir Pozu Ekle
                  </button>
                </div>
              </>
            )}
          </form>

          <div className="mt-4 overflow-x-auto rounded-md border border-slate-200 bg-white">
            <table className="w-full min-w-[540px] border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th className="px-3 py-2 font-medium">Malzeme / Poz</th>
                  <th className="px-2 py-2 text-right font-medium">Detay / Birim</th>
                  <th className="px-2 py-2 text-right font-medium">Fire</th>
                  <th className="px-2 py-2 text-right font-medium">Ağırlık (kg)</th>
                  <th className="px-2 py-2 text-right font-medium">Ton</th>
                  <th className="no-print px-2 py-2 text-right font-medium w-8"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {tonTotals.count === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center font-sans text-slate-400">
                      Kayıtlı tonaj / ağırlık kalemi yok.
                    </td>
                  </tr>
                ) : (
                  <>
                    {visibleTonGeneral.map((item) => {
                      const res = computeGeneralBoqTotals(item);
                      return (
                        <tr key={item.id}>
                          <td className="px-3 py-2 font-sans">
                            <div className="font-medium text-[#0f172a]">{item.itemName}</div>
                            <div className="text-[11px] text-slate-400">
                              {item.category} · {SITE_MAP[item.site].label} · {item.date}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right text-slate-600 whitespace-nowrap">
                            {item.count} × {item.unitWeightKg} kg
                          </td>
                          <td className="px-2 py-2 text-right text-slate-500">
                            %{item.wastePercent}
                          </td>
                          <td className="px-2 py-2 text-right text-[#0f172a]">
                            {fmtTr(res.withWasteKg || 0, 1)}
                          </td>
                          <td className="px-2 py-2 text-right font-semibold text-[#d97706]">
                            {fmtTr(res.withWaste, 3)}
                          </td>
                          <td className="no-print px-2 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => onDeleteBoqItem(item.id)}
                              aria-label="Tonaj satırını sil"
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                    {visibleRebar.map((item) => {
                      const kg =
                        ((item.diameterMm * item.diameterMm) / 162) * item.count * item.lengthM;
                      return (
                        <tr key={item.id}>
                          <td className="px-3 py-2 font-sans">
                            <div className="font-medium text-[#0f172a]">{item.posName}</div>
                            <div className="text-[11px] text-slate-400">
                              İnşaat Demiri · {SITE_MAP[item.site].label} · {item.date}
                            </div>
                          </td>
                          <td className="px-2 py-2 text-right text-slate-600 whitespace-nowrap">
                            Ø{item.diameterMm} · {item.count}×{item.lengthM}m
                          </td>
                          <td className="px-2 py-2 text-right text-slate-500">%0</td>
                          <td className="px-2 py-2 text-right text-[#0f172a]">{fmtTr(kg, 1)}</td>
                          <td className="px-2 py-2 text-right font-semibold text-[#d97706]">
                            {fmtTr(kg / 1000, 3)}
                          </td>
                          <td className="no-print px-2 py-2 text-right">
                            <button
                              type="button"
                              onClick={() => onDeleteRebar(item.id)}
                              aria-label="Demir pozunu sil"
                              className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </>
                )}
              </tbody>
              <tfoot className="border-t-2 border-slate-200 bg-slate-50 font-mono font-semibold tabular-nums">
                <tr>
                  <td colSpan={3} className="px-3 py-2 font-sans text-[#0f172a]">
                    AĞIRLIK GENEL TOPLAM ({tonTotals.count} kalem)
                  </td>
                  <td className="px-2 py-2 text-right text-[#0f172a]">
                    {fmtTr(tonTotals.withWasteKg, 1)} kg
                  </td>
                  <td className="px-2 py-2 text-right text-[#d97706]">
                    {fmtTr(tonTotals.ton, 3)} t
                  </td>
                  <td className="no-print"></td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      </div>
    </CollapsibleSection>
  );
};
