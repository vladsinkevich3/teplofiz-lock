/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Генератор нативных бинарных файлов AutoCAD 2024 (.dwg, версия AC1032 / R2018–R2026)
 * и резервного ASCII DXF (.dxf, AC1032) на базе @node-projects/acad-ts.
 *
 * Структура чертежа строго соответствует пошаговой инструкции приложения:
 *  - Масштаб 1:1 в миллиметрах (ширина W = Σδ мм, высота рамки H = высота чертежа, мм).
 *  - Левый нижний угол рамки графика строго привязан к мировому нулю #0,0 (для одиночного чертежа).
 *  - Порядок прорисовки (от заднего плана к переднему):
 *      1) Штриховка слоев (слой «Штриховка», ACI 9, 0.13 мм)
 *      2) Зона возможной конденсации (слой «Зона_конденсации», ACI 1, 0.15 мм)
 *      3) Границы слоев разреза (слой «Разрез_Слои», ACI 7, 0.25 мм)
 *      4) Сетка, оси и засечки МАССИВПРЯМОУГ (слой «Сетка_Оси», ACI 8, 0.15 мм)
 *      5) Основная рамка W × H (слой «Рамка», ACI 7, 0.50 мм)
 *      6) Полилинии График_t (красный, 0.35 мм), График_E_нас (синий, 0.35 мм),
 *         График_e_парц (оранжевый пунктир DASHED, 0.35 мм)
 *      7) Текстовые подписи MText с маскировкой фона (слой «Подписи», UseDrawingWindowColor)
 */

import {
  ACadVersion,
  AttachmentPointType,
  BackgroundFillFlags,
  CadDocument,
  Circle,
  Color,
  DwgWriter,
  DxfWriter,
  Layer,
  Line,
  LineType,
  LineTypeSegment,
  LineWeightType,
  LwPolyline,
  LwPolylineVertex,
  MText,
  XY,
  XYZ,
} from '@node-projects/acad-ts';
import { FullCourseworkCalculation } from '../logic/calculations';
import {
  AutoCadScaleSettings,
  DEFAULT_AUTOCAD_SETTINGS,
  DEFAULT_PTP_AUTOCAD_SETTINGS,
  buildAutoCadCoordinates,
  extractSurfaceProfilePoints,
} from '../logic/autocadExport';

export type AutoCadDwgTarget = 'wall' | 'roof_void' | 'basement';

interface CadLayerSet {
  hatch: Layer;
  condensation: Layer;
  section: Layer;
  grid: Layer;
  frame: Layer;
  graphT: Layer;
  graphE: Layer;
  graphEv: Layer;
  labels: Layer;
  dimensions: Layer;
}

interface StripDef {
  numLabel: string;
  name: string;
  thicknessMm: number;
  kind: 'concrete' | 'brick' | 'insulation' | 'wood' | 'plaster' | 'roofing' | 'vb' | 'air';
}

function fmtRu(val: number, digits = 1): string {
  if (!Number.isFinite(val)) return '0';
  return val.toFixed(digits).replace('.', ',');
}

function fmtMm(mm: number): string {
  if (mm < 10) return fmtRu(mm, 1);
  return String(Math.round(mm));
}

function classifyStripKind(
  name: string,
  isVaporBarrier?: boolean,
  isInsulation?: boolean
): StripDef['kind'] {
  if (isVaporBarrier) return 'vb';
  const low = name.toLowerCase();
  if (low.includes('пустот') || low.includes('воздушн')) return 'air';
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
    return 'insulation';
  }
  if (
    low.includes('кирпич') ||
    low.includes('кладк') ||
    low.includes('камн') ||
    low.includes('блок') ||
    low.includes('газосил')
  ) {
    return 'brick';
  }
  if (low.includes('железобетон') || low.includes('ж/б') || low.includes('бетон') || low.includes('панел')) {
    return 'concrete';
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
    return 'wood';
  }
  if (
    low.includes('рубероид') ||
    low.includes('гидроизол') ||
    low.includes('битум') ||
    low.includes('кров') ||
    low.includes('линолеум') ||
    low.includes('плитка')
  ) {
    return 'roofing';
  }
  return 'plaster';
}

function createDashedLineType(name: string, dashMm: number, gapMm: number, desc: string): LineType {
  const lt = new LineType(name);
  lt.description = desc;
  const s1 = new LineTypeSegment();
  s1.length = dashMm;
  const s2 = new LineTypeSegment();
  s2.length = -Math.abs(gapMm);
  lt.addSegment(s1);
  lt.addSegment(s2);
  return lt;
}

function initDocumentLayers(doc: CadDocument): CadLayerSet {
  // Назначаем TrueType-шрифт arial.ttf для стиля Standard, чтобы кириллица
  // и символ «°» гарантированно отображались в AutoCAD 2024 без «???».
  try {
    const styles = doc.textStyles as Iterable<{ name?: string; filename?: string }> | undefined;
    if (styles) {
      for (const st of styles) {
        if (st && (st.name?.toLowerCase() === 'standard' || !st.filename)) {
          st.filename = 'arial.ttf';
        }
      }
    }
  } catch {
    // Оставляем стиль по умолчанию
  }

  const dashed = createDashedLineType('DASHED', 8, 4, 'Пунктирная __ __ __');
  const dashDot = createDashedLineType('GRID_DASH', 4, 4, 'Тонкая штриховая _ _ _');
  try {
    doc.lineTypes?.add(dashed);
  } catch {
    // Уже существует в таблице типов линий
  }
  try {
    doc.lineTypes?.add(dashDot);
  } catch {
    // Уже существует
  }

  const makeLayer = (
    name: string,
    colorIndex: number,
    lineWeight: LineWeightType,
    lineType?: LineType
  ): Layer => {
    const lay = new Layer(name);
    lay.color = new Color(colorIndex);
    lay.lineWeight = lineWeight;
    if (lineType) {
      lay.lineType = lineType;
    }
    doc.layers?.add(lay);
    return lay;
  };

  return {
    hatch: makeLayer('Штриховка', 9, LineWeightType.W13),
    condensation: makeLayer('Зона_конденсации', 1, LineWeightType.W15),
    section: makeLayer('Разрез_Слои', 7, LineWeightType.W25),
    grid: makeLayer('Сетка_Оси', 8, LineWeightType.W15),
    frame: makeLayer('Рамка', 7, LineWeightType.W50),
    graphT: makeLayer('График_t', 1, LineWeightType.W35), // Красный, 0.35 мм
    graphE: makeLayer('График_E_нас', 5, LineWeightType.W35), // Синий, 0.35 мм (насыщ. пар E)
    graphEv: makeLayer('График_e_парц', 30, LineWeightType.W35, dashed), // Оранжевый пунктир, 0.35 мм (парц. давл. e)
    dimensions: makeLayer('Размеры', 7, LineWeightType.W18),
    labels: makeLayer('Подписи', 7, LineWeightType.W18),
  };
}

