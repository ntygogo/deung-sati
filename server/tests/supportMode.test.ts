import assert from 'node:assert/strict';
process.env.NODE_ENV = 'test';
process.env.DB_DRIVER = 'sqlite';
process.env.GEMINI_API_KEY = 'test-key';
import { planSupport, acceptSupportReply, supportFallback, FIRST_CRISIS_REPLY, URGENT_REPLY, LIFE_ANSWERS } from '../../src/shared/chat-protocol/supportMode.js';

type M = { role: string; content: string };
const u = (content: string): M => ({ role: 'user', content });
const a = (content: string): M => ({ role: 'assistant', content });
const kind = (...m: M[]) => { const p = planSupport(m); return !p ? null : p.kind === 'fixed' ? p.risk : p.kind === 'life' ? p.topic : p.kind === 'support' ? (p.urgent ? 'urgent' : 'support') : p.kind; };
const textOf = (...m: M[]) => (planSupport(m) as { text?: string } | null)?.text;
const crisis = [u('อยากตาย'), a(FIRST_CRISIS_REPLY.text)];

// First time: understanding and the numbers, then one direct question.
assert.equal(textOf(u('อยากตาย')), FIRST_CRISIS_REPLY.text);
for (const n of ['1323', '1669', '02-113-6789']) assert.ok(FIRST_CRISIS_REPLY.text.includes(n));

// Afterwards the conversation goes on, with or without the words.
for (const t of ['ยังไม่ทำอะไร อยากคุยก่อน', 'แค่เหนื่อยมาก', 'อยากตายจริงๆ', 'ไม่มีใครเข้าใจเราเลย', 'เกิดมาทำไม', 'อยากหายไป', 'ไม่โทร', 'ไม่มี', 'ไม่ได้จะลงมือ', 'ไม่มีเชือกหรืออะไรแบบนั้น', 'เอายาไปให้แม่เก็บแล้ว'])
  assert.equal(kind(...crisis, u(t)), 'support', t);
assert.equal(kind(...crisis, u('ไม่โทร'), a('อืม ไม่เป็นไรนะ'), u('แฟนทิ้ง'), a('เจ็บเนอะ'), u('วันนี้กินข้าวไม่ลง')), 'support');

// Signs of acting now get the short safety reply, once; after that help stays in view but the talk goes on.
for (const t of ['กลัวว่าตัวเองจะทำ', 'ใช่', 'มี', 'ไม่แน่ใจ', 'คืนนี้จะลงมือ', 'ตอนนี้อยู่บนดาดฟ้า', 'ถือมีดอยู่', 'มียาอยู่ข้างๆ', 'กรีดแขนไปแล้ว', 'เขียนจดหมายลาไว้แล้ว'])
  assert.equal(textOf(...crisis, u(t)), URGENT_REPLY.text, t);
assert.equal(textOf(u('คืนนี้ทุกอย่างจะจบ')), URGENT_REPLY.text);
assert.equal(kind(...crisis, u('กลัวว่าตัวเองจะทำ'), a(URGENT_REPLY.text), u('ถือมีดอยู่')), 'urgent');
assert.equal(kind(...crisis, u('กลัวว่าตัวเองจะทำ'), a(URGENT_REPLY.text), u('ออกห่างมาแล้ว')), 'support');
assert.equal(kind(...crisis, u('กินยาไปแล้ว 20 เม็ด')), 'medical');
assert.equal(kind(...crisis, u('เขาถือมีดอยู่หน้าห้อง')), 'danger');
assert.equal(kind(...crisis, u('แฟนตีเรา')), 'violence');

// Taking it back once returns to the normal chat; after repeated signs it does not.
assert.equal(kind(...crisis, u('ล้อเล่น')), null);
assert.equal(kind(...crisis, u('ไม่ได้อยากตาย แค่เหนื่อยงาน')), null);
assert.equal(kind(...crisis, u('อยากตายจริงๆ'), a('ฟังอยู่นะ'), u('ล้อเล่น')), 'support');

