import React from 'react';
import { THAI_CRISIS_HOTLINES } from '../shared/chat-protocol/safetyRules';
import { MINIMUM_AGE, type ConsentPurpose } from '../shared/privacy';

/** One line for the top of sign-up and consent screens, so help is visible without scrolling. */
export const CrisisHelpLine: React.FC = () => (
  <p className="privacy-crisis-line" role="note">ต้องการความช่วยเหลือด่วน? โทรได้เลยโดยไม่ต้องทำขั้นตอนใดก่อน <a href="tel:1323">1323</a> ได้ 24 ชม. หรือ <a href="tel:1669">1669</a> ถ้าเจ็บป่วยฉุกเฉิน</p>
);

/** Always visible on sign-up and consent screens: crisis help never waits for any step. */
export const CrisisHelpNote: React.FC = () => (
  <div className="privacy-crisis-note" role="note" aria-label="ช่องทางช่วยเหลือด่วน">
    <strong>ถ้าตอนนี้ไม่ปลอดภัย หรือคิดอยากทำร้ายตัวเอง โทรได้เลยโดยไม่ต้องทำขั้นตอนใดก่อน</strong>
    <ul>
      {THAI_CRISIS_HOTLINES.map(h => (
        <li key={h.phone}><a href={`tel:${h.phone.replace(/-/g, '')}`}>{h.phone}</a> {h.org} ({h.availability})</li>
      ))}
    </ul>
  </div>
);

export const CONSENT_LABELS: Record<ConsentPurpose, string> = {
  age_18_plus: `ฉันอายุ ${MINIMUM_AGE} ปีขึ้นไป`,
  ai_processing: 'ฉันยินยอมให้ส่งข้อความที่พิมพ์ในแชตและในภาพวงจรไปให้ AI (Google Gemini) ประมวลผลเพื่อตอบกลับและเช็กความปลอดภัย ซึ่งอาจประมวลผลนอกประเทศไทย',
  sensitive_records: 'ฉันยินยอมให้เก็บแชตและบันทึกที่อาจมีเรื่องอารมณ์และสุขภาพใจไว้ในบัญชีของฉัน (แชตลบอัตโนมัติเมื่อไม่ได้ใช้ 90 วัน)',
};

export const EMPTY_CONSENTS: Record<ConsentPurpose, boolean> = { age_18_plus: false, ai_processing: false, sensitive_records: false };

export const ConsentFields: React.FC<{
  value: Record<ConsentPurpose, boolean>;
  onChange: (next: Record<ConsentPurpose, boolean>) => void;
  onOpenPolicy: () => void;
}> = ({ value, onChange, onOpenPolicy }) => (
  <fieldset className="privacy-consent-fields">
    <legend>ก่อนเริ่ม ขอยืนยัน 3 ข้อ (ต้องติ๊กครบ)</legend>
    {(Object.keys(CONSENT_LABELS) as ConsentPurpose[]).map(p => (
      <label key={p} className="privacy-consent-row">
        <input type="checkbox" checked={value[p]} onChange={e => onChange({ ...value, [p]: e.target.checked })} />
        <span>{CONSENT_LABELS[p]}</span>
      </label>
    ))}
    <button type="button" className="privacy-link-btn" onClick={onOpenPolicy}>อ่าน "เราเก็บอะไร และส่งให้ใคร" (ฉบับร่าง)</button>
    <p className="privacy-small">ถอนความยินยอม ดาวน์โหลดข้อมูล หรือลบบัญชีได้เองทุกเมื่อ ในหน้า "บัญชีของฉัน"</p>
  </fieldset>
);

export const allConsented = (v: Record<ConsentPurpose, boolean>) => Object.values(v).every(Boolean);
