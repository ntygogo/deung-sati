import { BillingReturn } from './components/SubscriptionModal';
import { StrictMode, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App';
import './betaTheme.css';
import { BetaTrialProvider } from './context/BetaTrialContext';
import { AuthModal } from './components/AuthModal';
import { AuthProvider, useAuth } from './context/AuthContext';
import { LanguageProvider } from './context/LanguageContext';
import { CompanionProvider } from './context/CompanionContext';
import { PrivacyProvider, usePrivacy } from './context/PrivacyContext';
import { ConsentGate } from './components/ConsentGate';
import { PrinciplesIntro, hasSeenIntro, markIntroSeen } from './components/PrinciplesIntro';

function AccountApp() {
  const { currentUser, isLoading } = useAuth();
  const [introSeen, setIntroSeen] = useState(hasSeenIntro);
  if (isLoading) return <p role="status">กำลังเปิดพื้นที่ของคุณ…</p>;
  // Before sign-up and consent, so people know how we talk before they give any data.
  if (!introSeen) return <PrinciplesIntro onStart={() => { markIntroSeen(); setIntroSeen(true); }} />;
  if (!currentUser) return <AuthModal isOpen required initialMode="register" onClose={() => {}} />;
  // Remount account-owned state and chat when the identity changes.
  // Guest drafts remain in their existing local storage and are not uploaded.
  return <PrivacyProvider key={currentUser.id}><ConsentedApp /></PrivacyProvider>;
}

function ConsentedApp() {
  const { currentUser } = useAuth();
  const { status } = usePrivacy();
  if (status && !status.complete) return <ConsentGate />;
  return <CompanionProvider key={currentUser?.id ?? 'guest'}><BetaTrialProvider><App /><BillingReturn /></BetaTrialProvider></CompanionProvider>;
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <LanguageProvider>
        <AccountApp />
      </LanguageProvider>
    </AuthProvider>
  </StrictMode>,
);
