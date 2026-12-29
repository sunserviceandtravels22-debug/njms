// Implements: FR-SET-04 | Screen: S-91 | Doc: docs/plans/2026-12-29-part9-day-menu-settings-dashboard-profit.md §3
// The messages sent from the shop, in the owner's words. {{name}} and the like are filled in.

export const DEFAULT_MESSAGES = {
  udhariReminderWa: 'नमस्ते {{name}}, आपका शेष बकाया (उधारी) ₹{{due}} है (वादा तिथि: {{promiseDate}})। धन्यवाद - {{shop}}',
  girviPledgeWa: 'नमस्ते {{name}}, आपका गिरवी खाता #{{loanNo}} दर्ज हुआ। मूलधन: ₹{{amount}}। तिथि: {{date}}।',
  girviFooterHi: 'बिना पर्चा / पहचान पत्र के आभूषण वापस नहीं दिए जाएंगे। आभूषण सुरक्षित रखने व आवश्यकता होने पर बैंक/साहूकार के पास पुनः गिरवी (Re-pledge) रखने की सहमति।',
};

export type Messages = typeof DEFAULT_MESSAGES;

export function messagesFrom(settings: Record<string, unknown>): Messages {
  const saved = (settings.templates ?? {}) as Partial<Messages>;
  const pick = (k: keyof Messages) => String(saved[k] ?? '').trim() || DEFAULT_MESSAGES[k];
  return { udhariReminderWa: pick('udhariReminderWa'), girviPledgeWa: pick('girviPledgeWa'), girviFooterHi: pick('girviFooterHi') };
}

/** Unknown placeholders are left as typed, so a mistake is visible instead of vanishing. */
export const fillMessage = (text: string, values: Record<string, string>) =>
  text.replace(/\{\{(\w+)\}\}/g, (whole, key) => values[key] ?? whole);
