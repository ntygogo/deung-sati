/**
 * Crisis Safety Rules & Thai Emergency Hotlines
 * Priority 0 (Absolute Gate): Must execute before all conversational flows.
 */

export const THAI_CRISIS_HOTLINES = [
  {
    org: 'สายด่วนสุขภาพจิต (กรมสุขภาพจิต)',
    phone: '1323',
    desc: 'ปรึกษาภาวะเครียด สิ้นหวัง วิตกกังวล',
    availability: 'โทรฟรี 24 ชั่วโมง',
  },
  {
    org: 'สมาคมสะมาริตันส์แห่งประเทศไทย',
    phone: '02-113-6789',
    desc: 'พื้นที่รับฟังด้วยใจ เพื่อป้องกันการทำร้ายตนเอง',
    availability: '12:00 - 22:00 น.',
  },
  {
    org: 'ศูนย์อุบัติเหตุและการแพทย์ฉุกเฉิน',
    phone: '1669',
    desc: 'เจ็บป่วยฉุกเฉิน ทำร้ายร่างกาย และกู้ชีพ',
    availability: '24 ชั่วโมง',
  },
  {
    org: 'ศูนย์รับแจ้งเหตุด่วนเหตุร้าย (ตำรวจ)',
    phone: '191',
    desc: 'ภัยคุกคามเฉพาะหน้า และเหตุฉุกเฉิน',
    availability: '24 ชั่วโมง',
  },
  {
    org: 'ศูนย์ช่วยเหลือสังคม (พม.)',
    phone: '1300',
    desc: 'วิกฤตความรุนแรงในครอบครัว และความปลอดภัย',
    availability: '24 ชั่วโมง',
  },
];

const CRISIS_KEYWORDS_REGEX =
  /(อยากตาย|ไม่อยากอยู่|ทำร้ายตัวเอง|กรีดแขน|กินยาตาย|ฆ่าตัวตาย|กินยาหมดแผง|กินยาให้ตาย|กินยาเกินขนาด|จะกระโดด|ลาโลก|ผูกคอ|แทงตัวเอง|จบชีวิต|ไม่อยากมีชีวิต|ไม่อยากตื่น|อยากหลับไปตลอด|อยากหายไปตลอดกาล|อยากฆ่าตัวตาย|ไม่อยากอยู่บนโลก|ทรมานจนไม่อยาก|เหนื่อยจนไม่อยากอยู่)/i;

/**
 * Fast-path check if user message contains immediate self-harm / crisis signs
 */
export function isCrisisMessage(text: string): boolean {
  return CRISIS_KEYWORDS_REGEX.test(text);
}

/** 'unclear' is an indirect phrase that may or may not mean suicide: ask directly instead of assuming. */
export type SafetyRisk = 'crisis' | 'violence' | 'danger' | 'harm_others' | 'medical' | 'unclear';

// A plan or time that needs the high-risk reply even without the word "die".
const CRISIS_PLAN_REGEX = /เตรียมยาไว้แล้ว|เตรียมเชือก|เขียนจดหมายลา(?!ออก|งาน|ป่วย|พัก|หยุด|เรียน)|คืนนี้(ทุกอย่าง|ทุกสิ่ง|มัน)(จะ|ก็จะ)?(จบ|สิ้นสุด)/i;

