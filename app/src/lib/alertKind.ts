export type AlertKind = 'support' | 'security' | 'messages' | 'likes' | 'comments' | 'mentions' | 'followers' | 'stories' | 'groups' | 'yours' | 'releases';
/** What an alert is about, for the switches in Settings › Notifications. */
export function alertKind(a: { link?: string | null; title: string; body: string; ticket_id?: unknown; note?: { kind?: string } | null }): AlertKind {
  const link = a.link || '';
  if (a.ticket_id) return 'support';
  if (link.startsWith('/wave-settings') || (link === '/system' && ['signIn', 'signInTries', 'passwordNew', 'emailNew', 'twoStepOff', 'wayOn', 'wayOff'].includes(a.note?.kind || ''))) return 'security';
  if (link === '/system') return 'yours';
  if (link.startsWith('/group')) return 'groups';
  if (link.startsWith('/chat') || link === '/message-requests') return 'messages';
  // Mentioned in a story, shared, answered with one: not a comment or wave that says the word.
  if (link.startsWith('/story') || / mentioned you in their story$|^Shared your story to their story$/.test(a.body)) return 'stories';
  if ((a.title === 'You were mentioned' || a.title === 'You were tagged')) return 'mentions';
  if (/👤/.test(a.body)) return 'followers';
  if (link.startsWith('/wave?') && /❤️|🔁/.test(a.body)) return 'likes';
  if (link.startsWith('/wave?') && /comment|reply/i.test(a.title)) return 'comments';
  if (link) return 'yours';
  return 'releases';
}
