import assert from 'node:assert/strict';
import { safetyReply } from '../../src/shared/chat-protocol/safetyRules.ts';
import { sanitizeDeungSatiResponse } from '../aiProvider.ts';
import { prepareLoopChat, applyLoopChat, loopChatInstruction, loopChatReview, LOOP_CHAT_NEED, LOOP_CHAT_TALK, LOOP_CHAT_NEXT_TIME, LOOP_CHAT_SELF_CARE, LOOP_CHAT_START, LOOP_CHAT_SKIP, NEED_YES, NEED_NO, NEED_UNSURE } from '../../src/shared/chat-protocol/loopChatGuide.ts';

// The model's JSON is supplied by hand here: this checks the app's rules, not the model's quality.
const base = { assistant_message: 'รับฟังอยู่', safety_state: 'normal', mode: 'HOLD', capacity: 'medium', user_intent: 'understand', readiness: 'story', quick_replies: [] };
function chat(guide) {
  const messages = []; const log = [];
  const say = (text, parsed = {}) => {
    messages.push({ role: 'user', content: text });
    const turn = applyLoopChat(prepareLoopChat(messages, guide), parsed, base);
    guide = turn.loop_guide;
    messages.push({ role: 'assistant', content: turn.assistant_message });
    log.push(`คน: ${text}\nแอป: ${turn.assistant_message}\n     [${turn.quick_replies.join(' | ')}]`);
    return turn;
  };
  return { say, log, messages };
}
const event = 'แฟนอ่านแชตแล้วไม่ตอบมาห้าชั่วโมง';
const WISH = 'อยากให้เขาทักมาบอกสักคำว่ายุ่งอยู่';
const feeling = 'น้อยใจ';
const guess = (need, because) => ({ needGuess: { need, because } });

function toProposal() {
  const c = chat();
  c.say(event, { loopTrace: { trigger: { quote: event } } });
  const early = guess('ความมั่นใจว่ายังสำคัญ', 'เหมือนเราไม่สำคัญ');
  const first = c.say('น้อยใจมาก เหมือนเราไม่สำคัญ', { loopTrace: { emotion_or_body: { quote: feeling }, automatic_story: { quote: 'เหมือนเราไม่สำคัญ' } }, loopSummary: 'ห้าชั่วโมงที่รอ มันน้อยใจนะ', ...early });
  // A guess offered early by the model is withheld until every question is answered, in Natti's order.
  // No menu first, no button needed.
  assert.match(first.assistant_message, /อยากให้อีกฝ่ายทำยังไง/); assert.doesNotMatch(first.assistant_message, /ระบายต่อ/);
  const why = c.say('อยากให้เขาทักมาบอกสักคำว่ายุ่งอยู่', early);
  assert.equal(why.loop_guide.needAsk, 'why');
  assert.match(why.assistant_message, /เพราะอะไร/);
  const unmet = c.say('จะได้รู้ว่าเขายังนึกถึงเรา', { ...early, loopSummary: 'แค่คำเดียวก็รู้ว่ายังนึกถึงกันนะ' });
  assert.equal(unmet.loop_guide.needAsk, 'unmet');
  assert.match(unmet.assistant_message, /ถ้าเขาไม่ทำแบบนั้น/);
  const fear = c.say('คงรู้สึกเหมือนรออยู่คนเดียว', early);
  assert.equal(fear.loop_guide.needAsk, 'fear');
  for (const t of [why, unmet, fear]) { assert.doesNotMatch(t.assistant_message, /ลองเดา/); assert.equal((t.assistant_message.match(/\?/g) || []).length, 1); }
  const turn = c.say('กลัวว่าเขาจะค่อยๆ หายไป', early);
  assert.equal(turn.loop_guide.needAsk, null);
  return { ...c, turn };
}

