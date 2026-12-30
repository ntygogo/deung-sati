import assert from 'node:assert/strict';
import { once } from 'node:events';
process.env.NODE_ENV = 'test';
process.env.DB_DRIVER = 'sqlite';
const { runMigrations } = await import('../db/migrator.js');
const { db } = await import('../db/database.js');
const { apiApp } = await import('../apiRouter.js');
const { purgeExpiredChats } = await import('../services/privacy.js');
const { CHAT_RETENTION_DAYS, RETENTION_STARTS_AT } = await import('../../src/shared/privacy.js');

await runMigrations();
const server = apiApp.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const ALL = { age_18_plus: true, ai_processing: true, sensitive_records: true };
async function req(path: string, method = 'GET', body?: unknown, token?: string, extra: Record<string, string> = {}) {
  return fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
}
const count = async (table: string, userId: string) => Number((await db.queryOne<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table} WHERE user_id = $1`, [userId]))?.n);

try {
  // 1. Sign-up needs 18+ and both consents; a missing or false box creates no account.
  for (const consents of [undefined, { ...ALL, age_18_plus: false }, { age_18_plus: true, ai_processing: true }]) {
    const r = await req('/auth/register', 'POST', { name: 'Privacy', email: 'privacy@example.test', password: 'Test-only-7491', consents });
    assert.equal(r.status, 400);
  }
  assert.equal(Number((await db.queryOne<{ n: number }>("SELECT COUNT(*) AS n FROM users WHERE email = 'privacy@example.test'"))?.n), 0);

  // 2. The server ignores a tier sent by the client.
  const signup = await req('/auth/register', 'POST', { name: 'Privacy', email: 'privacy@example.test', password: 'Test-only-7491', tier: 'lifetime', consents: ALL });
  assert.equal(signup.status, 200);
  const { token, user } = await signup.json() as { token: string; user: { id: string; tier: string } };
  assert.equal(user.tier, 'free');

  // 3. Consent status, withdrawal and re-acceptance.
  let status = await (await req('/user/privacy', 'GET', undefined, token)).json() as any;
  assert.equal(status.complete, true);
  assert.equal(status.retentionDays, CHAT_RETENTION_DAYS);
  assert.equal((await req('/user/privacy/withdraw', 'POST', { purpose: 'age_18_plus' }, token)).status, 400);
  status = await (await req('/user/privacy/withdraw', 'POST', { purpose: 'ai_processing' }, token)).json();
  assert.equal(status.complete, false);
  assert.equal(status.consents.ai_processing, false);
  const blocked = await req('/chat/stream', 'POST', { messages: [{ role: 'user', content: 'วันนี้เหนื่อย' }] }, token);
  assert.equal(blocked.status, 403);
  const crisis = await req('/chat/stream', 'POST', { messages: [{ role: 'user', content: 'ไม่อยากมีชีวิตอยู่แล้ว' }] }, token);
  assert.equal(crisis.status, 200);
  assert.match(await crisis.text(), /1323/);
  assert.equal((await req('/user/privacy/accept', 'POST', { consents: { ...ALL, sensitive_records: false } }, token)).status, 400);
  status = await (await req('/user/privacy/accept', 'POST', { consents: ALL }, token)).json();
  assert.equal(status.complete, true);

  // 4. Export contains chats, notebook and future-self data.
  const doc = { revision: 0, messages: [{ id: 'u1', role: 'user', text: 'เรื่องที่อยากเก็บ', createdAt: Date.now() }] };
  assert.equal((await req('/loops/conversations/privacy-chat', 'PUT', doc, token)).status, 200);
  assert.equal((await req('/notebook/0b1e6c2a-1111-4c2d-9e2f-123456789abc', 'PUT', { kind: 'free', text: 'บันทึกส่วนตัว' }, token, { 'X-DeungSati-Owner': user.id })).status, 200);
  await db.execute(`INSERT INTO future_self_journals (user_id, journal_json, revision) VALUES ($1, $2, 1)`, [user.id, JSON.stringify({ focus: 'ใจเย็น', entries: [] })]);
  const exp = await req('/user/export-data', 'GET', undefined, token);
  assert.equal(exp.status, 200);
  assert.match(exp.headers.get('content-disposition') || '', /attachment/);
  const data = await exp.json() as any;
  assert.equal(data.chats[0].messages[0].text, 'เรื่องที่อยากเก็บ');
  assert.equal(data.notebook[0].text, 'บันทึกส่วนตัว');
  assert.equal(data.futureSelf.focus, 'ใจเย็น');
  assert.ok(data.consents.length >= 3);
  assert.equal(JSON.stringify(data).includes('password_hash'), false);

  // 5. Retention: raw chat older than the limit is emptied, a recent one stays.
  const later = Date.parse(RETENTION_STARTS_AT) + (CHAT_RETENTION_DAYS + 30) * 86400000;
  assert.equal((await req('/loops/conversations/privacy-old', 'PUT', { ...doc, messages: [{ ...doc.messages[0], text: 'เก่ามาก' }] }, token)).status, 200);
  await db.execute(`UPDATE chat_conversations SET updated_at = $1 WHERE id = 'privacy-old'`, [new Date(later - (CHAT_RETENTION_DAYS + 1) * 86400000).toISOString().replace('T', ' ').slice(0, 19)]);
  await db.execute(`UPDATE chat_conversations SET updated_at = $1 WHERE id = 'privacy-chat'`, [new Date(later - (CHAT_RETENTION_DAYS - 1) * 86400000).toISOString().replace('T', ' ').slice(0, 19)]);
  assert.equal(await purgeExpiredChats(Date.parse(RETENTION_STARTS_AT) + 1000), 0, 'nothing is purged when the policy goes live');
  assert.equal(await purgeExpiredChats(later), 1);
  const old = await db.queryOne<{ messages_json: unknown; deleted_at: string | null }>(`SELECT messages_json, deleted_at FROM chat_conversations WHERE id = 'privacy-old'`);
  assert.equal(JSON.stringify(old?.messages_json), '[]');
  assert.ok(old?.deleted_at);
  assert.equal((await req('/loops/conversations/privacy-old', 'GET', undefined, token)).status, 404);
  assert.equal((await req('/loops/conversations/privacy-chat', 'GET', undefined, token)).status, 200);

  // 6. Delete account: needs the password, then removes every content row and the session.
  assert.equal((await req('/user/account', 'DELETE', { password: 'wrong-password' }, token)).status, 403);
  assert.equal((await req('/user/account', 'DELETE', { password: 'Test-only-7491' }, token)).status, 200);
  for (const table of ['users_by_id', 'consent_records', 'chat_conversations', 'notebook_entries', 'future_self_journals', 'sessions', 'wallets']) {
    if (table === 'users_by_id') {
      assert.equal(Number((await db.queryOne<{ n: number }>('SELECT COUNT(*) AS n FROM users WHERE id = $1', [user.id]))?.n), 0);
      continue;
    }
    assert.equal(await count(table, user.id), 0, table);
  }
  assert.equal((await req('/auth/me', 'GET', undefined, token)).status, 401);
  console.log('PASS privacy V1: sign-up consent + 18+, server tier, withdraw/re-accept, crisis without consent, full export, 90-day purge, password-checked delete');
} finally {
  server.close();
}
process.exit(0);