function addLine(doc: CadDocument, layer: Layer, x1: number, y1: number, x2: number, y2: number, colorIdx?: number) {
  const ln = new Line(new XYZ(x1, y1, 0), new XYZ(x2, y2, 0));
  ln.layer = layer;
  if (colorIdx !== undefined) ln.color = new Color(colorIdx);
  doc.entities?.add(ln);
}

function addRectPolyline(
  doc: CadDocument,
  layer: Layer,
  x: number,
  y: number,
  w: number,
  h: number,
  constantWidth = 0
) {
  const pl = new LwPolyline();
  pl.layer = layer;
  pl.isClosed = true;
  if (constantWidth > 0) pl.constantWidth = constantWidth;
  pl.vertices.push(new LwPolylineVertex(new XY(x, y)));
  pl.vertices.push(new LwPolylineVertex(new XY(x + w, y)));
  pl.vertices.push(new LwPolylineVertex(new XY(x + w, y + h)));
  pl.vertices.push(new LwPolylineVertex(new XY(x, y + h)));
  doc.entities?.add(pl);
}

function addPolyline(
  doc: CadDocument,
  layer: Layer,
  pts: Array<[number, number]>,
  constantWidth = 0,
  isClosed = false
) {
  if (pts.length < 2) return;
  const pl = new LwPolyline();
  pl.layer = layer;
  pl.isClosed = isClosed;
  if (constantWidth > 0) pl.constantWidth = constantWidth;
  for (const [x, y] of pts) {
    pl.vertices.push(new LwPolylineVertex(new XY(x, y)));
  }
  doc.entities?.add(pl);
}

function addCircle(doc: CadDocument, layer: Layer, cx: number, cy: number, r: number, colorIdx?: number) {
  const c = new Circle(new XYZ(cx, cy, 0), r);
  c.layer = layer;
  if (colorIdx !== undefined) c.color = new Color(colorIdx);
  doc.entities?.add(c);
}

function addArrowHead(
  doc: CadDocument,
  layer: Layer,
  tipX: number,
  tipY: number,
  dirX: number,
  dirY: number,
  length: number,
  halfWidth: number,
  colorIdx?: number
) {
  const bx = tipX - dirX * length;
  const by = tipY - dirY * length;
  const px = -dirY * halfWidth;
  const py = dirX * halfWidth;
  const pl = new LwPolyline();
  pl.layer = layer;
  pl.isClosed = true;
  pl.constantWidth = Math.max(0.4, halfWidth * 0.25);
  if (colorIdx !== undefined) pl.color = new Color(colorIdx);
  pl.vertices.push(new LwPolylineVertex(new XY(tipX, tipY)));
  pl.vertices.push(new LwPolylineVertex(new XY(bx + px, by + py)));
  pl.vertices.push(new LwPolylineVertex(new XY(bx - px, by - py)));
  doc.entities?.add(pl);
}

interface PlacedLabelBox {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function computeOverlapArea(a: PlacedLabelBox, b: PlacedLabelBox): number {
  const ox = Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1));
  const oy = Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1));
  return ox * oy;
}

function buildTextBox(
  x: number,
  y: number,
  text: string,
  height: number,
  attach: AttachmentPointType,
  pad: number
): PlacedLabelBox {
  const w = Math.max(height * 1.4, text.length * height * 0.62) + pad * 2;
  const h = height * 1.28 + pad * 2;
  let x1 = x - w / 2;
  if (
    attach === AttachmentPointType.TopLeft ||
    attach === AttachmentPointType.MiddleLeft ||
    attach === AttachmentPointType.BottomLeft
  ) {
    x1 = x - pad;
  } else if (
    attach === AttachmentPointType.TopRight ||
    attach === AttachmentPointType.MiddleRight ||
    attach === AttachmentPointType.BottomRight
  ) {
    x1 = x - w + pad;
  }

  let y1 = y - h / 2;
  if (
    attach === AttachmentPointType.BottomLeft ||
    attach === AttachmentPointType.BottomCenter ||
    attach === AttachmentPointType.BottomRight
  ) {
    y1 = y - pad;
  } else if (
    attach === AttachmentPointType.TopLeft ||
    attach === AttachmentPointType.TopCenter ||
    attach === AttachmentPointType.TopRight
  ) {
    y1 = y - h + pad;
  }
  return { x1, y1, x2: x1 + w, y2: y1 + h };
}

function placeStaggeredLabel(
  placed: PlacedLabelBox[],
  anchorX: number,
  anchorY: number,
  text: string,
  height: number,
  preferredSign: 1 | -1,
  edgeMode: 'left' | 'right' | 'center',
  k: number,
  minY: number,
  maxY: number
): { x: number; y: number; attach: AttachmentPointType } {
  const pad = 1.6 * k;
  const dySteps = [8, 17, 26, 35, 45, 56, 68, 82].map((v) => v * k);
  const dxSteps =
    edgeMode === 'left'
      ? [0, 12 * k, 24 * k, -10 * k]
      : edgeMode === 'right'
        ? [0, -12 * k, -24 * k, 10 * k]
        : [0, 11 * k, -11 * k, 22 * k, -22 * k];

  const getAttach = (sign: 1 | -1): AttachmentPointType => {
    if (sign > 0) {
      if (edgeMode === 'left') return AttachmentPointType.BottomLeft;
      if (edgeMode === 'right') return AttachmentPointType.BottomRight;
      return AttachmentPointType.BottomCenter;
    }
    if (edgeMode === 'left') return AttachmentPointType.TopLeft;
    if (edgeMode === 'right') return AttachmentPointType.TopRight;
    return AttachmentPointType.TopCenter;
  };

  let best: { x: number; y: number; attach: AttachmentPointType; box: PlacedLabelBox; cost: number } | null = null;
  const signs: Array<1 | -1> = preferredSign > 0 ? [1, -1] : [-1, 1];

  for (const dy of dySteps) {
    for (const sign of signs) {
      for (const dx of dxSteps) {
        const cx = anchorX + dx;
        const cy = anchorY + sign * dy;
        const attach = getAttach(sign);
        const box = buildTextBox(cx, cy, text, height, attach, pad);
        let overlap = 0;
        for (const p of placed) {
          overlap += computeOverlapArea(box, p);
        }
        const outPenalty =
          (box.y1 < minY ? (minY - box.y1) * 6 : 0) + (box.y2 > maxY ? (box.y2 - maxY) * 6 : 0);
        const distPenalty = Math.abs(dy) * 0.12 + Math.abs(dx) * 0.28 + (sign === preferredSign ? 0 : 1.5 * k);
        const cost = overlap * 100 + outPenalty + distPenalty;

        if (overlap === 0 && outPenalty === 0) {
          placed.push(box);
          return { x: cx, y: cy, attach };
        }
        if (!best || cost < best.cost) {
          best = { x: cx, y: cy, attach, box, cost };
        }
      }
    }
  }

  const chosen = best!;
  placed.push(chosen.box);
  return { x: chosen.x, y: chosen.y, attach: chosen.attach };
}

