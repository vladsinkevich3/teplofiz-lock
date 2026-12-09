/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Отдельный экспорт реестра лицензий администратора в текстовый файл (.txt) и Excel (.xlsx).
 * Полностью независим от расчётного Excel-файла курсовой работы (excelExport.ts).
 */

import ExcelJS from 'exceljs';
import {
  LICENSE_CATEGORY_LABELS,
  LicenseCategory,
  ManagedLicenseRecord,
  detectLicenseCategoryFromKey,
} from '../logic/license';
import {
  CHANGE_REQUEST_STATUS_LABELS,
  LicenseChangeRequest,
} from '../logic/changeRequests';

export interface ExportLicensePairRow {
  pairId: string;
  category: LicenseCategory;
  categoryLabel: string;
  ownerName: string;
  telegram: string;
  phone: string;
  notes: string;
  isMaster: boolean;
  archived: boolean;
  isBuiltIn: boolean;
  active: boolean;
  cipherKey: string;
  cipherStatus: string;
  cipherPreview: string;
  basementKey: string;
  basementStatus: string;
  basementPreview: string;
  pendingRequestsCount: number;
  pendingRequestsSummary: string;
  totalRequestsCount: number;
  createdAt: string;
}

function fmtDateRu(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function todaySlug(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function describeSingleKeyStatus(rec?: ManagedLicenseRecord): string {
  if (!rec) return 'Нет ключа';
  if (!rec.active) return 'Отключён';
  if (rec.isMaster) return 'Мастер (без ограничений)';
  if (rec.locked) return 'Зафиксирован';
  if (rec.activated) return 'Активирован (черновик)';
  return 'Не активирован';
}

function summarizeChanges(req: LicenseChangeRequest): string {
  return req.changes
    .map((c) => `${c.fieldLabel}: ${c.currentValue ? `${c.currentValue} → ` : ''}${c.requestedValue}`)
    .join('; ');
}

export function groupLicensesForExport(
  records: ManagedLicenseRecord[],
  changeRequests: LicenseChangeRequest[] = []
): ExportLicensePairRow[] {
  const byPair = new Map<string, { cipher?: ManagedLicenseRecord; basement?: ManagedLicenseRecord }>();
  for (const r of records) {
    const entry = byPair.get(r.pairId) ?? {};
    if (r.scope === 'cipher') entry.cipher = r;
    else entry.basement = r;
    byPair.set(r.pairId, entry);
  }

  const reqsByPair = new Map<string, LicenseChangeRequest[]>();
  for (const req of changeRequests) {
    const arr = reqsByPair.get(req.pairId) ?? [];
    arr.push(req);
    reqsByPair.set(req.pairId, arr);
  }

  const rows: ExportLicensePairRow[] = [];
  for (const [pairId, pair] of byPair.entries()) {
    const main = pair.cipher ?? pair.basement;
    if (!main) continue;
    const category = detectLicenseCategoryFromKey(
      pair.cipher?.keyCode ?? pair.basement?.keyCode,
      pair.cipher?.category ?? pair.basement?.category
    );
    const pairReqs = reqsByPair.get(pairId) ?? [];
    const pendingReqs = pairReqs.filter((q) => q.status === 'pending');

    rows.push({
      pairId,
      category,
      categoryLabel: LICENSE_CATEGORY_LABELS[category],
      ownerName: main.ownerName || 'Без имени',
      telegram: pair.cipher?.telegram || pair.basement?.telegram || '',
      phone: pair.cipher?.phone || pair.basement?.phone || '',
      notes: pair.cipher?.notes || pair.basement?.notes || '',
      isMaster: Boolean(pair.cipher?.isMaster || pair.basement?.isMaster),
      archived: Boolean(pair.cipher?.archived || pair.basement?.archived),
      isBuiltIn: Boolean(pair.cipher?.isBuiltIn || pair.basement?.isBuiltIn),
      active: Boolean((pair.cipher ? pair.cipher.active : true) && (pair.basement ? pair.basement.active : true)),
      cipherKey: pair.cipher?.keyCode || '—',
      cipherStatus: describeSingleKeyStatus(pair.cipher),
      cipherPreview: pair.cipher?.rawCipherPreview || pair.cipher?.cipherSnapshot?.rawCipher || '',
      basementKey: pair.basement?.keyCode || '—',
      basementStatus: describeSingleKeyStatus(pair.basement),
      basementPreview: pair.basement?.rawCipherPreview || '',
      pendingRequestsCount: pendingReqs.length,
      pendingRequestsSummary: pendingReqs.map(summarizeChanges).join(' | '),
      totalRequestsCount: pairReqs.length,
      createdAt: fmtDateRu(main.createdAt),
    });
  }

  return rows.sort((a, b) => {
    if (a.category !== b.category) return a.category === 'thermophysics' ? -1 : 1;
    if (a.archived !== b.archived) return a.archived ? 1 : -1;
    if (a.isMaster !== b.isMaster) return a.isMaster ? -1 : 1;
    if (a.pendingRequestsCount !== b.pendingRequestsCount) return b.pendingRequestsCount - a.pendingRequestsCount;
    return a.ownerName.localeCompare(b.ownerName, 'ru');
  });
}

/**
 * Генерирует читаемый структурированный UTF-8 текстовый файл (.txt) со списком лицензий,
 * разбитым на 2 группы («Теплофизика» и «Экология — ключи на E»), и журналом изменений.
 */
export function buildLicensesTextExport(
  records: ManagedLicenseRecord[],
  changeRequests: LicenseChangeRequest[] = []
): string {
  const rows = groupLicensesForExport(records, changeRequests);
  const thermo = rows.filter((r) => r.category === 'thermophysics');
  const eco = rows.filter((r) => r.category === 'ecology');
  const pendingTotal = changeRequests.filter((r) => r.status === 'pending').length;

  const lines: string[] = [
    '================================================================================',
    '  РЕЕСТР ЛИЦЕНЗИЙ — ТЕПЛОФИЗИКА И ЭКОЛОГИЯ',
    `  Дата выгрузки: ${fmtDateRu(new Date().toISOString())}`,
    `  Всего пар: ${rows.length} (Теплофизика: ${thermo.length} | Экология: ${eco.length})`,
    `  В архиве: ${rows.filter((r) => r.archived).length} | Ожидающих запросов на изменение: ${pendingTotal}`,
    '================================================================================',
    '',
  ];

  const writeGroup = (title: string, items: ExportLicensePairRow[]) => {
    lines.push(`>>> ГРУППА: ${title} (${items.length})`);
    lines.push('--------------------------------------------------------------------------------');
    if (items.length === 0) {
      lines.push('  (лицензий в этой группе пока нет)');
      lines.push('');
      return;
    }
    items.forEach((row, idx) => {
      const flags: string[] = [];
      if (row.isMaster) flags.push('МАСТЕР');
      if (row.archived) flags.push('АРХИВ');
      if (!row.active) flags.push('ОТКЛЮЧЕНА');
      if (row.isBuiltIn) flags.push('ВСТРОЕННАЯ');
      if (row.pendingRequestsCount > 0) flags.push(`ЗАПРОСОВ: ${row.pendingRequestsCount}`);
      const flagStr = flags.length > 0 ? `  [${flags.join(' | ')}]` : '';

      lines.push(`${idx + 1}. ${row.ownerName}${flagStr}`);
      lines.push(`   Группа: ${row.categoryLabel} | Создана: ${row.createdAt} | ID пары: ${row.pairId}`);
      if (row.telegram || row.phone) {
        const contacts = [
          row.telegram ? `Telegram: ${row.telegram}` : null,
          row.phone ? `Телефон: ${row.phone}` : null,
        ].filter(Boolean);
        lines.push(`   Контакты: ${contacts.join(' | ')}`);
      }
      if (row.notes) {
        lines.push(`   Заметка: ${row.notes}`);
      }
      lines.push(
        `   Ключ «Шифр»:   ${row.cipherKey}  — ${row.cipherStatus}${row.cipherPreview ? ` (${row.cipherPreview})` : ''}`
      );
      lines.push(
        `   Ключ «Подвал»: ${row.basementKey}  — ${row.basementStatus}${row.basementPreview ? ` (${row.basementPreview})` : ''}`
      );
      if (row.pendingRequestsCount > 0) {
        lines.push(`   ! ОЖИДАЮЩИЕ ИЗМЕНЕНИЯ: ${row.pendingRequestsSummary}`);
      }
      lines.push('');
    });
  };

  writeGroup('ТЕПЛОФИЗИКА', thermo);
  writeGroup('ЭКОЛОГИЯ (ключи начинаются на E)', eco);

  if (changeRequests.length > 0) {
    lines.push(`>>> ЖУРНАЛ ЗАПРОСОВ И ИСТОРИЯ ИЗМЕНЕНИЙ (${changeRequests.length})`);
    lines.push('--------------------------------------------------------------------------------');
    const ownerByPair = new Map(rows.map((r) => [r.pairId, r.ownerName]));
    changeRequests.forEach((req, idx) => {
      const owner = ownerByPair.get(req.pairId) || req.requesterName || req.pairId;
      const scopeLabel = req.scope === 'basement' ? 'Подвал' : 'Шифр';
      lines.push(
        `${idx + 1}. [${CHANGE_REQUEST_STATUS_LABELS[req.status].toUpperCase()}] ${owner} (${scopeLabel}) — ${fmtDateRu(req.createdAt)}`
      );
      req.changes.forEach((c) => {
        lines.push(`   • ${c.fieldLabel}: ${c.currentValue ? `${c.currentValue} -> ` : ''}${c.requestedValue}`);
      });
      if (req.comment) lines.push(`   Комментарий: ${req.comment}`);
      if (req.adminNote) lines.push(`   Ответ админа: ${req.adminNote}`);
      if (req.resolvedAt) {
        lines.push(
          `   Обработано: ${fmtDateRu(req.resolvedAt)}${req.appliedAutomatically ? ' (применено автоматически)' : ''}`
        );
      }
      lines.push('');
    });
  }

  return lines.join('\r\n');
}

function populateLicenseSheet(
  ws: ExcelJS.Worksheet,
  rows: ExportLicensePairRow[],
  headerFillArgb: string
) {
  ws.columns = [
    { header: '№', key: 'num', width: 5 },
    { header: 'Группа', key: 'categoryLabel', width: 15 },
    { header: 'Владелец (ФИО)', key: 'ownerName', width: 28 },
    { header: 'Telegram', key: 'telegram', width: 18 },
    { header: 'Телефон', key: 'phone', width: 18 },
    { header: 'Статус пары', key: 'pairFlags', width: 20 },
    { header: 'Ключ «Шифр»', key: 'cipherKey', width: 24 },
    { header: 'Состояние «Шифр»', key: 'cipherStatus', width: 20 },
    { header: 'Зафиксированный шифр', key: 'cipherPreview', width: 32 },
    { header: 'Ключ «Подвал»', key: 'basementKey', width: 24 },
    { header: 'Состояние «Подвал»', key: 'basementStatus', width: 20 },
    { header: 'Параметры подвала', key: 'basementPreview', width: 28 },
    { header: 'Ожидающие запросы', key: 'pendingRequestsSummary', width: 36 },
    { header: 'Заметка', key: 'notes', width: 24 },
    { header: 'Дата создания', key: 'createdAt', width: 18 },
  ];

  ws.views = [{ state: 'frozen', ySplit: 1 }];
  ws.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, rows.length + 1), column: 15 },
  };

  const headerRow = ws.getRow(1);
  headerRow.height = 28;
  headerRow.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: headerFillArgb } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      bottom: { style: 'medium', color: { argb: 'FF0F172A' } },
      left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
      right: { style: 'thin', color: { argb: 'FFCBD5E1' } },
    };
  });

  rows.forEach((r, idx) => {
    const flags: string[] = [];
    if (r.isMaster) flags.push('МАСТЕР');
    if (r.archived) flags.push('Архив');
    if (!r.active) flags.push('Отключена');
    if (r.pendingRequestsCount > 0) flags.push(`Запросов: ${r.pendingRequestsCount}`);
    if (flags.length === 0) flags.push('Активна');

    const row = ws.addRow({
      num: idx + 1,
      categoryLabel: r.categoryLabel,
      ownerName: r.ownerName,
      telegram: r.telegram || '—',
      phone: r.phone || '—',
      pairFlags: flags.join(' · '),
      cipherKey: r.cipherKey,
      cipherStatus: r.cipherStatus,
      cipherPreview: r.cipherPreview || '—',
      basementKey: r.basementKey,
      basementStatus: r.basementStatus,
      basementPreview: r.basementPreview || '—',
      pendingRequestsSummary: r.pendingRequestsSummary || '—',
      notes: r.notes || '—',
      createdAt: r.createdAt,
    });

    const fillArgb =
      r.pendingRequestsCount > 0
        ? 'FFFEF3C7'
        : r.isMaster
          ? 'FFFFFBEB'
          : !r.active
            ? 'FFFEE2E2'
            : r.archived
              ? 'FFF1F5F9'
              : r.category === 'ecology'
                ? 'FFECFDF5'
                : idx % 2 === 1
                  ? 'FFF8FAFC'
                  : 'FFFFFFFF';

    row.eachCell((cell, colNumber) => {
      cell.font = {
        name: colNumber === 7 || colNumber === 10 ? 'Consolas' : 'Calibri',
        size: 10,
        bold: colNumber === 3 || (colNumber === 6 && (r.isMaster || r.pendingRequestsCount > 0)),
        color: {
          argb:
            colNumber === 13 && r.pendingRequestsCount > 0
              ? 'FF92400E'
              : !r.active
                ? 'FF991B1B'
                : 'FF0F172A',
        },
      };
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
      cell.alignment = {
        vertical: 'middle',
        horizontal: colNumber === 1 || colNumber === 2 ? 'center' : 'left',
        wrapText: true,
      };
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
  });
}

/**
 * Генерирует отдельный Excel-файл (.xlsx) реестра лицензий с 4 листами:
 * 1) «Все лицензии»  2) «Теплофизика»  3) «Экология»  4) «История изменений»
 */
export async function buildLicensesExcelBuffer(
  records: ManagedLicenseRecord[],
  changeRequests: LicenseChangeRequest[] = []
): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Теплофизика-Калькулятор (Панель администратора)';
  wb.created = new Date();

  const rows = groupLicensesForExport(records, changeRequests);
  const thermoRows = rows.filter((r) => r.category === 'thermophysics');
  const ecoRows = rows.filter((r) => r.category === 'ecology');

  const wsAll = wb.addWorksheet('Все лицензии');
  populateLicenseSheet(wsAll, rows, 'FF1E293B');

  const wsThermo = wb.addWorksheet('Теплофизика');
  populateLicenseSheet(wsThermo, thermoRows, 'FF1D4ED8');

  const wsEco = wb.addWorksheet('Экология');
  populateLicenseSheet(wsEco, ecoRows, 'FF047857');

  const wsHistory = wb.addWorksheet('История изменений');
  wsHistory.columns = [
    { header: '№', key: 'num', width: 5 },
    { header: 'Дата запроса', key: 'createdAt', width: 18 },
    { header: 'Статус', key: 'status', width: 14 },
    { header: 'Группа', key: 'category', width: 15 },
    { header: 'Владелец', key: 'owner', width: 26 },
    { header: 'Область', key: 'scope', width: 12 },
    { header: 'Контакт заявителя', key: 'contact', width: 20 },
    { header: 'Параметр', key: 'fieldLabel', width: 28 },
    { header: 'Было', key: 'currentValue', width: 24 },
    { header: 'Стало (запрос)', key: 'requestedValue', width: 26 },
    { header: 'Комментарий', key: 'comment', width: 28 },
    { header: 'Ответ админа', key: 'adminNote', width: 26 },
    { header: 'Автоприменение', key: 'auto', width: 15 },
    { header: 'Обработано', key: 'resolvedAt', width: 18 },
  ];
  wsHistory.views = [{ state: 'frozen', ySplit: 1 }];

  const hHeader = wsHistory.getRow(1);
  hHeader.height = 26;
  hHeader.eachCell((cell) => {
    cell.font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF92400E' } };
    cell.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  });

  const pairMeta = new Map(rows.map((r) => [r.pairId, r]));
  let hIdx = 1;
  for (const req of changeRequests) {
    const meta = pairMeta.get(req.pairId);
    const items = req.changes.length > 0 ? req.changes : [{ fieldKey: '', fieldLabel: '—', currentValue: '', requestedValue: '—' }];
    for (const ch of items) {
      const r = wsHistory.addRow({
        num: hIdx++,
        createdAt: fmtDateRu(req.createdAt),
        status: CHANGE_REQUEST_STATUS_LABELS[req.status],
        category: meta?.categoryLabel ?? '—',
        owner: meta?.ownerName || req.requesterName || req.pairId,
        scope: req.scope === 'basement' ? 'Подвал' : 'Шифр',
        contact: req.requesterContact || meta?.telegram || meta?.phone || '—',
        fieldLabel: ch.fieldLabel,
        currentValue: ch.currentValue || '—',
        requestedValue: ch.requestedValue,
        comment: req.comment || '—',
        adminNote: req.adminNote || '—',
        auto: req.appliedAutomatically ? 'Да' : 'Нет',
        resolvedAt: fmtDateRu(req.resolvedAt),
      });
      const fillArgb =
        req.status === 'pending'
          ? 'FFFEF3C7'
          : req.status === 'approved'
            ? 'FFECFDF5'
            : 'FFFEE2E2';
      r.eachCell((cell, col) => {
        cell.font = { name: 'Calibri', size: 10, bold: col === 3 || col === 10 };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fillArgb } };
        cell.alignment = { vertical: 'middle', horizontal: col === 1 || col === 3 ? 'center' : 'left', wrapText: true };
        cell.border = {
          top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
          right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        };
      });
    }
  }

  wsHistory.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: Math.max(1, hIdx), column: 14 },
  };

  const arrayBuffer = await wb.xlsx.writeBuffer();
  return new Uint8Array(arrayBuffer as ArrayBuffer);
}

function triggerDownloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function downloadLicensesText(
  records: ManagedLicenseRecord[],
  changeRequests: LicenseChangeRequest[] = []
): string {
  const text = buildLicensesTextExport(records, changeRequests);
  const filename = `licenses_list_${todaySlug()}.txt`;
  const blob = new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' });
  triggerDownloadBlob(blob, filename);
  return filename;
}

export async function downloadLicensesExcel(
  records: ManagedLicenseRecord[],
  changeRequests: LicenseChangeRequest[] = []
): Promise<string> {
  const bytes = await buildLicensesExcelBuffer(records, changeRequests);
  const filename = `licenses_registry_${todaySlug()}.xlsx`;
  const blob = new Blob(
    [bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
    { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }
  );
  triggerDownloadBlob(blob, filename);
  return filename;
}
