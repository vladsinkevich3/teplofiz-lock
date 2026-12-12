/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модальное окно отправки запроса администратору на изменение зафиксированных параметров лицензии.
 * Сохраняет заявку в Firestore (/change_requests) и локальный журнал, подсвечивает лицензию
 * в панели администратора и предоставляет быстрые кнопки уведомления в Telegram и по Email.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  Send,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  Mail,
  MessageSquare,
  History,
  KeyRound,
  ArrowRight,
  Clock,
} from 'lucide-react';
import type { CalculationOverrides, DecodedCipher } from '../logic/decodeCipher';
import {
  LicenseScope,
  getActiveLicenseSession,
  getLocalPairIdForKeyHash,
} from '../logic/license';
import {
  ADMIN_NOTIFICATION_EMAIL,
  CHANGE_REQUEST_STATUS_LABELS,
  ChangeRequestItem,
  LicenseChangeRequest,
  buildAdminMailtoNotifyUrl,
  buildAdminTelegramNotifyUrl,
  createLocalChangeRequest,
  formatChangeRequestText,
  generateChangeRequestId,
  getLocalChangeRequests,
  getRequestFieldPresets,
  subscribeLocalChangeRequests,
} from '../logic/changeRequests';
import {
  resolveCloudPairIdForKeyHash,
  submitChangeRequestCloud,
} from '../logic/firebaseLicense';
import {
  CreatorContactInfo,
  DEFAULT_CREATOR_CONTACT,
  sanitizeCreatorContact,
} from '../logic/creatorSettings';

// CENTRAL_VARIANT_DROPDOWNS_V1: выпадающие списки вариантов для запроса на изменение
const THERMOPHYSICS_FIELD_VARIANTS: Record<string, string[]> = {
  city: [
    'Минск (t = -24 °C, z = 202 сут, t_от = -1.6 °C)',
    'Брест (t = -22 °C, z = 186 сут, t_от = -0.5 °C)',
    'Витебск (t = -26 °C, z = 212 сут, t_от = -2.2 °C)',
    'Гомель (t = -24 °C, z = 197 сут, t_от = -1.3 °C)',
    'Гродно (t = -23 °C, z = 197 сут, t_от = -1.0 °C)',
    'Могилёв (t = -25 °C, z = 207 сут, t_от = -1.8 °C)',
    'Полоцк (t = -26 °C, z = 214 сут, t_от = -2.3 °C)',
    'Барановичи (t = -23 °C, z = 198 сут, t_от = -1.1 °C)',
    'Пинск (t = -22 °C, z = 189 сут, t_от = -0.6 °C)',
    'Борисов (t = -25 °C, z = 205 сут, t_от = -1.7 °C)',
    'Мозырь (t = -24 °C, z = 195 сут, t_от = -1.1 °C)',
    'Орша (t = -26 °C, z = 210 сут, t_от = -2.1 °C)',
    'Лида (t = -23 °C, z = 199 сут, t_от = -1.2 °C)',
    'Новополоцк (t = -26 °C, z = 214 сут, t_от = -2.3 °C)',
    'Солигорск (t = -24 °C, z = 200 сут, t_от = -1.4 °C)',
  ],
  cityCode: [
    'Г1 (Минск)',
    'Г2 (Брест)',
    'Г3 (Витебск)',
    'Г4 (Гомель)',
    'Г5 (Гродно)',
    'Г6 (Могилёв)',
    'Г7 (Барановичи)',
    'Г8 (Бобруйск)',
    'Г9 (Борисов)',
    'Г10 (Лида)',
    'Г11 (Мозырь)',
    'Г12 (Новополоцк)',
    'Г13 (Орша)',
    'Г14 (Пинск)',
    'Г15 (Полоцк)',
    'Г16 (Солигорск)',
  ],
  buildingType: [
    'Жилое (t_в = +18 °C)',
    'Гостиница / общежитие (t_в = +18 °C)',
    'Больница / лечебное учреждение (t_в = +20 °C)',
    'Детский ясли-сад (t_в = +20 °C)',
    'Общеобразовательная школа (t_в = +18 °C)',
    'Административное здание (t_в = +18 °C)',
    'Торговое предприятие (t_в = +16 °C)',
  ],
  buildingTypeId: [
    'Жилое',
    'Административное',
    'Общественное',
    'Школа',
    'Детский сад',
    'Больница',
    'Производственное',
  ],
  wallCode: Array.from({ length: 30 }, (_, i) => 'С' + (i + 1)),
  roofCode: Array.from({ length: 30 }, (_, i) => 'П' + (i + 1)),
  basementCode: Array.from({ length: 20 }, (_, i) => 'ПТП' + (i + 1)),
  insulationCode: Array.from({ length: 50 }, (_, i) => 'У' + (i + 1)),
  windowCode: Array.from({ length: 44 }, (_, i) => 'О' + (i + 1)),
  wallInsulation: [
    'Минераловатные плиты (λ = 0.040 Вт/(м·°C))',
    'Пенополистирол (λ = 0.038 Вт/(м·°C))',
    'Экструдированный пенополистирол (λ = 0.034 Вт/(м·°C))',
    'Стекловата (λ = 0.042 Вт/(м·°C))',
    'Пеностекло (λ = 0.050 Вт/(м·°C))',
  ],
  roofInsulation: [
    'Минераловатные жесткие плиты (λ = 0.042 Вт/(м·°C))',
    'Экструдированный пенополистирол XPS (λ = 0.034 Вт/(м·°C))',
    'Базальтовая вата высокой плотности (λ = 0.039 Вт/(м·°C))',
    'PIR-плиты фольгированные (λ = 0.023 Вт/(м·°C))',
  ],
  windowType: [
    'Двухкамерный стеклопакет (4M1-10-4M1-10-4M1, R = 0.55)',
    'Двухкамерный с И-покрытием (4M1-10Ar-4M1-10Ar-И4, R = 0.72)',
    'Однокамерный стеклопакет (4M1-16-4M1, R = 0.35)',
    'Трёхкамерный энергоэффективный стеклопакет (R = 1.0)',
  ],
  basementType: ['Отапливаемый подвал', 'Неотапливаемый подвал', 'Техническое подполье', 'Полы по грунту'],
  basementFloorArea: ['120 м²', '180 м²', '240 м²', '320 м²', '450 м²', '600 м²'],
  basementPerimeter: ['12 м', '15 м', '18 м', '24 м', '30 м', '36 м'],
  floorsCount: ['1', '2', '3', '4', '5', '9', '12', '16'],
  floors: ['1', '2', '3', '4', '5', '9', '12', '16'],
};
// END_CENTRAL_VARIANT_DROPDOWNS_V1