function addMText(
  doc: CadDocument,
  layer: Layer,
  x: number,
  y: number,
  text: string,
  height: number,
  opts: {
    attach?: AttachmentPointType;
    mask?: boolean;
    colorIdx?: number;
    width?: number;
    rotation?: number;
  } = {}
) {
  const mt = new MText();
  mt.layer = layer;
  mt.insertPoint = new XYZ(x, y, 0);
  mt.value = text;
  mt.height = height;
  mt.attachmentPoint = opts.attach ?? AttachmentPointType.MiddleCenter;
  mt.rectangleWidth = opts.width ?? 0;
  if (opts.rotation) {
    mt.rotation = opts.rotation;
  }
  if (opts.mask) {
    mt.backgroundFillFlags = BackgroundFillFlags.UseDrawingWindowColor;
    mt.backgroundScale = 1.25;
  }
  if (opts.colorIdx !== undefined) {
    mt.color = new Color(opts.colorIdx);
  }
  doc.entities?.add(mt);
}

/**
 * Рисует аккуратную клиппированную векторную штриховку прямоугольника (x0, y0, w, h)
 * на слое «Штриховка» — 100% совместимо с AutoCAD 2024 без ошибок контуров HATCH.
 */
function addClippedHatch(
  doc: CadDocument,
  layer: Layer,
  x0: number,
  y0: number,
  w: number,
  h: number,
  kind: StripDef['kind'],
  stepBase: number
) {
  if (w < 1.2 || h < 2 || kind === 'air') return;
  const x1 = x0 + w;
  const y1 = y0 + h;

  const drawDiag = (step: number, slope: 1 | -1) => {
    if (slope === 1) {
      // y - x = c
      const cMin = y0 - x1;
      const cMax = y1 - x0;
      for (let c = cMin + step; c < cMax; c += step) {
        const ax = Math.max(x0, y0 - c);
        const bx = Math.min(x1, y1 - c);
        if (bx - ax > 0.3) {
          addLine(doc, layer, ax, ax + c, bx, bx + c);
        }
      }
    } else {
      // y + x = c
      const cMin = y0 + x0;
      const cMax = y1 + x1;
      for (let c = cMin + step; c < cMax; c += step) {
        const ax = Math.max(x0, c - y1);
        const bx = Math.min(x1, c - y0);
        if (bx - ax > 0.3) {
          addLine(doc, layer, ax, c - ax, bx, c - bx);
        }
      }
    }
  };

  if (kind === 'insulation') {
    const s = Math.max(stepBase * 1.15, Math.min(28, w * 0.45));
    drawDiag(Math.max(12, s), 1);
    drawDiag(Math.max(12, s), -1);
  } else if (kind === 'concrete') {
    drawDiag(Math.max(14, stepBase * 1.25), 1);
  } else if (kind === 'brick') {
    drawDiag(Math.max(12, stepBase), 1);
    drawDiag(Math.max(24, stepBase * 2), 1);
  } else if (kind === 'wood') {
    const sy = Math.max(16, stepBase * 1.4);
    for (let y = y0 + sy; y < y1 - 2; y += sy) {
      addLine(doc, layer, x0, y, x1, y);
    }
  } else if (kind === 'roofing' || kind === 'vb') {
    const sy = Math.max(8, stepBase * 0.55);
    for (let y = y0 + sy; y < y1 - 1; y += sy) {
      addLine(doc, layer, x0, y, x1, y);
    }
  } else {
    // Штукатурка / стяжка — редкая штриховка 45°
    drawDiag(Math.max(18, stepBase * 1.5), -1);
  }
}

function getTargetStripsAndMeta(calc: FullCourseworkCalculation, target: AutoCadDwgTarget): {
  title: string;
  figNum: string;
  rightEnvLabel: string;
  strips: StripDef[];
  profile: FullCourseworkCalculation['wall']['crossSectionProfile'];
} {
  if (target === 'wall') {
    return {
      title: `График тепловлажностного режима наружной стены ${calc.wall.construction.id}`,
      figNum: 'Рис. 2.2',
      rightEnvLabel: `Снаружи: tн.от = ${fmtRu(calc.climate.t_heating_period, 1)}°C, φн.от = ${calc.climate.rh_heating_period}%`,
      profile: calc.wall.crossSectionProfile,
      strips: calc.wall.layers.map((l, i) => ({
        numLabel: l.isVaporBarrier ? 'ПИ' : String(i + 1),
        name: l.materialName || l.name,
        thicknessMm: Math.round(l.thickness * 1000 * 10) / 10,
        kind: classifyStripKind(
          `${l.name} ${l.materialName}`,
          l.isVaporBarrier,
          !l.isVaporBarrier && l.lambda <= 0.08 && l.thickness >= 0.02
        ),
      })),
    };
  }
  if (target === 'roof_void') {
    const h = calc.roof.hollowCore.height;
    const d = calc.roof.hollowCore.voidDiameter;
    const flange = Math.round(((h - d) / 2) * 10) / 10;
    const strips: StripDef[] = [];
    let idxCounter = 1;
    for (const l of calc.roof.layers) {
      if (l.isHollowSlab || l.name.toLowerCase().includes('многопустотная')) {
        strips.push({ numLabel: `${idxCounter}а`, name: 'Ж/б полка плиты (нижняя)', thicknessMm: flange, kind: 'concrete' });
        strips.push({ numLabel: `${idxCounter}б`, name: 'Воздушная пустота плиты', thicknessMm: d, kind: 'air' });
        strips.push({ numLabel: `${idxCounter}в`, name: 'Ж/б полка плиты (верхняя)', thicknessMm: flange, kind: 'concrete' });
        idxCounter++;
      } else {
        strips.push({
          numLabel: l.isVaporBarrier ? 'ПИ' : String(idxCounter++),
          name: l.materialName || l.name,
          thicknessMm: Math.round(l.thickness * 1000 * 10) / 10,
          kind: classifyStripKind(
            `${l.name} ${l.materialName}`,
            l.isVaporBarrier,
            !l.isVaporBarrier && l.lambda <= 0.08 && l.thickness >= 0.02
          ),
        });
      }
    }
    return {
      title: `График тепловлажностного режима покрытия ${calc.roof.construction.id} (по пустоте)`,
      figNum: calc.roof.hollowCore ? 'Рис. 3.3' : 'Рис. 3.2',
      rightEnvLabel: `Снаружи: tн.от = ${fmtRu(calc.climate.t_heating_period, 1)}°C, φн.от = ${calc.climate.rh_heating_period}%`,
      profile: calc.roof.voidSection?.crossSectionProfile || calc.roof.crossSectionProfile,
      strips,
    };
  }
  return {
    title: `График тепловлажностного режима перекрытия ПТП ${calc.basement.construction.id}`,
    figNum: 'Рис. 5.3',
    rightEnvLabel: `Техподполье: tп = ${fmtRu(calc.basement.crawlSpaceTemp_t_p, 2)}°C, φп = ${calc.basement.crawlSpaceRH}%`,
    profile: calc.basement.crossSectionProfile,
    strips: calc.basement.layers.map((l, i) => ({
      numLabel: l.isVaporBarrier ? 'ПИ' : String(i + 1),
      name: l.materialName || l.name,
      thicknessMm: Math.round(l.thickness * 1000 * 10) / 10,
      kind: classifyStripKind(
        `${l.name} ${l.materialName}`,
        l.isVaporBarrier,
        !l.isVaporBarrier && l.lambda <= 0.08 && l.thickness >= 0.02
      ),
    })),
  };
}

