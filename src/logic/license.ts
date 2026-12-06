/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Модуль клиентского лицензирования с раздельными областями доступа:
 * - 'cipher': полноценный расчет по собственному шифру и изменение исходных данных
 * - 'basement': доступ к расчету технического подполья/подвала (СП 2.04.01-2020 Прил. К.1)
 */

export type LicenseScope = 'cipher' | 'basement';

export interface LicenseStatus {
  cipher: boolean;
  basement: boolean;
}

export interface ScopeInfo {
  id: LicenseScope;
  title: string;
  description: string;
  features: string[];
}

export const SCOPES_INFO: Record<LicenseScope, ScopeInfo> = {
  cipher: {
    id: 'cipher',
    title: 'Расчет по шифру задания',
    description: 'Разблокирует ввод собственного шифра, смену городов, конструкций стен, покрытий, окон, сохранение проектов и экспорт.',
    features: [
      'Ввод и расшифровка любого шифра задания',
      'Выбор любого из 117 населенных пунктов РБ',
      'Смена конструкций наружных стен, совмещенных покрытий и оконных блоков',
      'Сохранение и загрузка вариантов в базу проектов',
      'Полноценный расчет курсовой работы по индивидуальным данным',
    ],
  },
  basement: {
    id: 'basement',
    title: 'Расчет подвала (СП 2.04.01-2020 Прил. К.1)',
    description: 'Разблокирует теплотехнический расчет технического подполья, инженерных сетей (СО, ГВС, ТС) и теплопотерь в грунт.',
    features: [
      'Тепловой баланс технического подполья по Приложению К.1',
      'Учет тепловыделений трубопроводов отопления, ГВС и теплосетей',
      'Расчет приведенного сопротивления перекрытия над техподпольем (ПТП)',
      'Расчет теплопотерь по 4 расчетным зонам пола и цоколя',
      'Экспорт и интеграция расчетов подвала в пояснительную записку',
    ],
  },
};

const STORAGE_KEYS: Record<LicenseScope, string> = {
  cipher: 'teplofiz_lic_cipher_v1',
  basement: 'teplofiz_lic_basement_v1',
};

const LOCK_STORAGE_KEYS: Record<LicenseScope, string> = {
  cipher: 'teplofiz_lock_cipher_v1',
  basement: 'teplofiz_lock_basement_v1',
};

const LICENSE_CHANGE_EVENT = 'teplofiz_license_changed';

/**
 * Хеши SHA-256 допустимых ключей активации (в верхнем регистре, без пробелов).
 *
 * Сгенерированные тестовые ключи:
 * Scope 'cipher':
 * 1. CIPHER-DEMO-2026-X1  -> a85f04f1a20ae6e8158bcbb4e0e66416025ed594c36f93f13dcd9afcaca8ac64
 * 2. BNTU-CIPHER-PASS-7K  -> 4ca58add106d5624fd35f406a8089ec3270edc670a63e32bb0a5fb8504f9ac0e
 * 3. CALC-MASTER-BY-99    -> 78ac77a7893b9085eeffb7aa193ca086c6a73e40a45157d021200ae9353ecea9
 * 4. STUDENT-PRO-CIPHER   -> f4857b37a8ea8fe02522d8849d99d59a05ed979aa67be2c3759d3e46d33b9364
 * 5. TEST-CIPHER          -> a8029bd5f35464b657cd0895c0b6baba8b04dd7da10d7cfd2051832c733a219f
 *
 * Scope 'basement':
 * 1. BASEMENT-DEMO-2026-B1 -> 112863d63d6329df7371829b3e7a4124a3bff1150d2262518021a6cc84fe6153
 * 2. BNTU-BASEMENT-PASS-8Z -> 107183db1be81fc5adf4e5cab5fb8de63d0f6988021eef3a4ef7975ca9a66bd2
 * 3. CELLAR-THERMAL-KEY-3  -> b40c1eb7605c5d0a94f2e691c7c51d62f5872c4ec06d1fd99969f140574a22a4
 * 4. BASEMENT-PRO-EXP-77   -> 2dde03b66fef166308bf3ab5bc20bfc3ee030ec70454876eb7fe02074cf1e296
 * 5. TEST-BASEMENT         -> 9b5594d00f34a3f9dd13605dc10c43899e27c52f92d96af74e0d9783732c1e97
 */
export const VALID_HASHES: Record<LicenseScope, Set<string>> = {
  cipher: new Set([
    'a85f04f1a20ae6e8158bcbb4e0e66416025ed594c36f93f13dcd9afcaca8ac64', // CIPHER-DEMO-2026-X1
    '4ca58add106d5624fd35f406a8089ec3270edc670a63e32bb0a5fb8504f9ac0e', // BNTU-CIPHER-PASS-7K
    '78ac77a7893b9085eeffb7aa193ca086c6a73e40a45157d021200ae9353ecea9', // CALC-MASTER-BY-99
    'f4857b37a8ea8fe02522d8849d99d59a05ed979aa67be2c3759d3e46d33b9364', // STUDENT-PRO-CIPHER
    'a8029bd5f35464b657cd0895c0b6baba8b04dd7da10d7cfd2051832c733a219f', // TEST-CIPHER
  ]),
  basement: new Set([
    '112863d63d6329df7371829b3e7a4124a3bff1150d2262518021a6cc84fe6153', // BASEMENT-DEMO-2026-B1
    '107183db1be81fc5adf4e5cab5fb8de63d0f6988021eef3a4ef7975ca9a66bd2', // BNTU-BASEMENT-PASS-8Z
    'b40c1eb7605c5d0a94f2e691c7c51d62f5872c4ec06d1fd99969f140574a22a4', // CELLAR-THERMAL-KEY-3
    '2dde03b66fef166308bf3ab5bc20bfc3ee030ec70454876eb7fe02074cf1e296', // BASEMENT-PRO-EXP-77
    '9b5594d00f34a3f9dd13605dc10c43899e27c52f92d96af74e0d9783732c1e97', // TEST-BASEMENT
  ]),
};

