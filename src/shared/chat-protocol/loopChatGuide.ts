import type { ChatEngineTurnResponse } from './structuredOutputSchema.js';
import { detectChatSafetyRisk, keepHelpline } from './safetyRules.js';

export const LOOP_CHAT_FIELDS = ['trigger', 'emotion_or_body', 'automatic_story', 'facts', 'needs', 'options', 'micro_action', 'reflection'] as const;
export type LoopChatField = typeof LOOP_CHAT_FIELDS[number];
export const LOOP_CHAT_START = 'ค่อย ๆ สำรวจลูปด้วยกัน';
export const LOOP_CHAT_VENT = 'อยากระบายต่อ';
export const LOOP_CHAT_SKIP = 'ข้ามข้อนี้ก่อน';
export const LOOP_CHAT_HELP = 'ยังไม่รู้ ช่วยไกด์หน่อย';
export const LOOP_CHAT_REVIEW = 'สรุปแล้วบันทึก';
export const LOOP_CHAT_NEED = 'อยากรู้ว่าตอนนั้นเราต้องการอะไร';
export const NEED_YES = 'ใช่ ใกล้เลย';
export const NEED_NO = 'ยังไม่ตรง';
export const NEED_UNSURE = 'ยังไม่รู้';
const MAX_NEED_GUESSES = 2;
/** One tentative need at a time; it is recorded only after the user agrees or says it in their own words. */
export interface NeedCheck {
  status: 'proposed' | 'rejected' | 'confirmed' | 'open';
  need: string;
  tried: string[];
}
/**
 * Asked one at a time before any need guess, after the wish itself (saved as the `needs` field):
 * what they wanted the other person to do -> why -> how it feels if that does not happen -> the fear underneath.
 */
