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

export function mapFromGuide(guide?: LoopChatGuide | null): LoopMapAnswers {
  const f = guide?.fields || {};
  const check = guide?.needCheck;
  const raw: LoopMapAnswers = {
    event: f.trigger || f.facts, story: f.automatic_story, feel: f.emotion_or_body,
    need: check?.status === 'confirmed' ? check.need || f.needs : f.needs, fresh: f.micro_action,
  };
  return cleanLoopMap(raw);
}

export function cleanLoopMap(value: unknown): LoopMapAnswers {
  const input = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  return Object.fromEntries(LOOP_MAP_KEYS.flatMap(key => {
    const text = input[key];
    return typeof text === 'string' && text.trim() ? [[key, text.trim().slice(0, LOOP_MAP_MAX)]] : [];
  }));
}

// A wider net than the chat's reply rules: when someone was hurt by another person, we do not draw it as their own loop.
const HARMED = /(?:ตบ|ตี|ต่อย|เตะ|ผลัก|ทำร้าย|บีบคอ|ลวนลาม|ข่มขืน|ข่มขู่|ขู่)(?:เรา|ฉัน|ผม|หนู|กู)|(?:โดน|ถูก)(?:เขา|แฟน|ผัว|เมีย|สามี|พ่อ|แม่|ครู|ญาติ)?(?:ตบ|ตี(?!ความ)|ต่อย|เตะ|ผลัก|ทำร้าย|บีบคอ|ลวนลาม|ข่มขืน|ข่มขู่|ขู่)/u;

/** A tight chest is an ordinary answer about feelings here, and the chat has already answered it with 1669. An overdose still counts. */
const BODY_FEELING = /แน่นหน้าอก|เจ็บหน้าอก|หายใจไม่ออก/gu;

export function mapRisk(text: string): SafetyRisk | null {
  return detectSafetyRisk(text.replace(BODY_FEELING, '')) ?? (HARMED.test(text.replace(/\s+/gu, '')) ? 'violence' : null);
}

/** Offered once the need has been settled, and never in a conversation that touched on suicide, abuse or danger. */
export function canOfferLoopMap(messages: Array<{ role: string; text?: string; content?: string }>, guide?: LoopChatGuide | null): boolean {
  const status = guide?.needCheck?.status;
  if (status !== 'confirmed' && status !== 'open') return false;
  if (!guide?.fields.trigger && !guide?.fields.facts) return false;
  return !messages.some((m, i) => {
    if (m.role !== 'user') return false;
    const risk = detectChatSafetyRisk(messages.slice(0, i + 1));
    return Boolean((risk && risk !== 'medical') || mapRisk(String(m.text || m.content || '')));
  });
}
