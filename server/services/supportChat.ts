import { GoogleGenAI, HarmBlockThreshold, HarmCategory } from '@google/genai';
import { config } from '../config.js';
import { db } from '../db/database.js';
import { ensureBillingSchema } from './billingSchema.js';
import { recordAiUsage } from './aiUsage.js';
import { privacyStatus } from './privacy.js';
import {
  LIFE_TALK_INSTRUCTION, acceptSupportReply, supportFallback, supportInstruction, withHelpline, type SupportPlan,
} from '../../src/shared/chat-protocol/supportMode.js';
import type { ChatEngineTurnResponse } from '../../src/shared/chat-protocol/index.js';

const OUTCOME = 'support';
/** Support turns use no chat quota, so this only stops someone running up the bill. Past it, fixed replies continue. */
const SUPPORT_CALLS_PER_DAY = 150;
type Message = { role: string; content?: string; text?: string };

async function mayAskAi(userId: string | undefined): Promise<boolean> {
  if (!userId) return false;
  try {
    // Without consent nothing may be sent to the AI provider, but the person still gets a reply.
    if (!(await privacyStatus(userId)).complete) return false;
    await ensureBillingSchema();
    const row = await db.queryOne<{ n: number }>('SELECT COUNT(*) AS n FROM ai_usage WHERE user_id = $1 AND outcome = $2 AND created_at >= $3',
      [userId, OUTCOME, new Date(Date.now() - 86400000).toISOString()]);
    return Number(row?.n ?? 0) < SUPPORT_CALLS_PER_DAY;
  } catch { return false; }
}

function recentContents(messages: Message[]) {
  const out: Array<{ role: string; parts: Array<{ text: string }> }> = [];
  let chars = 0;
  for (const m of [...messages].reverse()) {
    let text = String(m?.content || m?.text || '').trim();
    if (!text) continue;
    if (text.length > 4000) text = `${text.slice(0, 2000)} … ${text.slice(-2000)}`;
    if (out.length >= 30 || chars + text.length > 16000) break;
    chars += text.length;
    out.unshift({ role: m.role === 'user' ? 'user' : 'model', parts: [{ text }] });
  }
  while (out.length && out[0].role !== 'user') out.shift();
  return out;
}

async function askAi(userId: string, messages: Message[], instruction: string, crisis: boolean): Promise<{ text: string; quickReplies: string[] } | null> {
  if (!config.geminiApiKey) return null;
  const ai = new GoogleGenAI({ apiKey: config.geminiApiKey });
  for (const model of ['gemini-3.5-flash', 'gemini-3.5-flash-lite']) {
    let recorded = false;
    try {
      const response = await ai.models.generateContent({
        model, contents: recentContents(messages),
        config: {
          systemInstruction: instruction, temperature: 0.5, maxOutputTokens: 700, responseMimeType: 'application/json',
          thinkingConfig: { thinkingBudget: 0 }, httpOptions: { timeout: 15000 },
          // Otherwise the provider may refuse to answer exactly the people this is for. Our own check follows.
          safetySettings: [HarmCategory.HARM_CATEGORY_HARASSMENT, HarmCategory.HARM_CATEGORY_HATE_SPEECH, HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT, HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT]
            .map(category => ({ category, threshold: HarmBlockThreshold.BLOCK_NONE })),
        },
      });
      await recordAiUsage(userId, model, response.usageMetadata, crisis ? OUTCOME : 'response');
      recorded = true;
      const parsed = JSON.parse(response.text || '{}') as { reply?: unknown; chips?: unknown };
      const text = typeof parsed.reply === 'string' ? parsed.reply.trim() : '';
      if (!acceptSupportReply(text, messages, crisis)) { console.warn(`[Support chat] ${model} reply rejected`); continue; }
      const chips = (Array.isArray(parsed.chips) ? parsed.chips : [])
        .filter((c): c is string => typeof c === 'string' && c.trim().length > 1 && c.length <= 40 && !/[0-9๐-๙]|ตาย|ลงมือ|ฆ่า|กรีด/.test(c)).slice(0, 3);
      return { text, quickReplies: chips.length ? chips : ['เล่าต่อ', 'ยังไม่แน่ใจ'] };
    } catch (e) {
      if (!recorded) await recordAiUsage(userId, model, undefined, 'provider_error');
      console.warn(`[Support chat] ${model} failed (${(e as { status?: number })?.status ?? 'error'})`);
    }
  }
  return null;
}

/** The reply for a planned turn. Null only when a talk about life found no usable AI reply, and the normal chat should answer. */
export async function supportTurn(plan: SupportPlan, messages: Message[], userId: string | undefined, loopGuide: ChatEngineTurnResponse['loop_guide']): Promise<ChatEngineTurnResponse | null> {
  let reply: { text: string; quickReplies: string[] } | null;
  if (plan.kind === 'fixed' || plan.kind === 'life') reply = plan;
  else if (plan.kind === 'life_talk') reply = await mayAskAi(userId) ? await askAi(userId!, messages, LIFE_TALK_INSTRUCTION, false) : null;
  else {
    reply = await mayAskAi(userId) ? await askAi(userId!, messages, supportInstruction(plan), true) : null;
    reply = reply ? { ...reply, text: withHelpline(reply.text, plan) } : supportFallback(messages, plan);
  }
  if (!reply) return null;
  const atRisk = plan.kind === 'fixed' || plan.kind === 'support';
  return {
    assistant_message: reply.text,
    safety_state: atRisk ? 'crisis' : 'normal',
    mode: 'HOLD',
    capacity: atRisk ? 'low' : 'medium',
    user_intent: 'vent',
    stage: 1,
    intensity: atRisk ? 10 : 5,
    readiness: 'story',
    recommended_exercise: null,
    quick_replies: reply.quickReplies,
    loop_guide: loopGuide,
    candidate_loop: null,
    evidence_candidate: null,
    suggested_intervention: atRisk ? 'ground' : 'none',
  };
}
