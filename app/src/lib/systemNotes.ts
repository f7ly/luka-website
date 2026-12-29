// System notifications: what LuKaWaves itself says to you, each a kind and its details, put into words here.
import type { WordKey } from './i18n';
import { translate, shownLang } from './i18n';

export type SystemNote = { id: number; kind: string; data: Record<string, any>; link: string; cover: string; unread: boolean; at: string };
type Look = { icon: string; color: string };
const RED: Look = { icon: 'alert-circle', color: '#4b4b55' }, GREEN: Look = { icon: 'checkmark-circle', color: '#2fa36b' }, GREY: Look = { icon: 'file-tray-full', color: '#4b4b55' }, BLUE: Look = { icon: 'shield-checkmark', color: '#3b82f6' };
const LOOKS: Record<string, Look> = {
  waveDown: RED, waveBroken: RED, waveFailed: RED, storyDown: RED, storyFailed: RED, commentDown: RED, coverDown: RED, staffDown: RED, appealNo: RED, milestoneViews: { icon: 'trophy', color: '#f5b301' }, milestoneFollowers: { icon: 'trophy', color: '#f5b301' }, postingRest: RED,
  waveHeld: { icon: 'hourglass', color: '#f08c2e' }, storyHeld: { icon: 'hourglass', color: '#f08c2e' }, storyBack: GREEN,
  newWave: { icon: 'notifications', color: '#4b4b55' }, wavePosted: GREEN, staffBack: GREEN, waveRestored: GREEN, waveDeleted: { icon: 'trash', color: '#4b4b55' },
  soundLinked: { icon: 'musical-notes', color: '#8b5cf6' }, soundFound: { icon: 'musical-notes', color: '#8b5cf6' }, soundMuted: { icon: 'volume-mute', color: '#4b4b55' }, soundBlocked: RED, soundYes: GREEN, soundNo: GREY,
  songReady: GREEN, songFailed: RED, songOut: { icon: 'musical-notes', color: '#8b5cf6' }, weekPlays: BLUE,
  reportGot: { icon: 'flag', color: '#f08c2e' }, reportDone: { icon: 'flag', color: '#f08c2e' }, signIn: BLUE, signInTries: BLUE, passwordNew: BLUE, emailNew: BLUE, twoStepOff: BLUE, wayOn: BLUE, wayOff: BLUE, verifyYes: BLUE, verifyNo: GREY, verifyAgain: BLUE, verifyTaken: GREY, welcome: { icon: 'sparkles', color: '#4b4d58' },
};
export const lookOf = (kind: string) => LOOKS[kind] || GREY;

const WHY: Record<string, WordKey> = { nudity: 'whyNudity', gore: 'whyGore', hate: 'whyHate', danger: 'whyDanger', drugs: 'whyDrugs', minors: 'whyMinors', harass: 'whyHarass' };
/** The rule that was broken, in words ('' when it isn't about a rule). */
export function whyOf(data: Record<string, any>, t: (k: WordKey, v?: any) => string) {
  return String(data?.why || '').split(',').map((k) => WHY[k.trim()]).filter(Boolean).map((k) => t(k)).join(shownLang() === 'ar' ? '، ' : ', ');
}
export function saidOf(n: { kind: string; data: Record<string, any> }, t: (k: WordKey, v?: any) => string): { title: string; body: string } {
  if (n.kind === 'text' || !(('sys_' + n.kind) in KEYS)) return { title: String(n.data?.title || 'LuKaWaves'), body: String(n.data?.body || '') };
  const kind = n.kind === 'reportDone' && n.data?.removed ? 'reportDone2' : n.kind === 'soundLinked' && n.data?.story ? 'soundLinked2' : n.kind === 'songReady' && n.data?.out ? 'songReady2' : n.kind;
  const v = { name: n.data?.name || '', n: Number(n.data?.n || 0).toLocaleString('en-US'), song: n.data?.song || '', text: n.data?.text || '', way: n.data?.way === 'Phone number' ? t('phoneNumber') : n.data?.way || '', where: n.data?.where ? ' (' + n.data.where + ')' : '' };
  return { title: t(('sys_' + n.kind) as WordKey, v), body: t(('sysSaid_' + kind) as WordKey, v) };
}
const KEYS = Object.fromEntries(Object.keys(LOOKS).map((k) => ['sys_' + k, true]));
/** For the phone's own notification, made outside any screen. */
export const saidOutside = (n: { kind: string; data: Record<string, any> }) => saidOf(n, (k, v) => translate(shownLang(), k, v));