/**
 * Нормализация и вычисление SHA-256 хеша для введенного ключа
 */
export async function hashLicenseKey(rawKey: string): Promise<string> {
  const normalized = rawKey.trim().toUpperCase();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(normalized);
    const digestBuffer = await crypto.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(digestBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  // Запасной расчет на случай отсутствия Web Crypto API в экзотических средах
  let h = 0;
  for (let i = 0; i < normalized.length; i++) {
    h = (Math.imul(31, h) + normalized.charCodeAt(i)) | 0;
  }
  return `fallback_${h}`;
}

/**
 * Проверка, активирована ли лицензия для указанной области
 */
export function isLicenseActive(scope: LicenseScope): boolean {
  try {
    const item = localStorage.getItem(STORAGE_KEYS[scope]);
    if (!item) return false;
    const parsed = JSON.parse(item);
    return Boolean(parsed && parsed.active === true && typeof parsed.keyHash === 'string');
  } catch {
    return false;
  }
}

/**
 * Получение текущего статуса всех лицензий
 */
export function getLicenseStatus(): LicenseStatus {
  return {
    cipher: isLicenseActive('cipher'),
    basement: isLicenseActive('basement'),
  };
}

/**
 * Активация лицензии по ключу
 */
export async function activateLicense(
  scope: LicenseScope,
  rawKey: string
): Promise<{ success: boolean; message: string }> {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    return { success: false, message: 'Пожалуйста, введите ключ активации.' };
  }

  const computedHash = await hashLicenseKey(trimmed);
  const allowedHashes = VALID_HASHES[scope];

  if (!allowedHashes.has(computedHash)) {
    return {
      success: false,
      message: `Неверный ключ для области «${SCOPES_INFO[scope].title}». Проверьте правильность ввода символов.`,
    };
  }

  try {
    const record = {
      active: true,
      keyHash: computedHash,
      scope,
      activatedAt: new Date().toISOString(),
    };
    localStorage.setItem(STORAGE_KEYS[scope], JSON.stringify(record));
    dispatchLicenseChangeEvent();
    return {
      success: true,
      message: `Ключ успешно активирован! Доступ к разделу «${SCOPES_INFO[scope].title}» открыт.`,
    };
  } catch (err) {
    console.error('Ошибка записи лицензии в localStorage:', err);
    return {
      success: false,
      message: 'Не удалось сохранить статус лицензии в браузере.',
    };
  }
}

/**
 * Проверка, зафиксирован ли расчет после нажатия «Рассчитать»
 */
export function isCalculationLocked(scope: LicenseScope): boolean {
  try {
    const item = localStorage.getItem(LOCK_STORAGE_KEYS[scope]);
    if (!item) return false;
    const parsed = JSON.parse(item);
    return Boolean(parsed && parsed.locked === true);
  } catch {
    return false;
  }
}

/**
 * Получение сохраненного снимка зафиксированного расчета
 */
export function getLockedSnapshot<T>(scope: LicenseScope): T | null {
  try {
    const item = localStorage.getItem(LOCK_STORAGE_KEYS[scope]);
    if (!item) return null;
    const parsed = JSON.parse(item);
    if (!parsed || parsed.locked !== true || parsed.snapshot === undefined) return null;
    return parsed.snapshot as T;
  } catch {
    return null;
  }
}

/**
 * Фиксация расчета после нажатия «Рассчитать» (или обновление снимка доп. параметров без снятия блокировки)
 */
export function lockCalculation<T>(scope: LicenseScope, snapshot: T): void {
  try {
    const record = {
      locked: true,
      scope,
      lockedAt: new Date().toISOString(),
      snapshot,
    };
    localStorage.setItem(LOCK_STORAGE_KEYS[scope], JSON.stringify(record));
  } catch (err) {
    console.error('Ошибка сохранения фиксации расчета в localStorage:', err);
  }
}

/**
 * Снятие фиксации расчета
 */
export function clearCalculationLock(scope: LicenseScope): void {
  try {
    localStorage.removeItem(LOCK_STORAGE_KEYS[scope]);
  } catch (err) {
    console.error('Ошибка сброса фиксации расчета:', err);
  }
}

/**
 * Сброс активации для тестирования (одновременно снимает фиксацию расчета для этой области)
 */
export function clearLicense(scope: LicenseScope): void {
  try {
    localStorage.removeItem(STORAGE_KEYS[scope]);
    localStorage.removeItem(LOCK_STORAGE_KEYS[scope]);
    dispatchLicenseChangeEvent();
  } catch (err) {
    console.error('Ошибка удаления ключа лицензии:', err);
  }
}

/**
 * Сброс всех лицензий сразу
 */
export function clearAllLicenses(): void {
  clearLicense('cipher');
  clearLicense('basement');
}

function dispatchLicenseChangeEvent(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LICENSE_CHANGE_EVENT));
  }
}

/**
 * Подписка на изменение статуса лицензий
 */
export function subscribeLicenseChanges(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};

  const handleCustomEvent = () => callback();
  const handleStorageEvent = (e: StorageEvent) => {
    if (e.key === STORAGE_KEYS.cipher || e.key === STORAGE_KEYS.basement) {
      callback();
    }
  };

  window.addEventListener(LICENSE_CHANGE_EVENT, handleCustomEvent);
  window.addEventListener('storage', handleStorageEvent);

  return () => {
    window.removeEventListener(LICENSE_CHANGE_EVENT, handleCustomEvent);
    window.removeEventListener('storage', handleStorageEvent);
  };
}