/**
 * Вычерчивает полный график тепловлажностного режима (t, E, e) с разрезом 1:1 в мм.
 * Левый нижний угол рамки графика размещается точно в (ox, oy).
 */
function drawMoistureGraphBlock(
  doc: CadDocument,
  layers: CadLayerSet,
  calc: FullCourseworkCalculation,
  target: AutoCadDwgTarget,
  rawSettings: Partial<AutoCadScaleSettings>,
  ox = 0,
  oy = 0
): { totalWidthMm: number; frameWidthMm: number; frameHeightMm: number } {
  const meta = getTargetStripsAndMeta(calc, target);
  const surfacePts = extractSurfaceProfilePoints(meta.profile);
  const fallback = target === 'basement' ? DEFAULT_PTP_AUTOCAD_SETTINGS : DEFAULT_AUTOCAD_SETTINGS;
  const data = buildAutoCadCoordinates(surfacePts, { ...fallback, ...rawSettings });
  const W = Math.max(100, data.frameWidthMm);
  const H = data.settings.frameHeightMm;
  const k = Math.max(0.45, H / 500); // масштаб высот текста относительно эталона H = 500 мм
  const tempDec = calc.internalConditions.roundTemperaturesToOneDecimal ? 1 : 2;

  // 1. ЗАДНИЙ ПЛАН: Штриховка слоев разреза 1:1 (в миллиметрах)
  let accX = 0;
  for (const st of meta.strips) {
    const sw = Math.max(0, Math.min(W - accX, st.thicknessMm));
    if (sw > 0.4) {
      addClippedHatch(doc, layers.hatch, ox + accX, oy, sw, H, st.kind, 18 * k);
    }
    accX += st.thicknessMm;
  }

  // 2. Зона возможной конденсации (e >= E)
  const hasCond = data.rows.some((r) => r.e >= r.E);
  if (hasCond) {
    for (let i = 0; i < data.rows.length - 1; i++) {
      const a = data.rows[i];
      const b = data.rows[i + 1];
      if (a.e >= a.E || b.e >= b.E) {
        addPolyline(
          doc,
          layers.condensation,
          [
            [ox + a.xMm, oy + a.yE],
            [ox + b.xMm, oy + b.yE],
            [ox + b.xMm, oy + b.y_e],
            [ox + a.xMm, oy + a.y_e],
          ],
          0,
          true
        );
        // Поперечные риски внутри зоны конденсации
        const segW = b.xMm - a.xMm;
        const steps = Math.max(2, Math.floor(segW / (12 * k)));
        for (let s = 1; s < steps; s++) {
          const t = s / steps;
          const xx = ox + a.xMm + segW * t;
          const yy1 = oy + a.yE + (b.yE - a.yE) * t;
          const yy2 = oy + a.y_e + (b.y_e - a.y_e) * t;
          addLine(doc, layers.condensation, xx, yy1, xx, yy2);
        }
      }
    }
  }

  // 3. Границы слоев разреза (вертикальные линии) + размерная цепь толщин снизу
  // Выделяем просторную полосу под нижней гранью рамки для номеров точек (т.1..т.N),
  // значений координаты x (мм) и подписи оси X, чтобы ничего не накладывалось на размеры δ_i.
  const dimY = oy - 78 * k;
  const totalDimY = oy - 104 * k;
  const tickR = 4 * k;
  addLine(doc, layers.dimensions, ox - 8 * k, dimY, ox + W + 8 * k, dimY);
  addLine(doc, layers.dimensions, ox - 8 * k, totalDimY, ox + W + 8 * k, totalDimY);

  accX = 0;
  meta.strips.forEach((st, idx) => {
    const x0 = ox + accX;
    const x1 = ox + Math.min(W, accX + st.thicknessMm);
    const sw = x1 - x0;
    const midX = (x0 + x1) / 2;

    if (idx > 0) {
      addLine(doc, layers.section, x0, oy, x0, oy + H);
    }

    // Выносная линия и засечка размера (начинаются ниже полосы подписи оси X)
    addLine(doc, layers.dimensions, x0, oy - 62 * k, x0, dimY - 8 * k);
    addLine(doc, layers.dimensions, x0 - tickR, dimY - tickR, x0 + tickR, dimY + tickR);
    if (idx === meta.strips.length - 1) {
      addLine(doc, layers.dimensions, x1, oy - 62 * k, x1, dimY - 8 * k);
      addLine(doc, layers.dimensions, x1 - tickR, dimY - tickR, x1 + tickR, dimY + tickR);
    }

    // Номер слоя сверху рамки (с разведением узких слоев по 2 ярусам)
    const numShelfY = oy + H + (sw < 18 * k && idx % 2 === 1 ? 24 * k : 11 * k);
    addMText(doc, layers.labels, midX, numShelfY, st.numLabel, 8.5 * k, {
      attach: AttachmentPointType.BottomCenter,
      mask: true,
    });
    if (sw < 18 * k && idx % 2 === 1) {
      addLine(doc, layers.dimensions, midX, oy + H, midX, numShelfY - 2 * k);
    }

    // Подпись толщины δ_i (мм)
    if (sw >= 10 * k || st.thicknessMm >= 1) {
      const dimLabelY = sw < 18 * k && idx % 2 === 1 ? dimY - 9 * k : dimY + 7 * k;
      addMText(doc, layers.dimensions, midX, dimLabelY, fmtMm(st.thicknessMm), 7.0 * k, {
        attach: AttachmentPointType.MiddleCenter,
        mask: true,
      });
    }

    accX += st.thicknessMm;
  });

  // Общая толщина Σδ
  addLine(doc, layers.dimensions, ox, dimY - 8 * k, ox, totalDimY - 8 * k);
  addLine(doc, layers.dimensions, ox + W, dimY - 8 * k, ox + W, totalDimY - 8 * k);
  addLine(doc, layers.dimensions, ox - tickR, totalDimY - tickR, ox + tickR, totalDimY + tickR);
  addLine(doc, layers.dimensions, ox + W - tickR, totalDimY - tickR, ox + W + tickR, totalDimY + tickR);
  addMText(
    doc,
    layers.dimensions,
    ox + W / 2,
    totalDimY + 8 * k,
    `Σδ = ${fmtMm(W)} мм (ширина рамки W, 1:1)`,
    8.5 * k,
    { attach: AttachmentPointType.BottomCenter, mask: true }
  );

  // Вертикальный размер высоты рамки H = высота чертежа (вынесен правее подписи оси E)
  const hDimX = ox + W + 114 * k;
  addLine(doc, layers.dimensions, ox + W + 80 * k, oy, hDimX + 8 * k, oy);
  addLine(doc, layers.dimensions, ox + W + 80 * k, oy + H, hDimX + 8 * k, oy + H);
  addLine(doc, layers.dimensions, hDimX, oy - 6 * k, hDimX, oy + H + 6 * k);
  addLine(doc, layers.dimensions, hDimX - tickR, oy - tickR, hDimX + tickR, oy + tickR);
  addLine(doc, layers.dimensions, hDimX - tickR, oy + H - tickR, hDimX + tickR, oy + H + tickR);
  addMText(
    doc,
    layers.dimensions,
    hDimX + 12 * k,
    oy + H / 2,
    `H = ${fmtMm(H)} мм (высота рамки = высота чертежа)`,
    8 * k,
    { attach: AttachmentPointType.MiddleCenter, rotation: Math.PI / 2, mask: true }
  );

  // 4. Оси, стрелки, подписи осей и ВСЕ значения делений (как при команде МАССИВПРЯМОУГ)
  const tickLen = 8 * k;
  const arrowExt = 15 * k;

  // Левая вертикальная ось — Температура t, °C (ACI 1)
  addLine(doc, layers.grid, ox, oy + H, ox, oy + H + arrowExt, 1);
  addArrowHead(doc, layers.grid, ox, oy + H + arrowExt, 0, 1, 8 * k, 2.8 * k, 1);

  const tLabelEvery = data.tTickCount > 45 ? 2 : 1;
  for (let i = 0; i < data.tTickCount; i++) {
    const tVal = data.settings.tMin + i * data.settings.tTickStepDeg;
    const y = oy + ((tVal - data.settings.tMin) / Math.max(0.1, data.settings.tMax - data.settings.tMin)) * H;
    if (y > oy + H + 0.5) break;
    addLine(doc, layers.grid, ox - tickLen, y, ox, y, 1);
    const isZero = Math.abs(tVal) < 1e-6;
    if (isZero || i % Math.max(2, tLabelEvery * 2) === 0) {
      addLine(doc, layers.grid, ox, y, ox + W, y, isZero ? 1 : 8);
    }
    if (i % tLabelEvery === 0 || i === data.tTickCount - 1) {
      const sign = tVal > 0 ? '+' : '';
      const txt = `${sign}${Number.isInteger(tVal) ? tVal : fmtRu(tVal, 1)}°C`;
      addMText(doc, layers.labels, ox - tickLen - 5 * k, y, txt, 6.8 * k, {
        attach: AttachmentPointType.MiddleRight,
        colorIdx: 1,
      });
    }
  }
  addMText(doc, layers.labels, ox - 8 * k, oy + H + 18 * k, 't, °C', 9.2 * k, {
    attach: AttachmentPointType.BottomRight,
    colorIdx: 1,
  });
  addMText(doc, layers.labels, ox - tickLen - 46 * k, oy + H / 2, 'Температура t, °C', 9.2 * k, {
    attach: AttachmentPointType.MiddleCenter,
    rotation: Math.PI / 2,
    colorIdx: 1,
    mask: true,
  });

  // Правая вертикальная ось — Упругость / парц. давление пара E, e, Па (ACI 5)
  addLine(doc, layers.grid, ox + W, oy + H, ox + W, oy + H + arrowExt, 5);
  addArrowHead(doc, layers.grid, ox + W, oy + H + arrowExt, 0, 1, 8 * k, 2.8 * k, 5);

  const eLabelEvery = data.eTickCount > 45 ? 2 : 1;
  for (let i = 0; i < data.eTickCount; i++) {
    const eVal = data.settings.eMin + i * data.settings.eTickStepPa;
    const y = oy + ((eVal - data.settings.eMin) / Math.max(1, data.settings.eMax - data.settings.eMin)) * H;
    if (y > oy + H + 0.5) break;
    addLine(doc, layers.grid, ox + W, y, ox + W + tickLen, y, 5);
    if (i % eLabelEvery === 0 || i === data.eTickCount - 1) {
      addMText(doc, layers.labels, ox + W + tickLen + 5 * k, y, `${Math.round(eVal)}`, 6.8 * k, {
        attach: AttachmentPointType.MiddleLeft,
        colorIdx: 5,
      });
    }
  }
  addMText(doc, layers.labels, ox + W + 8 * k, oy + H + 18 * k, 'E, e, Па', 9.2 * k, {
    attach: AttachmentPointType.BottomLeft,
    colorIdx: 5,
  });
  addMText(
    doc,
    layers.labels,
    ox + W + tickLen + 48 * k,
    oy + H / 2,
    'Упругость / парц. давление пара E, e, Па',
    8.8 * k,
    {
      attach: AttachmentPointType.MiddleCenter,
      rotation: Math.PI / 2,
      colorIdx: 5,
      mask: true,
    }
  );

  // Нижняя горизонтальная ось X — координата x, мм
  addLine(doc, layers.grid, ox + W, oy, ox + W + arrowExt + 6 * k, oy, 7);
  addArrowHead(doc, layers.grid, ox + W + arrowExt + 6 * k, oy, 1, 0, 8 * k, 2.8 * k, 7);
  addMText(doc, layers.labels, ox + W + arrowExt + 10 * k, oy - 2 * k, 'x, мм', 7.8 * k, {
    attach: AttachmentPointType.TopLeft,
    mask: true,
  });
  addMText(
    doc,
    layers.labels,
    ox + W / 2,
    oy - 51 * k,
    'Координата x, мм (от внутренней поверхности τв к наружной τн)',
    8.0 * k,
    {
      attach: AttachmentPointType.TopCenter,
      mask: true,
    }
  );

  // Вертикальная линия середины утеплителя
  for (const r of data.rows) {
    if (r.isMidpoint) {
      addLine(doc, layers.grid, ox + r.xMm, oy, ox + r.xMm, oy + H, 40);
    }
  }

  // 5. Основная рамка графика W × H (левый нижний угол в #0,0)
  addRectPolyline(doc, layers.frame, ox, oy, W, H, 1.2 * k);

  // Маркер начала координат #0,0
  addCircle(doc, layers.frame, ox, oy, 3.5 * k, 4);
  if (ox === 0 && oy === 0) {
    addMText(doc, layers.labels, ox - 10 * k, oy - 10 * k, '#0,0', 7.2 * k, {
      attach: AttachmentPointType.TopRight,
      colorIdx: 4,
      mask: true,
    });
  }

  // 6. Полилинии График_t, График_E, График_e (ширина линии 0.35 мм по слою + постоянная ширина для чёткости)
  const polyWidth = 1.6 * k;
  addPolyline(
    doc,
    layers.graphT,
    data.rows.map((r) => [ox + r.xMm, oy + r.yT]),
    polyWidth
  );
  addPolyline(
    doc,
    layers.graphE,
    data.rows.map((r) => [ox + r.xMm, oy + r.yE]),
    polyWidth
  );
  addPolyline(
    doc,
    layers.graphEv,
    data.rows.map((r) => [ox + r.xMm, oy + r.y_e]),
    polyWidth * 0.9
  );

  // 7. ВСЕ узлы полилиний, ВСЕ номера точек (т.1..т.N), ВСЕ координаты x и ВСЕ значения t, E, e
  //    с автоматическим разведением подписей без наложений и тонкими выносками.
  const placedGraphLabels: PlacedLabelBox[] = [];
  const ptTierLastX = [-1e9, -1e9, -1e9];
  const xTierLastX = [-1e9, -1e9, -1e9];
  const minAxisLabelGap = 24 * k;

  data.rows.forEach((r, idx) => {
    const px = ox + r.xMm;
    const edgeMode: 'left' | 'right' | 'center' =
      idx === 0 ? 'left' : idx === data.rows.length - 1 ? 'right' : 'center';

    // Маркеры узлов
    addCircle(doc, layers.graphT, px, oy + r.yT, 3 * k);
    addCircle(doc, layers.graphE, px, oy + r.yE, 3 * k);
    addRectPolyline(doc, layers.graphEv, px - 2.6 * k, oy + r.y_e - 2.6 * k, 5.2 * k, 5.2 * k);

    // Засечка на нижней оси X
    addLine(doc, layers.grid, px, oy, px, oy - 4.5 * k, r.isMidpoint ? 40 : 7);

    // Номер КАЖДОЙ расчётной точки (т.1 .. т.N, сер. для середины утеплителя) в 3 ярусах без пропусков
    const ptText = r.isMidpoint ? `т.${r.index} (сер.)` : `т.${r.index}`;
    const ptReqGap = r.isMidpoint ? 36 * k : minAxisLabelGap;
    let ptTier = 0;
    for (let t = 0; t < ptTierLastX.length; t++) {
      if (r.xMm - ptTierLastX[t] >= ptReqGap) {
        ptTier = t;
        break;
      }
      if (ptTierLastX[t] < ptTierLastX[ptTier]) ptTier = t;
    }
    ptTierLastX[ptTier] = r.xMm;
    const ptY = oy - (6 + ptTier * 8.5) * k;
    if (ptTier > 0) {
      addLine(doc, layers.grid, px, oy - 4.5 * k, px, ptY + 0.5 * k, 8);
    }
    addMText(doc, layers.labels, px, ptY, ptText, 5.8 * k, {
      attach: AttachmentPointType.TopCenter,
      colorIdx: r.isMidpoint ? 40 : 7,
      mask: true,
    });

    // Значение координаты x (мм) КАЖДОЙ расчётной точки на оси X (в 2 ярусах без пропусков)
    const xValText = fmtMm(r.xMm);
    let xTier = 0;
    for (let t = 0; t < 2; t++) {
      if (r.xMm - xTierLastX[t] >= 20 * k) {
        xTier = t;
        break;
      }
      if (xTierLastX[t] < xTierLastX[xTier]) xTier = t;
    }
    xTierLastX[xTier] = r.xMm;
    const xLabelY = oy - (32 + xTier * 8.2) * k;
    addMText(doc, layers.labels, px, xLabelY, xValText, 5.6 * k, {
      attach: AttachmentPointType.TopCenter,
      colorIdx: 8,
      mask: true,
    });

    // Значение E(x) (Па) — 100% точек
    const txtE = fmtRu(r.E, 1);
    const posE = placeStaggeredLabel(
      placedGraphLabels,
      px,
      oy + r.yE,
      txtE,
      6.0 * k,
      1,
      edgeMode,
      k,
      oy + 4 * k,
      oy + H - 2 * k
    );
    if (Math.hypot(posE.x - px, posE.y - (oy + r.yE)) > 11 * k) {
      addLine(doc, layers.grid, px, oy + r.yE, posE.x, posE.y, 5);
    }
    addMText(doc, layers.labels, posE.x, posE.y, txtE, 6.0 * k, {
      attach: posE.attach,
      colorIdx: 5,
      mask: true,
    });

    // Значение e(x) (Па) — 100% точек
    const txte = fmtRu(r.e, 1);
    const pose = placeStaggeredLabel(
      placedGraphLabels,
      px,
      oy + r.y_e,
      txte,
      6.0 * k,
      -1,
      edgeMode,
      k,
      oy + 4 * k,
      oy + H - 2 * k
    );
    if (Math.hypot(pose.x - px, pose.y - (oy + r.y_e)) > 11 * k) {
      addLine(doc, layers.grid, px, oy + r.y_e, pose.x, pose.y, 30);
    }
    addMText(doc, layers.labels, pose.x, pose.y, txte, 6.0 * k, {
      attach: pose.attach,
      colorIdx: 30,
      mask: true,
    });

    // Значение t(x) (°C) — 100% точек
    const txtt = `${fmtRu(r.t, tempDec)}°`;
    const prefT: 1 | -1 = r.yT >= r.yE ? 1 : -1;
    const post = placeStaggeredLabel(
      placedGraphLabels,
      px,
      oy + r.yT,
      txtt,
      6.0 * k,
      prefT,
      edgeMode,
      k,
      oy + 4 * k,
      oy + H - 2 * k
    );
    if (Math.hypot(post.x - px, post.y - (oy + r.yT)) > 11 * k) {
      addLine(doc, layers.grid, px, oy + r.yT, post.x, post.y, 1);
    }
    addMText(doc, layers.labels, post.x, post.y, txtt, 6.0 * k, {
      attach: post.attach,
      colorIdx: 1,
      mask: true,
    });
  });

  // 8. Заголовок, стороны, легенда, экспликация слоев и векторная таблица точек
  addMText(
    doc,
    layers.labels,
    ox + W / 2,
    oy + H + 72 * k,
    `${meta.figNum} – ${meta.title}`,
    12 * k,
    { attach: AttachmentPointType.BottomCenter }
  );
  addMText(
    doc,
    layers.labels,
    ox,
    oy + H + 48 * k,
    `Внутри: tв = ${fmtRu(calc.internalConditions.t_v, 1)}°C, φв = ${calc.internalConditions.phi_v}%`,
    8 * k,
    { attach: AttachmentPointType.BottomLeft }
  );
  addMText(
    doc,
    layers.labels,
    ox + W,
    oy + H + 48 * k,
    meta.rightEnvLabel,
    8 * k,
    { attach: AttachmentPointType.BottomRight }
  );

  // Легенда линий под общей размерной линией
  const legY = oy - 134 * k;
  const statusTxt = hasCond
    ? 'ВЫВОД: обнаружена зона возможной конденсации (e >= E) — требуется пароизоляция.'
    : 'ВЫВОД: условие e < E выполняется во всех сечениях — конденсация исключена.';
  const legLines: Array<[Layer, string, number]> = [
    [layers.graphT, `График_t — температура t(x), °C  (шкала: ${fmtRu(data.settings.tMin, 0)}…${fmtRu(data.settings.tMax, 0)} °C, шаг МАССИВПРЯМОУГ: ${fmtRu(data.tTickSpacingMm, 2)} мм, строк: ${data.tTickCount})`, 1],
    [layers.graphE, `График_E_нас — макс. упругость пара E(x), Па  (шкала: ${data.settings.eMin}…${data.settings.eMax} Па, шаг: ${fmtRu(data.eTickSpacingMm, 2)} мм, строк: ${data.eTickCount})`, 5],
    [layers.graphEv, 'График_e_парц — парциальное давление водяного пара e(x), Па (пунктир DASHED)', 30],
  ];
  legLines.forEach(([lay, desc, ci], i) => {
    const yy = legY - i * 16 * k;
    addPolyline(
      doc,
      lay,
      [
        [ox, yy],
        [ox + 34 * k, yy],
      ],
      polyWidth
    );
    addMText(doc, layers.labels, ox + 42 * k, yy, desc, 7.6 * k, {
      attach: AttachmentPointType.MiddleLeft,
      colorIdx: ci,
    });
  });

  const expTopY = legY - 58 * k;
  addMText(doc, layers.labels, ox, expTopY, statusTxt, 8.2 * k, {
    attach: AttachmentPointType.TopLeft,
    colorIdx: hasCond ? 1 : 3,
  });
  addMText(
    doc,
    layers.labels,
    ox,
    expTopY - 16 * k,
    `Габариты рамки (1:1 мм): W = ${fmtMm(W)} мм × H = ${fmtMm(H)} мм (высота рамки H = высота чертежа). Точка привязки: #${Math.round(ox)},${Math.round(oy)}.`,
    7.4 * k,
    { attach: AttachmentPointType.TopLeft, colorIdx: 8 }
  );

  // Экспликация слоев
  addMText(doc, layers.labels, ox, expTopY - 36 * k, 'Экспликация слоев конструкции (слева направо):', 8 * k, {
    attach: AttachmentPointType.TopLeft,
  });
  meta.strips.forEach((st, i) => {
    addMText(
      doc,
      layers.labels,
      ox + 6 * k,
      expTopY - (52 + i * 13) * k,
      `${st.numLabel} — ${st.name} (δ = ${fmtMm(st.thicknessMm)} мм)`,
      7.2 * k,
      { attach: AttachmentPointType.TopLeft }
    );
  });

  // 9. Полная векторная таблица всех расчётных точек (№ | Плоскость | x | t | E | e | Y_t | Y_E | Y_e)
  const tblTitleY = expTopY - (66 + meta.strips.length * 13) * k;
  addMText(
    doc,
    layers.labels,
    ox,
    tblTitleY,
    'Таблица расчётных точек графика (координаты AutoCAD 1:1 и физические значения):',
    8 * k,
    { attach: AttachmentPointType.TopLeft }
  );

  const colDefs: Array<{ header: string; width: number; colorIdx?: number; align?: 'left' | 'center' }> = [
    { header: '№', width: 26 * k, align: 'center' },
    { header: 'Плоскость', width: 130 * k, align: 'left' },
    { header: 'x, мм', width: 42 * k, align: 'center' },
    { header: 't, °C', width: 44 * k, colorIdx: 1, align: 'center' },
    { header: 'E, Па', width: 48 * k, colorIdx: 5, align: 'center' },
    { header: 'e, Па', width: 48 * k, colorIdx: 30, align: 'center' },
    { header: 'Y_t, мм', width: 46 * k, colorIdx: 1, align: 'center' },
    { header: 'Y_E, мм', width: 46 * k, colorIdx: 5, align: 'center' },
    { header: 'Y_e, мм', width: 46 * k, colorIdx: 30, align: 'center' },
  ];
  const tableWidth = colDefs.reduce((s, c) => s + c.width, 0);
  const rowH = 14 * k;
  const headerH = 16 * k;
  const tblTopY = tblTitleY - 14 * k;
  const tblBottomY = tblTopY - headerH - data.rows.length * rowH;

  // Внешняя рамка таблицы и шапка
  addRectPolyline(doc, layers.dimensions, ox, tblBottomY, tableWidth, headerH + data.rows.length * rowH, 0.5 * k);
  addLine(doc, layers.dimensions, ox, tblTopY - headerH, ox + tableWidth, tblTopY - headerH);

  let cx = ox;
  colDefs.forEach((col, ci) => {
    if (ci > 0) {
      addLine(doc, layers.grid, cx, tblTopY, cx, tblBottomY);
    }
    addMText(doc, layers.labels, cx + col.width / 2, tblTopY - headerH / 2, col.header, 6.2 * k, {
      attach: AttachmentPointType.MiddleCenter,
      colorIdx: col.colorIdx ?? 7,
    });
    cx += col.width;
  });

  data.rows.forEach((r, ri) => {
    const ryTop = tblTopY - headerH - ri * rowH;
    const ryMid = ryTop - rowH / 2;
    if (ri > 0) {
      addLine(doc, layers.grid, ox, ryTop, ox + tableWidth, ryTop, 8);
    }
    const isCond = r.e >= r.E;
    const planeLabel = (r.planeName || (r.isMidpoint ? 'Середина утеплителя' : `Сечение ${r.index}`)).slice(0, 28);
    const cells: Array<{ val: string; colorIdx?: number }> = [
      { val: `т.${r.index}`, colorIdx: isCond ? 1 : r.isMidpoint ? 40 : 7 },
      { val: planeLabel, colorIdx: isCond ? 1 : 7 },
      { val: fmtRu(r.xMm, 1) },
      { val: fmtRu(r.t, tempDec), colorIdx: 1 },
      { val: fmtRu(r.E, 1), colorIdx: 5 },
      { val: fmtRu(r.e, 1), colorIdx: isCond ? 1 : 30 },
      { val: fmtRu(r.yT, 2), colorIdx: 1 },
      { val: fmtRu(r.yE, 2), colorIdx: 5 },
      { val: fmtRu(r.y_e, 2), colorIdx: 30 },
    ];
    let cellX = ox;
    colDefs.forEach((col, ci) => {
      const c = cells[ci];
      const tx = col.align === 'left' ? cellX + 4 * k : cellX + col.width / 2;
      const attach = col.align === 'left' ? AttachmentPointType.MiddleLeft : AttachmentPointType.MiddleCenter;
      addMText(doc, layers.labels, tx, ryMid, c.val, 5.8 * k, {
        attach,
        colorIdx: c.colorIdx ?? 7,
      });
      cellX += col.width;
    });
  });

  return {
    totalWidthMm: Math.max(W + 280 * k, tableWidth + 120 * k),
    frameWidthMm: W,
    frameHeightMm: H,
  };
}

