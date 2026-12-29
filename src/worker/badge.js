/** The mark beside a verified name: `true` for the blue one, or its own colour (verified = 2: pink, 3: black), or the
 *  app's own account's (4: official, see labels.js; the database lets no other account have it), or a company's note (5). */
export const badge = (who) => ({ 2: 'pink', 3: 'black', 4: 'official', 5: 'music' }[Number(who?.verified)] || Boolean(Number(who?.verified) || Number(who?.owner)));
/** A mark kept or taken off from LuKa Studio: still on, it stays the colour it was. The app's own stays whatever is sent. */
export const markAs = (on, was) => (Number(was) === 4 ? 4 : !Number(on) ? 0 : Number(was) > 1 ? Number(was) : 1);
