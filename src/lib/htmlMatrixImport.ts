import { MATRIX_COLUMNS, MatrixCheckKey, MatrixRow, MatrixStatus } from './types';

function normalizeStatus(raw: string): MatrixStatus | null {
  const s = raw.trim().toLocaleLowerCase('tr-TR');
  if (!s) return null;
  if (s === 'uygun' || s === 'ok' || s === 'tamam' || s === 'yapıldı' || s === 'onay') {
    return 'Uygun';
  }
  if (s.includes('eksik') || s.includes('revizyon') || s.includes('sorun') || s.includes('hata')) {
    return 'Eksik / Revizyon';
  }
  if (s.includes('devam')) {
    return 'Devam Ediyor';
  }
  if (s.includes('bekle')) {
    return 'Beklemede';
  }
  return null;
}

function matchRowByText(rows: MatrixRow[], text: string): MatrixRow | undefined {
  const norm = text.trim().toLocaleLowerCase('tr-TR');
  if (!norm) return undefined;

  // Match KOL-1A..KOL-3B first
  for (const r of rows) {
    if (r.kind === 'kollektor') {
      const code = r.bbCode.toLocaleLowerCase('tr-TR');
      if (norm.includes(code)) return r;
    }
  }

  // Match explicit unit number "no 01", "no 12", etc.
  const noMatch = norm.match(/\bno\s*0?(\d{1,2})\b/);
  if (noMatch) {
    const num = parseInt(noMatch[1], 10);
    if (num >= 1 && num <= 36) {
      return rows.find((r) => r.id === `ofis-${String(num).padStart(2, '0')}`);
    }
  }

  // Match floor + BB code if both present
  const floorMatch = norm.match(/\b([1-3])\.\s*kat\b/);
  const bbMatch = norm.match(/\bbb-?(\d{1,2})\b/);
  if (floorMatch && bbMatch) {
    const floor = parseInt(floorMatch[1], 10);
    const bb = `BB-${parseInt(bbMatch[1], 10)}`;
    return rows.find((r) => r.floorNumber === floor && r.bbCode === bb);
  }

  return undefined;
}

function tryExtractJsonArrays(scriptText: string): unknown[] {
  const results: unknown[] = [];

  // Look for matrixRows: [...] or standalone JSON arrays containing "bbCode" or "elektrikSivaAlti"
  const markers = ['"matrixRows"', 'matrixRows', '"ofis-01"', 'ofis-01'];
  for (const marker of markers) {
    let searchFrom = 0;
    while (searchFrom < scriptText.length) {
      const idx = scriptText.indexOf(marker, searchFrom);
      if (idx < 0) break;
      searchFrom = idx + marker.length;

      // Find nearest '[' around or before/after marker
      let openIdx = scriptText.indexOf('[', idx);
      if (marker.includes('ofis-01')) {
        openIdx = scriptText.lastIndexOf('[', idx);
      }
      if (openIdx < 0 || openIdx - idx > 2000) continue;

      let depth = 0;
      let inStr: string | null = null;
      let escaped = false;
      let endIdx = -1;
      for (let i = openIdx; i < scriptText.length && i < openIdx + 250000; i++) {
        const ch = scriptText[i];
        if (inStr) {
          if (escaped) {
            escaped = false;
          } else if (ch === '\\') {
            escaped = true;
          } else if (ch === inStr) {
            inStr = null;
          }
          continue;
        }
        if (ch === '"' || ch === "'") {
          inStr = ch;
        } else if (ch === '[') {
          depth++;
        } else if (ch === ']') {
          depth--;
          if (depth === 0) {
            endIdx = i;
            break;
          }
        }
      }

      if (endIdx > openIdx) {
        const rawSlice = scriptText.slice(openIdx, endIdx + 1);
        try {
          const parsed = JSON.parse(rawSlice);
          if (Array.isArray(parsed)) results.push(parsed);
        } catch {
          // ignore non-strict JSON slices
        }
      }
    }
  }

  return results;
}

