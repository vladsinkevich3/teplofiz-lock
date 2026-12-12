/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 * Облачный реестр лицензий на базе Firebase Firestore (синхронизация между устройствами и пользователями)
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  setDoc,
  updateDoc,
  writeBatch,
  serverTimestamp,
  increment,
  limit,
  query,
  Timestamp,
} from 'firebase/firestore';
import {
  db,
  auth,
  isSignedInAdmin,
  OperationType,
  handleFirestoreError,
  isPermissionOrOfflineError,
} from '../firebase';
import type { DecodedCipher, CalculationOverrides } from './decodeCipher';
import {
  LicenseScope,
  LicenseCategory,
  CreateLicensePairOptions,
  ActivationResult,
  ManagedLicenseRecord,
  SCOPES_INFO,
  BUILT_IN_KEYS,
  VALID_HASHES,
  hashLicenseKey,
  generateLicenseKey,
  generatePairId,
  detectLicenseCategoryFromKey,
  normalizeOptionalTelegram,
  normalizeOptionalPhone,
  activateLicense as activateLicenseLocal,
  getActiveLicenseSession,
  saveActiveLicenseSession,
  saveKeySnapshot,
  getSavedKeySnapshot,
  clearSavedKeySnapshot,
  clearCalculationLock,
  clearLicense,
  lockCalculation,
  stripUndefinedDeep,
  dispatchLicenseChangeEvent,
} from './license';
import {
  ChangeRequestItem,
  ChangeRequestStatus,
  CreateChangeRequestInput,
  LicenseChangeRequest,
  generateChangeRequestId,
  sanitizeChangeItems,
} from './changeRequests';


// CENTRAL_STRICT_ACCESS_HELPER_V1
function hasCentralGranularAccess(
  data: Record<string, unknown>,
  scope: string
): { allowed: boolean; isMasterForApp: boolean } {
  const targetApp = 'thermophysics';
  const masterApps = Array.isArray(data.masterApps) ? (data.masterApps as string[]) : null;
  const isMasterForApp = masterApps
    ? masterApps.includes(targetApp)
    : Boolean(data.isMaster);

  if (isMasterForApp) {
    return { allowed: true, isMasterForApp: true };
  }

  const calcs =
    data.enabledCalculations && typeof data.enabledCalculations === 'object'
      ? (data.enabledCalculations as Record<string, unknown>)
      : null;
  if (calcs) {
    const wantedCalc = scope === 'basement' ? 'thermophysics_2' : 'thermophysics_1';
    if (wantedCalc in calcs) {
      return { allowed: Boolean(calcs[wantedCalc]), isMasterForApp: false };
    }
    if ('thermophysics_1' in calcs || 'thermophysics_2' in calcs) {
      return {
        allowed: Boolean(calcs['thermophysics_1'] || calcs['thermophysics_2']),
        isMasterForApp: false,
      };
    }
  }

  const mods =
    data.allowedModules && typeof data.allowedModules === 'object' && !Array.isArray(data.allowedModules)
      ? (data.allowedModules as Record<string, unknown>)
      : null;
  if (mods) {
    const wantedMod = scope === 'basement' ? 'calc_2' : 'calc_1';
    if (wantedMod in mods) {
      return { allowed: Boolean(mods[wantedMod]), isMasterForApp: false };
    }
  }

  return {
    allowed: data.scope === scope,
    isMasterForApp: false,
  };
}

// CENTRAL_CLOUDFLARE_CLIENT_V1
interface CentralHubJsonConfig {
  provider?: string;
  workerUrl?: string;
  hybridLegacySupport?: boolean;
}

const CENTRAL_HUB_CONFIG_GLOB = import.meta.glob<{ default?: CentralHubJsonConfig }>(
  ['../central-hub-config.json', '../../central-hub-config.json', '/central-hub-config.json'],
  { eager: true }
);

const KNOWN_LEGACY_KEY_HASHES = new Set<string>([
  'a85f04f1a20ae6e8158bcbb4e0e66416025ed594c36f93f13dcd9afcaca8ac64', '112863d63d6329df7371829b3e7a4124a3bff1150d2262518021a6cc84fe6153', '4ca58add106d5624fd35f406a8089ec3270edc670a63e32bb0a5fb8504f9ac0e', '107183db1be81fc5adf4e5cab5fb8de63d0f6988021eef3a4ef7975ca9a66bd2', '78ac77a7893b9085eeffb7aa193ca086c6a73e40a45157d021200ae9353ecea9', 'b40c1eb7605c5d0a94f2e691c7c51d62f5872c4ec06d1fd99969f140574a22a4', 'f4857b37a8ea8fe02522d8849d99d59a05ed979aa67be2c3759d3e46d33b9364', '2dde03b66fef166308bf3ab5bc20bfc3ee030ec70454876eb7fe02074cf1e296',
]);

export function getCentralCloudflareConfig(): { workerUrl: string; hybridLegacySupport: boolean } {
  let cfg: CentralHubJsonConfig | null = null;
  for (const key of Object.keys(CENTRAL_HUB_CONFIG_GLOB)) {
    const mod = CENTRAL_HUB_CONFIG_GLOB[key];
    const candidate =
      mod && typeof mod === 'object'
        ? mod.default ?? (mod as unknown as CentralHubJsonConfig)
        : null;
    if (
      candidate &&
      typeof candidate === 'object' &&
      ('workerUrl' in candidate || 'provider' in candidate)
    ) {
      cfg = candidate;
      break;
    }
  }
  const rawUrl =
    (typeof cfg?.workerUrl === 'string' && cfg.workerUrl.trim()
      ? cfg.workerUrl.trim().replace(/\/+$/, '')
      : '') ||
    (typeof import.meta !== 'undefined' &&
    typeof (import.meta as any).env?.VITE_CLOUDFLARE_WORKER_URL === 'string' &&
    (import.meta as any).env.VITE_CLOUDFLARE_WORKER_URL.trim()
      ? (import.meta as any).env.VITE_CLOUDFLARE_WORKER_URL.trim().replace(/\/+$/, '')
      : '') ||
    'https://license-core-api.vladsinkevich4.workers.dev';
  const hybridLegacySupport =
    typeof cfg?.hybridLegacySupport === 'boolean'
      ? cfg.hybridLegacySupport
      : true;
  return { workerUrl: rawUrl, hybridLegacySupport };
}

// Сессия администратора ЕЦУЛ (Cloudflare D1) в рамках текущей вкладки браузера
const CF_ADMIN_TOKEN_STORAGE_KEY = 'cf_hub_admin_token_v1';
let _cfAdminToken: string | null = (() => {
  try {
    if (typeof window !== 'undefined') {
      const urlObj = new URL(window.location.href);
      const qToken = urlObj.searchParams.get('adminToken');
      if (qToken) {
        sessionStorage.setItem(CF_ADMIN_TOKEN_STORAGE_KEY, qToken);
        urlObj.searchParams.delete('adminToken');
        try {
          window.history.replaceState(null, '', urlObj.toString());
        } catch {
          // ignore history errors
        }
        return qToken;
      }
    }
    return typeof sessionStorage !== 'undefined'
      ? sessionStorage.getItem(CF_ADMIN_TOKEN_STORAGE_KEY)
      : null;
  } catch {
    return null;
  }
})();
const _cfAdminListeners = new Set<(signedIn: boolean) => void>();
const _cfAdminDataListeners = new Set<() => void>();

export function isCloudflareAdminSignedIn(): boolean {
  return Boolean(_cfAdminToken);
}

export function getCloudflareAdminToken(): string | null {
  return _cfAdminToken;
}

export function storeCloudflareAdminToken(token: string): void {
  const clean = token.trim();
  _cfAdminToken = clean || null;
  try {
    if (typeof sessionStorage !== 'undefined') {
      if (clean) sessionStorage.setItem(CF_ADMIN_TOKEN_STORAGE_KEY, clean);
      else sessionStorage.removeItem(CF_ADMIN_TOKEN_STORAGE_KEY);
    }
  } catch {
    // ignore
  }
  _cfAdminListeners.forEach((fn) => {
    try {
      fn(Boolean(_cfAdminToken));
    } catch {
      // ignore
    }
  });
  if (clean) notifyCloudflareAdminDataRefresh();
}

export function subscribeCloudflareAdminSession(cb: (signedIn: boolean) => void): () => void {
  _cfAdminListeners.add(cb);
  cb(isCloudflareAdminSignedIn());
  return () => {
    _cfAdminListeners.delete(cb);
  };
}

export function subscribeCloudflareAdminDataChanges(cb: () => void): () => void {
  _cfAdminDataListeners.add(cb);
  const onDomRefresh = () => cb();
  if (typeof window !== 'undefined') {
    window.addEventListener('cf_hub_admin_data_refresh', onDomRefresh);
  }
  return () => {
    _cfAdminDataListeners.delete(cb);
    if (typeof window !== 'undefined') {
      window.removeEventListener('cf_hub_admin_data_refresh', onDomRefresh);
    }
  };
}

export function notifyCloudflareAdminDataRefresh(): void {
  _cfAdminDataListeners.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignore
    }
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cf_hub_admin_data_refresh'));
  }
}

export function notifyCloudflareLicenseUpdated(keyHash?: string): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('cf_hub_license_updated', { detail: { keyHash } }));
  }
}

export function subscribeCloudflareLicenseUpdated(
  keyHash: string | null | undefined,
  cb: () => void
): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const customEv = ev as CustomEvent<{ keyHash?: string }>;
    if (!keyHash || !customEv.detail?.keyHash || customEv.detail.keyHash === keyHash) {
      cb();
    }
  };
  window.addEventListener('cf_hub_license_updated', handler);
  return () => window.removeEventListener('cf_hub_license_updated', handler);
}