/**
 * Создает объект CadDocument (версия AC1032 — нативный формат AutoCAD 2018–2026 / AutoCAD 2024)
 * для одного выбранного графика тепловлажностного режима с началом рамки строго в #0,0.
 */
export function buildMoistureGraphCadDocument(
  calc: FullCourseworkCalculation,
  target: AutoCadDwgTarget,
  settings: Partial<AutoCadScaleSettings> = {}
): CadDocument {
  const doc = new CadDocument(ACadVersion.AC1032);
  const layers = initDocumentLayers(doc);
  drawMoistureGraphBlock(doc, layers, calc, target, settings, 0, 0);
  return doc;
}

/**
 * Создает единый CadDocument (AC1032 — AutoCAD 2024), содержащий все 3 графика
 * тепловлажностного режима (Стена в #0,0, Покрытие и ПТП) рядом на одном листе модели.
 */
export function buildAllMoistureGraphsCadDocument(
  calc: FullCourseworkCalculation,
  settingsMap: Partial<Record<AutoCadDwgTarget, Partial<AutoCadScaleSettings>>> = {}
): CadDocument {
  const doc = new CadDocument(ACadVersion.AC1032);
  const layers = initDocumentLayers(doc);

  let curX = 0;
  const targets: AutoCadDwgTarget[] = ['wall', 'roof_void', 'basement'];
  for (const t of targets) {
    const res = drawMoistureGraphBlock(doc, layers, calc, t, settingsMap[t] ?? {}, curX, 0);
    curX += Math.max(res.totalWidthMm, 620) + 180;
  }
  return doc;
}

