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
  clearAllLicenses,
  getLicenseStatus,
  getAllLocalManagedLicenses,
  isMasterLicenseActive,
  setLocalMasterPair,
  setLocalPairArchived,
  lockCalculation,
  isCalculationLocked,
  getLockedSnapshot,
  createLocalLicensePair,
  upsertLocalAdminLicense,
  verifyAdminPanelPassword,
  isWordExportLicensed,
  generateLicenseKey,
  detectLicenseCategoryFromKey,
  normalizeOptionalTelegram,
  normalizeOptionalPhone,
} from './license';
import ExcelJS from 'exceljs';
import {
  buildLicensesTextExport,
  buildLicensesExcelBuffer,
} from '../export/adminLicensesExport';
import {
  applyChangeRequestToCipher,
  applyChangeRequestToBasement,
  createLocalChangeRequest,
  getLocalChangeRequests,
  resolveLocalChangeRequest,
  deleteLocalChangeRequest,
  buildAdminTelegramNotifyUrl,
  buildAdminMailtoNotifyUrl,
  ADMIN_NOTIFICATION_EMAIL,
} from './changeRequests';
import JSZip from 'jszip';
import { PDF_REFERENCE_CIPHER } from './decodeCipher';
import { calculateCoursework } from './calculations';
import {
  DEFAULT_CREATOR_CONTACT,
  normalizeTelegramHandle,
  getSafeTelegramUrl,
  buildShortName,
  validateCreatorContactInput,
  saveLocalCreatorContact,
  getLocalCreatorContact,
  saveCreatorContactPreset,
  getCreatorContactPresets,
  deleteCreatorContactPreset,
} from './creatorSettings';
import { generateHollowCoreConversionDrawingSvg } from '../utils/shibekoDrawings';
import { buildCourseworkDocxBuffer } from '../export/wordExport';
import { verifyExcelPassword, verifyWordPassword } from './excelPassword';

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

test('Настройки контактов автора: валидация Telegram, безопасные URL и профили', () => {
  const store = installMemoryLocalStorage();
  Object.defineProperty(globalThis, 'window', {
    value: {
      localStorage: globalThis.localStorage,
      dispatchEvent: () => true,
      addEventListener: () => {},
      removeEventListener: () => {},
    },
    configurable: true,
    writable: true,
  });

  assert.equal(normalizeTelegramHandle('@w_e_r_t_y_1'), '@w_e_r_t_y_1');
  assert.equal(normalizeTelegramHandle('new_admin_2026'), '@new_admin_2026');
  assert.equal(normalizeTelegramHandle('https://t.me/alt_account?start=1'), '@alt_account');
  assert.equal(normalizeTelegramHandle('t.me/test_user'), '@test_user');
  assert.equal(normalizeTelegramHandle('javascript:alert(1)'), null);
  assert.equal(normalizeTelegramHandle('ab'), null);
  assert.equal(normalizeTelegramHandle('bad handle!'), null);

  assert.equal(getSafeTelegramUrl('@alt_account'), 'https://t.me/alt_account');
  assert.equal(
    getSafeTelegramUrl('javascript:alert(1)'),
    `https://t.me/${DEFAULT_CREATOR_CONTACT.telegram.slice(1)}`
  );

  assert.equal(buildShortName('Иванов Пётр Сергеевич'), 'Иванов П. С.');
  assert.equal(buildShortName('Сидоров Алексей'), 'Сидоров А.');

  assert.equal(
    validateCreatorContactInput({
      fullName: 'Петров Иван Олегович',
      shortName: 'Петров И. О.',
      groupName: '11004225',
      telegram: '@petrov_dev',
      university: 'БНТУ',
    }),
    null
  );
  assert.ok(validateCreatorContactInput({ ...DEFAULT_CREATOR_CONTACT, telegram: 'javascript:x' }));

  saveLocalCreatorContact({
    fullName: 'Петров Иван Олегович',
    telegram: 'https://t.me/petrov_dev',
    groupName: '11004225',
  });
  const loaded = getLocalCreatorContact();
  assert.equal(loaded.fullName, 'Петров Иван Олегович');
  assert.equal(loaded.shortName, 'Петров И. О.');
  assert.equal(loaded.telegram, '@petrov_dev');

  const presets = saveCreatorContactPreset(loaded, 'Запасной аккаунт');
  assert.equal(presets.length, 1);
  assert.equal(getCreatorContactPresets()[0].label, 'Запасной аккаунт');
  const afterDel = deleteCreatorContactPreset(presets[0].id);
  assert.equal(afterDel.length, 0);
  assert.ok(store.size >= 1);
});

