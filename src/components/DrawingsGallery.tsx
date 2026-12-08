/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Галерея всех чертежей и графиков курсовой работы с экспортом в PDF, JPEG, PNG, SVG и ZIP.
 */

import React, { useMemo, useState } from 'react';
import { FullCourseworkCalculation } from '../logic/calculations';
import {
  generateWallDrawingSvg,
  generateRoofDrawingSvg,
  generateHollowCoreConversionDrawingSvg,
  generateWindowDrawingSvg,
  generateBuildingAirflowDrawingSvg,
  generateBasementSlabDrawingSvg,
  generateBasementPlanZonesSvg,
  generateMoistureRegimeGraphSvg,
} from '../utils/shibekoDrawings';
import {
  ExportableDrawingItem,
  downloadDrawingPdf,
  downloadDrawingRaster,
  downloadDrawingSvg,
  downloadAllDrawingsPdf,
  downloadAllDrawingsZip,
} from '../utils/drawingExport';
import {
  Download,
  FileText,
  FolderArchive,
  Image as ImageIcon,
  Maximize2,
  X,
  Loader2,
  CheckCircle2,
  FileCode2,
} from 'lucide-react';

interface DrawingsGalleryProps {
  calc: FullCourseworkCalculation;
}

type SectionFilter = 'all' | 'wall' | 'roof' | 'window' | 'basement';

function safeSlug(text: string): string {
  return text
    .replace(/\s+/g, '_')
    .replace(/[^a-zA-Z0-9а-яА-ЯёЁ_-]/g, '')
    .slice(0, 32);
}

