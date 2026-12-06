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
  LicenseScope,
  SCOPES_INFO,
} from './license';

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
    // Ключ от cipher не должен подходить к basement!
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
    // Ключ от basement не должен подходить к cipher!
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
    assert.ok(!VALID_HASHES.cipher.has(h), `Неверный ключ "${key}" не должен быть валидным для cipher`);
    assert.ok(!VALID_HASHES.basement.has(h), `Неверный ключ "${key}" не должен быть валидным для basement`);
  }
});
