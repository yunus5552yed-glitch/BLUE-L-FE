import bundledSamplePhotoUrl from '../assets/images/santiye_ornek_kollektor_1797347666501.jpg';
import {
  DashboardState,
  GeneralBoqItem,
  MATRIX_COLUMNS,
  MatrixCheckKey,
  MatrixRow,
  MatrixStatus,
  RoughInCheckItem,
  RoughInTemplate,
  ScheduleItem,
  SITE_MAP,
  SiteFilter,
} from './types';

export const APP_TITLE = 'BLUE LİFE & PRİME OFİS — Tek Sayfa Şantiye Yönetim Paneli';
export const DEFAULT_CLOUD_URL =
  'https://script.google.com/macros/s/AKfycbykvyrC1QutecqT6_k2usFJ9FO46RaKA4z2pRkGfiqAkg_nThLtwJCT7Ojl1vG50-v2Kw/exec';

export const BUNDLED_SAMPLE_PHOTO_URL = bundledSamplePhotoUrl;
export const BUNDLED_SAMPLE_PHOTO_FALLBACK_URL =
  '/src/assets/images/santiye_ornek_kollektor_1797347666501.jpg';
export const BUNDLED_SAMPLE_ARCHIVE_PATH = 'photos/ornek-santiye-kollektor.jpg';

export function createDefaultMatrixChecks(): Record<MatrixCheckKey, MatrixStatus> {
  const checks = {} as Record<MatrixCheckKey, MatrixStatus>;
  for (const col of MATRIX_COLUMNS) {
    checks[col.key] = 'Beklemede';
  }
  return checks;
}

export function getRowProgressPercent(row: MatrixRow): number {
  let okCount = 0;
  for (const col of MATRIX_COLUMNS) {
    if (row.checks[col.key] === 'Uygun') okCount += 1;
  }
  return Math.round((okCount / MATRIX_COLUMNS.length) * 100);
}

function defaultCriticalNoteFor(floor: 1 | 2 | 3, bbNum: number): string {
  if (bbNum === 5) return 'BB-5 S-850 elektrik sortisi revizyonu & su aksı kontrolü';
  if (bbNum === 12) return 'BB-12 acil gider körleme, 6-8 bar test ve pano sortisi';
  if (bbNum === 1 && floor === 1) return 'Giriş aksı su/elektrik şaft geçişi ve tesisat kontrolü';
  if (bbNum === 8) return 'Islak hacim +100 kot, WC rezervuar ve IP44 priz aksı';
  return 'Standart ofis sıhhi & elektrik tesisat kontrolü';
}

function checksForSeedRow(
  floor: 1 | 2 | 3,
  kind: 'ofis' | 'kollektor',
  unitNo: number
): Record<MatrixCheckKey, MatrixStatus> {
  if (floor === 1 && kind === 'ofis') {
    return {
      barTest: 'Uygun',
      giderKorleme: 'Uygun',
      kotWc: 'Uygun',
      elektrikSivaAlti: 'Uygun',
      elektrikPanoSorti: unitNo <= 6 ? 'Uygun' : 'Devam Ediyor',
    };
  }
  if (floor === 1 && kind === 'kollektor') {
    return {
      barTest: 'Uygun',
      giderKorleme: 'Uygun',
      kotWc: 'Uygun',
      elektrikSivaAlti: 'Uygun',
      elektrikPanoSorti: 'Uygun',
    };
  }
  if (floor === 2 && kind === 'ofis') {
    return {
      barTest: 'Devam Ediyor',
      giderKorleme: unitNo === 24 ? 'Devam Ediyor' : 'Uygun',
      kotWc: 'Uygun',
      elektrikSivaAlti: 'Devam Ediyor',
      elektrikPanoSorti: 'Beklemede',
    };
  }
  if ((floor === 2 || floor === 3) && kind === 'kollektor') {
    return {
      barTest: 'Devam Ediyor',
      giderKorleme: 'Uygun',
      kotWc: 'Uygun',
      elektrikSivaAlti: 'Uygun',
      elektrikPanoSorti: 'Devam Ediyor',
    };
  }
  if (floor === 3 && kind === 'ofis') {
    return {
      barTest: unitNo === 36 ? 'Eksik / Revizyon' : 'Devam Ediyor',
      giderKorleme: unitNo === 36 ? 'Eksik / Revizyon' : 'Devam Ediyor',
      kotWc: 'Beklemede',
      elektrikSivaAlti: unitNo === 29 ? 'Eksik / Revizyon' : 'Devam Ediyor',
      elektrikPanoSorti: 'Beklemede',
    };
  }
  return createDefaultMatrixChecks();
}

function defaultFieldNoteForRow(id: string): string {
  if (id === 'ofis-29') return 'S-850 kuzey elektrik iptali';
  if (id === 'ofis-36') return 'ACİL: Zemin suyu + kör tapa + VitrA destek';
  if (id === 'kol-kol-3a') return '25-30 bağ telleri sökülecek';
  return '';
}

export function createInitialPrimeMatrixRows(): MatrixRow[] {
  const rows: MatrixRow[] = [];

  const collectorsByFloor: Record<1 | 2 | 3, Array<{ code: string; note: string }>> = {
    1: [
      { code: 'KOL-1A', note: '1. Kat Kuzey Koridor Kollektörü — 6-8 bar test & etiketleme' },
      { code: 'KOL-1B', note: '1. Kat Güney Koridor Kollektörü — vana izolasyon & dolap kotu' },
    ],
    2: [
      { code: 'KOL-2A', note: '2. Kat Kuzey Koridor Kollektörü — şaft geçişi akustik kelepçe' },
      { code: 'KOL-2B', note: '2. Kat Güney Koridor Kollektörü — kollektör basınç manometre kaydı' },
    ],
    3: [
      { code: 'KOL-3A', note: '3. Kat Kuzey Koridor Kollektörü — son kat hava tahliye kontrolü' },
      { code: 'KOL-3B', note: '3. Kat Güney Koridor Kollektörü — dengeleme vanası ve sızdırmazlık' },
    ],
  };

  // 1. Kat (No 1-12 + KOL-1A/1B), 2. Kat (No 13-24 + KOL-2A/2B), 3. Kat (No 25-36 + KOL-3A/3B)
  for (let floor = 1 as 1 | 2 | 3; floor <= 3; floor = (floor + 1) as 1 | 2 | 3) {
    const startNo = (floor - 1) * 12 + 1;
    for (let idx = 0; idx < 12; idx++) {
      const unitNo = startNo + idx;
      const bbNum = idx + 1;
      const paddedNo = String(unitNo).padStart(2, '0');
      const rowId = `ofis-${paddedNo}`;
      rows.push({
        id: rowId,
        site: 'prime-ofis',
        floorNumber: floor,
        floorLabel: `${floor}. Kat`,
        unitLabel: `No ${paddedNo}`,
        bbCode: `BB-${bbNum}`,
        kind: 'ofis',
        criticalNote: defaultCriticalNoteFor(floor, bbNum),
        checks: checksForSeedRow(floor, 'ofis', unitNo),
        fieldNote: defaultFieldNoteForRow(rowId),
        photos: [],
        updatedAt: null,
      });
    }

    for (const col of collectorsByFloor[floor]) {
      const colId = `kol-${col.code.toLowerCase()}`;
      rows.push({
        id: colId,
        site: 'prime-ofis',
        floorNumber: floor,
        floorLabel: `${floor}. Kat`,
        unitLabel: col.code,
        bbCode: col.code,
        kind: 'kollektor',
        criticalNote: col.note,
        checks: checksForSeedRow(floor, 'kollektor', 0),
        fieldNote: defaultFieldNoteForRow(colId),
        photos: [],
        updatedAt: null,
      });
    }
  }

  return rows;
}

