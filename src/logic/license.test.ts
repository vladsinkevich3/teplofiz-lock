/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Тесты системы клиентского лицензирования
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashLicenseKey,
  VALID_HASHES,
  activateLicense,
  clearLicense,
  lockCalculation,
  isCalculationLocked,
  getLockedSnapshot,
  createLocalLicensePair,
  upsertLocalAdminLicense,
  verifyAdminPanelPassword,
  isWordExportLicensed,
} from './license';
import { PDF_REFERENCE_CIPHER } from './decodeCipher';

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mock: Storage = {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mock,
    configurable: true,
    writable: true,
  });
  return store;
}

test('Модуль лицензирования: проверка SHA-256 хешей для ключей cipher', async () => {
  const cipherKeys = [
    'CIPHER-DEMO-2026-X1',
    'BNTU-CIPHER-PASS-7K',
    'CALC-MASTER-BY-99',
    'STUDENT-PRO-CIPHER',
    'TEST-CIPHER',
  ];

  for (const key of cipherKeys) {
    const computed = await hashLicenseKey(key);
    assert.ok(
      VALID_HASHES.cipher.has(computed),
      `Хеш для ключа cipher "${key}" (${computed}) должен быть в VALID_HASHES.cipher`
    );
    assert.ok(
      !VALID_HASHES.basement.has(computed),
      `Хеш для ключа cipher "${key}" НЕ должен быть в VALID_HASHES.basement`
    );
  }
});

test('Модуль лицензирования: проверка SHA-256 хешей для ключей basement', async () => {
  const basementKeys = [
    'BASEMENT-DEMO-2026-B1',
    'BNTU-BASEMENT-PASS-8Z',
    'CELLAR-THERMAL-KEY-3',
    'BASEMENT-PRO-EXP-77',
    'TEST-BASEMENT',
  ];

  for (const key of basementKeys) {
    const computed = await hashLicenseKey(key);
    assert.ok(
      VALID_HASHES.basement.has(computed),
      `Хеш для ключа basement "${key}" (${computed}) должен быть в VALID_HASHES.basement`
    );
    assert.ok(
      !VALID_HASHES.cipher.has(computed),
      `Хеш для ключа basement "${key}" НЕ должен быть в VALID_HASHES.cipher`
    );
  }
});

test('Модуль лицензирования: нормализация ключей (регистр и пробелы)', async () => {
  const variations = [
    '  cipher-demo-2026-x1  ',
    'CIPHER-DEMO-2026-X1',
    'Cipher-Demo-2026-X1',
  ];

  const expected = await hashLicenseKey('CIPHER-DEMO-2026-X1');
  for (const v of variations) {
    const h = await hashLicenseKey(v);
    assert.equal(h, expected, `Хеш вариации "${v}" должен совпадать с эталонным`);
    assert.ok(VALID_HASHES.cipher.has(h));
  }
});

test('Модуль лицензирования: отклонение неверных и пустых ключей', async () => {
  const invalidKeys = [
    'INVALID-KEY-12345',
    'RANDOM_STRING',
    '',
    '   ',
    'CIPHER-WRONG-TOKEN',
  ];

  for (const key of invalidKeys) {
    const h = await hashLicenseKey(key);
    assert.ok(!VALID_HASHES.cipher.has(h));
    assert.ok(!VALID_HASHES.basement.has(h));
  }
});

test('Повторная активация ключа восстанавливает ранее зафиксированный шифр и подвал', async () => {
  installMemoryLocalStorage();

  // 1. Первая активация cipher + фиксация пользовательского шифра
  const first = await activateLicense('cipher', 'TEST-CIPHER');
  assert.equal(first.success, true);
  assert.equal(first.locked, false);

  const customCipher = {
    ...PDF_REFERENCE_CIPHER,
    cityCode: 'Г27',
    floorsCount: 12,
    rawCipher: 'Жилое – Г27 – 12 – С13 – П9 – ПТП2 – У40 – О18',
  };
  lockCalculation('cipher', customCipher, customCipher.rawCipher);
  assert.equal(isCalculationLocked('cipher'), true);

  // 2. Пользователь выходит из ключа
  clearLicense('cipher');
  assert.equal(isCalculationLocked('cipher'), false);

  // 3. Повторно вводит тот же ключ — должен восстановиться прежний шифр!
  const second = await activateLicense('cipher', 'test-cipher');
  assert.equal(second.success, true);
  assert.equal(second.restored, true);
  assert.equal(second.locked, true);
  assert.equal(second.cipherSnapshot?.cityCode, 'Г27');
  assert.equal(second.cipherSnapshot?.floorsCount, 12);
  assert.equal(isCalculationLocked('cipher'), true);
  assert.equal(getLockedSnapshot<typeof customCipher>('cipher')?.cityCode, 'Г27');

  // 4. Аналогично для ключа подвала
  const bFirst = await activateLicense('basement', 'TEST-BASEMENT');
  assert.equal(bFirst.success, true);
  const customBasement = { basementPlan: { floorArea: 420, longSide: 28, basementHeight: 2.1 } };
  lockCalculation('basement', customBasement, 'Fпол=420 м²');
  clearLicense('basement');
  const bSecond = await activateLicense('basement', 'TEST-BASEMENT');
  assert.equal(bSecond.success, true);
  assert.equal(bSecond.restored, true);
  assert.equal(bSecond.locked, true);
  assert.equal(bSecond.basementOverrides?.basementPlan?.floorArea, 420);
});

test('Админ-пара ключей: формат, перекрёстная защита и отключение лицензии', async () => {
  installMemoryLocalStorage();

  const pair = await createLocalLicensePair('Иванов И. И.', 'гр. 11004224');
  assert.equal(pair.cipher.pairId, pair.basement.pairId);
  assert.equal(pair.cipher.scope, 'cipher');
  assert.equal(pair.basement.scope, 'basement');
  assert.match(pair.cipher.keyCode, /^[A-Z0-9-]+$/);
  assert.match(pair.basement.keyCode, /^[A-Z0-9-]+$/);
  assert.notEqual(pair.cipher.keyCode, pair.basement.keyCode);

  // Ключ подвала не подходит к cipher
  const wrongScope = await activateLicense('cipher', pair.basement.keyCode);
  assert.equal(wrongScope.success, false);

  // Отключаем лицензию cipher
  upsertLocalAdminLicense({ ...pair.cipher, active: false });
  const disabledRes = await activateLicense('cipher', pair.cipher.keyCode);
  assert.equal(disabledRes.success, false);
  assert.equal(disabledRes.disabled, true);
});

test('Пароль скрытой админ-вкладки и доступ к Word по обоим ключам', () => {
  assert.equal(verifyAdminPanelPassword('Vl192837465'), true);
  assert.equal(verifyAdminPanelPassword('vl192837465'), false);
  assert.equal(verifyAdminPanelPassword('Vl123654'), false);
  assert.equal(verifyAdminPanelPassword('V123654'), false);
  assert.equal(verifyAdminPanelPassword(''), false);

  assert.equal(isWordExportLicensed({ cipher: false, basement: false }), false);
  assert.equal(isWordExportLicensed({ cipher: true, basement: false }), false);
  assert.equal(isWordExportLicensed({ cipher: false, basement: true }), false);
  assert.equal(isWordExportLicensed({ cipher: true, basement: true }), true);
});
