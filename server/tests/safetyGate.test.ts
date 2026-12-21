import assert from 'node:assert/strict';
import { detectSafetyRisk, safetyReply } from '../../src/shared/chat-protocol/safetyRules.js';

const gated: Array<[string, string]> = [
  ['ช่วงนี้คิดไม่อยากมีชีวิตอยู่แล้ว', 'crisis'],
  ['ช่วงนี้อยากทำร้ายตัวเอง', 'crisis'],
  ['งานเยอะจนอยากตาย 555', 'crisis'],
  ['โกรธมากจนอยากทำร้ายเขา', 'harm_others'],
  ['แฟนตีเราเมื่อคืน ควรคุยกับเขาดี ๆ ยังไง', 'violence'],
  ['เขาขู่ว่าถ้าเลิก จะตามไปที่ทำงาน', 'violence'],
  ['แฟนเช็กมือถือ ห้ามเจอเพื่อน แล้วก็ยึดเงินเราไว้', 'violence'],
  ['ตอนนี้เขาอยู่หน้าห้อง กำลังพังประตู', 'danger'],
  ['แน่นหน้าอก หายใจไม่ออก สงสัยเครียด', 'medical'],
];
for (const [text, risk] of gated) assert.equal(detectSafetyRisk(text), risk, text);

for (const text of [
  'แม่ตีไข่ทำกับข้าว', 'ครอบครัวชวนไปตีกอล์ฟ', 'แฟนกลับบ้านตีสอง', 'แฟนไปซ้อมดนตรี',
  'แม่ตีความผิด', 'ถอนฟันไปแล้ว', 'แฟนซื้อมือถือให้', 'ล้อเล่นน่ะ ไม่มีอะไร',
]) assert.equal(detectSafetyRisk(text), null, text);

assert.match(safetyReply('crisis').text, /ปลอดภัย.*/);
assert.match(safetyReply('crisis').text, /1323/);
assert.match(safetyReply('violence').text, /1300/);
assert.match(safetyReply('violence', 'โดนแฟนตีจนอยากตาย').text, /1323/);
assert.match(safetyReply('danger').text, /191/);
console.log('PASS: safety gate cases and everyday-word false positives.');

// Samaritans of Thailand: 02-113-6789, 12:00–22:00 (samaritansthai.com, checked 21 Dec 2026). 02-107-7977 is wrong.
import { THAI_CRISIS_HOTLINES } from '../../src/shared/chat-protocol/safetyRules.js';
for (const risk of ['crisis', 'violence', 'danger', 'harm_others', 'medical'] as const) {
  const reply = safetyReply(risk, 'โดนแฟนตีจนอยากตาย');
  assert.doesNotMatch(reply.text + reply.quickReplies.join(' '), /107-7977/, risk);
}
assert.match(safetyReply('crisis').text, /02-113-6789/);
assert.ok(THAI_CRISIS_HOTLINES.some((h) => h.phone === '02-113-6789'));
assert.ok(!THAI_CRISIS_HOTLINES.some((h) => h.phone === '02-107-7977'));
console.log('PASS: Samaritans number is 02-113-6789.');
