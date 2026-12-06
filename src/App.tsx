/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Главный компонент веб-приложения «Теплофизика-Калькулятор» (БНТУ)
 */

import React, { useState, useMemo, useEffect } from 'react';
import confetti from 'canvas-confetti';
import { Header } from './components/Header';
import { TaskCipherInput } from './components/TaskCipherInput';
import { WallCalculator } from './components/WallCalculator';
import { MoistureChart } from './components/MoistureChart';
import { RoofCalculator } from './components/RoofCalculator';
import {
  BasementCalculator,
  BASEMENT_OVERRIDE_KEYS,
  extractBasementOverrides,
} from './components/BasementCalculator';
import { WindowCalculator } from './components/WindowCalculator';
import { AutoCadCalculator } from './components/AutoCadCalculator';
import { ReportPreview } from './components/ReportPreview';
import { ProjectsModal } from './components/ProjectsModal';
import { ExcelPasswordModal, ExportPasswordTarget } from './components/ExcelPasswordModal';
import { CalculationOverridesEditor } from './components/CalculationOverridesEditor';
import { MaterialsCatalogModal } from './components/MaterialsCatalogModal';
import { InstructionModal } from './components/InstructionModal';
import { NormativeWarningBanner } from './components/NormativeWarningBanner';
import { LicenseModal } from './components/LicenseModal';
import {
  DecodedCipher,
  CalculationOverrides,
  PDF_REFERENCE_CIPHER,
} from './logic/decodeCipher';
import { calculateCoursework } from './logic/calculations';
import { exportCourseworkToExcel } from './export/excelExport';
import { exportCourseworkToWord } from './export/wordExport';
import { exportReportToPdf } from './export/pdfExport';
import { saveProject } from './db/projectsDb';
import {
  LicenseScope,
  LicenseStatus,
  getLicenseStatus,
  subscribeLicenseChanges,
  isCalculationLocked,
  getLockedSnapshot,
  lockCalculation,
} from './logic/license';