export function importMatrixRowsFromHtml(
  htmlContent: string,
  currentRows: MatrixRow[]
): { nextRows: MatrixRow[]; updatedCount: number } {
  const nowIso = new Date().toISOString();
  const nextRows = currentRows.map((r) => ({
    ...r,
    checks: { ...r.checks },
    photos: [...r.photos],
  }));
  const updatedIds = new Set<string>();

  const parser = new DOMParser();
  const doc = parser.parseFromString(htmlContent, 'text/html');

  // 1) Parse <script> embedded JSON state if available
  const scripts = Array.from(doc.querySelectorAll('script'));
  for (const sc of scripts) {
    const text = sc.textContent || '';
    if (!text.trim()) continue;

    // Direct JSON script tag
    if (sc.type === 'application/json') {
      try {
        const obj = JSON.parse(text) as Record<string, unknown>;
        const arr = Array.isArray(obj)
          ? obj
          : Array.isArray(obj.matrixRows)
            ? obj.matrixRows
            : null;
        if (arr) {
          for (const item of arr) {
            if (!item || typeof item !== 'object') continue;
            const rec = item as Record<string, unknown>;
            const target =
              nextRows.find((r) => r.id === rec.id) ||
              matchRowByText(
                nextRows,
                `${String(rec.floorLabel || '')} ${String(rec.unitLabel || '')} ${String(rec.bbCode || '')}`
              );
            if (!target) continue;

            if (typeof rec.criticalNote === 'string' && rec.criticalNote.trim()) {
              target.criticalNote = rec.criticalNote.trim();
            }
            if (typeof rec.fieldNote === 'string' && rec.fieldNote.trim()) {
              target.fieldNote = rec.fieldNote.trim();
            }
            if (rec.checks && typeof rec.checks === 'object') {
              const checksObj = rec.checks as Record<string, unknown>;
              for (const col of MATRIX_COLUMNS) {
                const st = typeof checksObj[col.key] === 'string' ? normalizeStatus(checksObj[col.key] as string) : null;
                if (st) target.checks[col.key] = st;
              }
            }
            target.updatedAt = nowIso;
            updatedIds.add(target.id);
          }
        }
      } catch {
        // ignore invalid json
      }
    }

    const arrays = tryExtractJsonArrays(text);
    for (const arr of arrays) {
      if (!Array.isArray(arr)) continue;
      for (const item of arr) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const target =
          nextRows.find((r) => r.id === rec.id) ||
          matchRowByText(
            nextRows,
            `${String(rec.floorLabel || '')} ${String(rec.unitLabel || '')} ${String(rec.bbCode || '')}`
          );
        if (!target) continue;

        let touched = false;
        if (typeof rec.criticalNote === 'string' && rec.criticalNote.trim()) {
          target.criticalNote = rec.criticalNote.trim();
          touched = true;
        }
        if (typeof rec.fieldNote === 'string' && rec.fieldNote.trim()) {
          target.fieldNote = rec.fieldNote.trim();
          touched = true;
        }
        if (rec.checks && typeof rec.checks === 'object') {
          const checksObj = rec.checks as Record<string, unknown>;
          for (const col of MATRIX_COLUMNS) {
            const st = typeof checksObj[col.key] === 'string' ? normalizeStatus(checksObj[col.key] as string) : null;
            if (st) {
              target.checks[col.key] = st;
              touched = true;
            }
          }
        }
        if (touched) {
          target.updatedAt = nowIso;
          updatedIds.add(target.id);
        }
      }
    }
  }

  // 2) Parse DOM table rows (<tr>) if table markup contains matrix statuses & notes
  const trs = Array.from(doc.querySelectorAll('table tr'));
  for (const tr of trs) {
    const rowText = tr.textContent || '';
    const target = matchRowByText(nextRows, rowText);
    if (!target) continue;

    let touched = false;
    const selects = Array.from(tr.querySelectorAll('select'));
    if (selects.length >= MATRIX_COLUMNS.length) {
      MATRIX_COLUMNS.forEach((col: { key: MatrixCheckKey }, idx) => {
        const sel = selects[idx];
        const selectedOpt =
          sel.querySelector<HTMLOptionElement>('option[selected]') ||
          sel.options[sel.selectedIndex] ||
          sel.options[0];
        const st = selectedOpt ? normalizeStatus(selectedOpt.value || selectedOpt.textContent || '') : null;
        if (st) {
          target.checks[col.key] = st;
          touched = true;
        }
      });
    }

    const inputs = Array.from(tr.querySelectorAll('input[type="text"], input:not([type]), textarea'));
    for (const inp of inputs) {
      const val = (inp.getAttribute('value') || (inp as HTMLInputElement).value || inp.textContent || '').trim();
      if (!val) continue;
      const aria = `${inp.getAttribute('aria-label') || ''} ${inp.getAttribute('placeholder') || ''}`.toLocaleLowerCase('tr-TR');
      if (aria.includes('kritik')) {
        target.criticalNote = val;
        touched = true;
      } else if (aria.includes('saha') || aria.includes('not')) {
        target.fieldNote = val;
        touched = true;
      }
    }

    if (touched) {
      target.updatedAt = nowIso;
      updatedIds.add(target.id);
    }
  }

  return {
    nextRows,
    updatedCount: updatedIds.size,
  };
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const cells: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      cells.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cells.push(current.trim());
  return cells;
}

function normalizeCsvCheckStatus(raw: string): MatrixStatus | null {
  const s = raw.trim().toLocaleLowerCase('tr-TR');
  if (s === 'ok' || s === 'uygun' || s === 'tamam' || s === 'yapıldı') return 'Uygun';
  if (s === '-' || s === 'beklemede' || s === '') return 'Beklemede';
  if (s.includes('eksik') || s.includes('revizyon')) return 'Eksik / Revizyon';
  if (s.includes('devam')) return 'Devam Ediyor';
  return null;
}

