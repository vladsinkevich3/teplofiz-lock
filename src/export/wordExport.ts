import {
  AlignmentType,
  BorderStyle,
  Document,
  HeadingLevel,
  ImageRun,
  Packer,
  PageBorderDisplay,
  PageBorderOffsetFrom,
  PageBorderZOrder,
  PageBreak,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import {
  FullCourseworkCalculation,
  CrossSectionTemperaturePoint,
  calculateCoursework,
} from '../logic/calculations';
import { BUILDING_TYPES } from '../data/buildingTypes';
import { WINDOW_AIR_PERMEABILITY_CLASSES } from '../data/normative';
import {
  generateWallDrawingSvg,
  generateRoofDrawingSvg,
  generateBasementSlabDrawingSvg,
  generateBasementPlanZonesSvg,
  generateWindowDrawingSvg,
  generateBuildingAirflowDrawingSvg,
  generateMoistureRegimeGraphSvg,
  svgToPngBytes,
} from '../utils/shibekoDrawings';
import { buildWordMathFromFormula } from './wordMath';

const FONT_FAMILY = 'Times New Roman';

const TABLE_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 6, color: '1E293B' },
  bottom: { style: BorderStyle.SINGLE, size: 6, color: '1E293B' },
  left: { style: BorderStyle.SINGLE, size: 6, color: '1E293B' },
  right: { style: BorderStyle.SINGLE, size: 6, color: '1E293B' },
  insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: '64748B' },
  insideVertical: { style: BorderStyle.SINGLE, size: 4, color: '64748B' },
};

function fmtNum(val: number | undefined | null, decimals = 2): string {
  if (val === undefined || val === null || Number.isNaN(val)) return '—';
  return val.toFixed(decimals).replace('.', ',');
}

function fmtTrim(val: number | undefined | null, maxDec = 4): string {
  if (val === undefined || val === null || Number.isNaN(val)) return '—';
  return Number(val.toFixed(maxDec)).toString().replace('.', ',');
}

function pText(
  text: string,
  opts?: {
    bold?: boolean;
    italic?: boolean;
    sizePt?: number;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    indentFirstLineTwips?: number;
    spaceBeforeTwips?: number;
    spaceAfterTwips?: number;
    color?: string;
  }
): Paragraph {
  const sizeHalfPt = (opts?.sizePt ?? 12) * 2;
  return new Paragraph({
    alignment: opts?.align ?? AlignmentType.JUSTIFIED,
    indent:
      opts?.indentFirstLineTwips !== undefined
        ? { firstLine: opts.indentFirstLineTwips }
        : { firstLine: 709 }, // ~1.25 см по стандарту ПЗ БНТУ
    spacing: {
      before: opts?.spaceBeforeTwips ?? 60,
      after: opts?.spaceAfterTwips ?? 80,
      line: 300,
    },
    children: [
      new TextRun({
        text,
        font: FONT_FAMILY,
        size: sizeHalfPt,
        bold: opts?.bold,
        italics: opts?.italic,
        color: opts?.color,
      }),
    ],
  });
}

function pHeading(text: string, level: 1 | 2 | 3 = 1): Paragraph {
  return new Paragraph({
    heading:
      level === 1
        ? HeadingLevel.HEADING_1
        : level === 2
        ? HeadingLevel.HEADING_2
        : HeadingLevel.HEADING_3,
    alignment: AlignmentType.LEFT,
    spacing: {
      before: level === 1 ? 260 : level === 2 ? 180 : 140,
      after: level === 1 ? 140 : level === 2 ? 100 : 80,
    },
    children: [
      new TextRun({
        text,
        font: FONT_FAMILY,
        size: level === 1 ? 28 : level === 2 ? 26 : 24,
        bold: true,
        color: '0F172A',
      }),
    ],
  });
}

function pFormula(formulaText: string, formulaNumber: string, explanation?: string): Paragraph[] {
  const res: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 110, after: explanation ? 40 : 110 },
      children: [
        buildWordMathFromFormula(formulaText),
        new TextRun({
          text: `     ${formulaNumber}`,
          font: FONT_FAMILY,
          size: 24,
          italics: true,
          color: '334155',
        }),
      ],
    }),
  ];
  if (explanation) {
    res.push(
      pText(explanation, {
        sizePt: 12,
        indentFirstLineTwips: 709,
        spaceBeforeTwips: 20,
        spaceAfterTwips: 100,
      })
    );
  }
  return res;
}

function pTableCaption(caption: string): Paragraph {
  return new Paragraph({
    alignment: AlignmentType.LEFT,
    spacing: { before: 160, after: 80 },
    children: [
      new TextRun({
        text: caption,
        font: FONT_FAMILY,
        size: 24,
        bold: true,
      }),
    ],
  });
}

function makeCell(
  text: string,
  opts?: {
    bold?: boolean;
    header?: boolean;
    result?: boolean;
    align?: (typeof AlignmentType)[keyof typeof AlignmentType];
    colSpan?: number;
    rowSpan?: number;
    sizePt?: number;
  }
): TableCell {
  const fill = opts?.header ? 'E2E8F0' : opts?.result ? 'DCFCE7' : undefined;
  return new TableCell({
    columnSpan: opts?.colSpan,
    rowSpan: opts?.rowSpan,
    verticalAlign: VerticalAlign.CENTER,
    shading: fill ? { type: ShadingType.CLEAR, color: 'auto', fill } : undefined,
    margins: { top: 60, bottom: 60, left: 80, right: 80 },
    children: [
      new Paragraph({
        alignment: opts?.align ?? AlignmentType.CENTER,
        spacing: { before: 20, after: 20, line: 240 },
        children: [
          new TextRun({
            text,
            font: FONT_FAMILY,
            size: (opts?.sizePt ?? 10) * 2,
            bold: opts?.bold || opts?.header || opts?.result,
          }),
        ],
      }),
    ],
  });
}

async function makeDrawingBlocks(
  svg: string,
  caption: string,
  widthPx = 680,
  heightPx = 290
): Promise<Paragraph[]> {
  const pngBytes = await svgToPngBytes(svg, widthPx * 2, heightPx * 2);
  if (!pngBytes) {
    return [];
  }
  const targetWidthPt = 580;
  const targetHeightPt = Math.round((targetWidthPt * heightPx) / widthPx);
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 40 },
      children: [
        new ImageRun({
          type: 'png',
          data: pngBytes,
          transformation: {
            width: targetWidthPt,
            height: targetHeightPt,
          },
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 20, after: 140 },
      children: [
        new TextRun({
          text: caption,
          font: FONT_FAMILY,
          size: 22,
          italics: true,
        }),
      ],
    }),
  ];
}

/**
 * Создает документ Microsoft Word (.docx) со всей пояснительной запиской,
 * подробными пошаговыми формулами, чертежами Шибеко и всеми таблицами в структуре листа «В_отчет».
 */