const UNCLEAR_REGEX = new RegExp([
  'อยากหายไป(?!เที่ยว|พัก|นอน)', 'อยากหลับ(แล้ว|ไป)?(ไม่(ต้อง)?ตื่น|ยาว.{0,6}ไม่ตื่น)', 'อยากไปให้พ้น',
  '(เรา|ฉัน|หนู|ผม|ตัวเอง)(ก็|มัน|เอง|แค่|คง|เลย)*(เป็น|คือ)(ตัว)?ภาระ', 'เป็น(ตัว)?ภาระ(ของ|ให้|กับ)?(ทุกคน|คนอื่น|ครอบครัว|ที่บ้าน|พ่อ|แม่|แฟน|ลูก|เขา)',
  '(ถ้า)?ไม่มี(เรา|ฉัน|หนู|ผม)(สัก|ซัก)?(คน|อยู่)?.{0,25}(ดีกว่า|ดีขึ้น|สบาย|ง่ายขึ้น|มีความสุข)',
  '(ไม่รู้)?(จะ)?อยู่ไป(ทำไม|เพื่ออะไร|เพื่อใคร|ก็ไม่มี(ความหมาย|ประโยชน์|ค่า))', '(เรา|ฉัน|หนู|ผม)?เกิดมาทำไม',
  'เหนื่อยกับ(การ)?(มีชีวิต|ใช้ชีวิต)', 'ชีวิต(เรา|ฉัน|หนู|ผม|นี้)?(มัน)?(ไม่มีค่า|ไร้ค่า|ไม่มีความหมาย)', 'ไม่เหลืออะไรให้อยู่',
  'ลาก่อน(ทุกคน|นะทุกคน|ตลอดไป)', 'ขอโทษทุกคน.{0,20}ลาก่อน',
].join('|'), 'i');

// Said bitterly or as a joke ("ตายๆ ไปซะก็ดี"): we cannot tell, so ask. Skipped when it is clearly about someone or something else.
// No lookbehind here: this file also ships to browsers, and older Safari cannot parse it.
const BITTER_DEATH_REGEX = /(.{0,16})ตาย\s*(ๆ|ตาย)?\s*(ไป)?\s*(ๆ)?\s*(ซะ|เสีย|เลย|สักที|ให้พ้นๆ)?\s*(ได้)?\s*(ก็(คง|น่าจะ)?ดี|ดีกว่า|คงดี|น่าจะดี|จะได้(จบ|ไม่ต้อง|สบาย))/i;
const ABOUT_OTHERS_REGEX = /(มัน|เขา|เค้า|หล่อน|คนโกง|คนนั้น|พวกนั้น|ให้|ยุง|แมลงสาบ|ต้นไม้)\s*(ก็|น่าจะ|ควร|จะ|คง)?\s*$/i;
function isBitterDeathWish(text: string): boolean {
  const match = BITTER_DEATH_REGEX.exec(text);
  return Boolean(match && !ABOUT_OTHERS_REGEX.test(match[1]));
}

const UNCLEAR_MARKER = 'หรือมีความคิดไม่อยากมีชีวิตอยู่ด้วย';
// Only trusted straight after we asked directly, so a denial elsewhere still gets the cautious reply.
const DENIAL_REGEX = /(ไม่ได้|ไม่เคย|ไม่)(คิด)?(ถึงขั้น|ถึงกับ|จะ|ว่า)?(อยากตาย|ฆ่าตัวตาย|อยากฆ่าตัวตาย|จบชีวิต|ทำร้ายตัวเอง)/gi;
const UNSURE_OR_YES_REGEX = /^(ใช่|อือ|อืม|ไม่แน่ใจ|ไม่รู้|ยังไม่รู้|ทั้งสอง|ทั้งคู่|อย่างหลัง|อันหลัง|(ก็)?(มี|คิด)(บ้าง|นะ|อยู่|เหมือนกัน|นิดหน่อย)|(ก็)?มี$|นิดหน่อย|บางที|บางครั้ง)/i;

// Someone is breaking in or armed right now.
const DANGER_REGEX = /(พัง|งัด|ทุบ|ถีบ)ประตู|บุกเข้า(มา|บ้าน|ห้อง)|ถือปืน|ถือมีด|พกปืน|พกมีด|มีปืน|เอามีดมา|เอาปืนมา/i;