interface ChangeRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultScope?: LicenseScope;
  cipher: DecodedCipher;
  basementOverrides?: Partial<CalculationOverrides>;
  creatorInfo?: CreatorContactInfo;
  onOpenLicenseModal?: () => void;
}

interface DraftRow {
  uid: string;
  fieldKey: string;
  customLabel: string;
  currentValue: string;
  requestedValue: string;
}

function fmtDateShort(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ChangeRequestModal: React.FC<ChangeRequestModalProps> = ({
  isOpen,
  onClose,
  defaultScope = 'cipher',
  cipher,
  basementOverrides,
  creatorInfo,
  onOpenLicenseModal,
}) => {
  const contact = creatorInfo ? sanitizeCreatorContact(creatorInfo) : DEFAULT_CREATOR_CONTACT;
  const [viewMode, setViewMode] = useState<'form' | 'sent' | 'history'>('form');
  const [scope, setScope] = useState<LicenseScope>(defaultScope);
  const [requesterName, setRequesterName] = useState('');
  const [requesterContact, setRequesterContact] = useState('');
  const [comment, setComment] = useState('');
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [customRowUids, setCustomRowUids] = useState<Record<string, boolean>>({});
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastSubmitted, setLastSubmitted] = useState<{
    req: LicenseChangeRequest;
    syncedToCloud: boolean;
  } | null>(null);
  const [copiedText, setCopiedText] = useState(false);
  const [myRequests, setMyRequests] = useState<LicenseChangeRequest[]>([]);

  const cipherSession = isOpen ? getActiveLicenseSession('cipher') : null;
  const basementSession = isOpen ? getActiveLicenseSession('basement') : null;
  const activeSession = useMemo(() => {
    if (scope === 'cipher') return cipherSession ?? basementSession;
    return basementSession ?? cipherSession;
  }, [scope, cipherSession, basementSession]);

  const presets = useMemo(() => getRequestFieldPresets(scope), [scope]);

  const makeInitialRow = (targetScope: LicenseScope): DraftRow => {
    const list = getRequestFieldPresets(targetScope);
    const first = list[0];
    return {
      uid: `r_${Math.random().toString(36).slice(2, 9)}`,
      fieldKey: first.key,
      customLabel: '',
      currentValue: first.getCurrentValue(cipher, basementOverrides),
      requestedValue: '',
    };
  };

  useEffect(() => {
    if (!isOpen) return;
    setScope(defaultScope);
    setViewMode('form');
    setErrorMsg(null);
    setLastSubmitted(null);
    setComment('');
    setRequesterName(cipher.studentName?.trim() || '');
    setRows([makeInitialRow(defaultScope)]);
    const refresh = () => setMyRequests(getLocalChangeRequests());
    refresh();
    const unsub = subscribeLocalChangeRequests(refresh);
    return unsub;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, defaultScope]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose]);

  const handleScopeChange = (nextScope: LicenseScope) => {
    setScope(nextScope);
    setErrorMsg(null);
    setRows([makeInitialRow(nextScope)]);
  };

  const handleRowFieldChange = (uid: string, nextFieldKey: string) => {
    const preset = presets.find((p) => p.key === nextFieldKey);
    setRows((prev) =>
      prev.map((r) =>
        r.uid === uid
          ? {
              ...r,
              fieldKey: nextFieldKey,
              currentValue: preset ? preset.getCurrentValue(cipher, basementOverrides) : '—',
            }
          : r
      )
    );
  };

  const handleAddRow = () => {
    if (rows.length >= 15) return;
    const used = new Set(rows.map((r) => r.fieldKey));
    const nextPreset = presets.find((p) => !used.has(p.key)) ?? presets[presets.length - 1];
    setRows((prev) => [
      ...prev,
      {
        uid: `r_${Math.random().toString(36).slice(2, 9)}`,
        fieldKey: nextPreset.key,
        customLabel: '',
        currentValue: nextPreset.getCurrentValue(cipher, basementOverrides),
        requestedValue: '',
      },
    ]);
  };

  const handleRemoveRow = (uid: string) => {
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.uid !== uid) : prev));
  };

  const myFilteredRequests = useMemo(() => {
    const hashes = new Set(
      [cipherSession?.keyHash, basementSession?.keyHash].filter((v): v is string => Boolean(v))
    );
    const pairIds = new Set(
      [
        cipherSession?.pairId,
        basementSession?.pairId,
        cipherSession?.keyHash ? getLocalPairIdForKeyHash(cipherSession.keyHash) : null,
        basementSession?.keyHash ? getLocalPairIdForKeyHash(basementSession.keyHash) : null,
      ].filter((v): v is string => Boolean(v))
    );
    if (hashes.size === 0 && pairIds.size === 0) return myRequests;
    return myRequests.filter((r) => hashes.has(r.keyHash) || pairIds.has(r.pairId));
  }, [myRequests, cipherSession, basementSession]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!activeSession) {
      setErrorMsg('Сначала активируйте лицензионный ключ, чтобы привязать запрос к вашей лицензии.');
      return;
    }

    const items: ChangeRequestItem[] = [];
    for (const r of rows) {
      const preset = presets.find((p) => p.key === r.fieldKey);
      const label =
        r.fieldKey === 'custom'
          ? r.customLabel.trim() || 'Другой параметр'
          : preset?.label || r.fieldKey;
      const requested = r.requestedValue.trim();
      if (!requested) continue;
      items.push({
        fieldKey: r.fieldKey,
        fieldLabel: label.slice(0, 120),
        currentValue: r.currentValue.trim().slice(0, 250),
        requestedValue: requested.slice(0, 250),
      });
    }

    if (items.length === 0) {
      setErrorMsg('Укажите новое значение хотя бы для одного параметра.');
      return;
    }

    setSubmitting(true);
    try {
      let resolvedPairId =
        activeSession.pairId ||
        getLocalPairIdForKeyHash(activeSession.keyHash) ||
        (activeSession.isCloud ? await resolveCloudPairIdForKeyHash(activeSession.keyHash) : null) ||
        `pair_${activeSession.keyHash.slice(0, 12)}`;

      const reqId = generateChangeRequestId();
      const cloudResult = await submitChangeRequestCloud(
        {
          keyHash: activeSession.keyHash,
          pairId: resolvedPairId,
          scope,
          requesterName,
          requesterContact,
          changes: items,
          comment,
        },
        reqId
      );

      if (cloudResult.syncedToCloud) {
        const verifiedPair = await resolveCloudPairIdForKeyHash(activeSession.keyHash);
        if (verifiedPair) resolvedPairId = verifiedPair;
      }

      const saved = createLocalChangeRequest(
        {
          keyHash: activeSession.keyHash,
          pairId: resolvedPairId,
          scope,
          requesterName,
          requesterContact,
          changes: items,
          comment,
        },
        {
          id: reqId,
          source: cloudResult.syncedToCloud ? 'cloud' : 'local',
        }
      );

      setLastSubmitted({ req: saved, syncedToCloud: cloudResult.syncedToCloud });
      setViewMode('sent');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Не удалось отправить запрос.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyNotifyText = async () => {
    if (!lastSubmitted) return;
    try {
      await navigator.clipboard.writeText(formatChangeRequestText(lastSubmitted.req));
      setCopiedText(true);
      window.setTimeout(() => setCopiedText(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  if (!isOpen) return null;

  return (
    <div
      data-testid="change-request-modal"
      className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 print:hidden"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl max-h-[92vh] bg-slate-900 border border-slate-700/80 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Шапка */}
        <header className="px-4 sm:px-6 py-4 bg-gradient-to-r from-amber-950/60 via-slate-900 to-orange-950/40 border-b border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 flex items-center justify-center shrink-0">
              <Send className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold text-white truncate">
                Запрос на изменение у администратора
              </h2>
              <p className="text-[11px] sm:text-xs text-slate-300 truncate">
                Укажите параметры — лицензия подсветится у админа, а изменение сохранится в истории
              </p>
            </div>
          </div>
          <button
            type="button"
            data-testid="change-request-close-btn"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer shrink-0"
            aria-label="Закрыть окно запроса"
          >
            <X className="w-5 h-5" />
          </button>
        </header>

        {/* Переключатель вкладок */}
        <div className="px-4 sm:px-6 py-2.5 bg-slate-950/70 border-b border-slate-800 flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setViewMode('form')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
              viewMode === 'form' || viewMode === 'sent'
                ? 'bg-amber-600/25 text-amber-200 border border-amber-500/50'
                : 'text-slate-400 hover:text-white hover:bg-slate-800 border border-transparent'
            }`}
          >
            <Send className="w-3.5 h-3.5" />
            <span>Новый запрос</span>
          </button>
          <button
            type="button"
            data-testid="change-request-history-tab"
            onClick={() => setViewMode('history')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer flex items-center gap-1.5 ${
              viewMode === 'history'
                ? 'bg-blue-600/25 text-blue-200 border border-blue-500/50'
                : 'text-slate-400 hover:text-white hover:bg-slate-800 border border-transparent'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            <span>Мои заявки ({myFilteredRequests.length})</span>
          </button>
        </div>

        {/* Контент */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 text-xs text-slate-200">
          {viewMode === 'form' && (
            <>
              {!activeSession ? (
                <div className="p-5 rounded-xl bg-slate-950 border border-amber-500/40 text-center space-y-3">
                  <KeyRound className="w-8 h-8 text-amber-400 mx-auto" />
                  <div className="text-sm font-bold text-white">Лицензионный ключ не активирован</div>
                  <p className="text-slate-400 max-w-md mx-auto">
                    Чтобы отправить запрос на изменение и привязать его к вашей лицензии в панели
                    администратора, сначала введите ваш ключ «Шифр» или «Подвал».
                  </p>
                  {onOpenLicenseModal && (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenLicenseModal();
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold cursor-pointer"
                    >
                      <KeyRound className="w-4 h-4" />
                      <span>Открыть ключи доступа</span>
                    </button>
                  )}
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-4">
                  {/* Выбор области */}
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      data-testid="change-request-scope-cipher"
                      onClick={() => handleScopeChange('cipher')}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        scope === 'cipher'
                          ? 'bg-blue-950/50 border-blue-500/70 text-white'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-bold text-xs">Шифр и разделы 1–4</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Город, тип здания, N, С/П/ПТП/У/О, слои
                      </div>
                    </button>
                    <button
                      type="button"
                      data-testid="change-request-scope-basement"
                      onClick={() => handleScopeChange('basement')}
                      className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                        scope === 'basement'
                          ? 'bg-teal-950/50 border-teal-500/70 text-white'
                          : 'bg-slate-950/60 border-slate-800 text-slate-400 hover:border-slate-700'
                      }`}
                    >
                      <div className="font-bold text-xs">Подвал / ПТП (раздел 5)</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        Fпол, L×B, Hпод, углы h₁…h₄, стены, сети
                      </div>
                    </button>
                  </div>

                  {/* Список изменяемых параметров */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-white text-xs">
                        Что нужно изменить ({rows.length}/15)
                      </span>
                      <button
                        type="button"
                        data-testid="change-request-add-row-btn"
                        onClick={handleAddRow}
                        disabled={rows.length >= 15}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-cyan-300 font-semibold text-[11px] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Добавить пункт</span>
                      </button>
                    </div>

                    {rows.map((row, idx) => {
                      const preset = presets.find((p) => p.key === row.fieldKey);
                      return (
                        <div
                          key={row.uid}
                          className="p-3 rounded-xl bg-slate-950/80 border border-slate-800 space-y-2"
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-[10px] font-mono text-slate-500 w-5 shrink-0">
                              #{idx + 1}
                            </span>
                            <select
                              data-testid={`change-request-field-select-${idx}`}
                              value={row.fieldKey}
                              onChange={(e) => handleRowFieldChange(row.uid, e.target.value)}
                              className="flex-1 bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500"
                            >
                              {presets.map((p) => (
                                <option key={p.key} value={p.key}>
                                  {p.label}
                                </option>
                              ))}
                            </select>
                            {rows.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveRow(row.uid)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 cursor-pointer"
                                title="Удалить пункт"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>

                          {row.fieldKey === 'custom' && (
                            <input
                              type="text"
                              value={row.customLabel}
                              onChange={(e) =>
                                setRows((prev) =>
                                  prev.map((x) =>
                                    x.uid === row.uid ? { ...x, customLabel: e.target.value } : x
                                  )
                                )
                              }
                              placeholder="Название параметра (например: температура tх.5)"
                              maxLength={120}
                              className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                            />
                          )}

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            <div>
                              <label className="block text-[10px] text-slate-400 mb-1">
                                Текущее значение
                              </label>
                              <input
                                type="text"
                                value={row.currentValue}
                                onChange={(e) =>
                                  setRows((prev) =>
                                    prev.map((x) =>
                                      x.uid === row.uid ? { ...x, currentValue: e.target.value } : x
                                    )
                                  )
                                }
                                maxLength={250}
                                className="w-full bg-slate-900/70 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 focus:outline-none focus:border-slate-600"
                              />
                            </div>
                            <div>
                              <label className="block text-[10px] text-amber-300 font-semibold mb-1">
                                Новое значение (на что поменять) *
                              </label>
                              {/* CENTRAL_TEPLO_DROPDOWN_V2 */}
                              {THERMOPHYSICS_FIELD_VARIANTS[row.fieldKey] ? (
                                <div className="space-y-1">
                                  <select
                                    data-testid={`change-request-variant-select-${idx}`}
                                    value={
                                      customRowUids[row.uid]
                                        ? '__CUSTOM__'
                                        : THERMOPHYSICS_FIELD_VARIANTS[row.fieldKey].includes(row.requestedValue)
                                        ? row.requestedValue
                                        : row.requestedValue
                                        ? '__CUSTOM__'
                                        : ''
                                    }
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      if (val === '__CUSTOM__') {
                                        setCustomRowUids((prev) => ({ ...prev, [row.uid]: true }));
                                        setRows((prev) =>
                                          prev.map((x) =>
                                            x.uid === row.uid ? { ...x, requestedValue: '', isCustomProposal: true } : x
                                          )
                                        );
                                      } else {
                                        setCustomRowUids((prev) => ({ ...prev, [row.uid]: false }));
                                        setRows((prev) =>
                                          prev.map((x) =>
                                            x.uid === row.uid ? { ...x, requestedValue: val, isCustomProposal: false } : x
                                          )
                                        );
                                      }
                                    }}
                                    className="w-full bg-slate-900 border border-amber-500/50 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:border-amber-400"
                                  >
                                    <option value="">Выберите вариант из списка...</option>
                                    {THERMOPHYSICS_FIELD_VARIANTS[row.fieldKey].map((opt) => (
                                      <option key={opt} value={opt}>
                                        {opt}
                                      </option>
                                    ))}
                                    <option value="__CUSTOM__">Предложить своё изменение...</option>
                                  </select>
                                  {(customRowUids[row.uid] ||
                                    (Boolean(row.requestedValue) &&
                                      !THERMOPHYSICS_FIELD_VARIANTS[row.fieldKey].includes(row.requestedValue))) && (
                                    <div className="space-y-1">
                                      <input
                                type="text"
                                data-testid={`change-request-value-input-${idx}`}
                                value={row.requestedValue}
                                onChange={(e) =>
                                  setRows((prev) =>
                                    prev.map((x) =>
                                      x.uid === row.uid
                                        ? { ...x, requestedValue: e.target.value }
                                        : x
                                    )
                                  )
                                }
                                placeholder={preset?.placeholder || 'Введите новое значение'}
                                maxLength={250}
                                className="w-full bg-slate-900 border border-amber-500/50 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                              />
                                      <div className="text-[10px] text-amber-300/90">
                                        Своё предложение всегда направляется на ручную проверку администратору.
                                      </div>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <input
                                type="text"
                                data-testid={`change-request-value-input-${idx}`}
                                value={row.requestedValue}
                                onChange={(e) =>
                                  setRows((prev) =>
                                    prev.map((x) =>
                                      x.uid === row.uid
                                        ? { ...x, requestedValue: e.target.value }
                                        : x
                                    )
                                  )
                                }
                                placeholder={preset?.placeholder || 'Введите новое значение'}
                                maxLength={250}
                                className="w-full bg-slate-900 border border-amber-500/50 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                              />
                              )}
                              {/* END_CENTRAL_TEPLO_DROPDOWN_V2 */}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* ФИО, контакт, комментарий (необязательно) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Ваше ФИО (необязательно)
                      </label>
                      <input
                        type="text"
                        data-testid="change-request-name-input"
                        value={requesterName}
                        onChange={(e) => setRequesterName(e.target.value)}
                        placeholder="Иванов Иван"
                        maxLength={120}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-400 mb-1">
                        Telegram или телефон для ответа (необязательно)
                      </label>
                      <input
                        type="text"
                        data-testid="change-request-contact-input"
                        value={requesterContact}
                        onChange={(e) => setRequesterContact(e.target.value)}
                        placeholder="@username или +375..."
                        maxLength={100}
                        className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-slate-400 mb-1">
                      Комментарий / причина (необязательно)
                    </label>
                    <textarea
                      data-testid="change-request-comment-input"
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      rows={2}
                      maxLength={500}
                      placeholder="Например: преподаватель поменял город в бланке задания"
                      className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-amber-500 resize-none"
                    />
                  </div>

                  {errorMsg && (
                    <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/50 text-rose-200 flex items-center gap-2">
                      <AlertCircle className="w-4 h-4 shrink-0" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-3 pt-1">
                    <span className="text-[11px] text-slate-500 font-mono">
                      Ключ: {activeSession.keyHash.slice(0, 10)}…
                    </span>
                    <button
                      type="submit"
                      data-testid="change-request-submit-btn"
                      disabled={submitting}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-bold text-xs shadow-lg cursor-pointer transition"
                    >
                      <Send className="w-4 h-4" />
                      <span>{submitting ? 'Отправка...' : 'Отправить запрос'}</span>
                    </button>
                  </div>
                </form>
              )}
            </>
          )}

          {viewMode === 'sent' && lastSubmitted && (
            <div data-testid="change-request-sent-view" className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-500/50 space-y-2">
                <div className="flex items-center gap-2 text-emerald-300 font-bold text-sm">
                  <CheckCircle2 className="w-5 h-5 shrink-0" />
                  <span>Запрос сохранён и передан администратору!</span>
                </div>
                <p className="text-emerald-100/90 text-xs">
                  {lastSubmitted.syncedToCloud
                    ? 'Заявка мгновенно появилась в облачной панели администратора — ваша лицензия уже подсвечена с указанными изменениями.'
                    : 'Заявка сохранена локально в этом браузере и уже подсвечена в панели администратора. Чтобы уведомить администратора на другом устройстве, нажмите кнопку Telegram или Email ниже.'}
                </p>
                <div className="text-[11px] font-mono text-emerald-300/80">
                  ID заявки: {lastSubmitted.req.id}
                </div>
              </div>

              {/* Сводка отправленного */}
              <div className="p-3.5 rounded-xl bg-slate-950 border border-slate-800 space-y-1.5">
                <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  Отправленные изменения:
                </div>
                {lastSubmitted.req.changes.map((c, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-1.5 text-xs">
                    <span className="font-semibold text-white">{c.fieldLabel}:</span>
                    {c.currentValue && (
                      <>
                        <span className="text-slate-400 line-through">{c.currentValue}</span>
                        <ArrowRight className="w-3 h-3 text-amber-400" />
                      </>
                    )}
                    <span className="text-amber-300 font-bold">{c.requestedValue}</span>
                  </div>
                ))}
              </div>

              {/* Мгновенное уведомление в Telegram / на почту */}
              <div className="p-4 rounded-xl bg-slate-950/90 border border-slate-700 space-y-3">
                <div className="font-bold text-white text-xs">
                  Уведомить администратора в 1 клик (текст уже заполнен):
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <a
                    data-testid="change-request-notify-telegram"
                    href={buildAdminTelegramNotifyUrl(lastSubmitted.req, contact.telegram)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs transition"
                  >
                    <MessageSquare className="w-4 h-4" />
                    <span>Telegram ({contact.telegram})</span>
                  </a>
                  <a
                    data-testid="change-request-notify-email"
                    href={buildAdminMailtoNotifyUrl(lastSubmitted.req, ADMIN_NOTIFICATION_EMAIL)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-xs transition"
                  >
                    <Mail className="w-4 h-4" />
                    <span>Отправить на Email</span>
                  </a>
                  <button
                    type="button"
                    data-testid="change-request-copy-text"
                    onClick={handleCopyNotifyText}
                    className="inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 font-semibold text-xs cursor-pointer transition"
                  >
                    {copiedText ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-400" />
                        <span className="text-emerald-300">Скопировано</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4" />
                        <span>Копировать текст</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRows([makeInitialRow(scope)]);
                    setComment('');
                    setViewMode('form');
                  }}
                  className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold cursor-pointer"
                >
                  Создать ещё запрос
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
                >
                  Готово
                </button>
              </div>
            </div>
          )}

          {viewMode === 'history' && (
            <div className="space-y-3" data-testid="change-request-history-list">
              {myFilteredRequests.length === 0 ? (
                <div className="p-8 text-center text-slate-500 bg-slate-950/60 rounded-xl border border-slate-800">
                  Вы ещё не отправляли запросов на изменение с этого устройства.
                </div>
              ) : (
                myFilteredRequests.map((req) => (
                  <div
                    key={req.id}
                    className={`p-3.5 rounded-xl border space-y-2 ${
                      req.status === 'pending'
                        ? 'bg-amber-950/20 border-amber-500/40'
                        : req.status === 'approved'
                          ? 'bg-emerald-950/20 border-emerald-500/40'
                          : 'bg-rose-950/20 border-rose-500/40'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                            req.status === 'pending'
                              ? 'bg-amber-500/25 text-amber-200'
                              : req.status === 'approved'
                                ? 'bg-emerald-500/25 text-emerald-200'
                                : 'bg-rose-500/25 text-rose-200'
                          }`}
                        >
                          {CHANGE_REQUEST_STATUS_LABELS[req.status]}
                        </span>
                        <span className="text-[11px] font-semibold text-white">
                          {req.scope === 'basement' ? 'Подвал (ПТП)' : 'Шифр задания'}
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {fmtDateShort(req.createdAt)}
                      </span>
                    </div>
                    <div className="space-y-1 text-[11px]">
                      {req.changes.map((c, i) => (
                        <div key={i} className="text-slate-200">
                          <span className="text-slate-400">{c.fieldLabel}:</span>{' '}
                          {c.currentValue ? <span className="text-slate-500">{c.currentValue} → </span> : null}
                          <strong className="text-amber-200">{c.requestedValue}</strong>
                        </div>
                      ))}
                    </div>
                    {req.comment && (
                      <div className="text-[11px] text-slate-400 italic">«{req.comment}»</div>
                    )}
                    {req.adminNote && (
                      <div className="text-[11px] text-cyan-200 bg-cyan-950/30 px-2.5 py-1 rounded-lg border border-cyan-800/40">
                        Ответ администратора: {req.adminNote}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