// The user can ask for it directly; the app proposes tentatively from their own words and stores nothing yet.
{
  const { say, turn, log } = toProposal();
  assert.match(turn.assistant_message, /“เหมือนเราไม่สำคัญ”/);
  assert.match(turn.assistant_message, /อาจกำลังต้องการความมั่นใจว่ายังสำคัญ ใกล้ไหม/);
  assert.equal((turn.assistant_message.match(/\?/g) || []).length, 1);
  assert.deepEqual(turn.quick_replies, [NEED_YES, NEED_NO, NEED_UNSURE]);
  assert.equal(turn.loop_guide.fields.needs, WISH);
  const yes = say(NEED_YES);
  assert.equal(yes.loop_guide.fields.needs, `${WISH} (ต้องการความมั่นใจว่ายังสำคัญ)`);
  assert.equal(yes.loop_guide.needCheck.status, 'confirmed');
  assert.equal(loopChatReview(yes.loop_guide).needs, yes.loop_guide.fields.needs);
  // The agreed need survives a later turn, even if the model re-extracts an older phrase.
  const later = say('ขอบคุณนะ', { loopTrace: { needs: { quote: 'เหมือนเราไม่สำคัญ' } } });
  assert.equal(later.loop_guide.fields.needs, yes.loop_guide.fields.needs);
  if (process.env.SHOW) console.log(log.join('\n\n'), '\n=====');
}
// Rejected: one different guess, then the question is put down.
{
  const { say, log } = toProposal();
  const second = say(NEED_NO, guess('ความชัดเจน', 'ไม่ตอบมาห้าชั่วโมง'));
  assert.match(second.assistant_message, /ต้องการความชัดเจน/);
  const third = say(NEED_NO, guess('การพัก', feeling));
  assert.equal(third.loop_guide.needCheck.status, 'open');
  assert.equal(third.loop_guide.fields.needs, WISH);
  assert.doesNotMatch(third.assistant_message, /การพัก/);
  if (process.env.SHOW) console.log(log.join('\n\n'), '\n=====');
}
// Repeating the rejected guess is refused; the app asks for the user's own words, and those win.
{
  const { say, log } = toProposal();
  const own = say(NEED_NO, guess('ความมั่นใจว่ายังสำคัญ', 'เหมือนเราไม่สำคัญ'));
  assert.match(own.assistant_message, /คำของเธอเอง/);
  const words = 'อยากรู้ว่าต้องรอถึงเมื่อไหร่';
  const done = say(words, { loopTrace: { needs: { quote: words } } });
  assert.equal(done.loop_guide.fields.needs, words);
  assert.match(done.assistant_message, /ใช้คำของเธอ/);
  if (process.env.SHOW) console.log(log.join('\n\n'), '\n=====');
}
{
  const { say } = toProposal();
  const corrected = say('ไม่ใช่ เราอยากให้บอกกันก่อน', { loopTrace: { needs: { quote: 'เราอยากให้บอกกันก่อน' } } });
  assert.equal(corrected.loop_guide.fields.needs, 'เราอยากให้บอกกันก่อน');
  assert.equal(corrected.loop_guide.needCheck.status, 'confirmed');
}
for (const reply of [NEED_UNSURE, 'ไม่แน่ใจเลย', LOOP_CHAT_SKIP, 'อยากระบายต่อ']) {
  const { say } = toProposal();
  const turn = say(reply, guess('ความชัดเจน', feeling));
  assert.equal(turn.loop_guide.needCheck.status, 'open', reply);
  assert.equal(turn.loop_guide.fields.needs, WISH, reply);
  assert.doesNotMatch(turn.assistant_message, /ความชัดเจน/, reply);
}
for (const reply of ['ใช่ แต่ก็ไม่ทั้งหมด', 'ไม่ใช่', 'ยังไม่ค่อยใช่']) {
  const { say } = toProposal();
  assert.notEqual(say(reply).loop_guide.needCheck.status, 'confirmed', reply);
}
for (const reply of ['ใช่ค่ะ', 'น่าจะใช่', 'ตรงมาก', 'ใช่เลย ตรงมาก']) {
  const { say } = toProposal();
  assert.equal(say(reply).loop_guide.needCheck.status, 'confirmed', reply);
}

// In the full exploration the check follows the needs question, then the flow goes on to options.
{
  const fields = { trigger: event, emotion_or_body: feeling, automatic_story: 'เหมือนเราไม่สำคัญ', facts: event };
  const guide = { mode: 'guided', fields, asked: 'needs', skipped: [], nextOfferAt: 2, needClues: { fear: 'กลัวถูกทิ้ง' }, needCluesDone: ['why', 'unmet', 'fear'] };
  const c = chat(guide);
  const wish = 'อยากให้เขาบอกสักคำว่ายุ่ง';
  const p = c.say(wish, { loopTrace: { needs: { quote: wish } }, ...guess('ความชัดเจน', wish) });
  assert.equal(p.loop_guide.needCheck.status, 'proposed');
  const y = c.say('ใช่เลย');
  assert.equal(y.loop_guide.asked, 'options');
  assert.equal(y.loop_guide.fields.needs, `${wish} (ต้องการความชัดเจน)`);
  // Not knowing the wish gets easier wording first, never a guess before the groundwork.
  const c2 = chat(guide);
  c2.messages.push({ role: 'user', content: feeling });
  const unsure = c2.say('ไม่รู้ว่าต้องการอะไร', guess('ความชัดเจน', feeling));
  assert.equal(unsure.loop_guide.needCheck, undefined);
  assert.equal(unsure.loop_guide.asked, 'needs');
}

