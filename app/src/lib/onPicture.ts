// Words, icons and marks drawn straight over a picture or a video, which may be white: they get a soft shadow.
import { createContext, useContext } from 'react';

const Over = createContext(false);
export const OverPicture = Over.Provider;
export const useOverPicture = () => useContext(Over);
const LIFT = { textShadowColor: 'rgba(0,0,0,0.45)', textShadowOffset: { width: 0, height: 0.5 }, textShadowRadius: 4 };
/** Only what's white: dark words on a white button stay as they are. */
export const lift = (over: boolean, color: unknown) => (over && /^(#fff(fff)?$|white$|rgba\(255, ?255, ?255)/i.test(String(color ?? '')) ? LIFT : null);
/** The same for a solid bar. */
export const BAR_LIFT = { boxShadow: '0px 0.5px 3px rgba(0,0,0,0.4)' } as any;
/** From the top or the bottom of the picture, gone by the time it's past the words. */
export const SHADE = ['rgba(0,0,0,0.45)', 'rgba(0,0,0,0.26)', 'rgba(0,0,0,0)'] as const;
