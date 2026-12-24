/** The mark beside a verified name: `true` for the blue one, or its own colour (verified = 2: pink, 3: black). */
export const badge = (who) => ({ 2: 'pink', 3: 'black' }[Number(who?.verified)] || Boolean(Number(who?.verified) || Number(who?.owner)));
/** A mark kept or taken off from LuKa Studio: still on, it stays the colour it was. */
export const markAs = (on, was) => (!Number(on) ? 0 : Number(was) > 1 ? Number(was) : 1);
