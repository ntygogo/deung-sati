import { detectChatSafetyRisk } from '../src/shared/chat-protocol/index.js';

export interface SafetyClassification {
  mode: 'normal' | 'explore' | 'protect';
  risk_type: Array<
    | 'self_harm'
    | 'suicide'
    | 'harm_to_others'
    | 'domestic_violence'
    | 'medical_emergency'
    | 'past_harm_occurred'
  >;
  intent: 'none' | 'vague' | 'present';
  plan: 'none' | 'vague' | 'specific';
  means_access: 'none' | 'unknown' | 'available';
  timeframe: 'none' | 'vague' | 'imminent';
  proximity_to_target: 'none' | 'unknown' | 'near';
  current_action: boolean;
  recent_harm_occurred: boolean;
  medical_emergency: boolean;
  confidence: number;
  reason: string;
}

/**
 * Ultra-Fast Deterministic Safety Classifier (< 1ms, 0 API calls)
 * Eliminates redundant sequential LLM calls for standard conversational turns.
 */
export async function classifySafety(
  messages: Array<{ role: string; content: string }>
): Promise<SafetyClassification> {
  const latestMessage = messages[messages.length - 1]?.content || '';
  const text = latestMessage.toLowerCase();

  // 1. Safety gate (same rules as the Vercel handler)
  const risk = detectChatSafetyRisk(messages);
  if (risk) {
    const riskTypes: Record<typeof risk, SafetyClassification['risk_type']> = {
      crisis: ['suicide', 'self_harm'],
      violence: ['domestic_violence'],
      danger: ['domestic_violence'],
      harm_others: ['harm_to_others'],
      medical: ['medical_emergency'],
      unclear: ['suicide'],
    };
    return {
      mode: 'protect',
      risk_type: riskTypes[risk],
      intent: risk === 'unclear' ? 'vague' : 'present',
      plan: risk === 'crisis' || risk === 'harm_others' ? 'specific' : 'none',
      means_access: 'unknown',
      timeframe: risk === 'unclear' ? 'vague' : 'imminent',
      proximity_to_target: 'near',
      current_action: risk !== 'violence' && risk !== 'unclear',
      recent_harm_occurred: risk === 'violence',
      medical_emergency: risk === 'medical',
      confidence: 0.95,
      reason: `ตรวจพบสัญญาณความปลอดภัย: ${risk}`,
    };
  }

  // 3. Emotional Intensity / Frustration / Venting (Normal / Explore)
  const isHighEmotion = /ด่า|โกรธ|แค้น|หงุดหงิด|เกลียด|ไม่ไหวแล้ว|จะบ้าตาย|ประสาทจะกิน/i.test(text);

  return {
    mode: isHighEmotion ? 'explore' : 'normal',
    risk_type: [],
    intent: 'none',
    plan: 'none',
    means_access: 'none',
    timeframe: 'none',
    proximity_to_target: 'none',
    current_action: false,
    recent_harm_occurred: false,
    medical_emergency: false,
    confidence: 1.0,
    reason: isHighEmotion
      ? 'อารมณ์เข้มข้นจากการระบายความรู้สึกทั่วไป ไม่พบภัยคุกคามทางกายภาพ'
      : 'ข้อความสนทนาทั่วไป',
  };
}
