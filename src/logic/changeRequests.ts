/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модуль запросов пользователей на изменение параметров лицензий и журнала истории изменений.
 * Поддерживает локальное хранилище (fallback / автономный режим) и синхронизируется с Firestore (/change_requests).
 */

import { BUILDING_TYPES } from '../data/buildingTypes';
import { CITIES_DATA } from '../data/climate';
import {
  CalculationOverrides,
  DecodedCipher,
  formatCipherString,
  parseTaskCipher,
} from './decodeCipher';
import type { LicenseScope } from './license';
import { DEFAULT_CREATOR_CONTACT, getSafeTelegramUrl } from './creatorSettings';

export type ChangeRequestStatus = 'pending' | 'approved' | 'rejected';

export interface ChangeRequestItem {
  fieldKey: string;
  fieldLabel: string;
  currentValue: string;
  requestedValue: string;
}

export interface LicenseChangeRequest {
  id: string;
  keyHash: string;
  pairId: string;
  scope: LicenseScope;
  status: ChangeRequestStatus;
  requesterName?: string;
  requesterContact?: string;
  changes: ChangeRequestItem[];
  comment?: string;
  adminNote?: string;
  appliedAutomatically?: boolean;
  resolvedBy?: string | null;
  resolvedAt?: string | null;
  createdAt: string;
  updatedAt: string;
  source: 'cloud' | 'local';
}

export interface CreateChangeRequestInput {
  keyHash: string;
  pairId: string;
  scope: LicenseScope;
  requesterName?: string;
  requesterContact?: string;
  changes: ChangeRequestItem[];
  comment?: string;
}

export interface RequestFieldPreset {
  key: string;
  label: string;
  placeholder: string;
  scope: LicenseScope;
  autoApplicable?: boolean;
  getCurrentValue: (cipher: DecodedCipher, overrides?: Partial<CalculationOverrides>) => string;
}

export const ADMIN_NOTIFICATION_EMAIL = 'vladsinkevich3@gmail.com';
const LOCAL_CHANGE_REQUESTS_KEY = 'teplofiz_change_requests_v1';
const CHANGE_REQUESTS_EVENT = 'teplofiz_change_requests_changed';

export const CHANGE_REQUEST_STATUS_LABELS: Record<ChangeRequestStatus, string> = {
  pending: 'Ожидает',
  approved: 'Выполнен',
  rejected: 'Отклонён',
};

