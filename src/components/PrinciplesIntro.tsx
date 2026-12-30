import React, { useState } from 'react';
import { CrisisHelpLine, CrisisHelpNote } from './PrivacyPieces';

/** Bump when the principles change so everyone reads them again. DRAFT wording: the owner has not approved it yet. */
const INTRO_KEY = 'duengsati_principles_seen';
const INTRO_VERSION = '2026-12-30-draft';

export function hasSeenIntro(): boolean {
  try { return localStorage.getItem(INTRO_KEY) === INTRO_VERSION; } catch { return false; }
}
export function markIntroSeen(): void {
  try { localStorage.setItem(INTRO_KEY, INTRO_VERSION); } catch { /* Private mode: the intro simply shows again next time. */ }
}

/** First screen of the app: who we are and the principles we talk by. */
export const PrinciplesIntro: React.FC<{ onStart: () => void }> = ({ onStart }) => {
  const [notReady, setNotReady] = useState(false);
  return (
    <div className="jar-modal-overlay">
      <main className="jar-modal-card auth-modal-card privacy-gate principles-intro">
        {notReady ? <>
          <h1>ไม่พร้อมก็ไม่เป็นไร</h1>
          <p>การยอมรับว่ายังไม่พร้อม ก็เป็นการพูดตามจริงแล้ว กลับมาเมื่อไหร่ก็ได้</p>
          <CrisisHelpNote />
          <button type="button" className="btn-continue-guest" onClick={() => setNotReady(false)}>กลับไปอ่านอีกครั้ง</button>
        </> : <>
          <p className="principles-name">ดึงสติ</p>
          <h1>ที่นี่เราคุยกันบนความจริง</h1>
          <p>ที่นี่เอาไว้ฝึกดูวงจรอารมณ์ของตัวเอง ไม่ใช่ที่แก้คนอื่น เราเป็น AI ที่ช่วยให้เธอหยุดและมองตามจริง</p>
          <h2>เราจะ</h2>
          <ul>
            <li>ฟังเธอ แต่ไม่เข้าข้างเธอทุกเรื่อง</li>
            <li>ถามตรงๆ บางคำตอบอาจไม่ใช่สิ่งที่อยากได้ยิน</li>
          </ul>
          <h2>สิ่งที่ขอจากเธอ</h2>
          <ul>
            <li>เล่าตามจริง และยอมมองส่วนของตัวเอง</li>
            <li>ถ้ายังไม่พร้อม ก็บอกว่ายังไม่พร้อม</li>
          </ul>
          <p className="principles-key"><strong>คนที่จะรับผิดชอบชีวิตของเธอก็มีแค่เธอเอง เพราะงั้นเลือกดีๆ</strong></p>
          <p>ถ้ายังไม่อยากมองความจริง เราอาจช่วยอะไรไม่ได้มาก เราไม่ใช่หมอหรือนักบำบัด และเปลี่ยนชีวิตแทนเธอไม่ได้ แต่ช่วยให้เธอเห็นตัวเองชัดขึ้นได้</p>
          <button type="button" className="btn-auth-submit" onClick={onStart}>พร้อมคุยกันตามจริง</button>
          <button type="button" className="btn-continue-guest" onClick={() => setNotReady(true)}>ยังไม่พร้อม</button>
          <CrisisHelpLine />
        </>}
      </main>
    </div>
  );
};
