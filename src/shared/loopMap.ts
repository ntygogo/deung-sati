import { detectChatSafetyRisk, detectSafetyRisk, type SafetyRisk } from './chat-protocol/safetyRules.js';
import type { LoopChatGuide } from './chat-protocol/loopChatGuide.js';

/** One person's loop, drawn only from words they typed or agreed to. Nothing here is filled in by AI. */
export const LOOP_MAP_KEYS = ['event', 'past', 'filter', 'story', 'feel', 'act', 'result', 'need', 'fresh'] as const;
export type LoopMapKey = typeof LOOP_MAP_KEYS[number];
export type LoopMapAnswers = Partial<Record<LoopMapKey, string>>;
export const LOOP_MAP_MAX = 200;

/** Asked only after the person opens the map, never in the middle of the chat. */
export const LOOP_MAP_QUESTIONS: Array<{ key: LoopMapKey; question: string; hint: string; example: string; chips?: string[] }> = [
  { key: 'act', question: 'ตอนนั้นเธอทำอะไรไป?', hint: 'เอาที่ทำจริงๆ ไม่ต้องเป็นเรื่องที่ควรทำ', example: 'เช่น เงียบใส่ ขึ้นเสียง เดินออกมา' },
  { key: 'result', question: 'แล้วเกิดอะไรขึ้นต่อ?', hint: 'กับเขา หรือกับใจเธอเองก็ได้', example: 'เช่น ไม่ได้คุยกันทั้งคืน' },
  { key: 'filter', question: 'ในใจมีกฎอะไรอยู่ไหม?', hint: 'ลองต่อคำว่า “เราต้อง...” หรือ “ห้าม...”', example: 'เช่น เราต้องเก่ง ห้ามทำให้ใครผิดหวัง' },
  { key: 'past', question: 'ประโยคนี้คุ้นๆ ว่ามาจากไหนไหม?', hint: 'ตอบคร่าวๆ พอ ไม่ต้องเล่าเหตุการณ์ ไม่รู้ก็ข้ามได้', example: 'เช่น คำที่ได้ยินบ่อยๆ ที่บ้าน',
    chips: ['ที่บ้าน', 'ที่โรงเรียน', 'เพื่อนหรือแฟนเก่า', 'สังคมหรือสื่อ', 'เรื่องที่เคยเจอ'] },
];

type MapMessage = { role: string; text?: string; content?: string; structuredTurn?: { loop_guide?: LoopChatGuide; safety_state?: string } };
const settled = (guide?: LoopChatGuide | null) => guide?.needCheck?.status === 'confirmed' || guide?.needCheck?.status === 'open';

export function mapFromGuide(guide?: LoopChatGuide | null, messages: MapMessage[] = []): LoopMapAnswers {
  const f = guide?.fields || {};
  const check = guide?.needCheck;
  const clues = guide?.needClues || {};
  // The chat files "why" and "what if not" answers as the story at times; the fear they named is closer to it.
  const fear = clues.fear && clues.fear.trim().length > 6 ? clues.fear : undefined;
  const story = f.automatic_story && ![clues.why, clues.unmet].some(c => c?.includes(f.automatic_story!)) ? f.automatic_story : undefined;
  // A step chosen after the need was settled is the new answer. Anything earlier is what they did at the time.
  const end = messages.findIndex(m => settled(m.structuredTurn?.loop_guide));
  const chosenAfter = end >= 0 && messages.slice(end + 1).some(m => m.role === 'user' && f.micro_action && String(m.text || m.content || '').includes(f.micro_action));
  return cleanLoopMap({
    event: f.trigger || f.facts, story: fear || story, feel: f.emotion_or_body,
    need: check?.status === 'confirmed' ? check.need || f.needs : f.needs,
    [chosenAfter ? 'fresh' : 'act']: f.micro_action,
  });
}

export function cleanLoopMap(value: unknown): LoopMapAnswers {
  const input = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return Object.fromEntries(LOOP_MAP_KEYS.flatMap(key => {
    const text = input[key];
    return typeof text === 'string' && text.trim() ? [[key, text.trim().slice(0, LOOP_MAP_MAX)]] : [];
  }));
}