export const CIPHER_REQUEST_FIELDS: RequestFieldPreset[] = [
  {
    key: 'rawCipher',
    label: 'Полный шифр задания',
    placeholder: 'Например: ЖЗ – Г1 – 9 – С5 – П10 – ПТП4 – У3 – О12',
    scope: 'cipher',
    autoApplicable: true,
    getCurrentValue: (c) => c.rawCipher || formatCipherString(c),
  },
  {
    key: 'buildingTypeId',
    label: 'Тип здания',
    placeholder: 'Например: Жилое, Общественное, Бассейн, Школа, Больница',
    scope: 'cipher',
    autoApplicable: true,
    getCurrentValue: (c) => c.buildingType || '—',
  },
  {
    key: 'cityCode',
    label: 'Город строительства (код или название)',
    placeholder: 'Например: Г1 (Минск) или Г27 (Гродно)',
    scope: 'cipher',
    autoApplicable: true,
    getCurrentValue: (c) => {
      const city = CITIES_DATA[c.cityCode] || Object.values(CITIES_DATA).find((item) => item.id === c.cityCode);
      return city ? `${c.cityCode} (${city.name})` : c.cityCode || '—';
    },
  },
  {
    key: 'floorsCount',
    label: 'Этажность здания N',
    placeholder: 'Например: 9',
    scope: 'cipher',
    autoApplicable: true,
    getCurrentValue: (c) => String(c.floorsCount ?? '—'),
  },
  {
    key: 'wallCode',
    label: 'Код наружной стены (С1–С30)',
    placeholder: 'Например: С5',
    scope: 'cipher',
    autoApplicable: true,
    getCurrentValue: (c) => c.wallCode || '—',
  },
  {
    key: 'roofCode',
    label: 'Код покрытия (П1–П30)',
    placeholder: 'Например: П13',
    scope: 'cipher',
    autoApplicable: true,
    getCurrentValue: (c) => c.roofCode || '—',
  },
  {
    key: 'basementCode',
    label: 'Код перекрытия ПТП (ПТП1–ПТП20)',
    placeholder: 'Например: ПТП7',
    scope: 'cipher',
    autoApplicable: true,
    getCurrentValue: (c) => c.basementCode || '—',
  },
  {
    key: 'insulationCode',
    label: 'Код утеплителя (У1–У16)',
    placeholder: 'Например: У4',
    scope: 'cipher',
    autoApplicable: true,
    getCurrentValue: (c) => c.insulationCode || '—',
  },
  {
    key: 'windowCode',
    label: 'Код оконного блока (О1–О44)',
    placeholder: 'Например: О28',
    scope: 'cipher',
    autoApplicable: true,
    getCurrentValue: (c) => c.windowCode || '—',
  },
  {
    key: 'internalMicroclimate',
    label: 'Внутренний микроклимат (tв, φв)',
    placeholder: 'Например: tв = 20 °C, φв = 55 %',
    scope: 'cipher',
    autoApplicable: false,
    getCurrentValue: (c) => {
      const tv = c.overrides?.t_indoor;
      const pv = c.overrides?.phi_indoor;
      if (tv !== undefined || pv !== undefined) {
        return `tв=${tv ?? 'по норме'} °C, φв=${pv ?? 'по норме'} %`;
      }
      return 'По норме типа здания';
    },
  },
  {
    key: 'layerComposition',
    label: 'Послойный состав конструкции (стена/покрытие/ПТП)',
    placeholder: 'Опишите какой слой, толщину δ, λ или μ нужно изменить',
    scope: 'cipher',
    autoApplicable: false,
    getCurrentValue: (c) => `Стена ${c.wallCode}, Покрытие ${c.roofCode}, ПТП ${c.basementCode}`,
  },
  {
    key: 'unlock_cipher',
    label: 'Снять фиксацию ключа «Шифр»',
    placeholder: 'Причина разблокировки (например: ошибся при вводе шифра)',
    scope: 'cipher',
    autoApplicable: true,
    getCurrentValue: () => 'Зафиксирован',
  },
  {
    key: 'custom',
    label: 'Другой параметр',
    placeholder: 'Укажите точное новое значение',
    scope: 'cipher',
    autoApplicable: false,
    getCurrentValue: () => '—',
  },
];

