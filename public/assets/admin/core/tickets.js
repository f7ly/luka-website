/** Support-ticket helpers shared by the Home page, Tickets page and the menu badge. */

export function replies(ticket) {
  try {
    const list = JSON.parse(ticket.user_replies || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** 'admin' when the team (or auto replies) spoke last, otherwise 'visitor'. */
export function lastSender(ticket) {
  const last = replies(ticket).at(-1);
  if (last) return last.sender === 'admin' || last.type === 'admin' || last.sender === 'ai' ? 'admin' : 'visitor';
  return ticket.admin_reply ? 'admin' : 'visitor';
}

/** An open ticket whose last message came from the visitor. */
// Also waiting: auto replies handed the ticket over to you and you have not replied yet.
export const isWaiting = (ticket) => ticket.status !== 'closed' && (lastSender(ticket) === 'visitor' || (ticket.ai_handoff && replies(ticket).at(-1)?.sender === 'ai'));
