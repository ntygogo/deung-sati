import assert from 'node:assert/strict';
import { prepareLoopChat, applyLoopChat, loopChatReview, isChatWrapUpIntent, LOOP_CHAT_FIELDS, LOOP_CHAT_START, LOOP_CHAT_VENT, LOOP_CHAT_SKIP, LOOP_CHAT_NEED } from '../../src/shared/chat-protocol/loopChatGuide.ts';
const base = { assistant_message: 'รับฟังอยู่', safety_state: 'normal', mode: 'HOLD', capacity: 'medium', user_intent: 'vent', readiness: 'story' };
const u = content => ({role:'user',content});
for (const text of ['อยากระบายต่อ', 'ขอระบายต่อ', 'วันนี้สบายใจขึ้น', 'ยังไม่พร้อม', 'ขอบคุณนะ', 'ขอบคุณมากนะ ยังมีเรื่องจะเล่าต่อ', 'ยังไม่อยากจบการคุย', 'เขาบอกว่าพอแค่นี้', 'เพื่อนไปนอนแล้ว แต่ฉันยังอยากคุย', 'ไม่อยากพอแค่นี้']) assert.equal(isChatWrapUpIntent(text),false,text);
for (const text of ['บาย', 'บ๊ายบาย', 'บายจ้า', 'วันนี้พอแค่นี้', 'ไปนอนแล้ว']) assert.equal(isChatWrapUpIntent(text),true,text);
const event = 'หัวหน้าขอแก้งานสองจุด';
const feeling = 'เสียใจ';
let messages = [u(event)];
let turn = applyLoopChat(prepareLoopChat(messages), {loopTrace:{trigger:{quote:event}}}, base);
assert.equal(turn.loop_guide.mode,'listening');
messages.push(u(feeling));
turn = applyLoopChat(prepareLoopChat(messages,turn.loop_guide), {loopTrace:{emotion_or_body:{quote:feeling}},loopSummary:'งานถูกขอแก้และเธอเสียใจ'}, base);
// Enough has been told: ask the next question straight away, never "vent or explore?".
assert.equal(turn.loop_guide.mode,'guided');
assert.equal(turn.loop_guide.asked,'needs');
assert.doesNotMatch(turn.assistant_message,/ระบายต่อ|สำรวจ/u);
assert.equal(turn.quick_replies.includes(LOOP_CHAT_START),false);
assert.equal(turn.quick_replies.includes(LOOP_CHAT_NEED),false);
// Someone who keeps telling the story is listened to, then asked again on a later turn.
const onward=[...messages,u('แล้ววันนี้หัวหน้าก็เดินมาพูดเรื่องเดิมต่อหน้าทุกคนในห้องประชุมอีก')];
const heard=applyLoopChat(prepareLoopChat(onward,turn.loop_guide),{},base);
assert.equal(heard.loop_guide.mode,'listening'); assert.equal(heard.assistant_message,base.assistant_message);
const askedAgain=applyLoopChat(prepareLoopChat([...onward,u('เพื่อนร่วมงานก็เงียบกันหมด'),u('ไม่มีใครช่วยพูดเลย')],heard.loop_guide),{},base);
assert.equal(askedAgain.loop_guide.asked,'needs');
// A short or wish-like reply counts as an answer, not as more story.
assert.equal(applyLoopChat(prepareLoopChat([...messages,u('อยากให้เขาบอกดี ๆ ว่าต้องแก้ตรงไหนบ้าง')],turn.loop_guide),{},base).loop_guide.needAsk,'why');
// A chat saved while the old menu was on screen still works.
turn={...turn,loop_guide:{...turn.loop_guide,mode:'offered',asked:null,needFocus:false,autoStarted:false,nextOfferAt:2}};
// Typed consent must do exactly what the button does, including polite Thai replies.
for (const consent of ['อยากสำรวจ', 'อยากสำรวจค่ะ', 'อยาก สำรวจ ครับ!', 'สำรวจเลย', 'ขอสำรวจ', 'พร้อมสำรวจ', 'ลองสำรวจดู', 'ไปขั้นตอนถัดไป', 'ได้เลย', 'โอเคค่ะ']) {
  const consentHistory = [...messages,u(consent)];
  const started = applyLoopChat(prepareLoopChat(consentHistory,turn.loop_guide),{
    newLoopTopic:true, loopTrace:{needs:{quote:consent}}, loopSummary:'สรุปเก่า',
  },base);
  assert.equal(started.loop_guide.mode,'guided',consent);
  assert.equal(started.loop_guide.asked,'automatic_story',consent);
  assert.deepEqual(started.loop_guide.fields,{trigger:event,emotion_or_body:feeling},consent);
  assert.equal(started.assistant_message.includes('ตอนนี้อยากระบายต่อ'),false,consent);
  assert.equal(started.assistant_message.includes('ตอนนั้นมีความคิด'),true,consent);
  const answer='คิดว่าทำงานไม่เก่ง';
  const advanced=applyLoopChat(prepareLoopChat([...consentHistory,u(answer)],started.loop_guide),{loopTrace:{automatic_story:{quote:answer}}},base);
  assert.equal(advanced.loop_guide.asked,'facts',consent);
}
for (const refusal of ['ไม่อยากสำรวจ', 'ยังไม่อยากสำรวจ', 'ยังไม่พร้อมค่ะ', 'ไม่พร้อมสำรวจ', 'อยากระบายต่อ', 'อยากสำรวจแต่ยังไม่พร้อม', 'เขาบอกว่าอยากสำรวจ', 'อยากสำรวจไหม']) {
  const result=applyLoopChat(prepareLoopChat([...messages,u(refusal)],turn.loop_guide),{},base);
  assert.equal(result.loop_guide.mode,'listening',refusal);
  assert.equal(result.loop_guide.asked,null,refusal);
  assert.equal(result.assistant_message.includes('ตอนนี้อยากระบายต่อ'),false,refusal);
}
const stillTalking=applyLoopChat(prepareLoopChat([...messages,u('จริง ๆ ยังมีเรื่องที่อยากเล่าอีก')],turn.loop_guide),{},base);
assert.equal(stillTalking.loop_guide.mode,'listening');
assert.equal(stillTalking.loop_guide.nextOfferAt,6);
assert.equal(prepareLoopChat([u('ได้เลย')]).state.mode,'listening','ambiguous agreement only starts after an offer');
const declined = applyLoopChat(prepareLoopChat([...messages,u(LOOP_CHAT_VENT)],turn.loop_guide),{},base);
assert.equal(declined.loop_guide.mode,'listening');
assert.equal(applyLoopChat(prepareLoopChat([...messages,u(LOOP_CHAT_VENT),u('อยากเล่าอีกนิด')],declined.loop_guide),{},base).loop_guide.mode,'listening');
// Venting must never become a goodbye, summary, or exercise even if the model suggests it.
const ventHistory=[...messages,u(LOOP_CHAT_VENT)];
let listening=applyLoopChat(prepareLoopChat(ventHistory,turn.loop_guide),{}, {
  ...base, assistant_message:'ก่อนพักตรงนี้ อยากให้เราสรุปสิ่งที่คุยกันไหม?',
  quick_replies:['สรุปให้หน่อย','ไว้คราวหน้า'], recommended_exercise:{id:'fact_story_unknown'},
});
assert.match(listening.assistant_message,/เราฟังอยู่/);
assert.deepEqual(listening.quick_replies,[]);
assert.equal(listening.recommended_exercise,null);
assert.equal(listening.loop_guide.preferListening,true);
for (const detail of ['อยากเล่าเรื่องงานอีก', 'ยังรู้สึกเสียใจ', 'ขอบคุณนะ', 'มีเรื่องเพื่อนด้วย', 'ยังอยากคุยต่อ']) {
  ventHistory.push(u(detail));
  listening=applyLoopChat(prepareLoopChat(ventHistory,listening.loop_guide),{},base);
  assert.equal(listening.loop_guide.mode,'listening','do not interrupt with another offer after three messages');
  assert.deepEqual(listening.quick_replies,[]);
}
const resumed=applyLoopChat(prepareLoopChat([...ventHistory,u('อยากสำรวจ')],listening.loop_guide),{},base);
assert.equal(resumed.loop_guide.mode,'guided');
assert.equal(resumed.loop_guide.preferListening,false);
assert.deepEqual(resumed.loop_guide.fields,declined.loop_guide.fields);
const ventCrisis=applyLoopChat(prepareLoopChat(ventHistory,listening.loop_guide),{}, {...base,safety_state:'crisis',assistant_message:'crisis support'});
assert.equal(ventCrisis.assistant_message,'crisis support');
messages.push(u(LOOP_CHAT_START));
turn=applyLoopChat(prepareLoopChat(messages,turn.loop_guide),{},base);
assert.equal(turn.loop_guide.asked,'automatic_story');
const answers={automatic_story:'คิดว่าฉันไม่เก่ง',facts:'เอกสารมีจุดแก้สองแห่ง',needs:'อยากได้คำแนะนำที่ชัดเจน',options:'ถามหัวหน้าหรือเปิดคู่มือ',micro_action:'จะถามรายละเอียดพรุ่งนี้',reflection:'การแก้งานไม่ใช่การตัดสินคุณค่าตัวเอง'};
for(const [key,quote] of Object.entries(answers)){
  if(key==='options') for(const [clue,reply] of [['why','จะได้รู้ว่าต้องแก้ตรงไหน'],['unmet','คงเครียดเหมือนเดิม'],['fear','กลัวโดนมองว่าไม่เก่ง']]){
    assert.equal(turn.loop_guide.needAsk,clue);
    messages.push(u(reply));
    turn=applyLoopChat(prepareLoopChat(messages,turn.loop_guide),{},base);
    assert.equal(turn.loop_guide.needClues[clue],reply);
  }
  assert.equal(turn.loop_guide.asked,key);
  messages.push(u(quote));
  turn=applyLoopChat(prepareLoopChat(messages,turn.loop_guide),{loopTrace:{[key]:{quote}}},base);
}
assert.equal(turn.loop_guide.mode,'review');
assert.equal(LOOP_CHAT_FIELDS.filter(k=>turn.loop_guide.fields[k]).length,8);
assert.equal(loopChatReview(turn.loop_guide).microAction,answers.micro_action);
assert.equal(loopChatReview(turn.loop_guide).needs,answers.needs);
// Evidence from the assistant or invented text must never populate a trace.
const rejected=applyLoopChat(prepareLoopChat([u(event),{role:'assistant',content:'คุณคงเสียใจ'}]),{loopTrace:{emotion_or_body:{quote:'คุณคงเสียใจ'},needs:{quote:'ต้องการการยอมรับ'}}},base);
assert.equal(rejected.loop_guide.fields.emotion_or_body,undefined);
assert.equal(rejected.loop_guide.fields.needs,undefined);
// Explicitly skipped fields stay blank and do not trap the user on the same question.
const skippedContext=prepareLoopChat([u(event),u(LOOP_CHAT_SKIP)],{mode:'guided',fields:{trigger:event},asked:'emotion_or_body',skipped:[],nextOfferAt:2});
const skipped=applyLoopChat(skippedContext,{},base);
assert.equal(skipped.loop_guide.asked,'automatic_story');
assert.equal(loopChatReview(skipped.loop_guide).emotionOrBody,'ยังไม่ได้สำรวจ');
const newTopic=applyLoopChat(prepareLoopChat([...messages,u('เปลี่ยนเรื่อง เพื่อนยกเลิกนัด')],turn.loop_guide),{newLoopTopic:true,loopTrace:{trigger:{quote:'เพื่อนยกเลิกนัด'},emotion_or_body:{quote:feeling},needs:{quote:answers.needs}}},base);
assert.deepEqual(newTopic.loop_guide.fields,{trigger:'เพื่อนยกเลิกนัด'});
const crisis=applyLoopChat(prepareLoopChat(messages,turn.loop_guide),{}, {...base,safety_state:'crisis'});
assert.equal(crisis.loop_guide,undefined);
// A beginner asking for help stays on the current field. No example or uncertainty is saved.
for (const field of LOOP_CHAT_FIELDS) {
  const guide={mode:'guided',fields:{},asked:field,skipped:[],nextOfferAt:2};
  const first=applyLoopChat(prepareLoopChat([u('ไม่รู้')],guide),{loopTrace:{[field]:{quote:'ไม่รู้'}},newLoopTopic:true},base);
  assert.equal(first.loop_guide.mode,'guided',field);
  assert.equal(first.loop_guide.asked,field);
  assert.deepEqual(first.loop_guide.fields,{});
  assert.equal(first.loop_guide.helpAttempts[field],1);
  const second=applyLoopChat(prepareLoopChat([u('ไม่รู้'),{role:'assistant',content:first.assistant_message},u('ยังคิดไม่ออก')],first.loop_guide),{guideSupport:{needed:true,message:first.assistant_message}},base);
  assert.equal(second.loop_guide.asked,field);
  assert.notEqual(second.assistant_message,first.assistant_message,'must try a different explanation');
  const third=applyLoopChat(prepareLoopChat([u('ยังไม่รู้เลยค่ะ')],second.loop_guide),{},base);
  assert.equal(third.loop_guide.asked,field);
  assert.match(third.assistant_message,/ไม่ต้องฝืนให้ครบ/);
  assert.deepEqual(third.loop_guide.fields,{});
}
const needsGuide={mode:'guided',fields:{trigger:event,emotion_or_body:feeling,automatic_story:answers.automatic_story,facts:answers.facts},asked:'needs',skipped:[],nextOfferAt:2};
for (const text of ['ไม่รู้ว่าต้องการอะไร','ไม่เข้าใจคำถาม','ความต้องการคืออะไร','ช่วยอธิบายหน่อย','ยังไม่รู้ ช่วยไกด์หน่อย']) {
  const help=applyLoopChat(prepareLoopChat([...messages,u(text)],needsGuide),{loopTrace:{needs:{quote:text}}},base);
  assert.equal(help.loop_guide.asked,'needs',text);
  assert.equal(help.loop_guide.fields.needs,undefined,text);
}
const supported=applyLoopChat(prepareLoopChat([u('คำถามกว้างไปสำหรับฉัน')],needsGuide),{guideSupport:{needed:true,message:'ยังไม่ต้องหาคำตอบใหญ่ก็ได้นะ ถ้าหัวหน้าช่วยอะไรเล็ก ๆ ได้สักอย่าง เธออยากให้ช่วยตรงไหน?'}},base);
assert.equal(supported.loop_guide.asked,'needs');
assert.match(supported.assistant_message,/หัวหน้าช่วย/);
const understood=applyLoopChat(prepareLoopChat([u('อ๋อ เข้าใจแล้วค่ะ')],supported.loop_guide),{loopTrace:{needs:{quote:'เข้าใจแล้ว'}}},base);
assert.equal(understood.loop_guide.asked,'needs');
assert.equal(understood.loop_guide.helpAttempts.needs,0);
assert.equal(understood.loop_guide.fields.needs,undefined);
assert.match(understood.assistant_message,/ค่อย ๆ ลองจากเรื่องของเธอ/);
const missedSignal=applyLoopChat(prepareLoopChat([u('มันบอกเป็นคำพูดยากจัง')],needsGuide),{},base);
assert.equal(missedSignal.loop_guide.asked,'needs');
assert.equal(missedSignal.loop_guide.helpAttempts.needs,1);
assert.match(missedSignal.assistant_message,/ยังไม่ต้องตั้งชื่อความต้องการ/);
const vagueHelp=applyLoopChat(prepareLoopChat([u('ยังไม่รู้ ช่วยไกด์หน่อย')],needsGuide),{guideSupport:{needed:true,message:'ลึกๆ แล้วเธออยากให้ผลลัพธ์ออกมาเป็นแบบไหน?'}},base);
assert.match(vagueHelp.assistant_message,/อยากพัก.*อยากได้ข้อมูลให้ชัด/);
assert.doesNotMatch(vagueHelp.assistant_message,/ถ้าคนในเรื่องนี้ทำอะไร/);
const discovered='อยากให้เขาอธิบายจุดที่ต้องแก้ให้ชัดเจน';
const afterSupport=applyLoopChat(prepareLoopChat([u(discovered)],supported.loop_guide),{loopTrace:{needs:{quote:discovered}}},base);
assert.equal(afterSupport.loop_guide.fields.needs,discovered);
assert.equal(afterSupport.loop_guide.needAsk,'why');
const pauseSupport=applyLoopChat(prepareLoopChat([u(LOOP_CHAT_VENT)],supported.loop_guide),{guideSupport:{needed:true,message:'ไม่ควรถามต่อ'}},base);
assert.equal(pauseSupport.loop_guide.mode,'listening');
assert.equal(pauseSupport.loop_guide.asked,null);
const skipSupport=applyLoopChat(prepareLoopChat([u(LOOP_CHAT_SKIP)],supported.loop_guide),{guideSupport:{needed:true}},base);
assert.equal(skipSupport.loop_guide.asked,'options');
console.log('PASS: offer, consent/decline, all eight fields, quote grounding, skip, topic reset and safety precedence.');
console.log('PASS: all eight beginner support paths, repeated uncertainty, contextual explanation, discovery, pause and skip.');