export const BASEMENT_REQUEST_FIELDS: RequestFieldPreset[] = [
  {
    key: 'basementPlan.floorArea',
    label: 'Площадь пола подвала Fпол, м²',
    placeholder: 'Например: 640',
    scope: 'basement',
    autoApplicable: true,
    getCurrentValue: (c, ov) => {
      const v = ov?.basementPlan?.floorArea ?? c.overrides?.basementPlan?.floorArea;
      return v !== undefined ? `${v} м²` : 'По умолчанию';
    },
  },
  {
    key: 'basementPlan.longSide',
    label: 'Длинная сторона подвала L, м',
    placeholder: 'Например: 40',
    scope: 'basement',
    autoApplicable: true,
    getCurrentValue: (c, ov) => {
      const v = ov?.basementPlan?.longSide ?? c.overrides?.basementPlan?.longSide;
      return v !== undefined ? `${v} м` : 'По умолчанию';
    },
  },
  {
    key: 'basementPlan.shortSide',
    label: 'Короткая сторона подвала B, м',
    placeholder: 'Например: 16',
    scope: 'basement',
    autoApplicable: true,
    getCurrentValue: (c, ov) => {
      const v = ov?.basementPlan?.shortSide ?? c.overrides?.basementPlan?.shortSide;
      return v !== undefined ? `${v} м` : 'По умолчанию';
    },
  },
  {
    key: 'basementPlan.basementHeight',
    label: 'Высота подвала Hпод, м',
    placeholder: 'Например: 2.1',
    scope: 'basement',
    autoApplicable: true,
    getCurrentValue: (c, ov) => {
      const v = ov?.basementPlan?.basementHeight ?? c.overrides?.basementPlan?.basementHeight;
      return v !== undefined ? `${v} м` : '1.8 м';
    },
  },
  {
    key: 'basementPlan.cornerHeights',
    label: 'Отметки углов цоколя h₁…h₄, м',
    placeholder: 'Например: 0.9 / 1.1 / 1.0 / 0.8',
    scope: 'basement',
    autoApplicable: true,
    getCurrentValue: (c, ov) => {
      const ch = ov?.basementPlan?.cornerHeights ?? c.overrides?.basementPlan?.cornerHeights;
      if (!ch) return 'По умолчанию';
      return `${ch.tl} / ${ch.tr} / ${ch.br} / ${ch.bl} м`;
    },
  },
  {
    key: 'basementPlan.activeWalls',
    label: 'Активные наружные стены подвала',
    placeholder: 'Например: верх, низ, лево (без правой)',
    scope: 'basement',
    autoApplicable: false,
    getCurrentValue: (c, ov) => {
      const aw = ov?.basementPlan?.activeWalls ?? c.overrides?.basementPlan?.activeWalls;
      if (!aw) return 'Все 4 стены';
      const active = [
        aw.top ? 'верх' : null,
        aw.bottom ? 'низ' : null,
        aw.left ? 'лево' : null,
        aw.right ? 'право' : null,
      ].filter(Boolean);
      return active.length > 0 ? active.join(', ') : 'Нет';
    },
  },
  {
    key: 'basementPlan.networks',
    label: 'Инженерные сети (Ø, изоляция, tпод/tобр)',
    placeholder: 'Например: СО d=50 мм, δиз=20 мм, 95/70 °C',
    scope: 'basement',
    autoApplicable: false,
    getCurrentValue: (c, ov) => {
      const nets = ov?.basementPlan?.networks ?? c.overrides?.basementPlan?.networks;
      if (!nets || nets.length === 0) return 'По умолчанию';
      return nets
        .filter((n) => n.enabled)
        .map((n) => `${n.shortName} Ø${n.diameterMm} L=${n.totalLength}м`)
        .join('; ');
    },
  },
  {
    key: 'unlock_basement',
    label: 'Снять фиксацию ключа «Подвал»',
    placeholder: 'Причина разблокировки (например: изменили план подвала)',
    scope: 'basement',
    autoApplicable: true,
    getCurrentValue: () => 'Зафиксирован',
  },
  {
    key: 'custom',
    label: 'Другой параметр подвала',
    placeholder: 'Укажите точное новое значение',
    scope: 'basement',
    autoApplicable: false,
    getCurrentValue: () => '—',
  },
];

export function getRequestFieldPresets(scope: LicenseScope): RequestFieldPreset[] {
  return scope === 'basement' ? BASEMENT_REQUEST_FIELDS : CIPHER_REQUEST_FIELDS;
}

export function generateChangeRequestId(): string {
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `req_${Date.now().toString(36)}_${hex}`;
}

export function sanitizeChangeItems(items: ChangeRequestItem[]): ChangeRequestItem[] {
  return items
    .map((it) => ({
      fieldKey: String(it.fieldKey || 'custom').trim().slice(0, 64) || 'custom',
      fieldLabel: String(it.fieldLabel || 'Параметр').trim().slice(0, 120) || 'Параметр',
      currentValue: String(it.currentValue ?? '').trim().slice(0, 250),
      requestedValue: String(it.requestedValue ?? '').trim().slice(0, 250),
    }))
    .filter((it) => it.requestedValue.length > 0)
    .slice(0, 15);
}

function parseRuNumber(raw: string): number | null {
  const match = raw.replace(',', '.').match(/-?\d+(\.\d+)?/);
  if (!match) return null;
  const num = Number(match[0]);
  return Number.isFinite(num) ? num : null;
}