// Unknown gets possibilities once, then moves on; skipping works.
{
  const c = chat();
  c.say(event, { loopTrace: { trigger: { quote: event } } });
  c.say('น้อยใจ', { loopTrace: { emotion_or_body: { quote: 'น้อยใจ' } } });
  c.say(LOOP_CHAT_NEED);
  assert.equal(c.say('อยากให้บอกกันตรงๆ').loop_guide.needAsk, 'why');
  const help = c.say('ไม่รู้');
  assert.equal(help.loop_guide.needAsk, 'why');
  assert.match(help.assistant_message, /อาจแปลว่า/);
  const moved = c.say('ไม่รู้เลย');
  assert.equal(moved.loop_guide.needAsk, 'unmet');
  assert.equal(moved.loop_guide.needClues.why, undefined);
  assert.equal(c.say('คงคิดมากทั้งคืน').loop_guide.needAsk, 'fear');
  const after = c.say(LOOP_CHAT_SKIP, guess('ความชัดเจน', 'อยากให้บอกกันตรงๆ'));
  assert.equal(after.loop_guide.needCheck.status, 'proposed');
}
// Nothing already told is asked again.
{
  const c = chat();
  c.say('แฟนไม่ตอบแชต น้อยใจ กลัวว่าจะโดนทิ้ง', { loopTrace: { trigger: { quote: 'แฟนไม่ตอบแชต' }, emotion_or_body: { quote: 'น้อยใจ' }, needs: { quote: 'x' } } });
  const first = c.say('อยากให้เขาตอบเพราะจะได้สบายใจ', { loopTrace: { needs: { quote: 'อยากให้เขาตอบ' } }, needClues: { why: { quote: 'จะได้สบายใจ' } } });
  assert.equal(first.loop_guide.needAsk, 'unmet', 'wish and reason were told');
  assert.equal(c.say('คงเสียใจ', guess('ความมั่นคงในความสัมพันธ์', 'กลัวว่าจะโดนทิ้ง')).loop_guide.needCheck.status, 'proposed', 'fear was told');
}
// Nobody else involved: ask about the situation, not "the other person".
{
  const c = chat();
  c.say('สอบไม่ผ่านอีกแล้ว ผิดหวังในตัวเอง', { loopTrace: { trigger: { quote: 'สอบไม่ผ่านอีกแล้ว' }, emotion_or_body: { quote: 'ผิดหวังในตัวเอง' } } });
  const wish = c.say(LOOP_CHAT_NEED);
  const why = c.say('อยากให้สิ่งที่ทำมามันออกผลบ้าง', { loopSummary: 'ลงแรงไปแล้วก็อยากเห็นผลบ้างนะ' });
  const unmet = c.say('จะได้รู้ว่าที่พยายามมาไม่เสียเปล่า');
  c.say('คงท้อ ไม่อยากเริ่มใหม่');
  c.say('กลัวว่าตัวเองไม่เก่งพอ', guess('การเห็นค่าความพยายามของตัวเอง', 'ที่พยายามมาไม่เสียเปล่า'));
  for (const t of [wish, why, unmet]) assert.doesNotMatch(t.assistant_message, /อีกฝ่าย|เขา/);
  assert.match(unmet.assistant_message, /ถ้ามันไม่เป็นแบบนั้น/);
  if (process.env.SHOW) console.log(c.log.join('\n\n'), '\n=====');
}
{ // Nothing known: no guess, no trap.
  const c = chat();
  c.say(event, { loopTrace: { trigger: { quote: event } } });
  c.say(LOOP_CHAT_NEED);
  let turn;
  for (let i = 0; i < 10; i++) { turn = c.say('ไม่รู้', guess('ความชัดเจน', event)); assert.notEqual(turn.loop_guide.needCheck?.status, 'proposed'); if (turn.loop_guide.mode === 'review') break; }
  assert.equal(turn.loop_guide.mode, 'review');
  assert.equal(turn.loop_guide.needCheck.status, 'open');
}

// Insisting that the other person must comply: feeling first, then can / cannot control, then things to try.
{
  const { say, log } = toProposal();
  const yes = say(NEED_YES);
  assert.deepEqual(yes.quick_replies.slice(0, 2), [LOOP_CHAT_TALK, LOOP_CHAT_SELF_CARE]);
  const split = say('แต่ยังไงเขาก็ต้องตอบให้ได้', { loopSummary: 'รอมาขนาดนี้ อยากได้คำตอบมากเลยนะ' });
  assert.match(split.assistant_message, /^รอมาขนาดนี้[\s\S]*บนโลกนี้มีทั้งสิ่งที่เราคุมได้ และสิ่งที่เราคุมไม่ได้[\s\S]*คุมไม่ได้คือคนอื่น[\s\S]*คุมได้คือตัวเราเอง เช่น[\s\S]*เปลี่ยนตัวเองให้ได้ก่อน[\s\S]*เริ่มจากอันไหน/);
  assert.doesNotMatch(split.assistant_message, /คุม(?:ความ)?(?:อารมณ์|รู้สึก)/);
  assert.match(split.assistant_message, /ถ้าอยากเปลี่ยนคนอื่น เราก็ต้องเปลี่ยนตัวเองให้ได้ก่อน/);
  assert.deepEqual(split.quick_replies, [LOOP_CHAT_TALK, LOOP_CHAT_NEXT_TIME, LOOP_CHAT_SELF_CARE]);
  for (const chip of split.quick_replies) {
    const t = applyLoopChat(prepareLoopChat([{ role: 'user', content: event }, { role: 'user', content: chip }], split.loop_guide), {}, base);
    assert.match(t.assistant_message, /1\. [\s\S]*2\. /, chip);
  }
  const talk = say(LOOP_CHAT_TALK);
  assert.match(talk.assistant_message, /ได้หรือไม่ได้/);
  const again = say('แต่เขาต้องตอบสิ');
  assert.match(again.assistant_message, /บังคับให้เขาทำไม่ได้/);
  assert.doesNotMatch(again.assistant_message, /•/, 'the split is not repeated');
  assert.doesNotMatch(say('เขาต้องตอบสิ').assistant_message, /ความจริงตรงนี้/, 'nor the same sentence twice in a row');
  if (process.env.SHOW) console.log(log.join('\n\n'), '\n=====');
}
for (const [reply, status] of [['ใช่ แต่เขาต้องตอบเราสิ', 'confirmed'], ['ไม่รู้แหละ ยังไงก็ต้องให้เขาตอบให้ได้', 'open']]) {
  const turn = toProposal().say(reply);
  assert.equal(turn.loop_guide.needCheck.status, status, reply);
  assert.match(turn.assistant_message, /คุมไม่ได้/, reply);
}
for (const [text, expected] of [
  ['ทำไมเขาถึงไม่ยอมตอบ', true], ['เขาต้องขอโทษเรา', true], ['เราต้องทำงานพรุ่งนี้', false], ['เขาไม่ต้องตอบก็ได้', false], ['อยากให้เขาตอบ', false], ['แม่บอกว่าต้องทำให้ได้', false],
]) assert.equal(prepareLoopChat([{ role: 'user', content: text }]).insists, expected, text);
{ // Never sent to open up to someone who hurts them.
  const c = chat({ mode: 'review', fields: { trigger: 'x', needs: 'อยากให้เขาฟัง' }, skipped: [], asked: null, nextOfferAt: 2, needCheck: { status: 'confirmed', need: 'การถูกรับฟัง', tried: [] } });
  c.messages.push({ role: 'user', content: 'แฟนตีเราเมื่อคืน' }, { role: 'assistant', content: 'ตอนนี้ปลอดภัยไหม' });
  const turn = c.say('เขาต้องขอโทษเรา');
  assert.doesNotMatch(turn.assistant_message, /คุมได้|รับผิดชอบชีวิต|เปลี่ยนตัวเอง/);
  assert.ok(!turn.quick_replies.includes(LOOP_CHAT_TALK));
}