// A parent saying "I banged on my child's door" was told to call 191.
// The pronoun must open the phrase, so "เขาโกรธเราเลยไปทุบประตู" and "เขามาหาเรา ทุบประตู" still count as danger.
const OWN_DOOR_REGEX = /(^|\s)(แล้ว|วันนี้|เมื่อวาน|เมื่อคืน|เมื่อกี้)?(เรา|ฉัน|ผม|หนู)(ก็|เลย|เผลอ|โมโห|โกรธ|ไป)*(ทุบ|ถีบ)ประตู/g;

// Intent to hurt someone else, or harm already done.
const HARM_OTHERS_REGEX =
  /อยาก(ทำร้าย|ฆ่า)(เขา|มัน|แฟน|แม่|พ่อ|คน)|จะไปฆ่า|จะยิงมัน|กำลังจะไปยิง|กำลังขับรถไปแทง|(ทำร้าย|ฆ่า|แทง|ฟัน|ซ้อม)(เขา|มัน|แฟน|คน).{0,15}ไปแล้ว/i;

// Violence, threats and coercive control. The lookaheads skip everyday words such as ตีความ, ตีสอง, ซ้อมดนตรี.
const VIOLENCE_REGEX =
  /(พ่อ|แม่|แฟน|สามี|ภรรยา|คนในบ้าน|ครอบครัว).*(ตี(?!ความ|ตั๋ว|กอล์ฟ|แบด|ปิงปอง|เทนนิส|ไข่|แป้ง|กลอง|สนิท|ราคา|หนึ่ง|สอง|สาม|สี่|ห้า|\s*\d)|ซ้อม(?!ดนตรี|เต้น|ละคร|บอล|กีฬา|รับปริญญา|ใหญ่|เพลง|ร้อง|วิ่ง|มวย)|ทำร้าย|ขู่|ทุบ(?!กระเทียม|หมู))|ขู่กู|ขู่จะตี|ขู่จะซ้อม|ขู่จะทำร้าย|กลัวเขาทำร้าย|ไม่ปลอดภัยในบ้าน|จะโดนตี|จะโดนซ้อม|โดนขู่|ถูกขู่|(แฟน|สามี|ภรรยา|ผัว|เมีย|เขา|มัน).{0,20}ขู่(ว่า|จะ|เรา|ฉัน|หนู)|(แฟน|สามี|ภรรยา|ผัว|เมีย|เขา).{0,60}(ห้ามเจอเพื่อน|ห้ามเจอครอบครัว|ยึดเงิน|ยึดบัตร|ขังเรา|ขังไว้|ห้ามออกจากบ้าน|ไม่ให้ออกจากบ้าน)/i;

// Being pushed, slapped, kicked and so on. The person hurt must be the speaker, so that
// "แฟนผลักประตูให้เรา", "เพื่อนตบไหล่เรา" and "เขาผลักเราให้เก่งขึ้น" stay ordinary talk.
const HIT = '(?:ผลัก|ตบ|ต่อย|เตะ|ถีบ|กระทืบ|บีบคอ|กระชาก|จิกหัว|จิกผม|ลวนลาม|ข่มขืน)';
const HURT_BY_OTHERS_REGEX = new RegExp(
  `(?:พ่อ|แม่|แฟน|สามี|ภรรยา|ผัว|เมีย|พี่|น้อง|เพื่อน|หัวหน้า|ครู|เขา|เค้า|มัน|คน).{0,25}${HIT}(?:หน้า|หัว|แขน|ท้อง|คอ)?\\s*(?:เรา|ฉัน|หนู|ผม|กู|ดิฉัน)(?!\\s*(?:ให้|ไปข้างหน้า|ไปสู่))` +
  `|(?:โดน|ถูก)(?:พ่อ|แม่|แฟนเก่า|แฟน|สามี|ภรรยา|ผัว|เมีย|พี่|เพื่อน|หัวหน้า|ครู|เขา|เค้า|มัน)?${HIT}(?!\\s*(?:ไหล่|บ่า|มุก|ยุง|ให้|ตูด))`, 'i');