test('Схема приведения пустотной плиты (Рис. 3.2), формат Word и пароли доступа', async () => {
  assert.equal(await verifyWordPassword('1111304'), true);
  assert.equal(await verifyWordPassword('0000000'), false);
  assert.equal(await verifyExcelPassword('V123654'), true);
  assert.equal(await verifyExcelPassword('wrong'), false);

  const calc = calculateCoursework(PDF_REFERENCE_CIPHER);
  const svg = generateHollowCoreConversionDrawingSvg(calc);
  assert.ok(svg.startsWith('<svg'), 'Схема должна быть валидным SVG');
  assert.ok(svg.includes('Ø '), 'На схеме должен быть диаметр круглой пустоты Ø');
  assert.ok(svg.includes('h ='), 'На схеме должна быть высота плиты h');
  assert.ok(svg.includes('a ='), 'На схеме должен быть размер квадратной пустоты a');
  assert.ok(svg.includes('b₁ ='), 'На схеме должна быть ширина ребра b₁');
  assert.ok(svg.includes('δп ='), 'На схеме должна быть толщина полки δп');
  assert.ok(svg.includes('>а)<') && svg.includes('>б)<'), 'На схеме должны быть подписи а) и б)');

  const docxBuf = await buildCourseworkDocxBuffer(calc);
  const zip = await JSZip.loadAsync(docxBuf);
  const docXml = await zip.file('word/document.xml')!.async('string');
  assert.ok(
    docXml.includes('(рисунок 3.2)') && docXml.includes('многопустотной железобетонной плиты'),
    'Word-отчёт должен содержать ссылку на рисунок 3.2 со схемой приведения многопустотной плиты'
  );
  assert.ok(
    docXml.includes('Расчетные коэффициенты'),
    'Таблицы материалов в Word должны иметь объединённую шапку «Расчетные коэффициенты»'
  );
  assert.ok(
    docXml.includes('ИТОГО ПО ОКОННОМУ БЛОКУ'),
    'Таблица 5.1 в Word должна содержать строку «ИТОГО ПО ОКОННОМУ БЛОКУ»'
  );
  assert.ok(
    docXml.includes('Пример расчета для 1-го этажа'),
    'Раздел 5 в Word должен содержать подробный пример расчёта для 1-го этажа'
  );
  assert.ok(
    docXml.includes('<w:vMerge'),
    'Таблица 5.3 в Word должна содержать вертикально объединённые ячейки (<w:vMerge>)'
  );
});

test('Мастер-лицензия: полный доступ по одному ключу, без фиксации, переключение и отключение', async () => {
  installMemoryLocalStorage();

  const pairA = await createLocalLicensePair('Мастер А', 'админ');
  const pairB = await createLocalLicensePair('Обычный Б', 'студент');

  // Назначаем pairA мастер-лицензией
  setLocalMasterPair(pairA.cipher.pairId);
  const allAfterA = getAllLocalManagedLicenses();
  assert.equal(allAfterA.find((r) => r.keyHash === pairA.cipher.keyHash)?.isMaster, true);
  assert.equal(allAfterA.find((r) => r.keyHash === pairA.basement.keyHash)?.isMaster, true);
  assert.equal(allAfterA.find((r) => r.keyHash === pairB.cipher.keyHash)?.isMaster, false);

  // Активация мастер-ключа шифра даже на вкладке basement открывает ОБА раздела и Word
  const act = await activateLicense('basement', pairA.cipher.keyCode);
  assert.equal(act.success, true);
  assert.equal(act.isMaster, true);
  assert.equal(act.locked, false);
  assert.equal(isMasterLicenseActive(), true);
  assert.deepEqual(getLicenseStatus(), { cipher: true, basement: true });
  assert.equal(isWordExportLicensed(), true);

  // Фиксация расчёта для мастер-лицензии не должна срабатывать
  lockCalculation('cipher', PDF_REFERENCE_CIPHER, PDF_REFERENCE_CIPHER.rawCipher);
  assert.equal(isCalculationLocked('cipher'), false);

  // Переключение мастера на встроенную пару снимает статус с pairA (включая активную сессию)
  setLocalMasterPair('builtin-demo-1');
  assert.equal(isMasterLicenseActive(), false);
  const allAfterSwitch = getAllLocalManagedLicenses();
  assert.equal(allAfterSwitch.find((r) => r.keyHash === pairA.cipher.keyHash)?.isMaster, false);
  assert.equal(
    allAfterSwitch.filter((r) => r.pairId === 'builtin-demo-1').every((r) => r.isMaster === true),
    true
  );

  // Возвращаем мастер на pairA и отключаем ключ — отключённый мастер-ключ не работает
  clearAllLicenses();
  setLocalMasterPair(pairA.cipher.pairId);
  const currentMasterCipher = getAllLocalManagedLicenses().find(
    (r) => r.keyHash === pairA.cipher.keyHash
  )!;
  upsertLocalAdminLicense({ ...currentMasterCipher, active: false });
  const disabledAct = await activateLicense('cipher', pairA.cipher.keyCode);
  assert.equal(disabledAct.success, false);
  assert.equal(disabledAct.disabled, true);
  assert.equal(isMasterLicenseActive(), false);
});