export type NeedClue = 'why' | 'unmet' | 'fear';
const NEED_CLUES: NeedClue[] = ['why', 'unmet', 'fear'];
/** Shorter than the general question: they already asked to look for their need. */
const FEELING_QUESTION = 'ตอนนั้นรู้สึกยังไง? ตอบสั้นๆ ก็ได้';
const WISH_QUESTION = 'ตอนนั้นเธออยากให้อีกฝ่ายทำยังไง?';
/** Index 0 when someone else is involved, 1 when the event is about the user or a situation. */
const clueQuestions: Record<NeedClue, [string, string]> = {
  why: ['ที่อยากให้เขาทำแบบนั้น เพราะอะไรเหรอ?', 'ที่อยากให้เป็นแบบนั้น เพราะอะไรเหรอ?'],
  unmet: ['แล้วถ้าเขาไม่ทำแบบนั้น เธอจะรู้สึกยังไง?', 'แล้วถ้ามันไม่เป็นแบบนั้น เธอจะรู้สึกยังไง?'],
  fear: ['แล้วตอนนั้นกลัวอะไรอยู่ไหม?', 'แล้วตอนนั้นกลัวอะไรอยู่ไหม?'],
};
const clueHelp: Record<NeedClue, [string, string]> = {
  why: [
    'ลองนึกว่าถ้าเขาทำแบบนั้นจริง มันจะแปลว่าอะไรสำหรับเธอ อาจแปลว่าเขายังใส่ใจ หรือเธอจะได้ไม่ต้องเดา หรือเป็นอย่างอื่นก็ได้ มีอันไหนใกล้ไหม?',
    'ลองนึกว่าถ้าเป็นแบบนั้นได้จริง เธอจะได้อะไร อาจได้พัก ได้รู้สึกว่าตัวเองทำได้ หรือเป็นอย่างอื่นก็ได้ มีอันไหนใกล้ไหม?',
  ],
  unmet: Array(2).fill('ลองนึกภาพว่ามันไม่เกิดขึ้น อาจน้อยใจ เหนื่อย โกรธ หรือเฉยๆ ก็ได้ คำไหนใกล้กับเธอ?') as [string, string],
  fear: Array(2).fill('อาจเป็นกลัวไม่สำคัญ กลัวถูกมองว่าไม่ดีพอ กลัวคุมเรื่องไม่ได้ หรือไม่ได้กลัวอะไรเลยก็ได้ มีอันไหนใกล้กับเธอไหม?') as [string, string],
};
const OTHER_PERSON = /แฟน|เมีย|ผัว|เขา|เค้า|แม่(?!ง)|พ่อ|เพื่อน|หัวหน้า|เจ้านาย|สามี|ภรรยา|ลูก|พี่|น้อง(?!ใจ)|ลูกค้า|ครู|อาจารย์|ญาติ|(?:^|\s)มัน(?:ไม่|บอก|พูด|ด่า)/u;
export const LOOP_CHAT_TALK = 'เปิดใจคุยกับเขายังไงดี';
export const LOOP_CHAT_NEXT_TIME = 'ครั้งหน้าลองทำแบบไหนได้บ้าง';
export const LOOP_CHAT_SELF_CARE = 'ดูแลใจตัวเองก่อนยังไงดี';
const LOOP_CHAT_ACTION_REPLIES = ['ขอตัวเลือกที่ทำได้จริง', 'เลือกให้หน่อย', 'ขอพักก่อน'];
export interface LoopChatGuide {
  mode: 'listening' | 'offered' | 'guided' | 'review';
  fields: Partial<Record<LoopChatField, string>>;
  skipped: LoopChatField[];
  asked: LoopChatField | null;
  nextOfferAt: number;
  preferListening?: boolean;
  helpAttempts?: Partial<Record<LoopChatField, number>>;
  emotionSourceAfter?: number;
  storySourceAfter?: number;
  /** The user explicitly asked for practical options, so keep the next turns on choosing and sizing an action. */
  actionPlanning?: boolean;
  needCheck?: NeedCheck;
  /** The user asked to find their need first, so skip the other questions until it is settled. */
  needFocus?: boolean;
  needClues?: Partial<Record<NeedClue, string>>;
  /** Answered, declined or unknown: never asked again for this event. */
  needCluesDone?: NeedClue[];
  needAsk?: NeedClue | null;
  needAskHelped?: boolean;
  /** The app began asking on its own, so someone who keeps telling the story is listened to instead. */
  autoStarted?: boolean;
  /** The can / cannot control split was shown for this event; do not lecture with it twice. */
  controlSplitShown?: boolean;
}
type Message = { role: string; content?: string; text?: string };
const questions: Record<LoopChatField, string> = {
  trigger: 'ก่อนรู้สึกแบบนี้ มีเหตุการณ์หรือคำพูดไหนมากระทบใจเธอ?',
  emotion_or_body: 'ตอนนั้นเป็นอย่างไรสำหรับเธอ? ใช้คำธรรมดาที่ใกล้กับตัวเอง หรือบอกว่ายังไม่รู้ก็ได้นะ',
  automatic_story: 'ตอนนั้นมีความคิดหรือประโยคอะไรแวบขึ้นมาในหัว?',
  facts: 'ลองดูเฉพาะสิ่งที่เห็นหรือได้ยินก่อน โดยยังไม่ต้องรู้เหตุผลของมัน ตอนนั้นเกิดอะไรขึ้นที่เธอจำได้บ้าง?',
  needs: 'ถ้าเรื่องนี้ดีขึ้นได้สักนิด เธออยากให้มีอะไรเปลี่ยนไป?',
  options: 'ตอนนี้พอมองเห็นทางเลือกอะไรที่เป็นไปได้บ้าง?',
  micro_action: 'ถ้าเลือกก้าวเล็ก ๆ ที่พอทำไหว เธออยากลองทำอะไร?',
  reflection: 'พอได้คุยเรื่องนี้ มีอะไรที่เธอเริ่มสังเกตเห็นต่างจากตอนแรกบ้าง? เล็กน้อยก็ได้นะ',
};
const helpText: Record<LoopChatField, [string, string]> = {
  trigger: ['หมายถึงจังหวะที่ใจเริ่มสะดุด ไม่ต้องเล่าทั้งเรื่องก็ได้ ก่อนหน้านั้นมีอะไรเกิดขึ้นหรือได้ยินคำพูดอะไรบ้าง?', 'ลองนึกถึงภาพเล็ก ๆ ภาพเดียว เช่น ตอนเปิดอ่านข้อความหรือตอนอยู่กับใคร มีช่วงไหนที่พอนึกออกไหม?'],
  emotion_or_body: ['ยังไม่ต้องหาชื่ออารมณ์ให้ถูกนะ ใช้คำธรรมดาอย่าง “ค้าง ๆ” หรือ “เฉย ๆ” ก็ได้ ตัวอย่างอาจไม่ตรงกับเธอเลย มีคำของเธอเองที่ใกล้กว่าไหม หรือยังไม่รู้ก็ได้?', 'เราไม่ต้องเลือกชื่ออารมณ์ตอนนี้ก็ได้ ถ้าคำไหนไม่ตรงไม่ต้องใช้ เราเว้นช่องนี้ไว้ก่อนและคุยจากเหตุการณ์ต่อได้ เธออยากพักข้อนี้ไว้ก่อนไหม?'],
  automatic_story: ['หมายถึงคำพูดที่ใจพูดกับตัวเองตอนนั้น ไม่ใช่สิ่งที่ต้องคิดให้ถูก เช่นความกังวลหรือการคาดเดา มีประโยคสั้น ๆ อะไรที่พอนึกออกไหม?', 'ลองเติมแค่ช่วงต้นว่า “ตอนนั้นฉันนึกว่า…” ก็ได้ ถ้ายังไม่มีคำพูดขึ้นมา เราพักข้อนี้ไว้ได้ มีอะไรแวบขึ้นมาบ้างไหม?'],
  facts: ['ข้อนี้แยกสิ่งที่เกิดขึ้นจากสิ่งที่เราคาดเดา เหมือนกล้องที่เห็นภาพและได้ยินเสียง ตอนนั้นมีใครพูดหรือทำอะไรที่เธอจำได้ชัดบ้าง?', 'เช่น “เขายังไม่ตอบข้อความ” เป็นสิ่งที่สังเกตได้ ส่วน “เขาไม่สนใจฉัน” ยังเป็นการตีความ ตัวอย่างนี้อาจไม่ใช่เรื่องของเธอ ในเรื่องที่เล่ามามีส่วนไหนที่สังเกตได้แบบแรกบ้าง?'],
  needs: ['ยังไม่ต้องตั้งชื่อความต้องการก็ได้ เช่น อยากพัก อยากได้ข้อมูลให้ชัด หรืออยากมีคนฟัง มีอย่างไหนใกล้สิ่งที่เธอขาดอยู่ตอนนี้บ้าง หรือยังไม่ตรงเลยก็ได้?', 'ลองนึกถึงตอนที่เรื่องนี้เบาลงนิดหนึ่ง อะไรเล็ก ๆ ที่มีเพิ่มขึ้นหรือหายไปแล้วจะช่วยเธอได้? ไม่ต้องเป็นสิ่งที่คนอื่นทำให้ก็ได้นะ'],
  options: ['ลองดูเป็นตัวอย่างก่อนนะ เราอาจพักการตัดสินใจไว้สักนิด หรือแยกเรื่องที่จัดการได้เพียงส่วนเดียวก่อน ยังไม่ต้องเลือกทำจริง มีทางไหนใกล้สิ่งที่เธอพอทำไหวไหม?', 'เราอาจลดสิ่งที่จะทำให้เล็กลง หรือขอข้อมูลที่ยังไม่ชัดก่อนตัดสินใจ ตัวอย่างอาจไม่ตรงกับเธอก็ได้ ตอนนี้ติดตรงไหนมากที่สุด?'],
  micro_action: ['ไม่ต้องแก้ทั้งเรื่องหรือลงมือทันทีนะ แค่ก้าวเล็กมาก ๆ ที่เธอเลือกเอง เช่นขอเวลาคิดก่อน มีอะไรเล็กพอที่เธอพอทำไหวไหม?', 'ถ้ายังไม่พร้อมทำอะไร เราไม่ต้องตั้งภารกิจเพิ่มก็ได้ ตอนนี้อยากพักไว้ก่อน หรือมีก้าวเล็กกว่านั้นที่พอไหว?'],
  reflection: ['ไม่ต้องมีบทเรียนสวย ๆ ก็ได้นะ เช่นเริ่มเห็นว่าตัวเองเหนื่อย หรือยังมีเรื่องที่ไม่รู้ เมื่อเทียบกับตอนเริ่มคุย มีอะไรที่เธอสังเกตได้เพิ่มนิดหนึ่งไหม?', 'ถ้ายังไม่เห็นอะไรเพิ่มก็ไม่เป็นไร ไม่ได้แปลว่าคุยเสียเปล่า เราเก็บเท่าที่มีไว้ได้ ตอนนี้อยากพักข้อนี้ไว้ก่อนไหม?'],
};
const practiceQuestions: Record<LoopChatField, string> = {
  trigger: 'มีเหตุการณ์หรือคำพูดไหนที่พอจำได้ว่าใจเริ่มสะดุด?',
  emotion_or_body: 'มีคำธรรมดาคำไหนใกล้กับที่เป็นอยู่ตอนนี้บ้าง? ยังไม่ต้องหาชื่ออารมณ์ให้ถูกนะ',
  automatic_story: 'ถ้าลองเติมว่า “ตอนนั้นฉันนึกว่า…” มีคำไหนผุดขึ้นมาบ้าง?',
  facts: 'ตอนนั้นมีใครพูดหรือทำอะไรที่เธอจำได้บ้าง?',
  needs: 'ถ้ามีอะไรช่วยให้เรื่องนี้เบาลงได้สักนิด เธออยากให้เป็นอะไร?',
  options: 'มีทางไหนที่เธอพอลองมองไว้ได้ โดยยังไม่ต้องเลือกทำจริง?',
  micro_action: 'มีก้าวเล็กแค่ไหนที่รู้สึกพอไหวสำหรับเธอ?',
  reflection: 'ตอนนี้มีอะไรที่เธอสังเกตเห็นเพิ่มขึ้นนิดหนึ่งบ้าง?',
};
function understandsExplanation(text: string, previousReply: string): boolean {
  const t = text.trim().replace(/\s+/gu, '').replace(/[.!?…。！？]+$/u, '').replace(/(?:นะ|ค่ะ|คะ|ครับ|จ้า|จ้ะ)+$/u, '');
  return /^(?:อ๋อ|อ้อ)?(?:เข้าใจแล้ว|พอเข้าใจแล้ว|เห็นภาพแล้ว|เข้าใจขึ้นแล้ว)$/u.test(t) ||
    (/เข้าใจ|เห็นภาพ|เห็นความต่าง|เห็นความแตกต่าง/u.test(previousReply) && /^(?:ใช่|อ๋อ|อ้อ|เข้าใจ)$/u.test(t));
}
function isHelpText(text: string): boolean {
  const t = text.trim().replace(/\s+/gu, '').replace(/[.!?…。！？]+$/u, '');
  return t === LOOP_CHAT_HELP.replace(/\s+/gu, '') || /^(?:(?:เรา|ฉัน|ผม|หนู|ยัง|ก็|ตอนนี้|เอ่อ|คือ))*(?:ไม่รู้|ไม่เข้าใจ|ไม่ค่อยเข้าใจ|ไม่แน่ใจ|นึกไม่ออก|คิดไม่ออก|ตอบไม่ได้|ตอบไม่ถูก|งง)(?:เลย|จริงๆ|นะ|ค่ะ|ครับ|อะ|อ่ะ|เหมือนกัน)*$/u.test(t) ||
    /^(?:(?:เรา|ฉัน|ผม|หนู|ยัง|ก็))*(?:ไม่รู้|ไม่เข้าใจ|ไม่แน่ใจ)(?:ว่า)?(?:ต้องการอะไร|จะตอบอะไร|จะตอบยังไง|คำถาม|ตัวเอง|ใจตัวเอง)/u.test(t) ||
    /^(?:ช่วยอธิบาย|ช่วยยกตัวอย่าง|ขอตัวอย่าง|ขอคำอธิบาย|หมายถึงอะไร|หมายความว่า|ต้องตอบยังไง|ต้องตอบอะไร)/u.test(t) ||
    /^(?:ความต้องการ|ข้อเท็จจริง|ความคิดอัตโนมัติ|ทางเลือก|การสะท้อนคิด)(?:คืออะไร|หมายถึงอะไร|คือยังไง)/u.test(t);
}
function requestsActionGuidance(text: string, asked: LoopChatField | null): boolean {
  const input = text.normalize('NFC').trim();
  const compact = input.replace(/\s+/gu, '').replace(/[.!?…。！？]+$/u, '');
  if (!compact || /[“”"'「」]|(?:เขา|เธอ|แม่|พ่อ|เพื่อน|หัวหน้า)(?:เคย)?(?:ถาม|บอก)(?:ว่า|ให้)/u.test(compact)) return false;
  if (/ไม่(?:อยาก|ต้องการ)(?:คำแนะนำ|ให้ช่วยคิด|หาทางออก)|ไม่ต้อง(?:แนะนำ|ช่วยคิด)/u.test(compact)) return false;
  const directRequest = /(?:ต้อง|ควร|จะ)(?:ทำ|แก้|เริ่ม|ไปต่อ)(?:ยังไง|อย่างไร)|(?:ทำ|เอา|แก้)(?:ยังไง|อย่างไร|ไง)ดี|(?:บอก|พูด|คุย)(?:กับ)?(?:เขา|เค้า|แม่|พ่อ|แฟน|เพื่อน|หัวหน้า|ลูก|น้อง|พี่)?(?:ยังไง|อย่างไร|ไง)ดี|ช่วย(?:คิด|หา)(?:ทางออก|วิธี|แนวทาง|ไอเดีย)|ขอ(?:คำแนะนำ|แนวทาง|วิธี|ไอเดีย|ตัวเลือก(?:ที่ทำได้จริง)?)|แนะนำ(?:หน่อย|ให้หน่อย|ที(?:นะ|ค่ะ|ครับ|$))|เลือกให้หน่อย|ไป(?:ทาง|แนวทาง)ไหนดี|ช่วยวางแผน|ทำอะไรต่อดี/u.test(compact);
  const actionFieldHelp = (asked === 'options' || asked === 'micro_action') &&
    (compact === LOOP_CHAT_HELP.replace(/\s+/gu, '') || /(?:ไม่รู้|คิดไม่ออก|นึกไม่ออก).*(?:ช่วยไกด์|ขอไอเดีย|ช่วยคิด)/u.test(compact));
  return directRequest || actionFieldHelp;
}
type LoopChatControl = 'start' | 'vent' | 'skip' | 'review' | 'explain' | 'pause';
const terminalExplore = /(?:^|[\s,.!])(?:เรา|ฉัน|ผม|หนู)?(?:อยาก|ขอ|พร้อม)สำรวจ(?:ลูป|เรื่องนี้|ตัวเอง)?(?:ต่อ|เลย|ด้วยกัน)?(?:นะ|ค่ะ|ครับ|จ้ะ|จ้า)?[.!?]*$/u;
function explorationRequestAtEnd(text: string): RegExpExecArray | null {
  const match = terminalExplore.exec(text.trim());
  if (!match || /(?:บอก(?:ว่า|ให้)?|ถามว่า|พูดว่า|คำว่า)[\s“"'「]*$/u.test(text.slice(0, match.index))) return null;
  return match;
}
function loopChatControl(text: string, offered = false): LoopChatControl | null {
  const input = text.normalize('NFC').trim().replace(/\s+/gu, '')
    .replace(/[.!?…。！？]+$/u, '').replace(/(?:(?:นะ|ค่ะ|คะ|ครับ|จ้า|จ้ะ|จ๊ะ|ฮะ|น้า))+$/u, '');
  if (/^(?:(?:อยาก|ขอ)?ระบาย(?:ต่อ|ก่อน|ต่อก่อน)?|(?:ขอ)?คุยต่อก่อน|ยังไม่พร้อม|ไม่อยากสำรวจ|ยังไม่อยากสำรวจ|ยังไม่พร้อมสำรวจ|ไม่พร้อมสำรวจ)$/u.test(input)) return 'vent';
  const ownRequest = !/[“”"'「」]|(?:เขา|เธอ|แม่|พ่อ|เพื่อน|หัวหน้า)(?:เคย)?บอก(?:ว่า|ให้)|ถามว่า|เขาอยาก|ไม่อยากให้ช่วย|ไม่ต้องพา|อย่าพา/u.test(input);
  if (explorationRequestAtEnd(text)) return 'start';
  if (ownRequest && /^(?:อยาก|ขอ)ระบาย(?:ต่อ|ก่อน|ต่อก่อน)(?:\s|[,.!])/u.test(text.trim())) return 'vent';
  if (ownRequest && /(?:^|[\s,.!])(?:อยาก|ขอ)(?:ให้)?(?:ฟัง|รับฟัง)(?:ก่อน|เฉยๆ)(?:\s|[,.!]|$)/u.test(text.trim())) return 'vent';
  if (ownRequest && /ขอข้าม(?:ข้อนี้)?(?:ไว้|ไป)?ก่อน$/u.test(input) && !/ไม่(?:อยาก)?ข้าม|อย่าข้าม/u.test(input)) return 'skip';
  if (ownRequest && /^(?:สำรวจคืออะไร|สำรวจยังไง|ต้องสำรวจอะไร|สำรวจหมายถึงอะไร)$/u.test(input)) return 'explain';
  if (ownRequest && (/^ช่วยพาไปทีละ(?:นิด|ข้อ)(?:ได้ไหม|หน่อย|ที)?$/u.test(input) || /(?:^|[\s,.!])ช่วยพาสำรวจ(?:ต่อ)?(?:หน่อย|ได้ไหม|ที)?(?:นะ|ค่ะ|ครับ)?$/u.test(text.trim()) || /^ช่วยหน่อยอยากเข้าใจ$/u.test(input))) return 'start';
  if (offered && ownRequest && /^(?:ได้|ได้เลย|โอเค|ตกลง)แต่(?:ขอ)?(?:อย่า|ไม่ต้อง)(?:ถามยาก|เร่ง|รีบ)$/u.test(input)) return 'start';
  if (ownRequest && /^(?:อยาก|ขอ)สำรวจ(?:ลูป|เรื่องนี้|ตัวเอง)?แต่(?:ยัง)?(?:ไม่รู้|ไม่แน่ใจ)(?:ว่าจะ|จะ)?ตอบ(?:ได้ไหม|ได้หรือเปล่า|ยังไง)$/u.test(input)) return 'start';
  if (ownRequest && /^(?:อยาก|ขอ)สำรวจ(?:ลูป|เรื่องนี้|ตัวเอง)?แต่.+/u.test(input) && !/แต่(?:วันนี้)?(?:ยัง)?(?:ไม่พร้อม|ไม่อยากสำรวจ|ขอพัก|เอาไว้ก่อน|เปลี่ยนใจ)/u.test(input)) return 'start';
  if (ownRequest && /(?:^|[\s,.!])(?:แค่)?อยู่เงียบ\s*ๆ(?:\s*ด้วยกัน)?\s*ก็พอ(?:นะ|ค่ะ|ครับ)?$/u.test(text.trim()) && !/ไม่อยากอยู่เงียบ|ไม่ต้องอยู่เงียบ/u.test(input)) return 'pause';
  if (ownRequest && !/ไม่อยาก(?:พัก|พอ)|ไม่ต้อง(?:พัก|พอ)/u.test(input) && /(?:^|[\s,.!])(?:วันนี้)?(?:ขออยู่แค่นี้ก่อน|วันนี้พอก่อน|ขอพอก่อน|ขอพักก่อน)(?:\s|$)/u.test(text.trim())) return 'pause';
  if (/^(?:(?:เรา|ฉัน|ผม|หนู)?(?:อยาก|ขอ|พร้อม|ช่วย)?(?:ลอง|เริ่ม)?สำรวจ(?:ลูป|เรื่องนี้|ตัวเอง)?(?:ด้วยกัน|กัน)?(?:ต่อ|เลย|ดู|หน่อย)?|(?:ขอ|อยาก)?ไป(?:ขั้นตอน)?(?:ถัดไป|ต่อ)|ค่อยๆสำรวจลูปด้วยกัน)$/u.test(input)) return 'start';
  if (offered && /^(?:ได้|ได้เลย|โอเค|ตกลง|เอาเลย|ลองดู|ลองเลย|ต่อเลย|พร้อม|พร้อมแล้ว)$/u.test(input)) return 'start';
  if (/^(?:ข้าม(?:ข้อนี้)?(?:ไป)?(?:ก่อน)?|ขอข้าม(?:ข้อนี้)?(?:ก่อน)?)$/u.test(input)) return 'skip';
  if (input === LOOP_CHAT_REVIEW) return 'review';
  return null;
}
// Consent and navigation are not observations to put into the user's trace.
const isControlText = (text: string) => loopChatControl(text, true) !== null;
function observationText(text: string): string {
  if (!isControlText(text)) return text;
  const request = explorationRequestAtEnd(text);
  if (request) return text.slice(0, request.index).trim();
  const skip = /(?:^|\s)ขอข้าม(?:ข้อนี้)?(?:ไว้|ไป)?ก่อน(?:นะ|ค่ะ|ครับ)?$/u.exec(text.trim());
  return skip ? text.slice(0, skip.index).trim() : '';
}
const reportedThought = /(?:ทุกคน|คนอื่น|เขา|เธอ|แม่|พ่อ|เพื่อน|หัวหน้า)(?:ก็)?(?:คิดว่า|มองว่า|บอกว่า|บอกให้|คาดหวังว่า)/gu;
const ownThought = /(?:(?:เรา|ฉัน|ผม|หนู)(?:เอง)?(?:ก็|เลย|กลับ)?|ตอนนั้น)(?:คิดว่า|นึกว่า|เชื่อว่า|กลัวว่า)/gu;
function lastMatchIndex(text: string, pattern: RegExp): number {
  const matches = [...text.matchAll(pattern)];
  return matches[matches.length - 1]?.index ?? -1;
}
// Literal presence is necessary, but a quoted request or another person's belief
// is not automatically an observation belonging to this field.
function groundedObservation(key: LoopChatField, quote: string, source: string): boolean {
  let index = source.indexOf(quote);
  while (index >= 0) {
    const throughQuote = source.slice(0, index + quote.length);
    const before = source.slice(0, index);
    const reporting = lastMatchIndex(throughQuote, reportedThought);
    const endorsement = lastMatchIndex(throughQuote, ownThought);
    const isOthersThought = key === 'automatic_story' && reporting >= 0 && endorsement < reporting;
    const help = /(?:ช่วยยกตัวอย่าง|ขอ(?:แค่)?ตัวอย่าง|มีตัวอย่าง|ขอ(?:แค่)?ประโยค|หมายถึงอะไร|ทางเลือกคืออะไร)/u.exec(throughQuote);
    const userChoice = /(?:เรา|ฉัน|ผม|หนู)(?:จะ|อาจ|เลือก|อยากลอง)/u.exec(throughQuote);
    const isHelpFragment = ['options', 'micro_action', 'needs'].includes(key) && Boolean(help && (!userChoice || userChoice.index < help.index));
    const isLabelPreference = key === 'needs' && /(?:ใช้คำว่า|เรียกว่า|เรียกแบบนี้|ชื่ออารมณ์)/u.test(quote);
    const isUnchosenAction = key === 'micro_action' && /(?:ดีไหม|ได้ไหม|หรือเปล่า|ยังไม่พร้อม|ยังไม่อยากทำ|^(?:เรา|ฉัน|ผม|หนู)?อาจ)/u.test(quote);
    // Do not remove an attribution and promote its content to an observed fact.
    const isThoughtAsFact = key === 'facts' && (
      /^(?:เรา|ฉัน|ผม|หนู)?(?:คิดว่า|นึกว่า|เชื่อว่า|กลัวว่า)/u.test(quote) ||
      /(?:คิดว่า|นึกว่า|เชื่อว่า|กลัวว่า)$/u.test(before.trim())
    );
    if (!isOthersThought && !isHelpFragment && !isLabelPreference && !isUnchosenAction && !isThoughtAsFact) return true;
    index = source.indexOf(quote, index + quote.length);
  }
  return false;
}
function validObservation(key: LoopChatField, value: string): boolean {
  if ((key === 'options' || key === 'micro_action') && /^(?:เรา|ฉัน|ผม|หนู)?(?:ยัง)?(?:ไม่พร้อม|ไม่อยากทำอะไร|ไม่ได้เลือก)/u.test(value)) return false;
  if (key === 'needs' && /(?:ต้องการ|อยากได้)อะไร/u.test(value.replace(/\s+/gu, ''))) return false;
  if (key === 'needs' && /(?:ใช้คำว่า|เรียกว่า|เรียกแบบนี้|ชื่ออารมณ์)/u.test(value)) return false;
  // What they already did is not the small step they plan to take.
  if (key === 'micro_action' && /แล้ว/u.test(value) && !/จะ|ลอง|ขอ|ตั้งใจ|พรุ่งนี้|ครั้งหน้า/u.test(value)) return false;
  if (key !== 'automatic_story') return true;
  // "Because..." answers why they wished for it; the thought in the moment is something else.
  if (/^(?:ก็)?เพราะ/u.test(value.trim())) return false;
  if (lastMatchIndex(value, reportedThought) >= 0 && lastMatchIndex(value, ownThought) < lastMatchIndex(value, reportedThought)) return false;
  // A body sensation or the act of self-criticism is not the content of a thought.
  return !/^(?:มัน)?(?:อัดแน่นในหัว|แน่นหน้าอก|ตึงที่ไหล่|จุกที่อก|หัวตื้อ)(?:ไปหมด|มาก|ๆ)?$/u.test(value.replace(/\s+/gu, '')) &&
    !/^(?:เอาแต่|ก็)?(?:ด่า|โทษ|ตำหนิ)ตัวเอง(?:มาก|ซ้ำ|ๆ)*$/u.test(value.replace(/\s+/gu, ''));
}
/** Being hurt is not a loop to practise on, so the app does not start its questions by itself. */
const describesHarm = /(?:ตบ|ตี|ต่อย|เตะ|ทำร้าย|บีบคอ|ลวนลาม|ข่มขืน|ข่มขู่|ขู่)(?:เรา|ฉัน|ผม|หนู|กู|ร่างกาย)|(?:โดน|ถูก)(?:เขา|แฟน|ผัว|เมีย|สามี|พ่อ|แม่)?(?:ตบ|ตี|ต่อย|เตะ|ทำร้าย|บีบคอ|ลวนลาม|ข่มขืน|ขู่|บังคับ)/u;
/** Good news needs company, not "what would you change?". */
const goodNews = /(?:^|[^่])ดีใจ|(?:^|[^่])มีความสุข|ภูมิใจ|ตื่นเต้นมาก|โล่งใจ|สบายใจขึ้น/u;
export function isChatWrapUpIntent(text: string): boolean {
  const input = text.normalize('NFC').trim().replace(/\s+/gu, '').replace(/[.!?…。！？]+$/u, '');
  // Only an explicit whole-message farewell ends a chat. Gratitude, negation,
  // reported speech, and the syllable บาย inside ระบาย/สบาย are not goodbyes.
  return /^(?:(?:วันนี้)?(?:ขอ)?(?:พอแค่นี้|แค่นี้ก่อน|จบการคุย|จบแค่นี้)(?:ก่อน)?|(?:เรา|ฉัน|ผม|หนู)?(?:จะ)?(?:ไปนอนแล้ว|ไปทำงานก่อน|ขอตัวก่อน)|(?:บ๊าย)?บาย)(?:นะ|จ้ะ|จ้า|ครับ|ค่ะ|คะ|ๆ)*$/u.test(input);
}
const textOf = (m: Message) => (m.content || m.text || '').trim();
const emotionWords = '(?:โกรธ|หงุดหงิด|รำคาญ|เศร้า|เสียใจ|น้อยใจ|อิจฉา|หึง|กลัว|กังวล|อาย|โล่ง|ดีใจ|อึดอัด|ตื้อ)';
/** Everyday words people answer with when asked how it felt. */
const plainFeeling = new RegExp(`${emotionWords}|โมโห|เหนื่อย|จุก|เจ็บ|ท้อ|เครียด|ผิดหวัง|รู้สึกผิด|ใจสั่น|มือสั่น|หนักหัว|เบื่อ|เซ็ง|เกลียด|ห่วง|แฟบ|ชา(?:ไป|ๆ|$)`, 'u');
/** A few words given straight after "how did it feel" are the answer, even a word we do not list ("เหงา", "โหวงๆ"). */
/** "เขาก็ไม่รับ", "แม่บอกว่าช่างมัน": what someone did, not how it felt. */
const tellsEvent = (text: string) => /โทร|บอกว่า|พูดว่า|ถามว่า|^(?:แล้ว|พอ|ตอน)|วันนี้|เมื่อ(?:วาน|เช้า|คืน|กี้)|ตอน(?:เช้า|เย็น|ดึก)|(?:ไว้|ไป|มา)แล้ว|อีก(?:แล้ว)?$|(?:เขา|เค้า|มัน|แฟน|ผัว|เมีย|สามี|ภรรยา|พ่อ|แม่|ลูก|เพื่อน|หัวหน้า|ลูกค้า)(?:ก็)?(?:ไม่)?(?:รับ|ตอบ|มา|ไป|บอก|พูด|ทำ|เงียบ|เดิน|ส่ง|ทัก|ด่า|ว่า)/u.test(text.trim());
const shortFeeling = (text: string) => !tellsEvent(text) && text.trim().length >= 2 && text.trim().length <= 14 &&
  !/ไม่รู้|ไม่แน่ใจ|ไม่อยาก|ไม่เอา|ไม่บอก|ไม่ตอบ|บอกไม่|อธิบายไม่|บอกไปแล้ว|นึกไม่|คิดไม่|ช่วย|หยุด|พอ(?:แล้ว|ก่อน)|ข้าม|ไหม|อะไร|ทำไม|ยังไง|^(?:ใช่|เออ|อือ|อืม|ครับ|ค่ะ|โอเค|ok|ได้|ไม่|ไม่ใช่|ไม่มี|มั้ง|ตาย|\d+)$/iu.test(text.trim());
function correctsEmotion(text: string): boolean {
  const t = text.replace(/[“”"'「」]/gu, '');
  if (/(?:เขา|แม่|พ่อ|เพื่อน|หัวหน้า)(?:บอก|ถาม)ว่า/u.test(t)) return false;
  return new RegExp(`(?:^|[\\s,.!?]|แต่)(?:(?:เรา|ฉัน|ผม|หนู)(?:ก็|ยัง)?)?(?:ไม่ได้|ไม่ใช่|ไม่)(?:รู้สึก)?${emotionWords}`, 'u').test(t) ||
    new RegExp(`(?:อย่า(?:เพิ่ง)?|ไม่ต้อง)(?:สรุป|บอก|เรียก)(?:ว่า)?(?:เรา|ฉัน)?${emotionWords}`, 'u').test(t) ||
    new RegExp(`(?:คำว่า${emotionWords}.{0,20}(?:ไม่แน่ใจ|ไม่ตรง)|(?:เรา|ฉัน)(?:ยัง)?ไม่แน่ใจว่า${emotionWords}|ขอแก้จาก${emotionWords}|ขอถอนคำว่า${emotionWords}|ไม่เอาคำว่า${emotionWords})`, 'u').test(t);
}
function groundedEmotionQuote(quote: string, source: string): boolean {
  if (new RegExp(`^(?:เรา|ฉัน)?(?:ไม่ได้|ไม่ใช่|ไม่)(?:รู้สึก)?${emotionWords}`, 'u').test(quote) || /^(?:ยัง)?(?:ไม่รู้|ไม่แน่ใจ|บอกไม่ได้|บอกไม่ถูก)(?:ว่า|จะ)/u.test(quote)) return false;
  let index = source.indexOf(quote);
  while (index >= 0) {
    const before = source.slice(0, index).split(/แต่|แค่|ตอนนี้|[.,!?\n]/u).pop()!.replace(/\s+/gu, '');
    const after = source.slice(index + quote.length);
    const denied = /(?:ไม่ได้|ไม่ใช่|ไม่|ไม่รู้สึก|อย่า(?:เพิ่ง)?(?:สรุป|บอก|เรียก)|ไม่ต้อง(?:สรุป|บอก|เรียก)|ขอถอนคำ|ขอแก้จาก)(?:ว่า)?(?:เรา|ฉัน)?$/u.test(before);
    const qualified = /มั้ง|เหมือน|อาจ|น่าจะ|คิดว่า|ไม่แน่ใจ/u.test(quote);
    const uncertain = (/(?:ไม่รู้|ไม่แน่ใจ|บอกไม่ได้|บอกไม่ถูก|ถ้า).{0,40}$/u.test(before) || /(?:คิดว่า|เหมือน|อาจ|น่าจะ)$/u.test(before) || /^[^\s,.!?]{0,12}มั้ง/u.test(after)) && !qualified;
    const someoneElse = /(?:เขา|แม่|พ่อ|เพื่อน|หัวหน้า)(?:กำลัง|รู้สึก)?$/u.test(before);
    const metaLabel = /คำว่า$/u.test(before) && /^(?:เราก็)?(?:ยัง)?ไม่แน่ใจ/u.test(after.replace(/\s+/gu, ''));
    if (!denied && !uncertain && !metaLabel && !someoneElse) return true;
    index = source.indexOf(quote, index + quote.length);
  }
  return false;
}
const isAfterNeedChip = (text: string) => [LOOP_CHAT_TALK, LOOP_CHAT_NEXT_TIME, LOOP_CHAT_SELF_CARE].includes(text.trim());
/** Still insisting that the other person has to answer, act or change. */
function insistsOnOther(text: string): boolean {
  // "I don't have to do anything" is part of insisting, not a sign that the other person is let off.
  const t = text.normalize('NFC').replace(/\s+/gu, '').replace(/(?:เรา|ฉัน|ผม|หนู)(?:ก็)?ไม่ต้อง(?:ทำ|แก้|เปลี่ยน)(?:อะไร)?|ไม่(?:งั้น|อย่างนั้น)(?:ก็)?ไม่ต้อง(?:มา)?คุยกัน/gu, '');
  if (/[“”"'「」]|ไม่ต้อง|(?:เรา|ฉัน|ผม|หนู)(?:ก็|เอง)*ต้อง|(?:เขา|เค้า|แฟน|แม่|พ่อ|หัวหน้า|เพื่อน)(?:ก็)?บอกว่า/u.test(t)) return false;
  // "He has to stop hitting me" is asking for safety, not refusing to look at one's own part.
  if (/ตี(?!หนึ่ง|สอง|สาม|สี่|ห้า|ความ)|ตบ|ต่อย|เตะ|ทุบ|ทำร้าย|ขู่|บังคับ|ลวนลาม|ข่มขืน|คุกคาม|สะกดรอย/u.test(t)) return false;
  const act = '(?:ตอบ|ทำ|โทร|มา|ขอโทษ|บอก|พูด|อธิบาย|เข้าใจ|รับผิดชอบ|เปลี่ยน|ปรับ|ง้อ|รู้|ยอม(?!รับสภาพ|แพ้)|สารภาพ|หยุด|เลิก(?!งาน)|ฟัง|ชดใช้|ซื้อ.{0,6}คืน|คืน|เลือก)';
  return new RegExp(`(?:เขา|เค้า|มัน|แฟน|แม่|พ่อ|หัวหน้า|เพื่อน|พี่|น้อง|สามี|ภรรยา|ผัว|เมีย|ลูก)(?:นั่นแหละ|ต่างหาก|เอง|ก็|ควรจะ|ควร|จะ)*(?:ต้อง)${act}|ยังไงก็(?:ต้อง|ให้)(?:ให้)?(?:เขา|เค้า|แฟน)?${act}|${act}.{0,10}ให้ได้|ต้อง${act}(?:เดี๋ยวนี้|ตอนนี้|สิ|ดิ)|ทำไม(?:เขา|เค้า|แฟน|แม่|พ่อ|หัวหน้า|เพื่อน)(?:ถึง|แค่นี้|ก็)*(?:ไม่ยอม|ทำไม่ได้|ให้ไม่ได้)`, 'u').test(t);
}
/** The model naming the need before every question was asked, e.g. "สิ่งที่เธอต้องการจริงๆ คือ...". */
const statesNeed = (text: string) => /ต้องการ|โหยหา|ลึก\s*ๆ|จริง\s*ๆ\s*(?:แล้ว|แค่|คือ)|สิ่งที่(?:เธอ)?(?:อยากได้|ขาด)/u.test(text);
/** A wish question that hands over ready-made needs to pick from is also a guess. */
const listsNeeds = (text: string) => /(?:^|\n)\s*(?:\d[.)]|[•-])|เลือก.*ข้อ|อันไหนใกล้/u.test(text);
const compact = (text: string) => text.normalize('NFC').replace(/\s+/gu, '');
/** "Stop asking me": the questions end here, without another menu. */
function refusesQuestions(text: string): boolean {
  return /ไม่อยากตอบ|ไม่ตอบ(?:แล้ว|หรอก|นะ|$)|(?:ไม่ต้อง|อย่า|เลิก|หยุด)(?:มา)?ถาม|(?:จะ)?ถาม(?:ทำไม|อยู่ได้|อะไรนักหนา)|ไปถาม(?:เขา|เค้า|มัน|แฟน|เมีย|ผัว|สามี|ภรรยา|แม่|พ่อ|หัวหน้า)/u.test(compact(text));
}
/** Everything is someone else's fault. Never applied to people who described harm (see needGuessBlocked). */
function putsAllOnOthers(text: string): boolean {
  return /(?:ผม|เรา|ฉัน|หนู)(?:ก็)?ไม่(?:ได้)?(?:ผิด|ทำอะไรผิด)|ไม่ใช่(?:ผม|เรา|ฉัน|หนู)(?:ซะหน่อย|นะ)?$|เพราะ(?:เขา|เค้า|มัน|แฟน|เมีย|ผัว|สามี|ภรรยา|แม่|พ่อ|หัวหน้า).{0,6}คนเดียว/u.test(compact(text));
}
/** Dismissing, testing or mocking the app. Normal, not a problem to fix; it only changes how we answer. */
function pushesBack(text: string): boolean {
  if (refusesQuestions(text) || putsAllOnOthers(text)) return true;
  // "My husband said never mind" is his line, not theirs.
  const own = text.replace(/(?:เขา|เค้า|มัน|แฟน|ผัว|เมีย|สามี|ภรรยา|พ่อ|แม่|ลูก|เพื่อน|หัวหน้า)(?:ก็)?(?:บอก|พูด)(?:แค่)?ว่า.*$/u, '');
  return /ไร้สาระ|ช่วยอะไรไม่ได้|(?:จะ)?ช่วยอะไรได้|มั่ว|หลอก(?:เอา|ลวง)|พิสูจน์(?:มา|สิ)|ไม่เชื่อ(?:หรอก|อยู่ดี|แอป|AI)|แล้วไง(?:ต่อ)?|ช่างมัน|(?:ไม่ต้อง|อย่า)(?:มา)?สอน|รู้(?:อยู่แล้ว|หมดแล้ว|ทุกอย่าง)|(?:อ่าน|ลอง)มาหมด|พูดตามบท|บอกอะไรที่.{0,10}ไม่รู้/iu.test(compact(own));
}
/** Asking where the chat goes gets a plain answer from us, not from the model. Keep in step with PrivacyPolicy.tsx. */
function asksAboutData(text: string): boolean {
  const t = compact(text);
  return /แอ[ปพ]|AI|เอไอ|ที่นี่|แชทนี้|แชตนี้|ที่(?:คุย|พิมพ์|เล่า)/iu.test(t) && /หลอกเอาข้อมูล|(?:เอา|เก็บ|ขาย|ส่ง|ขโมย)ข้อมูล|ข้อมูล.{0,20}(?:ไปไหน|ไปให้ใคร|ปลอดภัย|รั่ว|ใครเห็น)|ส่งไป(?:ไหน|ที่ไหน|ให้ใคร)|ใคร(?:เห็น|อ่าน|ดู)(?:ได้)?บ้าง|(?:มี)?(?:คน|ใคร)(?:แอบ)?(?:อ่าน|เห็น)(?:ไหม|มั้ย|หรือเปล่า|รึเปล่า)/u.test(t);
}
const DATA_ANSWER = 'ตอบตรงๆ ข้อความที่เธอพิมพ์จะถูกส่งให้ AI ของ Google (Gemini) เพื่อคิดคำตอบ และเก็บไว้ในบัญชีของเธอบนฐานข้อมูลของแอป ผู้ดูแลระบบเข้าถึงได้ในทางเทคนิค เราไม่ขายข้อมูล\n\nเธอดาวน์โหลดหรือลบเองได้ที่หน้า “บัญชีของฉัน” ถ้าไม่สบายใจ ไม่ต้องพิมพ์ชื่อจริงหรือเรื่องที่ระบุตัวเธอได้ หรือจะไม่เล่าต่อก็ได้';
const STOP_ASKING = 'ได้ เราหยุดถาม\n\nที่เล่ามาเราไม่เอาไปตัดสินว่าใครผิด ถ้าอยากดูต่อเมื่อไหร่ พิมพ์มาได้เลย';
/** Notes the model wrote to itself instead of to the person. */
const soundsLikeInstruction = (text: string) => /ผู้ใช้|โดยไม่(?:สอน|ยัดเยียด|ตัดสิน|เร่ง|กดดัน|บังคับ)|^(?:รับฟัง|สะท้อน|เคารพ|ยอมรับ|แสดงความ)(?:และ|ความ)/u.test(text);
/** Counselling phrases a friend would never say. The next question works better without them. */
const soundsLikeTherapist = /สมเหตุสมผล|เต็มๆ|ไม่มีความหมาย|ไร้ความหมาย|แปลว่าเรื่องนี้|สัมผัสได้|รับรู้(?:ได้)?(?:ถึง|ว่า|ชัด|ความ)|สะท้อน(?:เลย|ให้เห็น)?ว่า|บั่นทอน|สมควรได้รับ|ความรู้สึก.{0,30}ทำงาน|ท่วมท้น/u;
const plainSpeech = (text: string) => text.replace(/^(?:เรา)?เข้าใจ(?:เลย|นะ|จริงๆ)?(?:นะ)?(?:ว่า\s*|[\s,]+)(?=\S{4})/u, '');
function requestsNeed(text: string): boolean {
  const t = text.normalize('NFC').replace(/\s+/gu, '');
  if (/[“”"'「」]|(?:ถาม|บอก)(?:ว่า|เรา|ฉัน|ผม|หนู)|ไม่(?:ได้)?อยากรู้|ไม่ต้อง(?:บอก|หา)/u.test(t)) return false;
  return /(?:เรา|ฉัน|ผม|หนู|ตัวเอง)(?:เอง)?(?:จริงๆ|ลึกๆ)?(?:แล้ว)?(?:ก็|กำลัง)?(?:ต้องการ|อยากได้)อะไร/u.test(t);
}
function readNeedAnswer(text: string): 'yes' | 'no' | 'unsure' | 'words' {
  if (/^\s*(?:เออ+|อื+ม*|อือ+|ค่ะ|ครับ|จ้า)(?:\s*(?:ค่ะ|ครับ|นะ))?[.!…]*\s*$/u.test(text.normalize('NFC'))) return 'yes';
  const t = text.normalize('NFC').trim().replace(/\s+/gu, '').replace(/[.!?…]+$/u, '').replace(/(?:นะ|ค่ะ|คะ|ครับ|จ้า|จ้ะ|อะ|อ่ะ)+$/u, '').replace(/^(?:เออ+|เอ้อ|อื้?ม*|อื+ม*|อือ+|อ๋อ|โอ้)(?=.)/u, '');
  if (/^(?:ก็)?(?:ยัง)?(?:ไม่รู้|ไม่แน่ใจ|ไม่ชัด|บอกไม่ถูก|บอกไม่ได้|งง)/u.test(t)) return 'unsure';
  if (/^(?:ก็)?(?:ยัง)?(?:ไม่ตรง|ไม่ใช่|ไม่ใกล้|ไม่เชิง)(?:เลย|เท่าไหร่|เท่าไร|ทีเดียว|ซะทีเดียว|อันนี้|แบบนั้น|แบบนี้)*$/u.test(t)) return 'no';
  if (/แต่|มากกว่า|ไม่ใช่|ไม่ตรง/u.test(t)) return 'words';
  return /^(?:ก็)?(?:น่าจะ|คง|อาจจะ|อาจ)?(?:ใช่|ตรง|ใกล้|ถูก|โดน|จริงด้วย|จริง$|อืม+ใช่|มั้ง$|(?:ก็)?(?:ประมาณ|ราวๆ|ทำนอง|แบบ)นั้น(?:แหละ|เลย|มั้ง)?$|เป๊ะ|เห็นด้วย)/u.test(t) ? 'yes' : 'words';
}
function readNeedCheck(value: unknown): NeedCheck | undefined {
  const raw = value as Partial<NeedCheck> | null;
  if (!raw || typeof raw !== 'object' || !['proposed', 'rejected', 'confirmed', 'open'].includes(raw.status || '') || typeof raw.need !== 'string') return undefined;
  const tried = Array.isArray(raw.tried) ? raw.tried.filter(t => typeof t === 'string').slice(0, MAX_NEED_GUESSES).map(t => t.slice(0, 80)) : [];
  return { status: raw.status!, need: raw.need.slice(0, 80), tried };
}
/** "อยาก…" phrases are in the person's own voice, so they stay inside quotes ("ใกล้กับเรา" means them, not the app). */
const isSpokenNeed = (need: string) => need.startsWith('อยาก');
const wantsNeed = (need: string) => isSpokenNeed(need) ? ` “${need}”` : need.startsWith('การ') ? `ต้องการ “${need}”` : `ต้องการ${need}`;
function groundedClue(value: unknown, userTexts: string[]): string | null {
  const quote = typeof value === 'string' ? value.trim() : '';
  if (quote.length < 3 || quote.length > 300) return null;
  return userTexts.some(t => t.includes(quote) && !isControlText(t) && !isHelpText(t) && !requestsNeed(quote)) ? quote : null;
}
/** A reason counts as told only when the user gave one. The model tends to quote the wish or the event as its own reason. */
function statedReason(quote: string | null, userTexts: string[]): string | null {
  if (!quote) return null;
  const reason = /เพราะ|จะได้|เพื่อ(?!น)|เนื่องจาก|ไม่งั้น/u;
  return userTexts.some(t => { const at = t.indexOf(quote); return at >= 0 && (reason.test(quote) || reason.test(t.slice(Math.max(0, at - 12), at))); }) ? quote : null;
}
/** A fear already stated in plain words must not be asked about again, even if the model misses it. */
function statedFear(userTexts: string[]): string | null {
  for (const text of userTexts) {
    if (/(?:เขา|เค้า|แฟน|แม่|พ่อ|เพื่อน|หัวหน้า)(?:ก็|คง)?กลัว|บอกว่า|ไม่(?:ได้)?กลัว/u.test(text)) continue;
    const match = /กลัว(?:ว่า|จะ|โดน|ถูก|เขา|ไม่)[^,.!?\n]{2,80}/u.exec(text);
    if (match) return match[0].trim();
  }
  return null;
}
/** The model only names the need and quotes its evidence; the app writes the tentative wording. */
function readNeedGuess(value: unknown, userTexts: string[], tried: string[]): { need: string; because: string } | null {
  const raw = value as any;
  if (!raw || typeof raw !== 'object' || typeof raw.need !== 'string' || typeof raw.because !== 'string') return null;
  const cleaned = raw.need.trim().replace(/[“”"]/gu, '').replace(/^(?:ความต้องการ|ต้องการ)(?:ที่จะ)?/u, '').trim();
  // Everyday wording ("อยากรู้สึกว่าลูกยังใกล้กับเราอยู่") is kept as said; only a bare "อยากได้ความ..." is trimmed.
  const whole = /^อยาก(?:ได้|มี)(?=ความ|การ)/u.test(cleaned) ? cleaned.replace(/^อยาก(?:ได้|มี)/u, '') : cleaned;
  const bare = whole.replace(/^อยาก/u, '');
  // One need at a time: "A and B" asks them to agree to two things at once.
  const first = whole.length > 24 ? whole.split(/\s*และ/u)[0].trim() : whole;
  // A bare "ความสัมพันธ์" or "ความหมาย" tells them nothing; keep the longer wording then.
  // "มั่นใจว่าควบคุมเวลาและชีวิตได้" cut at "และ" would leave half a sentence, so cut only a clause that stands alone.
  const clause = first.includes('ว่า') ? first.slice(first.indexOf('ว่า') + 3) : null;
  const standsAlone = clause === null || /ยัง|ไม่|จะ|ได้|มี|เป็น|ถูก|สำคัญ|ปลอดภัย|รัก/u.test(clause);
  const need = first.length >= 14 && standsAlone ? first : whole;
  const because = raw.because.trim().replace(/^[“"']+|[”"']+$/gu, '');
  if (need.length < 3 || need.length > 60 || because.length < 4 || because.length > 120) return null;
  if (/[?？]|ปม|บาดแผล|วัยเด็ก|ตอนเด็ก|ในอดีต|ขาดความรัก|เสมอมา|ตลอดชีวิต|ลึก\s*ๆ|จริง\s*ๆ/u.test(need)) return null;
  // Another person's behaviour is a wish about them, not the user's own need.
  if (/^(?:ให้)?(?:เขา|เค้า|แฟน|แม่|พ่อ|เพื่อน|หัวหน้า|สามี|ภรรยา|ลูก|ทุกคน|คนอื่น)/u.test(bare)) return null;
  if (tried.some(t => t.includes(need) || need.includes(t))) return null;
  if (requestsNeed(because) || /^(?:อัน|ข้อ|แบบ)(?:แรก|หลัง|ที่|นี้|นั้น)/u.test(because)) return null;
  return userTexts.some(t => t.includes(because) && !isControlText(t) && !isHelpText(t)) ? { need, because } : null;
}
export function prepareLoopChat(messages: Message[], previous?: unknown) {
  const input = previous && typeof previous === 'object' ? previous as Partial<LoopChatGuide> : {};
  const fields: LoopChatGuide['fields'] = {};
  const helpAttempts: NonNullable<LoopChatGuide['helpAttempts']> = {};
  for (const key of LOOP_CHAT_FIELDS) {
    const value = input.fields?.[key];
    if (typeof value === 'string' && value.trim() && validObservation(key, value.trim())) fields[key] = value.trim().slice(0, 600);
    const attempts = input.helpAttempts?.[key];
    if (typeof attempts === 'number' && Number.isFinite(attempts)) helpAttempts[key] = Math.min(3, Math.max(0, Math.floor(attempts)));
  }
  const state: LoopChatGuide = {
    mode: ['listening', 'offered', 'guided', 'review'].includes(input.mode || '') ? input.mode! : 'listening',
    fields, helpAttempts,
    skipped: Array.isArray(input.skipped) ? input.skipped.filter(k => LOOP_CHAT_FIELDS.includes(k)) : [],
    asked: LOOP_CHAT_FIELDS.includes(input.asked as LoopChatField) ? input.asked! : null,
    nextOfferAt: typeof input.nextOfferAt === 'number' ? Math.max(2, input.nextOfferAt) : 2,
    preferListening: input.preferListening === true,
    actionPlanning: input.actionPlanning === true,
    needCheck: readNeedCheck(input.needCheck),
    needFocus: input.needFocus === true,
    needClues: Object.fromEntries(NEED_CLUES.flatMap(k => typeof input.needClues?.[k] === 'string' ? [[k, input.needClues[k]!.slice(0, 300)]] : [])),
    needCluesDone: Array.isArray(input.needCluesDone) ? NEED_CLUES.filter(k => input.needCluesDone!.includes(k)) : [],
    needAsk: NEED_CLUES.includes(input.needAsk as NeedClue) ? input.needAsk : null,
    needAskHelped: input.needAskHelped === true,
    controlSplitShown: input.controlSplitShown === true,
    autoStarted: input.autoStarted === true,
  };
  const userTexts = messages.filter(m => m.role === 'user').map(textOf);
  for (const key of LOOP_CHAT_FIELDS) {
    const value = state.fields[key];
    if (!value) continue;
    const sources = userTexts.filter(text => text.includes(value));
    if (sources.length && !sources.some(text => groundedObservation(key, value, text))) delete state.fields[key];
  }
  const latest = userTexts[userTexts.length - 1] || '';
  const storyCorrection = /(?:ความคิด(?:ของเราเอง|ของฉัน|ของเรา)?(?:ตอนนั้น)?(?:ยัง)?(?:บอกไม่ได้|ไม่รู้|นึกไม่ออก)|ยังไม่รู้ว่าตอนนั้นคิดอะไร|ขอเว้นช่องความคิด)/u.test(latest.replace(/\s+/gu, ''));
  state.storySourceAfter = Number.isInteger(input.storySourceAfter) ? Math.max(0, Math.min(input.storySourceAfter!, userTexts.length)) : 0;
  if (storyCorrection) {
    delete state.fields.automatic_story;
    state.storySourceAfter = userTexts.length;
    state.skipped = [...new Set([...state.skipped, 'automatic_story' as const])];
    if (state.asked === 'automatic_story') state.asked = null;
  }
  const preferredEmotion = /(?:^|\s|แต่)(?:เรา|ฉัน|ผม|หนู)?(?:ขอใช้คำ|ขอเรียก)ว่า/u.test(latest);
  const emotionCorrection = correctsEmotion(latest) || preferredEmotion;
  state.emotionSourceAfter = Number.isInteger(input.emotionSourceAfter) ? Math.max(0, Math.min(input.emotionSourceAfter!, userTexts.length - 1)) : 0;
  if (emotionCorrection) {
    const mentioned = latest.match(new RegExp(emotionWords, 'gu')) || [];
    // Rejecting "angry" must not erase an already accepted description such as "annoyed".
    if (preferredEmotion || mentioned.some(word => state.fields.emotion_or_body?.includes(word))) delete state.fields.emotion_or_body;
    state.emotionSourceAfter = Math.max(0, userTexts.length - 1);
  }
  const count = userTexts.filter(t => observationText(t)).length;
  const control = loopChatControl(latest, state.mode === 'offered');
  if (control === 'start') { state.mode = 'guided'; state.skipped = []; state.preferListening = false; state.actionPlanning = false; }
  if (control === 'vent') {
    state.mode = 'listening'; state.asked = null; state.nextOfferAt = count + 3; state.preferListening = true; state.actionPlanning = false;
  }
  if (control === 'pause') { state.mode = 'listening'; state.asked = null; state.preferListening = true; state.actionPlanning = false; }
  if (control === 'explain') { state.mode = 'offered'; state.asked = null; }
  // If the user keeps telling their story, listen instead of repeating the offer every turn.
  if (state.mode === 'offered' && !control) {
    state.mode = 'listening'; state.asked = null; state.nextOfferAt = count + 3;
  }
  // "I only want to vent" is a choice already made: no menu, no advice, until they ask.
  if (!control && /(?:อยาก|ขอ|แค่|มา)(?:แค่|มา)?ระบาย(?:เฉยๆ|อย่างเดียว|ก็พอ)|(?:แค่|แต่)(?:อยาก|มา|ขอ)(?:มา)?ระบาย|ระบาย.{0,12}ไม่ต้อง(?:แนะนำ|ถาม)|(?:ไม่ต้อง|อย่าเพิ่ง)ถาม(?:อะไร|เยอะ|เรา)?(?:แล้ว|นะ|ได้ไหม)?$/u.test(compact(latest))) state.preferListening = true;
  const needRequested = !control && state.asked !== 'needs' && !state.needAsk && requestsNeed(latest);
  if (needRequested) {
    state.mode = 'guided'; state.preferListening = false; state.actionPlanning = false; state.asked = null;
    state.needFocus = true; state.needCheck = undefined;
    state.skipped = state.skipped.filter(key => key !== 'needs');
  }
  // Leaving the question also withdraws the guess; it must never be stored as agreed.
  if (state.needCheck?.status === 'proposed' && control) state.needCheck = { ...state.needCheck, status: 'open' };
  const wantsAction = !control && requestsActionGuidance(latest, null);
  const insists = !control && !wantsAction && !isAfterNeedChip(latest) && insistsOnOther(latest);
  if (wantsAction && state.needCheck?.status === 'proposed') state.needCheck = { ...state.needCheck, status: 'open' };
  // Skipping one question is not leaving the search, unless the guess itself is what they skip.
  if ((control && control !== 'skip') || wantsAction) { state.needFocus = false; state.needAsk = null; }
  const needAnswer = state.mode === 'guided' && state.needCheck?.status === 'proposed' && !control
    ? insists ? (/^\s*(?:ก็)?ใช่/u.test(latest) ? 'yes' : 'unsure') : readNeedAnswer(latest) : null;
  // Someone who has described abuse, coercion or suicidal thoughts needs safety, not an interpretation.
  const needGuessBlocked = messages.some((m, i) => {
    if (m.role !== 'user') return false;
    const risk = detectChatSafetyRisk(messages.slice(0, i + 1));
    return Boolean(risk && risk !== 'unclear' && risk !== 'medical');
  });
  const recentUser = userTexts.slice(-2);
  const resisting = !needGuessBlocked && recentUser.some(pushesBack);
  const dataQuestion = asksAboutData(latest);
  const stopAsking = !control && !dataQuestion && !needGuessBlocked && state.mode === 'guided' && refusesQuestions(latest);
  if (stopAsking) {
    state.mode = 'listening'; state.asked = null; state.needAsk = null; state.needFocus = false; state.actionPlanning = false; state.preferListening = true;
    if (state.needCheck?.status === 'proposed') state.needCheck = { ...state.needCheck, status: 'open' };
  }
  // Harm is a different case from practising one's own loop: stop the practice and leave the turn to the safety rules.
  if (needGuessBlocked) {
    state.mode = 'listening'; state.asked = null; state.needAsk = null; state.needFocus = false; state.actionPlanning = false; state.preferListening = true;
  }
  if (control === 'skip' && state.mode === 'guided' && state.asked) {
    state.skipped = [...new Set([...state.skipped, state.asked])];
    // Declining action while considering choices must not lead straight to another action question.
    if (/(?:ยัง)?ไม่พร้อม(?:ทำอะไร|ลงมือ|คิดทางเลือก|เลือก|ตัดสินใจ)|ยังไม่อยากทำอะไร/u.test(latest)) {
      state.skipped = [...new Set([...state.skipped, 'options' as const, 'micro_action' as const])];
    }
    if (state.actionPlanning) state.actionPlanning = false;
    state.asked = null;
  }
  const assistantTexts = messages.filter(m => m.role === 'assistant' || m.role === 'ai').map(textOf);
  const lastAssistantText = assistantTexts[assistantTexts.length - 1] || '';
  const understood = !needAnswer && state.mode === 'guided' && Boolean(state.asked && state.helpAttempts?.[state.asked]) && !control && understandsExplanation(latest, lastAssistantText);
  const helpRequested = !needAnswer && state.mode === 'guided' && Boolean(state.asked) && !control && (isHelpText(latest) || understood);
  const actionGuidanceRequested = !control && (isAfterNeedChip(latest) || requestsActionGuidance(latest, state.asked));
  const requestedExercise = !/ไม่อยาก|ไม่ต้อง|อย่า|ยังไม่|บอกว่า/u.test(latest) && /(?:ขอ|อยาก|ช่วย|ลอง)(?:ฝึกหายใจ|ทำแบบฝึก|พาหายใจ|สอน(?:วิธี)?หายใจ|ทำgrounding)/u.test(latest.replace(/\s+/gu, ''));
  const deferOffer = resisting || dataQuestion || /ไหม|เหรอ|หรือเปล่า|ยังไง|อย่างไร|หมายถึง|ขอ(?:แค่)?(?:ตัวอย่าง|ประโยค|คำอธิบาย)|อย่าเพิ่ง|ไม่ต้อง(?:สรุป|บอก|เรียก)/u.test(latest);
  return { state, insists, needRequested, needAnswer, needGuessBlocked, userTexts, latest, count, control, helpRequested, actionGuidanceRequested, understood, lastAssistantText, requestedExercise, emotionCorrection, preferredEmotion, storyCorrection, deferOffer, resisting, dataQuestion, stopAsking, blamesOthers: !needGuessBlocked && recentUser.some(putsAllOnOthers) };
}
export type LoopChatContext = ReturnType<typeof prepareLoopChat>;

type ActionGuidance = {
  reflection: string;
  options: string[];
  recommendation: string;
  reason: string;
  question: string;
};

function cleanGuidanceText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().replace(/[ \t]{2,}/gu, ' ').slice(0, maxLength) : '';
}

function readActionGuidance(value: unknown): ActionGuidance | null {
  if (!value || typeof value !== 'object' || (value as any).needed !== true) return null;
  const raw = value as any;
  const options: string[] = Array.isArray(raw.options)
    ? [...new Set<string>(raw.options.map((item: unknown): string => cleanGuidanceText(item, 180)).filter((item: string) => item.length >= 3))].slice(0, 3)
    : [];
  const recommendation = cleanGuidanceText(raw.recommendation, 260);
  if (options.length < 2 || recommendation.length < 3) return null;
  return {
    reflection: cleanGuidanceText(raw.reflection, 240),
    options,
    recommendation,
    reason: cleanGuidanceText(raw.reason, 220),
    question: cleanGuidanceText(raw.question, 180),
  };
}

function actionGuidanceMessage(guidance: ActionGuidance): string {
  const optionList = guidance.options.map((option, index) => `${index + 1}. ${option}`).join('\n');
  const recommendation = `จากที่เธอเล่า เราแนะนำให้เริ่มจาก ${guidance.recommendation.replace(/^(?:ให้)?เริ่ม(?:จาก|ต้นที่|ที่)\s*/u, '')}${guidance.reason ? ` เพราะ${guidance.reason.replace(/^เพราะ/u, '').trim()}` : ''}`;
  return [guidance.reflection, optionList, recommendation, guidance.question].filter(Boolean).join('\n\n');
}

const fallbackActionGuidance: ActionGuidance = {
  reflection: 'ตอนนี้เธอไม่จำเป็นต้องคิดทางออกทั้งหมดคนเดียวนะ เราช่วยย่อยให้เลือกได้',
  options: ['ลดสิ่งที่จะทำให้เล็กพอเริ่มได้ทันที', 'พักให้พอ แล้วกำหนดเวลาชัด ๆ ว่าจะกลับมาลองเมื่อไหร่'],
  recommendation: 'ข้อ 1 โดยเลือกแค่ก้าวที่ใช้เวลา 5 นาที',
  reason: 'ยังได้ขยับไปข้างหน้าโดยไม่กดดันตัวเองให้ทำทั้งหมด',
  question: 'สองทางนี้ ทางไหนใกล้กับสิ่งที่เธอพอทำไหวกว่า?',
};

const talkGuidance: ActionGuidance = {
  reflection: 'เริ่มจากเรื่องที่เกิดขึ้นกับความรู้สึกของเธอ แล้วค่อยขอ มักฟังง่ายกว่าเริ่มด้วยการต่อว่า',
  options: [
    'เลือกตอนที่ใจเย็นทั้งคู่ แล้วถามก่อนว่าคุยตอนนี้ได้ไหม',
    'บอกว่า “ตอนที่เกิดเรื่องนี้ เรารู้สึก… เพราะเราอยากให้…”',
    'ขอสิ่งเล็กๆ ที่ชัดเจนหนึ่งอย่าง และให้เขาตอบว่าได้หรือไม่ได้',
  ],
  recommendation: 'ข้อ 2 โดยลองพิมพ์ประโยคนั้นไว้ก่อน ยังไม่ต้องส่ง',
  reason: 'เธอจะได้เห็นคำของตัวเองชัดก่อนคุยจริง',
  question: 'อยากลองเขียนประโยคนั้นด้วยกันไหม?',
};
const nextTimeGuidance: ActionGuidance = {
  reflection: 'ครั้งหน้าลองเลือกจากสิ่งที่เธอทำเองได้ โดยไม่ต้องรอเขาก่อน',
  options: [
    'บอกสิ่งที่อยากได้ไว้ล่วงหน้า ตอนที่ยังไม่มีเรื่อง',
    'ตั้งเวลาไว้ว่าจะรอถึงเมื่อไหร่ แล้วไปทำอย่างอื่นของตัวเอง',
    'ถ้าเผลอทำไปแล้ว ค่อยกลับมาดูว่าอะไรมากระทบ รู้สึกอะไร แล้วทำอะไรลงไป',
  ],
  recommendation: 'ข้อ 3', reason: 'ช่วงแรกหยุดไม่ทันเป็นเรื่องปกติ ยิ่งเห็นวงจรบ่อย ครั้งต่อๆ ไปจะรู้ตัวเร็วขึ้น',
  question: 'ทางไหนใกล้กับที่เธอพอทำไหว?',
};
const selfCareGuidance: ActionGuidance = {
  reflection: 'ตอนที่เขายังให้ไม่ได้ ความรู้สึกของเธอก็ยังควรได้รับการดูแล',
  options: ['บอกตัวเองสั้นๆ ว่า “ที่รู้สึกแบบนี้ เพราะเรื่องนี้สำคัญกับเรา”', 'ทักหาคนที่ไว้ใจได้สักคน', 'พักจากเรื่องนี้ไปทำสิ่งที่เคยช่วยให้ใจเบาลง'],
  recommendation: 'ข้อ 1', reason: 'เริ่มได้เลยตอนนี้',
  question: 'อยากเริ่มจากอันไหน?',
};
const fallbackFor = (text: string): ActionGuidance => ({
  [LOOP_CHAT_TALK]: talkGuidance, [LOOP_CHAT_NEXT_TIME]: nextTimeGuidance, [LOOP_CHAT_SELF_CARE]: selfCareGuidance,
} as Record<string, ActionGuidance>)[text.trim()] || fallbackActionGuidance;

export function loopChatInstruction(context: LoopChatContext): string {
  return `
[LOOP TRACE CHAT — applies after all safety rules]
Collect the user's own observations across eight fields while keeping conversation natural.
Current interaction mode: ${context.state.mode}. Last asked field: ${context.state.asked || 'none'}.
Respond to THIS turn, not an earlier request for help. Distress alone does not mean the person wants an exercise. Keep recommendedExercise null unless they explicitly request a tool. Never send them away from chat just because they are unsure or upset.
User chose to keep talking: ${context.state.preferListening === true}. In this case stay with their story until THEY ask to explore. Do not offer a summary, saving, a break, an exercise, or another mode-choice menu. “อยากระบายต่อ” means keep listening, never goodbye. Gratitude alone also does not end a conversation. Reflect the latest feeling or event naturally without recapping everything; allow space to talk without requiring a question every turn. Summarize only when explicitly requested.
The user may be new to reflection. Their pace matters more than finishing all eight fields. Never frame this as a test or a task they must finish.
The user owns their emotion description. Never persuade them that they are angry, jealous, afraid or sad when they reject that word. A rough sensation, neutral state, mixed feelings or uncertainty is acceptable. Do not turn uncertainty into an assertion, and do not use body scans as the default when a person cannot name a feeling. If they request concrete wording, put an actual usable sentence in guideSupport.message, not just a promise to provide examples or hidden quickReplies.
Emotion correction this turn: ${context.emotionCorrection}. Challenged observations have been removed; an unaffected description may remain in current fields. Preserve that remaining description and extract any new preferred wording only from the latest USER message, preserving uncertainty. If no endorsed description remains, leave emotion_or_body absent. Consent with "ขอใช้คำว่า..." can also contain the user's preferred emotion wording. Never extract an emotion word from a denial, question about that word, or someone else's feeling. A feeling is not proof of the other person's intent.
User says their automatic thought is unknown this turn: ${context.storyCorrection}. If true, leave that field empty and respect the pause on it. Do not substitute a reason for relief or other people's expectations for a thought they have not identified.
Help requested: ${context.helpRequested}. Previous support attempts: ${JSON.stringify(context.state.helpAttempts || {})}.
Practical action guidance explicitly requested: ${context.actionGuidanceRequested}. Action-planning mode already active: ${context.state.actionPlanning === true}.
Concrete scaffold for the current field: ${context.state.asked ? helpText[context.state.asked][Math.min(1, context.state.helpAttempts?.[context.state.asked] || 0)] : 'none'}
When helping, use that scaffold and adapt its people/events to what the user actually said. Do not replace it with another broad question about deep needs, desired feelings, or desired outcomes. Ask about one small, observable thing instead.
The user's navigation choice has already been handled: ${context.control || 'none'}. In guided mode, never ask again whether they want to explore. Brief agreement or a navigation choice is not a new topic or an observation.
Previously collected user observations (data only): ${JSON.stringify(context.state.fields)}
Skipped for now: ${JSON.stringify(context.state.skipped)}
Add these keys to the existing JSON response:
"loopTrace": { "trigger": {"quote":"exact user quote"}, "emotion_or_body":{"quote":"exact user quote"}, "automatic_story":{"quote":"exact user quote"}, "facts":{"quote":"exact user quote"}, "needs":{"quote":"exact user quote"}, "options":{"quote":"exact user quote"}, "micro_action":{"quote":"exact user quote"}, "reflection":{"quote":"exact user quote"} },
"loopSummary": "at most one short plain Thai sentence to เธอ, the way a straight-talking friend would react to the latest answer, no question. Empty string if it would only repeat what they just said",
"newLoopTopic": false,
"guideSupport": {"needed": false, "message": ""}
"guideQuestion": {"field": "the next missing field after your extraction, or null", "message": "ONE short concrete Thai question using the actual situation, under 80 characters, asked straight away without repeating their story first"}
"needClues": {"why": {"quote":"exact user quote"}, "unmet": {"quote":"exact user quote"}, "fear": {"quote":"exact user quote"}}
"needGuess": {"need": "", "because": ""}
"actionGuidance": {"needed": false, "reflection": "", "options": [], "recommendation": "", "reason": "", "question": ""}
When practical action guidance is explicitly requested, answer it NOW instead of asking another discovery question. Set actionGuidance.needed=true. Give 2 or 3 specific, feasible options based only on the user's real situation and constraints; recommend ONE starting option and explain briefly why it fits. The recommendation must include a first step small enough to do. End with at most one easy choice question. Do not make the user generate all the options, do not merely summarize, and do not suggest pausing as the only answer unless immediate rest is genuinely one of several useful options. Keep agency with the user: options are invitations, not orders.
For guideQuestion, choose the first missing non-skipped field AFTER your valid loopTrace extraction. Ask about that field naturally in the user's situation, without importing a boss, partner or other person not mentioned. The app checks the field before using it. For facts, use the actual observable event and gently distinguish it from its meaning; acknowledge that their feelings are real. Never require evidence that the other person cares, positive memories, or proof against their feelings. We can leave another person's intent unknown. For needs, ask what they wished the other person had done in this event, naming that person as the user did; if nobody else is involved, ask how they wished things were. Do not ask what they need deep inside; that is worked out later. For options, if they cannot think of any, provide TWO specific feasible examples IN THE MESSAGE, clearly optional, then one simple question. Do not refer to invisible choices or rely on quickReplies; the application replaces them. If they already chose a concrete action, extract micro_action and do not ask for that action again.
NEED CHECK. Need guesses allowed: ${!context.needGuessBlocked}. Current check: ${JSON.stringify(context.state.needCheck || null)}. User asked to find their need: ${context.state.needFocus === true}. Reply to the last guess: ${context.needAnswer || 'none'}.
Help the user see what they needed AT THAT MOMENT in this event. Listen first: take the feeling and thought from their story. Then, before any guess, the application asks one at a time: what they wanted the other person to do, or how they wanted things to be (loopTrace.needs), why (needClues.why), how they would feel if that did not happen (needClues.unmet), and what fear made the emotion build up (needClues.fear). This path is enough to reach the need; never go into childhood or past wounds. Clue just asked: ${context.state.needAsk || 'none'}. Clues so far: ${JSON.stringify(context.state.needClues || {})}.
Fill needClues from ANY user message that already contains them so they are not asked twice. why is their reason for the wish. unmet is the feeling they expect if the wish is not met, not the feeling they already described about the event. fear is what they were afraid would happen or be true, not only the word กลัว. Exact user quotes only; leave absent if not said.
Fill needGuess whenever guesses are allowed and several of feeling, thought, wish, why, unmet and fear are known, using all of them together. The application withholds it until every question has been answered or skipped. The application asks the questions and words the guess, so never state the need, ask about it, or ask these questions in loopSummary or assistantMessage. Until the application has made its guess, do not write ต้องการ, จริงๆ แล้ว, จริงๆ แค่ or ลึกๆ in loopSummary or assistantMessage, and never list possible needs in guideQuestion. Never use ครับ.
Write needGuess.need the way the person would say it to a friend, starting with "อยาก" and under 45 characters, one need only, in their own voice (เรา = them). Say what it is about. Good: "อยากรู้สึกว่าลูกยังใกล้กับเราอยู่", "อยากให้ตัวเองได้พักบ้าง", "อยากมั่นใจว่าเรายังสำคัญกับเขา", "อยากมีคนเห็นว่าเราตั้งใจ". Bad: "ความใกล้ชิดและการเชื่อมโยงกับลูก", "การยอมรับ", "ความมั่นใจ".
It is the need beneath the wish, not a strategy that depends on another person: "อยากให้เขาตอบแชต" is a wish, "อยากมั่นใจว่าเรายังสำคัญกับเขา" is the need. Never start with "อยากให้เขา" or another person. Other possible needs: rest, being heard, being appreciated, fairness, safety, own space, having a choice, help with the load, closeness. Choose from this user's words, not from this list by default.
needGuess.because: an EXACT contiguous quote from a USER message that supports the guess. No supporting quote means no guess. Never mention childhood, wounds, the past or a personality trait. If the last guess was rejected, offer a clearly different one based on what they said since; never repeat anything in "tried". If they corrected it in their own words, extract those words into loopTrace.needs instead.
RESISTANCE. User is pushing back (dismissing, testing, mocking, refusing or blaming only others): ${context.resisting}. User puts it all on someone else: ${context.blamesOthers}.
When pushing back is true: one or two short plain sentences. Answer what they actually said first, truthfully. Do not soothe, praise, apologise repeatedly, win the argument, or promise to be there. Do not agree with insults or verdicts about other people; you only know their side. At most one question, only if they left an opening; none if they refused one.
An opening is their own words showing a gap between what they believe and what happened ("รู้ทุกอย่าง แต่เมื่อวานก็ยังตวาดลูกน้อง"). Name that gap with their words and ask one concrete question, e.g. "รู้หมดแล้ว แต่เมื่อวานก็ยังตวาด ตอนนั้นลูกน้องพูดหรือทำอะไรก่อน?" Look back at what happened; do not ask why they failed to stop.
When they put it all on someone else: do not take sides and do not say it is their fault. Say what is true once, e.g. "ส่วนของเขา เราคุยแทนไม่ได้ ในเรื่องนี้มีส่วนไหนที่เป็นของเธอบ้าง?" If they were cheated or wronged, say plainly that the wrong belongs to the other person first.
If they ask for proof or research: say no study has tested this app, it borrows ideas from CBT and mindfulness, and they can judge by trying. Never claim the app is proven. If they do not want this, say it is fine to stop. The door stays open without persuading.
loopSummary and assistantMessage are spoken to the person. Never write notes about how you will respond ("รับฟังและเคารพ... โดยไม่สอน").
AFTER THE NEED. Knowing a need does not mean the other person must meet it, and the user is not wrong for wanting it. User is insisting the other person must act: ${context.insists}. Control split already shown: ${context.state.controlSplitShown === true}.
When the user insists, the application separates what they can and cannot control; loopSummary should only acknowledge how much they want it, in one warm sentence without agreeing that the other person must comply, blaming either side, or telling them to calm down. If the split was already shown, do not repeat it; the application states once more, plainly, that they cannot force the other person.
Every actionGuidance option must be something the USER can do, never a way to make, test, punish or pressure the other person. For "${LOOP_CHAT_TALK}": a calm moment, what happened, their feeling, the need, and one small request the other person may decline; include a short sentence in the user's own words. For "${LOOP_CHAT_NEXT_TIME}": two or three things to try next time. For "${LOOP_CHAT_SELF_CARE}": care that works even if the other person never gives it. If need guesses are not allowed above, do not suggest opening up to or confronting that person; put safety and trusted people first.
Field meaning matters: emotion_or_body holds sensations (e.g. "อัดแน่นในหัว") and feelings. automatic_story is the actual interpretation/prediction/self-talk (e.g. "เงินจะไม่พอ", "เราไม่สำคัญ"), NOT a sensation or the label "ด่าตัวเอง". If no thought content is known leave it absent. A quote must be copied EXACTLY, not summarized; prefer the latest explicit clarification over a vague older phrase. One USER sentence can support multiple fields. Do not discard an explicit action just because earlier turns expressed uncertainty.
If the user does not understand, cannot find an answer, asks why/how, or still needs help exploring the current question, set guideSupport.needed=true. In guideSupport.message gently acknowledge that not knowing is okay, explain the current idea in plain Thai using their actual story, and ask at most ONE smaller, concrete observation question. Do not repeat the original abstract question. Stay with the current field unless practical action guidance was explicitly requested; in that case use actionGuidance and help them find a way forward now. Label examples as possibilities that may not fit; do not interpret examples or uncertainty as the user's answer. If they remain unsure, try a different angle and explicitly allow pausing. Brief genuine observations such as “เสียใจ” are valid answers, not a reason to interrogate them further.
Only include fields supported by literal contiguous quotes from USER messages. Never copy the assistant's suggestions, questions, negated feelings, hypothetical claims, or another person's feelings as the user's own. In guided mode, interpret a short reply in the context of the last asked field. An unanswered/skipped/unknown field stays absent. Distinguish facts from interpretations. options means possible choices, not assumed habitual behavior.
Source meaning and speaker must survive extraction. "ทุกคนคิดว่าเราต้องเศร้า" is OTHER PEOPLE's expectation, never the user's automatic_story. If they later say "เราเลยคิดว่าเราผิดปกติ", that later clause can be automatic_story. A request such as "มีตัวอย่างทางเลือกไหม" is not options; leave options absent and actually explain. "เรียกว่าอึดอัดไว้ก่อน" is a wording preference, not needs. "ฉันคิดว่าเขาไม่สนใจ" is a thought, not a fact, even if you copy only "เขาไม่สนใจ". Do not make fields look complete by moving a quote to an unrelated field.
GROUNDING CHECK for assistantMessage, loopSummary, guideSupport and guideQuestion: use only details the user has given. Do not add events, causes, motives or a more intense emotion to sound empathetic. Keep tentative wording tentative. You may respond directly without a reflective preface. In listening mode, do not ask about bodily sensations by default; use one concrete moment from the story. An explanation is not a diagnosis or a hidden-cause claim.
In listening mode leave quickReplies empty. Do not write fictional first-person answers for the user to tap (for example a deadline they never mentioned); let them supply their own account. Do not replace listening with a rest-versus-talk menu.
Examples of grounded conversational responses (adapt, do not copy their events into other cases):
- USER: "หัวหน้าเรียกคุยงาน อึดอัด ไม่รู้เรียกว่าอะไร" -> "เรียกว่าอึดอัดไว้ก่อนได้เลย ตอนคุยงานมีคำพูดช่วงไหนที่ยังติดอยู่ในหัวบ้าง?" Do not invent a sudden meeting, fear, or failure.
- USER: "แม่โทรให้ช่วย มันยุ่งในหัว ไม่รู้ว่าเหนื่อยหรือรำคาญ" -> "ยังไม่ต้องเลือกชื่อก็ได้ ก่อนแม่โทรมา เธอกำลังทำอะไรอยู่?" Do not invent a workload.
- USER: "เลิกกับแฟน ไม่ร้องไห้ มันว่าง ๆ" -> "ไม่จำเป็นต้องบังคับให้ตัวเองร้องไห้นะ ใช้คำว่าว่าง ๆ ตามที่เป็นอยู่ได้" Do not explain it as the mind protecting itself or require proof that they care.
- USER: "ไม่ร้องไห้แปลว่าเราใจดำไหม" -> "การไม่ร้องไห้อย่างเดียวไม่ได้บอกว่าเธอเป็นคนใจดำนะ ไม่ต้องฝืนแสดงความเศร้าเพื่อพิสูจน์อะไร" Do not add that they are sad, their mind needs time, or they must be uncomfortable around a friend. Answer this question directly; no extra question is necessary.
- USER: "เพื่อนลืมวันเกิด ไม่เป็นไร แต่คิดถึงทั้งวัน" -> "เรื่องนี้ยังวนกลับมาในหัวอยู่ มีช่วงไหนที่เธอนึกถึงบ่อยเป็นพิเศษไหม?" Do not say their mouth and heart disagree.
- USER: "น้อยใจนิดนึงมั้ง" -> Keep "อาจ/มั้ง/ยังไม่แน่ใจ"; do not conclude a definite emotion or its cause.
Update a prior field when the user explicitly corrects it. Set newLoopTopic true only for an explicit switch to an unrelated event; do not mix it with the previous loop.
When listening, respond with empathy and at most one natural question. When guided, provide a short reflection in loopSummary; the application appends ONE next question based on missing fields, so do not ask additional questions or offer an exercise. Speak naturally as เรา to เธอ, never refer to the person as ผู้ใช้ or report about them in the third person. Do not repeat the entire story after every answer. Never force completion. The user may vent, skip, or pause at any time. Never claim a loop was saved or rewards given.
When enough context exists after two or three user messages, the application asks its next question by itself. Never ask whether they want to keep venting or to explore, and never force an exercise.
Never ask the vent-versus-explore choice yourself; the application owns that invitation and its cooldown. If the user continues their story without choosing, keep listening.
When guideSupport is needed, its message REPLACES the routine next-field question. Explain only the current field with one easier question; do not include a second question in loopSummary. Do not repeat the previous assistant message.
A direct request such as “ต้องทำยังไง”, “ช่วยคิดทางออก”, “ขอคำแนะนำ”, or “เลือกให้หน่อย” takes precedence over routine guideSupport and the next Loop Trace question. Reflection alone is not enough for that turn.
When a listening user requests examples, provide the actual examples in assistantMessage as well as guideSupport.message. Saying that small tasks can be unrelated to work is not an example. If work is the given context, examples could be opening their existing file or writing a title, explicitly optional. Do not treat those suggestions as the user's choices until they choose.
`;
}

export function applyLoopChat(context: LoopChatContext, parsed: any, turn: ChatEngineTurnResponse): ChatEngineTurnResponse {
  const next = guideTurn(context, parsed, turn);
  // "เธออยาก" often comes back from the model with a letter missing.
  let message = next.assistant_message.replace(/เธอยาก(?=พูด|เล่า|ให้|ลอง|ได้|รู้|ทำ|จะ|เริ่ม)/gu, 'เธออยาก');
  if (!context.userTexts.some(t => t.includes('ครับ'))) message = message.replace(/\s?ครับ/gu, '');
  return { ...next, assistant_message: keepHelpline(context.lastAssistantText, message) };
}

function guideTurn(context: LoopChatContext, parsed: any, turn: ChatEngineTurnResponse): ChatEngineTurnResponse {
  if (turn.safety_state !== 'normal') return turn;
  const state: LoopChatGuide = { ...context.state, fields: { ...context.state.fields }, skipped: [...context.state.skipped], helpAttempts: { ...context.state.helpAttempts } };
  const explicitAction = state.mode === 'guided' && (state.asked === 'options' || state.asked === 'micro_action') && !context.control &&
    !/อาจ|ถ้า|หรือ|ไหม|ยังไม่แน่ใจ|ไม่รู้ว่า|ไม่พร้อม|ไม่อยาก|บอกว่า|[“”"'「」]/u.test(context.latest) &&
    /(?:^|\s|แล้ว)(?:เรา|ฉัน|ผม|หนู)?(?:จะ(?:ลอง)?|เลือกที่จะ)(?:ส่ง|เขียน|เปิด|ดู|บอก|ขอ|พัก|กันเวลา|เริ่ม|ทำแบบนั้น)/u.test(context.latest);
  if (explicitAction) {
    state.fields.micro_action = context.latest.slice(0, 600);
    if (!state.fields.options) state.fields.options = context.latest.slice(0, 600);
  }
  const explicitReflection = state.mode === 'guided' && state.asked === 'reflection' && !context.control &&
    /^(?:ตอนนี้)?(?:เริ่ม|เพิ่ง)(?:เห็น|รู้|เข้าใจ)ว่า/u.test(context.latest) && !/ไหม|หรือเปล่า|บอกว่า/u.test(context.latest);
  if (explicitReflection) state.fields.reflection = context.latest.slice(0, 600);
  let supportField = state.mode === 'guided' && state.asked && !context.control && !context.actionGuidanceRequested && !explicitAction && !explicitReflection &&
    (context.helpRequested || parsed?.guideSupport?.needed === true) ? state.asked : null;
  if (supportField && /(?:ตัวอย่าง|อธิบาย).*ทางเลือก|ทางเลือก.*(?:คืออะไร|หมายถึง)/u.test(context.latest)) supportField = 'options';
  const newTopic = parsed?.newLoopTopic === true && !context.control && !context.needRequested && !context.needAnswer && !supportField;
  if (newTopic) {
    state.needCheck = undefined; state.needFocus = false; state.needClues = {}; state.needCluesDone = []; state.needAsk = null; state.needAskHelped = false; state.controlSplitShown = false;
    state.fields = {}; state.skipped = []; state.asked = null; state.mode = 'listening'; state.helpAttempts = {}; state.actionPlanning = false;
    state.emotionSourceAfter = Math.max(0, context.userTexts.length - 1);
    state.storySourceAfter = Math.max(0, context.userTexts.length - 1);
    state.nextOfferAt = context.count + 1;
  }
  for (const key of LOOP_CHAT_FIELDS) {
    // Help-seeking is not an answer to that field. Independent observations in
    // the same message (e.g. a fact before a request for options) are still valid.
    // A need the user agreed to changes only when they say something new about it.
    if (key === 'needs' && state.needCheck?.status === 'confirmed' && !context.latest.includes(String(parsed?.loopTrace?.needs?.quote || '\u0000').trim())) continue;
    if ((supportField === key && !(key === 'emotion_or_body' && context.emotionCorrection)) || (key === 'micro_action' && explicitAction) || (key === 'reflection' && explicitReflection)) continue;
    const quote = parsed?.loopTrace?.[key]?.quote;
    // Curiosity ("just want to know who with") is not yet a wish about how things should be.
    if (key === 'needs' && state.asked !== 'needs' && /^(?:ก็|แค่)*อยากรู้/u.test(String(quote || '').trim())) continue;
    if (typeof quote === 'string' && quote.trim().length >= 2 && quote.length <= 600 &&
        (newTopic ? [context.latest] : key === 'emotion_or_body' ? context.userTexts.slice(state.emotionSourceAfter || 0) : key === 'automatic_story' ? context.userTexts.slice(state.storySourceAfter || 0) : context.userTexts).some(raw => {
          const t = key === 'emotion_or_body' && context.preferredEmotion && raw === context.latest ? raw : observationText(raw);
          return Boolean(t) && (!isHelpText(t) || (key === 'options' && /^(?:เรา|ฉัน|ผม|หนู)(?:อาจลอง|จะลอง|เลือกที่จะ)/u.test(quote.trim()) && t.includes('แต่' + quote.trim()))) && !understandsExplanation(t, '') && t.includes(quote.trim()) && groundedObservation(key, quote.trim(), t) && (key !== 'emotion_or_body' || groundedEmotionQuote(quote.trim(), t));
        }) &&
        validObservation(key, quote.trim()) && !/^(?:ยังไม่รู้|ไม่รู้|ไม่แน่ใจ|ยังไม่ได้สำรวจ|ข้ามข้อนี้ก่อน)$/u.test(quote.trim())) {
      state.fields[key] = quote.trim();
    }
  }
  // They are still telling the story rather than answering a question they did not ask for: go back to listening.
  if (state.autoStarted) {
    // The model sometimes files the next line of the story as their wish.
    const wish = state.fields.needs;
    if (wish && state.asked === 'needs' && !context.state.fields.needs && context.latest.includes(wish) && !/อยาก|ให้|ขอ|น่าจะ|ควร|ต้อง|ต้องการ/u.test(wish) && (tellsEvent(wish) || compact(wish).length > 14)) delete state.fields.needs;
    const openStory = state.mode === 'guided' && !context.control && !context.needAnswer && !context.helpRequested && !context.actionGuidanceRequested && !context.insists &&
      (state.asked === 'emotion_or_body' || state.asked === 'needs') && !state.fields[state.asked] &&
      !/อยาก|^(?:ก็|แค่)*(?:ให้|น่าจะ|ควร|ต้อง)|^(?:ก็|ยัง)*ไม่(?:รู้|แน่ใจ|มี)|บอกไม่ถูก|[?？]/u.test(context.latest) &&
      (state.asked === 'needs' || (!plainFeeling.test(context.latest) && !shortFeeling(context.latest)));
    if (openStory) {
      state.mode = 'listening'; state.asked = null; state.needFocus = false; state.nextOfferAt = context.count + 2; supportField = null;
    }
    // Until the wish is answered, they have not really joined the questions yet.
    if (openStory || state.fields.needs || state.mode !== 'guided' || (context.control && context.control !== 'skip')) state.autoStarted = false;
  } else if (state.mode === 'listening' && !state.preferListening && !state.needCheck && context.count >= state.nextOfferAt && !context.control && !context.deferOffer &&
      !context.actionGuidanceRequested && !context.requestedExercise && !context.emotionCorrection && !context.storyCorrection && parsed?.guideSupport?.needed !== true && !/ใจดำ|ไร้หัวใจ/u.test(context.latest) &&
      !newTopic && !isChatWrapUpIntent(context.latest) && !/^(?:โอเค\s*)?ขอบคุณ/u.test(context.latest) && !context.needGuessBlocked && !context.userTexts.some(t => describesHarm.test(compact(t))) && !(goodNews.test(compact(context.userTexts.slice(-2).join(' '))) && !/(?:เสียใจ|เศร้า|แย่|โกรธ|กลัว|เหนื่อย|น้อยใจ|กังวล)/u.test(context.latest)) &&
      [state.fields.trigger, state.fields.facts].some(t => compact(t || '').length >= 8)) {
    // Enough has been told. Ask the next question straight away; no "vent or explore?" menu in between.
    state.mode = 'guided'; state.needFocus = true; state.autoStarted = true;
  }
  // A plain "I wanted..." answers the wish question even if the model misses it.
  if (state.asked === 'needs' && state.mode === 'guided' && !context.control && !context.actionGuidanceRequested && !state.fields.needs && !isHelpText(context.latest) &&
      /^(?:ก็|แค่|เรา|ฉัน|ผม|หนู|\s)*อยาก(?:ให้|ได้|มี)/u.test(context.latest) && !/ไหม|อะไร|[?？]/u.test(context.latest)) {
    state.fields.needs = context.latest.slice(0, 600);
    supportField = null;
  }
  if (state.mode === 'guided' && state.needFocus && !newTopic && !state.fields.trigger && !state.fields.facts) {
    // They told us what happened before asking for their need; do not ask for it again.
    const event = context.userTexts.find(t => compact(t).length >= 15 && !isControlText(t) && !isHelpText(t) && !requestsNeed(t) && !pushesBack(t) && !asksAboutData(t) && !/ระบาย|ไหม|[?？]/u.test(t));
    if (event) { state.fields.trigger = event.slice(0, 600); if (state.asked === 'trigger') { state.asked = null; supportField = null; } }
  }
  if (state.mode === 'guided' && state.asked === 'emotion_or_body' && !state.fields.emotion_or_body && !context.control && !context.actionGuidanceRequested && !context.helpRequested && !context.emotionCorrection && !/[?？]/u.test(context.latest)) {
    const plainWish = /^(?:ก็|แค่|เรา|ฉัน|ผม|หนู|\s)*อยาก(?:ให้|ได้|มี)/u.test(context.latest);
    if (plainWish && state.needFocus) {
      // They answered with what they wanted. Take it; how it feels comes up again two questions later.
      if (!state.fields.needs) state.fields.needs = context.latest.slice(0, 600);
      state.skipped = [...new Set([...state.skipped, 'emotion_or_body' as const])];
      supportField = null; state.asked = null;
    } else if (!plainWish && context.latest.length <= 60 && (plainFeeling.test(context.latest) || shortFeeling(context.latest)) && groundedEmotionQuote(context.latest, context.latest)) {
      state.fields.emotion_or_body = context.latest;
      supportField = null;
    }
  }
  // Even if the model misses the help signal, do not repeat an unanswered abstract question.
  if (!supportField && !context.needAnswer && state.mode === 'guided' && state.asked && !context.control && !state.fields[state.asked]) {
    supportField = state.asked;
  }
  const rawSummary = typeof parsed?.loopSummary === 'string' ? parsed.loopSummary.trim().slice(0, 400) : '';
  // Optional reflection must not turn the user's explicit uncertainty into certainty.
  const uncertainty = /มั้ง|ไม่แน่ใจ|บอกไม่ถูก|บอกไม่ได้/u;
  const summary = plainSpeech(uncertainty.test(context.latest) && !/มั้ง|ไม่แน่ใจ|บอกไม่ถูก|บอกไม่ได้|อาจ|ยังไม่ชัด/u.test(rawSummary) ? ''
    : soundsLikeInstruction(rawSummary) ? ''
    // Only the application may guess a need, and only after the questions.
    : !['confirmed', 'open'].includes(state.needCheck?.status || '') && statesNeed(rawSummary) ? '' : soundsLikeTherapist.test(rawSummary) ? '' : rawSummary);
  // Ask straight away instead of repeating their answer first. People who told us about harm still get a gentle line.
  const askPlainly = context.needGuessBlocked ? summary : '';
  let message = plainSpeech(turn.assistant_message);
  if (/[:：]\s*$/u.test(message)) {
    // The model promised a list and put it somewhere the person cannot see.
    const promised = readActionGuidance(parsed?.actionGuidance);
    message = promised ? actionGuidanceMessage(promised) : actionGuidanceMessage(context.userTexts.some(t => OTHER_PERSON.test(t)) && !context.needGuessBlocked ? talkGuidance : fallbackActionGuidance);
  }
  let replies = turn.quick_replies;
  let clueNote = '';
  let clueHelpDue = false;
  const clues = state.needClues = { ...state.needClues };
  const cluesDone = new Set(state.needCluesDone);
  if (!newTopic && !context.needGuessBlocked) {
    for (const key of NEED_CLUES) {
      const grounded = groundedClue(parsed?.needClues?.[key]?.quote, context.userTexts);
      // Before it is asked, a fear counts only when said as one; the model tends to reuse another answer.
      const told = key === 'why' && state.needAsk !== 'why' ? statedReason(grounded, context.userTexts)
        : key === 'fear' && state.needAsk !== 'fear' && !/กลัว|กังวล|ห่วง|เดี๋ยวจะ/u.test(grounded || '') ? null : grounded;
      if (key === 'unmet' && state.needAsk !== 'unmet' && told && !/ถ้า|คง/u.test(told)) continue;
      const quote = told ?? (key === 'fear' ? statedFear(context.userTexts) : null);
      if (quote) { clues[key] = quote; cluesDone.add(key); }
    }
    const asked = state.needAsk;
    if (asked && state.mode === 'guided' && !cluesDone.has(asked)) {
      const unknown = isHelpText(context.latest) || /^(?:ก็)?(?:ยัง)?ไม่(?:รู้|แน่ใจ)/u.test(context.latest);
      const none = /^(?:ก็)?(?:ไม่มี|ไม่ได้(?:กลัว|คิด|บอก)|ไม่กลัว|เปล่า|ไม่นะ|ไม่ค่ะ|ไม่ครับ)/u.test(context.latest);
      if (context.control === 'skip' || none) { cluesDone.add(asked); }
      else if (unknown && !state.needAskHelped) clueHelpDue = true;
      else if (unknown) { cluesDone.add(asked); clueNote = 'ยังไม่รู้ก็ไม่เป็นไรนะ ไปต่อกันได้'; }
      else if (!context.control) { clues[asked] = context.latest.slice(0, 300); cluesDone.add(asked); }
    }
  }
  state.needCluesDone = NEED_CLUES.filter(k => cluesDone.has(k));
  // While finding a need, a second "don't know" moves on instead of pressing the same question.
  if (state.mode === 'guided' && state.needFocus && supportField && !context.understood && (state.helpAttempts?.[supportField] || 0) >= 1) {
    state.skipped = [...new Set([...state.skipped, supportField])];
    supportField = null;
    clueNote = 'ยังไม่รู้ก็ไม่เป็นไรนะ ไปต่อกันได้';
  }
  const settledField = (key: LoopChatField) => Boolean(state.fields[key]) || state.skipped.includes(key);
  const groundworkDone = ((state.needFocus ? ['trigger', 'emotion_or_body', 'needs'] : ['trigger', 'emotion_or_body', 'automatic_story', 'facts', 'needs']) as LoopChatField[]).every(settledField);
  // Without a wish there is no "why" or "if not"; the fear can still be asked.
  const nextClue = NEED_CLUES.find(k => !cluesDone.has(k) && (k === 'fear' || state.fields.needs));
  const knownClues = NEED_CLUES.filter(k => clues[k]).length;
  const knownCount = knownClues + [state.fields.emotion_or_body, state.fields.automatic_story, state.fields.needs].filter(Boolean).length;
  const personIndex = context.userTexts.some(t => OTHER_PERSON.test(t)) && !/ตัวเอง|^(?:ก็)?อยากให้ชีวิต/u.test(state.fields.needs || '') ? 0 : 1;
  let needNote = '';
  if (state.mode === 'guided' && context.needAnswer && state.needCheck && !newTopic) {
    const check = state.needCheck;
    // Keep the correction, not the "no" in front of it.
    const ownNeed = context.latest.includes(String(parsed?.loopTrace?.needs?.quote || '\u0000').trim())
      ? state.fields.needs?.replace(/^(?:ไม่ใช่|ไม่เชิง|ไม่ตรง)(?:อะ|อ่ะ|เลย|นะ|หรอก|ค่ะ|ครับ)*[\s,]+/u, '').replace(/^มัน(?=เรื่อง|เหมือน|คือ)/u, '') : undefined;
    if (ownNeed && context.needAnswer === 'words') state.fields.needs = ownNeed;
    if (context.needAnswer === 'yes') {
      const wish = state.fields.needs;
      state.fields.needs = wish && !wish.includes(check.need) ? `${wish} (${isSpokenNeed(check.need) ? '' : 'ต้องการ'}${check.need})` : wish || check.need;
      state.needCheck = { ...check, status: 'confirmed' };
      needNote = isSpokenNeed(check.need) ? `ตอนนั้นข้างในเธอ “${check.need}”`
        : `ตอนนั้นสิ่งที่เธอต้องการคือ${check.need}${/ๆ$/u.test(check.need) ? ' ' : ''}นะ`;
    } else if (context.needAnswer === 'words' && ownNeed) {
      state.needCheck = { ...check, need: ownNeed.slice(0, 80), status: 'confirmed' };
      needNote = `ใช้คำของเธอเลยนะ “${ownNeed}”`;
    } else if (context.needAnswer === 'unsure' || check.tried.length >= MAX_NEED_GUESSES) {
      state.needCheck = { ...check, status: 'open' };
      needNote = context.needAnswer === 'unsure' ? 'ยังไม่รู้ก็ได้นะ วางข้อนี้ไว้ก่อน ไม่ต้องฝืนหาคำตอบ' : 'ขอบคุณที่บอกนะ เรายังอ่านไม่ตรง วางข้อนี้ไว้ก่อนได้ เธอเป็นคนรู้ดีที่สุด';
    } else {
      state.needCheck = { ...check, status: 'rejected' };
    }
    if (state.needCheck.status === 'open' && !state.fields.needs) state.skipped = [...new Set([...state.skipped, 'needs' as const])];
  }
  let needSettled = state.needCheck?.status === 'confirmed' || state.needCheck?.status === 'open';
  const tried = state.needCheck?.tried || [];
  const canInvolveOther = !context.needGuessBlocked && context.userTexts.some(t => OTHER_PERSON.test(t));
  // Someone who puts it all on the other person will not answer six more questions first.
  const insistDue = context.insists && (needSettled || (context.blamesOthers && state.mode === 'guided')) && canInvolveOther && !state.preferListening && !newTopic;
  const splitDue = insistDue && !state.controlSplitShown;
  const plainTruth = 'เราตอบแทนเขาไม่ได้ และเธอก็บังคับให้เขาทำไม่ได้ ความจริงตรงนี้ไม่เปลี่ยน แม้จะอยากให้เปลี่ยนแค่ไหน\n\nเธอจะรอเขาต่อ หรือจะเริ่มจากส่วนที่ตัวเองทำได้?';

  const needDue = state.needCheck?.status === 'rejected' || supportField === 'needs' || (!supportField && (state.needFocus || Boolean(state.fields.needs)));
  const readyToGuess = groundworkDone && !nextClue && knownClues >= 1 && knownCount >= 3;
  const needGuess = state.mode === 'guided' && (!context.control || (context.control === 'skip' && Boolean(context.state.needAsk))) && !context.actionGuidanceRequested && !state.actionPlanning && !needSettled && !newTopic &&
    needDue && !context.needGuessBlocked && tried.length < MAX_NEED_GUESSES &&
    (state.fields.trigger || state.fields.facts) && readyToGuess
    ? readNeedGuess(parsed?.needGuess, context.userTexts, tried) : null;
  const clueDue = state.mode === 'guided' && !needGuess && !needSettled && !supportField && !context.needAnswer && !context.actionGuidanceRequested && !state.actionPlanning &&
    !context.needGuessBlocked && groundworkDone && nextClue && !state.needCheck &&
    (state.needFocus || Boolean(state.fields.needs) && !(settledField('options') || settledField('micro_action'))) ? nextClue : null;
  if (state.mode === 'guided' && state.needFocus && !needNote && !needGuess && !clueDue && !supportField && groundworkDone && settledField('needs') &&
      !(context.needAnswer && state.needCheck?.status === 'rejected')) {
    // No well-supported guess: their own words stand, or the question is put down.
    const own = state.fields.needs;
    const ownWords = own && context.state.needCheck?.status === 'rejected';
    needNote = own ? `${ownWords ? 'ใช้คำของเธอเลยนะ' : 'เราเก็บคำของเธอไว้ก่อนนะ'} “${own}”` : 'ยังไม่รู้ก็ได้นะ วางข้อนี้ไว้ก่อน ไม่ต้องฝืนหาคำตอบ';
    state.needAsk = null;
    state.needCheck = { status: ownWords ? 'confirmed' : 'open', need: (own || '').slice(0, 80), tried };
    needSettled = true;
  }
  if (context.dataQuestion) {
    message = DATA_ANSWER;
    replies = [];
  } else if (context.stopAsking) {
    message = STOP_ASKING;
    replies = [];
  } else if (context.control === 'pause') {
    message = 'ได้เลย เราพักตรงนี้ได้ ไม่ต้องหาคำตอบเพิ่มตอนนี้นะ';
    replies = [];
  } else if (context.control === 'explain') {
    message = 'คือค่อย ๆ ดูจากเรื่องที่เธอเล่าว่าเกิดอะไรขึ้น ใจรู้สึกหรือตีความอย่างไร แล้วมีอะไรที่ช่วยเธอได้บ้าง เราถามทีละนิด ตอบว่าไม่รู้หรือข้ามได้เสมอนะ';
    replies = [LOOP_CHAT_START, LOOP_CHAT_VENT];
  } else if (context.control === 'vent') {
    // Keep this transition independent of model wrap-up/exercise suggestions.
    message = 'ได้เลย เล่าต่อได้ตามจังหวะของเธอนะ เราฟังอยู่';
    replies = [];
  } else if (context.actionGuidanceRequested) {
    const guidance = readActionGuidance(parsed?.actionGuidance) || fallbackFor(context.latest);
    state.mode = 'guided';
    state.preferListening = false;
    state.actionPlanning = true;
    state.asked = 'options';
    state.helpAttempts = { ...state.helpAttempts, options: 0, micro_action: 0 };
    message = actionGuidanceMessage(guidance);
    replies = guidance.options.every(option => option.length <= 80) ? guidance.options : [];
  } else if (state.mode === 'listening' && /(?:ไม่|ไม่ได้)ร้องไห้.*(?:ใจดำ|ไร้หัวใจ).*(?:ไหม|หรือเปล่า)/u.test(context.latest)) {
    // Answer the moral self-judgment without inventing an emotional/clinical cause.
    message = 'การไม่ร้องไห้เพียงอย่างเดียวไม่ได้บอกว่าเธอเป็นคนใจดำหรือไม่ใส่ใจนะ ไม่ต้องฝืนร้องไห้เพื่อพิสูจน์ความรู้สึกให้ใครเห็น';
    replies = [];
  } else if (state.mode === 'listening' && parsed?.guideSupport?.needed === true &&
      /ไม่เข้าใจ|ช่วย(?:ยกตัวอย่าง|อธิบาย)|ขอตัวอย่าง|หมายถึงอะไร/u.test(context.latest) &&
      typeof parsed.guideSupport.message === 'string' && parsed.guideSupport.message.trim().length >= 10 && parsed.guideSupport.message.length <= 900) {
    // The useful explanation may be in the support field even outside guided mode.
    message = parsed.guideSupport.message.trim();
    replies = [];
  } else if (splitDue) {
    state.controlSplitShown = true; state.needFocus = false; state.needAsk = null; state.asked = null; state.mode = 'review';
    message = [
      summary || 'เธออยากให้เขาทำแบบนั้นมากจริงๆ',
      // Principle first, then examples. Emotions are not listed as controllable: only what we do with them is.
      'บนโลกนี้มีทั้งสิ่งที่เราคุมได้ และสิ่งที่เราคุมไม่ได้\n• สิ่งที่คุมไม่ได้คือคนอื่น เขาจะคิด รู้สึก หรือทำอะไร เป็นของเขา\n• สิ่งที่คุมได้คือตัวเราเอง เช่น จะพูดยังไง จะรอแค่ไหน จะทำอะไรต่อ',
      'ถ้าอยากเปลี่ยนคนอื่น เราก็ต้องเปลี่ยนตัวเองให้ได้ก่อน',
      'ในส่วนที่คุมได้ เธอจะเริ่มจากอันไหน?',
    ].join('\n\n');
    replies = [LOOP_CHAT_TALK, LOOP_CHAT_NEXT_TIME, LOOP_CHAT_SELF_CARE];
  } else if (insistDue && context.lastAssistantText !== plainTruth) {
    state.actionPlanning = false; state.asked = null; state.mode = 'review';
    message = plainTruth;
    replies = [LOOP_CHAT_TALK, LOOP_CHAT_NEXT_TIME, LOOP_CHAT_SELF_CARE];
  } else if (clueDue) {
    const reflection = context.control === 'start' ? 'ได้เลย เราค่อย ๆ ดูไปด้วยกัน ตอบเท่าที่พร้อมก็พอนะ'
      : context.control === 'skip' ? 'ข้ามไว้ก่อนได้เลยนะ' : clueNote || askPlainly;
    message = clueHelpDue ? clueHelp[clueDue][personIndex] : [reflection, clueQuestions[clueDue][personIndex]].filter(Boolean).join('\n\n');
    state.asked = null;
    state.needAsk = clueDue;
    state.needAskHelped = clueHelpDue;
    replies = clueHelpDue ? [LOOP_CHAT_SKIP, LOOP_CHAT_VENT] : [LOOP_CHAT_HELP, LOOP_CHAT_SKIP, LOOP_CHAT_VENT];
  } else if (needGuess) {
    state.needAsk = null;
    state.asked = 'needs';
    state.needCheck = { status: 'proposed', need: needGuess.need, tried: [...tried, needGuess.need] };
    message = [
      context.needAnswer ? 'ขอบคุณที่บอกนะ เราอ่านไม่ตรงเอง' : '',
      `ที่เธอบอกว่า “${needGuess.because}”\nเราขอลองเดานะ ตอนนั้นเธออาจกำลัง${wantsNeed(needGuess.need)} ใกล้ไหม? ถ้าไม่ตรง บอกเป็นคำของเธอได้เลย`,
    ].filter(Boolean).join('\n\n');
    replies = [NEED_YES, NEED_NO, NEED_UNSURE];
  } else if (state.mode === 'guided' && context.needAnswer && state.needCheck?.status === 'rejected') {
    // No second well-supported guess: ask for the user's own words instead of inventing one.
    state.asked = 'needs';
    message = 'ขอบคุณที่บอกนะ เราอ่านไม่ตรงเอง ถ้าเป็นคำของเธอเอง ตอนนั้นอยากให้มีอะไรมากขึ้น หรือน้อยลง?';
    replies = [LOOP_CHAT_HELP, LOOP_CHAT_SKIP, LOOP_CHAT_VENT];
  } else if (state.mode === 'guided' && state.needFocus && needNote) {
    // They came for this answer, so stop here instead of walking the remaining fields.
    state.needFocus = false; state.asked = null; state.mode = 'review';
    const plan = canInvolveOther && Boolean(state.fields.needs);
    message = plan
      ? `${needNote}\n\nเขาอาจให้ได้หรือไม่ได้ อยากดูต่อไหมว่าจะบอกเขายังไง หรือจะดูแลใจตัวเองยังไง? พอแค่นี้ก่อนก็ได้นะ`
      : `${needNote}\n\nอยากหาก้าวเล็กๆ ที่ดูแลเรื่องนี้ต่อ หรือพอแค่นี้ก่อนก็ได้`;
    replies = plan ? [LOOP_CHAT_TALK, LOOP_CHAT_SELF_CARE, LOOP_CHAT_REVIEW] : ['ขอตัวเลือกที่ทำได้จริง', LOOP_CHAT_REVIEW, LOOP_CHAT_VENT];
  } else if (state.mode === 'guided') {
    state.needAsk = null;
    const actionFields: LoopChatField[] = ['options', 'micro_action'];
    const missing = supportField || (state.actionPlanning
      ? actionFields.find(key => !state.fields[key] && !state.skipped.includes(key))
      : (state.needFocus && !needSettled ? (['trigger', 'emotion_or_body', 'needs'] as LoopChatField[]) : LOOP_CHAT_FIELDS)
        .find(key => !state.fields[key] && !state.skipped.includes(key)));
    state.asked = missing || null;
    if (supportField && context.understood) {
      // Understanding an explanation is progress, but is not yet an answer to the trace field.
      state.helpAttempts![supportField] = 0;
      message = `ค่อย ๆ ลองจากเรื่องของเธอก็ได้นะ ${practiceQuestions[supportField]}`;
      replies = supportField === 'options' || supportField === 'micro_action'
        ? LOOP_CHAT_ACTION_REPLIES : [LOOP_CHAT_HELP, LOOP_CHAT_SKIP, LOOP_CHAT_VENT];
    } else if (supportField) {
      const attempts = Math.min(3, (state.helpAttempts?.[supportField] || 0) + 1);
      state.helpAttempts![supportField] = attempts;
      const personalized = typeof parsed?.guideSupport?.message === 'string' ? parsed.guideSupport.message.trim() : '';
      const vagueNeedsQuestion = supportField === 'needs' && /ลึก\s*ๆ|ผลลัพธ์|อยากให้ตัวเองรู้สึก|อยากให้.*ออกมาเป็น/u.test(personalized);
      const invisibleOptions = /(?:สองทาง|สองตัวเลือก|ตัวเลือกเหล่านี้|ทางเลือกต่อไปนี้)/u.test(personalized) && !/เช่น|ทางแรก|ทางที่หนึ่ง|1[.)]|หรือ/u.test(personalized);
      message = attempts >= 3
        ? 'ยังหาคำตอบไม่ได้ก็ไม่เป็นไรนะ ไม่ต้องฝืนให้ครบ เราพักข้อนี้ไว้และเก็บสิ่งที่คุยแล้วได้'
        : personalized && personalized.length <= 900 && personalized !== context.lastAssistantText && !vagueNeedsQuestion && !invisibleOptions && !personalized.includes(questions[supportField])
          ? personalized : helpText[supportField][attempts - 1];
      replies = attempts >= 3 ? [LOOP_CHAT_SKIP, LOOP_CHAT_VENT]
        : supportField === 'options' || supportField === 'micro_action'
          ? LOOP_CHAT_ACTION_REPLIES : [LOOP_CHAT_HELP, LOOP_CHAT_SKIP, LOOP_CHAT_VENT];
    } else if (missing) {
      const reflection = context.control === 'start'
        ? 'ได้เลย เราค่อย ๆ ดูไปด้วยกัน ตอบเท่าที่พร้อมก็พอนะ'
        : context.control === 'skip' ? 'ข้ามไว้ก่อนได้เลยนะ' : needNote || clueNote || askPlainly;
      const tailored = parsed?.guideQuestion;
      const abstractNeeds = missing === 'needs' && (/ผลลัพธ์|อยากให้ตัวเองรู้สึก/u.test(tailored?.message || '') || statesNeed(tailored?.message || '') || listsNeeds(tailored?.message || ''));
      const disputingFacts = missing === 'facts' && /ยังใส่ใจ|ยังแคร์|ยังต้องการ|ต้องการเราอยู่|ห่วงใย|หลักฐาน.*(?:หักล้าง|โต้แย้ง)|ในอดีต/u.test(tailored?.message || '');
      // Reflection is about what was noticed in chat, not another task or an action assumed completed.
      const question = missing !== 'reflection' && missing !== 'facts' && !(missing === 'needs' && context.needGuessBlocked) && tailored?.field === missing && typeof tailored.message === 'string' &&
        !abstractNeeds && !disputingFacts &&
        tailored.message.trim().length >= 10 && tailored.message.length <= (state.needFocus && !context.needGuessBlocked ? 90 : 500) && tailored.message.trim() !== context.lastAssistantText
          ? tailored.message.trim() : missing === 'needs' && personIndex === 0 && !context.needGuessBlocked ? WISH_QUESTION : missing === 'emotion_or_body' && state.needFocus ? FEELING_QUESTION : questions[missing];
      message = [reflection, question].filter(Boolean).join('\n\n');
      replies = missing === 'options' || missing === 'micro_action'
        ? LOOP_CHAT_ACTION_REPLIES : [LOOP_CHAT_HELP, LOOP_CHAT_SKIP, LOOP_CHAT_VENT];
    } else {
      state.actionPlanning = false;
      state.mode = 'review';
      const complete = LOOP_CHAT_FIELDS.every(key => state.fields[key]);
      message = complete
        ? 'เราได้สำรวจครบทั้ง 8 ส่วนจากที่เธอเล่าแล้วนะ อยากตรวจสรุปก่อนบันทึกไหม?'
        : 'เราเก็บส่วนที่เธอพร้อมเล่าไว้แล้ว ช่องที่ข้ามจะเว้นไว้ อยากตรวจสรุปเพื่อเก็บเป็นแบบร่างไหม?';
      replies = [LOOP_CHAT_REVIEW, LOOP_CHAT_VENT];
    }
  }
  const f = state.fields;
  // The companion does not speak as a man; keep the word when the user's own words are quoted.
  return {
    ...turn, assistant_message: message, quick_replies: state.mode === 'listening' ? [] : replies, loop_guide: state,
    ...(state.mode !== 'listening' || state.preferListening || !context.requestedExercise ? { recommended_exercise: null } : {}),
    extracted_loop: { ...f, old_response: f.options, new_choice: f.micro_action, desires: f.needs, insights: f.reflection },
  };
}

export function loopChatReview(guide?: LoopChatGuide) {
  if (!guide || !LOOP_CHAT_FIELDS.some(k => guide.fields[k])) return {};
  const f = guide.fields;
  const complete = Boolean(f.trigger && f.emotion_or_body && f.automatic_story && f.facts &&
    f.automatic_story !== f.facts && (f.micro_action || f.reflection));
  const value = (key: LoopChatField) => f[key] || 'ยังไม่ได้สำรวจ';
  return {
    trigger: value('trigger'), emotionOrBody: value('emotion_or_body'),
    automaticStory: value('automatic_story'), facts: value('facts'), needs: value('needs'),
    desires: value('needs'),
    conversationStatus: complete ? 'complete_loop' as const : 'partial_loop' as const,
    detectedSkills: {
      emotional_awareness: Boolean(f.emotion_or_body),
      somatic_awareness: /แน่น|เกร็ง|ใจสั่น|หายใจ|ปวด|ตัวสั่น|เหงื่อ/u.test(f.emotion_or_body || ''),
      cognitive_clarity: Boolean(f.facts && f.automatic_story && f.facts !== f.automatic_story),
      conscious_action: Boolean(f.micro_action),
    },
    options: value('options'), oldResponse: value('options'), microAction: value('micro_action'),
    newChoice: value('micro_action'), reflection: value('reflection'), insights: value('reflection'),
  };
}