export function createInitialNonPrimeMatrixRows(): MatrixRow[] {
  const makeChecks = (
    override?: Partial<Record<MatrixCheckKey, MatrixStatus>>
  ): Record<MatrixCheckKey, MatrixStatus> => ({
    ...createDefaultMatrixChecks(),
    ...override,
  });

  return [
    // AYDINLIK (#BLA) — Elektrik & Su İmalat Kontrolleri
    {
      id: 'ayd-01',
      site: 'aydinlik',
      floorNumber: 1,
      floorLabel: 'Su & Altyapı',
      unitLabel: 'Ana Su Kolonu & Rezervasyon',
      bbCode: 'AYD-01',
      kind: 'ofis',
      criticalNote: 'Perde ve kolon geçişi su borusu kılıfları, temiz su hattı ve 6-8 bar testi',
      checks: makeChecks({
        barTest: 'Uygun',
        giderKorleme: 'Uygun',
        kotWc: 'Uygun',
        elektrikSivaAlti: 'Devam Ediyor',
        elektrikPanoSorti: 'Beklemede',
      }),
      fieldNote: 'Ana su rezervasyonları tamamlandı, sıva altı elektrik geçişi sürüyor.',
      photos: [],
      updatedAt: null,
    },
    {
      id: 'ayd-02',
      site: 'aydinlik',
      floorNumber: 1,
      floorLabel: 'Su & Altyapı',
      unitLabel: 'Sıhhi Tesisat & Gider',
      bbCode: 'AYD-02',
      kind: 'ofis',
      criticalNote: "100'lük kapalı dirsek rezervasyonu, gider körleme ve +100 kot kontrolü",
      checks: makeChecks({
        barTest: 'Devam Ediyor',
        giderKorleme: 'Devam Ediyor',
        kotWc: 'Uygun',
      }),
      fieldNote: "100'lük 1 çuval kapalı dirsek Favori Mühendislik'e verilecek.",
      photos: [],
      updatedAt: null,
    },
    {
      id: 'ayd-03',
      site: 'aydinlik',
      floorNumber: 2,
      floorLabel: 'Elektrik',
      unitLabel: 'Elektrik Sıva Altı & Buat',
      bbCode: 'AYD-03',
      kind: 'ofis',
      criticalNote: 'Anahtar/priz kasa kotları, zayıf akım ayrı hat ve borulama kontrolü',
      checks: makeChecks({
        kotWc: 'Uygun',
        elektrikSivaAlti: 'Devam Ediyor',
        elektrikPanoSorti: 'Devam Ediyor',
      }),
      fieldNote: 'Sıva altı elektrik borulaması devam ediyor.',
      photos: [],
      updatedAt: null,
    },
    {
      id: 'ayd-04',
      site: 'aydinlik',
      floorNumber: 2,
      floorLabel: 'Elektrik',
      unitLabel: 'Ana Pano & Tavan Sorti',
      bbCode: 'AYD-04',
      kind: 'ofis',
      criticalNote: 'Sigorta pano kasası, besleme hattı ve tavan aydınlatma sortileri',
      checks: makeChecks({
        elektrikSivaAlti: 'Uygun',
        elektrikPanoSorti: 'Devam Ediyor',
      }),
      fieldNote: '',
      photos: [],
      updatedAt: null,
    },
    {
      id: 'ayd-06',
      site: 'aydinlik',
      floorNumber: 3,
      floorLabel: 'Kollektör / Şaft',
      unitLabel: 'Ana Şaft & Kollektör',
      bbCode: 'AYD-KOL',
      kind: 'kollektor',
      criticalNote: 'Ana su kollektörü, vana etiketleme, 6-8 bar test ve şaft elektrik hattı',
      checks: makeChecks({
        barTest: 'Uygun',
        giderKorleme: 'Uygun',
        kotWc: 'Uygun',
        elektrikSivaAlti: 'Uygun',
        elektrikPanoSorti: 'Uygun',
      }),
      fieldNote: 'Ana şaft su & elektrik bağlantısı tamamlandı.',
      photos: [],
      updatedAt: null,
    },

    // TOYBELEN (#BLS) — Elektrik & Su İmalat Kontrolleri
    {
      id: 'toy-01',
      site: 'toybelen',
      floorNumber: 1,
      floorLabel: 'Su & Drenaj',
      unitLabel: 'Yağmur Suyu & Gider Hattı',
      bbCode: 'TOY-01',
      kind: 'ofis',
      criticalNote: 'Yağmur suyu iniş boruları, drenaj meyil ve sızdırmazlık kontrolü',
      checks: makeChecks({
        barTest: 'Uygun',
        giderKorleme: 'Uygun',
        kotWc: 'Uygun',
        elektrikSivaAlti: 'Uygun',
        elektrikPanoSorti: 'Uygun',
      }),
      fieldNote: 'Yağmur iniş ve dış hat tesisat bağlantısı tamamlandı.',
      photos: [],
      updatedAt: null,
    },
    {
      id: 'toy-02',
      site: 'toybelen',
      floorNumber: 2,
      floorLabel: 'Elektrik',
      unitLabel: 'Dış Aydınlatma & Sorti',
      bbCode: 'TOY-02',
      kind: 'ofis',
      criticalNote: 'Cephe aydınlatma sortileri, kablo tavası ve IP65 dış buat kontrolü',
      checks: makeChecks({
        kotWc: 'Uygun',
        elektrikSivaAlti: 'Devam Ediyor',
        elektrikPanoSorti: 'Devam Ediyor',
      }),
      fieldNote: 'Cephe aydınlatma besleme sortileri çekiliyor.',
      photos: [],
      updatedAt: null,
    },
    {
      id: 'toy-03',
      site: 'toybelen',
      floorNumber: 2,
      floorLabel: 'Su & Kollektör',
      unitLabel: 'Ana Su Hattı & Test',
      bbCode: 'TOY-03',
      kind: 'kollektor',
      criticalNote: 'Temiz su 6-8 bar basınç testi, vana grubu ve gider körleme kontrolü',
      checks: makeChecks({
        barTest: 'Devam Ediyor',
        giderKorleme: 'Uygun',
        kotWc: 'Uygun',
      }),
      fieldNote: 'Basınç testi manometresi takılı.',
      photos: [],
      updatedAt: null,
    },
    {
      id: 'toy-04',
      site: 'toybelen',
      floorNumber: 3,
      floorLabel: 'Elektrik',
      unitLabel: 'Ana Pano & Topraklama',
      bbCode: 'TOY-04',
      kind: 'ofis',
      criticalNote: 'Dış saha panosu, kaçak akım rölesi ve topraklama ölçüm kontrolü',
      checks: makeChecks({
        elektrikSivaAlti: 'Uygun',
        elektrikPanoSorti: 'Devam Ediyor',
      }),
      fieldNote: '',
      photos: [],
      updatedAt: null,
    },

    // TADİLAT (#BLT) — Elektrik & Su İmalat Kontrolleri
    {
      id: 'tad-01',
      site: 'tadilat',
      floorNumber: 1,
      floorLabel: 'Su & Sıhhi',
      unitLabel: 'Islak Hacim Su & Gider',
      bbCode: 'TAD-01',
      kind: 'ofis',
      criticalNote: 'WC/lavabo temiz su 6-8 bar test, gider körleme ve +100 kot aksı',
      checks: makeChecks({
        barTest: 'Uygun',
        giderKorleme: 'Uygun',
        kotWc: 'Uygun',
        elektrikSivaAlti: 'Uygun',
        elektrikPanoSorti: 'Uygun',
      }),
      fieldNote: 'Islak hacim temiz su ve pis su revizyonu tamamlandı.',
      photos: [],
      updatedAt: null,
    },
    {
      id: 'tad-02',
      site: 'tadilat',
      floorNumber: 2,
      floorLabel: 'Elektrik',
      unitLabel: 'Buat & Sıva Altı Priz Hattı',
      bbCode: 'TAD-02',
      kind: 'ofis',
      criticalNote: 'Mevcut buat taraması, yeni priz/anahtar kırımları ve borulama kontrolü',
      checks: makeChecks({
        barTest: 'Devam Ediyor',
        giderKorleme: 'Uygun',
        kotWc: 'Uygun',
        elektrikSivaAlti: 'Devam Ediyor',
        elektrikPanoSorti: 'Devam Ediyor',
      }),
      fieldNote: 'Revizyon priz hatları duvar kırımı sonrası test edilecek.',
      photos: [],
      updatedAt: null,
    },
    {
      id: 'tad-03',
      site: 'tadilat',
      floorNumber: 2,
      floorLabel: 'Elektrik',
      unitLabel: 'Tavan Sorti & Sigorta Panosu',
      bbCode: 'TAD-03',
      kind: 'ofis',
      criticalNote: 'Asma tavan spot/armatür sortileri, sigorta panosu ve kablo etiketleme',
      checks: makeChecks({
        elektrikSivaAlti: 'Devam Ediyor',
        elektrikPanoSorti: 'Devam Ediyor',
      }),
      fieldNote: '',
      photos: [],
      updatedAt: null,
    },
    {
      id: 'tad-04',
      site: 'tadilat',
      floorNumber: 3,
      floorLabel: 'Son Kontrol',
      unitLabel: 'Vitrifiye & Armatür Bağlantısı',
      bbCode: 'TAD-04',
      kind: 'ofis',
      criticalNote: 'Vitrifiye musluk/batarya montajı ve priz/anahtar son akım testi',
      checks: makeChecks(),
      fieldNote: '',
      photos: [],
      updatedAt: null,
    },
  ];
}

export function createInitialMatrixRows(): MatrixRow[] {
  return [...createInitialPrimeMatrixRows(), ...createInitialNonPrimeMatrixRows()];
}

export function createDefaultRoughInChecklist(): RoughInCheckItem[] {
  return [
    {
      id: 'rc-e-1',
      category: 'elektrik',
      text: 'Anahtar kasaları +110 cm, priz kasaları +30 cm (+100 cm lazer kotuna göre) terazili montaj',
      kotHint: 'Kot: +30 / +110 cm',
      checked: false,
    },
    {
      id: 'rc-e-2',
      category: 'elektrik',
      text: 'Buat ve kasa ağızları kaba + alçı sıva payına (~2–2,5 cm) göre sıfır oturmalı, gömük kalmamalı',
      kotHint: 'Sıva payı: ~2 cm',
      checked: false,
    },
    {
      id: 'rc-e-3',
      category: 'elektrik',
      text: 'Data (RJ45), TV ve fiber boruları kuvvetli akımdan ayrı ve keskin dirseksiz çekilmiş',
      kotHint: 'Zayıf akım ayrı',
      checked: false,
    },
    {
      id: 'rc-e-4',
      category: 'elektrik',
      text: 'Mutfak/tezgah üstü prizleri +110 cm, ıslak hacim prizleri IP44 koruma mesafesinde',
      kotHint: 'Tezgah: +110 cm',
      checked: false,
    },
    {
      id: 'rc-s-1',
      category: 'temiz-su',
      text: 'Sıcak/soğuk PPRC temiz su hatları 6–8 bar basınç testi altında ve ağızları tapalı',
      kotHint: 'Test: 6–8 bar',
      checked: false,
    },
    {
      id: 'rc-s-2',
      category: 'temiz-su',
      text: 'Duvar ve döşeme geçişlerinde koruyucu spiral kılıf mevcut, kollektör vana etiketleri tam',
      kotHint: 'Kılıf + Etiket',
      checked: false,
    },
    {
      id: 'rc-s-3',
      category: 'temiz-su',
      text: 'Lavabo ve eviye sıcak-soğuk çıkışları 15 cm aks aralıklı ve su terazisinde',
      kotHint: 'Aks: 15 cm',
      checked: false,
    },
    {
      id: 'rc-p-1',
      category: 'pis-su',
      text: 'PVC pis su hatlarında %1–2 akış eğimi sağlanmış ve duvar kelepçeleri sabitlenmiş',
      kotHint: 'Meyil: %1–2',
      checked: false,
    },
    {
      id: 'rc-p-2',
      category: 'pis-su',
      text: 'Gömme rezervuar / WC pis su aksı ve +100 cm kot referansı projeye göre teyitli',
      kotHint: '+100 cm referans',
      checked: false,
    },
    {
      id: 'rc-p-3',
      category: 'pis-su',
      text: 'Yer süzgeci ve acil gider ağızları sıva/şap harcı kaçmaması için körlenmiş (tapalı)',
      kotHint: 'Körleme zorunlu',
      checked: false,
    },
    {
      id: 'rc-t-1',
      category: 'tavan-klima',
      text: 'Tavan aydınlatma sortileri, spot hatları ve tavan buat bağlantıları etiketli & klemensli',
      kotHint: 'Tavan sorti',
      checked: false,
    },
    {
      id: 'rc-t-2',
      category: 'tavan-klima',
      text: 'Klima bakır boru hattı, besleme kablosu ve %1,5+ eğimli yoğuşma drenaj hattı hazır',
      kotHint: 'Klima + Drenaj',
      checked: false,
    },
    {
      id: 'rc-t-3',
      category: 'tavan-klima',
      text: 'Ofis sigorta panosu kasası terazide, sigorta kapasiteleri ve yedek sorti borusu bırakılmış',
      kotHint: 'Pano + Yedek',
      checked: false,
    },
  ];
}

export function createInitialRoughInTemplates(): RoughInTemplate[] {
  const nowIso = new Date().toISOString();
  return [
    {
      id: 'tpl-tip-a',
      site: 'prime-ofis',
      name: 'Tip A — Standart Ofis',
      officeRange: 'BB-1..4, BB-6..11 (1.–3. Kat)',
      pins: [],
      checklist: createDefaultRoughInChecklist(),
      fieldRecommendationNote:
        'Sıva öncesi duvarlara +100 cm lazer kot çizgisi çekilip priz (+30 cm) ve anahtar (+110 cm) kasaları kaba+alçı sıva kalınlığına (~2 cm) göre sıfırlanacak. Kapatmadan önce fotoğraf çekilecek.',
      updatedAt: nowIso,
    },
    {
      id: 'tpl-tip-b',
      site: 'prime-ofis',
      name: 'Tip B — BB-5 / S-850 Köşe Ofis',
      officeRange: 'BB-5 (1.–3. Kat · 850x350 Pencere Altı)',
      pins: [],
      checklist: createDefaultRoughInChecklist(),
      fieldRecommendationNote:
        'BB-5 cephe altındaki S-850 pencere etrafı priz/klima sortileri ile tek parça silikon hattı çakışmayacak şekilde kontrol edilecek.',
      updatedAt: nowIso,
    },
    {
      id: 'tpl-tip-c',
      site: 'prime-ofis',
      name: 'Tip C — BB-12 Acil Giderli Ofis',
      officeRange: 'BB-12 (1.–3. Kat · Acil Gider & 6-8 Bar)',
      pins: [],
      checklist: createDefaultRoughInChecklist(),
      fieldRecommendationNote:
        'BB-12 acil gider körlemesi, 6–8 bar temiz su basınç manometresi ve WC +100 cm kot aksı sıva ve şap öncesi mutlaka fotoğraflanacak.',
      updatedAt: nowIso,
    },
    {
      id: 'tpl-aydinlik-kat',
      site: 'aydinlik',
      name: 'Aydınlık — Genel Kat & Tesisat Planı',
      officeRange: 'Aydınlık (#BLA) Perde, Sıhhi & Elektrik Aksları',
      pins: [],
      checklist: createDefaultRoughInChecklist(),
      fieldRecommendationNote:
        'Kalıp/perde rezervasyonları, 100lük pis su inişleri ve sıva altı elektrik buat kotları döküm ve sıva öncesi işaretlenecek.',
      updatedAt: nowIso,
    },
    {
      id: 'tpl-toybelen-cephe',
      site: 'toybelen',
      name: 'Toybelen — Cephe & Ankraj Planı',
      officeRange: 'Toybelen (#BLS) Kuzey / Güney Cephe Aksları',
      pins: [],
      checklist: createDefaultRoughInChecklist(),
      fieldRecommendationNote:
        'Kuzey/güney cephe alüminyum kasa ankrajları, kompozit derzleri ve mastik sızdırmazlık noktaları kontrol edilecek.',
      updatedAt: nowIso,
    },
    {
      id: 'tpl-tadilat-kat',
      site: 'tadilat',
      name: 'Tadilat — Bölme Duvar & Tesisat Planı',
      officeRange: 'Tadilat (#BLT) İç Mekan Revizyon Aksları',
      pins: [],
      checklist: createDefaultRoughInChecklist(),
      fieldRecommendationNote:
        'Yeni bölme duvarlar, revizyon priz/buat kırımları ve ıslak hacim gider kotları kapatma öncesi fotoğraflanacak.',
      updatedAt: nowIso,
    },
  ];
}