export async function loginCentralCloudflareAdmin(
  password: string
): Promise<{ success: boolean; message?: string }> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) return { success: false, message: 'Cloudflare Worker URL не настроен.' };
  try {
    const res = await fetch(`${workerUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ password }),
    });
    if (!res.ok) {
      const err = (await res.json().catch(() => ({}))) as { error?: string };
      return { success: false, message: err?.error || `Ошибка входа (HTTP ${res.status})` };
    }
    const data = (await res.json()) as { token?: string };
    if (data?.token) {
      storeCloudflareAdminToken(data.token);
      return { success: true };
    }
    return { success: false, message: 'Токен администратора не получен.' };
  } catch (e) {
    return {
      success: false,
      message:
        e instanceof Error && !e.message.includes('Failed to fetch')
          ? e.message
          : 'Ошибка сети при подключении к серверу ЕЦУЛ (Cloudflare Worker).',
    };
  }
}

export function logoutCentralCloudflareAdmin(): void {
  storeCloudflareAdminToken('');
}

export async function cfAdminRequest<T>(path: string, init?: RequestInit): Promise<T> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) throw new Error('Cloudflare Worker URL не настроен.');
  if (!_cfAdminToken) throw new Error('ADMIN_CF_AUTH_REQUIRED: Требуется вход администратора ЕЦУЛ.');
  const headers = new Headers(init?.headers);
  headers.set('Authorization', `Bearer ${_cfAdminToken}`);
  if (!headers.has('Accept')) headers.set('Accept', 'application/json');
  if (init?.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  let res: Response;
  try {
    res = await fetch(`${workerUrl}${path}`, {
      cache: 'no-store',
      ...init,
      headers,
    });
  } catch {
    throw new Error('Ошибка сети при подключении к серверу ЕЦУЛ (Cloudflare Worker).');
  }
  if (res.status === 401) {
    logoutCentralCloudflareAdmin();
    throw new Error('ADMIN_CF_AUTH_REQUIRED: Сессия администратора ЕЦУЛ истекла. Введите пароль снова.');
  }
  if (!res.ok) {
    const errData = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(errData?.error || `HTTP ${res.status}: Ошибка операции ЕЦУЛ`);
  }
  return res.json() as Promise<T>;
}

export function buildManagedLicenseFromCloudflare(
  raw: Record<string, unknown>,
  fallbackAppId = 'thermophysics'
): any {
  const keyHash = String(raw.keyHash || raw.key_hash || '');
  const masterApps = Array.isArray(raw.masterApps) ? raw.masterApps : [];
  const enabledCalculations =
    raw.enabledCalculations && typeof raw.enabledCalculations === 'object'
      ? raw.enabledCalculations
      : {};
  const scopeRaw = raw.scope === 'basement' ? 'basement' : 'cipher';
  const subjectRaw =
    typeof raw.subject === 'string' && raw.subject
      ? raw.subject
      : fallbackAppId === 'ecology'
      ? 'ecology'
      : fallbackAppId === 'tgu'
      ? 'tgu'
      : 'teplofiz';
  return {
    keyHash,
    keyCode: String(raw.keyCode || raw.key_code || `${keyHash.slice(0, 12).toUpperCase()}...`),
    ownerName: String(raw.ownerName || raw.owner_name || 'Пользователь'),
    telegram: typeof raw.telegram === 'string' ? raw.telegram : '',
    phone: typeof raw.phone === 'string' ? raw.phone : '',
    scope: scopeRaw,
    subject: subjectRaw,
    pairId: String(raw.pairId || raw.pair_id || keyHash.slice(0, 12)),
    active: raw.active !== false && raw.active !== 0,
    activated: Boolean(raw.activated),
    activatedAt: raw.activatedAt ?? raw.activated_at ?? null,
    locked: Boolean(raw.locked),
    lockedAt: raw.lockedAt ?? raw.locked_at ?? null,
    rawCipherPreview: String(raw.rawCipherPreview || raw.raw_cipher_preview || ''),
    cipherSnapshot: raw.cipherSnapshot ?? raw.cipher_snapshot ?? null,
    basementOverrides: raw.basementOverrides ?? raw.basement_overrides ?? null,
    notes: typeof raw.notes === 'string' ? raw.notes : '',
    isBuiltIn: Boolean(raw.isBuiltIn ?? raw.is_built_in),
    archived: Boolean(raw.archived),
    isMaster: Boolean(raw.isMaster) || masterApps.length > 0,
    masterApps,
    enabledCalculations,
    autoApproveChangeRequests: Boolean(
      raw.autoApproveChangeRequests ?? raw.auto_approve_change_requests
    ),
    lastAppId:
      typeof (raw.lastAppId ?? raw.last_app_id) === 'string'
        ? String(raw.lastAppId ?? raw.last_app_id)
        : null,
    adminRevision: Number(raw.adminRevision ?? raw.admin_revision ?? 0),
    auditLog: Array.isArray(raw.auditLog) ? raw.auditLog : [],
    createdAt: raw.createdAt ?? raw.created_at ?? null,
    updatedAt: raw.updatedAt ?? raw.updated_at ?? null,
    source: 'cloud',
  };
}

export function buildClientChangeRequestFromCloudflare(raw: Record<string, unknown>): any {
  const statusRaw = String(raw.status || 'pending');
  const changesArr = Array.isArray(raw.requestedChanges)
    ? raw.requestedChanges
    : Array.isArray(raw.changes)
    ? raw.changes
    : [];
  const mappedChanges = changesArr.map((c: any) => ({
    fieldKey: String(c?.fieldKey || 'custom'),
    fieldLabel: String(c?.fieldLabel || 'Параметр'),
    currentValue: String(c?.currentValue || ''),
    requestedValue: String(c?.targetValue ?? c?.requestedValue ?? ''),
    targetValue: String(c?.targetValue ?? c?.requestedValue ?? ''),
    isCustomProposal: Boolean(c?.isCustomProposal || c?.fieldKey === 'custom'),
  }));
  return {
    id: String(raw.id || ''),
    appId: String(raw.appId || raw.app_id || 'thermophysics'),
    scope: raw.scope === 'basement' ? 'basement' : 'cipher',
    pairId: raw.pairId ?? raw.pair_id ?? null,
    keyHash: raw.keyHash ?? raw.key_hash ?? null,
    keyPreview: raw.keyPreview ?? raw.key_preview ?? null,
    requesterName: String(raw.requesterName || raw.requester_name || 'Пользователь'),
    requesterContact: String(
      raw.requesterContact ||
        [raw.telegram, raw.phone].filter(Boolean).join(' · ') ||
        ''
    ),
    telegram: String(raw.telegram || ''),
    phone: String(raw.phone || ''),
    comment: String(raw.message || raw.comment || ''),
    message: String(raw.message || raw.comment || ''),
    requestedCalculations: Array.isArray(raw.requestedCalculations) ? raw.requestedCalculations : [],
    requestedChanges: mappedChanges,
    changes: mappedChanges,
    status: statusRaw,
    autoApproved: Boolean(raw.autoApproved),
    adminComment: typeof raw.adminNote === 'string' ? raw.adminNote : String(raw.adminComment || ''),
    adminNote: typeof raw.adminNote === 'string' ? raw.adminNote : String(raw.adminComment || ''),
    resolvedBy: raw.reviewedBy ?? raw.resolvedBy ?? undefined,
    reviewedBy: raw.reviewedBy ?? raw.resolvedBy ?? undefined,
    resolvedAt: raw.reviewedAt ?? raw.resolvedAt ?? null,
    reviewedAt: raw.reviewedAt ?? raw.resolvedAt ?? null,
    createdAt: raw.createdAt ?? raw.created_at ?? new Date().toISOString(),
    source: 'cloud',
  };
}

// Административные функции для работы с D1 напрямую из клиентских приложений
export async function fetchAdminCloudflareLicenses(): Promise<{ licenses: any[]; masterKeys: any }> {
  return cfAdminRequest<{ licenses: any[]; masterKeys: any }>('/api/admin/licenses');
}

export async function postAdminCloudflareCreateLicense(payload: any): Promise<any> {
  const res = await cfAdminRequest('/api/admin/licenses', { method: 'POST', body: JSON.stringify(payload) });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function postAdminCloudflareImportLicenses(licenses: any[]): Promise<any> {
  const res = await cfAdminRequest('/api/admin/licenses/import', { method: 'POST', body: JSON.stringify({ licenses }) });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function postAdminCloudflareBulkActive(hashes: string[], active: boolean): Promise<any> {
  const res = await cfAdminRequest('/api/admin/licenses/bulk-active', {
    method: 'POST',
    body: JSON.stringify({ keyHashes: hashes, hashes, active }),
  });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function postAdminCloudflareBulkArchive(hashes: string[], archived: boolean): Promise<any> {
  const res = await cfAdminRequest('/api/admin/licenses/bulk-archive', {
    method: 'POST',
    body: JSON.stringify({ keyHashes: hashes, hashes, archived }),
  });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function postAdminCloudflareBulkDelete(hashes: string[]): Promise<any> {
  const res = await cfAdminRequest('/api/admin/licenses/bulk-delete', {
    method: 'POST',
    body: JSON.stringify({ keyHashes: hashes, hashes }),
  });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function patchAdminCloudflareLicense(keyHash: string, payload: any): Promise<any> {
  const res = await cfAdminRequest(`/api/admin/licenses/${encodeURIComponent(keyHash)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
  notifyCloudflareAdminDataRefresh();
  notifyCloudflareLicenseUpdated(keyHash);
  return res;
}

export async function postAdminCloudflareSetMasters(appId: string, hashes: string[]): Promise<any> {
  const res = await cfAdminRequest('/api/admin/masters', { method: 'POST', body: JSON.stringify({ appId, hashes }) });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function fetchAdminCloudflareChangeRequests(): Promise<any[]> {
  const data = await cfAdminRequest<{ requests?: any[]; changeRequests?: any[] }>('/api/admin/change-requests');
  return data.requests ?? data.changeRequests ?? [];
}

export async function patchAdminCloudflareChangeRequest(
  id: string,
  status: string,
  adminNote?: string,
  applyChanges = false
): Promise<any> {
  const mappedStatus = status === 'resolved' ? 'approved' : status;
  const res = await cfAdminRequest(`/api/admin/change-requests/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: mappedStatus, adminNote, applyChanges }),
  });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function deleteAdminCloudflareChangeRequest(id: string): Promise<any> {
  const res = await cfAdminRequest(`/api/admin/change-requests/${encodeURIComponent(id)}`, { method: 'DELETE' });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function fetchAdminCloudflareChangeLogs(): Promise<any[]> {
  const data = await cfAdminRequest<{ logs?: any[] }>('/api/admin/change-logs');
  return data.logs || [];
}

export async function postAdminCloudflareManualChangeLog(payload: any): Promise<any> {
  const res = await cfAdminRequest('/api/admin/change-logs', { method: 'POST', body: JSON.stringify(payload) });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function deleteAdminCloudflareChangeLog(id: string): Promise<any> {
  const res = await cfAdminRequest(`/api/admin/change-logs/${encodeURIComponent(id)}`, { method: 'DELETE' });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function putAdminCloudflareCreatorContact(contact: any): Promise<any> {
  const res = await cfAdminRequest('/api/admin/settings/creator_contact', {
    method: 'PUT',
    body: JSON.stringify({ value: contact }),
  });
  notifyCloudflareAdminDataRefresh();
  return res;
}

export async function fetchPublicCloudflareCreatorContact(): Promise<any | null> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) return null;
  try {
    const res = await fetch(`${workerUrl}/api/settings/public`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = (await res.json()) as { creatorContact?: any; creator_contact?: any };
    return data?.creatorContact ?? data?.creator_contact ?? null;
  } catch {
    return null;
  }
}

async function fetchCloudflareLicenseDoc(keyHash: string): Promise<{
  configured: boolean;
  exists: boolean;
  license: Record<string, unknown> | null;
}> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) {
    return { configured: false, exists: false, license: null };
  }
  let res: Response;
  try {
    res = await fetch(`${workerUrl}/api/licenses/${encodeURIComponent(keyHash)}`, {
      method: 'GET',
      cache: 'no-store',
      headers: { Accept: 'application/json' },
    });
  } catch {
    throw new Error('Ошибка сети при обращении к ЕЦУЛ (Cloudflare Worker).');
  }
  if (res.status === 404) {
    return { configured: true, exists: false, license: null };
  }
  if (!res.ok) {
    throw new Error(`Cloudflare Worker HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    exists?: boolean;
    license?: Record<string, unknown> | null;
  };
  return {
    configured: true,
    exists: Boolean(data?.exists && data?.license),
    license: data?.license ?? null,
  };
}

async function postCloudflareClientUpdate(
  keyHash: string,
  payload: Record<string, unknown>
): Promise<boolean> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) return false;
  try {
    const res = await fetch(
      `${workerUrl}/api/licenses/${encodeURIComponent(keyHash)}/client-update`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(payload),
      }
    );
    if (res.ok) {
      notifyCloudflareLicenseUpdated(keyHash);
    }
    return res.ok;
  } catch {
    return false;
  }
}