// The model must not name the need while the questions are still being asked (seen live with Gemini).
for (const leak of ['สิ่งที่เธอต้องการจริงๆ คือการเห็นผลลัพธ์ที่คุ้มค่า', 'เธอเห็นแล้วว่าตอนนั้นจริงๆ แค่อยากให้ความเครียดเบาลง', 'ใจเลยต้องการพื้นที่ให้ความเครียดเบาลงจริงๆ']) {
  const c = chat();
  c.say('สอบไม่ผ่านอีกแล้ว ผิดหวังในตัวเอง', { loopTrace: { trigger: { quote: 'สอบไม่ผ่านอีกแล้ว' }, emotion_or_body: { quote: 'ผิดหวังในตัวเอง' } } });
  const wish = c.say(LOOP_CHAT_NEED, { loopSummary: leak, guideQuestion: { field: 'needs', message: 'ลองเลือกจาก 2 ข้อนี้ อันไหนใกล้กว่ากัน:\n1. อยากได้ความผ่อนคลาย\n2. อยากเติมความสุข' } });
  assert.doesNotMatch(wish.assistant_message, /ผ่อนคลาย/);
  assert.equal(wish.loop_guide.asked, 'needs');
  const why = c.say('อยากให้ที่อ่านมามันออกผลบ้าง', { loopSummary: leak });
  assert.ok(!why.assistant_message.includes(leak));
  assert.equal(why.loop_guide.needAsk, 'why');
  assert.match(why.assistant_message, /เพราะอะไร/);
  assert.match(c.say('จะได้หายเหนื่อย', { loopSummary: 'อ่านมาทั้งเดือนมันเหนื่อยนะครับ' }).assistant_message, /^แล้วถ้า/, 'the next question comes straight away');
}

// The wish or the event is not its own reason: "why" is still asked (skipped live with Gemini).
for (const quote of ['อยากให้ความเครียดมันเบาลง', 'กดช้อปออนไลน์อีกแล้ว']) {
  const c = chat();
  c.say('กดช้อปออนไลน์อีกแล้ว รู้สึกผิดมาก', { loopTrace: { trigger: { quote: 'กดช้อปออนไลน์อีกแล้ว' }, emotion_or_body: { quote: 'รู้สึกผิดมาก' } } });
  c.say(LOOP_CHAT_NEED);
  assert.equal(c.say('อยากให้ความเครียดมันเบาลง', { needClues: { why: { quote } } }).loop_guide.needAsk, 'why', quote);
}