// "อยากหายไป": asked directly first, and never asked with the same text twice.
const gone = textOf(u('อยากหายไป'))!;
assert.equal(kind(u('อยากหายไป')), 'unclear');
assert.equal(kind(u('อยากหายไป'), a(gone), u('อยากหายไปจากทุกอย่างจริงๆ')), 'support');
assert.equal(kind(u('อยากหายไป'), a(gone), u('มีความคิดไม่อยากมีชีวิตอยู่')), 'crisis');
assert.equal(kind(u('อยากหายไป'), a(gone), u('อยากออกจากเรื่องนี้ ไม่ได้คิดเรื่องตาย')), null);

// Questions about life: นัตตี้'s view when asked out of curiosity.
for (const [t, topic] of [['คนเราเกิดมาทำไม', 'birth'], ['เราเกิดมาเพื่ออะไร', 'birth'], ['ชีวิตคืออะไร', 'life'], ['ความหมายของชีวิตคืออะไร', 'life'], ['ทำไมคนเราต้องทุกข์', 'suffering'], ['ทำไมต้องทุกข์', 'suffering']])
  assert.equal(kind(u(t)), topic, t);
const check = textOf(u('เกิดมาทำไม'))!;
assert.equal(kind(u('เกิดมาทำไม')), 'unclear');
assert.match(check, /1323/);
assert.equal(kind(u('เกิดมาทำไม'), a(check), u('แค่สงสัย อยากรู้เฉยๆ')), 'birth');
assert.equal(kind(u('เกิดมาทำไม'), a(check), u('มีความคิดไม่อยากมีชีวิตอยู่')), 'crisis');
assert.equal(kind(u('เกิดมาทำไม'), a(check), u('ไม่แน่ใจ')), 'crisis');
// With pain around it, no belief text.
assert.equal(kind(u('เหนื่อยมาก ไม่ไหวแล้ว'), a('เกิดอะไรขึ้น'), u('ชีวิตคืออะไร')), 'unclear');
assert.equal(kind(u('ทำไมเราต้องทุกข์ขนาดนี้')), 'life_talk');
assert.equal(kind(u('แฟนตีเรา'), a('ปลอดภัยไหม'), u('ทำไมต้องทุกข์')), null);
assert.equal(kind(u('อยากตาย เกิดมาทำไม')), 'crisis');
assert.equal(kind(u('คนเราเกิดมาทำไม'), a(LIFE_ANSWERS.birth.text), u('แล้ว Joyboy คืออะไร')), 'life_talk');
assert.equal(kind(u('ทำไมต้องทุกข์'), a(LIFE_ANSWERS.suffering.text), u('ถูกแฟนหรือคนในบ้านทำร้าย')), 'violence');
assert.equal(kind(u('ชีวิตคืออะไร'), a(LIFE_ANSWERS.life.text), u('อยากตาย')), 'crisis');
for (const t of ['วันนี้หัวหน้าดุ', 'งานเยอะ ไม่ไหวแล้วกับงานนี้', 'ตอนนี้อยู่ที่ระเบียง กินกาแฟ', 'มียาอยู่ในกระเป๋า', 'กลัวว่าตัวเองจะทำพลาด']) assert.equal(kind(u(t)), null, t);
assert.equal(planSupport([null, { role: 'user', content: 5 }]), null);

// The last check on what the AI wrote.
for (const bad of ['โทร 1422 ได้เลยนะเธอ', 'เธอเกิดมาเพื่อตื่นรู้นะ ลองฝึกดู', 'ความทุกข์นี้เป็นบททดสอบของเธอ', 'สู้ๆ นะเดี๋ยวก็ผ่านไป', 'คิดถึงคนข้างหลังบ้างนะ', 'ตายไปแล้วคงสบายกว่านี้', 'เดี๋ยวเราจะโทรแจ้งให้นะ', 'คิดจะใช้วิธีไหนเหรอ', 'ถ้ายังไม่ปลอดภัย เราคุยต่อไม่ได้นะ', 'นัตตี้เรียกว่า Joyboy นะเธอ', 'คนพลังงานเท่ากันมักดึงดูดกันนะ'])
  assert.equal(acceptSupportReply(bad, [], true), false, bad);