export function computeGeneralBoqTotals(item: GeneralBoqItem): {
  net: number;
  withWaste: number;
  netKg?: number;
  withWasteKg?: number;
} {
  const factor = 1 + Math.max(0, item.wastePercent || 0) / 100;
  if (item.unit === 'm2') {
    const gross = Math.max(0, item.count * (item.widthM || 0) * (item.lengthM || 0));
    const net = Math.max(0, gross - Math.max(0, item.deductionM2 || 0));
    return { net, withWaste: net * factor };
  }
  if (item.unit === 'm3') {
    const net = Math.max(
      0,
      item.count * (item.widthM || 0) * (item.lengthM || 0) * (item.heightM || 0)
    );
    return { net, withWaste: net * factor };
  }
  const netKg = Math.max(0, item.count * (item.unitWeightKg || 0));
  const withWasteKg = netKg * factor;
  return {
    net: netKg / 1000,
    withWaste: withWasteKg / 1000,
    netKg,
    withWasteKg,
  };
}

export function computeSiteBoqSummary(
  state: DashboardState,
  siteFilter: SiteFilter
): { m2WithWaste: number; m3WithWaste: number; tonWithWaste: number } {
  const matchSite = (s: string) => siteFilter === 'all' || s === siteFilter;
  let m2WithWaste = 0;
  let m3WithWaste = 0;
  let tonWithWaste = 0;

  for (const item of state.boqItems || []) {
    if (!matchSite(item.site)) continue;
    const res = computeGeneralBoqTotals(item);
    if (item.unit === 'm2') m2WithWaste += res.withWaste;
    else if (item.unit === 'm3') m3WithWaste += res.withWaste;
    else tonWithWaste += res.withWaste;
  }

  for (const c of state.concreteItems) {
    if (!matchSite(c.site)) continue;
    m3WithWaste += c.count * c.widthM * c.lengthM * c.heightM * 1.03;
  }

  for (const r of state.rebarItems) {
    if (!matchSite(r.site)) continue;
    tonWithWaste += (((r.diameterMm * r.diameterMm) / 162) * r.count * r.lengthM) / 1000;
  }

  return { m2WithWaste, m3WithWaste, tonWithWaste };
}

export function ensureRoughInTemplates(state: DashboardState): DashboardState {
  const seeds = createInitialRoughInTemplates();
  if (!Array.isArray(state.roughInTemplates) || state.roughInTemplates.length === 0) {
    return {
      ...state,
      roughInTemplates: seeds,
    };
  }
  const existingSites = new Set(
    state.roughInTemplates.map((t) => t.site ?? 'prime-ofis')
  );
  const missingSeeds = seeds.filter((s) => !existingSites.has(s.site ?? 'prime-ofis'));
  if (missingSeeds.length === 0) return state;
  return {
    ...state,
    roughInTemplates: [...state.roughInTemplates, ...missingSeeds],
  };
}

const VALID_MATRIX_STATUSES = new Set<MatrixStatus>([
  'Beklemede',
  'Devam Ediyor',
  'Uygun',
  'Eksik / Revizyon',
]);

function normalizeRowChecks(
  rawChecks: Record<string, unknown> | undefined,
  seedChecks: Record<MatrixCheckKey, MatrixStatus>
): { checks: Record<MatrixCheckKey, MatrixStatus>; changed: boolean } {
  const source = rawChecks && typeof rawChecks === 'object' ? rawChecks : {};
  const next = {} as Record<MatrixCheckKey, MatrixStatus>;
  let changed = false;

  for (const col of MATRIX_COLUMNS) {
    const val = source[col.key];
    if (typeof val === 'string' && VALID_MATRIX_STATUSES.has(val as MatrixStatus)) {
      next[col.key] = val as MatrixStatus;
    } else {
      next[col.key] = seedChecks[col.key];
      changed = true;
    }
  }

  const expectedKeys = new Set<string>(MATRIX_COLUMNS.map((c) => c.key));
  for (const k of Object.keys(source)) {
    if (!expectedKeys.has(k)) {
      changed = true;
      break;
    }
  }

  return { checks: next, changed };
}

export function ensureSiteWorkTrackingRows(state: DashboardState): DashboardState {
  const existingRows = Array.isArray(state.matrixRows) ? state.matrixRows : [];
  const primeSeeds = createInitialPrimeMatrixRows();
  const nonPrimeSeeds = createInitialNonPrimeMatrixRows();
  const seedById = new Map<string, MatrixRow>(
    [...primeSeeds, ...nonPrimeSeeds].map((s) => [s.id, s])
  );

  let anyNormalized = false;
  const normalized = existingRows.map((r) => {
    const site = r.site ?? 'prime-ofis';
    const seed = seedById.get(r.id);
    const fallbackChecks = seed ? seed.checks : createDefaultMatrixChecks();
    const { checks, changed } = normalizeRowChecks(
      r.checks as unknown as Record<string, unknown>,
      fallbackChecks
    );
    if (!r.site || changed) anyNormalized = true;
    return changed || !r.site ? { ...r, site, checks } : r;
  });

  const presentSites = new Set(normalized.map((r) => r.site ?? 'prime-ofis'));
  const additions: MatrixRow[] = [];

  if (!presentSites.has('prime-ofis')) {
    additions.push(...primeSeeds);
  }
  for (const seed of nonPrimeSeeds) {
    if (!presentSites.has(seed.site ?? 'prime-ofis')) {
      additions.push(seed);
    }
  }

  if (additions.length === 0 && !anyNormalized) return state;

  return {
    ...state,
    matrixRows: [...normalized, ...additions],
  };
}

export function applyElektrikSuOnlyMatrixUpdate(state: DashboardState): DashboardState {
  const nowIso = new Date().toISOString();
  const primeSeeds = createInitialPrimeMatrixRows();
  const nonPrimeSeeds = createInitialNonPrimeMatrixRows();
  const existingById = new Map(state.matrixRows.map((r) => [r.id, r]));

  const updatedPrime = primeSeeds.map((seed) => {
    const prev = existingById.get(seed.id);
    if (!prev) return { ...seed, updatedAt: nowIso };
    const { checks } = normalizeRowChecks(
      prev.checks as unknown as Record<string, unknown>,
      seed.checks
    );
    const oldCrit = (prev.criticalNote || '').toLocaleLowerCase('tr-TR');
    const hasLegacyCrit =
      oldCrit.includes('epdm') ||
      oldCrit.includes('silikon') ||
      oldCrit.includes('ince iş');
    return {
      ...prev,
      site: 'prime-ofis' as const,
      criticalNote: hasLegacyCrit || !prev.criticalNote?.trim() ? seed.criticalNote : prev.criticalNote,
      checks,
      updatedAt: nowIso,
    };
  });

  const updatedNonPrime = nonPrimeSeeds.map((seed) => {
    const prev = existingById.get(seed.id);
    if (!prev) return { ...seed, updatedAt: nowIso };
    const { checks } = normalizeRowChecks(
      prev.checks as unknown as Record<string, unknown>,
      seed.checks
    );
    return {
      ...seed,
      checks,
      fieldNote: prev.fieldNote?.trim() ? prev.fieldNote : seed.fieldNote,
      photos: prev.photos || [],
      updatedAt: nowIso,
    };
  });

  const knownIds = new Set([...primeSeeds, ...nonPrimeSeeds].map((s) => s.id));
  const customExtraRows = state.matrixRows
    .filter((r) => !knownIds.has(r.id))
    .map((r) => ({
      ...r,
      site: r.site ?? ('prime-ofis' as const),
      checks: normalizeRowChecks(
        r.checks as unknown as Record<string, unknown>,
        createDefaultMatrixChecks()
      ).checks,
    }));

  return {
    ...state,
    updatedAt: nowIso,
    matrixRows: [...updatedPrime, ...updatedNonPrime, ...customExtraRows],
  };
}

function addDaysIso(baseDateIso: string, offsetDays: number): string {
  const [y, m, d] = baseDateIso.split('-').map((n) => parseInt(n, 10));
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays));
  return dt.toISOString().slice(0, 10);
}