/**
 * Генерирует реальный бинарный файл .dwg (AC1032 — AutoCAD 2024) для одного графика.
 */
export function buildMoistureGraphDwgBuffer(
  calc: FullCourseworkCalculation,
  target: AutoCadDwgTarget,
  settings: Partial<AutoCadScaleSettings> = {}
): Uint8Array {
  const doc = buildMoistureGraphCadDocument(calc, target, settings);
  return DwgWriter.writeToBuffer(doc);
}

/**
 * Генерирует реальный бинарный файл .dwg (AC1032 — AutoCAD 2024) со всеми 3 графиками (Стена + Покрытие + ПТП).
 */
export function buildAllMoistureGraphsDwgBuffer(
  calc: FullCourseworkCalculation,
  settingsMap: Partial<Record<AutoCadDwgTarget, Partial<AutoCadScaleSettings>>> = {}
): Uint8Array {
  const doc = buildAllMoistureGraphsCadDocument(calc, settingsMap);
  return DwgWriter.writeToBuffer(doc);
}

/**
 * Генерирует резервный текстовый ASCII DXF (.dxf, AC1032) для AutoCAD 2024 / NanoCAD / КОМПАС-3D.
 */
export function buildMoistureGraphDxfBuffer(
  calc: FullCourseworkCalculation,
  target: AutoCadDwgTarget,
  settings: Partial<AutoCadScaleSettings> = {}
): Uint8Array {
  const doc = buildMoistureGraphCadDocument(calc, target, settings);
  const buf = new Uint8Array(6 * 1024 * 1024);
  const ret = DxfWriter.writeToStream(buf, doc, false) as unknown;
  let written = typeof ret === 'number' && ret > 0 ? ret : buf.indexOf(0);
  if (written < 0) written = buf.length;
  return buf.slice(0, written);
}

