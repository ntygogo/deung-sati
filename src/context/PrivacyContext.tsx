import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { PrivacyStatus } from '../shared/privacy';
import { getPrivacyStatus } from '../services/privacyApi';

interface PrivacyContextType {
  status: PrivacyStatus | null;
  refresh: () => Promise<void>;
  setStatus: (s: PrivacyStatus) => void;
}
const PrivacyContext = createContext<PrivacyContextType>({ status: null, refresh: async () => {}, setStatus: () => {} });

export const PrivacyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [status, setStatus] = useState<PrivacyStatus | null>(null);
  const refresh = useCallback(async () => {
    try { setStatus(await getPrivacyStatus()); }
    catch { /* The server still refuses chat without consent; do not block the app on a network error. */ }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  return <PrivacyContext.Provider value={{ status, refresh, setStatus }}>{children}</PrivacyContext.Provider>;
};

export const usePrivacy = () => useContext(PrivacyContext);