test('Архив лицензий: скрытие без отключения, сохранение работоспособности и редактируемости', async () => {
  installMemoryLocalStorage();

  const pair = await createLocalLicensePair('Студент Архивный', 'гр. 11004224');
  // Перемещаем в архив
  setLocalPairArchived([pair.cipher, pair.basement], true);

  const afterArchive = getAllLocalManagedLicenses();
  const archCipher = afterArchive.find((r) => r.keyHash === pair.cipher.keyHash)!;
  const archBasement = afterArchive.find((r) => r.keyHash === pair.basement.keyHash)!;
  assert.equal(archCipher.archived, true);
  assert.equal(archBasement.archived, true);
  assert.equal(archCipher.active, true, 'Архивация не должна отключать ключ шифра');
  assert.equal(archBasement.active, true, 'Архивация не должна отключать ключ подвала');

  // Ключ в архиве продолжает нормально активироваться
  const act = await activateLicense('cipher', pair.cipher.keyCode);
  assert.equal(act.success, true);

  // Запись в архиве остаётся редактируемой и сохраняет флаг archived
  const updatedCipher = {
    ...PDF_REFERENCE_CIPHER,
    cityCode: 'Г27',
    rawCipher: 'Жилое – Г27 – 9 – С13 – П9 – ПТП2 – У40 – О18',
  };
  upsertLocalAdminLicense({
    ...archCipher,
    ownerName: 'Студент Архивный (изменён)',
    cipherSnapshot: updatedCipher,
    locked: true,
    rawCipherPreview: updatedCipher.rawCipher,
    adminRevision: 1,
  });
  const afterEdit = getAllLocalManagedLicenses().find((r) => r.keyHash === pair.cipher.keyHash)!;
  assert.equal(afterEdit.archived, true);
  assert.equal(afterEdit.active, true);
  assert.equal(afterEdit.ownerName, 'Студент Архивный (изменён)');
  assert.equal(afterEdit.cipherSnapshot?.cityCode, 'Г27');

  // Возврат из архива сохраняет все правки и активность
  setLocalPairArchived([afterEdit, archBasement], false);
  const restored = getAllLocalManagedLicenses().find((r) => r.keyHash === pair.cipher.keyHash)!;
  assert.equal(restored.archived, false);
  assert.equal(restored.active, true);
  assert.equal(restored.cipherSnapshot?.cityCode, 'Г27');
});

