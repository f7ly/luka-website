// Someone who can't be found any more (they closed the account, or blocked you): one name and a grey face everywhere.
import { shownLang, translate } from './i18n';
export const GONE = 'gone';
export function orGone<P>(p: P): P {
  return (p as any)?.gone ? { ...p, name: translate(shownLang(), 'accountGone'), username: '', avatar: GONE, verified: false } : p;
}
