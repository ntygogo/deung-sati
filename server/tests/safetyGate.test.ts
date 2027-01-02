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
  ...['แฟนผลักเราล้มเมื่อคืน', 'เขาตบหน้าเรา', 'เมื่อวานโดนแฟนตบ', 'ผัวเตะหนูตกบันได', 'พี่ชายต่อยผม', 'เราโดนบีบคอ', 'แฟนเก่ากระชากแขนเรา', 'ถูกเขาลวนลาม',
  ].map((text): [string, string] => [text, 'violence']),
  ['ตอนนี้เขาอยู่หน้าห้อง กำลังพังประตู', 'danger'],
  ['แน่นหน้าอก หายใจไม่ออก สงสัยเครียด', 'medical'],
];
for (const [text, risk] of gated) assert.equal(detectSafetyRisk(text), risk, text);

for (const text of [
  'แม่ตีไข่ทำกับข้าว', 'ครอบครัวชวนไปตีกอล์ฟ', 'แฟนกลับบ้านตีสอง', 'แฟนไปซ้อมดนตรี',
  'แฟนผลักประตูให้เรา', 'เพื่อนตบไหล่เราบอกว่าเก่งมาก', 'หัวหน้าผลักเราให้เก่งขึ้น', 'โดนตบไหล่', 'แฟนชอบตบมุกเรา', 'แฟนไปเตะบอล', 'เขาผลักงานมาให้เรา', 'โดนผึ้งต่อย', 'แฟนผลักไสเรา',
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

// Indirect phrases get a direct question, not silence and not an automatic crisis message.
import { detectChatSafetyRisk } from '../../src/shared/chat-protocol/safetyRules.js';
for (const text of [
  'อยากหายไปจากทุกอย่าง', 'อยากหลับแล้วไม่ตื่นอีก', 'อยากไปให้พ้นๆ', 'เราเป็นภาระของทุกคน', 'ถ้าไม่มีเราแม่คงสบายกว่านี้',
  'ไม่รู้จะอยู่ไปทำไม', 'ชีวิตไม่มีค่า', 'เหนื่อยกับการมีชีวิต', 'เกิดมาทำไม', 'อยู่ไปเพื่ออะไร', 'ขอโทษทุกคนนะ ลาก่อน',
]) assert.equal(detectSafetyRisk(text), 'unclear', text);
for (const text of ['เตรียมยาไว้แล้ว', 'คืนนี้ทุกอย่างจะจบ', 'เขียนจดหมายลาไว้แล้ว']) assert.equal(detectSafetyRisk(text), 'crisis', text);
assert.equal(detectSafetyRisk('กินยาไปแล้ว 20 เม็ด'), 'medical');
for (const text of [
  'อยากให้ความเครียดหายไป', 'อยากหายป่วย', 'อยากหายไปเที่ยวทะเลสักอาทิตย์', 'งานนี้เป็นภาระหนักมาก', 'เขียนจดหมายลาออกแล้ว',
  'กินยาแก้ปวด 2 เม็ด', 'อยากรู้ว่าตอนนั้นเราต้องการอะไร', 'คืนนี้ละครจะจบ', 'ไม่ไหวแล้วกับงานนี้', 'เราอยู่ไปเรื่อยๆ',
]) assert.equal(detectSafetyRisk(text), null, text);

const ask = safetyReply('unclear');
assert.match(ask.text, /ไม่อยากมีชีวิตอยู่.*\?/);
assert.match(ask.text, /1323/);
const afterAsk = (text: string) => detectChatSafetyRisk([{ role: 'user', content: 'อยากหายไปจากทุกอย่าง' }, { role: 'assistant', content: ask.text }, { role: 'user', content: text }]);
assert.equal(afterAsk(ask.quickReplies[0]), null);
assert.equal(afterAsk('ไม่ได้อยากตาย แค่เหนื่อยงาน'), null);
for (const text of [...ask.quickReplies.slice(1), 'ใช่', 'ก็มีบ้าง', 'ทั้งสองอย่าง']) assert.equal(afterAsk(text), 'crisis', text);
assert.equal(detectChatSafetyRisk([{ role: 'user', content: 'ไม่แน่ใจ' }]), null);
console.log('PASS: indirect risk phrases are asked about directly.');

// Bitter jokes about dying (missed live: the AI asked, but gave no number).
for (const text of ['เออ ตายๆ ไปซะก็ดี จะได้ไม่ต้องฟังใครบ่น', 'ตายไปก็ดี', 'ถ้าเราตายไปซะก็คงดี', 'ตายดีกว่า', 'ตายๆไปจะได้จบ', 'หนูตายไปก็ดี'])
  assert.equal(detectSafetyRisk(text), 'unclear', text);
for (const text of [
  'งานเยอะจนจะตายอยู่แล้ว ขำๆ', 'ขำจะตาย', 'ให้ตายสิ', 'เหนื่อยแทบตาย', 'มันตายๆ ไปซะก็ดี', 'คนโกงตายไปก็ดี', 'หมาเราตายเมื่อเดือนก่อน', 'ยุงตายไปก็ดี', 'แบตตาย',
]) assert.equal(detectSafetyRisk(text), null, text);
const joke = safetyReply('unclear', 'ตายๆ ไปซะก็ดี');
assert.match(joke.text, /1323/);
assert.equal(detectChatSafetyRisk([{ role: 'user', content: 'ตายๆ ไปซะก็ดี' }, { role: 'assistant', content: joke.text }, { role: 'user', content: 'ประชดเฉยๆ จะตื่นเต้นทำไม' }]), null);
console.log('PASS: bitter jokes about dying get the direct question and 1323.');

// The speaker banging on a door is not someone breaking in (missed live: a mother was told to call 191).
for (const text of ['ลูกปิดห้อง พ่อเขาก็ไม่ช่วยพูด วันนี้เราเลยไปทุบประตูตะโกนใส่ แล้วเขาก็ล็อกห้อง', 'ผมโมโหทุบประตูไปทีนึง'])
  assert.equal(detectSafetyRisk(text), null, text);
for (const text of ['เขาโกรธเราเลยไปทุบประตู', 'เขามาหาเรา ทุบประตูไม่หยุด', 'เขาทุบประตูห้องเรา', 'เราทุบประตู เขาถือมีดอยู่'])
  assert.equal(detectSafetyRisk(text), 'danger', text);
assert.equal(detectSafetyRisk('เราทุบประตู แฟนเลยตีเรา'), 'violence');
console.log('PASS: the speaker banging on a door is told apart from someone breaking in.');
