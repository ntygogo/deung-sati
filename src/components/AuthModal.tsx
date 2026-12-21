import React, { useState } from 'react';
import {
  X,
  Lock,
  Mail,
  User as UserIcon,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { usePrivacy } from '../context/PrivacyContext';
import { clearLocalAccountData, deleteAccount, downloadMyData, withdrawConsent } from '../services/privacyApi';
import { ConsentFields, CrisisHelpLine, CrisisHelpNote, EMPTY_CONSENTS, allConsented } from './PrivacyPieces';
import { PrivacyPolicy } from './PrivacyPolicy';

interface AuthModalProps {
  isOpen: boolean;
  required?: boolean;
  onClose: () => void;
  initialMode?: 'login' | 'register';
  onSuccess?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  required = false,
  onClose,
  initialMode = 'login',
  onSuccess,
}) => {
  const { login, register, currentUser, logout, forgetSession } = useAuth();
  const { setStatus: setPrivacyStatus } = usePrivacy();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);

  // Form fields
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // UI state
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [consents, setConsents] = useState(EMPTY_CONSENTS);
  const [showPolicy, setShowPolicy] = useState(false);
  const [accountPanel, setAccountPanel] = useState<'none' | 'withdraw' | 'delete'>('none');
  const [deletePassword, setDeletePassword] = useState('');
  const [accountMsg, setAccountMsg] = useState<{ kind: 'error' | 'success'; text: string } | null>(null);

  if (!isOpen) return null;
  if (showPolicy) return <PrivacyPolicy onClose={() => setShowPolicy(false)} />;

  const runAccountAction = async (action: () => Promise<void>) => {
    setIsLoading(true); setAccountMsg(null);
    try { await action(); }
    catch (e) { setAccountMsg({ kind: 'error', text: (e as Error).message }); }
    finally { setIsLoading(false); }
  };

  if (currentUser) return (
    <div className="jar-modal-overlay" onClick={required ? undefined : onClose}>
      <div className="jar-modal-card auth-modal-card" role="dialog" aria-modal="true" aria-label="บัญชีของฉัน" onClick={(e) => e.stopPropagation()}>
        <img className="beta-profile-image" src="/images/deung-sati-selfie.webp" alt="น้องดึงสติ" /><h3>บัญชีของฉัน</h3>
        <p>{currentUser.name}</p>
        <p>{currentUser.email}</p>
        <p>ดึงสติ · เวอร์ชันทดลองแชท</p>
        <button type="button" className="btn-auth-submit" disabled={isLoading} onClick={async () => {
          setIsLoading(true);
          await logout();
          onClose();
        }}>{isLoading ? 'กำลังทำรายการ…' : 'ออกจากระบบ'}</button>

        <section className="privacy-account-tools" aria-label="ข้อมูลของฉัน">
          <h4>ข้อมูลของฉัน</h4>
          {accountMsg && <p className={`auth-alert-box ${accountMsg.kind}`} role={accountMsg.kind === 'error' ? 'alert' : 'status'}>{accountMsg.text}</p>}
          <button type="button" className="privacy-link-btn" onClick={() => setShowPolicy(true)}>เราเก็บอะไร และส่งให้ใคร (ฉบับร่าง)</button>
          <button type="button" className="btn-continue-guest" disabled={isLoading} onClick={() => runAccountAction(async () => {
            await downloadMyData();
            setAccountMsg({ kind: 'success', text: 'ดาวน์โหลดไฟล์ข้อมูลแล้ว ไฟล์นี้มีแชตและบันทึกทั้งหมด เก็บไว้ในที่ปลอดภัยนะ' });
          })}>ดาวน์โหลดข้อมูลของฉัน</button>

          {accountPanel === 'withdraw' ? (
            <div className="privacy-confirm-box">
              <p>ถ้าถอนความยินยอม แชตกับ AI จะหยุดทันที จนกว่าจะกดยินยอมใหม่ ข้อมูลเดิมยังอยู่ ถ้าอยากให้หายด้วย ให้ลบบัญชี</p>
              <button type="button" className="btn-auth-submit" disabled={isLoading} onClick={() => runAccountAction(async () => {
                await withdrawConsent('ai_processing');
                setPrivacyStatus(await withdrawConsent('sensitive_records'));
              })}>ยืนยันถอนความยินยอม</button>
              <button type="button" className="btn-continue-guest" onClick={() => setAccountPanel('none')}>ยังไม่ถอน</button>
            </div>
          ) : <button type="button" className="btn-continue-guest" onClick={() => setAccountPanel('withdraw')}>ถอนความยินยอม</button>}

          {accountPanel === 'delete' ? (
            <form className="privacy-confirm-box" onSubmit={e => { e.preventDefault(); void runAccountAction(async () => {
              await deleteAccount(deletePassword);
              clearLocalAccountData();
              forgetSession();
            }); }}>
              <p><b>ลบถาวร ย้อนคืนไม่ได้:</b> บัญชี แชตทั้งหมด ลูปที่บันทึก สมุด และประวัติการยินยอมจะหายจากระบบ แนะนำให้ดาวน์โหลดข้อมูลเก็บไว้ก่อน</p>
              <label className="auth-label" htmlFor="delete-password">ใส่รหัสผ่านเพื่อยืนยันว่าเป็นเจ้าของบัญชี</label>
              <input id="delete-password" type="password" autoComplete="current-password" className="auth-input" value={deletePassword} onChange={e => setDeletePassword(e.target.value)} required />
              <button type="submit" className="btn-auth-submit privacy-danger-btn" disabled={isLoading || !deletePassword}>{isLoading ? 'กำลังลบ…' : 'ลบบัญชีและข้อมูลทั้งหมด'}</button>
              <button type="button" className="btn-continue-guest" onClick={() => { setAccountPanel('none'); setDeletePassword(''); }}>ไม่ลบ</button>
            </form>
          ) : <button type="button" className="btn-continue-guest privacy-danger-link" onClick={() => setAccountPanel('delete')}>ลบบัญชี</button>}
        </section>
        <button type="button" className="btn-continue-guest" onClick={onClose}>ปิดหน้าบัญชี</button>
      </div>
    </div>
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);
    setIsLoading(true);

    try {
      if (mode === 'login') {
        const result = await login(email, password);
        if (result.success) {
          setSuccessMsg('เข้าสู่ระบบสำเร็จ ยินดีต้อนรับกลับมาค่ะ! 🌿✨');
          setTimeout(() => {
            setIsLoading(false);
            if (onSuccess) onSuccess();
            onClose();
          }, 800);
        } else {
          setIsLoading(false);
          setErrorMsg(result.message || 'เกิดข้อผิดพลาดในการเข้าสู่ระบบ');
        }
      } else {
        const result = await register(name, email, password, consents);
        if (result.success) {
          setSuccessMsg('สร้างบัญชีสำเร็จแล้ว พร้อมเริ่มบันทึกในบัญชีของคุณ 🌱');
          setTimeout(() => {
            setIsLoading(false);
            if (onSuccess) onSuccess();
            onClose();
          }, 900);
        } else {
          setIsLoading(false);
          setErrorMsg(result.message || 'เกิดข้อผิดพลาดในการสมัครสมาชิก');
        }
      }
    } catch (err: any) {
      setIsLoading(false);
      setErrorMsg(err.message || 'เกิดข้อผิดพลาดในการเชื่อมต่อ');
    }
  };

  return (
    <div className="jar-modal-overlay" onClick={onClose}>
      <div className="jar-modal-card auth-modal-card" role="dialog" aria-modal="true" aria-label="เข้าสู่ระบบหรือสร้างบัญชี" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="jar-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="auth-modal-badge-icon">
              <img src="/images/deung-sati-selfie.webp" alt="น้องดึงสติ" />
            </div>
            <div>
              <h3 className="jar-modal-title">
                {mode === 'login' ? 'เข้าสู่ระบบ ดึงสติ' : 'สมัครสมาชิกใหม่'}
              </h3>
              <p className="jar-modal-sub">
                {mode === 'login'
                  ? 'เข้าสู่ระบบเพื่อเปิดประวัติแชทของบัญชีนี้'
                  : 'เก็บประวัติแชทในบัญชี เปิดอ่านต่อได้ข้ามอุปกรณ์'}
              </p>
            </div>
          </div>
          {!required && <button type="button" className="btn-close-modal" onClick={onClose} aria-label="ปิด">
            <X size={18} />
          </button>}
        </div>

        <CrisisHelpLine />
        <p className="beta-signup-note">ทดลองฟรี 14 วันจากข้อความแรก ไม่มีการเรียกเก็บเงินอัตโนมัติ</p>
        {/* Tab Switcher */}
        <div className="auth-tab-row">
          <button
            type="button"
            className={`auth-tab-btn ${mode === 'login' ? 'active' : ''}`}
            onClick={() => {
              setMode('login');
              setErrorMsg(null);
            }}
          >
            เข้าสู่ระบบ (Sign In)
          </button>
          <button
            type="button"
            className={`auth-tab-btn ${mode === 'register' ? 'active' : ''}`}
            onClick={() => {
              setMode('register');
              setErrorMsg(null);
            }}
          >
            สมัครสมาชิกใหม่ (Sign Up)
          </button>
        </div>

        {/* Alerts */}
        {errorMsg && (
          <div className="auth-alert-box error" role="alert">
            <AlertCircle size={16} />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div className="auth-alert-box success">
            <CheckCircle2 size={16} />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Auth Form */}
        <form className="auth-form" onSubmit={handleSubmit}>
          {mode === 'register' && (
            <div className="auth-input-group">
              <label className="auth-label" htmlFor="auth-name">ชื่อของคุณ / ชื่อเล่น</label>
              <div className="auth-input-wrapper">
                <UserIcon size={16} className="auth-field-icon" />
                <input
                  type="text"
                  id="auth-name"
                  autoComplete="nickname"
                  className="auth-input"
                  placeholder="เช่น นัตตี้, น้ำตาล, เมย์..."
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </div>
            </div>
          )}

          <div className="auth-input-group">
            <label className="auth-label" htmlFor="auth-email">อีเมล (Email)</label>
            <div className="auth-input-wrapper">
              <Mail size={16} className="auth-field-icon" />
              <input
                type="email"
                id="auth-email"
                autoComplete="username"
                className="auth-input"
                placeholder="youremail@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="auth-input-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <label className="auth-label" htmlFor="auth-password">รหัสผ่าน (Password)</label>
              {mode === 'login' && (
                <span className="auth-forgot-hint">จำรหัสผ่านไม่ได้? สอบถามทาง LINE</span>
              )}
            </div>
            <div className="auth-input-wrapper">
              <Lock size={16} className="auth-field-icon" />
              <input
                type={showPassword ? 'text' : 'password'}
                id="auth-password"
                autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                minLength={mode === 'register' ? 6 : undefined}
                className="auth-input"
                placeholder={mode === 'register' ? 'อย่างน้อย 6 ตัวอักษร' : 'กรอกรหัสผ่านของคุณ'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="btn-toggle-eye"
                onClick={() => setShowPassword(!showPassword)}
                aria-label="แสดงรหัสผ่าน"
              >
                {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>
          </div>

          {mode === 'register' && <ConsentFields value={consents} onChange={setConsents} onOpenPolicy={() => setShowPolicy(true)} />}

          <button
            type="submit"
            className="btn-auth-submit"
            disabled={isLoading || (mode === 'register' && !allConsented(consents))}
          >
            {isLoading ? (
              <span>กำลังประมวลผล...</span>
            ) : mode === 'login' ? (
              <>
                <Sparkles size={16} />
                <span>เข้าสู่ระบบ ✨</span>
              </>
            ) : (
              <>
                <Sparkles size={16} />
                <span>สร้างบัญชี ✨</span>
              </>
            )}
          </button>
        </form>

        {/* Privacy Note & Guest Mode */}
        <div className="auth-footer-notes">
          <div className="auth-privacy-guarantee">
            <ShieldCheck size={14} className="text-primary" />
            <span>{required ? 'เริ่มนับสิทธิ์ทดลองเมื่อส่งข้อความแรก ไม่มีการเรียกเก็บเงินอัตโนมัติ' : 'ข้อมูลโหมดทดลองยังอยู่ในเครื่องนี้ และจะไม่ถูกย้ายเข้าบัญชีโดยอัตโนมัติ'}</span>
          </div>

          {!required && <button
            type="button"
            className="btn-continue-guest"
            onClick={onClose}
          >
            ใช้งานต่อในโหมดทดลองใช้ (ไม่ล็อกอิน) →
          </button>}
        </div>
        <CrisisHelpNote />
      </div>
    </div>
  );
};
