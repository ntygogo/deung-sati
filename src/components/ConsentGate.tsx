import React, { useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import { acceptPrivacy } from '../services/privacyApi';
import { ConsentFields, CrisisHelpLine, CrisisHelpNote, EMPTY_CONSENTS, allConsented } from './PrivacyPieces';
import { PrivacyPolicy } from './PrivacyPolicy';

/** Shown to signed-in people who have not consented to the current policy (existing users, or after withdrawing). */
export const ConsentGate: React.FC = () => {
  const { logout, currentUser } = useAuth();
  const { setStatus } = usePrivacy();
  const [consents, setConsents] = useState(EMPTY_CONSENTS);
  const [showPolicy, setShowPolicy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (showPolicy) return <PrivacyPolicy onClose={() => setShowPolicy(false)} />;
  return (
    <div className="jar-modal-overlay">
      <div className="jar-modal-card auth-modal-card privacy-gate" role="dialog" aria-modal="true" aria-label="ยืนยันอายุและความยินยอม">
        <h3>ก่อนคุยต่อ ขอเวลาอ่านสั้นๆ</h3>
        <CrisisHelpLine />
        <p>สวัสดี {currentUser?.name} ตอนนี้แอปบอกให้ชัดขึ้นว่าเก็บอะไรและส่งให้ใคร จึงขอให้ยืนยันอีกครั้งก่อนคุยกับ AI</p>
        <ConsentFields value={consents} onChange={setConsents} onOpenPolicy={() => setShowPolicy(true)} />
        {error && <p className="auth-alert-box error" role="alert">{error}</p>}
        <button type="button" className="btn-auth-submit" disabled={!allConsented(consents) || busy} onClick={async () => {
          setBusy(true); setError(null);
          try { setStatus(await acceptPrivacy(consents)); }
          catch (e) { setError((e as Error).message); setBusy(false); }
        }}>{busy ? 'กำลังบันทึก…' : 'ยืนยันและเริ่มใช้'}</button>
        <button type="button" className="btn-continue-guest" onClick={() => void logout()}>ยังไม่ยินยอม ออกจากระบบ</button>
        <CrisisHelpNote />
      </div>
    </div>
  );
};
