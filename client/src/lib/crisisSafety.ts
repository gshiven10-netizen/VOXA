const CRISIS_PATTERNS = [
  /\bsuicid(e|al)\b/i,
  /\bkill\s+myself\b/i,
  /\bend\s+my\s+life\b/i,
  /\bself[- ]harm\b/i,
  /\bhurt\s+myself\b/i,
  /\bwant\s+to\s+die\b/i,
  /\bdon'?t\s+want\s+to\s+live\b/i,
];

/**
 * Pure client-side crisis-phrase detector used only to surface 24/7 helpline links locally.
 * Never logs or transmits any private message text.
 */
export function containsCrisisSignal(text: string): boolean {
  if (!text) return false;
  return CRISIS_PATTERNS.some((re) => re.test(text));
}