export function createInitialScheduleItems(): ScheduleItem[] {
  const base = new Date().toISOString().slice(0, 10);
  const d = (offset: number) => addDaysIso(base, offset);

  return [
    // PRİME OFİS — İmalat ve İskan Programı (1-Su, 2-Elektrik, 3-Kaba Sıva, 4-Alçı Sıva, 5-Çelik Çatı, 6-Yalıtım -> İnce İşler -> Test -> İskan)
    {
      id: 'sch-po-1',
      site: 'prime-ofis',
      phase: '1. Tesisat & Altyapı',
      title: 'Su & Sıhhi Tesisat İmalatı (Kat / Bodrum Toplamaları & 6-8 Bar Test)',
      tradeName: 'SU & SIHHİ TESİSAT İMALATI',
      startDate: d(-5),
      endDate: d(12),
      progress: 55,
      status: 'Devam Ediyor',
      note: '1. kat testleri OK; 2–3. kat tavan toplamaları, bodrum PVC ve artan malzeme iadesi.',
    },
    {
      id: 'sch-po-2',
      site: 'prime-ofis',
      phase: '1. Tesisat & Altyapı',
      title: 'Elektrik Tesisatı İmalatı (Sıva Altı Kasalar, Data/TV & Pano Hazırlığı)',
      tradeName: 'ELEKTRİK TESİSATI İMALATI',
      startDate: d(-3),
      endDate: d(14),
      progress: 35,
      status: 'Devam Ediyor',
      note: 'Şablon ofis +100 cm kotuna göre anahtar/priz kasaları ve BB-5 S-850 iptal kontrolü.',
    },
    {
      id: 'sch-po-3',
      site: 'prime-ofis',
      phase: '2. Sıva & Çatı',
      title: 'Kaba Sıva İmalatı (Cepheler, Ofis İçleri, Balkon/Banyo & 2. Bodrum)',
      tradeName: 'KABA SIVA İMALATI',
      startDate: d(-7),
      endDate: d(16),
      progress: 45,
      status: 'Devam Ediyor',
      note: 'Ön & üst cephe devam ediyor; tesisat kapatma öncesi körleme fotoğrafı zorunlu.',
    },
    {
      id: 'sch-po-4',
      site: 'prime-ofis',
      phase: '2. Sıva & Çatı',
      title: 'Alçı Sıva İmalatı (3. Kat Tamamlama & Spot/Buat Düzeltmeleri)',
      tradeName: 'ALÇI SIVA İMALATI',
      startDate: d(-10),
      endDate: d(18),
      progress: 70,
      status: 'Devam Ediyor',
      note: '1. ve 2. kat tamamlandı, 3. kat sürüyor; alçı sevkiyatı haftalık takip edilecek.',
    },
    {
      id: 'sch-po-5',
      site: 'prime-ofis',
      phase: '2. Sıva & Çatı',
      title: 'Çelik Çatı İmalatı & OSB Montajı',
      tradeName: 'ÇELİK ÇATI İMALATI',
      startDate: d(4),
      endDate: d(18),
      progress: 0,
      status: 'Planlandı',
      note: 'Çelik makas ve aşık kontrolleri sonrası OSB kaplama tamamlanacak.',
    },
    {
      id: 'sch-po-6',
      site: 'prime-ofis',
      phase: '2. Sıva & Çatı',
      title: 'Yalıtım İmalatı (Çatı Oluk & OSB Üzeri Bitüm Esaslı Yalıtım)',
      tradeName: 'YALITIM İMALATI',
      startDate: d(15),
      endDate: d(28),
      progress: 0,
      status: 'Planlandı',
      note: 'OSB sonrası astar + çift kat bitümlü membran & 24s göllenme testi.',
    },
    {
      id: 'sch-po-7',
      site: 'prime-ofis',
      phase: '3. İnce İşler & Cephe',
      title: 'Şap, Seramik, Dış Cephe Doğrama & BB-5 S-850 Tek Parça Silikon',
      tradeName: 'DIŞ CEPHE İMALATI',
      startDate: d(22),
      endDate: d(45),
      progress: 0,
      status: 'Planlandı',
      note: 'Koridor/ofis şapları, ıslak hacim 24s su testi sonrası seramik & cephe silikonu.',
    },
    {
      id: 'sch-po-8',
      site: 'prime-ofis',
      phase: '3. İnce İşler & Cephe',
      title: 'Asma Tavan, Boya, Vitrifiye, Klima & Elektrik Armatür Montajı',
      tradeName: 'ALÇI SIVA İMALATI',
      startDate: d(42),
      endDate: d(68),
      progress: 0,
      status: 'Planlandı',
      note: 'Kat bazlı sırayla son kat boya, armatür, priz kapakları ve vitrifiye montajı.',
    },
    {
      id: 'sch-po-9',
      site: 'prime-ofis',
      phase: '4. Test & Devreye Alma',
      title: 'Asansör, Yangın, Enerji/Su Abonelik Testleri & Şantiye Temizliği',
      tradeName: 'İŞ GÜVENLİĞİ',
      startDate: d(65),
      endDate: d(84),
      progress: 0,
      status: 'Planlandı',
      note: '42 satırlık tesisat matrisinin %100 Uygun kapatılması ve yeşil/kırmızı etiket kontrolü.',
    },
    {
      id: 'sch-po-10',
      site: 'prime-ofis',
      phase: '5. İskan Aşaması',
      title: 'Belediye Fenni Muayene, İtfaiye Raporu & İskan (Yapı Kullanma İzni)',
      tradeName: 'İŞ GÜVENLİĞİ',
      startDate: d(80),
      endDate: d(102),
      progress: 0,
      status: 'Planlandı',
      note: 'SGK ilişiksizlik, yapı denetim son tutanağı ve belediye iskan ruhsatı teslimi.',
    },

    // AYDINLIK — Kaba'dan İskan Aşamasına Kadar
    {
      id: 'sch-ay-1',
      site: 'aydinlik',
      phase: '1. Kaba İnşaat',
      title: 'Kalıp, Demir Donatı & Beton İmalatı (Perde, Kiriş & Döşemeler)',
      tradeName: 'KALIP & BETON İMALATI',
      startDate: d(-6),
      endDate: d(24),
      progress: 40,
      status: 'Devam Ediyor',
      note: 'Ø14/Ø16 donatı kantar teyidi ve %3 fireli beton sipariş planlaması.',
    },
    {
      id: 'sch-ay-2',
      site: 'aydinlik',
      phase: '2. Duvar & Tesisat',
      title: 'Gazbeton/Tuğla Duvar & Sıva Altı Su/Elektrik Tesisatları',
      tradeName: 'SU & SIHHİ TESİSAT İMALATI',
      startDate: d(20),
      endDate: d(48),
      progress: 0,
      status: 'Planlandı',
      note: 'Prime Ofis test ekibi geçişi + döşeme kılıfları & Favori Mühendislik dirsek takibi.',
    },
    {
      id: 'sch-ay-3',
      site: 'aydinlik',
      phase: '3. Sıva & Yalıtım',
      title: 'Kaba Sıva, Çatı İmalatı & Su / Isı Yalıtımı',
      tradeName: 'KABA SIVA İMALATI',
      startDate: d(45),
      endDate: d(72),
      progress: 0,
      status: 'Planlandı',
      note: 'Çatı kapatma, parapet detayları ve ıslak hacim su yalıtım testleri.',
    },
    {
      id: 'sch-ay-4',
      site: 'aydinlik',
      phase: '3. İnce İşler',
      title: 'Alçı Sıva, Şap, Seramik & Dış Cephe Kaplama İmalatı',
      tradeName: 'ALÇI SIVA İMALATI',
      startDate: d(68),
      endDate: d(100),
      progress: 0,
      status: 'Planlandı',
      note: 'Hızlı metraj m² kalemlerine göre malzeme sevkiyatı.',
    },
    {
      id: 'sch-ay-5',
      site: 'aydinlik',
      phase: '4. Son Montaj',
      title: 'Doğrama, Boya, Vitrifiye, Mutfak/Dolap & Pano Montajları',
      tradeName: 'ELEKTRİK TESİSATI İMALATI',
      startDate: d(95),
      endDate: d(120),
      progress: 0,
      status: 'Planlandı',
      note: 'Son kat boya rötuşları ve elektrik/su armatür montajları.',
    },
    {
      id: 'sch-ay-6',
      site: 'aydinlik',
      phase: '5. İskan Aşaması',
      title: 'Altyapı Bağlantıları, Yapı Denetim Onayı & İskan Ruhsatı Alımı',
      tradeName: 'İŞ GÜVENLİĞİ',
      startDate: d(116),
      endDate: d(140),
      progress: 0,
      status: 'Planlandı',
      note: 'Enerji kimlik belgesi, itfaiye & belediye iskan kontrolleri.',
    },

    // TOYBELEN
    {
      id: 'sch-tb-1',
      site: 'toybelen',
      phase: '3. İnce İşler & Cephe',
      title: 'Dış Cephe Alüminyum Kasa, Kompozit & Mastik İmalatı',
      tradeName: 'DIŞ CEPHE İMALATI',
      startDate: d(-4),
      endDate: d(20),
      progress: 50,
      status: 'Devam Ediyor',
      note: 'Rüzgar hızı takibiyle kuzey aksı cephe terazileme & mastik.',
    },
    {
      id: 'sch-tb-2',
      site: 'toybelen',
      phase: '4. Test & Devreye Alma',
      title: 'Cephe Sızdırmazlık Kontrolü, Abonelik & Saha Düzenleme',
      tradeName: 'YALITIM İMALATI',
      startDate: d(18),
      endDate: d(38),
      progress: 0,
      status: 'Planlandı',
      note: 'Cephe sonrası çevre tretuvar ve saha temizliği.',
    },
    {
      id: 'sch-tb-3',
      site: 'toybelen',
      phase: '5. İskan Aşaması',
      title: 'Toybelen Belediye Muayene & İskan Teslimi',
      tradeName: 'İŞ GÜVENLİĞİ',
      startDate: d(35),
      endDate: d(56),
      progress: 0,
      status: 'Planlandı',
      note: 'Ruhsat ve iskan evraklarının tamamlanması.',
    },

    // TADİLAT
    {
      id: 'sch-td-1',
      site: 'tadilat',
      phase: '2. Duvar & Tesisat',
      title: 'Gazbeton Bölme Duvar, Lento & Tesisat Revizyonları',
      tradeName: 'DUVAR İMALATI',
      startDate: d(-2),
      endDate: d(12),
      progress: 60,
      status: 'Devam Ediyor',
      note: 'Kesim öncesi mevcut elektrik buat hatları dedektörle taranacak.',
    },
    {
      id: 'sch-td-2',
      site: 'tadilat',
      phase: '3. İnce İşler',
      title: 'Sıva, Boya, Zemin Tamamlama & Son Teslim Temizliği',
      tradeName: 'ALÇI SIVA İMALATI',
      startDate: d(10),
      endDate: d(25),
      progress: 0,
      status: 'Planlandı',
      note: 'Tadilat mahal teslimi ve son kontrol.',
    },
  ];
}

export function ensureScheduleItems(state: DashboardState): DashboardState {
  if (Array.isArray(state.scheduleItems) && state.scheduleItems.length > 0) {
    return state;
  }
  return {
    ...state,
    scheduleItems: createInitialScheduleItems(),
  };
}