export function buildAllCourseworkDrawings(
  calc: FullCourseworkCalculation
): ExportableDrawingItem[] {
  const items: ExportableDrawingItem[] = [];
  const wallId = safeSlug(calc.wall.construction.id);
  const roofId = safeSlug(calc.roof.construction.id);
  const winId = safeSlug(calc.window.windowDef.id);
  const baseId = safeSlug(calc.basement.construction.id);

  const isWallDualVb = Boolean(
    calc.wall.unprotectedVariant?.condensationRisk && calc.wall.protectedVariant
  );
  const isRoofDualVb = Boolean(
    calc.roof.unprotectedVoidSection?.condensationRisk && calc.roof.protectedVoidSection
  );

  // Раздел 2 — Наружная стена
  items.push({
    id: 'wall-section',
    figureNumber: '2.1',
    title: `Конструктивная схема наружной стены ${calc.wall.construction.id}`,
    section: 'wall',
    sectionLabel: '2. Стена',
    fileStem: `ris_2_1_stena_${wallId}`,
    svg: generateWallDrawingSvg(calc),
  });

  if (isWallDualVb && calc.wall.unprotectedVariant && calc.wall.protectedVariant) {
    const calcWallUnprot: FullCourseworkCalculation = {
      ...calc,
      wall: {
        ...calc.wall,
        layers: calc.wall.unprotectedVariant.layers,
        crossSectionProfile: calc.wall.unprotectedVariant.crossSectionProfile,
        moisturePoints: calc.wall.unprotectedVariant.moisturePoints,
      },
    };
    const calcWallProt: FullCourseworkCalculation = {
      ...calc,
      wall: {
        ...calc.wall,
        layers: calc.wall.protectedVariant.layers,
        crossSectionProfile: calc.wall.protectedVariant.crossSectionProfile,
        moisturePoints: calc.wall.protectedVariant.moisturePoints,
      },
    };
    items.push({
      id: 'wall-moisture-unprot',
      figureNumber: '2.2а',
      title: `График влажностного режима наружной стены ${calc.wall.construction.id} без пароизоляции`,
      section: 'wall',
      sectionLabel: '2. Стена',
      fileStem: `ris_2_2a_grafik_stena_${wallId}_bez_PI`,
      svg: generateMoistureRegimeGraphSvg(calcWallUnprot, 'wall', 'без пароизоляции'),
    });
    items.push({
      id: 'wall-moisture-prot',
      figureNumber: '2.2б',
      title: `График влажностного режима наружной стены ${calc.wall.construction.id} с пароизоляцией`,
      section: 'wall',
      sectionLabel: '2. Стена',
      fileStem: `ris_2_2b_grafik_stena_${wallId}_s_PI`,
      svg: generateMoistureRegimeGraphSvg(calcWallProt, 'wall', 'с пароизоляцией'),
    });
  } else {
    items.push({
      id: 'wall-moisture',
      figureNumber: '2.2',
      title: `График тепловлажностного режима наружной стены ${calc.wall.construction.id} (t, E, e)`,
      section: 'wall',
      sectionLabel: '2. Стена',
      fileStem: `ris_2_2_grafik_stena_${wallId}`,
      svg: generateMoistureRegimeGraphSvg(calc, 'wall'),
    });
  }

  // Раздел 3 — Покрытие / чердачное перекрытие
  const roofTypeName =
    calc.roof.construction.kind === 'чердачное'
      ? 'чердачного перекрытия'
      : calc.roof.construction.kind === 'над_проездом'
      ? 'перекрытия над проездом'
      : 'совмещённого покрытия';

  items.push({
    id: 'roof-section',
    figureNumber: '3.1',
    title: `Конструктивная схема ${roofTypeName} ${calc.roof.construction.id}`,
    section: 'roof',
    sectionLabel: '3. Покрытие',
    fileStem: `ris_3_1_pokrytie_${roofId}`,
    svg: generateRoofDrawingSvg(calc),
  });

  if (calc.roof.hollowCore) {
    items.push({
      id: 'roof-hollow-core',
      figureNumber: '3.2',
      title: `Приведение круглопустотной ж/б плиты к квадратному сечению пустот (${calc.roof.construction.id})`,
      section: 'roof',
      sectionLabel: '3. Покрытие',
      fileStem: `ris_3_2_plita_pustoty_${roofId}`,
      svg: generateHollowCoreConversionDrawingSvg(calc),
    });
  }

  const roofGraphNum = calc.roof.hollowCore ? '3.3' : '3.2';
  if (isRoofDualVb && calc.roof.unprotectedVoidSection && calc.roof.protectedVoidSection) {
    const calcRoofUnprot: FullCourseworkCalculation = {
      ...calc,
      roof: {
        ...calc.roof,
        voidSection: calc.roof.unprotectedVoidSection,
        crossSectionProfile: calc.roof.unprotectedVoidSection.crossSectionProfile,
        moisturePoints: calc.roof.unprotectedVoidSection.moisturePoints,
      },
    };
    const calcRoofProt: FullCourseworkCalculation = {
      ...calc,
      roof: {
        ...calc.roof,
        voidSection: calc.roof.protectedVoidSection,
        crossSectionProfile: calc.roof.protectedVoidSection.crossSectionProfile,
        moisturePoints: calc.roof.protectedVoidSection.moisturePoints,
      },
    };
    items.push({
      id: 'roof-moisture-unprot',
      figureNumber: `${roofGraphNum}а`,
      title: `График влажностного режима ${roofTypeName} ${calc.roof.construction.id} без пароизоляции`,
      section: 'roof',
      sectionLabel: '3. Покрытие',
      fileStem: `ris_${roofGraphNum.replace('.', '_')}a_grafik_pokrytie_${roofId}_bez_PI`,
      svg: generateMoistureRegimeGraphSvg(calcRoofUnprot, 'roof', 'без пароизоляции'),
    });
    items.push({
      id: 'roof-moisture-prot',
      figureNumber: `${roofGraphNum}б`,
      title: `График влажностного режима ${roofTypeName} ${calc.roof.construction.id} с пароизоляцией`,
      section: 'roof',
      sectionLabel: '3. Покрытие',
      fileStem: `ris_${roofGraphNum.replace('.', '_')}b_grafik_pokrytie_${roofId}_s_PI`,
      svg: generateMoistureRegimeGraphSvg(calcRoofProt, 'roof', 'с пароизоляцией'),
    });
  } else {
    items.push({
      id: 'roof-moisture',
      figureNumber: roofGraphNum,
      title: `График тепловлажностного режима ${roofTypeName} ${calc.roof.construction.id} (t, E, e)`,
      section: 'roof',
      sectionLabel: '3. Покрытие',
      fileStem: `ris_${roofGraphNum.replace('.', '_')}_grafik_pokrytie_${roofId}`,
      svg: generateMoistureRegimeGraphSvg(calc, 'roof'),
    });
  }

  // Раздел 4 — Оконное заполнение (по порядку отчёта!)
  items.push({
    id: 'window-scheme',
    figureNumber: '4.1',
    title: `Конструктивная схема оконного блока ${calc.window.windowDef.id} (${calc.window.windowDef.dim.B}×${calc.window.windowDef.dim.H} мм)`,
    section: 'window',
    sectionLabel: '4. Окна',
    fileStem: `ris_4_1_okno_${winId}`,
    svg: generateWindowDrawingSvg(calc),
  });

  items.push({
    id: 'window-airflow',
    figureNumber: '4.2',
    title: `Расчётная схема здания для определения воздухопроницаемости окон (N = ${calc.cipher.floorsCount} эт., H = ${calc.window.H_building.toFixed(2)} м)`,
    section: 'window',
    sectionLabel: '4. Окна',
    fileStem: `ris_4_2_shema_zdaniya_${calc.cipher.floorsCount}et`,
    svg: generateBuildingAirflowDrawingSvg(calc),
  });

  // Раздел 5 — Подвал / техподполье
  items.push({
    id: 'basement-slab',
    figureNumber: '5.1',
    title: `Конструктивная схема перекрытия над техподпольем ${calc.basement.construction.id}`,
    section: 'basement',
    sectionLabel: '5. Подвал',
    fileStem: `ris_5_1_perekrytie_${baseId}`,
    svg: generateBasementSlabDrawingSvg(calc),
  });

  items.push({
    id: 'basement-plan-zones',
    figureNumber: '5.2',
    title: `Приведённый план технического подполья (4 зоны пола по грунту, L×B = ${calc.basement.thermalBalance.longSide.toFixed(1)}×${calc.basement.thermalBalance.shortSide.toFixed(1)} м)`,
    section: 'basement',
    sectionLabel: '5. Подвал',
    fileStem: `ris_5_2_plan_podvala_${baseId}`,
    svg: generateBasementPlanZonesSvg(calc),
  });

  items.push({
    id: 'basement-moisture',
    figureNumber: '5.3',
    title: `График тепловлажностного режима перекрытия над техподпольем ${calc.basement.construction.id} (t, E, e)`,
    section: 'basement',
    sectionLabel: '5. Подвал',
    fileStem: `ris_5_3_grafik_podval_${baseId}`,
    svg: generateMoistureRegimeGraphSvg(calc, 'basement'),
  });

  return items;
}

