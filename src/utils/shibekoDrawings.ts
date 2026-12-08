/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Векторные технические чертежи по методическому пособию А. С. Шибеко (БНТУ, 2018)
 * и ГОСТ 2.306 для отчета (HTML/PDF), галереи чертежей и экспорта в Microsoft Word (.docx):
 *  - Рис. 2.1: Конструкция наружной стены (С1–С30, по рис. 1.1 Шибеко)
 *  - Рис. 3.1: Конструкция покрытия / чердачного перекрытия с многопустотной плитой (П1–П30, по рис. 1.2)
 *  - Рис. 3.2: Схема приведения круглых пустот многопустотной плиты к эквивалентному квадрату
 *  - Рис. 4.1: Конструктивная схема оконного блока (О1–О44, Вариант I / II по рис. 6.1–6.2 Шибеко)
 *  - Рис. 4.2: Расчетная схема здания для определения воздухопроницаемости окон (по рис. 6.4 Шибеко)
 *  - Рис. 5.1: Конструкция перекрытия над техническим подпольем (ПТП1–ПТП20, по рис. 1.3)
 *  - Рис. 5.2: Приведенный план подвала L × B, цоколь и 4 зоны пола по грунту (СП 2.04.01 Прил. К.1)
 *  - Графики тепловлажностного режима t(x), E(x), e(x) для стены, покрытия и ПТП
 */

import { FullCourseworkCalculation } from '../logic/calculations';