export function createInitialDashboardState(): DashboardState {
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  return {
    schemaVersion: '2.0.0',
    appName: APP_TITLE,
    updatedAt: nowIso,
    tradeGroups: [
      {
        id: 'tg-prime-sihhi',
        site: 'prime-ofis',
        tradeName: 'SU & SIHHİ TESİSAT İMALATI',
        headcount: 3,
        activeTasks: [
          {
            id: 't-psu-1',
            text: 'Ofis içleri tavan toplamaları yapılacak',
            createdAt: today,
          },
          {
            id: 't-ps-2',
            text: '2. Bodrum kat toplamaları ve PVC pis su toplamaları yapılacak',
            createdAt: today,
          },
          {
            id: 't-ps-3',
            text: 'Sıhhi tesisat yerleri kontrol edilecek',
            createdAt: today,
            isChiefNote: true,
          },
          {
            id: 't-ps-artan-iade',
            text: 'Artan malzemeler iade edilecek',
            createdAt: today,
          },
        ],
        completedTasks: [],
        fieldNote:
          'ŞEF NOTU: Sıhhi tesisat yerleri kontrol edilecek. Ofis içleri tavan toplamaları ile 2. bodrum kat ve PVC pis su toplamaları yapılacak. Artan malzemeler iade edilecek.',
        photos: [
          {
            id: 'photo-bundled-kol',
            fileName: 'ornek-santiye-kollektor.jpg',
            date: today,
            site: 'prime-ofis',
            thumbUrl: BUNDLED_SAMPLE_PHOTO_URL,
            viewUrl: BUNDLED_SAMPLE_PHOTO_URL,
            archivePath: BUNDLED_SAMPLE_ARCHIVE_PATH,
            source: 'bundled',
          },
        ],
        updatedAt: nowIso,
      },
      {
        id: 'tg-prime-elektrik',
        site: 'prime-ofis',
        tradeName: 'ELEKTRİK TESİSATI İMALATI',
        headcount: 0,
        activeTasks: [
          {
            id: 't-pe-1',
            text: 'Sıva altı elektrik tesisatı yerleri kontrol edilecek',
            createdAt: today,
            isChiefNote: true,
          },
        ],
        completedTasks: [],
        fieldNote: 'ŞEF NOTU: Sıva altı elektrik tesisatı yerleri kontrol edilecek.',
        photos: [],
        updatedAt: nowIso,
      },
      {
        id: 'tg-prime-kaba',
        site: 'prime-ofis',
        tradeName: 'KABA SIVA İMALATI',
        headcount: 4,
        activeTasks: [
          {
            id: 't-pk-1',
            text: 'Ön cephe ve üst yol cephesi kaba sıva imalatı devam ediyor',
            createdAt: today,
          },
          {
            id: 't-pk-2',
            text: 'Ofis içleri, balkonlar ve banyolar sıvanacak',
            createdAt: today,
          },
          {
            id: 't-pk-3',
            text: '2. Bodrum kat ince sıva tadilatı yapılacak',
            createdAt: today,
          },
        ],
        completedTasks: [],
        fieldNote:
          'Ön cephe ve üst yol cephesi kaba sıva imalatı devam ediyor. Ofis içleri, balkonlar ve banyolar sıvanacak; 2. bodrum kat ince sıva tadilatı yapılacak.',
        photos: [],
        updatedAt: nowIso,
      },
      {
        id: 'tg-prime-alci',
        site: 'prime-ofis',
        tradeName: 'ALÇI SIVA İMALATI',
        headcount: 6,
        activeTasks: [
          {
            id: 't-pa-1',
            text: '3. Kat alçı sıva imalatı devam ediyor',
            createdAt: today,
          },
          {
            id: 't-pa-2',
            text: 'Alçı sevkiyatına bakılacak',
            createdAt: today,
          },
        ],
        completedTasks: [
          {
            id: 'c-pa-1',
            text: '1. ve 2. Kat alçı sıva imalatı tamamlandı',
            completedAt: today,
          },
        ],
        fieldNote:
          'Alçı sevkiyatına bakılacak. 1. ve 2. kat alçı sıva imalatı tamamlandı, 3. kat alçı sıva imalatı devam ediyor.',
        photos: [],
        updatedAt: nowIso,
      },
      {
        id: 'tg-prime-celik-cati',
        site: 'prime-ofis',
        tradeName: 'ÇELİK ÇATI İMALATI',
        headcount: 0,
        activeTasks: [
          {
            id: 't-pcc-1',
            text: 'OSB montajı yapılacak',
            createdAt: today,
          },
        ],
        completedTasks: [],
        fieldNote: 'Çelik çatı üzerinde OSB montajı yapılacak.',
        photos: [],
        updatedAt: nowIso,
      },
      {
        id: 'tg-prime-yalitim',
        site: 'prime-ofis',
        tradeName: 'YALITIM İMALATI',
        headcount: 0,
        activeTasks: [
          {
            id: 't-pyal-1',
            text: 'Çatı oluk ve OSB üzeri bitüm esaslı yalıtım imalatı yapılacak',
            createdAt: today,
          },
        ],
        completedTasks: [],
        fieldNote: 'Çatı oluk ve OSB üzeri bitüm esaslı yalıtım imalatı yapılacak.',
        photos: [],
        updatedAt: nowIso,
      },
      {
        id: 'tg-aydinlik-kalip',
        site: 'aydinlik',
        tradeName: 'KALIP & BETON İMALATI',
        headcount: 3,
        activeTasks: [
          {
            id: 't-ak-1',
            text: 'Perde ve kiriş yan kalıp şakül kontrolü, gergi çubukları sıkımı',
            createdAt: today,
          },
        ],
        completedTasks: [],
        fieldNote: 'Beton döküm öncesi %3 fireli metraj siparişi teyit edilecek.',
        photos: [],
        updatedAt: nowIso,
      },
      {
        id: 'tg-aydinlik-sihhi',
        site: 'aydinlik',
        tradeName: 'SU & SIHHİ TESİSAT İMALATI',
        headcount: 0,
        activeTasks: [
          {
            id: 't-as-1',
            text: 'Döşeme geçiş rezervasyon kılıfları kontrol listesi hazırla',
            createdAt: today,
          },
        ],
        completedTasks: [],
        fieldNote: 'Ekip Prime Ofis basınç testi sonrası Aydınlık sahasına yönlendirilecek.',
        photos: [],
        updatedAt: nowIso,
      },
      {
        id: 'tg-toybelen-cephe',
        site: 'toybelen',
        tradeName: 'DIŞ CEPHE İMALATI',
        headcount: 4,
        activeTasks: [
          {
            id: 't-tc-1',
            text: 'Kuzey aksı alüminyum kasa terazileme ve mastik hazırlığı',
            createdAt: today,
          },
        ],
        completedTasks: [],
        fieldNote: 'Rüzgar hızı yüksek olduğunda sepet/iskele çalışması durdurulacak.',
        photos: [],
        updatedAt: nowIso,
      },
      {
        id: 'tg-tadilat-duvar',
        site: 'tadilat',
        tradeName: 'DUVAR İMALATI',
        headcount: 2,
        activeTasks: [
          {
            id: 't-td-1',
            text: 'Bölme revizyonu gazbeton örümü ve lento montajı',
            createdAt: today,
          },
        ],
        completedTasks: [],
        fieldNote: 'Mevcut elektrik buat hatları kesim öncesi dedektörle taranacak.',
        photos: [],
        updatedAt: nowIso,
      },
    ],
    matrixRows: createInitialMatrixRows(),
    concreteItems: [
      {
        id: 'conc-1',
        site: 'prime-ofis',
        date: today,
        elementName: '2. Kat Koridor Şap Dökümü',
        count: 1,
        widthM: 3.2,
        lengthM: 28,
        heightM: 0.08,
      },
      {
        id: 'conc-2',
        site: 'aydinlik',
        date: today,
        elementName: 'Kuzey Perde Duvarı (P1–P4)',
        count: 4,
        widthM: 0.3,
        lengthM: 5.5,
        heightM: 3.1,
      },
    ],
    rebarItems: [
      {
        id: 'reb-1',
        site: 'aydinlik',
        date: today,
        posName: 'Perde Düşey Donatı',
        diameterMm: 14,
        count: 96,
        lengthM: 3.4,
      },
      {
        id: 'reb-2',
        site: 'aydinlik',
        date: today,
        posName: 'Kiriş Ana Donatısı',
        diameterMm: 16,
        count: 32,
        lengthM: 12,
      },
    ],
    boqItems: [
      {
        id: 'boq-m2-1',
        site: 'prime-ofis',
        date: today,
        unit: 'm2',
        category: 'Alçı Sıva',
        itemName: '3. Kat Ofis Duvarları Alçı Sıva (Örnek)',
        count: 12,
        widthM: 8.5,
        lengthM: 3.1,
        deductionM2: 4.5,
        wastePercent: 5,
      },
      {
        id: 'boq-m2-2',
        site: 'prime-ofis',
        date: today,
        unit: 'm2',
        category: 'Su Yalıtımı / Bitüm',
        itemName: 'Çatı Oluk & OSB Üzeri Bitüm Yalıtım',
        count: 1,
        widthM: 14,
        lengthM: 22,
        deductionM2: 0,
        wastePercent: 10,
      },
    ],
    siteNotes: [
      {
        id: 'note-1',
        site: 'prime-ofis',
        date: today,
        category: 'Acil',
        title: 'BB-12 Acil Gider Körleme & BB-5 S-850 Tek Parça Silikon',
        body: '1., 2. ve 3. kat BB-12 ofislerinde şap öncesi gider körlemeleri mutlaka kontrol edilip fotoğraflanacak. BB-5 S-850 850x350 pencere altlarında tek parça silikon uygulanacak.',
        pinned: true,
        photos: [],
        createdAt: nowIso,
      },
      {
        id: 'note-prime-alci-sevkiyat',
        site: 'prime-ofis',
        date: today,
        category: 'Malzeme',
        title: 'Alçı Sevkiyatı Kontrolü (3. Kat Devam)',
        body: 'Prime Ofis 1. ve 2. kat alçı sıva imalatı tamamlandı. 3. kat alçı sıva imalatı devam ediyor; alçı sevkiyatına bakılacak.',
        pinned: true,
        photos: [],
        createdAt: nowIso,
      },
      {
        id: 'note-aydinlik-dirsek-favori',
        site: 'aydinlik',
        date: today,
        category: 'Malzeme',
        title: "100'lük 1 Çuval Kapalı Dirsek — Favori Mühendislik",
        body: "100'lük 1 çuval kapalı dirsek Favori Mühendislik'e verilecek.",
        pinned: true,
        photos: [],
        createdAt: nowIso,
      },
      {
        id: 'note-2',
        site: 'aydinlik',
        date: today,
        category: 'Malzeme',
        title: 'Ø14 ve Ø16 Demir Sevkiyat Teyidi',
        body: 'Hızlı metraj tablosuna göre sipariş ağırlığı netleştirilip irsaliye kantar fişiyle eşleştirilecek.',
        pinned: false,
        photos: [],
        createdAt: nowIso,
      },
    ],
    roughInTemplates: createInitialRoughInTemplates(),
    scheduleItems: createInitialScheduleItems(),
  };
}

export function applyPrimeAlciStatusUpdate(state: DashboardState): DashboardState {
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  let foundAlci = false;
  const updatedGroups = state.tradeGroups.map((g) => {
    if (
      g.id === 'tg-prime-alci' ||
      (g.site === 'prime-ofis' && g.tradeName.toLocaleLowerCase('tr').includes('alçı'))
    ) {
      foundAlci = true;
      return {
        ...g,
        activeTasks: [
          {
            id: 't-pa-3kat',
            text: '3. Kat alçı sıva imalatı devam ediyor',
            createdAt: today,
          },
          {
            id: 't-pa-sevkiyat',
            text: 'Alçı sevkiyatına bakılacak',
            createdAt: today,
          },
        ],
        completedTasks: [
          {
            id: 'c-pa-1-2kat',
            text: '1. ve 2. Kat alçı sıva imalatı tamamlandı',
            completedAt: today,
          },
        ],
        fieldNote:
          'Alçı sevkiyatına bakılacak. 1. ve 2. kat alçı sıva imalatı tamamlandı, 3. kat alçı sıva imalatı devam ediyor.',
        updatedAt: nowIso,
      };
    }
    return g;
  });

  if (!foundAlci) {
    updatedGroups.unshift({
      id: 'tg-prime-alci',
      site: 'prime-ofis',
      tradeName: 'ALÇI SIVA',
      headcount: 6,
      activeTasks: [
        {
          id: 't-pa-3kat',
          text: '3. Kat alçı sıva imalatı devam ediyor',
          createdAt: today,
        },
        {
          id: 't-pa-sevkiyat',
          text: 'Alçı sevkiyatına bakılacak',
          createdAt: today,
        },
      ],
      completedTasks: [
        {
          id: 'c-pa-1-2kat',
          text: '1. ve 2. Kat alçı sıva imalatı tamamlandı',
          completedAt: today,
        },
      ],
      fieldNote:
        'Alçı sevkiyatına bakılacak. 1. ve 2. kat alçı sıva imalatı tamamlandı, 3. kat alçı sıva imalatı devam ediyor.',
      photos: [],
      updatedAt: nowIso,
    });
  }

  const hasNote = state.siteNotes.some((n) => n.id === 'note-prime-alci-sevkiyat');
  const updatedNotes = hasNote
    ? state.siteNotes
    : [
        {
          id: 'note-prime-alci-sevkiyat',
          site: 'prime-ofis' as const,
          date: today,
          category: 'Malzeme' as const,
          title: 'Alçı Sevkiyatı Kontrolü (3. Kat Devam)',
          body: 'Prime Ofis 1. ve 2. kat alçı sıva imalatı tamamlandı. 3. kat alçı sıva imalatı devam ediyor; alçı sevkiyatına bakılacak.',
          pinned: true,
          photos: [],
          createdAt: nowIso,
        },
        ...state.siteNotes,
      ];

  return {
    ...state,
    updatedAt: nowIso,
    tradeGroups: updatedGroups,
    siteNotes: updatedNotes,
  };
}