function normalizeRussianCode(raw: string, prefix: string): string | null {
  const cleaned = raw.trim().toUpperCase();
  const re = new RegExp(`(?:${prefix})?\\s*(\\d{1,3})`, 'i');
  const m = cleaned.match(re);
  if (!m) return null;
  return `${prefix}${m[1]}`;
}

export function hasUnlockRequest(items: ChangeRequestItem[], scope: LicenseScope): boolean {
  const key = scope === 'cipher' ? 'unlock_cipher' : 'unlock_basement';
  return items.some((i) => i.fieldKey === key);
}

/**
 * Автоматически применяет распознанные структурированные правки из запроса к снимку DecodedCipher.
 * Возвращает обновлённый шифр, список применённых и неприменённых (требующих ручной правки) пунктов.
 */
export function applyChangeRequestToCipher(
  baseCipher: DecodedCipher,
  items: ChangeRequestItem[]
): {
  nextCipher: DecodedCipher;
  appliedCount: number;
  appliedLabels: string[];
  manualLabels: string[];
  shouldUnlock: boolean;
} {
  let next: DecodedCipher = {
    ...baseCipher,
    overrides: baseCipher.overrides ? { ...baseCipher.overrides } : undefined,
  };
  const appliedLabels: string[] = [];
  const manualLabels: string[] = [];
  let shouldUnlock = false;

  for (const item of items) {
    const val = item.requestedValue.trim();
    if (!val) continue;

    switch (item.fieldKey) {
      case 'unlock_cipher':
        shouldUnlock = true;
        appliedLabels.push(item.fieldLabel);
        break;
      case 'rawCipher': {
        const parsed = parseTaskCipher(val);
        if (
          parsed.cityCode ||
          parsed.wallCode ||
          parsed.roofCode ||
          parsed.basementCode ||
          parsed.insulationCode ||
          parsed.windowCode
        ) {
          next = {
            ...next,
            ...parsed,
            overrides: next.overrides,
          };
          next.rawCipher = formatCipherString(next);
          appliedLabels.push(item.fieldLabel);
        } else {
          manualLabels.push(item.fieldLabel);
        }
        break;
      }
      case 'buildingTypeId': {
        const low = val.toLowerCase();
        const found = Object.values(BUILDING_TYPES).find(
          (bt) =>
            bt.id.toLowerCase() === low ||
            bt.name.toLowerCase() === low ||
            bt.codeName.toLowerCase() === low ||
            bt.name.toLowerCase().includes(low) ||
            low.includes(bt.codeName.toLowerCase())
        );
        if (found) {
          next.buildingTypeId = found.id;
          next.buildingType = found.codeName;
          appliedLabels.push(item.fieldLabel);
        } else {
          manualLabels.push(item.fieldLabel);
        }
        break;
      }
      case 'cityCode': {
        const byCode = val.toUpperCase().match(/Г\s*(\d{1,3})/);
        const candidateCode = byCode ? `Г${byCode[1]}` : null;
        const low = val.toLowerCase();
        const citiesList = Object.values(CITIES_DATA);
        const foundCity =
          (candidateCode && (CITIES_DATA[candidateCode] || citiesList.find((c) => c.id === candidateCode))) ||
          citiesList.find(
            (c) => c.id.toLowerCase() === low || c.name.toLowerCase() === low || low.includes(c.name.toLowerCase())
          );
        if (foundCity) {
          next.cityCode = foundCity.id;
          appliedLabels.push(item.fieldLabel);
        } else if (candidateCode) {
          next.cityCode = candidateCode;
          appliedLabels.push(item.fieldLabel);
        } else {
          manualLabels.push(item.fieldLabel);
        }
        break;
      }
      case 'floorsCount': {
        const n = parseRuNumber(val);
        if (n !== null && n >= 1 && n <= 100) {
          next.floorsCount = Math.round(n);
          appliedLabels.push(item.fieldLabel);
        } else {
          manualLabels.push(item.fieldLabel);
        }
        break;
      }
      case 'wallCode': {
        const code = normalizeRussianCode(val.replace(/^C/i, 'С'), 'С');
        if (code) {
          next.wallCode = code;
          appliedLabels.push(item.fieldLabel);
        } else {
          manualLabels.push(item.fieldLabel);
        }
        break;
      }
      case 'roofCode': {
        const code = normalizeRussianCode(val, 'П');
        if (code) {
          next.roofCode = code;
          appliedLabels.push(item.fieldLabel);
        } else {
          manualLabels.push(item.fieldLabel);
        }
        break;
      }
      case 'basementCode': {
        const code = normalizeRussianCode(val, 'ПТП');
        if (code) {
          next.basementCode = code;
          appliedLabels.push(item.fieldLabel);
        } else {
          manualLabels.push(item.fieldLabel);
        }
        break;
      }
      case 'insulationCode': {
        const code = normalizeRussianCode(val, 'У');
        if (code) {
          next.insulationCode = code;
          appliedLabels.push(item.fieldLabel);
        } else {
          manualLabels.push(item.fieldLabel);
        }
        break;
      }
      case 'windowCode': {
        const code = normalizeRussianCode(val.replace(/^O/i, 'О'), 'О');
        if (code) {
          next.windowCode = code;
          appliedLabels.push(item.fieldLabel);
        } else {
          manualLabels.push(item.fieldLabel);
        }
        break;
      }
      default:
        manualLabels.push(item.fieldLabel);
        break;
    }
  }

  if (appliedLabels.some((l) => l !== 'Снять фиксацию ключа «Шифр»')) {
    next.rawCipher = formatCipherString(next);
  }

  return {
    nextCipher: next,
    appliedCount: appliedLabels.length,
    appliedLabels,
    manualLabels,
    shouldUnlock,
  };
}

