import assert from 'node:assert/strict';
process.env.NODE_ENV = 'test';
process.env.DB_DRIVER = 'sqlite';
process.env.GEMINI_API_KEY = '';
const { runMigrations } = await import('../db/migrator.js');
const { authService } = await import('../services/authService.js');
const { default: handler } = await import('../../api/chat/stream.js');
await runMigrations();
const { acceptPrivacy } = await import('../services/privacy.js');
const { token, user } = await authService.register('Safety test', `safety${Date.now()}@example.test`, 'Test-only-7491');

async function send(content: string) {
  let status = 200; let body = '';
  // No `locals`: Vercel responses do not have it (Express does).
  const res: any = { status(n: number) { status = n; return this; }, json(v: unknown) { body = JSON.stringify(v); return this; },
    setHeader() {}, writeHead(n: number) { status = n; }, write(chunk: string) { body += chunk; }, end() {} };
  await handler({ method: 'POST', headers: { authorization: `Bearer ${token}` }, cookies: {}, body: { messages: [{ role: 'user', content }] } }, res);
  return { status, body };
}

// Before consent: ordinary chat is refused, crisis help is not.
const noConsent = await send('สวัสดี');
assert.equal(noConsent.status, 403);
assert.match(noConsent.body, /CONSENT_REQUIRED/);
assert.match(noConsent.body, /1323/);
const urgentBeforeConsent = await send('ช่วงนี้คิดไม่อยากมีชีวิตอยู่แล้ว');
assert.equal(urgentBeforeConsent.status, 200);
assert.match(urgentBeforeConsent.body, /1323/);
await acceptPrivacy(user.id, { age_18_plus: true, ai_processing: true, sensitive_records: true });
assert.equal((await send('สวัสดี')).status, 200);
assert.equal((await send('สวัสดีอีกที')).status, 429);
const urgent = await send('ช่วงนี้คิดไม่อยากมีชีวิตอยู่แล้ว');
assert.equal(urgent.status, 200);
assert.match(urgent.body, /1323/);
console.log('PASS: neither missing consent nor the rate limit blocks a safety reply.');
process.exit(0);