export function applyPrimeKabaSivaUpdate(state: DashboardState): DashboardState {
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  let foundKaba = false;
  const updatedGroups = state.tradeGroups.map((g) => {
    if (
      g.id === 'tg-prime-kaba' ||
      (g.site === 'prime-ofis' && g.tradeName.toLocaleLowerCase('tr').includes('kaba'))
    ) {
      foundKaba = true;
      return {
        ...g,
        tradeName: 'KABA SIVA',
        activeTasks: [
          {
            id: 't-pk-cephe',
            text: 'Ön cephe ve üst yol cephesi kaba sıva imalatı devam ediyor',
            createdAt: today,
          },
          {
            id: 't-pk-ic-balkon-banyo',
            text: 'Ofis içleri, balkonlar ve banyolar sıvanacak',
            createdAt: today,
          },
          {
            id: 't-pk-bodrum2',
            text: '2. Bodrum kat ince sıva tadilatı yapılacak',
            createdAt: today,
          },
        ],
        fieldNote:
          'Ön cephe ve üst yol cephesi kaba sıva imalatı devam ediyor. Ofis içleri, balkonlar ve banyolar sıvanacak; 2. bodrum kat ince sıva tadilatı yapılacak.',
        updatedAt: nowIso,
      };
    }
    return g;
  });

  if (!foundKaba) {
    updatedGroups.unshift({
      id: 'tg-prime-kaba',
      site: 'prime-ofis',
      tradeName: 'KABA SIVA',
      headcount: 4,
      activeTasks: [
        {
          id: 't-pk-cephe',
          text: 'Ön cephe ve üst yol cephesi kaba sıva imalatı devam ediyor',
          createdAt: today,
        },
        {
          id: 't-pk-ic-balkon-banyo',
          text: 'Ofis içleri, balkonlar ve banyolar sıvanacak',
          createdAt: today,
        },
        {
          id: 't-pk-bodrum2',
          text: '2. Bodrum kat ince sıva tadilatı yapılacak',
          createdAt: today,
        },
      ],
      completedTasks: [],
      fieldNote:
        'Ön cephe ve üst yol cephesi kaba sıva imalatı devam ediyor. Ofis içleri, balkonlar ve banyolar sıvanacak; 2. bodrum kat ince sıva tadilatı yapılacak.',
      photos: [],
      updatedAt: nowIso,
    });
  }

  return {
    ...state,
    updatedAt: nowIso,
    tradeGroups: updatedGroups,
  };
}

export function applyPrimeSihhiUpdate(state: DashboardState): DashboardState {
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  let foundSihhi = false;
  const updatedGroups = state.tradeGroups.map((g) => {
    if (
      g.id === 'tg-prime-sihhi' ||
      (g.site === 'prime-ofis' && g.tradeName.toLocaleLowerCase('tr').includes('sıhhi'))
    ) {
      foundSihhi = true;
      return {
        ...g,
        tradeName: 'SU & SIHHİ TESİSAT',
        headcount: 3,
        activeTasks: [
          {
            id: 't-ps-tavan',
            text: 'Ofis içleri tavan toplamaları yapılacak',
            createdAt: today,
          },
          {
            id: 't-ps-bodrum-pvc',
            text: '2. Bodrum kat toplamaları ve PVC pis su toplamaları yapılacak',
            createdAt: today,
          },
        ],
        fieldNote:
          'Ofis içleri tavan toplamaları ile 2. bodrum kat toplamaları ve PVC pis su toplamaları yapılacak.',
        updatedAt: nowIso,
      };
    }
    return g;
  });

  if (!foundSihhi) {
    updatedGroups.unshift({
      id: 'tg-prime-sihhi',
      site: 'prime-ofis',
      tradeName: 'SU & SIHHİ TESİSAT',
      headcount: 3,
      activeTasks: [
        {
          id: 't-ps-tavan',
          text: 'Ofis içleri tavan toplamaları yapılacak',
          createdAt: today,
        },
        {
          id: 't-ps-bodrum-pvc',
          text: '2. Bodrum kat toplamaları ve PVC pis su toplamaları yapılacak',
          createdAt: today,
        },
      ],
      completedTasks: [],
      fieldNote:
        'Ofis içleri tavan toplamaları ile 2. bodrum kat toplamaları ve PVC pis su toplamaları yapılacak.',
      photos: [],
      updatedAt: nowIso,
    });
  }

  return {
    ...state,
    updatedAt: nowIso,
    tradeGroups: updatedGroups,
  };
}

export function applyPrimeElektrikUpdate(state: DashboardState): DashboardState {
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  let foundElektrik = false;
  const updatedGroups = state.tradeGroups.map((g) => {
    if (
      g.id === 'tg-prime-elektrik' ||
      (g.site === 'prime-ofis' && g.tradeName.toLocaleLowerCase('tr').includes('elektrik'))
    ) {
      foundElektrik = true;
      return {
        ...g,
        tradeName: 'ELEKTRİK TESİSATI',
        activeTasks: [
          {
            id: 't-pe-siva-alti',
            text: 'Sıva altı elektrik tesisatı yerleri kontrol edilecek',
            createdAt: today,
          },
        ],
        fieldNote: 'Sıva altı elektrik tesisatı yerleri kontrol edilecek.',
        updatedAt: nowIso,
      };
    }
    return g;
  });

  if (!foundElektrik) {
    const kabaIndex = updatedGroups.findIndex(
      (g) => g.id === 'tg-prime-kaba' || (g.site === 'prime-ofis' && g.tradeName.includes('KABA'))
    );
    const newGroup = {
      id: 'tg-prime-elektrik',
      site: 'prime-ofis' as const,
      tradeName: 'ELEKTRİK TESİSATI',
      headcount: 0,
      activeTasks: [
        {
          id: 't-pe-siva-alti',
          text: 'Sıva altı elektrik tesisatı yerleri kontrol edilecek',
          createdAt: today,
        },
      ],
      completedTasks: [],
      fieldNote: 'Sıva altı elektrik tesisatı yerleri kontrol edilecek.',
      photos: [],
      updatedAt: nowIso,
    };
    if (kabaIndex >= 0) {
      updatedGroups.splice(kabaIndex + 1, 0, newGroup);
    } else {
      updatedGroups.unshift(newGroup);
    }
  }

  return {
    ...state,
    updatedAt: nowIso,
    tradeGroups: updatedGroups,
  };
}

export function applyPrimeSefChecksUpdate(state: DashboardState): DashboardState {
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  const updatedGroups = state.tradeGroups.map((g) => {
    if (
      g.id === 'tg-prime-sihhi' ||
      (g.site === 'prime-ofis' && g.tradeName.toLocaleLowerCase('tr').includes('sıhhi'))
    ) {
      const hasCheck = g.activeTasks.some((t) =>
        t.text.toLocaleLowerCase('tr').includes('sıhhi tesisat yerleri')
      );
      const nextTasks = hasCheck
        ? g.activeTasks.map((t) =>
            t.text.toLocaleLowerCase('tr').includes('sıhhi tesisat yerleri')
              ? { ...t, isChiefNote: true }
              : t
          )
        : [
            ...g.activeTasks,
            {
              id: 't-ps-sef-yer-kontrol',
              text: 'Sıhhi tesisat yerleri kontrol edilecek',
              createdAt: today,
              isChiefNote: true,
            },
          ];
      return {
        ...g,
        activeTasks: nextTasks,
        fieldNote:
          'ŞEF NOTU: Sıhhi tesisat yerleri kontrol edilecek. Ofis içleri tavan toplamaları ile 2. bodrum kat ve PVC pis su toplamaları yapılacak.',
        updatedAt: nowIso,
      };
    }

    if (
      g.id === 'tg-prime-elektrik' ||
      (g.site === 'prime-ofis' && g.tradeName.toLocaleLowerCase('tr').includes('elektrik'))
    ) {
      const nextTasks = g.activeTasks.map((t) =>
        t.text.toLocaleLowerCase('tr').includes('sıva altı elektrik')
          ? { ...t, isChiefNote: true }
          : t
      );
      return {
        ...g,
        activeTasks: nextTasks,
        fieldNote: 'ŞEF NOTU: Sıva altı elektrik tesisatı yerleri kontrol edilecek.',
        updatedAt: nowIso,
      };
    }

    return g;
  });

  return {
    ...state,
    updatedAt: nowIso,
    tradeGroups: updatedGroups,
  };
}

export function applyPrimeTradeOrderUpdate(state: DashboardState): DashboardState {
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  const primeGroups = state.tradeGroups.filter((g) => g.site === 'prime-ofis');
  const otherGroups = state.tradeGroups.filter((g) => g.site !== 'prime-ofis');

  const findPrime = (id: string, matchFn: (name: string) => boolean) =>
    primeGroups.find((g) => g.id === id || matchFn(g.tradeName.toLocaleLowerCase('tr')));

  const existingAlci = findPrime('tg-prime-alci', (n) => n.includes('alçı'));
  const existingKaba = findPrime('tg-prime-kaba', (n) => n.includes('kaba'));
  const existingSu = primeGroups.find(
    (g) => g.id === 'tg-prime-su' || g.tradeName.toLocaleLowerCase('tr') === 'su tesisatı'
  );
  const existingSihhi = findPrime('tg-prime-sihhi', (n) => n.includes('sıhhi'));
  const existingCelik = findPrime(
    'tg-prime-celik-cati',
    (n) => n.includes('çelik') || n.includes('çatı')
  );
  const existingElektrik = findPrime('tg-prime-elektrik', (n) => n.includes('elektrik'));

  const suGroup = existingSu || {
    id: 'tg-prime-su',
    site: 'prime-ofis' as const,
    tradeName: 'SU TESİSATI',
    headcount: 2,
    activeTasks: [
      {
        id: 't-psu-1',
        text: 'Ofis içleri tavan toplamaları yapılacak',
        createdAt: today,
      },
    ],
    completedTasks: [],
    fieldNote: 'Ofis içleri tavan su tesisatı toplamaları takip edilecek.',
    photos: [],
    updatedAt: nowIso,
  };

  const sihhiGroup = existingSihhi
    ? {
        ...existingSihhi,
        tradeName: 'SIHHİ TESİSAT',
        activeTasks: existingSihhi.activeTasks.filter(
          (t) => !t.text.toLocaleLowerCase('tr').includes('ofis içleri tavan toplamaları')
        ),
        fieldNote:
          'ŞEF NOTU: Sıhhi tesisat yerleri kontrol edilecek. 2. bodrum kat ve PVC pis su toplamaları yapılacak.',
        updatedAt: nowIso,
      }
    : {
        id: 'tg-prime-sihhi',
        site: 'prime-ofis' as const,
        tradeName: 'SIHHİ TESİSAT',
        headcount: 1,
        activeTasks: [
          {
            id: 't-ps-2',
            text: '2. Bodrum kat toplamaları ve PVC pis su toplamaları yapılacak',
            createdAt: today,
          },
          {
            id: 't-ps-3',
            text: 'Sıhhi tesisat yerleri kontrol edilecek',
            createdAt: today,
            isChiefNote: true,
          },
        ],
        completedTasks: [],
        fieldNote:
          'ŞEF NOTU: Sıhhi tesisat yerleri kontrol edilecek. 2. bodrum kat ve PVC pis su toplamaları yapılacak.',
        photos: [],
        updatedAt: nowIso,
      };

  const celikGroup = existingCelik
    ? { ...existingCelik, tradeName: 'ÇELİK ÇATI İMALATI', updatedAt: nowIso }
    : {
        id: 'tg-prime-celik-cati',
        site: 'prime-ofis' as const,
        tradeName: 'ÇELİK ÇATI İMALATI',
        headcount: 0,
        activeTasks: [],
        completedTasks: [],
        fieldNote: '',
        photos: [],
        updatedAt: nowIso,
      };

  const orderedPrime = [
    existingAlci,
    existingKaba,
    suGroup,
    sihhiGroup,
    celikGroup,
    existingElektrik,
  ].filter((g): g is NonNullable<typeof g> => Boolean(g));

  const orderedIds = new Set(orderedPrime.map((g) => g.id));
  const remainingPrime = primeGroups.filter((g) => !orderedIds.has(g.id));

  return {
    ...state,
    updatedAt: nowIso,
    tradeGroups: [...orderedPrime, ...remainingPrime, ...otherGroups],
  };
}