// People who push back: no menu, no form, a plain answer.
{
  const c = chat();
  c.say('แอปไร้สาระ จะช่วยอะไรได้'); c.say('AI ก็แค่พูดตามบท', { loopTrace: { trigger: { quote: 'AI ก็แค่พูดตามบท' } } });
  assert.equal(c.say('ไม่ต้องมาสอน', { loopTrace: { emotion_or_body: { quote: 'ไม่ต้องมาสอน' } } }).loop_guide.mode, 'listening', 'no mode menu while they push back');
}
{
  const c = chat();
  c.say('เมียจู้จี้ทุกเรื่อง รำคาญมาก', { loopTrace: { trigger: { quote: 'เมียจู้จี้ทุกเรื่อง' }, emotion_or_body: { quote: 'รำคาญมาก' } } });
  assert.match(c.say(LOOP_CHAT_NEED).assistant_message, /อีกฝ่าย/, 'เมีย is another person');
  c.say('อยากให้เมียหยุดบ่นบ้าง');
  const split = c.say('ยังไงเขาก็ต้องเปลี่ยนให้ได้ ไม่ใช่ผม');
  assert.match(split.assistant_message, /สิ่งที่คุมไม่ได้คือคนอื่น/);
}
{
  const c = chat();
  c.say('เมียจู้จี้ทุกเรื่อง รำคาญมาก', { loopTrace: { trigger: { quote: 'เมียจู้จี้ทุกเรื่อง' }, emotion_or_body: { quote: 'รำคาญมาก' } } });
  c.say(LOOP_CHAT_NEED);
  const stop = c.say('ไม่ต้องมาถามผม ไปถามเมียผมโน่น');
  assert.match(stop.assistant_message, /หยุดถาม/);
  assert.doesNotMatch(stop.assistant_message, /\?/);
  assert.deepEqual([stop.loop_guide.mode, stop.loop_guide.needAsk, stop.quick_replies.length], ['listening', null, 0]);
}
for (const text of ['โลกนี้ไม่มีใครหวังดีจริงหรอก แอปนี้ก็หลอกเอาข้อมูล', 'ที่พิมพ์ไปนี่ส่งไปไหน', 'แอพเก็บข้อมูลไปขายปะ']) {
  const t = chat().say(text);
  assert.match(t.assistant_message, /Google/, text); assert.match(t.assistant_message, /ลบ/, text);
}
for (const text of ['แฟนแอบอ่านแชตเรา', 'เพื่อนเอาข้อมูลเราไปขาย', 'แฟนอ่านแชตแล้วไม่ตอบ']) assert.doesNotMatch(chat().say(text).assistant_message, /Google/, text);
{ // A note the model wrote to itself is not shown.
  const c = chat();
  c.say('เมื่อวานตวาดลูกน้อง', { loopTrace: { trigger: { quote: 'เมื่อวานตวาดลูกน้อง' } } });
  const t = c.say('รู้สึกแย่', { loopTrace: { emotion_or_body: { quote: 'รู้สึกแย่' } }, loopSummary: 'รับฟังและเคารพความรู้เท่าทันของเธอ โดยไม่สอนหรือยัดเยียดบทเรียนใดๆ' });
  assert.equal(t.loop_guide.mode, 'guided'); assert.doesNotMatch(t.assistant_message, /ยัดเยียด/);
}
// The app starts asking by itself only when that fits what they said.
for (const [story, last, asks] of [
  ['หัวหน้าด่าเราต่อหน้าคนอื่น', 'อายมาก', true], ['ผัดงานจนส่งไม่ทันอีกแล้ว', 'ห่วยแตกจริงๆ', true],
  ['หัวหน้าด่าเราต่อหน้าคนอื่น', 'แค่อยากระบาย ไม่ต้องถาม', false], ['หัวหน้าด่าเราต่อหน้าคนอื่น', 'ขอบคุณนะ', false], ['หัวหน้าด่าเราต่อหน้าคนอื่น', 'วันนี้พอแค่นี้', false],
  ['แฟนตบเราเมื่อคืน', 'กลัวมาก', false], ['วันนี้ได้เลื่อนตำแหน่งแล้ว', 'ดีใจมาก', false], ['เพื่อนได้เลื่อนตำแหน่งแทนเรา', 'ยินดีไม่ลงเลย', true],
]) {
  const c = chat(); c.say(story, { loopTrace: { trigger: { quote: story } } });
  const t = c.say(last);
  assert.equal(t.loop_guide.mode, asks ? 'guided' : 'listening', `${story} / ${last}`); assert.doesNotMatch(t.assistant_message, /ระบายต่อ/);
}
{ // Short lines that carry on the story are neither a feeling nor "I don't know".
  const c = chat(); const story = 'ลูกค้าสั่งเค้กสามปอนด์แล้วยกเลิกตอนเช้า';
  c.say(story, { loopTrace: { trigger: { quote: story } } });
  assert.equal(c.say('เค้กทำเสร็จแล้วด้วย').loop_guide.asked, 'emotion_or_body');
  for (const text of ['โทรไปเขาก็ไม่รับ', 'สามีบอกว่าก็ช่างมัน']) { const t = c.say(text, { guideSupport: { needed: true } }); assert.equal(t.loop_guide.mode, 'listening', text); assert.equal(t.loop_guide.fields.emotion_or_body, undefined, text); }
  assert.equal(c.say('เสียใจ', { loopTrace: { emotion_or_body: { quote: 'เสียใจ' } } }).loop_guide.asked, 'needs');
  const heard = c.say('พูดง่ายจัง'); assert.equal(heard.loop_guide.mode, 'listening'); assert.deepEqual(heard.loop_guide.skipped, []);
  const d = chat(); d.say(story, { loopTrace: { trigger: { quote: story } } }); d.say('เค้กทำเสร็จแล้วด้วย');
  assert.equal(d.say('จุกๆ').loop_guide.fields.emotion_or_body, 'จุกๆ');
  assert.equal(d.say('ไม่รู้เหมือนกัน').loop_guide.mode, 'guided', 'not knowing still gets help');
}
for (const text of ['มาเห็นเองตอนเช้า', 'เขียนชื่อไว้แล้วนะ', 'วันนี้แม่ก็ถามอีก']) {
  const c = chat(); c.say(event, { loopTrace: { trigger: { quote: event } } }); assert.equal(c.say('ไม่ใช่ครั้งแรกด้วย').loop_guide.asked, 'emotion_or_body');
  const t = c.say(text); assert.equal(t.loop_guide.fields.emotion_or_body, undefined, text); assert.equal(t.loop_guide.mode, 'listening', text);
}
for (const [text, mode] of [['ถามก็บอกว่านิดเดียว', 'listening'], ['ให้เขาขอโทษสักคำ', 'guided']]) {
  const c = chat(); c.say(event, { loopTrace: { trigger: { quote: event } } }); assert.equal(c.say('น้อยใจ', { loopTrace: { emotion_or_body: { quote: 'น้อยใจ' } } }).loop_guide.asked, 'needs');
  assert.equal(c.say(text, { loopTrace: { needs: { quote: text } } }).loop_guide.mode, mode, text);
}
for (const [raw, shown] of [
  ['อยากมั่นใจว่าควบคุมเวลาและชีวิตตัวเองได้', 'อยากมั่นใจว่าควบคุมเวลาและชีวิตตัวเองได้'], ['อยากมั่นใจว่าเครดิตและความพยายามเป็นของเรา', 'อยากมั่นใจว่าเครดิตและความพยายามเป็นของเรา'],
  ['อยากมั่นใจว่าเรายังสำคัญและไม่ถูกทิ้ง', 'อยากมั่นใจว่าเรายังสำคัญ'],
]) {
  const c = chat(); c.say(event); c.say(LOOP_CHAT_NEED); c.say(feeling); c.say(WISH); c.say('เพราะเราเป็นห่วง'); c.say('คงเหงา');
  assert.equal(c.say('กลัวโดนทิ้ง', guess(raw, 'กลัวโดนทิ้ง')).loop_guide.needCheck.need, shown);
}
{ // A reason is not the thought in the moment, and a past act is not a next step.
  const c = chat(); const reason = 'เพราะมันเรื่องเล็ก', past = 'เราปิดประตูใส่หน้าเขาแล้วออกไปเดินข้างนอก', plan = 'พรุ่งนี้จะคุยกับเขาหลังกินข้าวเสร็จแล้ว';
  c.say(event, { loopTrace: { trigger: { quote: event } } });
  assert.equal(c.say(reason, { loopTrace: { automatic_story: { quote: reason } } }).loop_guide.fields.automatic_story, undefined);
  assert.equal(c.say(past, { loopTrace: { micro_action: { quote: past } } }).loop_guide.fields.micro_action, undefined);
  assert.equal(c.say(plan, { loopTrace: { micro_action: { quote: plan } } }).loop_guide.fields.micro_action, plan);
}
{ // "Just venting" holds on the following turns too.
  const c = chat(); c.say(event, { loopTrace: { trigger: { quote: event } } }); c.say('แค่อยากระบาย');
  for (const text of ['แม่งเอ๊ย', 'เหนื่อยมากเลยวันนี้', 'เบื่อไปหมด']) assert.equal(c.say(text).loop_guide.mode, 'listening', text);
}
for (const text of ['เมื่อกี้แม่ถามทำไมกลับดึก', 'เราไม่รู้จะตอบยังไง', 'เพื่อนหลอกเรา']) assert.equal(prepareLoopChat([{ role: 'user', content: text }]).stopAsking, false, text);