function matchCsvTargetRow(rows: MatrixRow[], katNo: string, bb: string): MatrixRow | undefined {
  const katNorm = katNo.trim().toLocaleLowerCase('tr-TR');
  const bbNorm = bb.trim().toLocaleLowerCase('tr-TR');

  const noMatch = katNorm.match(/\bno\s*:?\s*0?(\d{1,2})\b/);
  if (noMatch) {
    const num = parseInt(noMatch[1], 10);
    if (num >= 1 && num <= 36) {
      return rows.find((r) => r.id === `ofis-${String(num).padStart(2, '0')}`);
    }
  }

  const floorMatch = katNorm.match(/\b([1-3])\.\s*kat\b/);
  if (floorMatch && (katNorm.includes('kol-a') || bbNorm === 'kol-a')) {
    return rows.find((r) => r.id === `kol-kol-${floorMatch[1]}a`);
  }
  if (floorMatch && (katNorm.includes('kol-b') || bbNorm === 'kol-b')) {
    return rows.find((r) => r.id === `kol-kol-${floorMatch[1]}b`);
  }

  return matchRowByText(rows, `${katNo} ${bb}`);
}

export function importMatrixRowsFromCsv(
  csvContent: string,
  currentRows: MatrixRow[]
): { nextRows: MatrixRow[]; updatedCount: number } {
  const cleaned = csvContent.replace(/^\uFEFF/, '');
  const lines = cleaned.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return { nextRows: currentRows, updatedCount: 0 };
  }

  const delimiter = lines[0].includes(';') ? ';' : ',';
  const nowIso = new Date().toISOString();
  const nextRows = currentRows.map((r) => ({
    ...r,
    checks: { ...r.checks },
    photos: [...r.photos],
  }));
  const updatedIds = new Set<string>();

  const headerLower = lines[0].toLocaleLowerCase('tr-TR');
  const isLegacySevenCol = headerLower.includes('epdm');
  const hasKritikCol = headerLower.includes('kritik');

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delimiter);
    if (cols.length < 7) continue;

    const target = matchCsvTargetRow(
      nextRows,
      hasKritikCol ? `${cols[0] || ''} ${cols[1] || ''}` : cols[0] || '',
      hasKritikCol ? cols[2] || '' : cols[1] || ''
    );
    if (!target) continue;

    if (isLegacySevenCol && cols.length >= 9) {
      // Legacy 7-check CSV: col 3=barTest, col 4=giderKorleme, col 5=kotWc
      const legacyMap: Array<{ key: MatrixCheckKey; colIdx: number }> = [
        { key: 'barTest', colIdx: 3 },
        { key: 'giderKorleme', colIdx: 4 },
        { key: 'kotWc', colIdx: 5 },
      ];
      for (const item of legacyMap) {
        const val = normalizeCsvCheckStatus(cols[item.colIdx] || '');
        if (val) target.checks[item.key] = val;
      }
      const noteIdx = cols.length >= 11 ? 10 : cols.length - 1;
      if (noteIdx >= 9) target.fieldNote = (cols[noteIdx] || '').trim();
    } else if (hasKritikCol && cols.length >= 9) {
      // Exported format: Kat, No/Birim, BB Kodu, Kritik Not, 5 Checks (4..8), %, Saha Notu (10)
      if ((cols[3] || '').trim()) target.criticalNote = cols[3].trim();
      MATRIX_COLUMNS.forEach((col, idx) => {
        const val = normalizeCsvCheckStatus(cols[4 + idx] || '');
        if (val) target.checks[col.key] = val;
      });
      if (cols.length >= 11) target.fieldNote = (cols[10] || '').trim();
    } else {
      // Compact 5-check CSV: Kat/No, BB, 5 Checks (2..6), %, Saha Notu (8)
      MATRIX_COLUMNS.forEach((col, idx) => {
        const val = normalizeCsvCheckStatus(cols[2 + idx] || '');
        if (val) target.checks[col.key] = val;
      });
      if (cols.length >= 9) target.fieldNote = (cols[8] || '').trim();
    }

    target.updatedAt = nowIso;
    updatedIds.add(target.id);
  }

  return {
    nextRows,
    updatedCount: updatedIds.size,
  };
}

export function importMatrixRowsFromFile(
  fileName: string,
  content: string,
  currentRows: MatrixRow[]
): { nextRows: MatrixRow[]; updatedCount: number } {
  if (fileName.toLocaleLowerCase('tr-TR').endsWith('.csv')) {
    return importMatrixRowsFromCsv(content, currentRows);
  }
  return importMatrixRowsFromHtml(content, currentRows);
}