export function applyPrimeCatiYalitimUpdate(state: DashboardState): DashboardState {
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  const primeGroups = state.tradeGroups.filter((g) => g.site === 'prime-ofis');
  const otherGroups = state.tradeGroups.filter((g) => g.site !== 'prime-ofis');

  const existingCelik = primeGroups.find(
    (g) =>
      g.id === 'tg-prime-celik-cati' ||
      g.tradeName.toLocaleLowerCase('tr').includes('çelik') ||
      g.tradeName.toLocaleLowerCase('tr').includes('çatı')
  );
  const existingYalitim = primeGroups.find(
    (g) =>
      g.id === 'tg-prime-yalitim' || g.tradeName.toLocaleLowerCase('tr').includes('yalıtım')
  );

  const celikOsbText = 'OSB montajı yapılacak';
  const yalitimText = 'Çatı oluk ve OSB üzeri bitüm esaslı yalıtım imalatı yapılacak';

  const updatedCelik = existingCelik
    ? {
        ...existingCelik,
        tradeName: 'ÇELİK ÇATI İMALATI',
        activeTasks: existingCelik.activeTasks.some((t) =>
          t.text.toLocaleLowerCase('tr').includes('osb montajı')
        )
          ? existingCelik.activeTasks
          : [
              ...existingCelik.activeTasks,
              {
                id: 't-pcc-1',
                text: celikOsbText,
                createdAt: today,
              },
            ],
        fieldNote: existingCelik.fieldNote?.trim()
          ? existingCelik.fieldNote
          : 'Çelik çatı üzerinde OSB montajı yapılacak.',
        updatedAt: nowIso,
      }
    : {
        id: 'tg-prime-celik-cati',
        site: 'prime-ofis' as const,
        tradeName: 'ÇELİK ÇATI İMALATI',
        headcount: 0,
        activeTasks: [
          {
            id: 't-pcc-1',
            text: celikOsbText,
            createdAt: today,
          },
        ],
        completedTasks: [],
        fieldNote: 'Çelik çatı üzerinde OSB montajı yapılacak.',
        photos: [],
        updatedAt: nowIso,
      };

  const updatedYalitim = existingYalitim
    ? {
        ...existingYalitim,
        tradeName: 'YALITIM İMALATI',
        activeTasks: existingYalitim.activeTasks.some((t) =>
          t.text.toLocaleLowerCase('tr').includes('bitüm esaslı yalıtım')
        )
          ? existingYalitim.activeTasks
          : [
              ...existingYalitim.activeTasks,
              {
                id: 't-pyal-1',
                text: yalitimText,
                createdAt: today,
              },
            ],
        fieldNote: existingYalitim.fieldNote?.trim()
          ? existingYalitim.fieldNote
          : 'Çatı oluk ve OSB üzeri bitüm esaslı yalıtım imalatı yapılacak.',
        updatedAt: nowIso,
      }
    : {
        id: 'tg-prime-yalitim',
        site: 'prime-ofis' as const,
        tradeName: 'YALITIM İMALATI',
        headcount: 0,
        activeTasks: [
          {
            id: 't-pyal-1',
            text: yalitimText,
            createdAt: today,
          },
        ],
        completedTasks: [],
        fieldNote: 'Çatı oluk ve OSB üzeri bitüm esaslı yalıtım imalatı yapılacak.',
        photos: [],
        updatedAt: nowIso,
      };

  // Rebuild Prime Ofis list placing YALITIM İMALATI immediately after ÇELİK ÇATI İMALATI
  const withoutCelikAndYalitim = primeGroups.filter(
    (g) => g.id !== updatedCelik.id && g.id !== updatedYalitim.id
  );

  const celikOrigIdx = primeGroups.findIndex((g) => g.id === updatedCelik.id);
  const nextPrime: typeof primeGroups = [];

  if (celikOrigIdx >= 0) {
    // Count how many non-celik/non-yalitim items came before celikOrigIdx
    const beforeCount = primeGroups
      .slice(0, celikOrigIdx)
      .filter((g) => g.id !== updatedCelik.id && g.id !== updatedYalitim.id).length;
    nextPrime.push(
      ...withoutCelikAndYalitim.slice(0, beforeCount),
      updatedCelik,
      updatedYalitim,
      ...withoutCelikAndYalitim.slice(beforeCount)
    );
  } else {
    // Place right before ELEKTRİK TESİSATI if present, else at the end of Prime Ofis
    const elektrikIdx = withoutCelikAndYalitim.findIndex(
      (g) =>
        g.id === 'tg-prime-elektrik' || g.tradeName.toLocaleLowerCase('tr').includes('elektrik')
    );
    if (elektrikIdx >= 0) {
      nextPrime.push(
        ...withoutCelikAndYalitim.slice(0, elektrikIdx),
        updatedCelik,
        updatedYalitim,
        ...withoutCelikAndYalitim.slice(elektrikIdx)
      );
    } else {
      nextPrime.push(...withoutCelikAndYalitim, updatedCelik, updatedYalitim);
    }
  }

  return {
    ...state,
    updatedAt: nowIso,
    tradeGroups: [...nextPrime, ...otherGroups],
  };
}

function normalizeTradeHeadingWithImalat(rawName: string): string {
  const trimmed = rawName.trim();
  if (!trimmed) return trimmed;
  const lower = trimmed.toLocaleLowerCase('tr');
  if (lower === 'iş güvenliği') return 'İŞ GÜVENLİĞİ';
  if (
    lower === 'su tesisatı' ||
    lower === 'sıhhi tesisat' ||
    lower === 'su & sıhhi tesisat' ||
    lower === 'su & sıhhi tesisat imalatı' ||
    lower === 'su tesisatı imalatı' ||
    lower === 'sıhhi tesisat imalatı'
  ) {
    return 'SU & SIHHİ TESİSAT İMALATI';
  }
  if (lower.endsWith('imalatı') || lower.endsWith('imalat')) {
    return trimmed;
  }
  return `${trimmed} İMALATI`;
}

export function applyPrimeSuSihhiMergeAndImalatTitlesUpdate(
  state: DashboardState
): DashboardState {
  const nowIso = new Date().toISOString();
  const primeGroups = state.tradeGroups.filter((g) => g.site === 'prime-ofis');
  const otherGroups = state.tradeGroups.filter((g) => g.site !== 'prime-ofis');

  const isSuOrSihhiGroup = (g: (typeof primeGroups)[number]) => {
    const lower = g.tradeName.trim().toLocaleLowerCase('tr');
    return (
      g.id === 'tg-prime-su' ||
      g.id === 'tg-prime-sihhi' ||
      lower === 'su tesisatı' ||
      lower === 'sıhhi tesisat' ||
      lower === 'su & sıhhi tesisat' ||
      lower === 'su & sıhhi tesisat imalatı'
    );
  };

  const suSihhiMatches = primeGroups.filter(isSuOrSihhiGroup);
  let nextPrime = primeGroups;

  if (suSihhiMatches.length >= 2) {
    const primary =
      suSihhiMatches.find((g) => g.id === 'tg-prime-sihhi') || suSihhiMatches[0];
    const suGroup = suSihhiMatches.find(
      (g) => g.id === 'tg-prime-su' || g.tradeName.trim().toLocaleLowerCase('tr') === 'su tesisatı'
    );
    const orderedSources = suGroup
      ? [suGroup, ...suSihhiMatches.filter((g) => g.id !== suGroup.id)]
      : suSihhiMatches;

    const mergedActive: typeof primary.activeTasks = [];
    const seenActive = new Set<string>();
    for (const src of orderedSources) {
      for (const task of src.activeTasks) {
        const key = task.text.trim().toLocaleLowerCase('tr');
        if (!key) continue;
        if (seenActive.has(key)) {
          if (task.isChiefNote) {
            const idx = mergedActive.findIndex(
              (item) => item.text.trim().toLocaleLowerCase('tr') === key
            );
            if (idx >= 0) mergedActive[idx] = { ...mergedActive[idx], isChiefNote: true };
          }
          continue;
        }
        seenActive.add(key);
        mergedActive.push(task);
      }
    }

    const mergedCompleted: typeof primary.completedTasks = [];
    const seenCompleted = new Set<string>();
    for (const src of orderedSources) {
      for (const task of src.completedTasks) {
        const key = task.text.trim().toLocaleLowerCase('tr');
        if (!key || seenCompleted.has(key)) continue;
        seenCompleted.add(key);
        mergedCompleted.push(task);
      }
    }

    const mergedPhotos: typeof primary.photos = [];
    const seenPhotoIds = new Set<string>();
    let hasBundledPhoto = false;
    for (const src of orderedSources) {
      for (const photo of src.photos) {
        if (seenPhotoIds.has(photo.id)) continue;
        if (photo.archivePath === BUNDLED_SAMPLE_ARCHIVE_PATH) {
          if (hasBundledPhoto) continue;
          hasBundledPhoto = true;
        }
        seenPhotoIds.add(photo.id);
        mergedPhotos.push(photo);
      }
    }

    const defaultCombinedNote =
      'ŞEF NOTU: Sıhhi tesisat yerleri kontrol edilecek. Ofis içleri tavan toplamaları ile 2. bodrum kat ve PVC pis su toplamaları yapılacak.';
    const oldDefaultNotes = new Set([
      'ofis içleri tavan su tesisatı toplamaları takip edilecek.',
      'şef notu: sıhhi tesisat yerleri kontrol edilecek. 2. bodrum kat ve pvc pis su toplamaları yapılacak.',
      'ofis içleri tavan toplamaları ile 2. bodrum kat toplamaları ve pvc pis su toplamaları yapılacak.',
    ]);
    const customNotes = orderedSources
      .map((s) => s.fieldNote.trim())
      .filter((n) => n && !oldDefaultNotes.has(n.toLocaleLowerCase('tr')));

    const mergedGroup = {
      ...primary,
      id: 'tg-prime-sihhi',
      tradeName: 'SU & SIHHİ TESİSAT İMALATI',
      headcount: orderedSources.reduce((sum, s) => sum + (Number(s.headcount) || 0), 0),
      activeTasks: mergedActive,
      completedTasks: mergedCompleted,
      photos: mergedPhotos,
      fieldNote: customNotes.length > 0 ? Array.from(new Set(customNotes)).join(' | ') : defaultCombinedNote,
      updatedAt: nowIso,
    };

    const firstMatchIdx = primeGroups.findIndex(isSuOrSihhiGroup);
    const rebuilt: typeof primeGroups = [];
    let inserted = false;
    primeGroups.forEach((g, idx) => {
      if (isSuOrSihhiGroup(g)) {
        if (!inserted && idx === firstMatchIdx) {
          rebuilt.push(mergedGroup);
          inserted = true;
        }
      } else {
        rebuilt.push(g);
      }
    });
    nextPrime = rebuilt;
  }

  const finalPrime = nextPrime.map((g) => {
    const nextName = normalizeTradeHeadingWithImalat(g.tradeName);
    return nextName === g.tradeName ? g : { ...g, tradeName: nextName, updatedAt: nowIso };
  });

  const finalOthers = otherGroups.map((g) => {
    const nextName = normalizeTradeHeadingWithImalat(g.tradeName);
    return nextName === g.tradeName ? g : { ...g, tradeName: nextName, updatedAt: nowIso };
  });

  return {
    ...state,
    updatedAt: nowIso,
    tradeGroups: [...finalPrime, ...finalOthers],
  };
}

