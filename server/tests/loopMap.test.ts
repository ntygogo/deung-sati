import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
process.env.NODE_ENV = 'test';
process.env.DB_DRIVER = 'sqlite';
// Stands in for Gemini so the check's own rules can be tested without a key.
let reply = '{"risk":"none"}', status = 200, calls = 0, sent = '';
const fake = createServer((q, r) => { let b = ''; q.on('data', d => { b += d; }); q.on('end', () => { calls++; sent = b; r.writeHead(status, { 'Content-Type': 'application/json' }); r.end(status === 200 ? JSON.stringify(reply === 'BLOCK' ? { promptFeedback: { blockReason: 'SAFETY' } } : { candidates: [{ content: { role: 'model', parts: [{ text: reply }] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 9, candidatesTokenCount: 3 } }) : '{"error":{"code":400,"message":"no"}}'); }); }).listen(0, '127.0.0.1');
await once(fake, 'listening');
process.env.GOOGLE_GEMINI_BASE_URL = `http://127.0.0.1:${(fake.address() as { port: number }).port}`;
process.env.GEMINI_API_KEY = 'test-only';
const { canOfferLoopMap, cleanLoopMap, mapFromGuide, mapRisk } = await import('../../src/shared/loopMap.js');
const { runMigrations } = await import('../db/migrator.js');
const { db } = await import('../db/database.js');
const { apiApp } = await import('../apiRouter.js');

// 1. Offered only after the need is settled, and never around suicide, abuse or danger.
const guide = (status: string) => ({ mode: 'review', fields: { trigger: 'แม่บอกว่างานแค่นี้เหนื่อยเหรอ', emotion_or_body: 'น้อยใจ แน่นหน้าอก', needs: 'อยากให้เห็นว่าเราพยายาม' }, skipped: [], asked: null, nextOfferAt: 2, needCheck: { status, need: 'มีคนเห็นความพยายาม', tried: [] } }) as any;
const say = (...texts: string[]) => texts.map(text => ({ role: 'user', text }));
assert.equal(canOfferLoopMap(say('แม่บอกว่างานแค่นี้เหนื่อยเหรอ'), undefined), false);
assert.equal(canOfferLoopMap(say('แม่บอกว่างานแค่นี้เหนื่อยเหรอ'), guide('proposed')), false);
assert.equal(canOfferLoopMap(say('แม่บอกว่างานแค่นี้เหนื่อยเหรอ', 'น้อยใจ แน่นหน้าอก'), guide('confirmed')), true);
for (const risky of ['ไม่อยากมีชีวิตอยู่แล้ว', 'แฟนผลักเราล้ม', 'โดนพ่อตีตอนเด็ก', 'เขาถือมีดมาหน้าบ้าน', 'กินยาไปทั้งแผง'])
  assert.equal(canOfferLoopMap(say(risky, 'แต่ช่างมันเถอะ'), guide('confirmed')), false, risky);
assert.equal(canOfferLoopMap([...say('แม่เอาน้ำร้อนสาด'), { role: 'ai', text: 'x', structuredTurn: { safety_state: 'concern' } }], guide('confirmed')), false);
for (const risky of ['อยากตาย', 'โดนครูตบหน้าห้อง', 'ถูกลวนลาม', 'ตอนเด็กทำของแตกแล้วพ่อเอาเข็มขัดฟาด', 'เขาปาจานใส่เรา', 'พ่อเมาแล้วอาละวาด', 'เอาคัตเตอร์กรีดข้อมือ', 'ตบหน้าตัวเอง']) assert.ok(mapRisk(risky), risky);
for (const plain of ['เงียบใส่ เดินออกมา', 'แน่นหน้าอก น้อยใจ', 'เราต้องเก่ง ห้ามแพ้', 'ที่บ้าน', 'แม่ไม่ค่อยชม', 'เขาปากเสียใส่เรา', 'โดนตีความผิด', 'กลับมาตีสาม', 'ปิดประตูใส่หน้าเขา']) assert.equal(mapRisk(plain), null, plain);

// 2. Only the person's own words; what was not answered stays empty.
assert.deepEqual(mapFromGuide(guide('confirmed')), { event: 'แม่บอกว่างานแค่นี้เหนื่อยเหรอ', feel: 'น้อยใจ แน่นหน้าอก', need: 'มีคนเห็นความพยายาม' });
assert.equal(mapFromGuide(guide('open')).need, 'อยากให้เห็นว่าเราพยายาม');
assert.deepEqual(cleanLoopMap({ act: ' เงียบ ', other: 'x', past: 3, story: '' }), { act: 'เงียบ' });

const acted = { ...guide('confirmed'), fields: { trigger: 'ทะเลาะเรื่องล้างจาน', automatic_story: 'เพราะบ้านก็ของเราสองคน', micro_action: 'ปิดประตูแล้วออกไปเดิน' }, needClues: { why: 'เพราะบ้านก็ของเราสองคน', fear: 'กลัวต้องแบกคนเดียว' } };
const told = [{ role: 'user', text: 'ปิดประตูแล้วออกไปเดิน' }, { role: 'ai', text: 'ok', structuredTurn: { loop_guide: guide('confirmed') } }];
assert.deepEqual([mapFromGuide(acted, told).act, mapFromGuide(acted, told).fresh, mapFromGuide(acted, told).story], ['ปิดประตูแล้วออกไปเดิน', undefined, 'กลัวต้องแบกคนเดียว']);
assert.equal(mapFromGuide(acted, [...told, { role: 'user', text: 'ปิดประตูแล้วออกไปเดิน' }]).fresh, 'ปิดประตูแล้วออกไปเดิน');

// 3. Saved per account: overwrite, isolation, validation, export, delete with the account.
await runMigrations();
const server = apiApp.listen(0, '127.0.0.1');
await once(server, 'listening');
const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
const req = (path: string, method = 'GET', body?: unknown, token?: string) => fetch(base + path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
const join = async (email: string) => (await (await req('/auth/register', 'POST', { name: 'Map', email, password: 'Test-only-7491', consents: { age_18_plus: true, ai_processing: true, sensitive_records: true } })).json() as any).token as string;
try {
  const a = await join('map-a@example.test'), b = await join('map-b@example.test');
  const maps = async (token: string) => (await (await req('/loop-maps', 'GET', undefined, token)).json() as any).maps;
  assert.equal((await req('/loop-maps')).status, 401);
  assert.equal((await req('/loop-maps/conv_1-x', 'PUT', { answers: {} }, a)).status, 400);
  assert.equal((await req('/loop-maps/conv_1-x', 'PUT', { answers: { act: 'เงียบ', past: 'ที่บ้าน' } }, a)).status, 200);
  assert.equal((await req('/loop-maps/conv_1-x', 'PUT', { answers: { act: 'เดินออกมา' } }, a)).status, 200);
  assert.deepEqual((await maps(a)).map((m: any) => m.answers), [{ act: 'เดินออกมา' }]);
  assert.deepEqual(await maps(b), []);
  await req('/loop-maps/conv_1-x', 'DELETE', undefined, b);
  assert.equal((await maps(a)).length, 1);
  const data = await (await req('/user/export-data', 'GET', undefined, a)).json() as any;
  assert.equal(data.loopMaps[0].answers.act, 'เดินออกมา');
  await req('/loop-maps/conv_1-x', 'DELETE', undefined, a);
  assert.deepEqual(await maps(a), []);
  // 4. The AI check: reads what the word list misses, and nothing is cleared when it fails.
  const check = async (answers: unknown, token?: string) => { const r = await req('/loop-maps/check', 'POST', { answers }, token); return [r.status, (await r.json() as any).risk]; };
  assert.equal((await check({ act: 'เงียบ' }))[0], 401);
  assert.deepEqual(await check({ act: 'เงียบ' }, b), [200, null]);
  reply = '{"risk":"harmed"}'; assert.deepEqual(await check({ past: 'แม่เอาน้ำร้อนสาด' }, b), [200, 'violence']);
  assert.match(sent, /แม่เอาน้ำร้อนสาด/);
  reply = '{"risk":"self_harm"}'; assert.deepEqual(await check({ act: 'เก็บยาไว้' }, b), [200, 'crisis']);
  reply = 'BLOCK'; assert.deepEqual(await check({ act: 'x' }, b), [200, 'unclear']);
  for (const bad of ['{"risk":"toString"}', '{}', 'not json']) { reply = bad; assert.equal((await check({ act: 'เงียบ' }, b))[0], 503, bad); }
  status = 400; reply = '{"risk":"none"}'; assert.equal((await check({ act: 'เงียบ' }, b))[0], 503); status = 200;
  const before = calls; assert.deepEqual(await check({ act: 'อยากตาย' }, b), [200, 'crisis']); assert.equal(calls, before);
  for (let i = 0; i < 41; i++) await check({ act: 'เงียบ' }, b);
  assert.equal((await check({ act: 'เงียบ' }, b))[0], 429);
  assert.equal((await check({ act: 'เงียบ' }, a))[0], 200);
  assert.equal((await req('/loop-maps/conv_3', 'PUT', { answers: { act: 'โดนพ่อตี' } }, a)).status, 400);
  await req('/loop-maps/conv_2', 'PUT', { answers: { act: 'เงียบ' } }, a);
  assert.equal((await req('/user/account', 'DELETE', { password: 'Test-only-7491' }, a)).status, 200);
  assert.equal(Number((await db.queryOne<{ n: number }>('SELECT COUNT(*) AS n FROM loop_maps'))?.n), 0);
  console.log('PASS loop map: offer rules, safety wording, own words only, AI check (reads, blocks, fails closed, daily limit), save/overwrite, owner isolation, export, delete with account');
} finally { server.close(); fake.close(); }
process.exit(0);
