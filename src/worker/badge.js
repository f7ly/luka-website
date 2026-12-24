/** The mark beside a verified name: `true` for the blue one, or its own colour (verified = 2: pink). */
export const badge = (who) => (Number(who?.verified) === 2 ? 'pink' : Boolean(Number(who?.verified) || Number(who?.owner)));
