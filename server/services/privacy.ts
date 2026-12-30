import crypto from 'crypto';
import { db } from '../db/database.js';
import type { IDatabaseAdapter } from '../db/types.js';
import { CONVERSATION_SCHEMA } from '../repositories/conversationRepository.js';
import {
  CHAT_RETENTION_DAYS,
  CONSENT_REQUIRED_CODE,
  RETENTION_STARTS_AT,
  PRIVACY_POLICY_VERSION,
  REQUIRED_CONSENTS,
  WITHDRAWABLE_CONSENTS,
  type ConsentPurpose,
  type PrivacyStatus,
} from '../../src/shared/privacy.js';

// Purposes are stored with the policy version, so a new policy needs new consent.
const stored = (purpose: ConsentPurpose) => `${purpose}@${PRIVACY_POLICY_VERSION}`;
const isTrue = (v: unknown) => v === true || v === 1 || v === '1' || v === 't' || v === 'true';

export class ConsentInputError extends Error {}

export async function privacyStatus(userId: string, adapter: IDatabaseAdapter = db): Promise<PrivacyStatus> {
  const rows = await adapter.query<{ purpose: string; granted: unknown }>(
    // At equal timestamps a withdrawal (false) sorts first and wins.
    `SELECT purpose, granted FROM consent_records WHERE user_id = $1 AND purpose IN ($2, $3, $4)
     ORDER BY granted_at DESC, granted ASC`,
    [userId, ...REQUIRED_CONSENTS.map(stored)]
  );
  const consents = Object.fromEntries(REQUIRED_CONSENTS.map(p => [p, false])) as Record<ConsentPurpose, boolean>;
  const seen = new Set<string>();
  for (const row of rows) {
    if (seen.has(row.purpose)) continue;
    seen.add(row.purpose);
    const purpose = REQUIRED_CONSENTS.find(p => stored(p) === row.purpose);
    if (purpose) consents[purpose] = isTrue(row.granted);
  }
  return {
    policyVersion: PRIVACY_POLICY_VERSION,
    retentionDays: CHAT_RETENTION_DAYS,
    consents,
    complete: REQUIRED_CONSENTS.every(p => consents[p]),
  };
}

async function insertConsent(tx: IDatabaseAdapter, userId: string, purpose: ConsentPurpose, granted: boolean) {
  const now = new Date().toISOString();
  await tx.execute(
    `INSERT INTO consent_records (id, user_id, purpose, granted, granted_at, revoked_at) VALUES ($1, $2, $3, $4, $5, $6)`,
    [`cns_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`, userId, stored(purpose), granted, now, granted ? null : now]
  );
}

/** Records all required consents at once. Each one must be an explicit `true`. */
export async function acceptPrivacy(userId: string, input: unknown, adapter: IDatabaseAdapter = db): Promise<PrivacyStatus> {
  const body = (input && typeof input === 'object' ? input : {}) as Record<string, unknown>;
  if (!REQUIRED_CONSENTS.every(p => body[p] === true)) {
    throw new ConsentInputError('กรุณายืนยันว่าอายุ 18 ปีขึ้นไป และกดยินยอมให้ครบทุกข้อก่อนเริ่มใช้');
  }
  await adapter.transaction(async tx => {
    for (const p of REQUIRED_CONSENTS) await insertConsent(tx, userId, p, true);
  });
  return privacyStatus(userId, adapter);
}

export async function withdrawConsent(userId: string, purpose: unknown, adapter: IDatabaseAdapter = db): Promise<PrivacyStatus> {
  if (!WITHDRAWABLE_CONSENTS.includes(purpose as ConsentPurpose)) throw new ConsentInputError('ไม่รู้จักความยินยอมนี้');
  await insertConsent(adapter, userId, purpose as ConsentPurpose, false);
  return privacyStatus(userId, adapter);
}

/**
 * Express/Vercel helper: answers 403 and returns true when AI consent is missing.
 * Callers must run the crisis check first, so safety replies are never blocked.
 */
export async function blockWithoutConsent(userId: string, res: any): Promise<boolean> {
  try {
    if ((await privacyStatus(userId)).complete) return false;
    res.status(403).json({
      code: CONSENT_REQUIRED_CODE,
      error: 'ก่อนคุยกับ AI กรุณายืนยันอายุและกดยินยอมเรื่องข้อมูลก่อนนะ ถ้าต้องการความช่วยเหลือด่วน โทร 1323 ได้ตลอด 24 ชม.',
    });
  } catch {
    res.status(503).json({ error: 'ยังตรวจสอบความยินยอมไม่ได้ กรุณาลองอีกครั้ง ถ้าต้องการความช่วยเหลือด่วน โทร 1323' });
  }
  return true;
}

// ---------- Raw chat retention ----------

/** Empties raw chats untouched for CHAT_RETENTION_DAYS. Confirmed loop summaries and notebook entries stay. */
export async function purgeExpiredChats(now = Date.now(), adapter: IDatabaseAdapter = db): Promise<number> {
  if (now < Date.parse(RETENTION_STARTS_AT) + CHAT_RETENTION_DAYS * 86400000) return 0;
  await adapter.execute(CONVERSATION_SCHEMA);
  // "YYYY-MM-DD HH:MM:SS+00" compares correctly with SQLite CURRENT_TIMESTAMP text and parses as UTC in Postgres.
  const cutoff = new Date(now - CHAT_RETENTION_DAYS * 86400000).toISOString().replace('T', ' ').slice(0, 19) + '+00';
  const result = await adapter.execute(
    `UPDATE chat_conversations SET messages_json = $1, deleted_at = CURRENT_TIMESTAMP, revision = revision + 1
     WHERE deleted_at IS NULL AND updated_at < $2`,
    ['[]', cutoff]
  );
  return result.affectedRows ?? 0;
}

let lastPurge = 0;
/** Runs the purge at most every 6 hours per server instance, without delaying the request. */
export function schedulePurge(now = Date.now()) {
  if (now - lastPurge < 6 * 3600000) return;
  lastPurge = now;
  void purgeExpiredChats(now).catch(e => {
    lastPurge = 0;
    console.error('[retention] purge failed', (e as Error).message);
  });
}