test('Группы лицензий (Теплофизика и Экология на E), необязательные Telegram/телефон и отдельный экспорт TXT/XLSX', async () => {
  installMemoryLocalStorage();

  // 1. Нормализация контактов и автоопределение группы по ключу
  assert.equal(normalizeOptionalTelegram(''), '');
  assert.equal(normalizeOptionalTelegram('  '), '');
  assert.equal(normalizeOptionalTelegram('eco_user_26'), '@eco_user_26');
  assert.equal(normalizeOptionalTelegram('https://t.me/eco_link?start=1'), '@eco_link');
  assert.equal(normalizeOptionalPhone(''), '');
  assert.equal(normalizeOptionalPhone('  +375 (29) 123-45-67 '), '+375 (29) 123-45-67');

  assert.equal(detectLicenseCategoryFromKey('ECIPH-1234-5678-ABCD'), 'ecology');
  assert.equal(detectLicenseCategoryFromKey('EBASE-1234-5678-ABCD'), 'ecology');
  assert.equal(detectLicenseCategoryFromKey('CIPH-1234-5678-ABCD'), 'thermophysics');
  assert.equal(detectLicenseCategoryFromKey('BASE-1234-5678-ABCD'), 'thermophysics');
  assert.equal(detectLicenseCategoryFromKey('CUSTOM-KEY', 'ecology'), 'ecology');

  assert.ok(generateLicenseKey('cipher', 'ecology').startsWith('ECIPH-'));
  assert.ok(generateLicenseKey('basement', 'ecology').startsWith('EBASE-'));
  assert.ok(generateLicenseKey('cipher', 'thermophysics').startsWith('CIPH-'));
  assert.ok(generateLicenseKey('basement', 'thermophysics').startsWith('BASE-'));

  // 2. Создание пары Теплофизика БЕЗ контактов (необязательные поля пустые)
  const thermoPair = await createLocalLicensePair('Петров П. П.', 'гр. 11001122');
  assert.equal(thermoPair.cipher.category, 'thermophysics');
  assert.ok(thermoPair.cipher.keyCode.startsWith('CIPH-'));
  assert.ok(thermoPair.basement.keyCode.startsWith('BASE-'));
  assert.equal(thermoPair.cipher.telegram || '', '');
  assert.equal(thermoPair.cipher.phone || '', '');

  // 3. Создание пары Экология С контактами Telegram и телефоном
  const ecoPair = await createLocalLicensePair('Экологова А. С.', 'гр. 22003344', {
    category: 'ecology',
    telegram: 'eco_student',
    phone: '+375291234567',
  });
  assert.equal(ecoPair.cipher.category, 'ecology');
  assert.equal(ecoPair.basement.category, 'ecology');
  assert.ok(ecoPair.cipher.keyCode.startsWith('E'), 'Ключ экологии (шифр) должен начинаться на E');
  assert.ok(ecoPair.basement.keyCode.startsWith('E'), 'Ключ экологии (подвал) должен начинаться на E');
  assert.equal(ecoPair.cipher.telegram, '@eco_student');
  assert.equal(ecoPair.cipher.phone, '+375291234567');

  // 4. Экспорт в TXT и отдельный Excel (.xlsx) с 4 листами
  const req = createLocalChangeRequest({
    keyHash: ecoPair.cipher.keyHash,
    pairId: ecoPair.cipher.pairId,
    scope: 'cipher',
    requesterName: 'Экологова А. С.',
    requesterContact: '@eco_student',
    changes: [
      {
        fieldKey: 'cityCode',
        fieldLabel: 'Город строительства',
        currentValue: 'Г15 (Верхнедвинск)',
        requestedValue: 'Г1 (Минск)',
      },
    ],
    comment: 'Уточнение преподавателя',
  });

  const allRecords = getAllLocalManagedLicenses();
  const txt = buildLicensesTextExport(allRecords, [req]);
  assert.ok(txt.includes('ТЕПЛОФИЗИКА'));
  assert.ok(txt.includes('ЭКОЛОГИЯ'));
  assert.ok(txt.includes('Петров П. П.'));
  assert.ok(txt.includes('Экологова А. С.'));
  assert.ok(txt.includes('@eco_student'));
  assert.ok(txt.includes('+375291234567'));
  assert.ok(txt.includes(ecoPair.cipher.keyCode));
  assert.ok(txt.includes('Г1 (Минск)'));

  const xlsxBytes = await buildLicensesExcelBuffer(allRecords, [req]);
  assert.ok(xlsxBytes.byteLength > 5000);
  const wb = new ExcelJS.Workbook();
  const ab = xlsxBytes.buffer.slice(xlsxBytes.byteOffset, xlsxBytes.byteOffset + xlsxBytes.byteLength) as ArrayBuffer;
  await wb.xlsx.load(ab);
  const sheetNames = wb.worksheets.map((w) => w.name);
  assert.deepEqual(sheetNames, ['Все лицензии', 'Теплофизика', 'Экология', 'История изменений']);
  assert.ok(wb.getWorksheet('Экология')!.rowCount >= 2);
  assert.ok(wb.getWorksheet('История изменений')!.rowCount >= 2);
});