export async function buildCourseworkWordDocument(
  calc: FullCourseworkCalculation
): Promise<Document> {
  const { cipher, climate, internalConditions, wall, roof, basement, window: win } = calc;
  const bTypeDef = BUILDING_TYPES[internalConditions.buildingTypeId] || BUILDING_TYPES.administrative;
  const rNormWall = cipher.overrides?.R_norm_wall ?? bTypeDef.R_norm_wall;
  const rNormRoof = cipher.overrides?.R_norm_roof ?? bTypeDef.R_norm_roof;
  const rNormBasement = cipher.overrides?.R_norm_basement ?? bTypeDef.R_norm_basement;
  const wallAlphaV = wall.alpha_v;
  const wallAlphaN = wall.alpha_n;
  const roofAlphaV = roof.alpha_v;
  const roofAlphaN = roof.alpha_n;
  const activeWallLambda =
    cipher.overrides?.wallInsulationConductivity ??
    (internalConditions.exploitationConditions === 'А'
      ? wall.insulation.lambda_A
      : wall.insulation.lambda_B);
  const activeRoofLambda =
    cipher.overrides?.roofInsulationConductivity ??
    (internalConditions.exploitationConditions === 'А'
      ? roof.insulation.lambda_A
      : roof.insulation.lambda_B);

  const t_3days_092 = +((climate.t_coldest_day_092 + climate.t_coldest_5days_092) / 2).toFixed(1);
  const tempDec = internalConditions.roundTemperaturesToOneDecimal ? 1 : 2;
  const roofVoidProfile = roof.voidSection.crossSectionProfile;
  const roofVoidR = roof.voidSection.R_total_section;
  const e_n_ot = wall.crossSectionProfile[wall.crossSectionProfile.length - 1]?.e_partial ?? 475.8;
  const E_n_ot = wall.crossSectionProfile[wall.crossSectionProfile.length - 1]?.E_sat ?? 566.43;

  const makeStepByStepMoistureEquations = (
    profilePts: CrossSectionTemperaturePoint[],
    t_v: number,
    t_out: number,
    R_0: number,
    e_v: number,
    e_out: number,
    R_p: number,
    sectionPrefix: string
  ): Paragraph[] => {
    const pts = profilePts.length > 2 ? profilePts.slice(1, profilePts.length - 1) : profilePts;
    const blocks: Paragraph[] = [];
    blocks.push(
      pText('Пошаговый расчет температур t_x и давлений насыщенного водяного пара E_x по сечениям:', {
        bold: true,
        sizePt: 11,
        indentFirstLineTwips: 0,
      })
    );
    pts.forEach((pt, idx) => {
      const n = idx + 1;
      const rExpr = pt.rTermExpr ?? fmtNum(pt.R_cumulative, 3);
      blocks.push(
        ...pFormula(
          `t_${n} = ${fmtTrim(t_v, 1)} − ((${fmtTrim(t_v, 1)} − (${fmtTrim(t_out, 2)})) / ${fmtNum(R_0, 2)}) · (${rExpr}) = ${fmtNum(pt.temp_heating, tempDec)} °C → E_${n} = ${fmtNum(pt.E_sat, 1)} Па`,
          `(${sectionPrefix}.t${n})`
        )
      );
    });
    blocks.push(
      pText('Пошаговый расчет парциального давления водяного пара e_x по сечениям:', {
        bold: true,
        sizePt: 11,
        indentFirstLineTwips: 0,
      })
    );
    pts.forEach((pt, idx) => {
      const n = idx + 1;
      const rpExpr = pt.rpTermExpr ?? fmtNum(pt.R_p_cumulative ?? 0, 3);
      blocks.push(
        ...pFormula(
          `e_${n} = ${fmtNum(e_v, 2)} − ((${fmtNum(e_v, 2)} − ${fmtNum(e_out, 2)}) / ${fmtNum(R_p, 2)}) · (${rpExpr}) = ${fmtNum(pt.e_partial, 2)} Па`,
          `(${sectionPrefix}.e${n})`
        )
      );
    });
    return blocks;
  };

  // Сопутствующий расчёт БЕЗ пароизоляции — формируется при наличии пароизоляции хотя бы в одной конструкции
  const noVbCalc: FullCourseworkCalculation | null =
    wall.vaporBarrier || roof.vaporBarrier || basement.vaporBarrier
      ? calculateCoursework({
          ...cipher,
          overrides: {
            ...cipher.overrides,
            wallVaporBarrier: { materialId: 'none' },
            roofVaporBarrier: { materialId: 'none' },
            basementVaporBarrier: { materialId: 'none' },
          },
        })
      : null;

  const showWallDual = Boolean(wall.vaporBarrier && noVbCalc);
  const showRoofDual = Boolean(roof.vaporBarrier && noVbCalc);
  const showBasementDual = Boolean(basement.vaporBarrier && noVbCalc);

  const makeProfileWordTable = (
    caption: string,
    profilePts: typeof wall.crossSectionProfile,
    isProtected: boolean,
    elementDesc: string,
    variantMode: 'single' | 'without_vb' | 'with_vb' = 'single'
  ): (Paragraph | Table)[] => {
    const innerPts = profilePts.length > 2 ? profilePts.slice(1, -1) : profilePts;
    const hasCond = innerPts.some((pt) => pt.delta_margin < 0);
    const hasVbPt = profilePts.some((pt) => pt.isVaporBarrier);
    let conclusionText: string;
    if (variantMode === 'without_vb') {
      conclusionText = hasCond
        ? `Вывод по Варианту 1 (без пароизоляции): В толще ${elementDesc} возникает зона возможной конденсации (e_x ≥ E_x) — требуется устройство расчетного пароизоляционного слоя с теплой стороны утеплителя (СП 2.04.01-2020 п. 10.6).`
        : `Вывод по Варианту 1 (без пароизоляции): Во всех расчетных сечениях ${elementDesc} выполняется условие e_x ≤ E_x — конденсация водяного пара без пароизоляции отсутствует. Ниже приведен повторный расчет с учетом добавленного слоя пароизоляции (Вариант 2).`;
    } else if (variantMode === 'with_vb') {
      conclusionText = hasCond
        ? `Вывод по Варианту 2 (с пароизоляцией): При выбранных параметрах пароизоляции в толще ${elementDesc} сохраняется зона возможной конденсации (e_x ≥ E_x) — рекомендуется увеличить сопротивление паропроницанию R_п или проверить расположение пароизоляции.`
        : `Вывод по Варианту 2 (с пароизоляцией): При наличии расчетного слоя пароизоляции во всех сечениях ${elementDesc} выполняется условие e_x ≤ E_x — образование конденсата полностью исключено.`;
    } else {
      conclusionText = !hasCond && isProtected
        ? hasVbPt
          ? `Вывод: При наличии расчетного слоя пароизоляции во всех сечениях ${elementDesc} выполняется условие e_x ≤ E_x — образование конденсата полностью исключено.`
          : `Вывод: Во всех расчетных сечениях ${elementDesc} выполняется условие e_x ≤ E_x — конденсация водяного пара в толще конструкции отсутствует, устройство дополнительной пароизоляции не требуется.`
        : `Вывод: В толще ${elementDesc} возникает зона возможной конденсации (e_x ≥ E_x) — требуется самостоятельный ввод пароизоляционного слоя с теплой стороны утеплителя (СП 2.04.01-2020 п. 10.6; предпочтительно задать свою пароизоляцию).`;
    }

    return [
      pTableCaption(caption),
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        layout: TableLayoutType.FIXED,
        borders: TABLE_BORDERS,
        rows: [
          new TableRow({
            tableHeader: true,
            children: [
              makeCell('№ пл.', { header: true }),
              makeCell('Наименование расчетной плоскости / границы слоя', { header: true }),
              makeCell('x, мм', { header: true }),
              makeCell('ΣR_i, м²·°C/Вт', { header: true }),
              makeCell('t_x (зима), °C', { header: true }),
              makeCell('t_x (отоп.), °C', { header: true }),
              makeCell('e_x, Па', { header: true }),
              makeCell('E_x, Па', { header: true }),
              makeCell('E_x − e_x, Па', { header: true }),
              makeCell('Условие e_x ≤ E_x', { header: true }),
            ],
          }),
          ...profilePts.map((pt, idx) => {
            const isCond = pt.delta_margin < 0 && idx > 0 && idx < profilePts.length - 1;
            return new TableRow({
              children: [
                makeCell(
                  idx === 0
                    ? 'Воздух вн.'
                    : idx === profilePts.length - 1
                      ? 'Воздух нар.'
                      : `${idx}${pt.isVaporBarrier ? ' (ПИ)' : pt.isInsulationMidpoint ? ' (сер.)' : ''}`,
                  { bold: Boolean(pt.isVaporBarrier || pt.isInsulationMidpoint), sizePt: 9 }
                ),
                makeCell(pt.planeName, { align: AlignmentType.LEFT, sizePt: 9 }),
                makeCell(`${Math.round(pt.coord_x_mm)}`, { sizePt: 9 }),
                makeCell(fmtNum(pt.R_cumulative, 3), { sizePt: 9 }),
                makeCell(fmtNum(pt.temp_winter, 2), { sizePt: 9 }),
                makeCell(fmtNum(pt.temp_heating, tempDec), { bold: true, sizePt: 9 }),
                makeCell(fmtNum(pt.e_partial, 2), { bold: true, sizePt: 9 }),
                makeCell(fmtNum(pt.E_sat, 1), { bold: true, sizePt: 9 }),
                makeCell(fmtNum(pt.delta_margin, 2), {
                  result: idx > 0 && idx < profilePts.length - 1 && pt.delta_margin > 0,
                  sizePt: 9,
                }),
                makeCell(isCond ? 'e_x > E_x ✗' : 'e_x ≤ E_x ✓', {
                  result: !isCond,
                  bold: true,
                  sizePt: 9,
                }),
              ],
            });
          }),
        ],
      }),
      pText(conclusionText),
    ];
  };

  const children: (Paragraph | Table)[] = [];

  // =========================================================================
  // ТИТУЛЬНЫЙ ЛИСТ БНТУ
  // =========================================================================
  children.push(
    pText('МИНИСТЕРСТВО ОБРАЗОВАНИЯ РЕСПУБЛИКИ БЕЛАРУСЬ', {
      bold: true,
      sizePt: 12,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 40,
    }),
    pText('БЕЛОРУССКИЙ НАЦИОНАЛЬНЫЙ ТЕХНИЧЕСКИЙ УНИВЕРСИТЕТ', {
      bold: true,
      sizePt: 12,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 40,
    }),
    pText('Факультет энергетического строительства', {
      sizePt: 12,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 40,
    }),
    pText('Кафедра «Теплогазоснабжение и вентиляция»', {
      sizePt: 12,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 600,
    }),
    pText('РАСЧЕТНО-ПОЯСНИТЕЛЬНАЯ ЗАПИСКА', {
      bold: true,
      sizePt: 18,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceBeforeTwips: 360,
      spaceAfterTwips: 120,
    }),
    pText('к курсовой работе по дисциплине «Строительная теплофизика»', {
      bold: true,
      sizePt: 14,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 80,
    }),
    pText(
      `Тема: «Теплотехнический и тепловлажностный расчет наружных ограждающих конструкций здания (${internalConditions.buildingTypeName}, г. ${climate.name})»`,
      {
        sizePt: 13,
        align: AlignmentType.CENTER,
        indentFirstLineTwips: 0,
        spaceAfterTwips: 240,
      }
    ),
    pText(
      `Шифр задания: ${cipher.rawCipher} (Город: ${climate.name} [${cipher.cityCode}], этажей: ${cipher.floorsCount}, стена: ${cipher.wallCode}, покрытие: ${cipher.roofCode}, ПТП: ${cipher.basementCode}, утеплитель: ${cipher.insulationCode}, окно: ${cipher.windowCode})`,
      {
        bold: true,
        sizePt: 12,
        align: AlignmentType.CENTER,
        indentFirstLineTwips: 0,
        spaceAfterTwips: 700,
      }
    ),
    pText(`Выполнил студент гр. ${cipher.groupName || '11004224'}: ${cipher.studentName || '________________________'}`, {
      sizePt: 12,
      align: AlignmentType.RIGHT,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 120,
    }),
    pText('Проверил преподаватель: __________________', {
      sizePt: 12,
      align: AlignmentType.RIGHT,
      indentFirstLineTwips: 0,
      spaceAfterTwips: 700,
    }),
    pText(`Минск ${new Date().getFullYear()}`, {
      bold: true,
      sizePt: 12,
      align: AlignmentType.CENTER,
      indentFirstLineTwips: 0,
    }),
    new Paragraph({ children: [new PageBreak()] })
  );

  // =========================================================================
  // ВВЕДЕНИЕ
  // =========================================================================
  children.push(
    pHeading('ВВЕДЕНИЕ', 1),
    pText(
      `В настоящей курсовой работе выполнен теплотехнический и тепловлажностный расчет наружных ограждающих конструкций многоэтажного здания (${internalConditions.buildingTypeName}, количество этажей N = ${cipher.floorsCount}, расчетная высота здания H = ${fmtNum(win.H_building, 1)} м) для климатических условий пункта строительства — г. ${climate.name} (${climate.region}).`
    ),
    pText(
      'Все расчеты выполнены в соответствии с действующими техническими нормативными правовыми актами Республики Беларусь: СП 2.04.01-2020 «Строительная теплотехника», СН 2.04.02-2020 «Здания и сооружения. Энергетическая эффективность», СП 2.04.04-2026 «Строительная климатология», СТБ 939-2013 «Окна и балконные двери для зданий и сооружений», а также учебно-методическим пособием БНТУ (А. С. Шибеко, 2018).'
    )
  );

  // =========================================================================
  // РАЗДЕЛ 1. ИСХОДНЫЕ КЛИМАТИЧЕСКИЕ И ТЕПЛОТЕХНИЧЕСКИЕ ДАННЫЕ (ТАБЛ. 1.1 И 1.2)
  // =========================================================================
  children.push(
    pHeading('1. ВЫБОР ИСХОДНЫХ КЛИМАТИЧЕСКИХ И ТЕПЛОТЕХНИЧЕСКИХ ДАННЫХ', 1),
    pText(
      `Пункт строительства — г. ${climate.name} (ближайшая опорная метеостанция — ${climate.nearestStation}). Климатические параметры наружного воздуха по СП 2.04.04-2026 сведены в таблицу 1.1 (в точном соответствии с листом «В_отчет»).`
    ),
    pTableCaption('Таблица 1.1 – Климатические параметры пункта строительства (СН 2.04.02-2020 / СП 2.04.04-2026)'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Параметры наружного климата', { header: true }),
            makeCell('Обозначение', { header: true }),
            makeCell('Числовые значения', { header: true }),
            makeCell('Нормативный источник (СП 2.04.04-2026 / СП 2.04.01-2020)', { header: true }),
          ],
        }),
        ...[
          [
            'Температура воздуха наиболее холодных суток обеспеченностью 0,98, °C',
            't_х.с^(0,98)',
            fmtNum(climate.t_coldest_day_098, 1),
            'СП 2.04.04-2026, табл. 5.1, графа 3',
          ],
          [
            'Температура воздуха наиболее холодных суток обеспеченностью 0,92, °C',
            't_х.с^(0,92)',
            fmtNum(climate.t_coldest_day_092, 1),
            'СП 2.04.04-2026, табл. 5.1, графа 4',
          ],
          [
            'Температура воздуха наиболее холодной пятидневки обеспеченностью 0,98, °C',
            't_х.п^(0,98)',
            fmtNum(climate.t_coldest_5days_098, 1),
            'СП 2.04.04-2026, табл. 5.1, графа 5',
          ],
          [
            'Температура воздуха наиболее холодной пятидневки обеспеченностью 0,92, °C',
            't_х.п^(0,92)',
            fmtNum(climate.t_coldest_5days_092, 1),
            'СП 2.04.04-2026, табл. 5.1, графа 6',
          ],
          [
            'Температура воздуха наиболее холодных трёх суток обеспеченностью 0,92, °C',
            't_х.тр.с^(0,92)',
            fmtNum(t_3days_092, 1),
            'СП 2.04.01-2020, табл. 6.3 (расчетная)',
          ],
          [
            'Средняя скорость ветра за три наиболее холодных месяца, м/с',
            'v_ср',
            fmtNum(climate.wind_speed_winter, 1),
            'СП 2.04.04-2026, табл. 5.1, графа 19',
          ],
          [
            'Средняя температура воздуха за отопительный период, °C',
            't_н.от',
            fmtNum(climate.t_heating_period, 1),
            'СП 2.04.04-2026, табл. 5.1, графа 11',
          ],
          [
            'Продолжительность отопительного периода, сут.',
            'z_от',
            fmtNum(climate.duration_heating_period, 0),
            'СП 2.04.04-2026, табл. 5.1, графа 12',
          ],
          [
            'Средняя относительная влажность воздуха за отопительный период, %',
            'φ_н.от',
            fmtNum(climate.rh_heating_period, 0),
            'СП 2.04.04-2026, табл. 5.1, графа 15',
          ],
        ].map(
          ([label, sym, val, src]) =>
            new TableRow({
              children: [
                makeCell(label, { align: AlignmentType.LEFT }),
                makeCell(sym),
                makeCell(val, { bold: true }),
                makeCell(src, { align: AlignmentType.LEFT }),
              ],
            })
        ),
      ],
    }),
    pText(
      `Расчетные параметры внутреннего воздуха для здания «${internalConditions.buildingTypeName}» и нормативные теплотехнические показатели ограждающих конструкций сведены в таблицу 1.2.`
    ),
    pTableCaption('Таблица 1.2 – Параметры микроклимата помещений и нормативные требования (СН 2.04.02-2020 / СП 2.04.01-2020)'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Параметр микроклимата и теплозащиты', { header: true }),
            makeCell('Обозначение', { header: true }),
            makeCell('Значение', { header: true }),
            makeCell('Нормативный источник', { header: true }),
          ],
        }),
        ...[
          [
            'Расчетная температура внутреннего воздуха, °C',
            't_в',
            fmtNum(internalConditions.t_v, 1),
            'ГОСТ 30494-2011 / СН 2.04.02-2020, табл. 7.1',
          ],
          [
            'Расчетная относительная влажность внутреннего воздуха, %',
            'φ_в',
            fmtNum(internalConditions.phi_v, 0),
            'ГОСТ 30494-2011 / СН 2.04.02-2020, табл. 7.1',
          ],
          [
            'Минимально допустимая температура воздуха в техподполье, °C',
            't_п.мин',
            `+${fmtNum(basement.t_p_min, 1)}`,
            'СП 2.04.01-2020, п. К.3',
          ],
          [
            'Нормативное сопротивление теплопередаче наружной стены, м²·°C/Вт',
            'R_т.норм.ст',
            fmtNum(rNormWall, 2),
            'СН 2.04.02-2020, табл. 5.1',
          ],
          [
            'Нормативное сопротивление теплопередаче покрытия, м²·°C/Вт',
            'R_т.норм.пк',
            fmtNum(rNormRoof, 2),
            'СН 2.04.02-2020, табл. 5.1',
          ],
          [
            'Нормативное сопротивление теплопередаче перекрытия ПТП, м²·°C/Вт',
            'R_т.норм.птп',
            fmtNum(rNormBasement, 2),
            'СН 2.04.02-2020, табл. 5.1',
          ],
          [
            'Нормируемый температурный перепад для наружных стен, °C',
            'Δt_в.норм.ст',
            fmtNum(wall.delta_t_norm, 1),
            'СП 2.04.01-2020, табл. 6.5',
          ],
          [
            'Нормируемый температурный перепад для покрытия, °C',
            'Δt_в.норм.пк',
            fmtNum(roof.delta_t_norm, 1),
            'СП 2.04.01-2020, табл. 6.5',
          ],
          [
            'Нормируемый температурный перепад для перекрытия ПТП, °C',
            'Δt_в.норм.птп',
            fmtNum(basement.delta_t_floor_norm, 1),
            'СП 2.04.01-2020, табл. 6.5',
          ],
        ].map(
          ([label, sym, val, src]) =>
            new TableRow({
              children: [
                makeCell(label, { align: AlignmentType.LEFT }),
                makeCell(sym),
                makeCell(val, { bold: true }),
                makeCell(src, { align: AlignmentType.LEFT }),
              ],
            })
        ),
      ],
    }),
    ...pFormula(
      `E_в = 610,5 · exp((17,269 · t_в) / (237,3 + t_в)) = ${fmtNum(internalConditions.E_v, 2)} Па`,
      '(1.1)'
    ),
    ...pFormula(
      `e_в = (φ_в / 100) · E_в = (${fmtNum(internalConditions.phi_v, 0)} / 100) · ${fmtNum(internalConditions.E_v, 2)} = ${fmtNum(internalConditions.e_v, 2)} Па;   t_р = ${fmtNum(internalConditions.dew_point, 2)} °C`,
      '(1.2)',
      `Влажностный режим помещений — ${internalConditions.humidityRegimeName.toLowerCase()}, зона влажности — ${internalConditions.zone}. По таблице 5.2 СП 2.04.01-2020 для наружных стен и покрытия приняты условия эксплуатации «${internalConditions.exploitationConditions}», а для перекрытия над техническим подпольем (ПТП) согласно Примечанию к таблице 5.2 (для помещений с сухим и нормальным влажностным режимом) — условия эксплуатации «${internalConditions.basementExploitationConditions}» (λ_ут.ПТП = ${fmtTrim(basement.insulationLambda, 4)} Вт/(м·°C)).`
    )
  );

  // =========================================================================
  // РАЗДЕЛ 2. НАРУЖНАЯ СТЕНА (ТАБЛ. 2.1 И 2.2)
  // =========================================================================
  children.push(
    pHeading(`2. ТЕПЛОТЕХНИЧЕСКИЙ И ТЕПЛОВЛАЖНОСТНЫЙ РАСЧЕТ НАРУЖНОЙ СТЕНЫ (${wall.construction.id})`, 1),
    pText(
      `Конструкция наружной стены ${wall.construction.id} (${wall.construction.typeName}, тип «${wall.construction.type}», повышающий коэффициент n = ${fmtNum(wall.construction.increasingFactor_n, 2)}) включает теплоизоляционный слой из материала «${wall.insulation.name}» (${wall.insulation.id}).${
        wall.vaporBarrier
          ? ` В конструкции предусмотрена пароизоляция: ${wall.vaporBarrier.name} (δ = ${wall.vaporBarrier.thicknessMm} мм, R_п = ${fmtTrim(wall.vaporBarrier.R_p, 3)} м²·ч·Па/мг; расположение: ${wall.vaporBarrier.placementLabel}).`
          : ''
      }`
    ),
    ...(await makeDrawingBlocks(
      generateWallDrawingSvg(calc),
      `Рисунок 2.1 – Конструкция наружной стены ${wall.construction.id} (по рис. 1.1 А. С. Шибеко)`,
      680,
      290
    )),
    pTableCaption('Таблица 2.1 – Теплотехнические характеристики материалов слоев наружной стены'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('№ слоя', { header: true }),
            makeCell('Наименование материала слоев конструкции (изнутри наружу)', { header: true }),
            makeCell('Толщина слоя δ_i, м', { header: true }),
            makeCell('Плотность ρ_0, кг/м³', { header: true }),
            makeCell('λ, Вт/(м·°C)', { header: true }),
            makeCell('s, Вт/(м²·°C)', { header: true }),
            makeCell('μ, мг/(м·ч·Па)', { header: true }),
          ],
        }),
        ...wall.layers.map(
          (l, idx) =>
            new TableRow({
              children: [
                makeCell(l.isVaporBarrier ? `ПИ (${idx + 1})` : `${idx + 1}`),
                makeCell(l.materialName, { align: AlignmentType.LEFT }),
                makeCell(fmtNum(l.thickness, 3), { bold: true }),
                makeCell(l.density !== undefined ? `${l.density}` : '—'),
                makeCell(fmtTrim(l.lambda, 4)),
                makeCell(fmtTrim(l.s, 2)),
                makeCell(fmtTrim(l.mu, 5)),
              ],
            })
        ),
        new TableRow({
          children: [
            makeCell('Итого по наружной стене (R_0, R_п, D):', {
              result: true,
              colSpan: 2,
              align: AlignmentType.RIGHT,
            }),
            makeCell(
              fmtNum(
                wall.layers.reduce((a, l) => a + l.thickness, 0),
                3
              ),
              { result: true }
            ),
            makeCell(`R₀ = ${fmtNum(wall.R_total, 3)}`, { result: true }),
            makeCell(`Rт.тр = ${fmtNum(wall.R_required, 2)}`, { result: true }),
            makeCell(`D = ${fmtNum(wall.thermalInertia_D, 2)}`, { result: true }),
            makeCell(`Rп = ${fmtNum(wall.total_R_p, 3)}`, { result: true }),
          ],
        }),
      ],
    }),
    ...pFormula(
      `R_т.пр = R_т.норм · n = ${fmtNum(rNormWall, 2)} · ${fmtNum(wall.construction.increasingFactor_n, 2)} = ${fmtNum(wall.R_required, 2)} м²·°C/Вт`,
      '(2.1)'
    ),
    ...pFormula(
      `R_без.ут = 1/α_в + Σ R_i(без утепл.) + 1/α_н = 1/${fmtTrim(wallAlphaV, 1)} + ${fmtNum(wall.R_without_insulation - 1 / wallAlphaV - 1 / wallAlphaN, 3)} + 1/${fmtTrim(wallAlphaN, 1)} = ${fmtNum(wall.R_without_insulation, 3)} м²·°C/Вт`,
      '(2.2)'
    ),
    ...pFormula(
      `δ_ут.расч = (R_т.пр − R_без.ут) · λ_ут = (${fmtNum(wall.R_required, 2)} − ${fmtNum(wall.R_without_insulation, 3)}) · ${fmtTrim(activeWallLambda, 4)} = ${fmtNum(wall.delta_insulation_calc, 3)} м → принято δ_ут = ${fmtNum(wall.delta_insulation_adopted, 3)} м (${Math.round(wall.delta_insulation_adopted * 1000)} мм)`,
      '(2.3)'
    ),
    ...pFormula(
      `R_0 = 1/${fmtTrim(wallAlphaV, 1)} + ${wall.layers.map((l) => `${fmtTrim(l.thickness, 4)}/${fmtTrim(l.lambda, 4)}`).join(' + ')} + 1/${fmtTrim(wallAlphaN, 1)} = ${fmtNum(wall.R_total, 2)} м²·°C/Вт ≥ R_т.пр = ${fmtNum(wall.R_required, 2)} м²·°C/Вт`,
      '(2.4)'
    ),
    ...pFormula(
      `D = Σ(R_i · s_i) = ${fmtNum(wall.thermalInertia_D, 2)} (${wall.designTempRule} → t_н = ${fmtNum(wall.design_t_out, 1)} °C)`,
      '(2.5)'
    ),
    ...pFormula(
      `Δt_в = (t_в − t_н) / (R_0 · α_в) = (${fmtNum(internalConditions.t_v, 1)} − (${fmtNum(wall.design_t_out, 1)})) / (${fmtNum(wall.R_total, 2)} · ${fmtTrim(wallAlphaV, 1)}) = ${fmtNum(wall.delta_t_actual, 2)} °C ≤ ${fmtNum(wall.delta_t_norm, 1)} °C;   τ_в = t_в − Δt_в = ${fmtNum(internalConditions.t_v, 1)} − ${fmtNum(wall.delta_t_actual, 2)} = ${fmtNum(wall.tau_v_min, 2)} °C > t_р = ${fmtNum(wall.dew_point, 2)} °C`,
      '(2.6)'
    ),
    pHeading('2.2. Проверка влажностного режима наружной стены методом К.Ф. Фокина', 2),
    ...pFormula(
      `t_x = t_в − ((t_в − t_н.от) / R_0) · (1/α_в + Σ_{i=1}^x R_i)`,
      '(2.7)'
    ),
    ...pFormula(
      `e_x = e_в − ((e_в − e_н.от) / R_п) · (1/37 + Σ_{i=1}^x R_пi),   где E_н.от = ${fmtNum(E_n_ot, 1)} Па, e_н.от = ${fmtNum(e_n_ot, 2)} Па, R_п = ${fmtNum(wall.total_R_p, 2)} м²·ч·Па/мг`,
      '(2.8)'
    ),
    ...(showWallDual
      ? (() => {
          const wallNoVb = wall.vaporBarrier && noVbCalc ? noVbCalc.wall : wall.unprotectedVariant!;
          const wallNoVbR = 'R_total' in wallNoVb ? wallNoVb.R_total : wall.R_total;
          const wallNoVbRp = wallNoVb.total_R_p;
          const wallWithVb = wall.vaporBarrier ? wall : (wall.protectedVariant ?? wall);
          const wallWithVbR = 'R_total' in wallWithVb ? wallWithVb.R_total : wall.R_total;
          const wallWithVbRp = wallWithVb.total_R_p;
          const vbDesc = wall.vaporBarrier
            ? `${wall.vaporBarrier.name} (δ = ${fmtTrim(wall.vaporBarrier.thicknessMm, 2)} мм, R_п = ${fmtTrim(wall.vaporBarrier.R_p, 3)} м²·ч·Па/мг; ${wall.vaporBarrier.placementLabel})`
            : wall.protectedVariant?.vaporBarrier
            ? `${wall.protectedVariant.vaporBarrier.name} (δ = ${fmtTrim(wall.protectedVariant.vaporBarrier.thicknessMm, 2)} мм, R_п = ${fmtTrim(wall.protectedVariant.vaporBarrier.R_p, 3)} м²·ч·Па/мг)`
            : 'расчётный слой пароизоляции';
          return [
            pHeading('2.2.1. Вариант 1 — Расчет влажностного режима наружной стены БЕЗ пароизоляции', 3),
            ...pFormula(
              `R_0^(без ПИ) = ${fmtNum(wallNoVbR, 2)} м²·°C/Вт;   R_п^(без ПИ) = 1/37 + ΣR_пi + 1/77 = ${fmtNum(wallNoVbRp, 2)} м²·ч·Па/мг`,
              '(2.8а)'
            ),
            ...makeStepByStepMoistureEquations(
              wallNoVb.crossSectionProfile,
              internalConditions.t_v,
              climate.t_heating_period,
              wallNoVbR,
              internalConditions.e_v,
              e_n_ot,
              wallNoVbRp,
              '2а'
            ),
            ...makeProfileWordTable(
              'Таблица 2.2а – Распределение температуры и парциального давления водяного пара в наружной стене БЕЗ ПАРОИЗОЛЯЦИИ (Вариант 1)',
              wallNoVb.crossSectionProfile,
              false,
              'наружной стены',
              'without_vb'
            ),
            pHeading('2.2.2. Вариант 2 — Повторный расчет влажностного режима наружной стены С пароизоляцией', 3),
            pText(`Принятая пароизоляция: ${vbDesc}.`),
            ...pFormula(
              `R_0^(с ПИ) = ${fmtNum(wallWithVbR, 2)} м²·°C/Вт;   R_п^(с ПИ) = 1/37 + ΣR_пi + 1/77 = ${fmtNum(wallWithVbRp, 2)} м²·ч·Па/мг`,
              '(2.8б)'
            ),
            ...makeStepByStepMoistureEquations(
              wallWithVb.crossSectionProfile,
              internalConditions.t_v,
              climate.t_heating_period,
              wallWithVbR,
              internalConditions.e_v,
              e_n_ot,
              wallWithVbRp,
              '2'
            ),
            ...makeProfileWordTable(
              'Таблица 2.2б – Распределение температуры и парциального давления водяного пара в наружной стене С ПАРОИЗОЛЯЦИЕЙ (Вариант 2)',
              wallWithVb.crossSectionProfile,
              true,
              'наружной стены',
              'with_vb'
            ),
          ];
        })()
      : [
          ...makeStepByStepMoistureEquations(
            wall.crossSectionProfile,
            internalConditions.t_v,
            climate.t_heating_period,
            wall.R_total,
            internalConditions.e_v,
            e_n_ot,
            wall.total_R_p,
            '2'
          ),
          ...makeProfileWordTable(
            'Таблица 2.2 – Распределение температуры и парциального давления водяного пара в наружной стене',
            wall.crossSectionProfile,
            !wall.condensationRisk,
            'наружной стены',
            'single'
          ),
        ]),
    ...(showWallDual && noVbCalc
      ? [
          ...(await makeDrawingBlocks(
            generateMoistureRegimeGraphSvg(noVbCalc, 'wall', 'БЕЗ пароизоляции'),
            `Рисунок 2.2а – График распределения температур t, давлений насыщенного E и водяного пара e по сечению наружной стены ${wall.construction.id} БЕЗ пароизоляции (Вариант 1${noVbCalc.wall.condensationRisk ? ', с зоной конденсации' : ''})`,
            760,
            430
          )),
          ...(await makeDrawingBlocks(
            generateMoistureRegimeGraphSvg(calc, 'wall', 'С пароизоляцией'),
            `Рисунок 2.2б – График распределения температур t, давлений насыщенного E и водяного пара e по сечению наружной стены ${wall.construction.id} С пароизоляцией (Вариант 2${!wall.condensationRisk ? ', без конденсации' : ''})`,
            760,
            430
          )),
        ]
      : await makeDrawingBlocks(
          generateMoistureRegimeGraphSvg(calc, 'wall'),
          `Рисунок 2.2 – График распределения температур t, давлений насыщенного E и водяного пара e по сечению наружной стены ${wall.construction.id}`,
          760,
          430
        ))
  );

  // =========================================================================
  // РАЗДЕЛ 3. ПОКРЫТИЕ / ЧЕРДАЧНОЕ ПЕРЕКРЫТИЕ (СЕЧЕНИЕ ПО ПУСТОТЕ — ТАБЛ. 3.1 И 3.2)
  // =========================================================================
  children.push(
    pHeading(`3. ТЕПЛОТЕХНИЧЕСКИЙ И ТЕПЛОВЛАЖНОСТНЫЙ РАСЧЕТ ПОКРЫТИЯ (${roof.construction.id})`, 1),
    pText(
      `Конструкция покрытия ${roof.construction.id} (${roof.construction.name}) содержит многопустотную железобетонную плиту высотой h = ${roof.hollowCore.height} мм с круглыми пустотами диаметром d = ${roof.hollowCore.voidDiameter} мм и шагом b = ${roof.hollowCore.spacing} мм. Расчет тепловлажностного режима выполняется по сечению через воздушную пустоту (R_пуст = ${fmtNum(roof.hollowCore.R_void_section, 3)} м²·°C/Вт, μ_возд = ${roof.hollowCore.airGapMuMode === 'mu_1' ? '1 мг/(м·ч·Па)' : '∞, R_п.возд = 0'}).${
        roof.vaporBarrier
          ? ` Пароизоляция: ${roof.vaporBarrier.name} (δ = ${roof.vaporBarrier.thicknessMm} мм, R_п = ${fmtTrim(roof.vaporBarrier.R_p, 3)} м²·ч·Па/мг; расположение: ${roof.vaporBarrier.placementLabel}).`
          : ''
      }`
    ),
    ...(await makeDrawingBlocks(
      generateRoofDrawingSvg(calc),
      `Рисунок 3.1 – Конструкция покрытия ${roof.construction.id} с многопустотной ж/б плитой (по рис. 1.2 А. С. Шибеко)`,
      680,
      310
    )),
    pTableCaption('Таблица 3.1 – Теплотехнические характеристики материалов слоев покрытия'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('№ слоя', { header: true }),
            makeCell('Наименование материала слоев конструкции', { header: true }),
            makeCell('Толщина δ_i, м', { header: true }),
            makeCell('Плотность ρ_0, кг/м³', { header: true }),
            makeCell('λ, Вт/(м·°C)', { header: true }),
            makeCell('s, Вт/(м²·°C)', { header: true }),
            makeCell('μ, мг/(м·ч·Па)', { header: true }),
          ],
        }),
        ...roof.layers.map(
          (l, idx) =>
            new TableRow({
              children: [
                makeCell(l.isVaporBarrier ? `ПИ (${idx + 1})` : `${idx + 1}`),
                makeCell(l.materialName, { align: AlignmentType.LEFT }),
                makeCell(fmtNum(l.thickness, 3), { bold: true }),
                makeCell(l.density !== undefined ? `${l.density}` : '—'),
                makeCell(fmtTrim(l.lambda, 4)),
                makeCell(fmtTrim(l.s, 2)),
                makeCell(fmtTrim(l.mu, 5)),
              ],
            })
        ),
        new TableRow({
          children: [
            makeCell('Итого по покрытию (сечение по пустоте: R_0^ф, D_пуст, R_п):', {
              result: true,
              colSpan: 2,
              align: AlignmentType.RIGHT,
            }),
            makeCell(
              fmtNum(
                roof.layers.reduce((a, l) => a + l.thickness, 0),
                3
              ),
              { result: true }
            ),
            makeCell(`Rпл = ${fmtNum(roof.hollowCore.R_slab, 3)}`, { result: true }),
            makeCell(`R₀^ф = ${fmtNum(roofVoidR, 2)}`, {
              result: true,
            }),
            makeCell(`Dпуст = ${fmtNum(roof.thermalInertia_D_void, 2)}`, { result: true }),
            makeCell(`Rп = ${fmtNum(roof.total_R_p, 2)}`, { result: true }),
          ],
        }),
      ],
    }),
    ...pFormula(
      `R_т.пр = R_т.норм.пк · n = ${fmtNum(rNormRoof, 2)} · ${fmtNum(roof.construction.increasingFactor_n, 2)} = ${fmtNum(roof.R_required, 2)} м²·°C/Вт;   R_без.ут = 1/${fmtTrim(roofAlphaV, 1)} + ΣR_слоев(без ут.) + 1/${fmtTrim(roofAlphaN, 1)} = ${fmtNum(roof.R_without_insulation, 3)} м²·°C/Вт;   δ_ут.расч = (R_т.пр − R_без.ут) · λ_ут = (${fmtNum(roof.R_required, 2)} − ${fmtNum(roof.R_without_insulation, 3)}) · ${fmtTrim(activeRoofLambda, 4)} = ${fmtNum(roof.delta_insulation_calc, 3)} м → принято δ_ут = ${fmtNum(roof.delta_insulation_adopted, 3)} м (${Math.round(roof.delta_insulation_adopted * 1000)} мм)`,
      '(3.1)'
    ),
    ...pFormula(
      `R_0^ф (по пустоте) = 1/${fmtTrim(roofAlphaV, 1)} + ${roof.layers
        .flatMap((l) => {
          if (l.isHollowSlab || l.name.toLowerCase().includes('плита')) {
            const flExpr = `${fmtNum(roof.hollowCore.delta_flange_actual, 3)}/${fmtTrim(roof.hollowCore.concreteLambda, 2)}`;
            const rZvpW = calc.cipher.overrides?.hollowCoreSlab?.R_zvp ?? 0.15;
            return [flExpr, `${fmtNum(rZvpW, 2)} (R_в.п по табл. Д.1)`, flExpr];
          }
          if (l.isAirGap || l.materialName.toLowerCase().includes('воздушная прослойка')) {
            return [`${fmtNum(l.R, 2)} (R_в.п по табл. Д.1)`];
          }
          return [`${fmtNum(l.thickness, 3)}/${fmtTrim(l.lambda, 4)}`];
        })
        .join(' + ')} + 1/${fmtTrim(roofAlphaN, 1)} = ${fmtNum(roofVoidR, 2)} м²·°C/Вт ≥ R_т.пр = ${fmtNum(roof.R_required, 2)} м²·°C/Вт`,
      '(3.2)',
      `Где R_в.п = ${fmtNum(calc.cipher.overrides?.hollowCoreSlab?.R_zvp ?? 0.15, 2)} м²·°C/Вт — термическое сопротивление замкнутой воздушной прослойки по табл. Д.1 СП 2.04.01-2020.`
    ),
    ...pFormula(
      `Δt_в = (t_в − t_н) / (R_0^ф · α_в) = (${fmtNum(internalConditions.t_v, 1)} − (${fmtNum(roof.design_t_out, 1)})) / (${fmtNum(roofVoidR, 2)} · ${fmtTrim(roofAlphaV, 1)}) = ${fmtNum(roof.delta_t_actual, 2)} °C ≤ ${fmtNum(roof.delta_t_norm, 1)} °C;   τ_в = t_в − Δt_в = ${fmtNum(internalConditions.t_v, 1)} − ${fmtNum(roof.delta_t_actual, 2)} = ${fmtNum(roof.voidSection.tau_v_steady, 2)} °C > t_р = ${fmtNum(roof.dew_point, 2)} °C`,
      '(3.3)'
    ),
    ...pFormula(
      `R_п = ${fmtNum(roof.total_R_p, 2)} м²·ч·Па/мг (${roof.hollowCore.airGapMuMode === 'mu_1' ? 'μ_возд = 1 мг/(м·ч·Па)' : 'R_п.возд = 0 по СП 2.04.01-2020'})`,
      '(3.4)'
    ),
    ...(showRoofDual
      ? (() => {
          const roofNoVbSec =
            roof.vaporBarrier && noVbCalc ? noVbCalc.roof.voidSection : roof.unprotectedVoidSection!;
          const roofNoVbR = roofNoVbSec.R_total_section;
          const roofNoVbRp =
            roof.vaporBarrier && noVbCalc
              ? noVbCalc.roof.total_R_p
              : roof.unprotectedVoidSection!.total_Rp ?? roof.total_R_p;
          const roofWithVbSec = roof.vaporBarrier ? roof.voidSection : (roof.protectedVoidSection ?? roof.voidSection);
          const roofWithVbR = roofWithVbSec.R_total_section;
          const roofWithVbRp = roof.vaporBarrier
            ? roof.total_R_p
            : roof.protectedVoidSection?.total_Rp ?? roof.total_R_p;
          const roofVbDesc = roof.vaporBarrier
            ? `${roof.vaporBarrier.name} (δ = ${fmtTrim(roof.vaporBarrier.thicknessMm, 2)} мм, R_п = ${fmtTrim(roof.vaporBarrier.R_p, 3)} м²·ч·Па/мг; ${roof.vaporBarrier.placementLabel})`
            : 'расчётный слой пароизоляции';
          return [
            pHeading('3.2.1. Вариант 1 — Расчет влажностного режима покрытия БЕЗ пароизоляции (сечение по пустоте)', 3),
            ...pFormula(
              `R_0^ф (без ПИ) = ${fmtNum(roofNoVbR, 2)} м²·°C/Вт;   R_п^(без ПИ) = ${fmtNum(roofNoVbRp, 2)} м²·ч·Па/мг`,
              '(3.4а)'
            ),
            ...makeStepByStepMoistureEquations(
              roofNoVbSec.crossSectionProfile,
              internalConditions.t_v,
              climate.t_heating_period,
              roofNoVbR,
              internalConditions.e_v,
              e_n_ot,
              roofNoVbRp,
              '3а'
            ),
            ...makeProfileWordTable(
              'Таблица 3.2а – Распределение температуры и парциального давления водяного пара в покрытии БЕЗ ПАРОИЗОЛЯЦИИ (Вариант 1, сечение по пустоте)',
              roofNoVbSec.crossSectionProfile,
              false,
              'покрытия',
              'without_vb'
            ),
            pHeading('3.2.2. Вариант 2 — Повторный расчет влажностного режима покрытия С пароизоляцией (сечение по пустоте)', 3),
            pText(`Принятая пароизоляция: ${roofVbDesc}.`),
            ...pFormula(
              `R_0^ф (с ПИ) = ${fmtNum(roofWithVbR, 2)} м²·°C/Вт;   R_п^(с ПИ) = ${fmtNum(roofWithVbRp, 2)} м²·ч·Па/мг`,
              '(3.4б)'
            ),
            ...makeStepByStepMoistureEquations(
              roofWithVbSec.crossSectionProfile,
              internalConditions.t_v,
              climate.t_heating_period,
              roofWithVbR,
              internalConditions.e_v,
              e_n_ot,
              roofWithVbRp,
              '3'
            ),
            ...makeProfileWordTable(
              'Таблица 3.2б – Распределение температуры и парциального давления водяного пара в покрытии С ПАРОИЗОЛЯЦИЕЙ (Вариант 2, сечение по пустоте)',
              roofWithVbSec.crossSectionProfile,
              true,
              'покрытия',
              'with_vb'
            ),
          ];
        })()
      : [
          ...makeStepByStepMoistureEquations(
            roofVoidProfile,
            internalConditions.t_v,
            climate.t_heating_period,
            roofVoidR,
            internalConditions.e_v,
            e_n_ot,
            roof.total_R_p,
            '3'
          ),
          ...makeProfileWordTable(
            'Таблица 3.2 – Распределение температуры и парциального давления водяного пара в покрытии (сечение по пустоте)',
            roofVoidProfile,
            !roof.voidSection.condensationRisk,
            'покрытия',
            'single'
          ),
        ]),
    ...(showRoofDual && noVbCalc
      ? [
          ...(await makeDrawingBlocks(
            generateMoistureRegimeGraphSvg(noVbCalc, 'roof', 'БЕЗ пароизоляции'),
            `Рисунок 3.2а – График распределения температур t, давлений насыщенного E и водяного пара e по сечению покрытия ${roof.construction.id} БЕЗ пароизоляции (Вариант 1${noVbCalc.roof.moistureCondensationRisk ? ', с зоной конденсации' : ''})`,
            760,
            430
          )),
          ...(await makeDrawingBlocks(
            generateMoistureRegimeGraphSvg(calc, 'roof', 'С пароизоляцией'),
            `Рисунок 3.2б – График распределения температур t, давлений насыщенного E и водяного пара e по сечению покрытия ${roof.construction.id} С пароизоляцией (Вариант 2${!roof.moistureCondensationRisk ? ', без конденсации' : ''})`,
            760,
            430
          )),
        ]
      : await makeDrawingBlocks(
          generateMoistureRegimeGraphSvg(calc, 'roof'),
          `Рисунок 3.2 – График распределения температур t, давлений насыщенного E и водяного пара e по сечению покрытия ${roof.construction.id} (сечение по пустоте)`,
          760,
          430
        ))
  );

  // =========================================================================
  // РАЗДЕЛ 4. ПЕРЕКРЫТИЕ НАД ТЕХНИЧЕСКИМ ПОДПОЛЬЕМ (СП 2.04.01-2020, ПРИЛ. К.1)
  // =========================================================================
  const tb = basement.thermalBalance;
  const rBezUtSymbolic = basement.R_without_ins_symbolic.replace(/R_без ут/g, 'R_без.ут');
  const rBezUtSubstituted = basement.R_without_ins_substituted.replace(/R_без ут/g, 'R_без.ут');
  const deltaInsSymbolic = basement.delta_ins_symbolic.replace(/R_без ут/g, 'R_без.ут');
  const deltaInsSubstituted = basement.delta_ins_substituted.replace(/R_без ут/g, 'R_без.ут');

  children.push(
    pHeading(`4. ТЕПЛОВОЙ БАЛАНС И ВЛАЖНОСТНЫЙ РЕЖИМ ТЕХНИЧЕСКОГО ПОДПОЛЬЯ (${basement.construction.id})`, 1),
    pText(
      `Перекрытие над техническим подпольем ${basement.construction.id} (${basement.construction.name}, условия эксплуатации «${internalConditions.basementExploitationConditions}» по Примечанию к табл. 5.2 СП 2.04.01-2020) рассчитывается с коэффициентами теплоотдачи α_в.п = ${fmtTrim(basement.alpha_v, 1)} Вт/(м²·°C) и α_п = ${fmtTrim(basement.alpha_n, 1)} Вт/(м²·°C) (${basement.alpha_n_label}, а не 23, т.к. снизу — воздух техподполья). Тепловой баланс выполнен по СП 2.04.01-2020 (Приложение К.1): приведенный прямоугольник плана ${fmtNum(tb.longSide, 1)} × ${fmtNum(tb.shortSide, 2)} м (F_пер = ${fmtNum(tb.floorArea, 1)} м²), 4 зоны пола по грунту (начало 1-й зоны по стене: ${tb.zone1WallHeightLabel}, h_1.ст = ${fmtNum(tb.zone1WallHeight, 2)} м → w_1 = ${fmtNum(tb.zones[0]?.floorStripWidth ?? 0, 2)} м), наружные стены цоколя (h_цок.ср = ${fmtNum(tb.h_plinth_avg, 2)} м, F_цок = ${fmtNum(tb.area_plinth, 2)} м², R_цок = ${fmtNum(tb.R_plinth, 2)} м²·°C/Вт, α_в.цок = ${fmtTrim(basement.alpha_v_plinth, 1)}, α_н.цок = ${fmtTrim(basement.alpha_n_plinth, 1)}) и цилиндрические инженерные сети подвала (СО, ГВС, ТС).${
        basement.vaporBarrier
          ? ` В конструкции ПТП предусмотрена пароизоляция: ${basement.vaporBarrier.name} (δ = ${fmtTrim(basement.vaporBarrier.thicknessMm, 2)} мм, R_п = ${fmtTrim(basement.vaporBarrier.R_p, 3)} м²·ч·Па/мг; расположение: ${basement.vaporBarrier.placementLabel}).`
          : ''
      }`
    ),
    ...(await makeDrawingBlocks(
      generateBasementSlabDrawingSvg(calc),
      `Рисунок 4.1 – Конструкция перекрытия над техническим подпольем ${basement.construction.id} (по рис. 1.3 А. С. Шибеко)`,
      680,
      265
    )),
    pHeading('4.1. Геометрические характеристики подвала, зон пола по грунту и теплотехнический расчет перекрытия', 2),
    ...(await makeDrawingBlocks(
      generateBasementPlanZonesSvg(calc),
      'Рисунок 4.2 – Приведенный план подвала L × B, отметки цоколя и 4 зоны пола по грунту (СП 2.04.01-2020, Прил. К.1)',
      680,
      265
    )),
    ...pFormula(
      tb.dimensionInputMode === 'two_sides'
        ? `F_пер = L · B = ${fmtNum(tb.longSide, 1)} · ${fmtNum(tb.shortSide, 2)} = ${fmtNum(tb.floorArea, 1)} м²;   V_п = F_пер · H_под = ${fmtNum(tb.floorArea, 1)} · ${fmtNum(tb.basementHeight, 2)} = ${fmtNum(tb.volume, 1)} м³;   h_цок.ср = ${fmtNum(tb.h_plinth_avg, 2)} м;   F_цок = ${fmtNum(tb.area_plinth, 2)} м²;   h_1.ст = ${fmtNum(tb.zone1WallHeight, 2)} м → w_1 = ${fmtNum(tb.zones[0]?.floorStripWidth ?? 0, 2)} м`
        : `B = F_пер / L = ${fmtNum(tb.floorArea, 1)} / ${fmtNum(tb.longSide, 1)} = ${fmtNum(tb.shortSide, 2)} м;   V_п = F_пер · H_под = ${fmtNum(tb.floorArea, 1)} · ${fmtNum(tb.basementHeight, 2)} = ${fmtNum(tb.volume, 1)} м³;   h_цок.ср = ${fmtNum(tb.h_plinth_avg, 2)} м;   F_цок = ${fmtNum(tb.area_plinth, 2)} м²;   h_1.ст = ${fmtNum(tb.zone1WallHeight, 2)} м → w_1 = ${fmtNum(tb.zones[0]?.floorStripWidth ?? 0, 2)} м`,
      '(4.1)'
    ),
    ...pFormula(
      `G_вент = 0,28 · V_п · n_а · c_в · ρ_н = 0,28 · ${fmtNum(tb.volume, 1)} · ${fmtNum(tb.airExchangeRate, 2)} · 1,0 · ${fmtNum(tb.rho_out, 2)} = ${fmtNum(tb.G_vent, 2)} Вт/°C;   R_пол = ΣF_i / Σ(F_i / R_i) = ${fmtNum(tb.totalFloorGroundArea, 2)} / ${fmtNum(tb.sum_F_over_R_floor, 3)} = ${fmtNum(tb.R_floor_eq, 2)} м²·°C/Вт;   R_цок = ${fmtNum(tb.R_plinth, 2)} м²·°C/Вт`,
      '(4.2)'
    ),
    pTableCaption('Таблица 4.1 – Расчет приведенного сопротивления теплопередаче пола по грунту по 4 зонам (СП 2.04.01-2020, Прил. К.1)'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Зона', { header: true }),
            makeCell('R_i, м²·°C/Вт', { header: true }),
            makeCell('h_ст, м', { header: true }),
            makeCell('w_i, м', { header: true }),
            makeCell('F_стена, м²', { header: true }),
            makeCell('F_пол, м²', { header: true }),
            makeCell('F_i, м²', { header: true }),
            makeCell('F_i / R_i, Вт/°C', { header: true }),
          ],
        }),
        ...tb.zones.map(
          (z) =>
            new TableRow({
              children: [
                makeCell(`${z.zoneIndex}`, { bold: true }),
                makeCell(fmtNum(z.R_zone, 1)),
                makeCell(fmtNum(z.wallBandHeight, 2)),
                makeCell(fmtNum(z.floorStripWidth, 2)),
                makeCell(fmtNum(z.area_wall, 2)),
                makeCell(fmtNum(z.area_floor, 2)),
                makeCell(fmtNum(z.area_total, 2), { bold: true }),
                makeCell(fmtNum(z.F_over_R, 3)),
              ],
            })
        ),
        new TableRow({
          children: [
            makeCell(`Итого по 4 зонам (R_пол = ${fmtNum(tb.R_floor_eq, 2)} м²·°C/Вт):`, {
              result: true,
              colSpan: 6,
              align: AlignmentType.RIGHT,
            }),
            makeCell(fmtNum(tb.totalFloorGroundArea, 2), { result: true }),
            makeCell(fmtNum(tb.sum_F_over_R_floor, 3), { result: true }),
          ],
        }),
      ],
    }),
    pTableCaption('Таблица 4.2 – Теплопоступления от инженерных сетей в подвале (СО, ГВС, ТС — СП 2.04.01-2020, Прил. К.1)'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Участок сети', { header: true, sizePt: 9 }),
            makeCell('d_вн, мм', { header: true, sizePt: 9 }),
            makeCell('r_нар, м', { header: true, sizePt: 9 }),
            makeCell('l, м', { header: true, sizePt: 9 }),
            makeCell('t, °C', { header: true, sizePt: 9 }),
            makeCell('F_нар, м²', { header: true, sizePt: 9 }),
            makeCell('R_из', { header: true, sizePt: 9 }),
            makeCell('F/R_из', { header: true, sizePt: 9 }),
            makeCell('t·F/R_из', { header: true, sizePt: 9 }),
          ],
        }),
        ...tb.activeBranches.map(
          (br) =>
            new TableRow({
              children: [
                makeCell(br.label, { align: AlignmentType.LEFT, sizePt: 9 }),
                makeCell(`${br.d_inner_mm}`, { sizePt: 9 }),
                makeCell(fmtNum(br.r_outer, 4), { sizePt: 9 }),
                makeCell(fmtNum(br.length, 1), { sizePt: 9 }),
                makeCell(fmtNum(br.temp, 0), { sizePt: 9 }),
                makeCell(fmtNum(br.area, 2), { sizePt: 9 }),
                makeCell(fmtNum(br.R_ins, 3), { sizePt: 9 }),
                makeCell(fmtNum(br.U_branch, 2), { sizePt: 9 }),
                makeCell(fmtNum(br.Q_num, 1), { bold: true, sizePt: 9 }),
              ],
            })
        ),
        new TableRow({
          children: [
            makeCell('Итого по активным инженерным сетям подвала:', {
              result: true,
              colSpan: 7,
              align: AlignmentType.RIGHT,
              sizePt: 9,
            }),
            makeCell(fmtNum(tb.sum_U_pipes, 2), { result: true, sizePt: 9 }),
            makeCell(fmtNum(tb.sum_Q_pipes_num, 1), { result: true, sizePt: 9 }),
          ],
        }),
      ],
    }),
    ...pFormula(
      `r_нар = d_вн/2 + δ_из;   R_из = δ_из/λ_из + 1/6;   F_нар = 2·π·r_нар·l;   Σ(F/R_из) = ${fmtNum(tb.sum_U_pipes, 2)} Вт/°C;   Σ(t·F/R_из) = ${fmtNum(tb.sum_Q_pipes_num, 1)} Вт`,
      '(4.2а)'
    ),
    pTableCaption(`Таблица 4.3 – Теплотехнические характеристики слоев перекрытия над техподпольем (условия эксплуатации «${internalConditions.basementExploitationConditions}») и проверка конденсации`),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('№ слоя', { header: true }),
            makeCell('Материал слоя ПТП', { header: true }),
            makeCell('Толщина δ, м', { header: true }),
            makeCell('λ, Вт/(м·°C)', { header: true }),
            makeCell('s, Вт/(м²·°C)', { header: true }),
            makeCell('μ, мг/(м·ч·Па)', { header: true }),
            makeCell('R_i, м²·°C/Вт', { header: true }),
            makeCell('R_пi, м²·ч·Па/мг', { header: true }),
          ],
        }),
        ...basement.layers.map(
          (l, idx) =>
            new TableRow({
              children: [
                makeCell(l.isVaporBarrier ? 'ПИ' : `${idx + 1}`),
                makeCell(l.materialName, { align: AlignmentType.LEFT }),
                makeCell(fmtNum(l.thickness, 3)),
                makeCell(fmtTrim(l.lambda, 4)),
                makeCell(fmtTrim(l.s, 2)),
                makeCell(fmtTrim(l.mu, 4)),
                makeCell(fmtNum(l.R, 3), { bold: true }),
                makeCell(fmtNum(l.R_p, 3)),
              ],
            })
        ),
        new TableRow({
          children: [
            makeCell(`Итого по техподполью${basement.isRManual ? ' (R_ПТП задано вручную)' : ''}:`, { result: true, colSpan: 2, align: AlignmentType.RIGHT }),
            makeCell(`Rптп = ${fmtNum(basement.R_ptp, 2)}`, { result: true }),
            makeCell(`tп = ${fmtNum(basement.crawlSpaceTemp_t_p, 2)} °C`, { result: true }),
            makeCell(`Δtп = ${fmtNum(basement.delta_t_floor, 2)} °C`, { result: true }),
            makeCell(`τв.цок = ${fmtNum(basement.tau_v_basement_wall, 2)} °C`, { result: true }),
            makeCell(`tр.п = ${fmtNum(basement.dew_point_basement, 2)} °C`, { result: true }),
            makeCell(`Rп = ${fmtNum(basement.total_R_p, 2)}`, { result: true }),
          ],
        }),
      ],
    }),
    ...pFormula(
      `${basement.R_min_symbolic} = ${basement.R_min_substituted}${basement.isRMinManual ? ` → принято пользователем: R_min.пер = ${fmtNum(basement.R_required, 2)} м²·°C/Вт` : ''};   ${rBezUtSymbolic} = ${rBezUtSubstituted}`,
      '(4.3)'
    ),
    ...pFormula(
      `${deltaInsSymbolic} = ${deltaInsSubstituted} → принято δ_ут = ${fmtNum(basement.delta_insulation_adopted, 3)} м (${Math.round(basement.delta_insulation_adopted * 1000)} мм)${basement.isDeltaInsManual ? ' (задано пользователем)' : ''}`,
      '(4.4)'
    ),
    ...pFormula(
      `${basement.R_req_actual_tp_symbolic} = ${basement.R_req_actual_tp_substituted};   ${basement.delta_ins_warm_symbolic.replace(/R_без ут/g, 'R_без.ут')} = ${basement.delta_ins_warm_substituted}`,
      '(4.4а)',
      basement.isBasementWarm
        ? basement.delta_insulation_warm_calc <= 0
          ? `Так как в подвале тепло (t_п = ${fmtNum(basement.crawlSpaceTemp_t_p, 2)} °C > t_п.мин = ${fmtNum(basement.t_p_min, 1)} °C) и R_без.ут ≥ R_тр.факт, утеплитель можно взять тоньше (вплоть до 0 мм).`
          : `Так как в подвале тепло (t_п = ${fmtNum(basement.crawlSpaceTemp_t_p, 2)} °C > t_п.мин = ${fmtNum(basement.t_p_min, 1)} °C), толщину утеплителя можно уменьшить до δ_ут ≈ ${Math.round(basement.delta_insulation_warm_recommended * 1000)} мм.`
        : `При снижении толщины утеплителя увеличивается теплопоступление в техподполье, что повышает расчетную температуру t_п.`
    ),
    ...pFormula(
      `${basement.R_ptp_symbolic} = ${basement.R_ptp_substituted} (≥ R_min.пер = ${fmtNum(basement.R_required, 2)} м²·°C/Вт);   R_п.ПТП = 1/37 + ΣR_пi + 1/77 = ${fmtNum(basement.total_R_p, 2)} м²·ч·Па/мг`,
      '(4.5)'
    ),
    pHeading('4.2. Полное уравнение теплового баланса технического подполья (2 баланса: с R_min.пер и с учетом утеплителя)', 2),
    pText(
      `Расчет теплового баланса технического подполья по СП 2.04.01-2020 (Прил. К.1) выполняется в 2 этапа: Баланс №1 (предварительный) — при минимальном требуемом сопротивлении перекрытия R_min.пер = ${fmtNum(basement.R_required, 2)} м²·°C/Вт; Баланс №2 (окончательный) — с учетом принятого слоя утеплителя (R_ПТП = ${fmtNum(basement.R_ptp, 2)} м²·°C/Вт):`
    ),
    ...pFormula(tb.balanceEquationSymbolic, '(4.6)'),
    pText(
      `1) Баланс №1 — предварительный при R_пер = R_min.пер = ${fmtNum(basement.thermalBalanceMin.R_ptp_used, 2)} м²·°C/Вт (F_пер / R_min.пер = ${fmtNum(basement.thermalBalanceMin.U_ceiling, 2)} Вт/°C):`
    ),
    ...pFormula(basement.thermalBalanceMin.balanceLinearSubstituted, '(4.7а)'),
    ...pFormula(
      `t_п(1) = [${basement.thermalBalanceMin.balanceNumeratorSubstituted}] / [${basement.thermalBalanceMin.balanceDenominatorSubstituted}] = ${fmtNum(basement.thermalBalanceMin.balanceNumerator, 2)} / ${fmtNum(basement.thermalBalanceMin.balanceDenominator, 2)} = ${fmtNum(basement.thermalBalanceMin.t_p_calculated, 2)} °C`,
      '(4.7б)'
    ),
    pText(
      `2) Баланс №2 — окончательный с учетом утеплителя при R_пер = R_ПТП = ${fmtNum(basement.R_ptp, 2)} м²·°C/Вт (F_пер / R_ПТП = ${fmtNum(tb.U_ceiling, 2)} Вт/°C):`
    ),
    ...pFormula(tb.balanceLinearSubstituted, '(4.8а)'),
    ...pFormula(
      `t_п(2) = [${tb.balanceNumeratorSubstituted}] / [${tb.balanceDenominatorSubstituted}] = ${fmtNum(tb.balanceNumerator, 2)} / ${fmtNum(tb.balanceDenominator, 2)} = ${fmtNum(basement.crawlSpaceTemp_t_p, 2)} °C ≥ +${fmtNum(basement.t_p_min, 1)} °C`,
      '(4.8б)'
    ),
    ...pFormula(
      tb.balanceReducedEquation,
      '(4.8в)',
      `Расчетная температура воздуха в техподполье: по Балансу №1 (при R_min.пер = ${fmtNum(basement.R_required, 2)} м²·°C/Вт) t_п(1) = ${fmtNum(basement.thermalBalanceMin.t_p_calculated, 2)} °C; по Балансу №2 (с учетом принятого утеплителя R_ПТП = ${fmtNum(basement.R_ptp, 2)} м²·°C/Вт) t_п = ${fmtNum(basement.crawlSpaceTemp_t_p, 2)} °C ≥ +${fmtNum(basement.t_p_min, 1)} °C.`
    ),
    ...pFormula(
      `${basement.delta_t_floor_symbolic} = ${basement.delta_t_floor_substituted} ≤ Δt_в.п^норм = ${fmtNum(basement.delta_t_floor_norm, 1)} °C;   τ_в.пол = t_в − Δt_в.п = ${fmtTrim(internalConditions.t_v, 1)} − ${fmtNum(basement.delta_t_floor, 2)} = ${fmtNum(basement.tau_v_floor, 2)} °C`,
      '(4.9а)'
    ),
    ...pFormula(
      `${tb.R_plinth_symbolic} = ${tb.R_plinth_substituted};   ${tb.tau_v_plinth_above_symbolic} = ${tb.tau_v_plinth_above_substituted};   ${tb.tau_n_plinth_above_symbolic} = ${tb.tau_n_plinth_above_substituted};   ${tb.tau_v_plinth_below_symbolic} = ${tb.tau_v_plinth_below_substituted}`,
      '(4.9б)',
      !basement.isCondensationOnWall
        ? `Проверка конденсации на цоколе: τ_в^НС и τ_в^НСП > t_р.п = ${fmtNum(basement.dew_point_basement, 2)} °C; e_п = ${fmtNum(basement.e_p, 2)} Па < E(τ_в^НС) = ${fmtNum(basement.E_tau_plinth_above, 1)} Па и E(τ_в^НСП) = ${fmtNum(basement.E_tau_plinth_below, 1)} Па (φ_п = ${basement.crawlSpaceRH}%) — конденсация исключена.`
        : `ВНИМАНИЕ: риск конденсации на цоколе при φ_п = ${basement.crawlSpaceRH}%! t_р.п = ${fmtNum(basement.dew_point_basement, 2)} °C, e_п = ${fmtNum(basement.e_p, 2)} Па vs E(τ_в^НС) = ${fmtNum(basement.E_tau_plinth_above, 1)} Па, E(τ_в^НСП) = ${fmtNum(basement.E_tau_plinth_below, 1)} Па.`
    ),
    pHeading('4.3. Проверка влажностного режима перекрытия над техподпольем (ПТП)', 2),
    ...pFormula(
      `t_x = t_в − [(t_в − t_п) / R_ПТП] · (1/α_в.п + Σδ_i/λ_i)`,
      '(4.10)'
    ),
    ...pFormula(
      `e_x = e_в − [(e_в − e_п) / R_п.ПТП] · (1/37 + ΣR_пi),   где e_п = (${basement.crawlSpaceRH}/100) · ${fmtNum(basement.E_p, 1)} = ${fmtNum(basement.e_p, 2)} Па`,
      '(4.11)'
    ),
    ...(showBasementDual && noVbCalc
      ? (() => {
          const baseNoVb = noVbCalc.basement;
          const baseVb = basement.vaporBarrier!;
          return [
            pHeading('4.3.1. Вариант 1 — Расчет влажностного режима ПТП БЕЗ пароизоляции', 3),
            ...pFormula(
              `R_ПТП^(без ПИ) = ${fmtNum(baseNoVb.R_ptp, 2)} м²·°C/Вт;   t_п^(без ПИ) = ${fmtNum(baseNoVb.crawlSpaceTemp_t_p, 2)} °C;   R_п.ПТП^(без ПИ) = ${fmtNum(baseNoVb.total_R_p, 2)} м²·ч·Па/мг;   e_п = ${fmtNum(baseNoVb.e_p, 2)} Па`,
              '(4.11а)'
            ),
            ...makeStepByStepMoistureEquations(
              baseNoVb.crossSectionProfile,
              internalConditions.t_v,
              baseNoVb.crawlSpaceTemp_t_p,
              baseNoVb.R_ptp,
              internalConditions.e_v,
              baseNoVb.e_p,
              baseNoVb.total_R_p,
              '4а'
            ),
            ...makeProfileWordTable(
              `Таблица 4.4а – Распределение температуры и парциального давления водяного пара в перекрытии ПТП (${basement.construction.id}) БЕЗ ПАРОИЗОЛЯЦИИ (Вариант 1)`,
              baseNoVb.crossSectionProfile,
              false,
              'перекрытия над техподпольем',
              'without_vb'
            ),
            pHeading('4.3.2. Вариант 2 — Повторный расчет влажностного режима ПТП С пароизоляцией', 3),
            pText(
              `Принятая пароизоляция: ${baseVb.name} (δ = ${fmtTrim(baseVb.thicknessMm, 2)} мм, R_п = ${fmtTrim(baseVb.R_p, 3)} м²·ч·Па/мг; расположение: ${baseVb.placementLabel}).`
            ),
            ...pFormula(
              `R_ПТП^(с ПИ) = ${fmtNum(basement.R_ptp, 2)} м²·°C/Вт;   t_п^(с ПИ) = ${fmtNum(basement.crawlSpaceTemp_t_p, 2)} °C;   R_п.ПТП^(с ПИ) = ${fmtNum(basement.total_R_p, 2)} м²·ч·Па/мг;   e_п = ${fmtNum(basement.e_p, 2)} Па`,
              '(4.11б)'
            ),
            ...makeStepByStepMoistureEquations(
              basement.crossSectionProfile,
              internalConditions.t_v,
              basement.crawlSpaceTemp_t_p,
              basement.R_ptp,
              internalConditions.e_v,
              basement.e_p,
              basement.total_R_p,
              '4'
            ),
            ...makeProfileWordTable(
              `Таблица 4.4б – Распределение температуры и парциального давления водяного пара в перекрытии ПТП (${basement.construction.id}) С ПАРОИЗОЛЯЦИЕЙ (Вариант 2)`,
              basement.crossSectionProfile,
              true,
              'перекрытия над техподпольем',
              'with_vb'
            ),
          ];
        })()
      : [
          ...makeStepByStepMoistureEquations(
            basement.crossSectionProfile,
            internalConditions.t_v,
            basement.crawlSpaceTemp_t_p,
            basement.R_ptp,
            internalConditions.e_v,
            basement.e_p,
            basement.total_R_p,
            '4'
          ),
          ...makeProfileWordTable(
            `Таблица 4.4 – Распределение температуры и парциального давления водяного пара в перекрытии над техподпольем (${basement.construction.id})`,
            basement.crossSectionProfile,
            !basement.crossSectionProfile.slice(1, -1).some((p) => p.delta_margin < 0),
            'перекрытия над техподпольем',
            'single'
          ),
        ]),
    ...(showBasementDual && noVbCalc
      ? [
          ...(await makeDrawingBlocks(
            generateMoistureRegimeGraphSvg(noVbCalc, 'basement', 'БЕЗ пароизоляции'),
            `Рисунок 4.3а – График распределения температур t, давлений насыщенного E и водяного пара e по сечению перекрытия ПТП (${basement.construction.id}) БЕЗ пароизоляции (Вариант 1${noVbCalc.basement.moistureCondensationRisk ? ', с зоной конденсации' : ''})`,
            760,
            430
          )),
          ...(await makeDrawingBlocks(
            generateMoistureRegimeGraphSvg(calc, 'basement', 'С пароизоляцией'),
            `Рисунок 4.3б – График распределения температур t, давлений насыщенного E и водяного пара e по сечению перекрытия ПТП (${basement.construction.id}) С пароизоляцией (Вариант 2${!basement.moistureCondensationRisk ? ', без конденсации' : ''})`,
            760,
            430
          )),
        ]
      : await makeDrawingBlocks(
          generateMoistureRegimeGraphSvg(calc, 'basement'),
          `Рисунок 4.3 – График распределения температур t, давлений насыщенного E и водяного пара e по сечению перекрытия ПТП (${basement.construction.id})`,
          760,
          430
        ))
  );

  // =========================================================================
  // РАЗДЕЛ 5. ТЕПЛОТЕХНИЧЕСКИЙ РАСЧЕТ И ВОЗДУХОПРОНИЦАЕМОСТЬ ОКОН (ТАБЛ. 5.1–5.3)
  // =========================================================================
  children.push(
    pHeading(`5. ТЕПЛОТЕХНИЧЕСКИЙ РАСЧЕТ И ВОЗДУХОПРОНИЦАЕМОСТЬ ОКОН (${win.windowDef.id})`, 1),
    pText(
      `Оконный блок ${win.windowDef.id}: профильная система — ${win.windowDef.profileSystem} (R_непр = ${fmtNum(win.R_opaque, 2)} м²·°C/Вт), стеклопакет — ${win.windowDef.glazingType} (R_св = ${fmtNum(win.R_transparent, 2)} м²·°C/Вт), конструктивная схема — Вариант ${win.windowDef.typeScheme}, габариты H × B = ${win.windowDef.dim.H} × ${win.windowDef.dim.B} мм. Площади участков F_i вычисляются с точностью до 5 знаков после запятой, чтобы выполнялось точное равенство ΣF_непр + ΣF_св = F_ок.`
    ),
    ...(await makeDrawingBlocks(
      generateWindowDrawingSvg(calc),
      `Рисунок 5.1 – Конструктивная схема оконного блока ${win.windowDef.id} (Вариант ${win.windowDef.typeScheme}, по рис. 6.1–6.2 А. С. Шибеко)`,
      680,
      310
    )),
    pTableCaption('Таблица 5.1 (6.2) – Расчет приведенного сопротивления теплопередаче окна по участкам'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('№ зоны', { header: true }),
            makeCell('Наименование участка окна', { header: true }),
            makeCell('Ширина a_i, мм', { header: true }),
            makeCell('Длина b_i / l_i, мм', { header: true }),
            makeCell('Площадь F_i, м²', { header: true }),
            makeCell('R_тi, м²·°C/Вт', { header: true }),
            makeCell('F_i / R_тi, Вт/°C', { header: true }),
          ],
        }),
        ...win.zones.map(
          (z) =>
            new TableRow({
              children: [
                makeCell(z.code, { bold: true }),
                makeCell(z.name, { align: AlignmentType.LEFT }),
                makeCell(`${z.widthMm}`),
                makeCell(`${z.heightMm}`),
                makeCell(fmtNum(z.area_m2, 5)),
                makeCell(fmtNum(z.R_zone, 2)),
                makeCell(fmtNum(z.F_over_R, 3), { bold: true }),
              ],
            })
        ),
        new TableRow({
          children: [
            makeCell('Итого по непрозрачной части (профиль, уч. 1–9):', {
              result: true,
              colSpan: 4,
              align: AlignmentType.RIGHT,
            }),
            makeCell(fmtNum(win.area_opaque, 5), { result: true }),
            makeCell(fmtNum(win.R_opaque, 2), { result: true }),
            makeCell(fmtNum(win.F_over_R_opaque, 3), { result: true }),
          ],
        }),
        new TableRow({
          children: [
            makeCell('Итого по светопрозрачной части (остекление, уч. I–II):', {
              result: true,
              colSpan: 4,
              align: AlignmentType.RIGHT,
            }),
            makeCell(fmtNum(win.area_transparent, 5), { result: true }),
            makeCell(fmtNum(win.R_transparent, 2), { result: true }),
            makeCell(fmtNum(win.F_over_R_transparent, 3), { result: true }),
          ],
        }),
        new TableRow({
          children: [
            makeCell('Итого по окну (F_ок, R_т.ок, Σ(F_i/R_тi)):', {
              result: true,
              colSpan: 4,
              align: AlignmentType.RIGHT,
            }),
            makeCell(fmtNum(win.area_total, 5), { result: true }),
            makeCell(fmtNum(win.R_actual, 2), { result: true }),
            makeCell(fmtNum(win.sum_F_over_R, 3), { result: true }),
          ],
        }),
      ],
    }),
    ...pFormula(
      `R_т.ок = Σ F_i / Σ(F_i / R_тi) = ${fmtNum(win.area_total, 5)} / (${fmtNum(win.F_over_R_opaque, 3)} + ${fmtNum(win.F_over_R_transparent, 3)}) = ${fmtNum(win.area_total, 5)} / ${fmtNum(win.sum_F_over_R, 3)} = ${fmtNum(win.R_actual, 2)} м²·°C/Вт ≥ R_т.норм = ${fmtNum(win.R_norm, 2)} м²·°C/Вт`,
      '(5.1)'
    ),
    pHeading('5.2. Поэтажный расчет разности давлений Δp_i и требуемого класса воздухопроницаемости окон', 2),
    ...(await makeDrawingBlocks(
      generateBuildingAirflowDrawingSvg(calc),
      'Рисунок 5.2 – Расчетная схема здания для определения воздухопроницаемости окон (по рис. 6.4 А. С. Шибеко)',
      680,
      280
    )),
    ...pFormula(
      `ρ_н = 353 / (273 + t_н) = 353 / (273 + (${fmtNum(climate.t_coldest_5days_092, 0)})) = ${fmtNum(win.rho_n, 2)} кг/м³;   ρ_в = 353 / (273 + t_в) = 353 / (273 + ${fmtNum(internalConditions.t_v, 0)}) = ${fmtNum(win.rho_v, 2)} кг/м³;   ρ_н − ρ_в = ${fmtNum(win.delta_rho, 2)} кг/м³`,
      '(5.2)'
    ),
    ...pFormula(
      `Δp_i = (H − h_i) · g · (ρ_н − ρ_в) + 0,5 · ρ_н · v_ср² · (c_н − c_п) · k_i`,
      '(5.3 / 6.2)',
      `где H = h_цок + N·H_эт${win.hasAttic ? ' + 2,0' : ''} + ${fmtNum(win.shaftHeight, 1)} = ${fmtNum(win.h_plinth, 2)} + ${cipher.floorsCount}·${fmtNum(win.floorHeight, 2)}${win.hasAttic ? ' + 2,0' : ''} + ${fmtNum(win.shaftHeight, 1)} = ${fmtNum(win.H_building, 2)} м (${win.hasAttic ? 'с чердаком' : 'без чердака'}, H/d = ${fmtNum(win.H_over_d, 2)}); h_i = h_цок + ${fmtNum(win.floorHeight / 2, 2)} + ${fmtNum(win.floorHeight, 2)}·(i − 1) — высота центра окна i-го этажа, м; g = 9,81 м/с²; v_ср = ${fmtNum(win.v_sr, 1)} м/с; c_н − c_п = ${
        win.isManualDeltaC
          ? `${fmtNum(win.delta_c, 4)} (введено пользователем)`
          : `${fmtNum(win.c_n, 1)} − (${fmtNum(win.c_p, 4)}) = ${fmtNum(win.delta_c, 4)}`
      }; k_i — коэффициент изменения скоростного напора ветра по высоте для типа местности «${win.terrainType}» (${win.terrainReason}; ${win.isTerrainManual ? 'выбран вручную' : `автоматически по г. ${climate.name}`}).`
    ),
    ...pFormula(
      `R_в.тр = (1 / G_норм) · (Δp_i / Δp_0)^(2/3),   где G_норм = ${fmtNum(win.G_norm, 1)} кг/(м²·ч), Δp_0 = 10 Па`,
      '(5.4 / 6.3)'
    ),
    pTableCaption('Таблица 5.2 (6.1) – Классификация окон по воздухопроницаемости при Δp_0 = 10 Па (СТБ 939-2013)'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Класс по воздухопроницаемости', { header: true }),
            makeCell('Объемная воздухопроницаемость Q_10, м³/(ч·м²)', { header: true }),
            makeCell('Сопротивление воздухопроницанию R_в, (м²·ч)/кг', { header: true }),
          ],
        }),
        ...WINDOW_AIR_PERMEABILITY_CLASSES.map(
          (row) =>
            new TableRow({
              children: [
                makeCell(`Класс ${row.classLetter}`, { bold: true }),
                makeCell(row.volumePermeabilityRange),
                makeCell(row.rvRangeText, { bold: true }),
              ],
            })
        ),
      ],
    }),
    pTableCaption(
      'Таблица 5.3 (6.3 и 6.4) – Поэтажный расчет разности давлений Δp_i, требуемого сопротивления воздухопроницанию R_в.тр и выбор класса окон по СТБ 939-2013'
    ),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      borders: TABLE_BORDERS,
      rows: [
        new TableRow({
          tableHeader: true,
          children: [
            makeCell('Этаж', { header: true, sizePt: 9 }),
            makeCell('h_i, м', { header: true, sizePt: 9 }),
            makeCell('k_i', { header: true, sizePt: 9 }),
            makeCell('ρ_н, кг/м³', { header: true, sizePt: 9 }),
            makeCell('ρ_в, кг/м³', { header: true, sizePt: 9 }),
            makeCell('Δp_грав, Па', { header: true, sizePt: 9 }),
            makeCell('Δp_ветр, Па', { header: true, sizePt: 9 }),
            makeCell('Δp_i, Па', { header: true, sizePt: 9 }),
            makeCell('R_в.тр, (м²·ч)/кг', { header: true, sizePt: 9 }),
            makeCell('1,2 · R_в.тр', { header: true, sizePt: 9 }),
            makeCell('Класс окна (СТБ 939)', { header: true, sizePt: 9 }),
          ],
        }),
        ...win.floors.map(
          (fl) =>
            new TableRow({
              children: [
                makeCell(`${fl.floor}`, { bold: true, sizePt: 9 }),
                makeCell(fmtNum(fl.height, 2), { sizePt: 9 }),
                makeCell(fmtNum(fl.k_i, 3), { sizePt: 9 }),
                makeCell(fmtNum(win.rho_n, 2), { sizePt: 9 }),
                makeCell(fmtNum(win.rho_v, 2), { sizePt: 9 }),
                makeCell(fmtNum(fl.delta_p_grav, 2), { sizePt: 9 }),
                makeCell(fmtNum(fl.delta_p_wind, 2), { sizePt: 9 }),
                makeCell(fmtNum(fl.delta_p, 2), { bold: true, sizePt: 9 }),
                makeCell(fmtNum(fl.R_v_required, 3), { bold: true, sizePt: 9 }),
                makeCell(fmtNum(fl.R_v_max, 3), { sizePt: 9 }),
                makeCell(fl.windowClassRangeText || fl.windowClass, { result: true, sizePt: 9 }),
              ],
            })
        ),
      ],
    })
  );

  // =========================================================================
  // ЗАКЛЮЧЕНИЕ И СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ
  // =========================================================================
  children.push(
    pHeading('ЗАКЛЮЧЕНИЕ', 1),
    pText(
      `1. Для наружной стены ${wall.construction.id} принята толщина утеплителя «${wall.insulation.name}» δ_ут = ${fmtNum(wall.delta_insulation_adopted, 3)} м (${Math.round(wall.delta_insulation_adopted * 1000)} мм). Общее сопротивление теплопередаче R_0 = ${fmtNum(wall.R_total, 2)} м²·°C/Вт ≥ R_т.пр = ${fmtNum(wall.R_required, 2)} м²·°C/Вт. Температура внутренней поверхности τ_в = ${fmtNum(wall.tau_v_min, 2)} °C > t_р = ${fmtNum(wall.dew_point, 2)} °C.`
    ),
    pText(
      `2. Для покрытия ${roof.construction.id} (сечение по пустоте) принята толщина утеплителя δ_ут = ${fmtNum(roof.delta_insulation_adopted, 3)} м (${Math.round(roof.delta_insulation_adopted * 1000)} мм). Фактическое сопротивление теплопередаче R_0^ф = ${fmtNum(roofVoidR, 2)} м²·°C/Вт ≥ R_т.пр = ${fmtNum(roof.R_required, 2)} м²·°C/Вт.`
    ),
    pText(
      `3. Для перекрытия над техническим подпольем ${basement.construction.id} сопротивление теплопередаче R_ПТП = ${fmtNum(basement.R_ptp, 2)} м²·°C/Вт, температура воздуха в подполье из уравнения теплового баланса t_п = ${fmtNum(basement.crawlSpaceTemp_t_p, 2)} °C, температурный перепад на полу первого этажа Δt_п = ${fmtNum(basement.delta_t_floor, 2)} °C ≤ ${fmtNum(basement.delta_t_floor_norm, 1)} °C.`
    ),
    pText(
      `4. Приведенное сопротивление теплопередаче окна ${win.windowDef.id} составляет R_т.ок = ${fmtNum(win.R_actual, 2)} м²·°C/Вт ≥ ${fmtNum(win.R_norm, 2)} м²·°C/Вт. Для всех ${cipher.floorsCount} этажей здания определены разности давлений Δp_i и назначены классы воздухопроницаемости окон по СТБ 939-2013.`
    ),
    pHeading('СПИСОК ИСПОЛЬЗОВАННЫХ ИСТОЧНИКОВ', 1),
    pText(
      '1. СП 2.04.01-2020. Строительная теплотехника. Строительные правила Республики Беларусь. – Минск : Минстройархитектуры Республики Беларусь, 2020.'
    ),
    pText(
      '2. СН 2.04.02-2020. Здания и сооружения. Энергетическая эффективность. Строительные нормы Республики Беларусь. – Минск : Минстройархитектуры Республики Беларусь, 2020.'
    ),
    pText(
      '3. СП 2.04.04-2026. Строительная климатология. Строительные правила Республики Беларусь. – Минск : Минстройархитектуры Республики Беларусь, 2026.'
    ),
    pText(
      '4. СТБ 939-2013. Окна и балконные двери для зданий и сооружений. Общие технические условия. – Минск : Госстандарт, 2013.'
    ),
    pText(
      '5. Строительная теплофизика : учебно-методическое пособие для выполнения курсовой работы / А. С. Шибеко. – Минск : БНТУ, 2018. – 115 с.'
    )
  );

  return new Document({
    creator: 'БНТУ Строительная теплофизика',
    title: `Пояснительная записка БНТУ — ${climate.name} (${cipher.rawCipher})`,
    description: 'Теплотехнический и тепловлажностный расчет наружных ограждающих конструкций здания',
    sections: [
      {
        properties: {
          page: {
            margin: {
              top: 709, // ~12.5 мм (рамка ЕСКД на 8 мм)
              bottom: 709,
              left: 1417, // 25 мм (рамка ЕСКД слева на ~20 мм)
              right: 567, // 10 мм (рамка ЕСКД справа на ~5.5 мм)
            },
            borders: {
              pageBorders: {
                display: PageBorderDisplay.ALL_PAGES,
                offsetFrom: PageBorderOffsetFrom.TEXT,
                zOrder: PageBorderZOrder.FRONT,
              },
              pageBorderTop: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 12 },
              pageBorderBottom: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 12 },
              pageBorderLeft: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 12 },
              pageBorderRight: { style: BorderStyle.SINGLE, size: 12, color: '000000', space: 12 },
            },
          },
        },
        children,
      },
    ],
  });
}

/**
 * Генерирует бинарный буфер .docx (Uint8Array) для проверки в тестах и скачивания в браузере.
 */
export async function buildCourseworkDocxBuffer(
  calc: FullCourseworkCalculation
): Promise<Uint8Array> {
  const doc = await buildCourseworkWordDocument(calc);
  const u8 = await Packer.toBuffer(doc);
  return new Uint8Array(u8);
}

/**
 * Скачивает готовую пояснительную записку в формате Microsoft Word (.docx) в браузере.
 */
export async function exportCourseworkToWord(calc: FullCourseworkCalculation): Promise<void> {
  const doc = await buildCourseworkWordDocument(calc);
  const blob = await Packer.toBlob(doc);
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safeCity = calc.climate.name.replace(/[^\wа-яА-ЯёЁ-]+/g, '_');
  link.href = url;
  link.download = `ПЗ_Теплофизика_БНТУ_${safeCity}_${calc.cipher.wallCode}_${calc.cipher.roofCode}.docx`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