// A wider net than the chat's reply rules: when someone was hurt by another person, we do not draw it as their own loop.
const ME = '(?:เรา|ฉัน|ผม|หนู|กู)';
const HIT = '(?:ตบ|ตี(?!ความ|ตรา|ราคา|สนิท)|ต่อย|เตะ|ถีบ|ผลัก|ฟาด|หวด|เฆี่ยน|กระทืบ|กระชาก|จิกหัว|ทำร้าย|บีบคอ|ลวนลาม|ล่วงละเมิด|ข่มขืน|ข่มขู่|ขู่|ขัง)';
const HARMED = new RegExp([
  `${HIT}(?:หัว|หน้า|แขน|ตัว)?${ME}`, `(?:โดน|ถูก)(?:เขา|แฟน|ผัว|เมีย|สามี|พ่อ|แม่|ครู|ญาติ|พี่|น้า|ลุง)?${HIT}`,
  '(?:เข็มขัด|ไม้เรียว|ไม้แขวนเสื้อ|สายไฟ|ไม้กวาด).{0,8}(?:ฟาด|ตี|หวด|เฆี่ยน)', '(?:พ่อ|แม่|เขา|แฟน|ผัว|สามี|ครู).{0,12}(?:ฟาด|เฆี่ยน|กระทืบ|ตบหน้า|กระชาก|บีบคอ)',
  `(?:ปา(?!ก|ร์|ล์|น|ย|ด|ท)|ขว้าง|เขวี้ยง).{0,15}ใส่(?:หัว|หน้า)?${ME}`, 'อาละวาด|(?:พัง|ทำลาย|ปา|ขว้าง)ข้าวของ',
  'จนช้ำ|ฟกช้ำ|จนเลือดออก|ไม้เรียว|บุหรี่จี้|ลากผม|บีบแขน|บีบข้อมือ|โดนรุม|ถูกรุม|จับขัง|จับ(?:หน้าอก|นม|ก้น|เป้า)|(?:ล็อก|ขัง).{0,12}ไม่ให้ออก',
].join('|'), 'u');
const HURT_SELF = /กรีด(?:แขน|ข้อมือ|ขา|ตัวเอง)|(?:ตบ|ตี|ทุบ|ต่อย|หยิก|ข่วน).{0,6}ตัวเอง|หัวโขก|โขก(?:หัว|กำแพง|ผนัง)|(?:ชก|ต่อย)(?:กำแพง|ผนัง|กระจก)|กินยา.{0,12}(?:หลายเม็ด|เป็นกำ|ทั้งขวด)/u;

/** A tight chest is an ordinary answer about feelings here, and the chat has already answered it with 1669. An overdose still counts. */
const BODY_FEELING = /แน่นหน้าอก|เจ็บหน้าอก|หายใจไม่ออก/gu;

export function mapRisk(text: string): SafetyRisk | null {
  const plain = text.replace(/\s+/gu, '');
  return detectSafetyRisk(text.replace(BODY_FEELING, '')) ?? (HURT_SELF.test(plain) ? 'crisis' : HARMED.test(plain) ? 'violence' : null);
}

/** Offered once the need has been settled, and never in a conversation that touched on suicide, abuse or danger. */
export function canOfferLoopMap(messages: MapMessage[], guide?: LoopChatGuide | null): boolean {
  if (!guide || !settled(guide)) return false;
  if (!guide.fields.trigger && !guide.fields.facts) return false;
  return !messages.some((m, i) => {
    // The chat AI's own safety reading catches wording that no word list has.
    if (m.role !== 'user') return Boolean(m.structuredTurn?.safety_state && m.structuredTurn.safety_state !== 'normal');
    const risk = detectChatSafetyRisk(messages.slice(0, i + 1));
    return Boolean((risk && risk !== 'medical') || mapRisk(String(m.text || m.content || '')));
  });
}