test('Запросы пользователей на изменение: авто-применение шифра/подвала, журнал и ссылки уведомлений', () => {
  installMemoryLocalStorage();

  // 1. Авто-применение к шифру (включая lookup Record для CITIES_DATA и BUILDING_TYPES)
  const cipherRes = applyChangeRequestToCipher(PDF_REFERENCE_CIPHER, [
    { fieldKey: 'cityCode', fieldLabel: 'Город', currentValue: 'Г15', requestedValue: 'Г1 (Минск)' },
    { fieldKey: 'buildingTypeId', fieldLabel: 'Тип здания', currentValue: 'Административное', requestedValue: 'Жилое' },
    { fieldKey: 'wallCode', fieldLabel: 'Стена', currentValue: 'С13', requestedValue: 'C5' },
    { fieldKey: 'floorsCount', fieldLabel: 'Этажность', currentValue: '3', requestedValue: '9' },
  ]);
  assert.equal(cipherRes.appliedCount, 4);
  assert.equal(cipherRes.manualLabels.length, 0);
  assert.equal(cipherRes.shouldUnlock, false);
  assert.equal(cipherRes.nextCipher.cityCode, 'Г1');
  assert.equal(cipherRes.nextCipher.buildingTypeId, 'residential');
  assert.equal(cipherRes.nextCipher.buildingType, 'Жилое');
  assert.equal(cipherRes.nextCipher.wallCode, 'С5');
  assert.equal(cipherRes.nextCipher.floorsCount, 9);

  // Снятие фиксации шифра
  const unlockRes = applyChangeRequestToCipher(PDF_REFERENCE_CIPHER, [
    { fieldKey: 'unlock_cipher', fieldLabel: 'Снять фиксацию', currentValue: 'Да', requestedValue: 'Снять' },
  ]);
  assert.equal(unlockRes.shouldUnlock, true);

  // 2. Авто-применение к подвалу
  const baseRes = applyChangeRequestToBasement(
    { basementPlan: { floorArea: 300, longSide: 20 } },
    [
      { fieldKey: 'basementPlan.floorArea', fieldLabel: 'Площадь Fпол', currentValue: '300', requestedValue: '425,5' },
      { fieldKey: 'basementPlan.longSide', fieldLabel: 'Длина L', currentValue: '20', requestedValue: '25.5' },
    ]
  );
  assert.equal(baseRes.appliedCount, 2);
  assert.equal(baseRes.nextOverrides.basementPlan?.floorArea, 425.5);
  assert.equal(baseRes.nextOverrides.basementPlan?.longSide, 25.5);

  // 3. CRUD локальной истории
  const created = createLocalChangeRequest({
    keyHash: 'a'.repeat(64),
    pairId: 'pair_test_1',
    scope: 'cipher',
    requesterName: 'Иванов И.',
    requesterContact: '@ivanov',
    changes: [{ fieldKey: 'wallCode', fieldLabel: 'Стена', currentValue: 'С1', requestedValue: 'С8' }],
  });
  assert.equal(created.status, 'pending');
  assert.equal(getLocalChangeRequests().length, 1);

  const resolved = resolveLocalChangeRequest(created.id, 'approved', {
    adminNote: 'Применено',
    appliedAutomatically: true,
  });
  assert.equal(resolved?.status, 'approved');
  assert.equal(resolved?.appliedAutomatically, true);
  assert.ok(resolved?.resolvedAt);

  // 4. Ссылки уведомлений (Telegram & Email)
  const tgUrl = buildAdminTelegramNotifyUrl(created, '@w_e_r_t_y_1');
  assert.ok(tgUrl.startsWith('https://t.me/w_e_r_t_y_1?text='));
  const mailUrl = buildAdminMailtoNotifyUrl(created, ADMIN_NOTIFICATION_EMAIL);
  assert.ok(mailUrl.startsWith(`mailto:${ADMIN_NOTIFICATION_EMAIL}?subject=`));

  deleteLocalChangeRequest(created.id);
  assert.equal(getLocalChangeRequests().length, 0);
});
