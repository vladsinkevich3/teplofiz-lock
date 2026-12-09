# Firestore Security Specification (`security_spec.md`)

## 1. Data Invariants & Split Collection Design

1. **Global Default-Deny**: All paths not explicitly matched are denied for reads and writes (`match /{document=**} { allow read, write: if false; }`).
2. **PII & Plaintext Key Isolation (Split Collection)**:
   - `/admin_licenses/{keyHash}` stores student names (`ownerName`), optional `telegram` handle, optional `phone` number, `category` (`thermophysics` | `ecology`), plaintext license keys (`keyCode`), and admin notes. Only verified administrators (`isAdmin()`) may `get`, `list`, `create`, `update`, or `delete`.
   - `/licenses/{keyHash}` stores **zero PII and zero plaintext keys**; it holds only operational state (`scope`, `category`, `pairId`, `active`, `activated`, `locked`, `rawCipherPreview`, `cipherSnapshot` / `basementOverrides`, `isMaster`, `adminRevision`, timestamps).
   - `/change_requests/{requestId}` stores student change requests (including optional `requesterName`/`requesterContact`). `get`, `list`, `update`, and `delete` are strictly restricted to `isAdmin()` (zero cross-user PII exposure).
3. **No Public Enumeration**: `allow list` on `/licenses/{keyHash}`, `/admin_licenses/{keyHash}`, and `/change_requests/{requestId}` is restricted strictly to `isAdmin()`.
4. **Verified Admin Identity**: `isAdmin()` requires `request.auth != null`, `request.auth.token.email_verified == true`, and either bootstrapped admin email `vladsinkevich3@gmail.com` or an existing `/admins/$(request.auth.uid)` document.
5. **Capability Lookup by 256-bit Hash**: Single-document `get` on `/licenses/{keyHash}` requires a valid 64-character lowercase SHA-256 hex ID (`^[a-f0-9]{64}$`). Creating a document in `/change_requests/{requestId}` requires an existing, **active** `/licenses/$(incoming().keyHash)` document (`exists(...) && get(...).data.active == true`) and matching `scope` and `pairId`.
6. **Terminal State Locking**: Once a license holder locks `locked == true` on `/licenses/{keyHash}`, only an admin can unlock it (`locked: false`) or change immutable core cipher fields (`rawCipher`, `cityCode`, `floorsCount`, `wallCode`, `roofCode`, `basementCode`, `insulationCode`, `windowCode`). Change requests are always created with `status == 'pending'`, `resolvedAt == null`, `resolvedBy == null`, and `adminNote == ''`; only `isAdmin()` can resolve (`approved` / `rejected`).
7. **Disabled License Immutability**: If `existing().active == false`, non-admin clients cannot perform any update action (`activate`, `lock`, or `tuneAllowedParams`) and cannot submit new `/change_requests`.
8. **Strict Key, Array & Timestamp Validation**: Every `create` enforces `hasAll` + `hasOnly` and `createdAt == request.time && updatedAt == request.time`. `change_requests.changes` is strictly bounded (`size() >= 1 && size() <= 15`) with first-element structural validation. Every `update` wraps logic in `isValid[Entity](incoming())`, requires `affectedKeys().hasOnly(...)`, preserves immutable fields, and enforces `updatedAt == request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads (Must Return PERMISSION_DENIED)

1. **Unauthenticated List Scraping**: `LIST /licenses` or `LIST /change_requests` without admin auth -> DENIED.
2. **Student Reading Admin Metadata or Change Requests (PII & Keys)**: `GET /admin_licenses/{validHash}` or `GET /change_requests/{id}` as non-admin -> DENIED.
3. **Spoofed Admin Email (Unverified)**: `LIST /admin_licenses` with `email: "vladsinkevich3@gmail.com"` and `email_verified: false` -> DENIED.
4. **Self-Creating a License**: `CREATE /licenses/{fakeHash}` as non-admin -> DENIED.
5. **Self-Re-Enabling Disabled License**: `UPDATE /licenses/{validHash}` changing `active: false -> true` as non-admin -> DENIED.
6. **Unlocking a Locked Cipher**: `UPDATE /licenses/{validHash}` changing `locked: true -> false` as non-admin -> DENIED.
7. **Swapping Locked Cipher via Tune Action**: `UPDATE /licenses/{validHash}` with `locked: true` changing `cipherSnapshot.cityCode` (`Г15` -> `Г69`) as non-admin -> DENIED.
8. **Updating a Disabled License / Requesting Change for Disabled Key**: `UPDATE /licenses/{validHash}` or `CREATE /change_requests/{id}` while `license.active == false` -> DENIED.
9. **Shadow / Ghost Field Injection**: `UPDATE /licenses/{validHash}` or `CREATE /change_requests/{id}` adding `isAdmin: true` -> DENIED (`hasOnly` check).
10. **Path ID Poisoning**: `GET /licenses/not-a-valid-sha256-hash...` or `CREATE /change_requests/bad$id` -> DENIED (`isValidKeyHash` / `isValidId`).
11. **Backdated / Client Timestamp Forgery**: `CREATE /change_requests/{id}` with `createdAt != request.time` -> DENIED.
12. **Self-Approving a Change Request / Unbounded Changes Array**: `CREATE /change_requests/{id}` with `status: "approved"` or `changes.size() > 15` or `UPDATE /change_requests/{id}` as non-admin -> DENIED.
13. **Orphan Change Request**: `CREATE /change_requests/{id}` with a nonexistent `keyHash` or mismatched `pairId` -> DENIED (`exists` + `get` check).
14. **Self-Granting Admin Role**: `CREATE /admins/{myUid}` -> DENIED (`allow write: if false`).