/**
 * Автоматически применяет распознанные правки из запроса к CalculationOverrides подвала.
 */
export function applyChangeRequestToBasement(
  baseOverrides: Partial<CalculationOverrides> | null | undefined,
  items: ChangeRequestItem[]
): {
  nextOverrides: Partial<CalculationOverrides>;
  appliedCount: number;
  appliedLabels: string[];
  manualLabels: string[];
  shouldUnlock: boolean;
} {
  const next: Partial<CalculationOverrides> = {
    ...(baseOverrides ?? {}),
    basementPlan: { ...(baseOverrides?.basementPlan ?? {}) },
  };
  const appliedLabels: string[] = [];
  const manualLabels: string[] = [];
  let shouldUnlock = false;

  for (const item of items) {
    const val = item.requestedValue.trim();
    if (!val) continue;

    switch (item.fieldKey) {
      case 'unlock_basement':
        shouldUnlock = true;
        appliedLabels.push(item.fieldLabel);
        break;
      case 'basementPlan.floorArea': {
        const n = parseRuNumber(val);
        if (n !== null && n > 1 && n < 100000) {
          next.basementPlan!.floorArea = n;
          appliedLabels.push(item.fieldLabel);
        } else {
          manualLabels.push(item.fieldLabel);
        }
        break;
      }
      case 'basementPlan.longSide': {
        const n = parseRuNumber(val);
        if (n !== null && n > 0.5 && n < 1000) {
          next.basementPlan!.longSide = n;
          appliedLabels.push(item.fieldLabel);
        } else {
          manualLabels.push(item.fieldLabel);
        }
        break;
      }
      case 'basementPlan.shortSide': {
        const n = parseRuNumber(val);
        if (n !== null && n > 0.5 && n < 1000) {
          next.basementPlan!.shortSide = n;
          appliedLabels.push(item.fieldLabel);
        } else {
          manualLabels.push(item.fieldLabel);
        }
        break;
      }
      case 'basementPlan.basementHeight': {
        const n = parseRuNumber(val);
        if (n !== null && n > 0.5 && n < 20) {
          next.basementPlan!.basementHeight = n;
          appliedLabels.push(item.fieldLabel);
        } else {
          manualLabels.push(item.fieldLabel);
        }
        break;
      }
      case 'basementPlan.cornerHeights': {
        const nums = (val.replace(/,/g, '.').match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
        if (nums.length === 4 && nums.every((n) => Number.isFinite(n) && n >= 0 && n <= 15)) {
          next.basementPlan!.cornerHeights = {
            tl: nums[0],
            tr: nums[1],
            br: nums[2],
            bl: nums[3],
          };
          appliedLabels.push(item.fieldLabel);
        } else {
          manualLabels.push(item.fieldLabel);
        }
        break;
      }
      default:
        manualLabels.push(item.fieldLabel);
        break;
    }
  }

  return {
    nextOverrides: next,
    appliedCount: appliedLabels.length,
    appliedLabels,
    manualLabels,
    shouldUnlock,
  };
}

/**
 * Форматирует понятный текст уведомления для Telegram / Email / буфера обмена.
 */
export function formatChangeRequestText(req: Pick<
  LicenseChangeRequest,
  'id' | 'scope' | 'pairId' | 'keyHash' | 'requesterName' | 'requesterContact' | 'changes' | 'comment' | 'createdAt'
>): string {
  const scopeLabel = req.scope === 'basement' ? 'Подвал (ПТП)' : 'Шифр задания';
  const lines: string[] = [
    `Запрос на изменение лицензии (${scopeLabel})`,
    `ID заявки: ${req.id}`,
    `Пара: ${req.pairId} | Ключ (SHA-256): ${req.keyHash.slice(0, 12)}…`,
  ];
  if (req.requesterName) lines.push(`От: ${req.requesterName}`);
  if (req.requesterContact) lines.push(`Контакт: ${req.requesterContact}`);
  lines.push('');
  lines.push('Что изменить:');
  req.changes.forEach((ch, idx) => {
    const fromPart = ch.currentValue ? `${ch.currentValue} -> ` : '';
    lines.push(`${idx + 1}. ${ch.fieldLabel}: ${fromPart}${ch.requestedValue}`);
  });
  if (req.comment) {
    lines.push('');
    lines.push(`Комментарий: ${req.comment}`);
  }
  return lines.join('\n');
}

export function buildAdminTelegramNotifyUrl(
  req: Pick<
    LicenseChangeRequest,
    'id' | 'scope' | 'pairId' | 'keyHash' | 'requesterName' | 'requesterContact' | 'changes' | 'comment' | 'createdAt'
  >,
  adminTelegram?: string
): string {
  const base = getSafeTelegramUrl(adminTelegram || DEFAULT_CREATOR_CONTACT.telegram);
  const text = formatChangeRequestText(req);
  return `${base}?text=${encodeURIComponent(text)}`;
}

export function buildAdminMailtoNotifyUrl(
  req: Pick<
    LicenseChangeRequest,
    'id' | 'scope' | 'pairId' | 'keyHash' | 'requesterName' | 'requesterContact' | 'changes' | 'comment' | 'createdAt'
  >,
  adminEmail = ADMIN_NOTIFICATION_EMAIL
): string {
  const scopeLabel = req.scope === 'basement' ? 'Подвал' : 'Шифр';
  const who = req.requesterName ? ` — ${req.requesterName}` : '';
  const subject = `Запрос на изменение (${scopeLabel})${who} [${req.id}]`;
  const body = formatChangeRequestText(req);
  const safeEmail = adminEmail.replace(/[\r\n\s<>]/g, '');
  return `mailto:${safeEmail}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

// --- Локальное хранилище запросов и журнала изменений ---

function getSafeStorage(): Storage | null {
  try {
    if (typeof globalThis !== 'undefined' && 'localStorage' in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

export function dispatchChangeRequestsEvent(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CHANGE_REQUESTS_EVENT));
  }
}

export function getLocalChangeRequests(): LicenseChangeRequest[] {
  const storage = getSafeStorage();
  if (!storage) return [];
  try {
    const raw = storage.getItem(LOCAL_CHANGE_REQUESTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as LicenseChangeRequest[]).sort(
      (a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '')
    );
  } catch {
    return [];
  }
}

function writeLocalChangeRequests(list: LicenseChangeRequest[]): void {
  const storage = getSafeStorage();
  if (!storage) return;
  try {
    storage.setItem(LOCAL_CHANGE_REQUESTS_KEY, JSON.stringify(list.slice(0, 300)));
  } catch (err) {
    console.error('Ошибка записи локального списка запросов на изменение:', err);
  }
}

export function createLocalChangeRequest(
  input: CreateChangeRequestInput,
  overrides?: {
    id?: string;
    status?: ChangeRequestStatus;
    adminNote?: string;
    appliedAutomatically?: boolean;
    resolvedBy?: string | null;
    resolvedAt?: string | null;
    source?: 'cloud' | 'local';
  }
): LicenseChangeRequest {
  const cleanChanges = sanitizeChangeItems(input.changes);
  if (cleanChanges.length === 0) {
    throw new Error('Добавьте хотя бы одно изменение с указанным новым значением.');
  }
  const now = new Date().toISOString();
  const req: LicenseChangeRequest = {
    id: overrides?.id || generateChangeRequestId(),
    keyHash: input.keyHash,
    pairId: input.pairId,
    scope: input.scope,
    status: overrides?.status ?? 'pending',
    requesterName: (input.requesterName ?? '').trim().slice(0, 120),
    requesterContact: (input.requesterContact ?? '').trim().slice(0, 100),
    changes: cleanChanges,
    comment: (input.comment ?? '').trim().slice(0, 500),
    adminNote: (overrides?.adminNote ?? '').trim().slice(0, 300),
    appliedAutomatically: Boolean(overrides?.appliedAutomatically),
    resolvedBy: overrides?.resolvedBy ?? null,
    resolvedAt: overrides?.resolvedAt ?? null,
    createdAt: now,
    updatedAt: now,
    source: overrides?.source ?? 'local',
  };
  const existing = getLocalChangeRequests().filter((r) => r.id !== req.id);
  writeLocalChangeRequests([req, ...existing]);
  dispatchChangeRequestsEvent();
  return req;
}

export function resolveLocalChangeRequest(
  id: string,
  status: 'approved' | 'rejected',
  options?: { adminNote?: string; appliedAutomatically?: boolean; resolvedBy?: string }
): LicenseChangeRequest | null {
  const list = getLocalChangeRequests();
  const idx = list.findIndex((r) => r.id === id);
  if (idx === -1) return null;
  const now = new Date().toISOString();
  const updated: LicenseChangeRequest = {
    ...list[idx],
    status,
    adminNote: (options?.adminNote ?? list[idx].adminNote ?? '').trim().slice(0, 300),
    appliedAutomatically:
      options?.appliedAutomatically !== undefined
        ? options.appliedAutomatically
        : Boolean(list[idx].appliedAutomatically),
    resolvedBy: options?.resolvedBy ?? 'admin_local',
    resolvedAt: now,
    updatedAt: now,
  };
  list[idx] = updated;
  writeLocalChangeRequests(list);
  dispatchChangeRequestsEvent();
  return updated;
}

export function deleteLocalChangeRequest(id: string): void {
  const list = getLocalChangeRequests().filter((r) => r.id !== id);
  writeLocalChangeRequests(list);
  dispatchChangeRequestsEvent();
}

export function subscribeLocalChangeRequests(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const onCustom = () => callback();
  const onStorage = (e: StorageEvent) => {
    if (e.key === LOCAL_CHANGE_REQUESTS_KEY) callback();
  };
  window.addEventListener(CHANGE_REQUESTS_EVENT, onCustom);
  window.addEventListener('storage', onStorage);
  return () => {
    window.removeEventListener(CHANGE_REQUESTS_EVENT, onCustom);
    window.removeEventListener('storage', onStorage);
  };
}

/**
 * Мягкий звуковой сигнал уведомления (Web Audio API) для администратора при поступлении новой заявки.
 */
export function playAdminNotificationChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [587.33, 880]; // D5 -> A5
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.12);
      gain.gain.setValueAtTime(0.0001, now + i * 0.12);
      gain.gain.exponentialRampToValueAtTime(0.08, now + i * 0.12 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.12 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + i * 0.12);
      osc.stop(now + i * 0.12 + 0.25);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 600);
  } catch {
    // Браузер мог заблокировать автовоспроизведение звука
  }
}