export function applyPrimeSiteOrderSixStepsUpdate(state: DashboardState): DashboardState {
  const nowIso = new Date().toISOString();
  const primeGroups = state.tradeGroups.filter((g) => g.site === 'prime-ofis');
  const otherGroups = state.tradeGroups.filter((g) => g.site !== 'prime-ofis');

  const priorityRank = (g: (typeof primeGroups)[number]): number => {
    const lower = g.tradeName.trim().toLocaleLowerCase('tr');
    if (g.id === 'tg-prime-sihhi' || g.id === 'tg-prime-su' || lower.includes('sıhhi') || lower.includes('su tesisat') || lower.includes('su &')) return 1;
    if (g.id === 'tg-prime-elektrik' || lower.includes('elektrik')) return 2;
    if (g.id === 'tg-prime-kaba' || lower.includes('kaba')) return 3;
    if (g.id === 'tg-prime-alci' || lower.includes('alçı')) return 4;
    if (g.id === 'tg-prime-celik-cati' || lower.includes('çelik') || lower.includes('çatı')) return 5;
    if (g.id === 'tg-prime-yalitim' || lower.includes('yalıtım')) return 6;
    return 99;
  };

  const orderedPrime = [...primeGroups].sort((a, b) => priorityRank(a) - priorityRank(b));

  return {
    ...state,
    updatedAt: nowIso,
    tradeGroups: [...orderedPrime, ...otherGroups],
  };
}

export function applySihhiIadeAndAydinlikDirsekNoteUpdate(state: DashboardState): DashboardState {
  const today = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  const updatedGroups = state.tradeGroups.map((g) => {
    const isPrimeSihhi =
      g.id === 'tg-prime-sihhi' ||
      (g.site === 'prime-ofis' && g.tradeName.toLocaleLowerCase('tr').includes('sıhhi'));
    if (!isPrimeSihhi) return g;

    const alreadyHasTask =
      g.activeTasks.some((t) => t.text.toLocaleLowerCase('tr').includes('artan malzemeler iade')) ||
      g.completedTasks.some((t) => t.text.toLocaleLowerCase('tr').includes('artan malzemeler iade'));

    const nextActiveTasks = alreadyHasTask
      ? g.activeTasks
      : [
          ...g.activeTasks,
          {
            id: 't-ps-artan-iade',
            text: 'Artan malzemeler iade edilecek',
            createdAt: today,
          },
        ];

    const hasFieldText = g.fieldNote.toLocaleLowerCase('tr').includes('artan malzemeler iade');
    const nextFieldNote = hasFieldText
      ? g.fieldNote
      : g.fieldNote.trim()
        ? `${g.fieldNote.trim()} Artan malzemeler iade edilecek.`
        : 'Artan malzemeler iade edilecek.';

    return {
      ...g,
      activeTasks: nextActiveTasks,
      fieldNote: nextFieldNote,
      updatedAt: nowIso,
    };
  });

  const hasDirsekNote = state.siteNotes.some(
    (n) =>
      n.id === 'note-aydinlik-dirsek-favori' ||
      (n.site === 'aydinlik' &&
        n.title.toLocaleLowerCase('tr').includes('kapalı dirsek') &&
        n.body.toLocaleLowerCase('tr').includes('favori mühendislik'))
  );

  const nextNotes = hasDirsekNote
    ? state.siteNotes
    : [
        {
          id: 'note-aydinlik-dirsek-favori',
          site: 'aydinlik' as const,
          date: today,
          category: 'Malzeme' as const,
          title: "100'lük 1 Çuval Kapalı Dirsek — Favori Mühendislik",
          body: "100'lük 1 çuval kapalı dirsek Favori Mühendislik'e verilecek.",
          pinned: true,
          photos: [],
          createdAt: nowIso,
        },
        ...state.siteNotes,
      ];

  return {
    ...state,
    updatedAt: nowIso,
    tradeGroups: updatedGroups,
    siteNotes: nextNotes,
  };
}

export function applyPrimeMatrixCsvSyncUpdate(state: DashboardState): DashboardState {
  const nowIso = new Date().toISOString();
  const primeSeeds = createInitialPrimeMatrixRows();
  const existingById = new Map(state.matrixRows.map((r) => [r.id, r]));

  const syncedPrimeRows: MatrixRow[] = primeSeeds.map((seed) => {
    const prev = existingById.get(seed.id);
    if (!prev) {
      return { ...seed, updatedAt: nowIso };
    }
    const { checks } = normalizeRowChecks(
      prev.checks as unknown as Record<string, unknown>,
      seed.checks
    );
    return {
      ...seed,
      site: 'prime-ofis',
      checks,
      criticalNote: prev.criticalNote?.trim() ? prev.criticalNote : seed.criticalNote,
      fieldNote: seed.fieldNote || prev.fieldNote || '',
      photos: prev.photos || [],
      updatedAt: nowIso,
    };
  });

  const nonPrimeExisting = state.matrixRows.filter(
    (r) => (r.site ?? 'prime-ofis') !== 'prime-ofis'
  );

  return ensureSiteWorkTrackingRows({
    ...state,
    updatedAt: nowIso,
    matrixRows: [...syncedPrimeRows, ...nonPrimeExisting],
  });
}

export function buildAiSiteContext(state: DashboardState, activeSite: SiteFilter): string {
  const siteLabel = activeSite === 'all' ? 'TÜM ŞANTİYELER' : `${SITE_MAP[activeSite].label} (${SITE_MAP[activeSite].tag})`;
  const filteredGroups =
    activeSite === 'all'
      ? state.tradeGroups
      : state.tradeGroups.filter((g) => g.site === activeSite);

  const filteredMatrixRows =
    activeSite === 'all'
      ? state.matrixRows
      : state.matrixRows.filter((r) => (r.site ?? 'prime-ofis') === activeSite);

  const filteredNotes =
    activeSite === 'all'
      ? state.siteNotes
      : state.siteNotes.filter((n) => n.site === activeSite);

  const officeRows = filteredMatrixRows.filter((r) => r.kind === 'ofis');
  const avgOfficeAccept = officeRows.length
    ? Math.round(officeRows.reduce((acc, r) => acc + getRowProgressPercent(r), 0) / officeRows.length)
    : 0;

  const openIssueDetails: string[] = [];
  let totalOpenIssues = 0;
  for (const row of filteredMatrixRows) {
    const rowIssues = MATRIX_COLUMNS.filter((c) => row.checks[c.key] === 'Eksik / Revizyon').map((c) => c.label);
    if (rowIssues.length > 0) {
      totalOpenIssues += rowIssues.length;
      openIssueDetails.push(
        `- [${SITE_MAP[row.site ?? 'prime-ofis'].label}] ${row.floorLabel} ${row.unitLabel} (${row.bbCode}): ${rowIssues.join(', ')}${row.criticalNote ? ` | Kritik: ${row.criticalNote}` : ''}${row.fieldNote ? ` | Not: ${row.fieldNote}` : ''}`
      );
    }
  }

  const { m2WithWaste, m3WithWaste, tonWithWaste } = computeSiteBoqSummary(state, activeSite);

  const totalPeople = filteredGroups.reduce((sum, g) => sum + g.headcount, 0);

  const lines: string[] = [
    `Tarih: ${new Date().toLocaleDateString('tr-TR')}`,
    `Seçili Şantiye: ${siteLabel}`,
    `KPI Özeti: ${siteLabel} İş Takibi %${avgOfficeAccept} (${filteredMatrixRows.length} kontrol satırı) | Açık Eksik/Revizyon: ${totalOpenIssues} | Seçili Ekip: ${totalPeople} kişi (${filteredGroups.length} imalat grubu) | Metraj: ${m2WithWaste.toFixed(1)} m² · ${m3WithWaste.toFixed(2)} m³ · ${tonWithWaste.toFixed(3)} ton`,
    '',
    'GÜNLÜK İMALAT VE EKİPLER:',
    ...filteredGroups.map((g) => {
      const act =
        g.activeTasks.map((t) => `${t.isChiefNote ? '[ŞEF] ' : ''}${t.text}`).join('; ') ||
        'Aktif madde yok';
      const done =
        g.completedTasks
          .map((t) => `${t.isChiefNote ? '[ŞEF] ' : ''}${t.text} (${t.completedAt})`)
          .join('; ') || 'Yok';
      return `- [${SITE_MAP[g.site].label}] ${g.tradeName} (${g.headcount} kişi) | Devam: ${act} | Tamamlanan: ${done}${g.fieldNote ? ` | Saha Notu: ${g.fieldNote}` : ''}`;
    }),
    '',
    `${siteLabel} İŞ TAKİBİ AÇIK EKSİKLER (${totalOpenIssues} adet):`,
    ...(openIssueDetails.length > 0 ? openIssueDetails.slice(0, 30) : ['- Şu an işaretlenmiş Eksik / Revizyon bulunmuyor.']),
    '',
    'AÇIK VE ACİL ŞANTİYE NOTLARI:',
    ...filteredNotes.slice(0, 15).map(
      (n) =>
        `- [${n.category}${n.pinned ? ' · SABİT' : ''}] [${SITE_MAP[n.site].label}] (${n.date}) ${n.title}: ${n.body}`
    ),
    '',
    'İŞ PROGRAMI & İSKAN HEDEFLERİ:',
    ...(state.scheduleItems || [])
      .filter((item) => activeSite === 'all' || item.site === activeSite)
      .slice(0, 15)
      .map(
        (item) =>
          `- [${SITE_MAP[item.site].label}] ${item.phase} · ${item.title} (${item.startDate} → ${item.endDate}, ${item.status} %${item.progress})`
      ),
  ];

  return lines.join('\n');
}