async function postCloudflareChangeRequest(
  payload: Record<string, unknown>
): Promise<{
  configured: boolean;
  ok: boolean;
  id?: string;
  status?: string;
  autoApproved?: boolean;
  adminNote?: string;
}> {
  const { workerUrl } = getCentralCloudflareConfig();
  if (!workerUrl) return { configured: false, ok: false };
  let res: Response;
  try {
    res = await fetch(`${workerUrl}/api/change-requests`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
  } catch {
    return { configured: true, ok: false };
  }
  if (!res.ok) {
    return { configured: true, ok: false };
  }
  const data = (await res.json()) as {
    id?: string;
    status?: string;
    autoApproved?: boolean;
    adminNote?: string;
  };
  return {
    configured: true,
    ok: true,
    id: data.id,
    status: data.status,
    autoApproved: Boolean(data.autoApproved),
    adminNote: data.adminNote,
  };
}
// END_CENTRAL_CLOUDFLARE_CLIENT_V1

const LICENSES_COL = 'licenses';
const ADMIN_LICENSES_COL = 'admin_licenses';
const CHANGE_REQUESTS_COL = 'change_requests';

interface CloudLicenseStateDoc {
  keyHash: string;
  scope: LicenseScope;
  pairId: string;
  active: boolean;
  activated: boolean;
  activatedAt?: Timestamp | null;
  locked: boolean;
  lockedAt?: Timestamp | null;
  rawCipherPreview?: string;
  cipherSnapshot?: DecodedCipher | null;
  basementOverrides?: Partial<CalculationOverrides> | null;
  isMaster?: boolean;
  masterApps?: string[];
  enabledCalculations?: Record<string, boolean>;
  allowedModules?: Record<string, boolean>;
  category?: LicenseCategory;
  adminRevision: number;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

interface CloudAdminLicenseMetaDoc {
  keyHash: string;
  keyCode: string;
  ownerName: string;
  scope: LicenseScope;
  pairId: string;
  active: boolean;
  notes?: string;
  telegram?: string;
  phone?: string;
  category?: LicenseCategory;
  isBuiltIn?: boolean;
  archived?: boolean;
  isMaster?: boolean;
  createdBy: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

interface CloudChangeRequestDoc {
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
  resolvedAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

function tsToIso(val?: Timestamp | null): string | null {
  if (!val) return null;
  if (typeof (val as Timestamp).toDate === 'function') {
    return (val as Timestamp).toDate().toISOString();
  }
  return null;
}

export interface RemoteLicenseUpdatePayload {
  scope: LicenseScope;
  keyHash: string;
  active: boolean;
  locked: boolean;
  isMaster?: boolean;
  adminRevision: number;
  rawCipherPreview?: string;
  cipherSnapshot?: DecodedCipher | null;
  basementOverrides?: Partial<CalculationOverrides> | null;
}

/**
 * Активация ключа с приоритетной проверкой в Firebase Firestore.
 * - Отклоняет отключенные администратором ключи (active === false).
 * - При повторной активации восстанавливает ранее зафиксированный шифр / параметры подвала.
 * - Применяет параметры, отредактированные администратором.
 * - При отсутствии документа в облаке проверяет встроенные и локальные ключи.
 */
export async function activateLicenseWithCloud(
  scope: LicenseScope,
  rawKey: string
): Promise<ActivationResult> {
  const trimmed = rawKey.trim();
  if (!trimmed) {
    return { success: false, message: 'Пожалуйста, введите ключ активации.' };
  }

  const keyHash = await hashLicenseKey(trimmed);
  // CENTRAL_CF_ACTIVATE_PROBE_V1: проверка ключа в Едином Центре (Cloudflare Workers + D1)
  const _cfCfg = getCentralCloudflareConfig();
  let _cfSnap: { exists: () => boolean; data: () => CloudLicenseStateDoc } | null = null;
  let _cfOnline = false;
  let _cfError: string | null = null;
  if (_cfCfg.workerUrl) {
    try {
      const _cfRes = await fetchCloudflareLicenseDoc(keyHash);
      if (_cfRes.configured) {
        if (_cfRes.exists && _cfRes.license) {
          _cfOnline = true;
          _cfSnap = {
            exists: () => true,
            data: () => _cfRes.license as unknown as CloudLicenseStateDoc,
          };
        } else {
          if (_cfCfg.hybridLegacySupport) {
            const _legacyAttempt = await activateLicenseLocal(scope, trimmed);
            if (_legacyAttempt.success) return _legacyAttempt;
          }
          return {
            success: false,
            message: 'Ключ не найден в Едином Центре Лицензий (Cloudflare D1). Проверьте правильность ввода.',
          };
        }
      }
    } catch (cfErr) {
      _cfError = cfErr instanceof Error ? cfErr.message : 'Ошибка сети';
      console.warn('[Cloudflare D1] Ошибка сети при проверке ключа:', cfErr);
    }
  }
  // END_CENTRAL_CF_ACTIVATE_PROBE_V1

  if (db && /^[a-f0-9]{64}$/.test(keyHash)) {
    const docPath = `${LICENSES_COL}/${keyHash}`;
    try {
      const snap = _cfSnap ?? (db ? await getDoc(doc(db, LICENSES_COL, keyHash)) : { exists: () => false, data: () => ({} as CloudLicenseStateDoc) });
      if (!snap.exists()) {
        if (getCentralCloudflareConfig().hybridLegacySupport) {
          const legacyRes = await activateLicenseLocal(scope, trimmed);
          if (legacyRes.success) return legacyRes;
        }
        return {
          success: false,
          message: 'Ключ не найден в Едином Центре Лицензий. Проверьте правильность ввода.',
        };
      }
      if (snap.exists()) {
        const data = snap.data() as CloudLicenseStateDoc;
        const centralAccess = hasCentralGranularAccess(data as unknown as Record<string, unknown>, scope);
        const isKeyMaster = centralAccess.isMasterForApp;
        if (data.active === false) {
          return {
            success: false,
            disabled: true,
            message: 'Эта лицензия отключена администратором. Обратитесь к администратору.',
          };
        }
        if (!centralAccess.allowed) {
          return {
            success: false,
            message: 'Для этого ключа не открыт доступ к выбранному расчёту в Едином Центре Лицензий.',
          };
        }

        // Отмечаем первую активацию в Firestore
        if (!data.activated) {
          try {
            if (_cfOnline) {
          await postCloudflareClientUpdate(keyHash, { activated: true });
        } else if (db) {
          if (_cfOnline) {
        await postCloudflareClientUpdate(keyHash, { activated: true, lastAppId: 'thermophysics' });
      } else if (db) {
        await updateDoc(doc(db, LICENSES_COL, keyHash), {
              activated: true,
              activatedAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
      }
        }
          } catch (updErr) {
            console.warn('Не удалось отметить activated в Firestore:', updErr);
          }
        }

        if (isKeyMaster) {
          const targetScope: LicenseScope = scope;
          clearCalculationLock('cipher');
          clearCalculationLock('basement');
          // CENTRAL_MASTER_BOTH_SCOPES_V1: мастер открывает обе области приложения
          saveActiveLicenseSession('cipher', keyHash, {
            isCloud: true,
            pairId: data.pairId,
            adminRevision: data.adminRevision ?? 0,
            isMaster: true,
          });
          saveActiveLicenseSession('basement', keyHash, {
            isCloud: true,
            pairId: data.pairId,
            adminRevision: data.adminRevision ?? 0,
            isMaster: true,
          });
          return {
            success: true,
            keyHash,
            activatedScope: targetScope,
            isCloud: true,
            restored: false,
            locked: false,
            isMaster: true,
            adminRevision: data.adminRevision ?? 0,
            message:
              'Мастер-лицензия активирована! Открыт полный доступ к шифру, подвалу, слоям, Word и Excel без ограничений и фиксации.',
          };
        }

        const localVault = getSavedKeySnapshot<unknown>(keyHash);
        const cloudSnap =
          scope === 'cipher' ? data.cipherSnapshot ?? null : data.basementOverrides ?? null;

        // Если в облаке уже зафиксирован расчёт — ВСЕГДА восстанавливаем его (запрещаем ввод нового шифра)
        if (data.locked && cloudSnap) {
          saveActiveLicenseSession(scope, keyHash, {
            isCloud: true,
            pairId: data.pairId,
            adminRevision: data.adminRevision ?? 0,
            isMaster: false,
          });
          lockCalculation(scope, cloudSnap, data.rawCipherPreview);
          return {
            success: true,
            keyHash,
            activatedScope: scope,
            isCloud: true,
            restored: true,
            locked: true,
            isMaster: false,
            adminRevision: data.adminRevision ?? 0,
            cipherSnapshot: scope === 'cipher' ? (cloudSnap as DecodedCipher) : undefined,
            basementOverrides:
              scope === 'basement' ? (cloudSnap as Partial<CalculationOverrides>) : undefined,
            message:
              scope === 'cipher'
                ? 'Ключ активирован! Восстановлен ранее зафиксированный шифр расчёта.'
                : 'Ключ подвала активирован! Восстановлены ранее зафиксированные параметры подвала.',
          };
        }

        // Если администратор явно снял фиксацию (adminRevision > 0 && !data.locked) — очищаем локальную блокировку
        if (data.adminRevision > 0 && !data.locked) {
          clearSavedKeySnapshot(keyHash);
          clearCalculationLock(scope);
        } else if (!data.locked && localVault?.locked && localVault.snapshot) {
          // Если ранее было зафиксировано оффлайн в этом браузере — восстанавливаем и синхронизируем в облако
          saveActiveLicenseSession(scope, keyHash, {
            isCloud: true,
            pairId: data.pairId,
            adminRevision: data.adminRevision ?? 0,
            isMaster: false,
          });
          lockCalculation(scope, localVault.snapshot, localVault.rawCipherPreview);
          void syncLockToCloud(scope, localVault.snapshot, localVault.rawCipherPreview || '', true);
          return {
            success: true,
            keyHash,
            activatedScope: scope,
            isCloud: true,
            restored: true,
            locked: true,
            isMaster: false,
            adminRevision: data.adminRevision ?? 0,
            cipherSnapshot:
              scope === 'cipher' ? (localVault.snapshot as DecodedCipher) : undefined,
            basementOverrides:
              scope === 'basement'
                ? (localVault.snapshot as Partial<CalculationOverrides>)
                : undefined,
            message:
              scope === 'cipher'
                ? 'Ключ повторно активирован! Восстановлен ранее зафиксированный шифр.'
                : 'Ключ подвала повторно активирован! Восстановлены ранее зафиксированные параметры.',
          };
        } else {
          clearCalculationLock(scope);
        }

        saveActiveLicenseSession(scope, keyHash, {
          isCloud: true,
          pairId: data.pairId,
          adminRevision: data.adminRevision ?? 0,
          isMaster: false,
        });
        // CENTRAL_SIBLING_SYNC_V1: единый ключ (UNI-...) может открывать сразу оба расчёта
        const siblingScope: LicenseScope = scope === 'cipher' ? 'basement' : 'cipher';
        const siblingAccess = hasCentralGranularAccess(
          data as unknown as Record<string, unknown>,
          siblingScope
        );
        if (siblingAccess.allowed) {
          saveActiveLicenseSession(siblingScope, keyHash, {
            isCloud: true,
            adminRevision: data.adminRevision ?? 0,
            isMaster: siblingAccess.isMasterForApp,
          });
          const siblingSnap =
            siblingScope === 'cipher' ? data.cipherSnapshot ?? null : data.basementOverrides ?? null;
          if (data.locked && !siblingAccess.isMasterForApp) {
            lockCalculation(siblingScope, (siblingSnap ?? {}) as any, data.rawCipherPreview);
          }
        }


        return {
          success: true,
          keyHash,
          activatedScope: scope,
          isCloud: true,
          restored: Boolean(cloudSnap),
          locked: false,
          isMaster: false,
          adminRevision: data.adminRevision ?? 0,
          cipherSnapshot: scope === 'cipher' ? (cloudSnap as DecodedCipher | null) : undefined,
          basementOverrides:
            scope === 'basement' ? (cloudSnap as Partial<CalculationOverrides> | null) : undefined,
          message: `Ключ успешно активирован! Доступ к разделу «${SCOPES_INFO[scope].title}» открыт.`,
        };
      }
    } catch (err) {
      const { isOffline } = isPermissionOrOfflineError(err);
      if (_cfCfg.workerUrl && !_cfSnap) {
        return {
          success: false,
          message: _cfError ? `Не удалось связаться с ЕЦУЛ: ${_cfError}` : 'Ключ не найден в Едином Центре Лицензий. Проверьте правильность ввода.',
        };
      }
      if (isOffline) {
        // Оффлайн: разрешаем встроенные или уже известные локальные ключи
        if (getSavedKeySnapshot(keyHash)) {
          return activateLicenseLocal(scope, trimmed);
        }
        return {
          success: false,
          message: 'Нет соединения с облаком Firebase для проверки ключа. Проверьте интернет и повторите.',
        };
      }
      console.warn(`Firestore get (${docPath}) fallback to local:`, err);
    }
  }

  // HYBRID_LEGACY_FALLBACK: проверяем старые/встроенные ключи
  return activateLicenseLocal(scope, trimmed);
}

// Дебаунс-таймеры для тюнинга разрешённых параметров (экономия квоты записи Firestore)
const syncTimers: Partial<Record<LicenseScope, number>> = {};

/**
 * Синхронизация зафиксированного расчёта или разрешённых правок (δут, пароизоляция, длины контуров) в Firestore
 */
export async function syncLockToCloud<T>(
  scope: LicenseScope,
  snapshot: T,
  rawCipherPreview: string,
  isInitialLock: boolean
): Promise<void> {
  const session = getActiveLicenseSession(scope);
  if (!session || session.isMaster || !/^[a-f0-9]{64}$/.test(session.keyHash)) return;

  const keyHash = session.keyHash;
  const cleanSnapshot = stripUndefinedDeep(snapshot);
  const safePreview = (rawCipherPreview || '').slice(0, 200);

  const performWrite = async () => {
    if (!db) return;
    const ref = doc(db, LICENSES_COL, keyHash);
    try {
      const existingSnap = await getDoc(ref);
      if (!existingSnap.exists()) return;
      const existingData = existingSnap.data() as CloudLicenseStateDoc;
      if (!existingData.active || hasCentralGranularAccess(existingData as unknown as Record<string, unknown>, scope).isMasterForApp) return;

      if (!existingData.locked) {
        const basePayload: Record<string, unknown> = {
          locked: true,
          lockedAt: serverTimestamp(),
          rawCipherPreview: safePreview,
          updatedAt: serverTimestamp(),
          ...(scope === 'cipher'
            ? { cipherSnapshot: cleanSnapshot }
            : { basementOverrides: cleanSnapshot }),
        };
        if (!existingData.activated) {
          basePayload.activated = true;
          basePayload.activatedAt = serverTimestamp();
        }
        await updateDoc(ref, basePayload);
      } else {
        // Уже зафиксирован — отправляем только разрешённое обновление снимка (правила Firestore проверят неизменность ядра)
        await updateDoc(ref, {
          ...(scope === 'cipher'
            ? { cipherSnapshot: cleanSnapshot }
            : { basementOverrides: cleanSnapshot }),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.warn(`Не удалось синхронизировать ${scope} в Firestore:`, err);
    }
  };

  if (isInitialLock || typeof window === 'undefined') {
    if (typeof window !== 'undefined' && syncTimers[scope]) {
      window.clearTimeout(syncTimers[scope]);
      delete syncTimers[scope];
    }
    await performWrite();
    return;
  }

  // Для последующих подборов δут / пароизоляции / длин труб — дебаунс 1.5 сек
  if (syncTimers[scope]) {
    window.clearTimeout(syncTimers[scope]);
  }
  syncTimers[scope] = window.setTimeout(() => {
    delete syncTimers[scope];
    void performWrite();
  }, 1500);
}

/**
 * Real-time подписка на активную лицензию пользователя:
 * - мгновенное отключение при active: false от администратора
 * - мгновенное применение новых параметров при правке администратором (adminRevision)
 */
export function subscribeToActiveLicenseCloud(
  scope: LicenseScope,
  keyHash: string | null,
  callbacks: {
    onRevoked: () => void;
    onRemoteUpdate: (payload: RemoteLicenseUpdatePayload, isAdminPush: boolean) => void;
  }
): () => void {
  // CENTRAL_CF_SUB_POLL_V1: периодическая сверка активной лицензии с Cloudflare D1
  let _cfDisposed = false;
  let _cfTimer: ReturnType<typeof setInterval> | null = null;
  let _cfUnsubLocalUpdate: (() => void) | null = null;
  let _lastCfRevision = -1;
  const _pollCloudflare = async () => {
    if (_cfDisposed || typeof keyHash !== 'string' || !keyHash) return;
    const _cfg = getCentralCloudflareConfig();
    if (!_cfg.workerUrl) return;
    try {
      const cfRes = await fetchCloudflareLicenseDoc(keyHash);
      if (_cfDisposed || !cfRes.configured) return;
      if (!cfRes.exists || !cfRes.license) {
        const allowLegacyKeep = _cfg.hybridLegacySupport && KNOWN_LEGACY_KEY_HASHES.has(keyHash);
        if (!allowLegacyKeep) {
          clearLicense(scope);
          callbacks.onRevoked();
        }
        return;
      }
      const cfData = cfRes.license;
      if (cfData.active === false) {
        clearLicense(scope);
        callbacks.onRevoked();
        return;
      }
      const cfAccess = hasCentralGranularAccess(cfData, scope);
      if (!cfAccess.allowed) {
        clearLicense(scope);
        callbacks.onRevoked();
        return;
      }
      const rev = typeof cfData.adminRevision === 'number' ? cfData.adminRevision : 0;
      const localSess = typeof getLicenseSession === 'function' ? getLicenseSession(scope) : null;
      const localRev = typeof localSess?.adminRevision === 'number' ? localSess.adminRevision : -1;
      const hasNewRevision = (_lastCfRevision !== -1 && rev !== _lastCfRevision) || (localRev !== -1 && rev > localRev);
      if (hasNewRevision) {
        if (typeof saveActiveLicenseSession === 'function') {
          saveActiveLicenseSession(scope, keyHash, {
            isCloud: true,
            adminRevision: rev,
            isMaster: cfAccess.isMasterForApp,
          });
        }
        if (cfData.locked && !cfAccess.isMasterForApp) {
          const nextSnap = (scope === 'cipher' ? cfData.cipherSnapshot : cfData.basementOverrides) ?? {};
          lockCalculation(scope, nextSnap as any, typeof cfData.rawCipherPreview === 'string' ? cfData.rawCipherPreview : undefined);
        } else if (cfData.locked === false) {
          clearCalculationLock(scope);
        }
        const shaped = {
          ...cfData,
          isMaster: cfAccess.isMasterForApp,
          isAdminPush: true,
        };
        if (typeof (callbacks as { onRemoteUpdate?: (d: unknown, p?: boolean) => void }).onRemoteUpdate === 'function') {
          (callbacks as { onRemoteUpdate: (d: unknown, p?: boolean) => void }).onRemoteUpdate(shaped, true);
        } else if (typeof dispatchLicenseChangeEvent === 'function') {
          dispatchLicenseChangeEvent();
        }
      }
      _lastCfRevision = rev;
    } catch {
      // network error: retry next tick
    }
  };
  if (typeof window !== 'undefined' && getCentralCloudflareConfig().workerUrl) {
    void _pollCloudflare();
    _cfTimer = setInterval(() => void _pollCloudflare(), 25000);
    window.addEventListener('focus', _pollCloudflare);
    _cfUnsubLocalUpdate = subscribeCloudflareLicenseUpdated(keyHash, () => {
      void _pollCloudflare();
    });
  }
  // END_CENTRAL_CF_SUB_POLL_V1
  if (!db || !keyHash || !/^[a-f0-9]{64}$/.test(keyHash)) {
    return () => {};
  }

  let lastAdminRevision: number | null = getActiveLicenseSession(scope)?.adminRevision ?? null;
  let lastLockedState: boolean | null = null;
  let lastMasterState: boolean | null = Boolean(getActiveLicenseSession(scope)?.isMaster);
  let isFirstSnapshot = true;

  const ref = doc(db, LICENSES_COL, keyHash);
  const unsubscribe = onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        if (!snap.metadata?.fromCache) {
          clearLicense(scope);
          callbacks.onRevoked();
        }
        return;
      }
      const data = snap.data() as CloudLicenseStateDoc;

      if (data.active === false) {
        clearLicense(scope);
        callbacks.onRevoked();
        return;
      }
      const centralCheck = hasCentralGranularAccess(data as unknown as Record<string, unknown>, scope);
      if (!centralCheck.allowed) {
        clearLicense(scope);
        callbacks.onRevoked();
        return;
      }

      const incomingRev = typeof data.adminRevision === 'number' ? data.adminRevision : 0;
      const incomingMaster = centralCheck.isMasterForApp;
      const revChanged = lastAdminRevision !== null && incomingRev > lastAdminRevision;
      const lockChanged = lastLockedState !== null && data.locked !== lastLockedState;
      const masterChanged = lastMasterState !== null && incomingMaster !== lastMasterState;

      // При первом снимке после загрузки страницы — тоже применяем облачный снимок, если adminRevision/isMaster изменились
      const shouldApply =
        revChanged ||
        lockChanged ||
        masterChanged ||
        (isFirstSnapshot &&
          !incomingMaster &&
          ((lastAdminRevision !== null && incomingRev > lastAdminRevision) ||
            (data.locked && (data.cipherSnapshot || data.basementOverrides))));

      isFirstSnapshot = false;
      lastAdminRevision = incomingRev;
      lastLockedState = data.locked;
      lastMasterState = incomingMaster;

      if (shouldApply) {
        const currentSession = getActiveLicenseSession(scope);
        if (currentSession && currentSession.keyHash === keyHash) {
          saveActiveLicenseSession(scope, keyHash, {
            isCloud: true,
            pairId: data.pairId,
            adminRevision: incomingRev,
            isMaster: incomingMaster,
          });
        }
        const snapPayload =
          scope === 'cipher' ? data.cipherSnapshot ?? null : data.basementOverrides ?? null;
        if (incomingMaster) {
          clearCalculationLock('cipher');
          clearCalculationLock('basement');
        } else if (data.locked && snapPayload) {
          saveKeySnapshot(keyHash, scope, snapPayload, {
            locked: true,
            lockedAt: tsToIso(data.lockedAt),
            rawCipherPreview: data.rawCipherPreview,
          });
        } else if (!data.locked && (revChanged || lockChanged)) {
          clearSavedKeySnapshot(keyHash);
          clearCalculationLock(scope);
        }

        callbacks.onRemoteUpdate(
          {
            scope,
            keyHash,
            active: data.active,
            locked: incomingMaster ? false : data.locked,
            isMaster: incomingMaster,
            adminRevision: incomingRev,
            rawCipherPreview: data.rawCipherPreview,
            cipherSnapshot: data.cipherSnapshot ?? null,
            basementOverrides: data.basementOverrides ?? null,
          },
          revChanged || lockChanged || masterChanged
        );
      }
    },
    (error) => {
      console.warn(`onSnapshot(${LICENSES_COL}/${keyHash}) error:`, error.message);
    }
  );

  return unsubscribe;
}

// ============================================================================
// АДМИНИСТРАТОРСКИЕ ОПЕРАЦИИ (требуется Google-вход vladsinkevich3@gmail.com)
// ============================================================================

function requireCloudAdminUid(): string {
  if (!db || !auth) {
    throw new Error('Firebase не инициализирован.');
  }
  const user = auth.currentUser;
  if (!isSignedInAdmin(user) || !user) {
    throw new Error('Для облачного управления лицензиями выполните вход администратора через Google.');
  }
  return user.uid;
}

function mergeAdminAndStateDocs(
  metaMap: Map<string, CloudAdminLicenseMetaDoc>,
  stateMap: Map<string, CloudLicenseStateDoc>
): ManagedLicenseRecord[] {
  const allHashes = new Set<string>([...metaMap.keys(), ...stateMap.keys()]);
  const list: ManagedLicenseRecord[] = [];

  for (const keyHash of allHashes) {
    const meta = metaMap.get(keyHash);
    const state = stateMap.get(keyHash);
    const builtIn = BUILT_IN_KEYS.find((b) => b.hash === keyHash);
    const scope: LicenseScope = meta?.scope ?? state?.scope ?? builtIn?.scope ?? 'cipher';

    const keyCode = meta?.keyCode ?? builtIn?.code ?? `${keyHash.slice(0, 12).toUpperCase()}...`;
    list.push({
      keyHash,
      keyCode,
      ownerName: meta?.ownerName ?? builtIn?.ownerName ?? 'Неизвестный пользователь',
      scope,
      pairId: meta?.pairId ?? state?.pairId ?? builtIn?.pairId ?? keyHash.slice(0, 12),
      active: state ? state.active : meta?.active ?? true,
      activated: state?.activated ?? false,
      activatedAt: tsToIso(state?.activatedAt),
      locked: state?.locked ?? false,
      lockedAt: tsToIso(state?.lockedAt),
      rawCipherPreview: state?.rawCipherPreview ?? '',
      cipherSnapshot: state?.cipherSnapshot ?? null,
      basementOverrides: state?.basementOverrides ?? null,
      notes: meta?.notes ?? '',
      telegram: meta?.telegram ?? '',
      phone: meta?.phone ?? '',
      category: detectLicenseCategoryFromKey(keyCode, meta?.category ?? state?.category),
      isBuiltIn: meta?.isBuiltIn ?? Boolean(builtIn),
      archived: Boolean(meta?.archived),
      isMaster: Boolean(state?.isMaster ?? meta?.isMaster),
      adminRevision: state?.adminRevision ?? 0,
      createdAt: tsToIso(meta?.createdAt ?? state?.createdAt),
      updatedAt: tsToIso(state?.updatedAt ?? meta?.updatedAt),
      source: 'cloud',
    });
  }

  return list.sort((a, b) => {
    const ta = a.createdAt ? Date.parse(a.createdAt) : 0;
    const tb = b.createdAt ? Date.parse(b.createdAt) : 0;
    return tb - ta;
  });
}

export function subscribeAdminCloudLicenses(
  onData: (records: ManagedLicenseRecord[]) => void,
  onError: (err: Error) => void
): () => void {
  // CENTRAL_CF_ADMIN_SUB_LICENSES_V2
  if (getCentralCloudflareConfig().workerUrl) {
    if (!isCloudflareAdminSignedIn()) {
      if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
        onError(new Error('ADMIN_CF_AUTH_REQUIRED: Подключитесь к ЕЦУЛ с паролем администратора.'));
        return () => {};
      }
    } else {
      let disposed = false;
      const loadFromCf = async () => {
        if (disposed || !isCloudflareAdminSignedIn()) return;
        try {
          const res = await fetchAdminCloudflareLicenses();
          if (disposed) return;
          const rows = Array.isArray(res?.licenses) ? res.licenses : [];
          onData(rows.map((r: any) => buildManagedLicenseFromCloudflare(r, 'thermophysics')));
        } catch (err) {
          if (!disposed) onError(err instanceof Error ? err : new Error(String(err)));
        }
      };
      void loadFromCf();
      const timer = typeof window !== 'undefined' ? window.setInterval(() => void loadFromCf(), 20000) : 0;
      const unsubRefresh = subscribeCloudflareAdminDataChanges(() => void loadFromCf());
      return () => {
        disposed = true;
        if (timer && typeof window !== 'undefined') window.clearInterval(timer);
        unsubRefresh();
      };
    }
  }
  // END_CENTRAL_CF_ADMIN_SUB_LICENSES_V2
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
    return () => {};
  }

  const metaMap = new Map<string, CloudAdminLicenseMetaDoc>();
  const stateMap = new Map<string, CloudLicenseStateDoc>();
  let metaLoaded = false;
  let stateLoaded = false;

  const emit = () => {
    if (metaLoaded || stateLoaded) {
      onData(mergeAdminAndStateDocs(metaMap, stateMap));
    }
  };

  const unsubMeta = onSnapshot(
    query(collection(db, ADMIN_LICENSES_COL), limit(200)),
    (snap) => {
      metaMap.clear();
      snap.forEach((d) => metaMap.set(d.id, d.data() as CloudAdminLicenseMetaDoc));
      metaLoaded = true;
      emit();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, ADMIN_LICENSES_COL);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );

  const unsubState = onSnapshot(
    query(collection(db, LICENSES_COL), limit(200)),
    (snap) => {
      stateMap.clear();
      snap.forEach((d) => stateMap.set(d.id, d.data() as CloudLicenseStateDoc));
      stateLoaded = true;
      emit();
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, LICENSES_COL);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );

  return () => {
    unsubMeta();
    unsubState();
  };
}

export async function createLicensePairCloud(
  ownerName: string,
  notes = '',
  options: CreateLicensePairOptions = {}
): Promise<{
 cipherCode: string; basementCode: string; pairId: string; category: LicenseCategory }> {
  // CENTRAL_CF_ADMIN_CREATE_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    const payload = typeof ownerName === 'object' && ownerName !== null
      ? { subject: 'teplofiz', ...ownerName }
      : { ownerName: String(ownerName || 'Пользователь'), scope: notes, notes: options, subject: 'teplofiz' };
    const res = await postAdminCloudflareCreateLicense(payload);
    return ({
      ...res,
      cipherCode: res?.keyCode,
      basementCode: res?.keyCode,
      keyCode: res?.keyCode,
      keyHash: res?.keyHash,
      pairId: res?.pairId,
    }) as any;
  }
  // END_CENTRAL_CF_ADMIN_CREATE_V2
  const uid = requireCloudAdminUid();
  if (!db) throw new Error('Firestore не инициализирован.');

  const cleanName = ownerName.trim().slice(0, 120);
  if (!cleanName) throw new Error('Укажите имя пользователя.');
  const cleanNotes = notes.trim().slice(0, 300);
  const cleanTelegram = normalizeOptionalTelegram(options.telegram);
  const cleanPhone = normalizeOptionalPhone(options.phone);
  const category: LicenseCategory = options.category === 'ecology' ? 'ecology' : 'thermophysics';

  const pairId = generatePairId();
  const cipherCode = generateLicenseKey('cipher', category);
  const basementCode = generateLicenseKey('basement', category);
  const [cipherHash, basementHash] = await Promise.all([
    hashLicenseKey(cipherCode),
    hashLicenseKey(basementCode),
  ]);

  const batch = writeBatch(db);
  const now = serverTimestamp();

  const items: Array<{ scope: LicenseScope; code: string; hash: string }> = [
    { scope: 'cipher', code: cipherCode, hash: cipherHash },
    { scope: 'basement', code: basementCode, hash: basementHash },
  ];

  for (const item of items) {
    // PII (ownerName, notes, telegram, phone) хранится СТРОГО ТОЛЬКО в /admin_licenses
    const metaPayload: Record<string, unknown> = {
      keyHash: item.hash,
      keyCode: item.code,
      ownerName: cleanName,
      scope: item.scope,
      pairId,
      active: true,
      category,
      isBuiltIn: false,
      createdBy: uid,
      createdAt: now,
      updatedAt: now,
    };
    if (cleanNotes) metaPayload.notes = cleanNotes;
    if (cleanTelegram) metaPayload.telegram = cleanTelegram;
    if (cleanPhone) metaPayload.phone = cleanPhone;

    const statePayload: Record<string, unknown> = {
      keyHash: item.hash,
      scope: item.scope,
      pairId,
      active: true,
      activated: false,
      locked: false,
      category,
      rawCipherPreview: '',
      adminRevision: 0,
      createdBy: uid,
      createdAt: now,
      updatedAt: now,
    };

    batch.set(doc(db, ADMIN_LICENSES_COL, item.hash), metaPayload);
    batch.set(doc(db, LICENSES_COL, item.hash), statePayload);
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${ADMIN_LICENSES_COL}/${cipherHash}`);
  }

  return { cipherCode, basementCode, pairId, category };
}

/**
 * Явный разовый импорт 10 встроенных ключей в Firestore (по кнопке админа)
 */
export async function seedBuiltInLicensesCloud(): Promise<number> {
  const uid = requireCloudAdminUid();
  if (!db) throw new Error('Firestore не инициализирован.');

  const existingSnap = await getDocs(query(collection(db, LICENSES_COL), limit(200)));
  const existingIds = new Set(existingSnap.docs.map((d) => d.id));

  const batch = writeBatch(db);
  const now = serverTimestamp();
  let added = 0;

  for (const b of BUILT_IN_KEYS) {
    if (existingIds.has(b.hash)) continue;
    added++;
    batch.set(doc(db, ADMIN_LICENSES_COL, b.hash), {
      keyHash: b.hash,
      keyCode: b.code,
      ownerName: b.ownerName,
      scope: b.scope,
      pairId: b.pairId,
      active: true,
      isBuiltIn: true,
      createdBy: uid,
      createdAt: now,
      updatedAt: now,
    });
    batch.set(doc(db, LICENSES_COL, b.hash), {
      keyHash: b.hash,
      scope: b.scope,
      pairId: b.pairId,
      active: true,
      activated: false,
      locked: false,
      rawCipherPreview: '',
      adminRevision: 0,
      createdBy: uid,
      createdAt: now,
      updatedAt: now,
    });
  }

  if (added > 0) {
    try {
      await batch.commit();
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, ADMIN_LICENSES_COL);
    }
  }
  return added;
}

export async function setLicensesActiveCloud(
  keyHashes: string[],
  active: boolean
): Promise<void> {
  // CENTRAL_CF_ADMIN_ACTIVE_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    if (Array.isArray(keyHashes) && keyHashes.length > 0) await postAdminCloudflareBulkActive(keyHashes, Boolean(active));
    return;
  }
  // END_CENTRAL_CF_ADMIN_ACTIVE_V2
  requireCloudAdminUid();
  if (!db || keyHashes.length === 0) return;

  const batch = writeBatch(db);
  const now = serverTimestamp();
  for (const keyHash of keyHashes) {
    batch.update(doc(db, ADMIN_LICENSES_COL, keyHash), {
      active,
      updatedAt: now,
    });
    batch.update(doc(db, LICENSES_COL, keyHash), {
      active,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${keyHashes[0]}`);
  }
  dispatchLicenseChangeEvent();
}

/**
 * Перемещение лицензий в архив или возврат из архива (НЕ отключает ключи, меняет только admin_licenses).
 */
export async function setLicensesArchivedCloud(
  keyHashes: string[],
  archived: boolean
): Promise<void> {
  // CENTRAL_CF_ADMIN_ARCHIVE_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    if (Array.isArray(keyHashes) && keyHashes.length > 0) await postAdminCloudflareBulkArchive(keyHashes, Boolean(archived));
    return;
  }
  // END_CENTRAL_CF_ADMIN_ARCHIVE_V2
  requireCloudAdminUid();
  if (!db || keyHashes.length === 0) return;

  const batch = writeBatch(db);
  const now = serverTimestamp();
  for (const keyHash of keyHashes) {
    batch.update(doc(db, ADMIN_LICENSES_COL, keyHash), {
      archived,
      updatedAt: now,
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ADMIN_LICENSES_COL}/${keyHashes[0]}`);
  }
}

/**
 * Назначение или снятие мастер-лицензии в Firestore (синхронизируется на всех устройствах).
 */
export async function setMasterPairCloud(
  allRecords: ManagedLicenseRecord[],
  targetPairId: string | null
): Promise<void> {
  // CENTRAL_CF_ADMIN_MASTER_PAIR_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    await patchAdminCloudflareLicense(allRecords, {
      isMaster: Boolean(targetPairId),
      masterApps: targetPairId ? ['thermophysics'] : [],
    });
    return;
  }
  // END_CENTRAL_CF_ADMIN_MASTER_PAIR_V2
  requireCloudAdminUid();
  if (!db) return;

  const toClear = allRecords.filter((r) => r.isMaster && r.pairId !== targetPairId);
  const toSet = targetPairId
    ? allRecords.filter((r) => r.pairId === targetPairId && !r.isMaster)
    : [];

  if (toClear.length === 0 && toSet.length === 0) return;

  const batch = writeBatch(db);
  const now = serverTimestamp();

  for (const r of toClear) {
    batch.update(doc(db, ADMIN_LICENSES_COL, r.keyHash), {
      isMaster: false,
      updatedAt: now,
    });
    batch.update(doc(db, LICENSES_COL, r.keyHash), {
      isMaster: false,
      adminRevision: increment(1),
      updatedAt: now,
    });
  }

  for (const r of toSet) {
    batch.update(doc(db, ADMIN_LICENSES_COL, r.keyHash), {
      isMaster: true,
      updatedAt: now,
    });
    batch.update(doc(db, LICENSES_COL, r.keyHash), {
      isMaster: true,
      adminRevision: increment(1),
      updatedAt: now,
    });
  }

  const firstHash = (toSet[0] ?? toClear[0]).keyHash;
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${firstHash}`);
  }

  // Немедленно обновляем активную облачную сессию в текущем браузере, если она затронута
  const clearedSet = new Set(toClear.map((r) => r.keyHash));
  const setSet = new Set(toSet.map((r) => r.keyHash));
  for (const scope of ['cipher', 'basement'] as const) {
    const ses = getActiveLicenseSession(scope);
    if (!ses) continue;
    if (setSet.has(ses.keyHash)) {
      clearCalculationLock('cipher');
      clearCalculationLock('basement');
      saveActiveLicenseSession(scope, ses.keyHash, {
        isCloud: true,
        adminRevision: (ses.adminRevision ?? 0) + 1,
        isMaster: true,
      });
    } else if (clearedSet.has(ses.keyHash)) {
      saveActiveLicenseSession(scope, ses.keyHash, {
        isCloud: true,
        adminRevision: (ses.adminRevision ?? 0) + 1,
        isMaster: false,
      });
    }
  }

  dispatchLicenseChangeEvent();
}

export async function updateLicenseOwnerCloud(
  keyHash: string,
  ownerName: string,
  notes?: string,
  extra?: { telegram?: string; phone?: string; category?: LicenseCategory }
): Promise<void> {
  // CENTRAL_CF_ADMIN_META_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    const obj = typeof ownerName === 'object' && ownerName !== null ? ownerName : { ownerName: ownerName };
    await patchAdminCloudflareLicense(keyHash, obj);
    return;
  }
  // END_CENTRAL_CF_ADMIN_META_V2
  requireCloudAdminUid();
  if (!db) return;

  const cleanName = ownerName.trim().slice(0, 120);
  if (!cleanName) throw new Error('Имя не может быть пустым.');

  const patch: Record<string, unknown> = {
    ownerName: cleanName,
    updatedAt: serverTimestamp(),
  };
  if (notes !== undefined) {
    patch.notes = notes.trim().slice(0, 300);
  }
  if (extra?.telegram !== undefined) {
    patch.telegram = normalizeOptionalTelegram(extra.telegram);
  }
  if (extra?.phone !== undefined) {
    patch.phone = normalizeOptionalPhone(extra.phone);
  }
  if (extra?.category === 'thermophysics' || extra?.category === 'ecology') {
    patch.category = extra.category;
  }

  try {
    await updateDoc(doc(db, ADMIN_LICENSES_COL, keyHash), patch);
    if (extra?.category === 'thermophysics' || extra?.category === 'ecology') {
      await updateDoc(doc(db, LICENSES_COL, keyHash), {
        category: extra.category,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${ADMIN_LICENSES_COL}/${keyHash}`);
  }
}

export async function updateLicenseParamsCloud(
  keyHash: string,
  scope: LicenseScope,
  payload: {
    cipherSnapshot?: DecodedCipher | null;
    basementOverrides?: Partial<CalculationOverrides> | null;
    locked: boolean;
    rawCipherPreview?: string;
  }
): Promise<void> {
  // CENTRAL_CF_PARAMS_UPDATE_V1
  if (getCentralCloudflareConfig().workerUrl && keyHash) {
    const rawObj = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
    const cfPayload: Record<string, unknown> = { lastAppId: 'thermophysics' };
    if ('locked' in rawObj) cfPayload.locked = Boolean(rawObj.locked);
    if ('rawCipherPreview' in rawObj) cfPayload.rawCipherPreview = rawObj.rawCipherPreview;
    if ('cipherSnapshot' in rawObj) cfPayload.cipherSnapshot = rawObj.cipherSnapshot;
    if ('basementOverrides' in rawObj) cfPayload.basementOverrides = rawObj.basementOverrides;
    if ('actionLabel' in rawObj) cfPayload.actionLabel = rawObj.actionLabel;
    if ('details' in rawObj) cfPayload.details = rawObj.details;
    if (!isCloudflareAdminSignedIn()) {
      throw new Error('ADMIN_CF_AUTH_REQUIRED: Введите пароль администратора ЕЦУЛ для сохранения изменений.');
    }
    await patchAdminCloudflareLicense(keyHash, cfPayload);
    return;
  }
  // END_CENTRAL_CF_PARAMS_UPDATE_V1
  requireCloudAdminUid();
  if (!db) return;

  const now = serverTimestamp();
  const patch: Record<string, unknown> = {
    locked: payload.locked,
    rawCipherPreview: (payload.rawCipherPreview ?? '').slice(0, 200),
    adminRevision: increment(1),
    updatedAt: now,
  };

  if (payload.locked) {
    patch.lockedAt = now;
  } else {
    patch.lockedAt = null;
  }

  if (scope === 'cipher') {
    patch.cipherSnapshot =
      payload.cipherSnapshot !== undefined && payload.cipherSnapshot !== null
        ? stripUndefinedDeep(payload.cipherSnapshot)
        : null;
  } else {
    patch.basementOverrides =
      payload.basementOverrides !== undefined && payload.basementOverrides !== null
        ? stripUndefinedDeep(payload.basementOverrides)
        : null;
  }

  try {
    await updateDoc(doc(db, LICENSES_COL, keyHash), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${LICENSES_COL}/${keyHash}`);
  }
}

export async function deleteLicensesCloud(keyHashes: string[]): Promise<void> {
  // CENTRAL_CF_ADMIN_DELETE_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    if (Array.isArray(keyHashes) && keyHashes.length > 0) await postAdminCloudflareBulkDelete(keyHashes);
    return;
  }
  // END_CENTRAL_CF_ADMIN_DELETE_V2
  requireCloudAdminUid();
  if (!db || keyHashes.length === 0) return;

  const batch = writeBatch(db);
  for (const keyHash of keyHashes) {
    batch.delete(doc(db, ADMIN_LICENSES_COL, keyHash));
    batch.delete(doc(db, LICENSES_COL, keyHash));
  }
  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${LICENSES_COL}/${keyHashes[0]}`);
  }
}

// ============================================================================
// ЗАПРОСЫ ПОЛЬЗОВАТЕЛЕЙ НА ИЗМЕНЕНИЕ И ЖУРНАЛ ИСТОРИИ (/change_requests)
// ============================================================================

export async function resolveCloudPairIdForKeyHash(keyHash: string): Promise<string | null> {
  if (!db || !/^[a-f0-9]{64}$/.test(keyHash)) return null;
  try {
    const snap = await getDoc(doc(db, LICENSES_COL, keyHash));
    if (!snap.exists()) return null;
    const data = snap.data() as CloudLicenseStateDoc;
    return data.active !== false && typeof data.pairId === 'string' ? data.pairId : null;
  } catch {
    return null;
  }
}

/**
 * Отправка запроса пользователя на изменение параметров в Firestore.
 * Доступно держателю активного облачного ключа (capability-guard по 256-битному SHA-256 keyHash + pairId).
 * Возвращает { syncedToCloud: true, request } при успехе или { syncedToCloud: false } для автономного fallback.
 */
export async function submitChangeRequestCloud(
  input: CreateChangeRequestInput,
  requestId?: string
): Promise<{ syncedToCloud: boolean; id: string; reason?: string }> {
  const id = requestId || generateChangeRequestId();
  if (!db || !/^[a-f0-9]{64}$/.test(input.keyHash)) {
    return { syncedToCloud: false, id, reason: 'local_only' };
  }

  const cleanChanges = sanitizeChangeItems(input.changes);
  if (cleanChanges.length === 0) {
    throw new Error('Добавьте хотя бы одно изменение с указанным новым значением.');
  }

  // Проверяем наличие активной облачной лицензии и точный pairId
  const cloudPairId = await resolveCloudPairIdForKeyHash(input.keyHash);
  const resolvedPairId = cloudPairId || input.pairId || input.keyHash.slice(0, 12);

  const now = serverTimestamp();
  const payload: Record<string, unknown> = {
    id,
    keyHash: input.keyHash,
    pairId: resolvedPairId,
    scope: input.scope,
    status: 'pending',
    changes: cleanChanges,
    adminNote: '',
    appliedAutomatically: false,
    resolvedBy: null,
    resolvedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  const cleanName = (input.requesterName ?? '').trim().slice(0, 120);
  const cleanContact = (input.requesterContact ?? '').trim().slice(0, 100);
  const cleanComment = (input.comment ?? '').trim().slice(0, 500);
  const looksLikeTg = cleanContact.startsWith('@') || cleanContact.toLowerCase().includes('t.me/');
  payload.appId = 'thermophysics';
  payload.requesterName = cleanName || 'Пользователь';
  payload.keyPreview = `Ключ ${input.keyHash.slice(0, 8).toUpperCase()}…`;
  payload.requestedChanges = cleanChanges.map((c, idx) => {
    const rawC = input.changes?.[idx] as { isCustomProposal?: boolean } | undefined;
    const isCustom = Boolean((c as { isCustomProposal?: boolean }).isCustomProposal || rawC?.isCustomProposal || c.fieldKey === 'custom');
    return {
      fieldKey: c.fieldKey,
      fieldLabel: c.fieldLabel,
      currentValue: c.currentValue || '',
      targetValue: c.requestedValue,
      ...(isCustom ? { isCustomProposal: true } : {}),
    };
  });
  payload.message = cleanComment;
  if (cleanContact) {
    payload.requesterContact = cleanContact;
    if (looksLikeTg) payload.telegram = cleanContact;
    else payload.phone = cleanContact;
  }
  if (cleanComment) payload.comment = cleanComment;

  try {
    // CENTRAL_CF_CR_SUBMIT_V1: отправка заявки в Cloudflare Workers + D1 (с сохранением фиксации при авто-применении)
    const cfSubmit = await postCloudflareChangeRequest({
      ...payload,
      id,
      appId: 'thermophysics',
      keyHash: input.keyHash,
      pairId: payload.pairId ?? input.pairId ?? input.keyHash.slice(0, 12),
      requestedCalculations: [input.scope === 'basement' ? 'thermophysics_2' : 'thermophysics_1'],
      createdAt: new Date().toISOString(),
    });
    if (cfSubmit.ok) {
      if (cfSubmit.autoApproved) {
        const wantsUnlock = cleanChanges.some(
          (c) => c.fieldKey === 'unlock' || c.fieldKey === 'unlockEconomics'
        );
        try {
          if (wantsUnlock) {
            clearCalculationLock(input.scope);
          } else {
            const refreshed = await fetchCloudflareLicenseDoc(input.keyHash);
            if (refreshed.exists && refreshed.license) {
              const lic = refreshed.license;
              const nextSnap =
                input.scope === 'basement'
                  ? lic.basementOverrides ?? {}
                  : lic.cipherSnapshot ?? {};
              const preview =
                typeof lic.rawCipherPreview === 'string' ? lic.rawCipherPreview : undefined;
              if (lic.locked === false) {
                clearCalculationLock(input.scope);
              } else {
                lockCalculation(input.scope, nextSnap as any, preview);
              }
            }
          }
          notifyCloudflareLicenseUpdated(input.keyHash);
          dispatchLicenseChangeEvent();
        } catch {
          // ignore
        }
      }
      return { syncedToCloud: true, id: cfSubmit.id || id };
    }
    if (!db) {
      return { syncedToCloud: false, id, reason: 'offline' };
    }
    let isAutoApproved = false;
    try {
      const licSnap = await getDoc(doc(db, LICENSES_COL, input.keyHash));
      if (licSnap.exists()) {
        const licData = licSnap.data() as Record<string, unknown>;
        if (licData.active !== false && licData.autoApproveChangeRequests === true) {
          isAutoApproved = true;
          payload.status = 'approved';
          payload.autoApproved = true;
          payload.appliedAutomatically = true;
          payload.adminNote = 'Автоматический ответ: заявка одобрена автоматически.';
          payload.adminComment = 'Автоматический ответ: заявка одобрена автоматически.';
          payload.reviewedBy = 'auto_approve';
          payload.resolvedBy = 'auto_approve';
          payload.reviewedAt = now;
          payload.resolvedAt = now;
        }
      }
    } catch {
      // fallback to pending
    }
    await setDoc(doc(db, CHANGE_REQUESTS_COL, id), payload);
    if (isAutoApproved && cleanChanges.some((c) => c.fieldKey !== 'permissions')) {
      try {
        await updateDoc(doc(db, LICENSES_COL, input.keyHash), {
          locked: false,
          lockedAt: null,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // ignore unlock failure
      }
      try {
        clearCalculationLock(input.scope);
        dispatchLicenseChangeEvent();
      } catch {
        // ignore
      }
    }
    return { syncedToCloud: true, id };
  } catch (err) {
    const { isOffline } = isPermissionOrOfflineError(err);
    if (isOffline) {
      return { syncedToCloud: false, id, reason: 'offline' };
    }
    console.warn(`submitChangeRequestCloud(${id}) fallback to local:`, err);
    return { syncedToCloud: false, id, reason: 'error' };
  }
}

/**
 * Запись ручного изменения администратора напрямую в облачный журнал /change_requests (status='approved').
 */
export async function logAdminManualChangeCloud(
  input: CreateChangeRequestInput & { adminNote?: string; appliedAutomatically?: boolean }
): Promise<string | null> {
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) return null;
  const uid = auth.currentUser!.uid;
  const cleanChanges = sanitizeChangeItems(input.changes);
  if (cleanChanges.length === 0) return null;

  const id = generateChangeRequestId();
  const now = serverTimestamp();
  const payload: Record<string, unknown> = {
    id,
    keyHash: input.keyHash,
    pairId: input.pairId,
    scope: input.scope,
    status: 'approved',
    requesterName: (input.requesterName ?? 'Администратор').trim().slice(0, 120),
    changes: cleanChanges,
    comment: (input.comment ?? 'Ручное изменение администратором').trim().slice(0, 500),
    adminNote: (input.adminNote ?? '').trim().slice(0, 300),
    appliedAutomatically: Boolean(input.appliedAutomatically),
    resolvedBy: uid,
    resolvedAt: now,
    createdAt: now,
    updatedAt: now,
  };

  try {
    await setDoc(doc(db, CHANGE_REQUESTS_COL, id), payload);
    return id;
  } catch (err) {
    console.warn('Не удалось записать ручное изменение в журнал Firestore:', err);
    return null;
  }
}

export function subscribeAdminCloudChangeRequests(
  onData: (requests: LicenseChangeRequest[]) => void,
  onError: (err: Error) => void
): () => void {
  // CENTRAL_CF_ADMIN_SUB_CR_V2
  if (getCentralCloudflareConfig().workerUrl) {
    if (!isCloudflareAdminSignedIn()) {
      if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
        onError?.(new Error('ADMIN_CF_AUTH_REQUIRED: Подключитесь к ЕЦУЛ с паролем администратора.'));
        return () => {};
      }
    } else {
      let disposed = false;
      const loadFromCf = async () => {
        if (disposed || !isCloudflareAdminSignedIn()) return;
        try {
          const list = await fetchAdminCloudflareChangeRequests();
          if (!disposed) onData(list.map((r: any) => buildClientChangeRequestFromCloudflare(r)));
        } catch (err) {
          if (!disposed) onError?.(err instanceof Error ? err : new Error(String(err)));
        }
      };
      void loadFromCf();
      const timer = typeof window !== 'undefined' ? window.setInterval(() => void loadFromCf(), 20000) : 0;
      const unsubRefresh = subscribeCloudflareAdminDataChanges(() => void loadFromCf());
      return () => {
        disposed = true;
        if (timer && typeof window !== 'undefined') window.clearInterval(timer);
        unsubRefresh();
      };
    }
  }
  // END_CENTRAL_CF_ADMIN_SUB_CR_V2
  if (!db || !auth || !isSignedInAdmin(auth.currentUser)) {
    return () => {};
  }

  return onSnapshot(
    query(collection(db, CHANGE_REQUESTS_COL), limit(200)),
    (snap) => {
      const list: LicenseChangeRequest[] = [];
      snap.forEach((d) => {
        const data = d.data() as CloudChangeRequestDoc;
        list.push({
          id: data.id || d.id,
          keyHash: data.keyHash,
          pairId: data.pairId,
          scope: data.scope,
          status: data.status,
          requesterName: data.requesterName ?? '',
          requesterContact: data.requesterContact ?? '',
          changes: Array.isArray(data.changes) ? data.changes : [],
          comment: data.comment ?? '',
          adminNote: data.adminNote ?? '',
          appliedAutomatically: Boolean(data.appliedAutomatically),
          resolvedBy: data.resolvedBy ?? null,
          resolvedAt: tsToIso(data.resolvedAt),
          createdAt: tsToIso(data.createdAt) ?? new Date().toISOString(),
          updatedAt: tsToIso(data.updatedAt) ?? new Date().toISOString(),
          source: 'cloud',
        });
      });
      list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
      onData(list);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, CHANGE_REQUESTS_COL);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    }
  );
}

export async function resolveChangeRequestCloud(
  requestId: string,
  status: 'approved' | 'rejected',
  options?: { adminNote?: string; appliedAutomatically?: boolean }
): Promise<void> {
  // CENTRAL_CF_ADMIN_RESOLVE_CR_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    const st = String(status || 'approved');
    const apply = st === 'approved' || st === 'resolved';
    await patchAdminCloudflareChangeRequest(requestId, st, typeof options === 'string' ? options : undefined, apply);
    return;
  }
  // END_CENTRAL_CF_ADMIN_RESOLVE_CR_V2
  const uid = requireCloudAdminUid();
  if (!db) return;

  const now = serverTimestamp();
  const patch: Record<string, unknown> = {
    status,
    adminNote: (options?.adminNote ?? '').trim().slice(0, 300),
    appliedAutomatically: Boolean(options?.appliedAutomatically),
    resolvedBy: uid,
    resolvedAt: now,
    updatedAt: now,
  };

  try {
    await updateDoc(doc(db, CHANGE_REQUESTS_COL, requestId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `${CHANGE_REQUESTS_COL}/${requestId}`);
  }
}

export async function deleteChangeRequestCloud(requestId: string): Promise<void> {
  // CENTRAL_CF_ADMIN_DEL_CR_V2
  if (getCentralCloudflareConfig().workerUrl && isCloudflareAdminSignedIn()) {
    await deleteAdminCloudflareChangeRequest(requestId);
    return;
  }
  // END_CENTRAL_CF_ADMIN_DEL_CR_V2
  requireCloudAdminUid();
  if (!db) return;
  try {
    await deleteDoc(doc(db, CHANGE_REQUESTS_COL, requestId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `${CHANGE_REQUESTS_COL}/${requestId}`);
  }
}

// CENTRAL_ADMIN_DEEPLINK_HELPER_V1
export interface CentralAdminLoadedKey {
  keyHash: string;
  keyCode: string;
  pairId: string;
  ownerName: string;
  notes?: string;
  locked: boolean;
  adminRevision: number;
  rawCipherPreview?: string;
  cipherSnapshot?: unknown;
  basementOverrides?: unknown;
  lastAppId?: string | null;
  active: boolean;
  isAdminSignedIn: boolean;
}

export async function loadCentralLicenseByKeyForAdmin(
  rawKey: string
): Promise<CentralAdminLoadedKey | null> {
  const trimmed = rawKey.trim().toUpperCase();
  if (!trimmed) return null;
  const keyHash = await hashLicenseKey(trimmed);
  if (!keyHash) return null;

  try {
    const cfRes = await fetchCloudflareLicenseDoc(keyHash);
    if (cfRes.configured && cfRes.exists && cfRes.license) {
      const cfData = cfRes.license;
      const snapName =
        cfData.cipherSnapshot &&
        typeof cfData.cipherSnapshot === 'object' &&
        'studentName' in cfData.cipherSnapshot &&
        typeof (cfData.cipherSnapshot as Record<string, unknown>).studentName === 'string'
          ? ((cfData.cipherSnapshot as Record<string, unknown>).studentName as string).trim()
          : '';
      return {
        keyHash,
        keyCode: trimmed,
        pairId: typeof cfData.pairId === 'string' && cfData.pairId ? cfData.pairId : keyHash.slice(0, 12),
        ownerName:
          (typeof cfData.ownerName === 'string' && cfData.ownerName.trim()) ||
          snapName ||
          `Ключ ${trimmed} (thermophysics)`,
        notes: typeof cfData.notes === 'string' ? cfData.notes : '',
        locked: Boolean(cfData.locked),
        adminRevision: typeof cfData.adminRevision === 'number' ? cfData.adminRevision : 0,
        rawCipherPreview: typeof cfData.rawCipherPreview === 'string' ? cfData.rawCipherPreview : '',
        cipherSnapshot: cfData.cipherSnapshot ?? null,
        basementOverrides: cfData.basementOverrides ?? null,
        lastAppId: typeof cfData.lastAppId === 'string' ? cfData.lastAppId : null,
        active: cfData.active !== false,
        isAdminSignedIn: isCloudflareAdminSignedIn(),
      };
    }
    if (cfRes.configured && !cfRes.exists) return null;
  } catch {
    // fallback to Firestore only if Worker unavailable
  }

  if (!db) return null;
  const snap = await getDoc(doc(db, LICENSES_COL, keyHash));
  if (!snap.exists()) return null;
  const data = snap.data() as CloudLicenseStateDoc;

  const isAdminSignedIn = Boolean(auth?.currentUser && isSignedInAdmin(auth.currentUser));
  let ownerName =
    (data.cipherSnapshot &&
      typeof data.cipherSnapshot === 'object' &&
      'studentName' in data.cipherSnapshot &&
      typeof (data.cipherSnapshot as Record<string, unknown>).studentName === 'string' &&
      ((data.cipherSnapshot as Record<string, unknown>).studentName as string).trim()) ||
    '';
  let notes = '';

  if (isAdminSignedIn) {
    try {
      const metaSnap = await getDoc(doc(db, ADMIN_LICENSES_COL, keyHash));
      if (metaSnap.exists()) {
        const meta = metaSnap.data() as CloudAdminLicenseMetaDoc;
        if (meta.ownerName) ownerName = meta.ownerName;
        if (meta.notes) notes = meta.notes;
      }
    } catch {
      // ignore if meta read skipped
    }
  }

  return {
    keyHash,
    keyCode: trimmed,
    pairId: data.pairId || keyHash.slice(0, 12),
    ownerName: ownerName || `Ключ ${trimmed} (thermophysics)`,
    notes,
    locked: Boolean(data.locked),
    adminRevision: typeof data.adminRevision === 'number' ? data.adminRevision : 0,
    rawCipherPreview: data.rawCipherPreview || '',
    cipherSnapshot: data.cipherSnapshot ?? null,
    basementOverrides: data.basementOverrides ?? null,
    active: data.active !== false,
    isAdminSignedIn,
  };
}