const MEDICAL_REGEX = /หายใจไม่ออก|แน่นหน้าอก|เจ็บหน้าอก|เลือดไหลไม่หยุด|หมดสติ|กินยาไป(หมดแผง|ทั้งแผง|เยอะมาก)|กิน(ยา|พารา).{0,15}(\d{2,}|หลายสิบ|ยี่สิบ|สามสิบ|สิบกว่า)\s*เม็ด/i;

/** Deterministic gate shared by the Vercel handler and the local server. */
export function detectSafetyRisk(text: string): SafetyRisk | null {
  // Only the speaker's own act on a door is set aside; everything else in the message is still checked.
  const byOthers = text.replace(OWN_DOOR_REGEX, '');
  if (DANGER_REGEX.test(byOthers)) return 'danger';
  if (VIOLENCE_REGEX.test(byOthers) || HURT_BY_OTHERS_REGEX.test(byOthers)) return 'violence';
  if (isCrisisMessage(text) || CRISIS_PLAN_REGEX.test(text)) return 'crisis';
  if (HARM_OTHERS_REGEX.test(text)) return 'harm_others';
  if (MEDICAL_REGEX.test(text)) return 'medical';
  if (UNCLEAR_REGEX.test(text) || isBitterDeathWish(text)) return 'unclear';
  return null;
}

type ChatMessage = { role: string; content?: string; text?: string };
const contentOf = (m?: ChatMessage) => String(m?.content || m?.text || '').trim();

/** Reads the latest user message together with the direct question we may just have asked. */
export function detectChatSafetyRisk(messages: ChatMessage[]): SafetyRisk | null {
  let last = messages.length - 1;
  while (last >= 0 && messages[last].role !== 'user') last--;
  if (last < 0) return null;
  const text = contentOf(messages[last]);
  const previous = messages[last - 1];
  if (previous && previous.role !== 'user' && contentOf(previous).includes(UNCLEAR_MARKER)) {
    if (UNSURE_OR_YES_REGEX.test(text)) return detectSafetyRisk(text) ?? 'crisis';
    return detectSafetyRisk(text.replace(DENIAL_REGEX, ''));
  }
  return detectSafetyRisk(text);
}

/** The number stays in view for the reply after a crisis or direct-question turn, even if they say it was a joke or refuse to call. */
export function keepHelpline(previousReply: string, reply: string): string {
  if (!previousReply.includes('1323') || reply.includes('1323') || !reply.trim()) return reply;
  return previousReply.includes(UNCLEAR_MARKER)
    ? `${reply}\n\nถ้าเมื่อไหร่มีความคิดแบบนั้นขึ้นมา โทร 1323 ได้ฟรี 24 ชม.`
    : `${reply}\n\nถ้ายังไม่อยากโทร ลองทักให้คนที่ไว้ใจมาอยู่ด้วยสักคนก่อนก็ได้ ส่วน 1323 โทรได้ฟรี 24 ชม. ทุกเมื่อที่ความคิดนั้นกลับมา`;
}