function triggerBinaryDownload(bytes: Uint8Array, filename: string, mime: string) {
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {
    type: mime,
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function safeSlug(s: string): string {
  return s.replace(/\s+/g, '_').replace(/[^a-zA-Z0-9а-яА-ЯёЁ_-]/g, '').slice(0, 30);
}

export function downloadMoistureGraphDwg(
  calc: FullCourseworkCalculation,
  target: AutoCadDwgTarget,
  settings: Partial<AutoCadScaleSettings> = {}
): string {
  const idPart =
    target === 'wall'
      ? `stena_${safeSlug(calc.wall.construction.id)}`
      : target === 'roof_void'
        ? `pokrytie_${safeSlug(calc.roof.construction.id)}`
        : `ptp_${safeSlug(calc.basement.construction.id)}`;
  const h = Math.round(
    settings.frameHeightMm ??
      (target === 'basement' ? DEFAULT_PTP_AUTOCAD_SETTINGS.frameHeightMm : DEFAULT_AUTOCAD_SETTINGS.frameHeightMm)
  );
  const filename = `AutoCAD2024_${idPart}_H${h}mm.dwg`;
  const bytes = buildMoistureGraphDwgBuffer(calc, target, settings);
  triggerBinaryDownload(bytes, filename, 'application/acad');
  return filename;
}

export function downloadAllMoistureGraphsDwg(
  calc: FullCourseworkCalculation,
  settingsMap: Partial<Record<AutoCadDwgTarget, Partial<AutoCadScaleSettings>>> = {}
): string {
  const filename = `AutoCAD2024_vse_grafiki_${safeSlug(calc.climate.id)}_${safeSlug(calc.wall.construction.id)}.dwg`;
  const bytes = buildAllMoistureGraphsDwgBuffer(calc, settingsMap);
  triggerBinaryDownload(bytes, filename, 'application/acad');
  return filename;
}

export function downloadMoistureGraphDxf(
  calc: FullCourseworkCalculation,
  target: AutoCadDwgTarget,
  settings: Partial<AutoCadScaleSettings> = {}
): string {
  const idPart =
    target === 'wall'
      ? `stena_${safeSlug(calc.wall.construction.id)}`
      : target === 'roof_void'
        ? `pokrytie_${safeSlug(calc.roof.construction.id)}`
        : `ptp_${safeSlug(calc.basement.construction.id)}`;
  const h = Math.round(
    settings.frameHeightMm ??
      (target === 'basement' ? DEFAULT_PTP_AUTOCAD_SETTINGS.frameHeightMm : DEFAULT_AUTOCAD_SETTINGS.frameHeightMm)
  );
  const filename = `AutoCAD2024_${idPart}_H${h}mm.dxf`;
  const bytes = buildMoistureGraphDxfBuffer(calc, target, settings);
  triggerBinaryDownload(bytes, filename, 'application/dxf');
  return filename;
}
