// Why a change wasn't saved, in the language the app is showing: never nothing, and never a phone's or browser's own English.
import { ApiError } from './api';
import { inWords } from './serverWords';

export function sayWhy(problem: any, t: (key: any) => string): string {
  const said = String(problem?.message || '');
  if (said && [t('gifTooBig'), t('photosOnly')].includes(said)) return said;
  const words = inWords(said);
  const arabic = /[\u0600-\u06ff]/.test(t('somethingWrong'));
  if (words && (problem instanceof ApiError || words !== said) && (!arabic || /[\u0600-\u06ff]/.test(words))) return words;
  if (!(problem instanceof ApiError) && /network|internet|connection|fetch|timed? ?out|offline/i.test(said)) return t('noNet');
  return t('somethingWrong');
}
