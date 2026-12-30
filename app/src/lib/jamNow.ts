// What's on screen after the host's phone told the server what plays and it answered: the same Jam as it is now, nothing when
// it's over (ended here or from another phone), and an answer for one already left changes nothing.
export const afterTold = <J extends { code: string; ended: boolean }>(on: J | null, said: J): J | null => (on?.code !== said.code ? on : said.ended ? null : said);