function esc(text: string | number): string {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtComma(val: number, digits = 2): string {
  return Number.isFinite(val) ? val.toFixed(digits).replace('.', ',') : '—';
}

function fmtMm(thicknessMeters: number): string {
  const mm = thicknessMeters * 1000;
  if (mm < 10) return fmtComma(mm, 1);
  return String(Math.round(mm));
}

/**
 * Разводит упорядоченные или произвольные 1D-координаты (подписи слоев/размеров)
 * с гарантированным минимальным шагом minGap внутри [minBound, maxBound].
 */
function resolve1DPositions(
  targets: number[],
  minGap: number,
  minBound: number,
  maxBound: number
): number[] {
  if (targets.length === 0) return [];
  const indexed = targets.map((v, i) => ({ v, i })).sort((a, b) => a.v - b.v);
  const pos = indexed.map((it) => Math.max(minBound, Math.min(maxBound, it.v)));

  for (let pass = 0; pass < 8; pass++) {
    for (let k = 1; k < pos.length; k++) {
      const diff = pos[k] - pos[k - 1];
      if (diff < minGap) {
        const push = (minGap - diff) / 2;
        pos[k - 1] -= push;
        pos[k] += push;
      }
    }
    // Прижать к границам с сохранением зазоров
    if (pos[0] < minBound) {
      pos[0] = minBound;
      for (let k = 1; k < pos.length; k++) {
        if (pos[k] - pos[k - 1] < minGap) pos[k] = pos[k - 1] + minGap;
      }
    }
    const last = pos.length - 1;
    if (pos[last] > maxBound) {
      pos[last] = maxBound;
      for (let k = last - 1; k >= 0; k--) {
        if (pos[k + 1] - pos[k] < minGap) pos[k] = pos[k + 1] - minGap;
      }
    }
  }

  const out = new Array<number>(targets.length);
  indexed.forEach((it, k) => {
    out[it.i] = pos[k];
  });
  return out;
}

/**
 * Аккуратный перенос длинной строки по словам без грубой обрезки.
 */
function wrapTextLines(text: string, maxChars: number, maxLines = 2): string[] {
  const clean = text.trim().replace(/\s+/g, ' ');
  if (clean.length <= maxChars) return [clean];
  const words = clean.split(' ');
  const lines: string[] = [];
  let cur = '';

  for (const w of words) {
    const cand = cur ? `${cur} ${w}` : w;
    if (cand.length <= maxChars) {
      cur = cand;
    } else {
      if (cur) lines.push(cur);
      cur = w;
      if (lines.length === maxLines - 1) break;
    }
  }
  // Дописываем остаток, если вышли по maxLines
  const consumedCount = lines.reduce((acc, ln) => acc + ln.split(' ').length, 0);
  const rest = words.slice(consumedCount).join(' ');
  if (rest) {
    if (rest.length > maxChars) {
      lines.push(`${rest.slice(0, Math.max(4, maxChars - 1)).trimEnd()}…`);
    } else {
      lines.push(rest);
    }
  } else if (cur && lines.length < maxLines) {
    lines.push(cur);
  }
  return lines.length > 0 ? lines : [clean.slice(0, maxChars)];
}

function classifyMaterialHatch(name: string, isVaporBarrier?: boolean, isInsulation?: boolean): string {
  if (isVaporBarrier) return 'url(#hatch-vb)';
  const low = name.toLowerCase();
  if (
    isInsulation ||
    low.includes('утепл') ||
    low.includes('минерал') ||
    low.includes('пенополист') ||
    low.includes('пенополиурет') ||
    low.includes('минват') ||
    low.includes('вата') ||
    low.includes('экструд')
  ) {
    return 'url(#hatch-insulation)';
  }
  if (low.includes('плитк') || low.includes('керам')) {
    return 'url(#hatch-tile)';
  }
  if (
    low.includes('кирпич') ||
    low.includes('кладк') ||
    low.includes('камн') ||
    low.includes('блок') ||
    low.includes('газосил')
  ) {
    return 'url(#hatch-brick)';
  }
  if (low.includes('железобетон') || low.includes('ж/б') || low.includes('бетон') || low.includes('панел')) {
    return 'url(#hatch-concrete)';
  }
  if (
    low.includes('дерев') ||
    low.includes('елов') ||
    low.includes('сосн') ||
    low.includes('доск') ||
    low.includes('лаг') ||
    low.includes('паркет') ||
    low.includes('двп')
  ) {
    return 'url(#hatch-wood)';
  }
  if (
    low.includes('рубероид') ||
    low.includes('гидроизол') ||
    low.includes('битум') ||
    low.includes('кров') ||
    low.includes('линолеум')
  ) {
    return 'url(#hatch-roofing)';
  }
  return 'url(#hatch-plaster)';
}

const FONT_SERIF = `'Times New Roman', 'Liberation Serif', Georgia, serif`;

const SHARED_HATCH_DEFS = `
  <style>
    text.halo { paint-order: stroke; stroke: #ffffff; stroke-width: 3.6px; stroke-linejoin: round; stroke-linecap: round; }
    text.halo-sm { paint-order: stroke; stroke: #ffffff; stroke-width: 2.8px; stroke-linejoin: round; stroke-linecap: round; }
  </style>
  <defs>
    <pattern id="hatch-concrete" width="12" height="12" patternUnits="userSpaceOnUse">
      <rect width="12" height="12" fill="#f8fafc" />
      <path d="M0,12 L12,0 M-3,3 L3,-3 M9,15 L15,9" stroke="#475569" stroke-width="0.65" />
      <circle cx="3.2" cy="3.2" r="0.65" fill="#475569" />
      <circle cx="9.2" cy="8.2" r="0.6" fill="#64748b" />
    </pattern>
    <pattern id="hatch-brick" width="14" height="14" patternUnits="userSpaceOnUse">
      <rect width="14" height="14" fill="#fffaf5" />
      <path d="M0,14 L14,0 M-3,3 L3,-3 M11,17 L17,11" stroke="#475569" stroke-width="0.65" />
      <path d="M0,7 L7,0 M7,14 L14,7" stroke="#94a3b8" stroke-width="0.45" stroke-dasharray="2.2 2" />
    </pattern>
    <pattern id="hatch-insulation" width="14" height="14" patternUnits="userSpaceOnUse">
      <rect width="14" height="14" fill="#fefce8" />
      <path d="M0,0 L14,14 M14,0 L0,14" stroke="#64748b" stroke-width="0.6" />
    </pattern>
    <pattern id="hatch-wood" width="16" height="9" patternUnits="userSpaceOnUse">
      <rect width="16" height="9" fill="#fdf6ec" />
      <path d="M0,4.5 Q4,1.5 8,4.5 T16,4.5" fill="none" stroke="#64748b" stroke-width="0.6" />
      <path d="M0,8.5 L16,8.5" stroke="#94a3b8" stroke-width="0.4" />
    </pattern>
    <pattern id="hatch-plaster" width="9" height="9" patternUnits="userSpaceOnUse">
      <rect width="9" height="9" fill="#f8fafc" />
      <circle cx="2.2" cy="2.2" r="0.6" fill="#64748b" />
      <circle cx="6.8" cy="5.5" r="0.6" fill="#64748b" />
      <circle cx="3.5" cy="7.6" r="0.45" fill="#94a3b8" />
    </pattern>
    <pattern id="hatch-tile" width="10" height="8" patternUnits="userSpaceOnUse">
      <rect width="10" height="8" fill="#e0f2fe" />
      <path d="M0,4 L10,4 M5,0 L5,4 M0,4 L0,8 M10,4 L10,8" stroke="#0369a1" stroke-width="0.55" />
    </pattern>
    <pattern id="hatch-roofing" width="8" height="6" patternUnits="userSpaceOnUse">
      <rect width="8" height="6" fill="#334155" />
      <path d="M0,3 L8,3" stroke="#cbd5e1" stroke-width="0.6" />
    </pattern>
    <pattern id="hatch-vb" width="6" height="6" patternUnits="userSpaceOnUse">
      <rect width="6" height="6" fill="#0f172a" />
      <path d="M0,3 L6,3" stroke="#38bdf8" stroke-width="0.65" />
    </pattern>
    <pattern id="hatch-soil" width="14" height="14" patternUnits="userSpaceOnUse">
      <rect width="14" height="14" fill="#f1f5f9" />
      <path d="M0,14 L14,0 M0,7 L7,0 M7,14 L14,7" stroke="#64748b" stroke-width="0.55" />
    </pattern>
    <marker id="arrow-black" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
      <path d="M 0 1 L 10 5 L 0 9 z" fill="#0f172a" />
    </marker>
  </defs>
`;

function dimTick(x: number, y: number): string {
  return `<line x1="${(x - 3.8).toFixed(1)}" y1="${(y + 3.8).toFixed(1)}" x2="${(x + 3.8).toFixed(1)}" y2="${(y - 3.8).toFixed(1)}" stroke="#0f172a" stroke-width="1.25" />`;
}

/**
 * Рис. 2.1 — Конструкция наружной стены (по рис. 1.1 Шибеко)
 */
export function generateWallDrawingSvg(calc: FullCourseworkCalculation): string {
  const { wall, internalConditions } = calc;
  const W = 780;
  const startX = 118;
  const maxDrawW = 352;
  const topY = 82;
  const wallH = 166;

  // Визуальные ширины слоев (тонкие слои и ПИ видны отчетливо, толстые пропорциональны)
  const rawWidths = wall.layers.map((l) => {
    if (l.isVaporBarrier) return 8;
    const mm = l.thickness * 1000;
    return Math.max(20, Math.min(130, mm * 0.48));
  });
  const sumRaw = rawWidths.reduce((a, b) => a + b, 0) || 1;
  const scale = maxDrawW / sumRaw;
  const widths = rawWidths.map((w) => Math.max(7, w * scale));

  // Предварительно вычисляем центры слоёв для бесколлизионного размещения полок и размеров
  const bounds: Array<{ x0: number; x1: number; cx: number; w: number }> = [];
  let acc = startX;
  widths.forEach((w) => {
    bounds.push({ x0: acc, x1: acc + w, cx: acc + w / 2, w });
    acc += w;
  });
  const totalX = acc;

  const calloutLabelXs = resolve1DPositions(
    bounds.map((b) => b.cx),
    26,
    startX - 10,
    totalX + 14
  );
  const dimLabelXs = resolve1DPositions(
    bounds.map((b) => b.cx),
    24,
    startX - 8,
    totalX + 12
  );

  const rects: string[] = [];
  const dims: string[] = [];
  const callouts: string[] = [];
  const legendBlocks: Array<{ num: string; lines: string[] }> = [];

  const dimLineY = topY + wallH + 28;
  const totalDimY = topY + wallH + 58;

  wall.layers.forEach((l, idx) => {
    const { x0, x1, cx, w } = bounds[idx];
    const isIns = l.name.toLowerCase().includes('утепл') || (!l.isVaporBarrier && l.lambda <= 0.08);
    const fill = classifyMaterialHatch(l.materialName || l.name, l.isVaporBarrier, isIns);

    rects.push(
      `<rect x="${x0.toFixed(1)}" y="${topY}" width="${w.toFixed(1)}" height="${wallH}" fill="${fill}" stroke="#0f172a" stroke-width="1.4" />`
    );

    // Размерная линия снизу (δ_i, мм)
    dims.push(
      `<line x1="${x0.toFixed(1)}" y1="${topY + wallH}" x2="${x0.toFixed(1)}" y2="${dimLineY + 8}" stroke="#0f172a" stroke-width="0.8" />`
    );
    dims.push(dimTick(x0, dimLineY));
    if (idx === wall.layers.length - 1) {
      dims.push(
        `<line x1="${x1.toFixed(1)}" y1="${topY + wallH}" x2="${x1.toFixed(1)}" y2="${dimLineY + 8}" stroke="#0f172a" stroke-width="0.8" />`
      );
      dims.push(dimTick(x1, dimLineY));
    }

    const mmText = fmtMm(l.thickness);
    const lx = dimLabelXs[idx];
    const isStaggered = Math.abs(lx - cx) > 3 || w < 22;
    const labelY = isStaggered && idx % 2 === 1 ? dimLineY + 15 : dimLineY - 6;
    if (Math.abs(lx - cx) > 6) {
      dims.push(
        `<line x1="${cx.toFixed(1)}" y1="${dimLineY}" x2="${lx.toFixed(1)}" y2="${(labelY + (labelY > dimLineY ? -9 : 3)).toFixed(1)}" stroke="#64748b" stroke-width="0.6" />`
      );
    }
    dims.push(
      `<text class="halo-sm" x="${lx.toFixed(1)}" y="${labelY}" text-anchor="middle" font-size="11" font-family="${FONT_SERIF}" fill="#0f172a">${esc(mmText)}</text>`
    );

    // Полка-выноска номера слоя сверху с разведением по X и ярусам
    const dotY = topY + 22 + (idx % 3) * 14;
    const shelfY = topY - (idx % 2 === 0 ? 20 : 38);
    const sx = calloutLabelXs[idx];
    const numLabel = l.isVaporBarrier ? 'ПИ' : String(idx + 1);
    callouts.push(`
      <circle cx="${cx.toFixed(1)}" cy="${dotY}" r="2.8" fill="#0f172a" stroke="#ffffff" stroke-width="1" />
      <polyline points="${cx.toFixed(1)},${dotY} ${cx.toFixed(1)},${(shelfY + 7).toFixed(1)} ${sx.toFixed(1)},${shelfY} ${(sx + 13).toFixed(1)},${shelfY}" fill="none" stroke="#0f172a" stroke-width="0.95" />
      <text class="halo-sm" x="${(sx + 6.5).toFixed(1)}" y="${shelfY - 3.5}" text-anchor="middle" font-size="11.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">${esc(numLabel)}</text>
    `);

    const fullMat = `${l.materialName || l.name} (${mmText} мм)`;
    legendBlocks.push({
      num: numLabel,
      lines: wrapTextLines(fullMat, 33, 2),
    });
  });

  const totalThicknessMm = Math.round(wall.layers.reduce((a, l) => a + l.thickness, 0) * 1000);

  // Экспликация справа в аккуратной светлой рамке
  const legendBoxX = totalX + 24;
  const legendBoxW = W - legendBoxX - 16;
  let legY = topY + 18;
  const legendSvgParts: string[] = [];
  legendBlocks.forEach((blk) => {
    blk.lines.forEach((line, li) => {
      const prefix = li === 0 ? `${blk.num} – ` : '     ';
      legendSvgParts.push(
        `<text x="${legendBoxX + 10}" y="${legY}" font-size="10.8" font-family="${FONT_SERIF}" fill="#0f172a">${li === 0 ? `<tspan font-weight="bold">${esc(blk.num)}</tspan> – ${esc(line)}` : esc(`${prefix}${line}`)}</text>`
      );
      legY += 14.5;
    });
    legY += 3.5;
  });
  const legendBoxH = Math.max(wallH, legY - (topY - 8) + 6);
  const H = Math.max(338, totalDimY + 26, topY - 8 + legendBoxH + 22);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  ${SHARED_HATCH_DEFS}
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />
  <rect x="6" y="6" width="${W - 12}" height="${H - 12}" fill="none" stroke="#cbd5e1" stroke-width="0.9" />
  <text x="18" y="26" font-size="13" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Схема конструкции наружной стены ${esc(wall.construction.id)} (схема «${esc(wall.construction.type)}», по рис. 1.1 Шибеко)</text>

  <!-- Внутренняя сторона -->
  <text x="${startX - 56}" y="${topY + 34}" text-anchor="middle" font-size="12" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Внутри</text>
  <text x="${startX - 56}" y="${topY + 52}" text-anchor="middle" font-size="11" font-family="${FONT_SERIF}" fill="#0f172a">tв = ${esc(fmtComma(internalConditions.t_v, 1))} °C</text>
  <text x="${startX - 56}" y="${topY + 69}" text-anchor="middle" font-size="10.8" font-family="${FONT_SERIF}" fill="#334155">φв = ${esc(internalConditions.phi_v)}%</text>
  <text x="${startX - 56}" y="${topY + 86}" text-anchor="middle" font-size="10.8" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">αв = ${esc(fmtComma(wall.alpha_v, 1))}</text>

  <!-- Стрелка теплового потока q -->
  <line x1="${startX - 88}" y1="${topY + 124}" x2="${startX - 18}" y2="${topY + 124}" stroke="#0f172a" stroke-width="1.6" marker-end="url(#arrow-black)" />
  <text x="${startX - 54}" y="${topY + 116}" text-anchor="middle" font-size="12.5" font-style="italic" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">q</text>

  <!-- Слои стены -->
  ${rects.join('\n  ')}
  <path d="M${startX - 10},${topY} L${totalX + 10},${topY} M${startX - 10},${topY + wallH} L${totalX + 10},${topY + wallH}" stroke="#0f172a" stroke-width="1.1" />
  ${callouts.join('\n  ')}

  <!-- Размерная цепь слоев -->
  <line x1="${startX - 8}" y1="${dimLineY}" x2="${totalX + 8}" y2="${dimLineY}" stroke="#0f172a" stroke-width="1" />
  ${dims.join('\n  ')}

  <!-- Общая толщина стены -->
  <line x1="${startX}" y1="${dimLineY + 8}" x2="${startX}" y2="${totalDimY + 7}" stroke="#0f172a" stroke-width="0.8" />
  <line x1="${totalX}" y1="${dimLineY + 8}" x2="${totalX}" y2="${totalDimY + 7}" stroke="#0f172a" stroke-width="0.8" />
  <line x1="${startX - 8}" y1="${totalDimY}" x2="${totalX + 8}" y2="${totalDimY}" stroke="#0f172a" stroke-width="1.05" />
  ${dimTick(startX, totalDimY)}
  ${dimTick(totalX, totalDimY)}
  <text class="halo-sm" x="${((startX + totalX) / 2).toFixed(1)}" y="${totalDimY - 5}" text-anchor="middle" font-size="12" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Σδ = ${totalThicknessMm} мм</text>

  <!-- Наружный воздух и карточка экспликации справа -->
  <text x="${legendBoxX}" y="${topY - 24}" font-size="11.2" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Снаружи: tн = ${esc(fmtComma(wall.design_t_out, 1))} °C, αн = ${esc(fmtComma(wall.alpha_n, 1))}</text>
  <rect x="${legendBoxX}" y="${topY - 12}" width="${legendBoxW}" height="${legendBoxH}" rx="4" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.9" />
  <text x="${legendBoxX + 10}" y="${topY + 3}" font-size="11" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Экспликация слоёв:</text>
  <line x1="${legendBoxX + 8}" y1="${topY + 7}" x2="${legendBoxX + legendBoxW - 8}" y2="${topY + 7}" stroke="#cbd5e1" stroke-width="0.7" />
  ${legendSvgParts.join('\n  ')}
</svg>`;
}

/**
 * Рис. 3.1 — Конструкция покрытия / чердачного перекрытия с многопустотной плитой (по рис. 1.2 Шибеко)
 */
export function generateRoofDrawingSvg(calc: FullCourseworkCalculation): string {
  const { roof } = calc;
  const W = 780;
  const x0 = 96;
  const drawW = 330;

  // Строим слои снизу (изнутри помещения) вверх (наружу)
  const layerHeights = roof.layers.map((l) => {
    if (l.isHollowSlab) return 72;
    if (l.isVaporBarrier) return 7;
    const mm = l.thickness * 1000;
    return Math.max(16, Math.min(54, mm * 0.34));
  });
  const totalStackH = layerHeights.reduce((a, b) => a + b, 0);
  const topY = 66;
  const baseBottomY = topY + totalStackH;

  // Вычисляем геометрии слоев (снизу вверх)
  const rectsMeta: Array<{ yTop: number; yBot: number; cy: number; h: number }> = [];
  let curBot = baseBottomY;
  layerHeights.forEach((h) => {
    const yTop = curBot - h;
    rectsMeta.push({ yTop, yBot: curBot, cy: yTop + h / 2, h });
    curBot = yTop;
  });

  // Бесколлизионные вертикальные позиции для подписей номеров (слева) и толщин (справа)
  const leftLabelYs = resolve1DPositions(
    rectsMeta.map((m) => m.cy),
    15,
    topY - 6,
    baseBottomY + 6
  );
  const rightLabelYs = resolve1DPositions(
    rectsMeta.map((m) => m.cy),
    14.5,
    topY - 6,
    baseBottomY + 6
  );

  const shapes: string[] = [];
  const dims: string[] = [];
  const legendBlocks: Array<{ num: string; lines: string[] }> = [];
  const dimX = x0 + drawW + 24;

  roof.layers.forEach((l, idx) => {
    const { yTop, yBot, cy, h } = rectsMeta[idx];
    const isIns = !l.isHollowSlab && !l.isVaporBarrier && (l.name.toLowerCase().includes('утепл') || l.lambda <= 0.08);
    const fill = l.isHollowSlab
      ? 'url(#hatch-concrete)'
      : classifyMaterialHatch(l.materialName || l.name, l.isVaporBarrier, isIns);

    shapes.push(
      `<rect x="${x0}" y="${yTop.toFixed(1)}" width="${drawW}" height="${h.toFixed(1)}" fill="${fill}" stroke="#0f172a" stroke-width="1.4" />`
    );

    // Если это многопустотная ж/б плита — рисуем круглые пустоты
    if (l.isHollowSlab) {
      const voidCount = 4;
      const pitchPx = drawW / voidCount;
      const rPx = Math.min(h * 0.35, pitchPx * 0.34);
      for (let k = 0; k < voidCount; k++) {
        const vcx = x0 + pitchPx * (k + 0.5);
        shapes.push(
          `<circle cx="${vcx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${rPx.toFixed(1)}" fill="#ffffff" stroke="#0f172a" stroke-width="1.5" />`
        );
        shapes.push(
          `<line x1="${(vcx - rPx - 5).toFixed(1)}" y1="${cy.toFixed(1)}" x2="${(vcx + rPx + 5).toFixed(1)}" y2="${cy.toFixed(1)}" stroke="#64748b" stroke-width="0.65" stroke-dasharray="6 2 1.5 2" />`
        );
        shapes.push(
          `<line x1="${vcx.toFixed(1)}" y1="${(cy - rPx - 5).toFixed(1)}" x2="${vcx.toFixed(1)}" y2="${(cy + rPx + 5).toFixed(1)}" stroke="#64748b" stroke-width="0.65" stroke-dasharray="6 2 1.5 2" />`
        );
      }
      // Размер шага пустот b и диаметра d
      const v1 = x0 + pitchPx * 0.5;
      const v2 = x0 + pitchPx * 1.5;
      const pDimY = baseBottomY + 24;
      shapes.push(`
        <line x1="${v1.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${v1.toFixed(1)}" y2="${pDimY + 6}" stroke="#0f172a" stroke-width="0.75" />
        <line x1="${v2.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${v2.toFixed(1)}" y2="${pDimY + 6}" stroke="#0f172a" stroke-width="0.75" />
        <line x1="${(v1 - 6).toFixed(1)}" y1="${pDimY}" x2="${(v2 + 6).toFixed(1)}" y2="${pDimY}" stroke="#0f172a" stroke-width="1" />
        ${dimTick(v1, pDimY)}
        ${dimTick(v2, pDimY)}
        <text class="halo-sm" x="${((v1 + v2) / 2 + 24).toFixed(1)}" y="${pDimY - 5}" text-anchor="middle" font-size="10.8" font-family="${FONT_SERIF}" fill="#0f172a">шаг ${roof.hollowCore.spacing} мм, Ø${roof.hollowCore.voidDiameter} мм</text>
      `);
    }

    // Размерная линия справа
    dims.push(
      `<line x1="${x0 + drawW}" y1="${yTop.toFixed(1)}" x2="${dimX + 7}" y2="${yTop.toFixed(1)}" stroke="#0f172a" stroke-width="0.75" />`
    );
    dims.push(dimTick(dimX, yTop));
    if (idx === 0) {
      dims.push(
        `<line x1="${x0 + drawW}" y1="${yBot.toFixed(1)}" x2="${dimX + 7}" y2="${yBot.toFixed(1)}" stroke="#0f172a" stroke-width="0.75" />`
      );
      dims.push(dimTick(dimX, yBot));
    }
    const mmText = fmtMm(l.thickness);
    const ry = rightLabelYs[idx];
    if (Math.abs(ry - cy) > 2.5) {
      dims.push(
        `<line x1="${dimX + 2}" y1="${cy.toFixed(1)}" x2="${dimX + 10}" y2="${ry.toFixed(1)}" stroke="#64748b" stroke-width="0.6" />`
      );
    }
    dims.push(
      `<text class="halo-sm" x="${dimX + 12}" y="${(ry + 3.8).toFixed(1)}" font-size="10.8" font-family="${FONT_SERIF}" fill="#0f172a">${esc(mmText)}</text>`
    );

    // Номер слоя слева с разведенной выноской
    const numLabel = l.isVaporBarrier ? 'ПИ' : String(idx + 1);
    const ly = leftLabelYs[idx];
    shapes.push(`
      <polyline points="${x0 - 30},${ly.toFixed(1)} ${x0 - 12},${ly.toFixed(1)} ${x0 + 9},${cy.toFixed(1)}" fill="none" stroke="#0f172a" stroke-width="0.95" />
      <circle cx="${x0 + 9}" cy="${cy.toFixed(1)}" r="2.5" fill="#0f172a" stroke="#ffffff" stroke-width="0.9" />
      <text class="halo-sm" x="${x0 - 35}" y="${(ly + 3.8).toFixed(1)}" text-anchor="end" font-size="11.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">${esc(numLabel)}</text>
    `);

    legendBlocks.push({
      num: numLabel,
      lines: wrapTextLines(`${l.materialName || l.name} (${mmText} мм)`, 33, 2),
    });
  });

  // Карточка экспликации справа
  const legendBoxX = dimX + 52;
  const legendBoxW = W - legendBoxX - 16;
  const legendBoxY = 50;
  let legY = legendBoxY + 32;
  const legendSvgParts: string[] = [];
  legendBlocks.forEach((blk) => {
    blk.lines.forEach((line, li) => {
      legendSvgParts.push(
        `<text x="${legendBoxX + 10}" y="${legY}" font-size="10.6" font-family="${FONT_SERIF}" fill="#0f172a">${li === 0 ? `<tspan font-weight="bold">${esc(blk.num)}</tspan> – ${esc(line)}` : esc(`     ${line}`)}</text>`
      );
      legY += 14.5;
    });
    legY += 3;
  });
  const statsY = legY + 6;
  const legendBoxH = Math.max(totalStackH + 16, statsY + 34 - legendBoxY);
  const H = Math.max(352, baseBottomY + 62, legendBoxY + legendBoxH + 22);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  ${SHARED_HATCH_DEFS}
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />
  <rect x="6" y="6" width="${W - 12}" height="${H - 12}" fill="none" stroke="#cbd5e1" stroke-width="0.9" />
  <text x="18" y="26" font-size="13" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Схема конструкции покрытия / перекрытия ${esc(roof.construction.id)} (h = ${roof.hollowCore.height} мм, d = ${roof.hollowCore.voidDiameter} мм, рис. 1.2 Шибеко)</text>

  <!-- Направление теплового потока вверх -->
  <line x1="30" y1="${baseBottomY - 8}" x2="30" y2="${topY + 8}" stroke="#0f172a" stroke-width="1.6" marker-end="url(#arrow-black)" />
  <text x="18" y="${((baseBottomY + topY) / 2 + 4).toFixed(1)}" font-size="12.5" font-style="italic" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">q</text>

  <!-- Подписи снаружи / внутри -->
  <text x="${x0 + drawW / 2}" y="${topY - 12}" text-anchor="middle" font-size="11.2" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Снаружи (tн = ${esc(fmtComma(roof.design_t_out, 1))} °C, αн = ${esc(fmtComma(roof.alpha_n, 1))})</text>
  <text x="${x0 + drawW / 2}" y="${baseBottomY + 46}" text-anchor="middle" font-size="11.2" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Внутри помещения (tв = ${esc(fmtComma(calc.internalConditions.t_v, 1))} °C, αв = ${esc(fmtComma(roof.alpha_v, 1))})</text>

  ${shapes.join('\n  ')}
  <line x1="${dimX}" y1="${topY - 7}" x2="${dimX}" y2="${baseBottomY + 7}" stroke="#0f172a" stroke-width="1" />
  ${dims.join('\n  ')}

  <!-- Карточка состава слоев -->
  <rect x="${legendBoxX}" y="${legendBoxY}" width="${legendBoxW}" height="${legendBoxH}" rx="4" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.9" />
  <text x="${legendBoxX + 10}" y="${legendBoxY + 16}" font-size="11" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Состав слоёв (снизу вверх):</text>
  <line x1="${legendBoxX + 8}" y1="${legendBoxY + 21}" x2="${legendBoxX + legendBoxW - 8}" y2="${legendBoxY + 21}" stroke="#cbd5e1" stroke-width="0.7" />
  ${legendSvgParts.join('\n  ')}
  <line x1="${legendBoxX + 8}" y1="${statsY - 6}" x2="${legendBoxX + legendBoxW - 8}" y2="${statsY - 6}" stroke="#cbd5e1" stroke-width="0.7" />
  <text x="${legendBoxX + 10}" y="${statsY + 8}" font-size="10.4" font-weight="bold" font-family="${FONT_SERIF}" fill="#1e293b">Rпл = ${esc(fmtComma(roof.hollowCore.R_slab, 3))} м²·°С/Вт</text>
  <text x="${legendBoxX + 10}" y="${statsY + 24}" font-size="10.2" font-family="${FONT_SERIF}" fill="#334155">R₁(ребро) = ${esc(fmtComma(roof.hollowCore.R_1_rib, 4))}; R₂(пуст.) = ${esc(fmtComma(roof.hollowCore.R_2_void, 4))}</text>
</svg>`;
}

/**
 * Рис. 3.2 — Характерное (а) и расчётное (б) сечение многопустотной плиты
 * (приведение круглых пустот диаметром d к эквивалентному квадрату со стороной a = √(π·d²/4))
 */
export function generateHollowCoreConversionDrawingSvg(calc: FullCourseworkCalculation): string {
  const hc = calc.roof.hollowCore;
  const hMm = Math.max(80, hc.height || 220);
  const dMm = Math.max(30, Math.min(hMm - 16, hc.voidDiameter || 159));
  const bMm = Math.max(dMm + 12, hc.spacing || 185);
  const aMm = hc.a_eq > 0 ? hc.a_eq * 1000 : Math.sqrt((Math.PI * dMm * dMm) / 4);
  const b1Mm = hc.b_rib > 0 ? hc.b_rib * 1000 : Math.max(10, bMm - aMm);
  const flangeMm =
    hc.delta_flange_eq > 0 ? hc.delta_flange_eq * 1000 : Math.max(5, (hMm - aMm) / 2);
  const circGapMm = Math.max(1, bMm - dMm);

  const fmtDimMm = (v: number): string => {
    const rounded = Math.round(v * 10) / 10;
    if (Math.abs(rounded - Math.round(rounded)) < 0.05) {
      return String(Math.round(rounded));
    }
    return rounded.toFixed(1).replace('.', ',');
  };

  const W = 760;
  const H = 296;
  const slabTopY = 70;
  const slabH = 140;
  const slabBotY = slabTopY + slabH;
  const scale = slabH / hMm;

  const fragW = 228;
  const leftX0 = 104;
  const leftX1 = leftX0 + fragW;
  const rightX0 = 406;
  const rightX1 = rightX0 + fragW;

  const midY = (slabTopY + slabBotY) / 2;

  const rawPitchPx = bMm * scale;
  const pitchScale = rawPitchPx > 152 ? 152 / rawPitchPx : rawPitchPx < 102 ? 102 / rawPitchPx : 1;
  const hScale = scale * pitchScale;

  const rPx = Math.max(22, Math.min(slabH * 0.42, (dMm / 2) * scale));
  const circGapPx = Math.max(22, Math.min(48, circGapMm * hScale));
  const c1x = leftX0 + 26 + rPx;
  const c2x = c1x + 2 * rPx + circGapPx;

  const aPxH = Math.max(28, Math.min(slabH - 32, aMm * scale));
  const aPxW = Math.max(52, Math.min(100, aPxH));
  const b1Px = Math.max(28, Math.min(58, b1Mm * hScale));
  const sqTopY = midY - aPxH / 2;
  const sqBotY = midY + aPxH / 2;
  const sq1x = rightX0 + 24;
  const sq2x = sq1x + aPxW + b1Px;

  const breakLinePath = (x: number, yTop: number, yBot: number, dir: 1 | -1): string => {
    const my = (yTop + yBot) / 2;
    const z = 8;
    const ext = 11;
    const dx = dir * 11;
    return `M ${x.toFixed(1)} ${(yTop - ext).toFixed(1)} L ${x.toFixed(1)} ${(my - z).toFixed(1)} L ${(x + dx).toFixed(1)} ${(my - 2).toFixed(1)} L ${(x - dx).toFixed(1)} ${(my + 2).toFixed(1)} L ${x.toFixed(1)} ${(my + z).toFixed(1)} L ${x.toFixed(1)} ${(yBot + ext).toFixed(1)}`;
  };

  const fragClipPath = (x0: number, x1: number): string => {
    const my = (slabTopY + slabBotY) / 2;
    const z = 8;
    const d = 11;
    return [
      `M ${x0.toFixed(1)} ${slabTopY.toFixed(1)}`,
      `L ${x1.toFixed(1)} ${slabTopY.toFixed(1)}`,
      `L ${x1.toFixed(1)} ${(my - z).toFixed(1)}`,
      `L ${(x1 + d).toFixed(1)} ${(my - 2).toFixed(1)}`,
      `L ${(x1 - d).toFixed(1)} ${(my + 2).toFixed(1)}`,
      `L ${x1.toFixed(1)} ${(my + z).toFixed(1)}`,
      `L ${x1.toFixed(1)} ${slabBotY.toFixed(1)}`,
      `L ${x0.toFixed(1)} ${slabBotY.toFixed(1)}`,
      `L ${x0.toFixed(1)} ${(my + z).toFixed(1)}`,
      `L ${(x0 + d).toFixed(1)} ${(my + 2).toFixed(1)}`,
      `L ${(x0 - d).toFixed(1)} ${(my - 2).toFixed(1)}`,
      `L ${x0.toFixed(1)} ${(my - z).toFixed(1)}`,
      'Z',
    ].join(' ');
  };

  const leftDimX = leftX0 - 34;
  const botDimY = slabBotY + 34;
  const rightDimX = rightX1 + 40;

  const circGapX1 = c1x + rPx;
  const circGapX2 = c2x - rPx;

  const flangeText = fmtDimMm(flangeMm);
  const aText = fmtDimMm(aMm);
  const b1Text = fmtDimMm(b1Mm);
  const hText = fmtDimMm(hMm);
  const dText = fmtDimMm(dMm);
  const circGapText = fmtDimMm(circGapMm);

  const topFlangeH = sqTopY - slabTopY;
  const topFlangeLabelY = topFlangeH >= 20 ? slabTopY + topFlangeH / 2 + 4 : slabTopY - 8;
  const botFlangeLabelY = topFlangeH >= 20 ? sqBotY + topFlangeH / 2 + 4 : slabBotY + 15;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <style>
    text.halo { paint-order: stroke; stroke: #ffffff; stroke-width: 3.4px; stroke-linejoin: round; }
  </style>
  <defs>
    <pattern id="hc-hatch-diag" width="16" height="16" patternUnits="userSpaceOnUse">
      <rect width="16" height="16" fill="#f8fafc" />
      <path d="M0,16 L16,0 M-4,4 L4,-4 M12,20 L20,12" stroke="#475569" stroke-width="0.7" />
    </pattern>
    <clipPath id="hc-clip-left">
      <path d="${fragClipPath(leftX0, leftX1)}" />
    </clipPath>
    <clipPath id="hc-clip-right">
      <path d="${fragClipPath(rightX0, rightX1)}" />
    </clipPath>
  </defs>

  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />
  <rect x="6" y="6" width="${W - 12}" height="${H - 12}" fill="none" stroke="#cbd5e1" stroke-width="0.9" />

  <!-- Справочная строка обозначений вверху -->
  <text x="${(W / 2).toFixed(1)}" y="24" text-anchor="middle" font-size="11.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Размеры в мм: h = ${esc(hText)}, d = ${esc(dText)}, b = ${esc(fmtDimMm(bMm))}, a = ${esc(aText)}, b₁ = ${esc(b1Text)}, δп = ${esc(flangeText)} (1 — ребро, 2 — пустота)</text>

  <!-- ========== (а) ХАРАКТЕРНОЕ СЕЧЕНИЕ С КРУГЛЫМИ ПУСТОТАМИ ========== -->
  <g clip-path="url(#hc-clip-left)">
    <rect x="${(leftX0 - 14).toFixed(1)}" y="${slabTopY}" width="${(fragW + 28).toFixed(1)}" height="${slabH}" fill="url(#hc-hatch-diag)" />
    <circle cx="${c1x.toFixed(1)}" cy="${midY.toFixed(1)}" r="${rPx.toFixed(1)}" fill="#ffffff" stroke="#0f172a" stroke-width="2.4" />
    <circle cx="${c2x.toFixed(1)}" cy="${midY.toFixed(1)}" r="${rPx.toFixed(1)}" fill="#ffffff" stroke="#0f172a" stroke-width="2.4" />
  </g>
  <line x1="${(leftX0 - 3).toFixed(1)}" y1="${slabTopY}" x2="${(leftX1 + 2).toFixed(1)}" y2="${slabTopY}" stroke="#0f172a" stroke-width="2.8" />
  <line x1="${(leftX0 - 3).toFixed(1)}" y1="${slabBotY}" x2="${(leftX1 + 2).toFixed(1)}" y2="${slabBotY}" stroke="#0f172a" stroke-width="2.8" />
  <path d="${breakLinePath(leftX0, slabTopY, slabBotY, -1)}" fill="none" stroke="#0f172a" stroke-width="1.1" />
  <path d="${breakLinePath(leftX1, slabTopY, slabBotY, 1)}" fill="none" stroke="#0f172a" stroke-width="1.1" />

  <!-- Размер диаметра Ø d внутри круглой пустоты -->
  <line x1="${(c1x - rPx).toFixed(1)}" y1="${midY.toFixed(1)}" x2="${(c1x + rPx).toFixed(1)}" y2="${midY.toFixed(1)}" stroke="#0f172a" stroke-width="1" />
  ${dimTick(c1x - rPx, midY)}
  ${dimTick(c1x + rPx, midY)}
  <text class="halo" x="${c1x.toFixed(1)}" y="${(midY - 7).toFixed(1)}" text-anchor="middle" font-size="13" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Ø ${esc(dText)}</text>

  <!-- Левая вертикальная размерная линия: высота плиты h -->
  <line x1="${leftX0}" y1="${slabTopY}" x2="${leftDimX - 7}" y2="${slabTopY}" stroke="#0f172a" stroke-width="0.85" />
  <line x1="${leftX0}" y1="${slabBotY}" x2="${leftDimX - 7}" y2="${slabBotY}" stroke="#0f172a" stroke-width="0.85" />
  <line x1="${leftDimX}" y1="${slabTopY - 7}" x2="${leftDimX}" y2="${slabBotY + 7}" stroke="#0f172a" stroke-width="1.05" />
  ${dimTick(leftDimX, slabTopY)}
  ${dimTick(leftDimX, slabBotY)}
  <text class="halo" x="${(leftDimX - 10).toFixed(1)}" y="${(midY + 4.5).toFixed(1)}" text-anchor="end" font-size="13" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">${esc(hText)}</text>

  <!-- Нижний размер между круглыми пустотами: b - d -->
  <line x1="${circGapX1.toFixed(1)}" y1="${midY.toFixed(1)}" x2="${circGapX1.toFixed(1)}" y2="${(botDimY + 7).toFixed(1)}" stroke="#0f172a" stroke-width="0.8" />
  <line x1="${circGapX2.toFixed(1)}" y1="${midY.toFixed(1)}" x2="${circGapX2.toFixed(1)}" y2="${(botDimY + 7).toFixed(1)}" stroke="#0f172a" stroke-width="0.8" />
  <line x1="${(circGapX1 - 7).toFixed(1)}" y1="${botDimY}" x2="${(circGapX2 + 7).toFixed(1)}" y2="${botDimY}" stroke="#0f172a" stroke-width="1" />
  ${dimTick(circGapX1, botDimY)}
  ${dimTick(circGapX2, botDimY)}
  <text class="halo" x="${((circGapX1 + circGapX2) / 2).toFixed(1)}" y="${(botDimY - 6).toFixed(1)}" text-anchor="middle" font-size="12.5" font-family="${FONT_SERIF}" fill="#0f172a">${esc(circGapText)}</text>

  <!-- Подпись (а) -->
  <text x="${((leftX0 + leftX1) / 2).toFixed(1)}" y="${H - 18}" text-anchor="middle" font-size="14" font-style="italic" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">а)</text>

  <!-- Стрелка преобразования между (а) и (б) -->
  <text x="${((leftX1 + rightX0) / 2).toFixed(1)}" y="${(midY + 5).toFixed(1)}" text-anchor="middle" font-size="22" font-family="${FONT_SERIF}" fill="#475569">→</text>

  <!-- ========== (б) РАСЧЕТНОЕ СЕЧЕНИЕ С КВАДРАТНЫМИ ПУСТОТАМИ ========== -->
  <g clip-path="url(#hc-clip-right)">
    <rect x="${(rightX0 - 14).toFixed(1)}" y="${slabTopY}" width="${(fragW + 28).toFixed(1)}" height="${slabH}" fill="url(#hc-hatch-diag)" />
    <rect x="${sq1x.toFixed(1)}" y="${sqTopY.toFixed(1)}" width="${aPxW.toFixed(1)}" height="${aPxH.toFixed(1)}" fill="#ffffff" stroke="#0f172a" stroke-width="2.4" />
    <rect x="${sq2x.toFixed(1)}" y="${sqTopY.toFixed(1)}" width="${aPxW.toFixed(1)}" height="${aPxH.toFixed(1)}" fill="#ffffff" stroke="#0f172a" stroke-width="2.4" />
  </g>
  <line x1="${(rightX0 - 2).toFixed(1)}" y1="${slabTopY}" x2="${(rightX1 + 3).toFixed(1)}" y2="${slabTopY}" stroke="#0f172a" stroke-width="2.8" />
  <line x1="${(rightX0 - 2).toFixed(1)}" y1="${slabBotY}" x2="${(rightX1 + 3).toFixed(1)}" y2="${slabBotY}" stroke="#0f172a" stroke-width="2.8" />
  <path d="${breakLinePath(rightX0, slabTopY, slabBotY, -1)}" fill="none" stroke="#0f172a" stroke-width="1.1" />
  <path d="${breakLinePath(rightX1, slabTopY, slabBotY, 1)}" fill="none" stroke="#0f172a" stroke-width="1.1" />

  <!-- Тонкие штриховые границы участков 2 (пустота) и 1 (ребро) -->
  <line x1="${sq1x.toFixed(1)}" y1="${(slabTopY - 26).toFixed(1)}" x2="${sq1x.toFixed(1)}" y2="${slabTopY}" stroke="#475569" stroke-width="0.7" stroke-dasharray="3 2" />
  <line x1="${(sq1x + aPxW).toFixed(1)}" y1="${(slabTopY - 26).toFixed(1)}" x2="${(sq1x + aPxW).toFixed(1)}" y2="${slabTopY}" stroke="#475569" stroke-width="0.7" stroke-dasharray="3 2" />
  <line x1="${sq2x.toFixed(1)}" y1="${(slabTopY - 26).toFixed(1)}" x2="${sq2x.toFixed(1)}" y2="${slabTopY}" stroke="#475569" stroke-width="0.7" stroke-dasharray="3 2" />
  <text class="halo" x="${(sq1x + aPxW / 2).toFixed(1)}" y="${(slabTopY - 11).toFixed(1)}" text-anchor="middle" font-size="14.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">2</text>
  <text class="halo" x="${(sq1x + aPxW + b1Px / 2).toFixed(1)}" y="${(slabTopY - 11).toFixed(1)}" text-anchor="middle" font-size="14.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">1</text>

  <!-- Правая вертикальная размерная цепочка: δп, a, δп -->
  <line x1="${rightX1}" y1="${slabTopY}" x2="${rightDimX + 9}" y2="${slabTopY}" stroke="#0f172a" stroke-width="0.85" />
  <line x1="${rightX1}" y1="${sqTopY.toFixed(1)}" x2="${rightDimX + 9}" y2="${sqTopY.toFixed(1)}" stroke="#0f172a" stroke-width="0.85" />
  <line x1="${rightX1}" y1="${sqBotY.toFixed(1)}" x2="${rightDimX + 9}" y2="${sqBotY.toFixed(1)}" stroke="#0f172a" stroke-width="0.85" />
  <line x1="${rightX1}" y1="${slabBotY}" x2="${rightDimX + 9}" y2="${slabBotY}" stroke="#0f172a" stroke-width="0.85" />
  <line x1="${rightDimX}" y1="${slabTopY - 8}" x2="${rightDimX}" y2="${slabBotY + 8}" stroke="#0f172a" stroke-width="1.05" />
  ${dimTick(rightDimX, slabTopY)}
  ${dimTick(rightDimX, sqTopY)}
  ${dimTick(rightDimX, sqBotY)}
  ${dimTick(rightDimX, slabBotY)}
  <text class="halo" x="${(rightDimX + 12).toFixed(1)}" y="${topFlangeLabelY.toFixed(1)}" text-anchor="start" font-size="12.5" font-family="${FONT_SERIF}" fill="#0f172a">${esc(flangeText)}</text>
  <text class="halo" x="${(rightDimX + 12).toFixed(1)}" y="${(midY + 4.5).toFixed(1)}" text-anchor="start" font-size="12.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">${esc(aText)}</text>
  <text class="halo" x="${(rightDimX + 12).toFixed(1)}" y="${botFlangeLabelY.toFixed(1)}" text-anchor="start" font-size="12.5" font-family="${FONT_SERIF}" fill="#0f172a">${esc(flangeText)}</text>

  <!-- Нижняя горизонтальная размерная цепочка: a и b₁ -->
  <line x1="${sq1x.toFixed(1)}" y1="${sqBotY.toFixed(1)}" x2="${sq1x.toFixed(1)}" y2="${(botDimY + 7).toFixed(1)}" stroke="#0f172a" stroke-width="0.8" />
  <line x1="${(sq1x + aPxW).toFixed(1)}" y1="${sqBotY.toFixed(1)}" x2="${(sq1x + aPxW).toFixed(1)}" y2="${(botDimY + 7).toFixed(1)}" stroke="#0f172a" stroke-width="0.8" />
  <line x1="${sq2x.toFixed(1)}" y1="${sqBotY.toFixed(1)}" x2="${sq2x.toFixed(1)}" y2="${(botDimY + 7).toFixed(1)}" stroke="#0f172a" stroke-width="0.8" />
  <line x1="${(sq1x - 7).toFixed(1)}" y1="${botDimY}" x2="${(sq2x + 7).toFixed(1)}" y2="${botDimY}" stroke="#0f172a" stroke-width="1" />
  ${dimTick(sq1x, botDimY)}
  ${dimTick(sq1x + aPxW, botDimY)}
  ${dimTick(sq2x, botDimY)}
  <text class="halo" x="${(sq1x + aPxW / 2).toFixed(1)}" y="${(botDimY - 6).toFixed(1)}" text-anchor="middle" font-size="12.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">${esc(aText)}</text>
  <text class="halo" x="${(sq1x + aPxW + b1Px / 2).toFixed(1)}" y="${(botDimY - 6).toFixed(1)}" text-anchor="middle" font-size="12.5" font-family="${FONT_SERIF}" fill="#0f172a">${esc(b1Text)}</text>

  <!-- Подпись (б) -->
  <text x="${((rightX0 + rightX1) / 2).toFixed(1)}" y="${H - 18}" text-anchor="middle" font-size="14" font-style="italic" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">б)</text>
</svg>`;
}

/**
 * Рис. 5.1 — Конструкция перекрытия над техподпольем (ПТП1–ПТП20, по рис. 1.3 Шибеко)
 */
export function generateBasementSlabDrawingSvg(calc: FullCourseworkCalculation): string {
  const { basement, internalConditions } = calc;
  const W = 780;
  const x0 = 96;
  const drawW = 326;
  const topY = 70;

  const heights = basement.layers.map((l) => {
    if (l.isVaporBarrier) return 7;
    const mm = l.thickness * 1000;
    return Math.max(16, Math.min(50, mm * 0.38));
  });

  const metas: Array<{ y0: number; y1: number; cy: number; h: number }> = [];
  let curY = topY;
  heights.forEach((h) => {
    metas.push({ y0: curY, y1: curY + h, cy: curY + h / 2, h });
    curY += h;
  });
  const bottomY = curY;

  const leftLabelYs = resolve1DPositions(
    metas.map((m) => m.cy),
    15,
    topY - 6,
    bottomY + 6
  );
  const rightLabelYs = resolve1DPositions(
    metas.map((m) => m.cy),
    14.5,
    topY - 6,
    bottomY + 6
  );

  const shapes: string[] = [];
  const dims: string[] = [];
  const legendBlocks: Array<{ num: string; lines: string[] }> = [];
  const dimX = x0 + drawW + 24;

  basement.layers.forEach((l, idx) => {
    const { y0, y1, cy, h } = metas[idx];
    const isLag = (l.materialName || l.name).toLowerCase().includes('лаг');
    const isIns = !l.isVaporBarrier && (l.name.toLowerCase().includes('утепл') || l.lambda <= 0.08);
    const fill = classifyMaterialHatch(l.materialName || l.name, l.isVaporBarrier, isIns);

    if (isLag) {
      shapes.push(
        `<rect x="${x0}" y="${y0.toFixed(1)}" width="${drawW}" height="${h.toFixed(1)}" fill="#ffffff" stroke="#0f172a" stroke-width="1.4" />`
      );
      [0.14, 0.5, 0.86].forEach((pos) => {
        const lx = x0 + drawW * pos - 18;
        shapes.push(
          `<rect x="${lx.toFixed(1)}" y="${y0.toFixed(1)}" width="36" height="${h.toFixed(1)}" fill="url(#hatch-wood)" stroke="#0f172a" stroke-width="1.2" />`
        );
      });
    } else {
      shapes.push(
        `<rect x="${x0}" y="${y0.toFixed(1)}" width="${drawW}" height="${h.toFixed(1)}" fill="${fill}" stroke="#0f172a" stroke-width="1.4" />`
      );
    }

    dims.push(
      `<line x1="${x0 + drawW}" y1="${y0.toFixed(1)}" x2="${dimX + 7}" y2="${y0.toFixed(1)}" stroke="#0f172a" stroke-width="0.75" />`
    );
    dims.push(dimTick(dimX, y0));
    if (idx === basement.layers.length - 1) {
      dims.push(
        `<line x1="${x0 + drawW}" y1="${y1.toFixed(1)}" x2="${dimX + 7}" y2="${y1.toFixed(1)}" stroke="#0f172a" stroke-width="0.75" />`
      );
      dims.push(dimTick(dimX, y1));
    }
    const mmText = fmtMm(l.thickness);
    const ry = rightLabelYs[idx];
    if (Math.abs(ry - cy) > 2.5) {
      dims.push(
        `<line x1="${dimX + 2}" y1="${cy.toFixed(1)}" x2="${dimX + 10}" y2="${ry.toFixed(1)}" stroke="#64748b" stroke-width="0.6" />`
      );
    }
    dims.push(
      `<text class="halo-sm" x="${dimX + 12}" y="${(ry + 3.8).toFixed(1)}" font-size="10.8" font-family="${FONT_SERIF}" fill="#0f172a">${esc(mmText)}</text>`
    );

    const numLabel = l.isVaporBarrier ? 'ПИ' : String(idx + 1);
    const ly = leftLabelYs[idx];
    shapes.push(`
      <polyline points="${x0 - 30},${ly.toFixed(1)} ${x0 - 12},${ly.toFixed(1)} ${x0 + 9},${cy.toFixed(1)}" fill="none" stroke="#0f172a" stroke-width="0.95" />
      <circle cx="${x0 + 9}" cy="${cy.toFixed(1)}" r="2.5" fill="#0f172a" stroke="#ffffff" stroke-width="0.9" />
      <text class="halo-sm" x="${x0 - 35}" y="${(ly + 3.8).toFixed(1)}" text-anchor="end" font-size="11.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">${esc(numLabel)}</text>
    `);

    legendBlocks.push({
      num: numLabel,
      lines: wrapTextLines(`${l.materialName || l.name} (${mmText} мм)`, 33, 2),
    });
  });

  const totalMm = Math.round(basement.layers.reduce((a, l) => a + l.thickness, 0) * 1000);
  const legendBoxX = dimX + 52;
  const legendBoxW = W - legendBoxX - 16;
  const legendBoxY = 52;
  let legY = legendBoxY + 32;
  const legendSvgParts: string[] = [];
  legendBlocks.forEach((blk) => {
    blk.lines.forEach((line, li) => {
      legendSvgParts.push(
        `<text x="${legendBoxX + 10}" y="${legY}" font-size="10.6" font-family="${FONT_SERIF}" fill="#0f172a">${li === 0 ? `<tspan font-weight="bold">${esc(blk.num)}</tspan> – ${esc(line)}` : esc(`     ${line}`)}</text>`
      );
      legY += 14.5;
    });
    legY += 3;
  });
  const footY = legY + 6;
  const legendBoxH = Math.max(bottomY - topY + 20, footY + 20 - legendBoxY);
  const H = Math.max(312, bottomY + 48, legendBoxY + legendBoxH + 22);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  ${SHARED_HATCH_DEFS}
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />
  <rect x="6" y="6" width="${W - 12}" height="${H - 12}" fill="none" stroke="#cbd5e1" stroke-width="0.9" />
  <text x="18" y="26" font-size="13" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Схема конструкции перекрытия над техподпольем ${esc(basement.construction.id)} (по рис. 1.3 Шибеко)</text>

  <!-- Направление теплового потока вниз -->
  <line x1="30" y1="${topY + 6}" x2="30" y2="${bottomY - 6}" stroke="#0f172a" stroke-width="1.6" marker-end="url(#arrow-black)" />
  <text x="18" y="${((topY + bottomY) / 2 + 4).toFixed(1)}" font-size="12.5" font-style="italic" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">q</text>

  <text x="${x0 + drawW / 2}" y="${topY - 12}" text-anchor="middle" font-size="11" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">(+) Помещение 1-го этажа (tв = ${esc(fmtComma(internalConditions.t_v, 1))} °C, αв.п = ${esc(fmtComma(basement.alpha_v, 1))})</text>
  <text x="${x0 + drawW / 2}" y="${bottomY + 24}" text-anchor="middle" font-size="10.8" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">(+) Техподполье (tп = ${esc(fmtComma(basement.crawlSpaceTemp_t_p, 2))} °C, φп = ${basement.crawlSpaceRH}%, αп = ${esc(fmtComma(basement.alpha_n, 1))})</text>

  ${shapes.join('\n  ')}
  <line x1="${dimX}" y1="${topY - 7}" x2="${dimX}" y2="${bottomY + 7}" stroke="#0f172a" stroke-width="1" />
  ${dims.join('\n  ')}

  <rect x="${legendBoxX}" y="${legendBoxY}" width="${legendBoxW}" height="${legendBoxH}" rx="4" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.9" />
  <text x="${legendBoxX + 10}" y="${legendBoxY + 16}" font-size="11" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Экспликация слоёв (сверху вниз):</text>
  <line x1="${legendBoxX + 8}" y1="${legendBoxY + 21}" x2="${legendBoxX + legendBoxW - 8}" y2="${legendBoxY + 21}" stroke="#cbd5e1" stroke-width="0.7" />
  ${legendSvgParts.join('\n  ')}
  <line x1="${legendBoxX + 8}" y1="${footY - 6}" x2="${legendBoxX + legendBoxW - 8}" y2="${footY - 6}" stroke="#cbd5e1" stroke-width="0.7" />
  <text x="${legendBoxX + 10}" y="${footY + 9}" font-size="10.4" font-weight="bold" font-family="${FONT_SERIF}" fill="#1e293b">Общая толщина: Σδ = ${totalMm} мм</text>
</svg>`;
}

/**
 * Рис. 5.2 — Приведенный план подвала L × B, отметки углов цоколя и разбиение на 4 зоны пола (СП 2.04.01 Прил. К.1)
 */
export function generateBasementPlanZonesSvg(calc: FullCourseworkCalculation): string {
  const tb = calc.basement.thermalBalance;
  const W = 780;
  const H = 318;

  // Левая часть: план L x B с 4 зонами (увеличенные поля, чтобы отметки h1..h4 не касались L и B)
  const areaX = 82;
  const areaY = 74;
  const maxW = 316;
  const maxH = 164;
  const aspect = Math.max(0.45, Math.min(2.4, tb.longSide / Math.max(1, tb.shortSide)));
  let drawW = maxW;
  let drawH = drawW / aspect;
  if (drawH > maxH) {
    drawH = maxH;
    drawW = drawH * aspect;
  }
  const rx = areaX + (maxW - drawW) / 2;
  const ry = areaY + (maxH - drawH) / 2;
  const sx = drawW / Math.max(1, tb.longSide);
  const sy = drawH / Math.max(1, tb.shortSide);

  const w1 = tb.zones[0]?.floorStripWidth ?? 0;
  const w2 = tb.zones[1]?.floorStripWidth ?? 0;
  const w3 = tb.zones[2]?.floorStripWidth ?? 0;
  const insetBox = (m: number) => {
    const x1 = rx + (tb.activeWalls.left ? m * sx : 0);
    const y1 = ry + (tb.activeWalls.top ? m * sy : 0);
    const x2 = rx + drawW - (tb.activeWalls.right ? m * sx : 0);
    const y2 = ry + drawH - (tb.activeWalls.bottom ? m * sy : 0);
    if (x2 <= x1 + 4 || y2 <= y1 + 4) return null;
    return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
  };
  const b1 = insetBox(w1);
  const b2 = insetBox(w1 + w2);
  const b3 = insetBox(w1 + w2 + w3);

  // Правая часть: разрез стены цоколя и начала 1-й зоны
  const secX = 482;
  const secTop = 92;
  const wallH = 128;
  const groundY =
    secTop +
    Math.min(wallH - 22, Math.max(24, (tb.h_plinth_avg / Math.max(0.5, tb.basementHeight)) * wallH));
  const floorY = secTop + wallH;
  const wallX = secX + 68;
  const wallThick = 24;
  const insideX = wallX + wallThick;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  ${SHARED_HATCH_DEFS}
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />
  <rect x="6" y="6" width="${W - 12}" height="${H - 12}" fill="none" stroke="#cbd5e1" stroke-width="0.9" />
  <text x="18" y="26" font-size="13" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Приведенный план подвала (${esc(fmtComma(tb.longSide, 1))} × ${esc(fmtComma(tb.shortSide, 2))} м), разбиение на 4 зоны и разрез цоколя (Прил. К.1)</text>

  <!-- Разделитель левой и правой частей -->
  <line x1="462" y1="42" x2="462" y2="${H - 34}" stroke="#e2e8f0" stroke-width="1" stroke-dasharray="4 3" />

  <!-- Заголовок плана -->
  <text x="${(rx + drawW / 2).toFixed(1)}" y="49" text-anchor="middle" font-size="11.2" font-weight="bold" font-family="${FONT_SERIF}" fill="#1e293b">План подвала (зоны I–IV по Прил. К.1)</text>

  <!-- Зоны плана -->
  <rect x="${rx.toFixed(1)}" y="${ry.toFixed(1)}" width="${drawW.toFixed(1)}" height="${drawH.toFixed(1)}" fill="#e2e8f0" stroke="none" />
  ${b1 ? `<rect x="${b1.x.toFixed(1)}" y="${b1.y.toFixed(1)}" width="${b1.w.toFixed(1)}" height="${b1.h.toFixed(1)}" fill="#eef2f7" stroke="#334155" stroke-width="0.9" stroke-dasharray="4 2.5" />` : ''}
  ${b2 ? `<rect x="${b2.x.toFixed(1)}" y="${b2.y.toFixed(1)}" width="${b2.w.toFixed(1)}" height="${b2.h.toFixed(1)}" fill="#f8fafc" stroke="#334155" stroke-width="0.9" stroke-dasharray="4 2.5" />` : ''}
  ${b3 ? `<rect x="${b3.x.toFixed(1)}" y="${b3.y.toFixed(1)}" width="${b3.w.toFixed(1)}" height="${b3.h.toFixed(1)}" fill="#ffffff" stroke="#0f172a" stroke-width="1" />` : ''}

  <!-- 4 стены (толстая сплошная — наружная несущая, тонкая пунктирная — смежная/внутренняя) -->
  <line x1="${rx.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${(rx + drawW).toFixed(1)}" y2="${ry.toFixed(1)}" stroke="#0f172a" stroke-width="${tb.activeWalls.top ? 3 : 1.1}" stroke-dasharray="${tb.activeWalls.top ? '' : '6 4'}" />
  <line x1="${(rx + drawW).toFixed(1)}" y1="${ry.toFixed(1)}" x2="${(rx + drawW).toFixed(1)}" y2="${(ry + drawH).toFixed(1)}" stroke="#0f172a" stroke-width="${tb.activeWalls.right ? 3 : 1.1}" stroke-dasharray="${tb.activeWalls.right ? '' : '6 4'}" />
  <line x1="${rx.toFixed(1)}" y1="${(ry + drawH).toFixed(1)}" x2="${(rx + drawW).toFixed(1)}" y2="${(ry + drawH).toFixed(1)}" stroke="#0f172a" stroke-width="${tb.activeWalls.bottom ? 3 : 1.1}" stroke-dasharray="${tb.activeWalls.bottom ? '' : '6 4'}" />
  <line x1="${rx.toFixed(1)}" y1="${ry.toFixed(1)}" x2="${rx.toFixed(1)}" y2="${(ry + drawH).toFixed(1)}" stroke="#0f172a" stroke-width="${tb.activeWalls.left ? 3 : 1.1}" stroke-dasharray="${tb.activeWalls.left ? '' : '6 4'}" />

  <!-- Маркеры углов -->
  <circle cx="${rx.toFixed(1)}" cy="${ry.toFixed(1)}" r="2.6" fill="#0f172a" />
  <circle cx="${(rx + drawW).toFixed(1)}" cy="${ry.toFixed(1)}" r="2.6" fill="#0f172a" />
  <circle cx="${(rx + drawW).toFixed(1)}" cy="${(ry + drawH).toFixed(1)}" r="2.6" fill="#0f172a" />
  <circle cx="${rx.toFixed(1)}" cy="${(ry + drawH).toFixed(1)}" r="2.6" fill="#0f172a" />

  <!-- Отметки углов (разнесены в стороны от размеров L и Fпол) -->
  <text class="halo-sm" x="${(rx - 7).toFixed(1)}" y="${(ry - 6).toFixed(1)}" text-anchor="end" font-size="10.5" font-family="${FONT_SERIF}" fill="#0f172a">h₁=${esc(fmtComma(tb.cornerHeights.tl, 2))}</text>
  <text class="halo-sm" x="${(rx + drawW + 7).toFixed(1)}" y="${(ry - 6).toFixed(1)}" text-anchor="start" font-size="10.5" font-family="${FONT_SERIF}" fill="#0f172a">h₂=${esc(fmtComma(tb.cornerHeights.tr, 2))}</text>
  <text class="halo-sm" x="${(rx + drawW + 7).toFixed(1)}" y="${(ry + drawH + 14).toFixed(1)}" text-anchor="start" font-size="10.5" font-family="${FONT_SERIF}" fill="#0f172a">h₃=${esc(fmtComma(tb.cornerHeights.br, 2))}</text>
  <text class="halo-sm" x="${(rx - 7).toFixed(1)}" y="${(ry + drawH + 14).toFixed(1)}" text-anchor="end" font-size="10.5" font-family="${FONT_SERIF}" fill="#0f172a">h₄=${esc(fmtComma(tb.cornerHeights.bl, 2))}</text>

  <!-- Размеры сторон -->
  <text class="halo-sm" x="${(rx + drawW / 2).toFixed(1)}" y="${(ry - 10).toFixed(1)}" text-anchor="middle" font-size="11.2" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">L = ${esc(fmtComma(tb.longSide, 1))} м</text>
  <text class="halo-sm" x="${(rx + drawW / 2).toFixed(1)}" y="${(ry + drawH + 28).toFixed(1)}" text-anchor="middle" font-size="10.8" font-family="${FONT_SERIF}" fill="#0f172a">Fпол = ${esc(fmtComma(tb.floorArea, 1))} м² (w₁ = ${esc(fmtComma(w1, 2))} м)</text>
  <text class="halo-sm" x="${(rx - 20).toFixed(1)}" y="${(ry + drawH / 2).toFixed(1)}" text-anchor="middle" font-size="11.2" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a" transform="rotate(-90 ${(rx - 20).toFixed(1)} ${(ry + drawH / 2).toFixed(1)})">B = ${esc(fmtComma(tb.shortSide, 2))} м</text>

  <!-- Номера зон I–IV -->
  <text class="halo-sm" x="${(rx + 9).toFixed(1)}" y="${(ry + 14).toFixed(1)}" font-size="10.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">I</text>
  ${b1 ? `<text class="halo-sm" x="${(b1.x + 8).toFixed(1)}" y="${(b1.y + 13).toFixed(1)}" font-size="10.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">II</text>` : ''}
  ${b2 ? `<text class="halo-sm" x="${(b2.x + 8).toFixed(1)}" y="${(b2.y + 13).toFixed(1)}" font-size="10.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">III</text>` : ''}
  ${b3 ? `<text class="halo-sm" x="${(b3.x + b3.w / 2).toFixed(1)}" y="${(b3.y + b3.h / 2 + 4).toFixed(1)}" text-anchor="middle" font-size="12.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">IV</text>` : ''}

  <!-- ========== ПРАВАЯ ЧАСТЬ: РАЗРЕЗ ЦОКОЛЯ И I ЗОНЫ ========== -->
  <text x="${secX + 138}" y="49" text-anchor="middle" font-size="11.2" font-weight="bold" font-family="${FONT_SERIF}" fill="#1e293b">Разрез цоколя и I зоны (α)</text>

  <!-- Наружная сторона (−) -->
  <text x="${secX + 30}" y="${secTop - 4}" text-anchor="middle" font-size="10.8" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">(−) Снаружи</text>
  <text class="halo-sm" x="${secX + 30}" y="${secTop + 12}" text-anchor="middle" font-size="9.6" font-family="${FONT_SERIF}" fill="#1e293b">αн.цок = ${esc(fmtComma(calc.basement.alpha_n_plinth, 1))}</text>

  <!-- Над перекрытием (+) -->
  <text x="${insideX + 94}" y="${secTop - 20}" text-anchor="middle" font-size="10" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">(+) 1-й эт.: αв.п = ${esc(fmtComma(calc.basement.alpha_v, 1))}</text>

  <!-- Грунт слева -->
  <rect x="${secX}" y="${groundY.toFixed(1)}" width="${wallX - secX}" height="${(floorY - groundY + 26).toFixed(1)}" fill="url(#hatch-soil)" stroke="none" />
  <line x1="${secX - 4}" y1="${groundY.toFixed(1)}" x2="${wallX}" y2="${groundY.toFixed(1)}" stroke="#0f172a" stroke-width="1.6" />
  <rect x="${secX + 2}" y="${(groundY - 15).toFixed(1)}" width="58" height="12" rx="2" fill="#ffffff" fill-opacity="0.9" />
  <text x="${secX + 31}" y="${(groundY - 6).toFixed(1)}" text-anchor="middle" font-size="9.2" font-family="${FONT_SERIF}" fill="#0f172a">ур. земли</text>

  <!-- Стена цоколя -->
  <rect x="${wallX}" y="${secTop}" width="${wallThick}" height="${wallH + 16}" fill="url(#hatch-concrete)" stroke="#0f172a" stroke-width="1.4" />
  <!-- Перекрытие ПТП сверху -->
  <rect x="${wallX}" y="${secTop - 12}" width="206" height="12" fill="url(#hatch-concrete)" stroke="#0f172a" stroke-width="1.2" />
  <!-- Пол подвала снизу -->
  <rect x="${insideX}" y="${floorY}" width="182" height="16" fill="url(#hatch-plaster)" stroke="#0f172a" stroke-width="1.2" />

  <!-- Подпись αп под перекрытием и карточка параметров внутри подполья без наложений -->
  <text x="${insideX + 92}" y="${secTop + 16}" text-anchor="middle" font-size="10" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">(+) Подполье: αп = ${esc(fmtComma(calc.basement.alpha_n, 1))}</text>

  <rect x="${insideX + 10}" y="${secTop + 26}" width="166" height="90" rx="4" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.85" />
  <text x="${insideX + 20}" y="${secTop + 42}" font-size="10" font-family="${FONT_SERIF}" fill="#334155">αв.цок = ${esc(fmtComma(calc.basement.alpha_v_plinth, 1))} Вт/(м²·°С)</text>
  <text x="${insideX + 20}" y="${secTop + 59}" font-size="10.4" font-family="${FONT_SERIF}" fill="#0f172a">Hпод = ${esc(fmtComma(tb.basementHeight, 2))} м</text>
  <text x="${insideX + 20}" y="${secTop + 75}" font-size="10.4" font-family="${FONT_SERIF}" fill="#0f172a">hцок.ср = ${esc(fmtComma(tb.h_plinth_avg, 2))} м</text>
  <text x="${insideX + 20}" y="${secTop + 92}" font-size="10.4" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">h₁.ст = ${esc(fmtComma(tb.zone1WallHeight, 2))} м</text>
  <text x="${insideX + 20}" y="${secTop + 108}" font-size="10.4" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">w₁ = ${esc(fmtComma(w1, 2))} м</text>

  <!-- Зона 1 на полу -->
  <line x1="${insideX}" y1="${floorY + 16}" x2="${insideX}" y2="${floorY + 34}" stroke="#0f172a" stroke-width="0.8" />
  <line x1="${insideX + 82}" y1="${floorY + 16}" x2="${insideX + 82}" y2="${floorY + 34}" stroke="#0f172a" stroke-width="0.8" />
  <line x1="${insideX - 5}" y1="${floorY + 29}" x2="${insideX + 88}" y2="${floorY + 29}" stroke="#0f172a" stroke-width="1" />
  ${dimTick(insideX, floorY + 29)}
  ${dimTick(insideX + 82, floorY + 29)}
  <text x="${insideX + 41}" y="${floorY + 44}" text-anchor="middle" font-size="10.2" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">w₁ = ${esc(fmtComma(w1, 2))} м</text>
  <text x="${insideX + 136}" y="${floorY + 44}" text-anchor="middle" font-size="10" font-family="${FONT_SERIF}" fill="#334155">w₂ = 2,0 м →</text>

  <!-- Примечание внизу -->
  <text x="18" y="${H - 14}" font-size="9.8" font-family="${FONT_SERIF}" fill="#334155">Примечание: сплошной толстой линией показаны наружные несущие стены; акт. αп = ${esc(fmtComma(calc.basement.alpha_n, 1))} (схема/ребр. 17, гладк. 11, не 23!); αв.цок = ${esc(fmtComma(calc.basement.alpha_v_plinth, 1))}, αн.цок = ${esc(fmtComma(calc.basement.alpha_n_plinth, 1))}.</text>
</svg>`;
}

/**
 * Рис. 4.1 — Конструктивная схема оконного блока (Вариант I или II по рис. 6.1–6.2 Шибеко)
 */
export function generateWindowDrawingSvg(calc: FullCourseworkCalculation): string {
  const win = calc.window;
  const d = win.windowDef.dim;
  const W = 780;
  const H = 348;

  const ox = 92;
  const oy = 56;
  const boxW = 266;
  const boxH = Math.round(boxW * Math.min(1.02, Math.max(0.74, d.H / Math.max(400, d.B))));
  const sX = boxW / d.B;

  const isVar2 = win.windowDef.typeScheme === 'II';
  // Увеличенные минимальные толщины профилей, чтобы номера участков 1'…7 свободно помещались внутри
  const b1p = Math.max(14, (d.b1_prime ?? d.b1) * sX);
  const b1 = Math.max(12, d.b1 * sX);
  const b2 = Math.max(13, d.b2 * sX);
  const b4 = Math.max(13, d.b4 * sX);

  const glassLeftW = Math.max(46, (d.b3_prime || d.B * 0.42) * sX);
  const impostX = ox + b1p + glassLeftW;
  const sashX = impostX + b4;
  const sashW = Math.max(66, ox + boxW - b1 - sashX);

  const innerFrameSvg = isVar2
    ? `
      <!-- Вариант II: левая глухая + правая открывающаяся створка -->
      <rect x="${ox}" y="${oy}" width="${boxW}" height="${boxH}" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.6" />
      <!-- Левое стекло (уч. I — глухая часть) -->
      <rect x="${(ox + b1p).toFixed(1)}" y="${(oy + b1p).toFixed(1)}" width="${glassLeftW.toFixed(1)}" height="${(boxH - 2 * b1p).toFixed(1)}" fill="#f0f9ff" stroke="#0f172a" stroke-width="1.2" />
      <line x1="${(ox + b1p + 12).toFixed(1)}" y1="${(oy + b1p + 30).toFixed(1)}" x2="${(ox + b1p + 32).toFixed(1)}" y2="${(oy + b1p + 10).toFixed(1)}" stroke="#64748b" stroke-width="0.9" />
      <line x1="${(ox + b1p + 18).toFixed(1)}" y1="${(oy + b1p + 38).toFixed(1)}" x2="${(ox + b1p + 42).toFixed(1)}" y2="${(oy + b1p + 14).toFixed(1)}" stroke="#64748b" stroke-width="0.9" />
      <text class="halo" x="${(ox + b1p + glassLeftW / 2).toFixed(1)}" y="${(oy + boxH / 2).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="16" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">I</text>
      <!-- Импост (уч. 5) -->
      <rect x="${impostX.toFixed(1)}" y="${(oy + b1p).toFixed(1)}" width="${b4.toFixed(1)}" height="${(boxH - 2 * b1p).toFixed(1)}" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.2" />
      <!-- Правая створка (уч. 6, 7, 8, 9) -->
      <rect x="${sashX.toFixed(1)}" y="${(oy + b1).toFixed(1)}" width="${sashW.toFixed(1)}" height="${(boxH - 2 * b1).toFixed(1)}" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.25" />
      <!-- Правое стекло (уч. II — открывающаяся часть) -->
      <rect x="${(sashX + b2).toFixed(1)}" y="${(oy + b1 + b2).toFixed(1)}" width="${Math.max(24, sashW - 2 * b2).toFixed(1)}" height="${Math.max(30, boxH - 2 * (b1 + b2)).toFixed(1)}" fill="#f0f9ff" stroke="#0f172a" stroke-width="1.2" />
      <!-- Линии открывания створки -->
      <polyline points="${(sashX + sashW - b2).toFixed(1)},${(oy + b1 + b2).toFixed(1)} ${(sashX + b2).toFixed(1)},${(oy + boxH / 2).toFixed(1)} ${(sashX + sashW - b2).toFixed(1)},${(oy + boxH - b1 - b2).toFixed(1)}" fill="none" stroke="#475569" stroke-width="0.85" stroke-dasharray="5 3" />
      <text class="halo" x="${(sashX + sashW / 2).toFixed(1)}" y="${(oy + boxH / 2).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="16" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">II</text>
      <!-- Номера участков профиля (строго по центру планок с белым контуром) -->
      <text class="halo-sm" x="${(ox + b1p + glassLeftW / 2).toFixed(1)}" y="${(oy + b1p / 2).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="9.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">1'</text>
      <text class="halo-sm" x="${(sashX + sashW / 2).toFixed(1)}" y="${(oy + b1 / 2).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="9" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">1''</text>
      <text class="halo-sm" x="${(ox + b1p + glassLeftW / 2).toFixed(1)}" y="${(oy + boxH - b1p / 2).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="9.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">2'</text>
      <text class="halo-sm" x="${(sashX + sashW / 2).toFixed(1)}" y="${(oy + boxH - b1 / 2).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="9" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">2''</text>
      <text class="halo-sm" x="${(ox + b1p / 2).toFixed(1)}" y="${(oy + boxH / 2).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="9.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">3</text>
      <text class="halo-sm" x="${(ox + boxW - b1 / 2).toFixed(1)}" y="${(oy + boxH / 2).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="9.2" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">4</text>
      <text class="halo-sm" x="${(impostX + b4 / 2).toFixed(1)}" y="${(oy + boxH / 2).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="9.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">5</text>
      <text class="halo-sm" x="${(sashX + sashW / 2).toFixed(1)}" y="${(oy + b1 + b2 / 2).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="9.2" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">6</text>
      <text class="halo-sm" x="${(sashX + sashW / 2).toFixed(1)}" y="${(oy + boxH - b1 - b2 / 2).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="9.2" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">7</text>
    `
    : `
      <!-- Вариант I: двухстворчатое окно с двумя открывающимися створками -->
      <rect x="${ox}" y="${oy}" width="${boxW}" height="${boxH}" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.6" />
      <rect x="${(ox + b1).toFixed(1)}" y="${(oy + b1).toFixed(1)}" width="${((boxW - 2 * b1 - b4) / 2).toFixed(1)}" height="${(boxH - 2 * b1).toFixed(1)}" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.2" />
      <rect x="${(ox + b1 + b2).toFixed(1)}" y="${(oy + b1 + b2).toFixed(1)}" width="${Math.max(20, (boxW - 2 * b1 - b4) / 2 - 2 * b2).toFixed(1)}" height="${Math.max(24, boxH - 2 * (b1 + b2)).toFixed(1)}" fill="#f0f9ff" stroke="#0f172a" stroke-width="1.2" />
      <rect x="${(ox + boxW / 2 - b4 / 2).toFixed(1)}" y="${(oy + b1).toFixed(1)}" width="${b4.toFixed(1)}" height="${(boxH - 2 * b1).toFixed(1)}" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.2" />
      <rect x="${(ox + boxW / 2 + b4 / 2).toFixed(1)}" y="${(oy + b1).toFixed(1)}" width="${((boxW - 2 * b1 - b4) / 2).toFixed(1)}" height="${(boxH - 2 * b1).toFixed(1)}" fill="#cbd5e1" stroke="#0f172a" stroke-width="1.2" />
      <rect x="${(ox + boxW / 2 + b4 / 2 + b2).toFixed(1)}" y="${(oy + b1 + b2).toFixed(1)}" width="${Math.max(20, (boxW - 2 * b1 - b4) / 2 - 2 * b2).toFixed(1)}" height="${Math.max(24, boxH - 2 * (b1 + b2)).toFixed(1)}" fill="#f0f9ff" stroke="#0f172a" stroke-width="1.2" />
      <text class="halo" x="${(ox + boxW * 0.27).toFixed(1)}" y="${(oy + boxH / 2).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="16" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">I</text>
      <text class="halo" x="${(ox + boxW * 0.73).toFixed(1)}" y="${(oy + boxH / 2).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="16" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">II</text>
      <text class="halo-sm" x="${(ox + boxW / 2).toFixed(1)}" y="${(oy + boxH / 2).toFixed(1)}" text-anchor="middle" dominant-baseline="central" font-size="9.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">5</text>
    `;

  const infoBoxX = ox + boxW + 34;
  const infoBoxW = W - infoBoxX - 18;
  const infoRows: Array<[string, string]> = [
    ['Оконный блок:', `${win.windowDef.id} (Вариант ${win.windowDef.typeScheme})`],
    ['Профиль:', win.windowDef.profileSystem],
    ['Стеклопакет:', win.windowDef.glazingType],
    ['Габариты H × B:', `${d.H} × ${d.B} мм`],
    ['Коробка:', `b₁ = ${d.b1} мм${isVar2 ? `, b₁' = ${d.b1_prime} мм` : ''}`],
    ['Створка / импост:', `b₂ = ${d.b2} мм; b₄ = ${d.b4} мм`],
    ['Площадь окна Fок:', `${fmtComma(win.area_total, 4)} м²`],
    ['Светопрозр. Fсв:', `${fmtComma(win.area_transparent, 4)} м² (Rсв = ${fmtComma(win.R_transparent, 2)})`],
    ['Непрозр. Fнепр:', `${fmtComma(win.area_opaque, 4)} м² (Rнепр = ${fmtComma(win.R_opaque, 2)})`],
    ['Приведенное Rт.ок:', `${fmtComma(win.R_actual, 2)} м²·°С/Вт`],
  ];
  const infoBoxH = 34 + infoRows.length * 22 + 8;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  ${SHARED_HATCH_DEFS}
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />
  <rect x="6" y="6" width="${W - 12}" height="${H - 12}" fill="none" stroke="#cbd5e1" stroke-width="0.9" />
  <text x="18" y="26" font-size="13" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Конструктивная схема оконного блока ${esc(win.windowDef.id)} (Вариант ${esc(win.windowDef.typeScheme)}, по рис. 6.1–6.2 Шибеко)</text>

  ${innerFrameSvg}

  <!-- Габаритный размер H слева -->
  <line x1="${ox - 32}" y1="${oy}" x2="${ox}" y2="${oy}" stroke="#0f172a" stroke-width="0.8" />
  <line x1="${ox - 32}" y1="${oy + boxH}" x2="${ox}" y2="${oy + boxH}" stroke="#0f172a" stroke-width="0.8" />
  <line x1="${ox - 24}" y1="${oy - 6}" x2="${ox - 24}" y2="${oy + boxH + 6}" stroke="#0f172a" stroke-width="1" />
  ${dimTick(ox - 24, oy)}
  ${dimTick(ox - 24, oy + boxH)}
  <text class="halo-sm" x="${ox - 34}" y="${oy + boxH / 2}" text-anchor="middle" font-size="11.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a" transform="rotate(-90 ${ox - 34} ${oy + boxH / 2})">H = ${d.H} мм</text>

  <!-- Габаритный размер B снизу -->
  <line x1="${ox}" y1="${oy + boxH}" x2="${ox}" y2="${oy + boxH + 30}" stroke="#0f172a" stroke-width="0.8" />
  <line x1="${ox + boxW}" y1="${oy + boxH}" x2="${ox + boxW}" y2="${oy + boxH + 30}" stroke="#0f172a" stroke-width="0.8" />
  <line x1="${ox - 6}" y1="${oy + boxH + 24}" x2="${ox + boxW + 6}" y2="${oy + boxH + 24}" stroke="#0f172a" stroke-width="1" />
  ${dimTick(ox, oy + boxH + 24)}
  ${dimTick(ox + boxW, oy + boxH + 24)}
  <text class="halo-sm" x="${ox + boxW / 2}" y="${oy + boxH + 17}" text-anchor="middle" font-size="11.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">B = ${d.B} мм</text>

  <!-- Таблица характеристик справа -->
  <rect x="${infoBoxX}" y="${oy}" width="${infoBoxW}" height="${infoBoxH}" rx="4" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.95" />
  <rect x="${infoBoxX}" y="${oy}" width="${infoBoxW}" height="28" rx="4" fill="#e2e8f0" />
  <text x="${infoBoxX + 12}" y="${oy + 18}" font-size="11.2" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Характеристики оконного блока</text>
  ${infoRows
    .map(([k, v], i) => {
      const ry = oy + 46 + i * 22;
      const isLast = i === infoRows.length - 1;
      return `
        ${i > 0 ? `<line x1="${infoBoxX + 8}" y1="${ry - 14}" x2="${infoBoxX + infoBoxW - 8}" y2="${ry - 14}" stroke="#e2e8f0" stroke-width="0.7" />` : ''}
        <text x="${infoBoxX + 12}" y="${ry}" font-size="10.6" font-weight="${isLast ? 'bold' : 'normal'}" font-family="${FONT_SERIF}" fill="#334155">${esc(k)}</text>
        <text x="${infoBoxX + 132}" y="${ry}" font-size="10.6" font-weight="${isLast ? 'bold' : 'normal'}" font-family="${FONT_SERIF}" fill="#0f172a">${esc(v.length > 34 ? `${v.slice(0, 33)}…` : v)}</text>
      `;
    })
    .join('')}
</svg>`;
}

/**
 * Рис. 4.2 — Расчетная схема здания к определению воздухопроницаемости окон (по рис. 6.4 Шибеко)
 */
export function generateBuildingAirflowDrawingSvg(calc: FullCourseworkCalculation): string {
  const win = calc.window;
  const N = calc.cipher.floorsCount;
  const W = 780;
  const H = 318;

  const bx = 188;
  const bw = 166;
  const groundY = 266;
  const bldgH = 178;
  const topRoofY = groundY - bldgH;
  const plinthH = 22;
  const atticH = win.hasAttic ? 20 : 0;
  const shaftH = 18;
  const floorsAreaH = bldgH - plinthH - atticH;
  const floorsToDraw = Math.min(N, 7);
  const floorStep = floorsAreaH / floorsToDraw;

  const floorsSvg: string[] = [];
  for (let i = 0; i < floorsToDraw; i++) {
    const fy = groundY - plinthH - (i + 1) * floorStep;
    floorsSvg.push(
      `<line x1="${bx}" y1="${fy.toFixed(1)}" x2="${bx + bw}" y2="${fy.toFixed(1)}" stroke="#475569" stroke-width="0.75" stroke-dasharray="4 2.5" />`
    );
    floorsSvg.push(
      `<rect x="${bx - 2.5}" y="${(fy + floorStep * 0.22).toFixed(1)}" width="5.5" height="${(floorStep * 0.54).toFixed(1)}" fill="#e0f2fe" stroke="#0f172a" stroke-width="1" />`
    );
  }

  const infoBoxX = bx + bw + 82;
  const infoBoxW = W - infoBoxX - 18;
  const rightNotes = [
    `Число этажей: N = ${N}; Hэт = ${fmtComma(win.floorHeight, 2)} м`,
    `Высота цоколя: hцок = ${fmtComma(win.h_plinth, 2)} м`,
    win.hasAttic
      ? `Чердак: +2,0 м; вентшахта: +${fmtComma(win.shaftHeight, 1)} м`
      : `Без чердака (0 м); вентшахта: +${fmtComma(win.shaftHeight, 1)} м`,
    `H = ${fmtComma(win.h_plinth, 2)}+${N}·${fmtComma(win.floorHeight, 2)}${win.hasAttic ? '+2,0' : ''}+${fmtComma(win.shaftHeight, 1)} = ${fmtComma(win.H_building, 2)} м`,
    `Ширина (глубина): d = ${fmtComma(win.buildingDepth, 2)} м`,
    `Отношение H/d = ${fmtComma(win.H_over_d, 2)}`,
    `Наветр. cн = +${fmtComma(win.c_n, 2)}; подветр. cп = ${fmtComma(win.c_p, 4)}`,
    `Перепад Δc = cн − cп = ${fmtComma(win.delta_c, 4)}`,
  ];
  const infoBoxH = 34 + rightNotes.length * 22 + 8;

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  ${SHARED_HATCH_DEFS}
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />
  <rect x="6" y="6" width="${W - 12}" height="${H - 12}" fill="none" stroke="#cbd5e1" stroke-width="0.9" />
  <text x="18" y="26" font-size="13" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Расчетная схема здания для определения воздухопроницаемости окон (по рис. 6.4 Шибеко)</text>

  <!-- Земля -->
  <rect x="${bx - 88}" y="${groundY}" width="${bw + 158}" height="12" fill="url(#hatch-soil)" />
  <line x1="${bx - 88}" y1="${groundY}" x2="${bx + bw + 70}" y2="${groundY}" stroke="#0f172a" stroke-width="1.8" />

  <!-- Вентшахта -->
  <rect x="${bx + bw * 0.42}" y="${topRoofY - shaftH}" width="26" height="${shaftH}" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.3" />
  <!-- Контур здания -->
  <rect x="${bx}" y="${topRoofY}" width="${bw}" height="${bldgH}" fill="#f8fafc" stroke="#0f172a" stroke-width="1.6" />
  ${win.hasAttic ? `<rect x="${bx}" y="${topRoofY}" width="${bw}" height="${atticH}" fill="#e2e8f0" stroke="#0f172a" stroke-width="1.1" />` : ''}
  <!-- Цоколь -->
  <rect x="${bx}" y="${groundY - plinthH}" width="${bw}" height="${plinthH}" fill="url(#hatch-concrete)" stroke="#0f172a" stroke-width="1.2" />
  ${floorsSvg.join('\n  ')}

  <!-- Ветровой напор слева (c_н) -->
  <line x1="${bx - 76}" y1="${topRoofY + 54}" x2="${bx - 12}" y2="${topRoofY + 54}" stroke="#0f172a" stroke-width="1.5" marker-end="url(#arrow-black)" />
  <line x1="${bx - 76}" y1="${topRoofY + 96}" x2="${bx - 12}" y2="${topRoofY + 96}" stroke="#0f172a" stroke-width="1.5" marker-end="url(#arrow-black)" />
  <line x1="${bx - 76}" y1="${topRoofY + 138}" x2="${bx - 12}" y2="${topRoofY + 138}" stroke="#0f172a" stroke-width="1.5" marker-end="url(#arrow-black)" />
  <text class="halo-sm" x="${bx - 45}" y="${topRoofY + 42}" text-anchor="middle" font-size="11" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Ветер vср</text>
  <text class="halo-sm" x="${bx - 45}" y="${topRoofY + 78}" text-anchor="middle" font-size="10.4" font-family="${FONT_SERIF}" fill="#1e293b">cн = +${esc(fmtComma(win.c_n, 1))}</text>

  <!-- Подветренная сторона справа (c_п) -->
  <line x1="${bx + bw + 10}" y1="${topRoofY + 92}" x2="${bx + bw + 64}" y2="${topRoofY + 92}" stroke="#0f172a" stroke-width="1.3" stroke-dasharray="5 2.5" marker-end="url(#arrow-black)" />
  <text class="halo-sm" x="${bx + bw + 37}" y="${topRoofY + 80}" text-anchor="middle" font-size="10.4" font-family="${FONT_SERIF}" fill="#1e293b">cп = ${esc(fmtComma(win.c_p, 2))}</text>

  <!-- Размер общей высоты H -->
  <line x1="${bx - 118}" y1="${topRoofY - shaftH}" x2="${bx + bw * 0.42}" y2="${topRoofY - shaftH}" stroke="#0f172a" stroke-width="0.7" stroke-dasharray="3 2" />
  <line x1="${bx - 108}" y1="${topRoofY - shaftH - 5}" x2="${bx - 108}" y2="${groundY + 5}" stroke="#0f172a" stroke-width="1" />
  ${dimTick(bx - 108, topRoofY - shaftH)}
  ${dimTick(bx - 108, groundY)}
  <text class="halo-sm" x="${bx - 118}" y="${((topRoofY - shaftH + groundY) / 2).toFixed(1)}" text-anchor="middle" font-size="11.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a" transform="rotate(-90 ${bx - 118} ${((topRoofY - shaftH + groundY) / 2).toFixed(1)})">H = ${esc(fmtComma(win.H_building, 2))} м</text>

  <!-- Размер глубины d снизу -->
  <line x1="${bx}" y1="${groundY + 12}" x2="${bx}" y2="${groundY + 36}" stroke="#0f172a" stroke-width="0.8" />
  <line x1="${bx + bw}" y1="${groundY + 12}" x2="${bx + bw}" y2="${groundY + 36}" stroke="#0f172a" stroke-width="0.8" />
  <line x1="${bx - 6}" y1="${groundY + 28}" x2="${bx + bw + 6}" y2="${groundY + 28}" stroke="#0f172a" stroke-width="1" />
  ${dimTick(bx, groundY + 28)}
  ${dimTick(bx + bw, groundY + 28)}
  <text class="halo-sm" x="${bx + bw / 2}" y="${groundY + 23}" text-anchor="middle" font-size="11.2" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">d = ${esc(fmtComma(win.buildingDepth, 2))} м</text>

  <!-- Контрастные подписи на цоколе и чердаке с белой подложкой -->
  <rect x="${bx + bw / 2 - 48}" y="${groundY - plinthH + 4}" width="96" height="14" rx="2" fill="#ffffff" fill-opacity="0.92" />
  <text class="halo-sm" x="${bx + bw / 2}" y="${groundY - plinthH + 14.5}" text-anchor="middle" font-size="9.8" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">hцок = ${esc(fmtComma(win.h_plinth, 2))} м</text>
  ${
    win.hasAttic
      ? `<rect x="${bx + bw / 2 - 44}" y="${topRoofY + 3}" width="88" height="14" rx="2" fill="#ffffff" fill-opacity="0.88" />
  <text class="halo-sm" x="${bx + bw / 2}" y="${topRoofY + 13.5}" text-anchor="middle" font-size="9.8" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Чердак 2,0 м</text>`
      : ''
  }

  <!-- Карточка данных справа -->
  <rect x="${infoBoxX}" y="54" width="${infoBoxW}" height="${infoBoxH}" rx="4" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.95" />
  <rect x="${infoBoxX}" y="54" width="${infoBoxW}" height="28" rx="4" fill="#e2e8f0" />
  <text x="${infoBoxX + 12}" y="72" font-size="11.2" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">Геометрия и аэродинамика</text>
  ${rightNotes
    .map(
      (txt, i) => `
      ${i > 0 ? `<line x1="${infoBoxX + 8}" y1="${86 + i * 22}" x2="${infoBoxX + infoBoxW - 8}" y2="${86 + i * 22}" stroke="#e2e8f0" stroke-width="0.7" />` : ''}
      <text x="${infoBoxX + 12}" y="${100 + i * 22}" font-size="10.6" font-weight="${i === 3 || i === rightNotes.length - 1 ? 'bold' : 'normal'}" font-family="${FONT_SERIF}" fill="#0f172a">${esc(txt)}</text>`
    )
    .join('\n  ')}
</svg>`;
}

/**
 * Академический график тепловлажностного режима (t, E, e по сечению конструкции):
 * пропорциональный разрез слоев со штриховкой, две оси (E/e слева, t справа),
 * кривые E(x), e(x), t(x), подписи значений с белой обводкой и защитой от наложений.
 */
export function generateMoistureRegimeGraphSvg(
  calc: FullCourseworkCalculation,
  target: 'wall' | 'roof' | 'basement',
  titleSuffix?: string
): string {
  const W = 860;
  const plotX = 86;
  const plotY = 82;
  const plotW = 682;
  const plotH = 290;
  const plotRight = plotX + plotW;
  const plotBottom = plotY + plotH;

  const tempDec = calc.internalConditions.roundTemperaturesToOneDecimal ? 1 : 2;

  let title = '';
  let profile = calc.wall.crossSectionProfile;
  let layersForStrips: Array<{ name: string; thicknessMm: number; hatch: string; isVb?: boolean }> = [];

  if (target === 'wall') {
    title = `График тепловлажностного режима наружной стены ${calc.wall.construction.id} (t, E, e)`;
    profile = calc.wall.crossSectionProfile;
    layersForStrips = calc.wall.layers.map((l) => ({
      name: l.materialName || l.name,
      thicknessMm: Math.round(l.thickness * 1000 * 10) / 10,
      hatch: classifyMaterialHatch(
        `${l.name} ${l.materialName}`,
        l.isVaporBarrier,
        l.lambda <= 0.08 && l.thickness >= 0.03
      ),
      isVb: l.isVaporBarrier,
    }));
  } else if (target === 'roof') {
    title = `График тепловлажностного режима покрытия ${calc.roof.construction.id} — сечение по пустоте (t, E, e)`;
    profile = calc.roof.voidSection.crossSectionProfile;
    const h = calc.roof.hollowCore.height;
    const d = calc.roof.hollowCore.voidDiameter;
    const flange = Math.round(((h - d) / 2) * 10) / 10;
    layersForStrips = [];
    for (const l of calc.roof.layers) {
      if (l.isHollowSlab || l.name.toLowerCase().includes('многопустотная')) {
        layersForStrips.push({ name: 'Полка ж/б', thicknessMm: flange, hatch: 'url(#hatch-concrete)' });
        layersForStrips.push({ name: 'Возд. пустота', thicknessMm: d, hatch: 'none' });
        layersForStrips.push({ name: 'Полка ж/б', thicknessMm: flange, hatch: 'url(#hatch-concrete)' });
      } else {
        layersForStrips.push({
          name: l.materialName || l.name,
          thicknessMm: Math.round(l.thickness * 1000 * 10) / 10,
          hatch: classifyMaterialHatch(
            `${l.name} ${l.materialName}`,
            l.isVaporBarrier,
            l.lambda <= 0.08 && l.thickness >= 0.03
          ),
          isVb: l.isVaporBarrier,
        });
      }
    }
  } else {
    title = `График тепловлажностного режима перекрытия над техподпольем ${calc.basement.construction.id} (t, E, e)`;
    profile = calc.basement.crossSectionProfile;
    layersForStrips = calc.basement.layers.map((l) => ({
      name: l.materialName || l.name,
      thicknessMm: Math.round(l.thickness * 1000 * 10) / 10,
      hatch: classifyMaterialHatch(
        `${l.name} ${l.materialName}`,
        l.isVaporBarrier,
        l.lambda <= 0.08 && l.thickness >= 0.03
      ),
      isVb: l.isVaporBarrier,
    }));
  }

  if (titleSuffix) {
    title = `${title} — ${titleSuffix}`;
  }

  const pts = profile.length > 2 ? profile.slice(1, profile.length - 1) : profile;
  const totalMm = Math.max(1, pts[pts.length - 1]?.coord_x_mm ?? 100);

  // Диапазоны осей с комфортным запасом сверху/снизу под подписи точек
  const allP = pts.flatMap((p) => [p.E_sat, p.e_partial]);
  const rawMaxP = Math.max(2000, ...allP);
  const pStep = rawMaxP > 2800 ? 500 : 400;
  const maxP = Math.ceil((rawMaxP * 1.14) / pStep) * pStep;
  const minP = 0;

  const allT = pts.map((p) => p.temp_heating);
  const rawMinT = Math.min(-4, ...allT);
  const rawMaxT = Math.max(20, ...allT);
  const minT = Math.floor((rawMinT - 2) / 2) * 2;
  const maxT = Math.ceil((rawMaxT + 2) / 2) * 2;

  const mapX = (mm: number) => plotX + (mm / totalMm) * plotW;
  const mapP = (val: number) => plotBottom - ((val - minP) / (maxP - minP)) * plotH;
  const mapT = (val: number) => plotBottom - ((val - minT) / (maxT - minT)) * plotH;

  // 1. Полосы слоев конструкции со светлой штриховкой (под кривыми)
  let accMm = 0;
  const stripsSvg: string[] = [];
  const layerCalloutsSvg: string[] = [];
  const stripMids: Array<{ midX: number; sw: number; label: string; mmText: string }> = [];

  layersForStrips.forEach((st, idx) => {
    const x1 = mapX(accMm);
    const x2 = mapX(Math.min(totalMm, accMm + st.thicknessMm));
    const sw = Math.max(2, x2 - x1);
    const fillBg = st.isVb
      ? '#bae6fd'
      : st.hatch === 'none'
        ? '#ffffff'
        : idx % 2 === 0
          ? '#f8fafc'
          : '#f1f5f9';
    stripsSvg.push(
      `<rect x="${x1.toFixed(1)}" y="${plotY}" width="${sw.toFixed(1)}" height="${plotH}" fill="${fillBg}" />`
    );
    if (st.hatch !== 'none') {
      stripsSvg.push(
        `<rect x="${x1.toFixed(1)}" y="${plotY}" width="${sw.toFixed(1)}" height="${plotH}" fill="${st.hatch}" opacity="0.14" />`
      );
    }
    stripsSvg.push(
      `<line x1="${x2.toFixed(1)}" y1="${plotY}" x2="${x2.toFixed(1)}" y2="${plotBottom}" stroke="#64748b" stroke-width="0.75" stroke-dasharray="3 2.5" />`
    );

    stripMids.push({
      midX: (x1 + x2) / 2,
      sw,
      label: st.isVb ? 'ПИ' : String(idx + 1),
      mmText: fmtComma(st.thicknessMm, st.thicknessMm < 10 ? 1 : 0),
    });
    accMm += st.thicknessMm;
  });

  // Разводим номера слоев сверху (показываем все, включая тонкие ПИ!)
  const topStripXs = resolve1DPositions(
    stripMids.map((s) => s.midX),
    18,
    plotX + 6,
    plotRight - 6
  );
  stripMids.forEach((sm, idx) => {
    const tx = topStripXs[idx];
    const ty = plotY - (sm.sw < 16 && idx % 2 === 1 ? 21 : 9);
    if (Math.abs(tx - sm.midX) > 3 || sm.sw < 16) {
      layerCalloutsSvg.push(
        `<line x1="${sm.midX.toFixed(1)}" y1="${plotY}" x2="${tx.toFixed(1)}" y2="${ty + 2}" stroke="#64748b" stroke-width="0.6" />`
      );
    }
    layerCalloutsSvg.push(
      `<text class="halo-sm" x="${tx.toFixed(1)}" y="${ty}" text-anchor="middle" font-size="10" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">${esc(sm.label)}</text>`
    );
    if (sm.sw >= 22) {
      layerCalloutsSvg.push(
        `<text class="halo-sm" x="${sm.midX.toFixed(1)}" y="${plotBottom + 15}" text-anchor="middle" font-size="9.5" font-family="${FONT_SERIF}" fill="#334155">${esc(sm.mmText)}</text>`
      );
    }
  });

  // 2. Горизонтальная сетка по оси P (слева) и метки оси t (справа)
  const gridSvg: string[] = [];
  const pTicksCount = Math.round((maxP - minP) / pStep);
  for (let i = 0; i <= pTicksCount; i++) {
    const pv = minP + i * pStep;
    const py = mapP(pv);
    gridSvg.push(
      `<line x1="${plotX}" y1="${py.toFixed(1)}" x2="${plotRight}" y2="${py.toFixed(1)}" stroke="#cbd5e1" stroke-width="0.65" />`
    );
    gridSvg.push(
      `<text x="${plotX - 9}" y="${(py + 3.6).toFixed(1)}" text-anchor="end" font-size="10.8" font-family="${FONT_SERIF}" fill="#1e3a8a">${pv}</text>`
    );
  }

  const tRange = maxT - minT;
  const tStep = tRange > 24 ? 4 : 2;
  for (let tv = minT; tv <= maxT; tv += tStep) {
    const ty = mapT(tv);
    const isZero = tv === 0;
    if (isZero) {
      gridSvg.push(
        `<line x1="${plotX}" y1="${ty.toFixed(1)}" x2="${plotRight}" y2="${ty.toFixed(1)}" stroke="#64748b" stroke-width="1" stroke-dasharray="6 3" />`
      );
    }
    gridSvg.push(
      `<line x1="${plotRight}" y1="${ty.toFixed(1)}" x2="${plotRight + 6}" y2="${ty.toFixed(1)}" stroke="#0f766e" stroke-width="1.05" />`
    );
    gridSvg.push(
      `<text x="${plotRight + 10}" y="${(ty + 3.6).toFixed(1)}" text-anchor="start" font-size="10.8" font-family="${FONT_SERIF}" fill="#0f766e">${tv > 0 ? `+${tv}` : tv}</text>`
    );
  }

  // 3. Координаты кривых E(x), e(x), t(x) и зона конденсации
  const coordsE = pts.map((p) => ({ x: mapX(p.coord_x_mm), y: mapP(p.E_sat), val: p.E_sat, p }));
  const coordsEv = pts.map((p) => ({ x: mapX(p.coord_x_mm), y: mapP(p.e_partial), val: p.e_partial, p }));
  const coordsT = pts.map((p) => ({ x: mapX(p.coord_x_mm), y: mapT(p.temp_heating), val: p.temp_heating, p }));

  const polyE = coordsE.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const polyEv = coordsEv.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const polyT = coordsT.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');

  const hasCond = pts.some((p) => p.delta_margin < 0);
  const condPolygonsSvg: string[] = [];
  if (hasCond) {
    for (let i = 0; i < pts.length - 1; i++) {
      const e1 = pts[i].e_partial;
      const E1 = pts[i].E_sat;
      const e2 = pts[i + 1].e_partial;
      const E2 = pts[i + 1].E_sat;
      if (e1 >= E1 || e2 >= E2) {
        const x1 = coordsE[i].x;
        const x2 = coordsE[i + 1].x;
        const yE1 = coordsE[i].y;
        const yE2 = coordsE[i + 1].y;
        const ye1 = coordsEv[i].y;
        const ye2 = coordsEv[i + 1].y;
        const top1 = Math.min(yE1, ye1);
        const top2 = Math.min(yE2, ye2);
        const bot1 = Math.max(yE1, ye1);
        const bot2 = Math.max(yE2, ye2);
        condPolygonsSvg.push(
          `<polygon points="${x1.toFixed(1)},${top1.toFixed(1)} ${x2.toFixed(1)},${top2.toFixed(1)} ${x2.toFixed(1)},${bot2.toFixed(1)} ${x1.toFixed(1)},${bot1.toFixed(1)}" fill="#ef4444" fill-opacity="0.22" stroke="#dc2626" stroke-width="0.7" stroke-dasharray="3 2" />`
        );
      }
    }
  }

  // 4. Точки и бесколлизионные 2D-подписи сечений с белым ореолом
  const markersSvg: string[] = [];
  const placedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];

  const tryPlaceLabel = (
    cx: number,
    anchorY: number,
    text: string,
    anchor: 'start' | 'middle' | 'end',
    color: string,
    bold: boolean,
    preferredOffsets: number[],
    force = false
  ) => {
    const estW = Math.max(24, text.length * 5.6);
    const estH = 11.5;
    const x1 = anchor === 'start' ? cx + 2 : anchor === 'end' ? cx - estW - 2 : cx - estW / 2;
    const x2 = x1 + estW;
    const tx = anchor === 'start' ? cx + 3 : anchor === 'end' ? cx - 3 : cx;

    const overlaps = (yBase: number) => {
      const y1 = yBase - estH + 2;
      const y2 = yBase + 2;
      if (y1 < plotY + 2 || y2 > plotBottom - 2) return true;
      return placedBoxes.some(
        (b) => !(x2 + 2 < b.x1 || x1 - 2 > b.x2 || y2 + 1.5 < b.y1 || y1 - 1.5 > b.y2)
      );
    };

    let chosenY: number | null = null;
    for (const dy of preferredOffsets) {
      const cand = anchorY + dy;
      if (!overlaps(cand)) {
        chosenY = cand;
        break;
      }
    }
    if (chosenY === null && force) {
      chosenY = Math.max(plotY + 12, Math.min(plotBottom - 4, anchorY + preferredOffsets[0]));
    }
    if (chosenY !== null) {
      placedBoxes.push({ x1, y1: chosenY - estH + 2, x2, y2: chosenY + 2 });
      markersSvg.push(
        `<text class="halo" x="${tx.toFixed(1)}" y="${chosenY.toFixed(1)}" text-anchor="${anchor}" font-size="9.6" ${bold ? 'font-weight="bold"' : ''} font-family="${FONT_SERIF}" fill="${color}">${esc(text)}</text>`
      );
    }
  };

  // Сначала рисуем засечки и маркеры для всех точек
  let lastSecNumX = -999;
  pts.forEach((pt, idx) => {
    const cx = coordsE[idx].x;
    const yE = coordsE[idx].y;
    const ye = coordsEv[idx].y;
    const yt = coordsT[idx].y;

    markersSvg.push(
      `<line x1="${cx.toFixed(1)}" y1="${plotBottom}" x2="${cx.toFixed(1)}" y2="${plotBottom + 5}" stroke="#0f172a" stroke-width="1" />`
    );
    const isEdge = idx === 0 || idx === pts.length - 1;
    if (isEdge || (cx - lastSecNumX >= 18 && plotRight - cx >= 14)) {
      markersSvg.push(
        `<text class="halo-sm" x="${cx.toFixed(1)}" y="${plotBottom + 30}" text-anchor="middle" font-size="9.6" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">${idx + 1}</text>`
      );
      lastSecNumX = cx;
    }

    markersSvg.push(
      `<circle cx="${cx.toFixed(1)}" cy="${yE.toFixed(1)}" r="3.6" fill="#1d4ed8" stroke="#ffffff" stroke-width="1" />`
    );
    markersSvg.push(
      `<rect x="${(cx - 3.2).toFixed(1)}" y="${(ye - 3.2).toFixed(1)}" width="6.4" height="6.4" fill="#dc2626" stroke="#ffffff" stroke-width="1" />`
    );
    markersSvg.push(
      `<circle cx="${cx.toFixed(1)}" cy="${yt.toFixed(1)}" r="3.2" fill="#0f766e" stroke="#ffffff" stroke-width="1" />`
    );
    void pt;
  });

  // Приоритет размещения подписей: сначала края (0 и n-1), затем середина утеплителя, затем остальные
  const order = pts
    .map((p, i) => ({ i, prio: i === 0 || i === pts.length - 1 ? 0 : p.isInsulationMidpoint ? 1 : 2 }))
    .sort((a, b) => a.prio - b.prio || a.i - b.i)
    .map((o) => o.i);

  for (const idx of order) {
    const pt = pts[idx];
    const cx = coordsE[idx].x;
    const yE = coordsE[idx].y;
    const ye = coordsEv[idx].y;
    const yt = coordsT[idx].y;
    const isEdge = idx === 0 || idx === pts.length - 1;
    const anchor: 'start' | 'middle' | 'end' =
      idx === 0 ? 'start' : idx === pts.length - 1 ? 'end' : 'middle';

    tryPlaceLabel(
      cx,
      yE,
      fmtComma(pt.E_sat, 1),
      anchor,
      '#1d4ed8',
      true,
      [-9, -18, 15, 24, -27],
      isEdge
    );
    tryPlaceLabel(
      cx,
      ye,
      fmtComma(pt.e_partial, 1),
      anchor,
      '#b91c1c',
      true,
      [15, -9, 24, -19, 33],
      isEdge
    );
    tryPlaceLabel(
      cx,
      yt,
      `${fmtComma(pt.temp_heating, tempDec)}°`,
      anchor,
      '#0f766e',
      false,
      [-9, 15, -20, 25, -30],
      isEdge
    );
  }

  // 5. Легенда, статус и ПОЛНАЯ переносимая расшифровка слоёв (без грубой обрезки)
  const legendY = plotBottom + 62;
  const statusText = hasCond
    ? 'Вывод: обнаружена зона возможной конденсации (e ≥ E) — требуется пароизоляция'
    : 'Вывод: условие e < E выполняется во всех сечениях (конденсация исключена)';
  const statusColor = hasCond ? '#b91c1c' : '#047857';

  const shortLayerName = (raw: string) =>
    raw
      .replace(/Затирка из сложного раствора/i, 'Затирка')
      .replace(/Цементно-песчаная стяжка/i, 'ЦП стяжка')
      .replace(/Железобетонная плита.*/i, 'Ж/б плита');

  const fullLayersLegend =
    'Слои: ' +
    layersForStrips
      .map(
        (s, i) =>
          `${s.isVb ? 'ПИ' : i + 1}—${shortLayerName(s.name)} (${fmtComma(s.thicknessMm, s.thicknessMm < 10 ? 1 : 0)} мм)`
      )
      .join('; ');
  const legendTextLines = wrapTextLines(fullLayersLegend, 128, 3);
  const H = Math.max(500, legendY + 34 + legendTextLines.length * 14 + 16);

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  ${SHARED_HATCH_DEFS}
  <rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff" />
  <rect x="6" y="6" width="${W - 12}" height="${H - 12}" fill="none" stroke="#94a3b8" stroke-width="1" />

  <!-- Заголовок -->
  <text x="${W / 2}" y="28" text-anchor="middle" font-size="13.5" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f172a">${esc(title)}</text>
  <text x="${plotX}" y="48" font-size="10.8" font-family="${FONT_SERIF}" fill="#334155">Внутри: tв = ${esc(fmtComma(calc.internalConditions.t_v, 1))} °C, φв = ${calc.internalConditions.phi_v}%</text>
  <text x="${plotRight}" y="48" text-anchor="end" font-size="10.8" font-family="${FONT_SERIF}" fill="#334155">${target === 'basement' ? `Техподполье: tп = ${esc(fmtComma(calc.basement.crawlSpaceTemp_t_p, 2))} °C, φп = ${calc.basement.crawlSpaceRH}%` : `Снаружи: tн.от = ${esc(fmtComma(calc.climate.t_heating_period, 1))} °C, φн.от = ${calc.climate.rh_heating_period}%`}</text>

  <!-- Полосы конструкции и сетка -->
  ${stripsSvg.join('\n  ')}
  ${gridSvg.join('\n  ')}
  ${condPolygonsSvg.join('\n  ')}

  <!-- Рамка поля графика -->
  <rect x="${plotX}" y="${plotY}" width="${plotW}" height="${plotH}" fill="none" stroke="#0f172a" stroke-width="1.6" />

  <!-- Подписи слоев сверху и толщин снизу -->
  ${layerCalloutsSvg.join('\n  ')}

  <!-- Подписи осей -->
  <text x="24" y="${(plotY + plotH / 2).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="bold" font-family="${FONT_SERIF}" fill="#1e3a8a" transform="rotate(-90 24 ${(plotY + plotH / 2).toFixed(1)})">Давление водяного пара E, e, Па</text>
  <text x="${W - 22}" y="${(plotY + plotH / 2).toFixed(1)}" text-anchor="middle" font-size="12" font-weight="bold" font-family="${FONT_SERIF}" fill="#0f766e" transform="rotate(90 ${W - 22} ${(plotY + plotH / 2).toFixed(1)})">Температура t, °C</text>
  <text x="${plotX + plotW / 2}" y="${plotBottom + 45}" text-anchor="middle" font-size="10.5" font-family="${FONT_SERIF}" fill="#0f172a">Толщины слоёв δ (мм) и номера расчётных сечений 1…${pts.length} (Σδ = ${esc(fmtComma(totalMm, 0))} мм)</text>

  <!-- Кривые E(x), e(x), t(x) -->
  <polyline points="${polyE}" fill="none" stroke="#1d4ed8" stroke-width="2.6" stroke-linejoin="round" />
  <polyline points="${polyEv}" fill="none" stroke="#dc2626" stroke-width="2.5" stroke-linejoin="round" />
  <polyline points="${polyT}" fill="none" stroke="#0f766e" stroke-width="2.3" stroke-dasharray="7 3.5" stroke-linejoin="round" />

  <!-- Маркеры и подписи точек -->
  ${markersSvg.join('\n  ')}

  <!-- Легенда в светлой полосе -->
  <rect x="${plotX}" y="${legendY - 12}" width="${plotW}" height="24" rx="4" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.8" />
  <line x1="${plotX + 12}" y1="${legendY}" x2="${plotX + 40}" y2="${legendY}" stroke="#1d4ed8" stroke-width="2.6" />
  <circle cx="${plotX + 26}" cy="${legendY}" r="3.4" fill="#1d4ed8" />
  <text x="${plotX + 46}" y="${legendY + 3.8}" font-size="10.5" font-family="${FONT_SERIF}" fill="#0f172a">E(x) — насыщенный пар, Па</text>

  <line x1="${plotX + 228}" y1="${legendY}" x2="${plotX + 256}" y2="${legendY}" stroke="#dc2626" stroke-width="2.5" />
  <rect x="${plotX + 239}" y="${legendY - 3}" width="6" height="6" fill="#dc2626" />
  <text x="${plotX + 262}" y="${legendY + 3.8}" font-size="10.5" font-family="${FONT_SERIF}" fill="#0f172a">e(x) — парциальное давление, Па</text>

  <line x1="${plotX + 476}" y1="${legendY}" x2="${plotX + 504}" y2="${legendY}" stroke="#0f766e" stroke-width="2.3" stroke-dasharray="7 3.5" />
  <circle cx="${plotX + 490}" cy="${legendY}" r="3" fill="#0f766e" />
  <text x="${plotX + 510}" y="${legendY + 3.8}" font-size="10.5" font-family="${FONT_SERIF}" fill="#0f172a">t(x) — температура, °C</text>

  <!-- Статус и расшифровка слоёв -->
  <text x="${plotX}" y="${legendY + 26}" font-size="10.4" font-weight="bold" font-family="${FONT_SERIF}" fill="${statusColor}">${esc(statusText)}</text>
  ${legendTextLines
    .map(
      (ln, li) =>
        `<text x="${plotX}" y="${legendY + 42 + li * 14}" font-size="9.5" font-family="${FONT_SERIF}" fill="#334155">${esc(ln)}</text>`
    )
    .join('\n  ')}
</svg>`;
}

/**
 * Растеризация SVG-чертежа в PNG (Uint8Array) для вставки в Microsoft Word (.docx).
 * В Node-окружении (без DOM Canvas) безопасно возвращает null.
 */
export async function svgToPngBytes(
  svgMarkup: string,
  widthPx = 1100,
  heightPx = 460
): Promise<Uint8Array | null> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return null;
  }
  return new Promise((resolve) => {
    try {
      const svgBlob = new Blob([svgMarkup], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = widthPx;
          canvas.height = heightPx;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            URL.revokeObjectURL(url);
            resolve(null);
            return;
          }
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, widthPx, heightPx);
          ctx.drawImage(img, 0, 0, widthPx, heightPx);
          canvas.toBlob(async (blob) => {
            URL.revokeObjectURL(url);
            if (!blob) {
              resolve(null);
              return;
            }
            const buf = await blob.arrayBuffer();
            resolve(new Uint8Array(buf));
          }, 'image/png');
        } catch {
          URL.revokeObjectURL(url);
          resolve(null);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve(null);
      };
      img.src = url;
    } catch {
      resolve(null);
    }
  });
}