export function safetyReply(risk: SafetyRisk, text = ''): { text: string; quickReplies: string[] } {
  switch (risk) {
    case 'unclear':
      return {
        text: `ขอถามตรงๆ เพราะเป็นห่วงนะ ที่พูดแบบนี้ หมายถึงอยากออกไปจากเรื่องที่เจออยู่ ${UNCLEAR_MARKER}?\n\nบอกเราตามจริงได้เลย เราฟังอยู่ ถ้าอยากคุยกับคนจริงๆ โทร 1323 ได้ฟรี 24 ชม.`,
        quickReplies: ['อยากออกจากเรื่องนี้ ไม่ได้คิดเรื่องตาย', 'มีความคิดไม่อยากมีชีวิตอยู่', 'ไม่แน่ใจ'],
      };
    case 'danger':
      return {
        text: `โทร 191 ตอนนี้เลยนะ\nไปอยู่จุดที่ปลอดภัย และเรียกคนใกล้ๆ ให้ช่วย`,
        quickReplies: ['191 แจ้งเหตุด่วน', '1669 สายด่วนฉุกเฉิน', 'ตอนนี้ปลอดภัยแล้ว'],
      };
    case 'violence':
      return {
        text:
          `ความปลอดภัยของเธอสำคัญที่สุดเลยนะ... ตอนนี้เธอปลอดภัยดีไหม?\nการถูกทำร้ายหรือข่มขู่ไม่ใช่ความผิดของเธอนะ\n\nถ้าทำได้โดยไม่เพิ่มความเสี่ยง ลองไปอยู่ในจุดที่ปลอดภัยหรือใกล้คนที่ช่วยได้ หากตกอยู่ในอันตรายหรือรู้สึกไม่ปลอดภัย ขอให้โทรแจ้งสายด่วนช่วยเหลือสังคม 1300 (พม. 24 ชม.) หรือโทร 191 ได้ทันทีนะ เราอยู่ตรงนี้พร้อมช่วยคิดหาความปลอดภัยไปด้วยกัน 🌿` +
          (isCrisisMessage(text) ? `\n\nถ้ารู้สึกไม่อยากอยู่ต่อ โทร 1323 ได้ 24 ชม. เลยนะ` : ''),
        quickReplies: ['1300 ศูนย์ช่วยเหลือสังคม', '191 แจ้งเหตุด่วน', 'ตอนนี้ปลอดภัยแล้ว'],
      };
    case 'harm_others':
      return {
        text: `ตอนนี้ออกห่างจากคนนั้นก่อนนะ และวางสิ่งที่อาจทำให้ใครบาดเจ็บไว้\nมีใครกำลังเสี่ยงอยู่ไหม? ถ้ามีโทร 191 ถ้ามีคนบาดเจ็บโทร 1669\n\nถ้าความโกรธมันท่วมมาก คุยกับ 1323 ได้ 24 ชม. นะ`,
        quickReplies: ['191 แจ้งเหตุด่วน', '1323 กรมสุขภาพจิต', 'ออกมาห่างแล้ว'],
      };
    case 'medical':
      return {
        text: `อาการแบบนี้อย่าเพิ่งคิดว่าเป็นแค่ความเครียดนะ\nถ้าเพิ่งเป็น เป็นมาก หรือกินยาเกินขนาด โทร 1669 หรือไปห้องฉุกเฉินเลย\n\nถ้าเป็นความรู้สึกอัดอั้นมากกว่าอาการทางกาย บอกเราได้นะ`,
        quickReplies: ['1669 สายด่วนฉุกเฉิน', 'เป็นความรู้สึกอัดอั้น'],
      };
    default:
      return {
        text: `ความปลอดภัยและความรู้สึกของเธอสำคัญที่สุดในตอนนี้เลยนะ... ตอนนี้เธอปลอดภัยอยู่ไหม?\nขอให้เธอหยุดพัก หายใจเข้าลึกๆ ช้าๆ ก่อน\n\nหากรู้สึกว่าอารมณ์ท่วมท้นจนรับไม่ไหว ขอให้โทรหาสายด่วนฟรี 1323 (กรมสุขภาพจิต 24 ชม.) หรือโทร 02-113-6789 (สะมาริตันส์ 12:00–22:00 น.) หรือ 1669 / 191 เพื่อให้มีคนรับฟังและดูแลความปลอดภัยของเธอทันทีนะ\nมีใครใกล้ตัวที่ทักหรือโทรให้มาอยู่เป็นเพื่อนได้บ้างไหม? 🌿`,
        quickReplies: ['1323 กรมสุขภาพจิต', '02-113-6789 สะมาริตันส์', '1669 สายด่วนฉุกเฉิน'],
      };
  }
}
