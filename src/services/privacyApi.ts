import type { ConsentPurpose, PrivacyStatus } from '../shared/privacy';

function headers(json = false): Record<string, string> {
  let token: string | null = null;
  try { token = localStorage.getItem('deung_sati_session_token'); } catch { /* private mode */ }
  return {
    'X-DeungSati-Client': 'true',
    ...(json ? { 'Content-Type': 'application/json' } : {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

async function call<T>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const res = await fetch(`/api${path}`, { method, headers: headers(body !== undefined), credentials: 'include', body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || 'เชื่อมต่อไม่สำเร็จ กรุณาลองอีกครั้ง');
  return data as T;
}

export const getPrivacyStatus = () => call<PrivacyStatus>('/user/privacy');
export const acceptPrivacy = (consents: Record<ConsentPurpose, boolean>) => call<PrivacyStatus>('/user/privacy/accept', 'POST', { consents });
export const withdrawConsent = (purpose: ConsentPurpose) => call<PrivacyStatus>('/user/privacy/withdraw', 'POST', { purpose });
export const deleteAccount = (password: string) => call<{ success: boolean }>('/user/account', 'DELETE', { password });

/** Downloads everything the server holds for this account as one JSON file. */
export async function downloadMyData(): Promise<void> {
  const data = await call<Record<string, unknown>>('/user/export-data');
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `deung-sati-my-data-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Removes this account's traces from the browser after the account is deleted. */
export function clearLocalAccountData(): void {
  try {
    for (const key of Object.keys(localStorage)) if (key.startsWith('deung_sati') || key.startsWith('deungsati')) localStorage.removeItem(key);
    for (const key of Object.keys(sessionStorage)) if (key.startsWith('deung_sati') || key.startsWith('deungsati')) sessionStorage.removeItem(key);
  } catch { /* storage unavailable */ }
}
