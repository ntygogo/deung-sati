import assert from 'node:assert/strict';
import { prepareLoopChat, applyLoopChat, loopChatInstruction, loopChatReview, LOOP_CHAT_NEED, LOOP_CHAT_START, LOOP_CHAT_SKIP, NEED_YES, NEED_NO, NEED_UNSURE } from '../../src/shared/chat-protocol/loopChatGuide.ts';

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
const feeling = 'น้อยใจ';
const guess = (need, because) => ({ needGuess: { need, because } });

function toProposal() {
  const c = chat();
  c.say(event, { loopTrace: { trigger: { quote: event } } });
  const offer = c.say('น้อยใจมาก เหมือนเราไม่สำคัญ', { loopTrace: { emotion_or_body: { quote: feeling }, automatic_story: { quote: 'เหมือนเราไม่สำคัญ' } }, loopSummary: 'ห้าชั่วโมงที่รอ มันน้อยใจนะ' });
  assert.ok(offer.quick_replies.includes(LOOP_CHAT_NEED));
  const turn = c.say(LOOP_CHAT_NEED, guess('ความมั่นใจว่ายังสำคัญ', 'เหมือนเราไม่สำคัญ'));
  return { ...c, turn };
}

// The user can ask for it directly; the app proposes tentatively from their own words and stores nothing yet.
{
  const { say, turn, log } = toProposal();
  assert.match(turn.assistant_message, /“เหมือนเราไม่สำคัญ”/);
  assert.match(turn.assistant_message, /อาจกำลังต้องการความมั่นใจว่ายังสำคัญ ใกล้ไหม/);
  assert.equal((turn.assistant_message.match(/\?/g) || []).length, 1);
  assert.deepEqual(turn.quick_replies, [NEED_YES, NEED_NO, NEED_UNSURE]);
  assert.equal(turn.loop_guide.fields.needs, undefined);
  const yes = say(NEED_YES);
  assert.equal(yes.loop_guide.fields.needs, 'ความมั่นใจว่ายังสำคัญ');
  assert.equal(yes.loop_guide.needCheck.status, 'confirmed');
  assert.equal(loopChatReview(yes.loop_guide).needs, 'ความมั่นใจว่ายังสำคัญ');
  // The agreed need survives a later turn, even if the model re-extracts an older phrase.
  const later = say('ขอบคุณนะ', { loopTrace: { needs: { quote: 'เหมือนเราไม่สำคัญ' } } });
  assert.equal(later.loop_guide.fields.needs, 'ความมั่นใจว่ายังสำคัญ');
  if (process.env.SHOW) console.log(log.join('\n\n'), '\n=====');
}
// Rejected: one different guess, then the question is put down.
{
  const { say, log } = toProposal();
  const second = say(NEED_NO, guess('ความชัดเจน', 'ไม่ตอบมาห้าชั่วโมง'));
  assert.match(second.assistant_message, /ต้องการความชัดเจน/);
  const third = say(NEED_NO, guess('การพัก', feeling));
  assert.equal(third.loop_guide.needCheck.status, 'open');
  assert.equal(third.loop_guide.fields.needs, undefined);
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
  assert.equal(turn.loop_guide.fields.needs, undefined, reply);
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
  const guide = { mode: 'guided', fields, asked: 'needs', skipped: [], nextOfferAt: 2 };
  const c = chat(guide);
  const wish = 'อยากให้เขาบอกสักคำว่ายุ่ง';
  const p = c.say(wish, { loopTrace: { needs: { quote: wish } }, ...guess('ความชัดเจน', wish) });
  assert.equal(p.loop_guide.needCheck.status, 'proposed');
  const y = c.say('ใช่เลย');
  assert.equal(y.loop_guide.asked, 'options');
  assert.equal(y.loop_guide.fields.needs, `${wish} (ต้องการความชัดเจน)`);
  // Not knowing is helped with a tentative guess, not another abstract question.
  const c2 = chat(guide);
  c2.messages.push({ role: 'user', content: feeling });
  assert.equal(c2.say('ไม่รู้ว่าต้องการอะไร', guess('ความชัดเจน', feeling)).loop_guide.needCheck.status, 'proposed');
}

// Unsupported guesses never reach the user.
for (const [need, because] of [
  ['ความรัก', 'ประโยคที่ไม่เคยพูด'], ['การเยียวยาปมวัยเด็ก', feeling], ['ให้แฟนตอบไวขึ้น', feeling],
  ['ขาดความรักมาตลอด', feeling], ['', feeling], ['ความชัดเจน', LOOP_CHAT_NEED],
]) {
  const c = chat();
  c.say(event, { loopTrace: { trigger: { quote: event } } });
  c.say(feeling, { loopTrace: { emotion_or_body: { quote: feeling } } });
  assert.equal(c.say(LOOP_CHAT_NEED, guess(need, because)).loop_guide.needCheck, undefined, need);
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
  assert.match(loopChatInstruction(prepareLoopChat(harmed.messages)), /Need guesses allowed: false/);
}
// Someone else's need is not a request to find the user's own.
for (const text of ['เขาต้องการอะไรจากเรา', 'แม่ถามว่าเราต้องการอะไร']) assert.equal(prepareLoopChat([{ role: 'user', content: text }]).needRequested, false, text);
for (const text of [LOOP_CHAT_NEED, 'จริงๆ แล้วเราต้องการอะไรกันแน่', 'ไม่รู้ว่าตัวเองต้องการอะไร']) assert.equal(prepareLoopChat([{ role: 'user', content: text }]).needRequested, true, text);
assert.equal(prepareLoopChat([{ role: 'user', content: LOOP_CHAT_START }]).needRequested, false);
console.log('PASS: need discovery proposes tentatively, needs agreement, and stops when it should.');