export const DrawingsGallery: React.FC<DrawingsGalleryProps> = ({ calc }) => {
  const [filter, setFilter] = useState<SectionFilter>('all');
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<ExportableDrawingItem | null>(null);

  const allDrawings = useMemo(() => buildAllCourseworkDrawings(calc), [calc]);

  const filteredDrawings = useMemo(
    () =>
      filter === 'all'
        ? allDrawings
        : allDrawings.filter((item) => item.section === filter),
    [allDrawings, filter]
  );

  const cipherHeader = `${calc.cipher.buildingType} — ${calc.climate.name} (${calc.climate.id}) — ${calc.wall.construction.id} / ${calc.roof.construction.id} / ${calc.window.windowDef.id} / ${calc.basement.construction.id}`;
  const archiveBase = `chertezhi_${safeSlug(calc.climate.id)}_${safeSlug(calc.wall.construction.id)}`;

  const runAction = async (key: string, label: string, fn: () => Promise<void> | void) => {
    setBusyKey(key);
    setStatusMessage(null);
    try {
      await fn();
      setStatusMessage(`Готово: ${label}`);
      window.setTimeout(() => {
        setStatusMessage((prev) => (prev === `Готово: ${label}` ? null : prev));
      }, 3000);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Ошибка экспорта';
      setStatusMessage(`Ошибка: ${msg}`);
    } finally {
      setBusyKey(null);
    }
  };

  const sectionCounts = useMemo(
    () => ({
      all: allDrawings.length,
      wall: allDrawings.filter((d) => d.section === 'wall').length,
      roof: allDrawings.filter((d) => d.section === 'roof').length,
      window: allDrawings.filter((d) => d.section === 'window').length,
      basement: allDrawings.filter((d) => d.section === 'basement').length,
    }),
    [allDrawings]
  );

  return (
    <section
      data-testid="drawings-gallery"
      className="bg-slate-900 border border-slate-800 rounded-2xl p-6 shadow-xl space-y-5"
    >
      {/* Заголовок и пакетный экспорт */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <ImageIcon className="w-5 h-5 text-blue-400" />
            <span>Все чертежи и графики курсовой работы ({allDrawings.length})</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Нумерация соответствует пояснительной записке (разделы 2–5). Каждый чертёж можно открыть на весь экран или скачать в PDF, JPEG, PNG и SVG.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="drawings-export-all-pdf"
            disabled={busyKey !== null}
            onClick={() =>
              runAction('all-pdf', 'альбом PDF', () =>
                downloadAllDrawingsPdf(filteredDrawings, cipherHeader, `${archiveBase}.pdf`)
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition cursor-pointer disabled:opacity-60 shadow-sm"
          >
            {busyKey === 'all-pdf' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileText className="w-3.5 h-3.5" />
            )}
            <span>Все в PDF</span>
          </button>

          <button
            type="button"
            data-testid="drawings-export-all-jpg"
            disabled={busyKey !== null}
            onClick={() =>
              runAction('all-jpg', 'ZIP-архив JPEG', () =>
                downloadAllDrawingsZip(filteredDrawings, 'jpeg', `${archiveBase}_jpeg.zip`)
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-amber-600/25 hover:bg-amber-600/35 text-amber-200 border border-amber-500/40 transition cursor-pointer disabled:opacity-60"
          >
            {busyKey === 'all-jpg' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FolderArchive className="w-3.5 h-3.5" />
            )}
            <span>ZIP (JPEG)</span>
          </button>

          <button
            type="button"
            data-testid="drawings-export-all-png"
            disabled={busyKey !== null}
            onClick={() =>
              runAction('all-png', 'ZIP-архив PNG', () =>
                downloadAllDrawingsZip(filteredDrawings, 'png', `${archiveBase}_png.zip`)
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-blue-600/25 hover:bg-blue-600/35 text-blue-200 border border-blue-500/40 transition cursor-pointer disabled:opacity-60"
          >
            {busyKey === 'all-png' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FolderArchive className="w-3.5 h-3.5" />
            )}
            <span>ZIP (PNG)</span>
          </button>

          <button
            type="button"
            data-testid="drawings-export-all-svg"
            disabled={busyKey !== null}
            onClick={() =>
              runAction('all-svg', 'ZIP-архив SVG', () =>
                downloadAllDrawingsZip(filteredDrawings, 'svg', `${archiveBase}_svg.zip`)
              )
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer disabled:opacity-60"
          >
            {busyKey === 'all-svg' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <FileCode2 className="w-3.5 h-3.5" />
            )}
            <span>ZIP (SVG)</span>
          </button>
        </div>
      </div>

      {/* Фильтры разделов + строка статуса */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['all', `Все (${sectionCounts.all})`],
              ['wall', `2. Стена (${sectionCounts.wall})`],
              ['roof', `3. Покрытие (${sectionCounts.roof})`],
              ['window', `4. Окна (${sectionCounts.window})`],
              ['basement', `5. Подвал (${sectionCounts.basement})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              data-testid={`drawings-filter-${key}`}
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition cursor-pointer ${
                filter === key
                  ? 'bg-blue-600 text-white border-blue-400 shadow-sm'
                  : 'bg-slate-950 text-slate-300 border-slate-800 hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {statusMessage && (
          <div
            className={`inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border ${
              statusMessage.startsWith('Ошибка')
                ? 'bg-rose-950/50 text-rose-300 border-rose-700/50'
                : 'bg-emerald-950/50 text-emerald-300 border-emerald-700/50'
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span>{statusMessage}</span>
          </div>
        )}
      </div>

      {/* Сетка карточек чертежей */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {filteredDrawings.map((item) => (
          <article
            key={item.id}
            data-testid={`drawing-card-${item.id}`}
            className="rounded-xl border border-slate-800 bg-slate-950/70 overflow-hidden flex flex-col shadow-md"
          >
            <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-slate-800/80 bg-slate-900/60">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-[11px] font-mono text-blue-300">
                  <span className="font-bold">Рис. {item.figureNumber}</span>
                  <span className="text-slate-600">•</span>
                  <span className="text-slate-400 font-sans">{item.sectionLabel}</span>
                </div>
                <h3 className="text-xs sm:text-sm font-semibold text-white mt-0.5 leading-snug">
                  {item.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(item)}
                title="Увеличить чертёж"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
              >
                <Maximize2 className="w-4 h-4" />
              </button>
            </div>

            {/* Белый лист с векторным SVG */}
            <div
              onClick={() => setPreviewItem(item)}
              className="bg-white p-3 flex items-center justify-center min-h-[260px] cursor-zoom-in overflow-x-auto"
            >
              <div
                className="w-full [&>svg]:w-full [&>svg]:h-auto [&>svg]:max-h-[340px] [&>svg]:mx-auto [&>svg]:block"
                dangerouslySetInnerHTML={{ __html: item.svg }}
              />
            </div>

            {/* Кнопки скачивания в 4 форматах */}
            <div className="px-4 py-2.5 bg-slate-900/80 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400 font-mono truncate">
                {item.fileStem}
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  data-testid={`download-pdf-${item.id}`}
                  disabled={busyKey !== null}
                  onClick={() =>
                    runAction(`${item.id}-pdf`, `Рис. ${item.figureNumber} (PDF)`, () =>
                      downloadDrawingPdf(item, cipherHeader)
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-rose-600/20 hover:bg-rose-600/35 text-rose-200 border border-rose-500/40 transition cursor-pointer disabled:opacity-50"
                >
                  {busyKey === `${item.id}-pdf` ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Download className="w-3 h-3" />
                  )}
                  <span>PDF</span>
                </button>
                <button
                  type="button"
                  data-testid={`download-jpeg-${item.id}`}
                  disabled={busyKey !== null}
                  onClick={() =>
                    runAction(`${item.id}-jpeg`, `Рис. ${item.figureNumber} (JPEG)`, () =>
                      downloadDrawingRaster(item, 'jpeg')
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-amber-600/20 hover:bg-amber-600/35 text-amber-200 border border-amber-500/40 transition cursor-pointer disabled:opacity-50"
                >
                  {busyKey === `${item.id}-jpeg` ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Download className="w-3 h-3" />
                  )}
                  <span>JPEG</span>
                </button>
                <button
                  type="button"
                  data-testid={`download-png-${item.id}`}
                  disabled={busyKey !== null}
                  onClick={() =>
                    runAction(`${item.id}-png`, `Рис. ${item.figureNumber} (PNG)`, () =>
                      downloadDrawingRaster(item, 'png')
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-blue-600/20 hover:bg-blue-600/35 text-blue-200 border border-blue-500/40 transition cursor-pointer disabled:opacity-50"
                >
                  {busyKey === `${item.id}-png` ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Download className="w-3 h-3" />
                  )}
                  <span>PNG</span>
                </button>
                <button
                  type="button"
                  data-testid={`download-svg-${item.id}`}
                  disabled={busyKey !== null}
                  onClick={() =>
                    runAction(`${item.id}-svg`, `Рис. ${item.figureNumber} (SVG)`, () =>
                      downloadDrawingSvg(item)
                    )
                  }
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer disabled:opacity-50"
                >
                  <Download className="w-3 h-3" />
                  <span>SVG</span>
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {/* Полноэкранный просмотр чертежа */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/85 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={`Рисунок ${previewItem.figureNumber}`}
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="bg-slate-900 border border-slate-700 rounded-2xl max-w-6xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-slate-800">
              <div className="min-w-0">
                <div className="text-xs font-mono text-blue-300 font-bold">
                  Рисунок {previewItem.figureNumber}
                </div>
                <div className="text-sm font-semibold text-white truncate">
                  {previewItem.title}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    runAction('modal-pdf', `Рис. ${previewItem.figureNumber} (PDF)`, () =>
                      downloadDrawingPdf(previewItem, cipherHeader)
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white transition cursor-pointer"
                >
                  PDF
                </button>
                <button
                  type="button"
                  onClick={() =>
                    runAction('modal-jpeg', `Рис. ${previewItem.figureNumber} (JPEG)`, () =>
                      downloadDrawingRaster(previewItem, 'jpeg')
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-600/30 hover:bg-amber-600/45 text-amber-100 border border-amber-500/40 transition cursor-pointer"
                >
                  JPEG
                </button>
                <button
                  type="button"
                  onClick={() =>
                    runAction('modal-png', `Рис. ${previewItem.figureNumber} (PNG)`, () =>
                      downloadDrawingRaster(previewItem, 'png')
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-blue-600/30 hover:bg-blue-600/45 text-blue-100 border border-blue-500/40 transition cursor-pointer"
                >
                  PNG
                </button>
                <button
                  type="button"
                  onClick={() =>
                    runAction('modal-svg', `Рис. ${previewItem.figureNumber} (SVG)`, () =>
                      downloadDrawingSvg(previewItem)
                    )
                  }
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition cursor-pointer"
                >
                  SVG
                </button>
                <button
                  type="button"
                  onClick={() => setPreviewItem(null)}
                  aria-label="Закрыть просмотр"
                  className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer ml-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-white p-6 flex flex-col items-center justify-center">
              <div
                className="w-full max-w-5xl [&>svg]:w-full [&>svg]:h-auto [&>svg]:mx-auto [&>svg]:block"
                dangerouslySetInnerHTML={{ __html: previewItem.svg }}
              />
              <p className="text-sm text-slate-800 mt-4 font-serif text-center">
                Рисунок {previewItem.figureNumber} – {previewItem.title}
              </p>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