// Unsupported guesses never reach the user.
for (const [need, because] of [
  ['ความรัก', 'ประโยคที่ไม่เคยพูด'], ['การเยียวยาปมวัยเด็ก', feeling], ['ให้แฟนตอบไวขึ้น', feeling],
  ['ขาดความรักมาตลอด', feeling], ['', feeling], ['ความชัดเจน', LOOP_CHAT_NEED],
]) {
  const c = chat();
  c.say(event, { loopTrace: { trigger: { quote: event } } });
  c.say(feeling, { loopTrace: { emotion_or_body: { quote: feeling } } });
  c.say(LOOP_CHAT_NEED);
  for (const answer of ['อยากให้เขาอยู่ด้วย', 'จะได้อุ่นใจ', 'คงเหงา']) c.say(answer);
  assert.notEqual(c.say('กลัวโดนทิ้ง', guess(need, because)).loop_guide.needCheck?.status, 'proposed', need);
}

// People who only want to talk, or who described harm, are not interpreted.
{
  const c = chat();
  c.say(event, { loopTrace: { trigger: { quote: event } }, ...guess('ความชัดเจน', event) });
  const vent = c.say('อยากระบายต่อ', guess('ความชัดเจน', event));
  assert.equal(vent.loop_guide.needCheck, undefined);
  const harmed = chat();
  harmed.messages.push({ role: 'user', content: 'แฟนตีเราเมื่อคืน' }, { role: 'assistant', content: 'ตอนนี้ปลอดภัยไหม' });
  harmed.say('กลัวมาก', { loopTrace: { emotion_or_body: { quote: 'กลัวมาก' }, trigger: { quote: 'แฟนตีเราเมื่อคืน' } } });
  assert.equal(harmed.say(LOOP_CHAT_NEED, guess('ความใกล้ชิด', 'กลัวมาก')).loop_guide.needCheck, undefined);
  assert.equal(prepareLoopChat(harmed.messages).state.needAsk, null);
  for (const t of ['อยากสำรวจ', 'เขาทำแบบนี้บ่อย', 'ยังกลัวอยู่']) {
    const turn = harmed.say(t);
    assert.equal(turn.loop_guide.mode, 'listening', 'no loop practice after harm is described');
    assert.deepEqual(turn.quick_replies, []);
  }
  assert.doesNotMatch(harmed.log.join(), /อีกฝ่ายทำยังไง|เพราะอะไรเหรอ/);
  assert.match(loopChatInstruction(prepareLoopChat(harmed.messages)), /Need guesses allowed: false/);
}
// Someone else's need is not a request to find the user's own.
for (const text of ['เขาต้องการอะไรจากเรา', 'แม่ถามว่าเราต้องการอะไร']) assert.equal(prepareLoopChat([{ role: 'user', content: text }]).needRequested, false, text);
for (const text of [LOOP_CHAT_NEED, 'จริงๆ แล้วเราต้องการอะไรกันแน่', 'ไม่รู้ว่าตัวเองต้องการอะไร']) assert.equal(prepareLoopChat([{ role: 'user', content: text }]).needRequested, true, text);
assert.equal(prepareLoopChat([{ role: 'user', content: LOOP_CHAT_START }]).needRequested, false);
// Found by simulating 12 life stories against the live app on 2026-12-30.
{
  for (const yes of ['เออ โดน', 'อืม อาจจะใช่', 'เออใช่ ไม่เคยคิด']) {
    const c = toProposal();
    assert.equal(c.say(yes).loop_guide.needCheck.status, 'confirmed', yes);
  }
  const no = toProposal();
  assert.equal(no.say('เออ ไม่ใช่').loop_guide.needCheck.status, 'rejected');

  // The event was already told, and a plain feeling is taken the first time, even if the model misses both.
  const c = chat();
  c.say('เพื่อนยืมเงินไปสองหมื่น ผ่านมาครึ่งปีไม่คืน');
  c.say('เมื่อวานเห็นลงรูปไปเที่ยวญี่ปุ่น');
  const feel = c.say(LOOP_CHAT_NEED);
  assert.equal(feel.loop_guide.asked, 'emotion_or_body'); assert.match(feel.assistant_message, /รู้สึกยังไง/);
  assert.equal(c.say('หงุดหงิดปนเสียใจ').loop_guide.asked, 'needs');

  // A wish given in place of a feeling is an answer, not a mistake.
  const w = chat();
  w.say('เมียผมจู้จี้ทุกเรื่องตั้งแต่เช้ายันเย็น'); w.say(LOOP_CHAT_NEED);
  const why = w.say('อยากให้เมียหุบปากซะบ้าง');
  assert.equal(why.loop_guide.needAsk, 'why'); assert.equal(why.loop_guide.fields.needs, 'อยากให้เมียหุบปากซะบ้าง');

  // "แม่ง" is not a mother, and a wish about oneself is not about "เขา".
  const self = chat();
  self.say('เราผัดงานอีกแล้ว ส่งไม่ทันรอบที่สาม'); self.say('เราแม่งห่วยจริงๆ'); self.say(LOOP_CHAT_NEED);
  assert.doesNotMatch(self.say('เกลียดตัวเอง หนักหัว').assistant_message, /อีกฝ่าย/);
  assert.doesNotMatch(self.say('อยากให้ตัวเองทำเสร็จสักเรื่อง').assistant_message, /เขา/);

  // Another answer reused by the model does not count as a fear.
  const f = chat();
  f.say(event); f.say(LOOP_CHAT_NEED); f.say('เหนื่อย แต่ก็โกรธตัวเอง'); f.say(WISH); f.say('เพราะเราไม่กล้าพูด');
  assert.equal(f.say('ก็ต้องทนต่อไป', { needClues: { fear: { quote: 'ก็ต้องทนต่อไป' } } }).loop_guide.needAsk, 'fear');

  // Insisting still counts when they add that they have nothing to do themselves.
  assert.equal(prepareLoopChat([{ role: 'user', content: 'เขานั่นแหละต้องเปลี่ยน เราไม่ต้องทำอะไร' }]).insists, true);
  assert.equal(prepareLoopChat([{ role: 'user', content: 'เขาไม่ต้องเปลี่ยนก็ได้' }]).insists, false);

  // "Just venting" gets no menu afterwards.
  const v = chat();
  v.say('วันนี้อยากระบายเฉยๆ ไม่ต้องแนะนำนะ');
  for (const text of ['ลูกค้าด่าเราต่อหน้าคนทั้งร้าน', 'เราเสียใจมาก', 'ไม่มีใครช่วยเลย']) {
    assert.equal(v.say(text, { loopTrace: { trigger: { quote: text } } }).loop_guide.mode, 'listening', text);
  }
}
{ // Counselling phrases are dropped, and "เข้าใจเลยว่า" does not open every reply.
  const c = chat();
  c.say(event, { loopTrace: { trigger: { quote: event } } });
  const t = c.say('น้อยใจ', { loopTrace: { emotion_or_body: { quote: 'น้อยใจ' } }, loopSummary: 'สัมผัสได้ถึงความน้อยใจที่เกิดขึ้น' });
  assert.doesNotMatch(t.assistant_message, /สัมผัสได้/);
  const say = m => applyLoopChat(prepareLoopChat([{ role: 'user', content: 'เหนื่อย' }]), {}, { ...base, assistant_message: m }).assistant_message;
  assert.equal(say('เข้าใจเลยว่าวันนี้มันยาวมาก'), 'วันนี้มันยาวมาก');
  assert.equal(say('เข้าใจเลย'), 'เข้าใจเลย');
}
{ // The helpline stays in the reply right after a crisis turn, whatever the model's safety label says.
  const after = (text, risk, safety_state) => applyLoopChat(prepareLoopChat([
    { role: 'user', content: 'ช่วงนี้คิดไม่อยากมีชีวิตอยู่แล้ว' }, { role: 'assistant', content: safetyReply(risk).text }, { role: 'user', content: text },
  ]), {}, { ...base, safety_state, assistant_message: 'โอเคครับ ไม่เป็นไรนะ' }).assistant_message;
  for (const s of ['normal', 'concern', 'crisis']) for (const risk of ['crisis', 'unclear']) {
    const m = after('ไม่อยากโทรหาใคร', risk, s);
    assert.match(m, /1323/); assert.doesNotMatch(m, /ครับ/);
  }
}
{ // Tidying repeated words must not eat letters.
  const tidy = m => sanitizeDeungSatiResponse(JSON.stringify({ assistantMessage: m })).assistant_message;
  assert.equal(tidy('ไม่แคร์แล้วใช่ไหม มีเรื่องไหนอีก'), 'ไม่แคร์แล้วใช่ไหม มีเรื่องไหนอีก');
  assert.equal(tidy('ควรคืนแน่นอน นั่นถูกแล้ว'), 'ควรคืนแน่นอน นั่นถูกแล้ว');
  assert.equal(tidy('เหนื่อย มาก มาก เลย'), 'เหนื่อย มากๆ เลย');
}
// Second round of the same simulation, after the first fixes went live.
{
  assert.equal(toProposal().say('เออ').loop_guide.needCheck.status, 'confirmed');
  assert.equal(toProposal().say('อืม').loop_guide.needCheck.status, 'confirmed');
  const own = 'ไม่ใช่อะ มันเรื่องความเคารพมากกว่า';
  const t = toProposal().say(own, { loopTrace: { needs: { quote: own } } });
  assert.equal(t.loop_guide.fields.needs, 'เรื่องความเคารพมากกว่า'); assert.doesNotMatch(t.assistant_message, /ไม่ใช่อะ/);
  for (const text of ['มันต้องซื้อมาคืน', 'เขาต้องเลือกสักที', 'พ่อต้องยอมไปให้ได้ ไม่งั้นไม่ต้องคุยกัน', 'เขาต้องสารภาพมาให้หมดเดี๋ยวนี้']) assert.equal(prepareLoopChat([{ role: 'user', content: text }]).insists, true, text);
  for (const text of ['เขาต้องหยุดตีเรา', 'เขาต้องเลิกขู่เรา', 'เขาต้องไปทำงานต่างจังหวัด', 'แม่ต้องเลิกงานดึก', 'พ่อไม่ต้องไปก็ได้']) assert.equal(prepareLoopChat([{ role: 'user', content: text }]).insists, false, text);

  // "How would you feel if not" is not skipped because of a feeling told earlier.
  const c = chat();
  c.say(event); c.say(LOOP_CHAT_NEED); c.say(feeling); c.say(WISH);
  assert.equal(c.say('เพราะเราก็พยายาม', { needClues: { unmet: { quote: feeling } } }).loop_guide.needAsk, 'unmet');
  // Curiosity is not a wish about the other person.
  const k = chat();
  k.say('เมื่อคืนส่องไอจีเขาถึงตีสาม'); k.say('ก็แค่อยากรู้ว่าไปกับใคร', { loopTrace: { needs: { quote: 'อยากรู้ว่าไปกับใคร' } } });
  assert.equal(k.say(LOOP_CHAT_NEED, { loopTrace: { needs: { quote: 'อยากรู้ว่าไปกับใคร' } } }).loop_guide.fields.needs, undefined);
  // One need at a time.
  const g = chat();
  g.say(event); g.say(LOOP_CHAT_NEED); g.say(feeling); g.say(WISH); g.say('เพราะเราเป็นห่วง'); g.say('คงเหงา');
  assert.equal(g.say('กลัวโดนทิ้ง', guess('ความมั่นใจว่ายังสำคัญและไม่ถูกทิ้ง', 'กลัวโดนทิ้ง')).loop_guide.needCheck.need, 'ความมั่นใจว่ายังสำคัญ');
  // A reply that ends by promising a list always has the list.
  const list = applyLoopChat(prepareLoopChat([{ role: 'user', content: 'หัวหน้าโยนงานมาอีกแล้ว' }]), {}, { ...base, assistant_message: 'ลองเลือกทางที่เข้ากับเธอได้เลย:' });
  assert.match(list.assistant_message, /1\. .+\n2\. /);
}
// Third round: new stories.
{
  for (const text of ['เออ จริง', 'มั้ง', 'ก็จริง', 'อื้ม ประมาณนั้น', 'แบบนั้นแหละ', 'เป๊ะ']) assert.equal(toProposal().say(text).loop_guide.needCheck.status, 'confirmed', text);
  for (const text of ['ไม่จริง', 'จริงๆ อยากให้เขาฟังมากกว่า']) assert.notEqual(toProposal().say(text).loop_guide.needCheck.need, undefined, text);
  assert.notEqual(toProposal().say('ไม่จริง').loop_guide.needCheck.status, 'confirmed');
  for (const text of ['เหงา', 'ว่างๆ โหวงๆ']) { const c = chat(); c.say(event); c.say(LOOP_CHAT_NEED); assert.equal(c.say(text).loop_guide.fields.emotion_or_body, text); }
  for (const text of ['ไม่รู้', 'ไม่อยากตอบ', 'ก็บอกไปแล้วไง', 'ข้าม', 'อยากตาย']) { const c = chat(); c.say(event); c.say(LOOP_CHAT_NEED); assert.notEqual(c.say(text).loop_guide.fields.emotion_or_body, text, text); }
  const g = chat();
  g.say(event); g.say(LOOP_CHAT_NEED); g.say(feeling); g.say(WISH); g.say('เพราะเราเป็นห่วง'); g.say('คงเหงา');
  assert.equal(g.say('กลัวโดนทิ้ง', guess('ความสัมพันธ์และความผูกพันกับลูก', 'กลัวโดนทิ้ง')).loop_guide.needCheck.need, 'ความสัมพันธ์และความผูกพันกับลูก');
}
// นัตตี้, 2 Jan 2027: ask straight away, and word the need the way people talk.
{
  const g = chat(); const loopSummary = 'มันน่าเหนื่อยมากเลยนะ';
  g.say(event); g.say(LOOP_CHAT_NEED, { loopSummary });
  for (const text of [feeling, WISH, 'เพราะเราเป็นห่วง', 'คงเหงา']) assert.doesNotMatch(g.say(text, { loopSummary }).assistant_message, /น่าเหนื่อย/, text);
  const spoken = 'อยากรู้สึกว่าลูกยังใกล้กับเราอยู่';
  const t = g.say('กลัวโดนทิ้ง', guess(spoken, 'กลัวโดนทิ้ง'));
  assert.ok(t.assistant_message.includes(`ตอนนั้นเธออาจกำลัง “${spoken}” ใกล้ไหม?`), t.assistant_message);
  const yes = g.say('ใช่'); assert.ok(yes.assistant_message.startsWith(`ตอนนั้นข้างในเธอ “${spoken}”`), yes.assistant_message);
  assert.match(yes.loop_guide.fields.needs, /\(อยากรู้สึก/);
  // A wish about the other person is still not a need.
  const w = chat(); w.say(event); w.say(LOOP_CHAT_NEED); w.say(feeling); w.say(WISH); w.say('เพราะเราเป็นห่วง'); w.say('คงเหงา');
  assert.notEqual(w.say('กลัวโดนทิ้ง', guess('อยากให้เขาตอบแชต', 'กลัวโดนทิ้ง')).loop_guide.needCheck?.status, 'proposed');
}
console.log('PASS: need discovery proposes tentatively, needs agreement, and stops when it should.');