function mergeBasementOverrides(
  baseOverrides: CalculationOverrides | undefined,
  basementOv: Partial<CalculationOverrides>
): CalculationOverrides | undefined {
  const next: CalculationOverrides = { ...(baseOverrides || {}) };
  for (const key of BASEMENT_OVERRIDE_KEYS) {
    if (basementOv[key] === undefined) {
      delete next[key];
    } else {
      (next as Record<string, unknown>)[key] = basementOv[key];
    }
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function stripBasementOverrides(
  baseOverrides: CalculationOverrides | undefined
): CalculationOverrides | undefined {
  if (!baseOverrides) return undefined;
  const next: CalculationOverrides = { ...baseOverrides };
  for (const key of BASEMENT_OVERRIDE_KEYS) {
    delete next[key];
  }
  return Object.keys(next).length > 0 ? next : undefined;
}

function loadInitialCipher(): DecodedCipher {
  const status = getLicenseStatus();
  let initial: DecodedCipher = PDF_REFERENCE_CIPHER;
  if (status.cipher && isCalculationLocked('cipher')) {
    const snap = getLockedSnapshot<DecodedCipher>('cipher');
    if (snap && snap.cityCode && snap.wallCode) {
      initial = snap;
    }
  }
  if (status.basement && isCalculationLocked('basement')) {
    const bSnap = getLockedSnapshot<Partial<CalculationOverrides>>('basement');
    if (bSnap) {
      initial = {
        ...initial,
        overrides: mergeBasementOverrides(initial.overrides, bSnap),
      };
    }
  }
  return initial;
}

export default function App() {
  const [licenseStatus, setLicenseStatus] = useState<LicenseStatus>(() => getLicenseStatus());
  const [cipher, setCipher] = useState<DecodedCipher>(() => loadInitialCipher());
  const [draftCipher, setDraftCipher] = useState<DecodedCipher>(() => loadInitialCipher());
  const [basementDraftOverrides, setBasementDraftOverrides] = useState<Partial<CalculationOverrides>>(
    () => extractBasementOverrides(loadInitialCipher().overrides)
  );
  const [isCipherLocked, setIsCipherLocked] = useState<boolean>(
    () => getLicenseStatus().cipher && isCalculationLocked('cipher')
  );
  const [isBasementLocked, setIsBasementLocked] = useState<boolean>(
    () => getLicenseStatus().basement && isCalculationLocked('basement')
  );
  const [activeTab, setActiveTab] = useState<string>('task');
  const [isProjectsModalOpen, setIsProjectsModalOpen] = useState<boolean>(false);
  const [passwordModalTarget, setPasswordModalTarget] = useState<ExportPasswordTarget | null>(null);
  const [isMaterialsCatalogOpen, setIsMaterialsCatalogOpen] = useState<boolean>(false);
  const [isOverridesEditorOpen, setIsOverridesEditorOpen] = useState<boolean>(false);
  const [isLicenseModalOpen, setIsLicenseModalOpen] = useState<boolean>(false);
  const [licenseModalScope, setLicenseModalScope] = useState<LicenseScope>('cipher');
  const [isInstructionModalOpen, setIsInstructionModalOpen] = useState<boolean>(() => {
    try {
      return localStorage.getItem('hide_instructions_on_startup') !== 'true';
    } catch {
      return true;
    }
  });
  const [autoCadTarget, setAutoCadTarget] = useState<'wall' | 'roof_void' | 'basement'>('wall');
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Синхронизация статусов лицензий и сброс фиксации при сбросе ключа
  useEffect(() => {
    const unsubscribe = subscribeLicenseChanges(() => {
      const nextStatus = getLicenseStatus();
      const nextCipherLocked = nextStatus.cipher && isCalculationLocked('cipher');
      const nextBasementLocked = nextStatus.basement && isCalculationLocked('basement');

      setLicenseStatus((prev) => {
        if (prev.cipher && !nextStatus.cipher) {
          setCipher((cur) => {
            const preservedBasement = nextStatus.basement
              ? extractBasementOverrides(cur.overrides)
              : {};
            const reset: DecodedCipher = {
              ...PDF_REFERENCE_CIPHER,
              overrides: mergeBasementOverrides(PDF_REFERENCE_CIPHER.overrides, preservedBasement),
            };
            setDraftCipher(reset);
            return reset;
          });
        }
        if (prev.basement && !nextStatus.basement) {
          setCipher((cur) => {
            const cleaned: DecodedCipher = {
              ...cur,
              overrides: stripBasementOverrides(cur.overrides),
            };
            setBasementDraftOverrides(extractBasementOverrides(cleaned.overrides));
            return cleaned;
          });
        }
        return nextStatus;
      });

      setIsCipherLocked(nextCipherLocked);
      setIsBasementLocked(nextBasementLocked);
    });
    return unsubscribe;
  }, []);

  const hasOverrides = Boolean(
    cipher.overrides &&
      Object.values(cipher.overrides).some((v) => v !== undefined && v !== null)
  );

  // Мгновенный перерасчет всей курсовой работы (обновляется только по зафиксированному cipher)
  const calculation = useMemo(() => {
    return calculateCoursework(cipher);
  }, [cipher]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3500);
  };

  const requireCipherLicense = (message?: string) => {
    showToast(message || 'Для изменения параметров или ввода шифра задания требуется ключ активации.');
    setLicenseModalScope('cipher');
    setIsLicenseModalOpen(true);
  };

  const requireBasementLicense = (message?: string) => {
    showToast(message || 'Для изменения параметров и расчёта подвала требуется отдельный ключ активации.');
    setLicenseModalScope('basement');
    setIsLicenseModalOpen(true);
  };

  const openLicenseModal = (scope: LicenseScope = 'cipher') => {
    setLicenseModalScope(scope);
    setIsLicenseModalOpen(true);
  };

  const handleCipherChange = (newCipher: DecodedCipher) => {
    if (!licenseStatus.cipher) {
      requireCipherLicense('Для смены параметров здания или шифра активируйте ключ расчёта по шифру.');
      return;
    }
    setCipher(newCipher);
    if (isCipherLocked) {
      lockCalculation('cipher', newCipher);
    }
  };

  // Применение черновика шифра по кнопке «Рассчитать» и фиксация шифра
  const handleCommitCipher = () => {
    if (!licenseStatus.cipher) {
      requireCipherLicense('Для расчёта по собственному шифру активируйте ключ расчёта по шифру.');
      return;
    }
    if (isCipherLocked) {
      showToast('Шифр уже зафиксирован после расчёта и не может быть изменён.');
      return;
    }
    const committedBasement = extractBasementOverrides(cipher.overrides);
    const mergedOverrides = mergeBasementOverrides(draftCipher.overrides, committedBasement);
    const committed: DecodedCipher = {
      ...draftCipher,
      overrides: mergedOverrides,
    };
    setCipher(committed);
    setDraftCipher(committed);
    setIsCipherLocked(true);
    lockCalculation('cipher', committed);
    confetti({ particleCount: 40, spread: 55, origin: { y: 0.25 } });
    showToast(`Расчёт выполнен (${committed.cityCode}, ${committed.wallCode})! Шифр зафиксирован.`);
  };

  const handleResetDraftCipher = () => {
    setDraftCipher(cipher);
    showToast('Нерассчитанные правки шифра отменены.');
  };

  const handleUpdateStudentInfo = (patch: { studentName?: string; groupName?: string }) => {
    if (!licenseStatus.cipher) {
      requireCipherLicense('Для изменения данных студента активируйте ключ расчёта по шифру.');
      return;
    }
    setDraftCipher((prev) => ({ ...prev, ...patch }));
    setCipher((prev) => {
      const updated = { ...prev, ...patch };
      if (isCipherLocked) {
        lockCalculation('cipher', updated);
      }
      return updated;
    });
  };

  // Изменение подвала (по отдельному ключу 'basement') — используется после фиксации для подбора δут/λут и округления
  const handleBasementCipherChange = (newCipher: DecodedCipher) => {
    if (!licenseStatus.basement) {
      requireBasementLicense('Для изменения параметров подвала активируйте ключ для раздела подвала.');
      return;
    }
    setCipher(newCipher);
    const bOv = extractBasementOverrides(newCipher.overrides);
    setBasementDraftOverrides(bOv);
    if (isBasementLocked) {
      lockCalculation('basement', bOv);
    }
  };

  // Применение черновика подвала по кнопке «Рассчитать» и фиксация параметров подвала
  const handleCommitBasement = () => {
    if (!licenseStatus.basement) {
      requireBasementLicense('Для выполнения расчёта подвала активируйте ключ для раздела подвала.');
      return;
    }
    if (isBasementLocked) {
      showToast('Параметры подвала уже зафиксированы после расчёта.');
      return;
    }
    const nextCipher: DecodedCipher = {
      ...cipher,
      overrides: mergeBasementOverrides(cipher.overrides, basementDraftOverrides),
    };
    setCipher(nextCipher);
    setIsBasementLocked(true);
    lockCalculation('basement', basementDraftOverrides);
    if (isCipherLocked) {
      lockCalculation('cipher', nextCipher);
    }
    confetti({ particleCount: 40, spread: 55, origin: { y: 0.25 } });
    showToast('Расчёт подвала выполнен! Исходные параметры подвала зафиксированы.');
  };

  const handleResetBasementDraft = () => {
    setBasementDraftOverrides(extractBasementOverrides(cipher.overrides));
    showToast('Нерассчитанные правки подвала отменены.');
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [activeTab]);

  // Запрос пароля перед экспортом в Excel (.xlsx)
  const handleExportExcel = () => {
    if (!licenseStatus.cipher) {
      requireCipherLicense('Скачивание расчетной книги Excel доступно после активации ключа расчёта по шифру.');
      return;
    }
    setPasswordModalTarget('excel');
  };

  // Экспорт в автономную книгу Excel (.xlsx с живыми формулами) после подтверждения пароля
  const handleConfirmedExportExcel = async () => {
    try {
      await exportCourseworkToExcel(calculation);
      showToast('Автономная книга Excel (.xlsx, 16 листов, В_отчет, Формулы_расчета, графики Шибеко и AutoCAD) сформирована!');
    } catch (err) {
      console.error('Ошибка экспорта в Excel:', err);
      showToast('Не удалось сформировать файл Excel. Попробуйте снова.');
    }
  };

  // Запрос пароля перед экспортом в Microsoft Word (.docx)
  const handleExportWord = () => {
    if (!licenseStatus.cipher) {
      requireCipherLicense('Скачивание пояснительной записки Word доступно после активации ключа расчёта по шифру.');
      return;
    }
    setPasswordModalTarget('word');
  };

  // Экспорт в Microsoft Word (.docx) после подтверждения пароля
  const handleConfirmedExportWord = async () => {
    try {
      await exportCourseworkToWord(calculation);
      showToast('Пояснительная записка Microsoft Word (.docx) со структурой таблиц «В_отчет» успешно сформирована!');
    } catch (err) {
      console.error('Ошибка экспорта в Word:', err);
      showToast('Не удалось сформировать файл Word (.docx). Попробуйте снова.');
    }
  };

  // Экспорт в PDF
  const handleExportPdf = async () => {
    if (!licenseStatus.cipher) {
      requireCipherLicense('Формирование академического PDF-отчета доступно после активации ключа расчёта по шифру.');
      return;
    }
    setActiveTab('report');
    showToast('Формируем PDF-отчет (ГОСТ 2.105-95)...');

    // Ждем фактического рендера #academic-report-document в DOM (до 3 сек)
    const waitForReportEl = (): Promise<HTMLElement | null> =>
      new Promise((resolve) => {
        const deadline = Date.now() + 3000;
        const tick = () => {
          const el = document.getElementById('academic-report-document');
          if (el) {
            // Даем браузеру 1 кадр на раскладку стилей и SVG-чертежей
            requestAnimationFrame(() => resolve(el));
            return;
          }
          if (Date.now() >= deadline) {
            resolve(null);
            return;
          }
          requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      });

    try {
      const el = await waitForReportEl();
      if (!el) {
        showToast('Не удалось найти документ отчета на странице. Попробуйте снова.');
        return;
      }
      await exportReportToPdf('academic-report-document', calculation);
      showToast('Академический отчет PDF успешно сформирован!');
    } catch (err) {
      console.error('Ошибка экспорта в PDF:', err);
      showToast('Не удалось сформировать PDF-отчет. Проверьте вкладку «Отчет (ГОСТ)» и попробуйте снова.');
    }
  };

  // Печать
  const handlePrint = () => {
    setActiveTab('report');
    setTimeout(() => {
      window.print();
    }, 200);
  };

  // Быстрое сохранение
  const handleQuickSave = async () => {
    if (!licenseStatus.cipher) {
      requireCipherLicense('Сохранение вариантов в базу проектов доступно после активации ключа расчёта по шифру.');
      return;
    }
    await saveProject({
      name: `Проект ${cipher.cityCode} (${cipher.wallCode}) - ${cipher.studentName || 'Студент'}`,
      cipher,
      notes: `Автоматическое сохранение ${new Date().toLocaleTimeString()}`,
    });
    confetti({ particleCount: 50, spread: 60, origin: { y: 0.1 } });
    showToast('Текущий вариант сохранен в локальную базу данных IndexedDB!');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-blue-600 selection:text-white">
      {/* Верхняя навигационная панель */}
      <Header
        calc={calculation}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenProjects={() => setIsProjectsModalOpen(true)}
        onSaveCurrentProject={handleQuickSave}
        onOpenMaterialsCatalog={() => setIsMaterialsCatalogOpen(true)}
        onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
        hasOverrides={hasOverrides}
        onExportExcel={handleExportExcel}
        onExportWord={handleExportWord}
        onExportPdf={handleExportPdf}
        onPrint={handlePrint}
        onOpenInstructions={() => setIsInstructionModalOpen(true)}
        isCipherLicensed={licenseStatus.cipher}
        isBasementLicensed={licenseStatus.basement}
        onOpenLicenseModal={openLicenseModal}
        onRequireCipherLicense={requireCipherLicense}
      />

      {/* Уведомления Toast */}
      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 bg-emerald-600 text-white px-4 py-2.5 rounded-xl shadow-xl border border-emerald-500 font-medium text-xs flex items-center space-x-2 animate-bounce">
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Основной контент */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6">
        <NormativeWarningBanner
          variant="global"
          warnings={calculation.normativeWarnings}
          onNavigateTab={setActiveTab}
          onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
        />

        {activeTab === 'task' && (
          <TaskCipherInput
            cipher={cipher}
            draftCipher={draftCipher}
            calc={calculation}
            onChangeCipher={handleCipherChange}
            onChangeDraftCipher={setDraftCipher}
            onCommitCipher={handleCommitCipher}
            onResetDraftCipher={handleResetDraftCipher}
            onUpdateStudentInfo={handleUpdateStudentInfo}
            isCipherLocked={isCipherLocked}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
            onExportExcel={handleExportExcel}
            onExportWord={handleExportWord}
            isCipherLicensed={licenseStatus.cipher}
            onRequireCipherLicense={requireCipherLicense}
            onOpenLicenseModal={() => openLicenseModal('cipher')}
          />
        )}

        {activeTab === 'wall' && (
          <WallCalculator
            calc={calculation}
            cipher={cipher}
            onChangeCipher={handleCipherChange}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
          />
        )}

        {activeTab === 'moisture' && (
          <MoistureChart
            calc={calculation}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
            onOpenAutoCad={(t) => {
              if (t) setAutoCadTarget(t);
              setActiveTab('autocad');
            }}
          />
        )}

        {activeTab === 'roof' && (
          <RoofCalculator
            calc={calculation}
            cipher={cipher}
            onChangeCipher={handleCipherChange}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
            onViewMoistureChart={() => setActiveTab('moisture')}
          />
        )}

        {activeTab === 'basement' && (
          <BasementCalculator
            calc={calculation}
            cipher={cipher}
            draftOverrides={basementDraftOverrides}
            onChangeCipher={handleBasementCipherChange}
            onChangeDraftOverrides={setBasementDraftOverrides}
            onCommitBasement={handleCommitBasement}
            onResetBasementDraft={handleResetBasementDraft}
            isBasementLicensed={licenseStatus.basement}
            isBasementLocked={isBasementLocked}
            onRequireBasementLicense={requireBasementLicense}
            onOpenLicenseModal={() => openLicenseModal('basement')}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
            onViewMoistureChart={() => setActiveTab('moisture')}
            onOpenAutoCad={() => {
              setAutoCadTarget('basement');
              setActiveTab('autocad');
            }}
          />
        )}

        {activeTab === 'windows' && (
          <WindowCalculator
            calc={calculation}
            cipher={cipher}
            onChangeCipher={handleCipherChange}
            onOpenOverridesEditor={() => setIsOverridesEditorOpen(true)}
          />
        )}

        {activeTab === 'autocad' && (
          <AutoCadCalculator
            calc={calculation}
            onExportExcel={handleExportExcel}
            initialTarget={autoCadTarget}
            onTargetChange={setAutoCadTarget}
          />
        )}

        {activeTab === 'report' && (
          <ReportPreview
            calc={calculation}
            onPrint={handlePrint}
            onExportPdf={handleExportPdf}
            onExportWord={handleExportWord}
            onExportExcel={handleExportExcel}
          />
        )}
      </main>

      {/* Подвал (виден только при прокрутке страницы вниз на последней строке) */}
      <footer className="border-t border-slate-900 bg-slate-950/80 text-center py-4 text-xs text-slate-500 print:hidden">
        <div className="max-w-7xl mx-auto px-4 flex flex-col sm:flex-row items-center justify-between gap-2.5">
          <span>
            «Теплофизика-Калькулятор» — автоматизированное проектирование по СП 2.04.01-2020 и СН 2.04.02-2020
          </span>
          <div className="flex flex-wrap items-center justify-center gap-2 text-slate-400">
            <span>Белорусский национальный технический университет (БНТУ)</span>
            <span className="text-slate-700 hidden sm:inline">•</span>
            <a
              href="https://t.me/w_e_r_t_y_1"
              target="_blank"
              rel="noopener noreferrer"
              data-testid="bottom-author-link"
              className="inline-flex items-center gap-1.5 text-sky-400 hover:text-sky-300 hover:underline transition font-medium"
            >
              <span>Синькевич В. А.</span>
              <span className="font-mono text-slate-400">(tg: @w_e_r_t_y_1)</span>
            </a>
          </div>
        </div>
      </footer>

      {/* Модальное окно проектов */}
      <ProjectsModal
        isOpen={isProjectsModalOpen}
        onClose={() => setIsProjectsModalOpen(false)}
        currentCipher={cipher}
        isCipherLicensed={licenseStatus.cipher}
        onRequireCipherLicense={requireCipherLicense}
        onLoadProject={(loaded) => {
          if (isCipherLocked) {
            showToast('Шифр зафиксирован после нажатия «Рассчитать». Для загрузки другого варианта сбросьте ключ в окне лицензии.');
            return;
          }
          setDraftCipher(loaded);
          setActiveTab('task');
          showToast(`Вариант ${loaded.cityCode} (${loaded.wallCode}) загружен в черновик — нажмите «Рассчитать».`);
        }}
      />

      {/* Модальное окно управления доступом и лицензиями (Шифр и Подвал) */}
      <LicenseModal
        isOpen={isLicenseModalOpen}
        initialScope={licenseModalScope}
        onClose={() => setIsLicenseModalOpen(false)}
        onSuccess={(scope) => {
          confetti({ particleCount: 60, spread: 70, origin: { y: 0.2 } });
          showToast(
            scope === 'cipher'
              ? 'Ключ расчёта по шифру активирован! Выберите шифр и нажмите «Рассчитать».'
              : 'Ключ для раздела подвала активирован! Введите параметры и нажмите «Рассчитать».'
          );
        }}
      />

      {/* Модальное окно ввода пароля для экспорта Excel (.xlsx) или Word (.docx) */}
      <ExcelPasswordModal
        isOpen={passwordModalTarget !== null}
        target={passwordModalTarget ?? 'excel'}
        onClose={() => setPasswordModalTarget(null)}
        onAuthorizedExport={
          passwordModalTarget === 'word' ? handleConfirmedExportWord : handleConfirmedExportExcel
        }
      />

      {/* Модальное окно справочника материалов СП 2.04.01-2020 */}
      <MaterialsCatalogModal
        isOpen={isMaterialsCatalogOpen}
        onClose={() => setIsMaterialsCatalogOpen(false)}
        activeCondition={calculation.internalConditions.exploitationConditions}
      />

      {/* Модальное окно просмотра и редактирования расчетных параметров */}
      <CalculationOverridesEditor
        isOpen={isOverridesEditorOpen}
        onClose={() => setIsOverridesEditorOpen(false)}
        cipher={cipher}
        calc={calculation}
        onUpdateCipher={(updated) => {
          // Тип здания фиксирован заданием — защищаем от изменения на уровне состояния
          const nextOv: CalculationOverrides | undefined = updated.overrides
            ? {
                ...updated.overrides,
                buildingTypeId: cipher.overrides?.buildingTypeId,
                ...(isBasementLocked
                  ? {
                      basementPlan: cipher.overrides?.basementPlan,
                      crawlSpacePipes: cipher.overrides?.crawlSpacePipes,
                      R_norm_basement: cipher.overrides?.R_norm_basement,
                      basement_t_p_min: cipher.overrides?.basement_t_p_min,
                      basementROverride: cipher.overrides?.basementROverride,
                      basementOperatingConditionMode:
                        cipher.overrides?.basementOperatingConditionMode,
                    }
                  : {}),
              }
            : undefined;
          const safeCipher: DecodedCipher = {
            ...updated,
            buildingType: cipher.buildingType,
            buildingTypeId: cipher.buildingTypeId,
            ...(isCipherLocked
              ? {
                  rawCipher: cipher.rawCipher,
                  cityCode: cipher.cityCode,
                  floorsCount: cipher.floorsCount,
                  wallCode: cipher.wallCode,
                  roofCode: cipher.roofCode,
                  basementCode: cipher.basementCode,
                  insulationCode: cipher.insulationCode,
                  windowCode: cipher.windowCode,
                }
              : {}),
            overrides: nextOv,
          };
          setCipher(safeCipher);
          if (isCipherLocked) {
            lockCalculation('cipher', safeCipher);
          }
          if (!isBasementLocked) {
            setBasementDraftOverrides(extractBasementOverrides(safeCipher.overrides));
          } else {
            lockCalculation('basement', extractBasementOverrides(safeCipher.overrides));
          }
          showToast('Расчетные параметры и толщины обновлены!');
        }}
      />

      {/* Модальное окно руководства пользователя (открывается при запуске и из бокового меню) */}
      <InstructionModal
        isOpen={isInstructionModalOpen}
        onClose={() => setIsInstructionModalOpen(false)}
      />
    </div>
  );
}
