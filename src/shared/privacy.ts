/**
 * V1 privacy settings shared by the server and the app.
 *
 * DRAFT: these values follow the recommendations in the "เส้นทางเก็บข้อมูลผู้ใช้"
 * design doc (v0.1). The owner has not confirmed them yet and a PDPA lawyer must
 * review the wording and the age limit before public launch. Bump the version
 * whenever the policy text changes so every user is asked to consent again.
 */
export const PRIVACY_POLICY_VERSION = '2027-01-02-draft';
export const CHAT_RETENTION_DAYS = 90;
/** Older chats count from here, so nobody loses a chat the day the policy goes live. Move it later if launch slips. */
export const RETENTION_STARTS_AT = '2027-01-01T00:00:00Z';
export const MINIMUM_AGE = 18;
export const REQUIRED_CONSENTS = ['age_18_plus', 'ai_processing', 'sensitive_records'] as const;
export type ConsentPurpose = (typeof REQUIRED_CONSENTS)[number];
/** Consents a person can withdraw later. Age is a fact, not a permission. */
export const WITHDRAWABLE_CONSENTS: readonly ConsentPurpose[] = ['ai_processing', 'sensitive_records'];
export interface PrivacyStatus {
  policyVersion: string;
  retentionDays: number;
  consents: Record<ConsentPurpose, boolean>;
  complete: boolean;
}
export const CONSENT_REQUIRED_CODE = 'CONSENT_REQUIRED';
