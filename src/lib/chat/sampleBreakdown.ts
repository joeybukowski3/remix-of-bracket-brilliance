// The chat's "Free Game Preview": one real Max Evee breakdown, shown word for word so visitors can
// see what they'd get. Loaded only when someone opens it.
//
// To change the game, replace both values below. `text` is the breakdown as saved with the order
// (chat_orders.pick_text), including its #, • and | markup. Check every stat against the site first.

export type SampleBreakdown = { kickoffUtc: string; text: string };

export const SAMPLE_BREAKDOWN: SampleBreakdown = {
  kickoffUtc: "2026-12-27T21:05:00Z",
  text: `# Max Evee's breakdown: Tennessee Titans @ Las Vegas Raiders

PLACEHOLDER: the fact-checked breakdown goes here before this is merged.`,
};