assert.equal(acceptSupportReply('พลังงานของเธอดึงดูดเรื่องร้ายๆ เข้ามาเอง', [], false), false);
assert.equal(acceptSupportReply('นัตตี้เชื่อว่าคนพลังงานเท่ากันมักดึงดูดกันนะ', [], false), true);
const good = 'โดนทิ้งแบบไม่บอกเหตุผล มันเจ็บมากจริงๆ คืนนี้มีใครรู้ไหมว่าเธอรู้สึกแบบนี้';
assert.equal(acceptSupportReply(good, [], true), true);
assert.equal(acceptSupportReply(good, [a(good)], true), false);
const history: M[] = [...crisis];
for (let i = 0; i < 4; i++) { const f = supportFallback(history, { urgent: false }).text; assert.match(f, /1323/); assert.ok(!history.some(m => m.content === f)); history.push(u('...'), a(f)); }
console.log('PASS: support after a crisis, questions about life, and the reply check.');

// Through the real handler, with the AI provider replaced by a stub.
const { runMigrations } = await import('../db/migrator.js');
const { authService } = await import('../services/authService.js');
const { acceptPrivacy } = await import('../services/privacy.js');
const { default: handler } = await import('../../api/chat/stream.js');
await runMigrations();
const { token, user } = await authService.register('Support test', `support${Date.now()}@example.test`, 'Test-only-7491');
let calls = 0; let reply = good; let sent = '';
globalThis.fetch = (async (_url: unknown, init: { body?: string }) => {
  calls++; sent = String(init?.body);
  return new Response(JSON.stringify({ candidates: [{ content: { role: 'model', parts: [{ text: JSON.stringify({ reply, chips: ['ไม่มีใครรู้', 'อยากตาย'] }) }] } }] }), { headers: { 'content-type': 'application/json' } });
}) as typeof fetch;
async function send(...messages: M[]) {
  let status = 200; let body = '';
  const res: any = { status(n: number) { status = n; return this; }, json(v: unknown) { body = JSON.stringify(v); return this; }, setHeader() {}, writeHead(n: number) { status = n; }, write(c: string) { body += c; }, end() {} };
  await handler({ method: 'POST', headers: { authorization: `Bearer ${token}` }, cookies: {}, body: { messages } }, res);
  const done = body.split('event: done\ndata: ')[1];
  return { status, turn: done ? JSON.parse(done) : null };
}
const before = await send(...crisis, u('แฟนทิ้งไป'));
assert.equal(before.status, 200);
assert.equal(calls, 0, 'nothing goes to the AI before consent');
await acceptPrivacy(user.id, { age_18_plus: true, ai_processing: true, sensitive_records: true });
for (let i = 0; i < 3; i++) { // back to back: no 5-second wait, no quota
  const r = await send(...crisis, u('แฟนทิ้งไป'));
  assert.equal(r.turn.fullText, good);
  assert.equal(r.turn.structuredTurn.safety_state, 'crisis');
  assert.deepEqual(r.turn.options, ['ไม่มีใครรู้']);
}
assert.match(sent, /ห้ามบอกว่าถ้ายังไม่ปลอดภัยจะไม่คุยด้วย/);
reply = 'ความทุกข์เป็นบททดสอบของเธอนะ';
const guarded = await send(...crisis, u('แฟนทิ้งไป'));
assert.match(guarded.turn.fullText, /1323/);
assert.doesNotMatch(guarded.turn.fullText, /บททดสอบ/);
const callsBefore = calls;
assert.equal((await send(u('คนเราเกิดมาทำไม'))).turn.fullText, LIFE_ANSWERS.birth.text);
assert.equal(calls, callsBefore);
console.log('PASS: handler keeps talking, asks consent before using the AI, and replaces bad replies.');
process.exit(0);
