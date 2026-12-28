// Every setting there is and the page it's on: the search of both settings pages looks here and opens the place itself.
import type { IconName } from '../components/icons';
import { translate, type WordKey } from './i18n';

type Entry = { word: WordKey; icon: IconName; path: string; params?: Record<string, string>; /** The page's name, beside it. */ on?: WordKey; /** Only signed in. */ me?: boolean; more?: string };
const app = (part: string, on: WordKey, me: boolean, list: [WordKey, IconName, string?][], params = {}): Entry[] => list.map(([word, icon, more]) => ({ word, icon, path: '/settings', params: { part, ...params, at: word }, on, me, more }));
const waves = (page: string, on: WordKey, list: [WordKey, IconName, string?][]): Entry[] => list.map(([word, icon, more]) => ({ word, icon, path: '/wave-settings', params: { page, at: word }, on, me: true, more }));
const own = (word: WordKey, icon: IconName, path: string, on: WordKey, me = false, more = ''): Entry => ({ word, icon, path, on, me, more });

export const ALL_SETTINGS: Entry[] = [
  ...app('content', 'contentDisplay', false, [['language', 'w-globe', 'english arabic العربية'], ['textSizeWord', 'w-doc', 'font'], ['hapticsWord', 'w-phone', 'haptics']]),
  ...app('privacy', 'listeningPrivacy', true, [['privateSession', 'w-eye-off'], ['newOnProfile', 'w-person'], ['playlistsOnProfile', 'w-person'], ['clearHistory', 'w-history'], ['trackingLabel', 'w-eye']]),
  ...app('playback', 'playback', false, [['autoplay', 'w-volume'], ['crossfade', 'w-volume'], ['songVideo', 'w-play-line', 'canvas video'], ['blackPlayer', 'w-volume', 'canvas'], ['backgroundPlay', 'w-volume']]),
  ...app('notifications', 'notificationsWord', false, [['pauseAll', 'w-bell'], ['releaseAlerts', 'w-song'], ['quietHours', 'w-moon', 'do not disturb'], ['openSettings', 'w-settings']]),
  ...app('notifications', 'notificationsWord', true, [['directMessages', 'w-plane'], ['groupsWord', 'w-people'], ['storiesWord', 'w-add-story'], ['likesWord', 'w-heart'], ['commentsTitle', 'w-inbox'], ['mentionsTitle', 'w-at'], ['newFollowers', 'w-add-person']]),
  ...app('storage', 'dataStorage', false, [['dataSaver', 'w-download'], ['downloadsSpace', 'w-download'], ['removeAllDownloads', 'w-trash'], ['songCacheLabel', 'w-download'], ['clearCache', 'w-trash']]),
  ...app('about', 'aboutApp', false, [['versionLabel', 'w-info'], ['appUpdate', 'w-info'], ['website', 'w-globe'], ['privacyPolicy', 'w-lock'], ['termsOfService', 'w-doc']]),
  own('equalizer', 'w-sliders', '/equalizer', 'musicWord', false, 'eq bass'), own('lookRow', 'w-palette', '/app-themes', 'musicWord', false, 'theme dark light mode داكن فاتح ثيم'),
  own('editProfile', 'w-person', '/edit-profile', 'musicWord', true), own('switchAccount', 'w-swap', '/who', 'settingsTitle', true),
  own('supportLabel', 'w-help', '/support', 'supportAbout', false, 'help ticket'),
  ...waves('account', 'account', [['name', 'w-person'], ['usernameLabel', 'w-at'], ['emailLabel', 'w-mail'], ['phoneNumber', 'w-phone', 'whatsapp واتساب رقم'], ['verification', 'w-check'], ['downloadYourData', 'w-download', 'export'], ['pauseAccount', 'w-pause'], ['deleteAccount', 'w-trash']]),
  ...waves('security', 'securityTitle', [['password', 'w-key'], ['twoStepVerification', 'w-shield', '2fa'], ['backupCodes', 'w-doc'], ['appLock', 'w-face-id', 'face id passcode'], ['signInWays', 'w-key', 'google telegram discord جوجل قوقل تليقرام ديسكورد'], ['logOutOfOtherDevices', 'w-sign-out', 'devices sessions'], ['securityLog', 'w-history']]),
  ...waves('private', 'privacySafety', [['privateAccount', 'w-lock']]),
  ...waves('close', 'privacySafety', [['closeFriends', 'w-star']]), ...waves('blocked', 'privacySafety', [['blockedWord', 'w-block']]), ...waves('restricted', 'privacySafety', [['restrictedAccounts', 'w-eye-off']]), ...waves('muted', 'privacySafety', [['mutedList', 'w-mute']]),
  ...waves('interactions', 'interactions', [['downloadsTitle', 'w-download'], ['hideLikes', 'w-heart'], ['faceOnLikes', 'w-smile'], ['viewers', 'w-steps'], ['suggestMe', 'w-add-person']]),
  ...waves('comments', 'commentsTitle', [['allowCommentsFrom', 'w-inbox'], ['filterUnwantedComments', 'w-inbox'], ['filterSpecificKeywords', 'w-inbox'], ['manageCommentsPermission', 'w-inbox']]),
  ...waves('mentions', 'mentionsTitle', [['whoCanMention', 'w-at']]), ...waves('tags', 'tagsTitle', [['whoCanTag', 'w-person', 'tag تاق'], ['tagApproval', 'w-person', 'tag تاق']]),
  ...waves('messages', 'directMessages', [['activityStatus', 'w-eye'], ['readStatus', 'w-eye'], ['safeMode', 'w-shield']]),
  ...waves('requests', 'messageRequests', [['whoCanRequest', 'w-plane'], ['whoCanAddGroup', 'w-people'], ['hideUnwanted', 'w-plane']]),
  ...waves('reuse', 'reuseContent', [['stitchWho', 'w-copy'], ['managePostReusePermission', 'w-copy']]),
  ...waves('story', 'storySettings', [['hideStoryFrom', 'w-eye-off'], ['allowMessageReplies', 'w-add-story'], ['storyToPhotos', 'w-download', 'camera roll'], ['storyToArchive', 'w-history'], ['storyReshare', 'w-add-story'], ['storySendOn', 'w-plane']]),
  ...waves('following', 'interactions', [['whoCanSeeYourFollowing', 'w-people']]), ...waves('liked', 'interactions', [['whoCanSeeYourLiked', 'w-heart']]),
  ...waves('content', 'contentPrefs', [['wavesAutoplay', 'w-play-line', 'video'], ['hideTheseWords', 'w-sliders'], ['refreshFeed', 'w-reload']]),
  ...waves('manage', 'managePosts', [['recentlyDeleted', 'w-trash'], ['managePostVisibility', 'w-eye']]),
  ...waves('activity', 'activityCenter', [['watchHistory', 'w-play-line'], ['commentHistory', 'w-inbox']]),
  own('activity', 'w-heart', '/wave-activity', 'settingsTitle', true), own('screenTime', 'w-timer', '/wave-time', 'settingsTitle', true),
];
/** As it's typed: any alef, ة or ه, ى or ي, no marks. */
const plain = (s: string) => s.toLowerCase().normalize('NFKC').replace(/[\u064B-\u0652\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[’']/g, '');
export function findSettings(words: string, signedIn: boolean): Entry[] {
  const parts = plain(words).split(/\s+/).filter(Boolean); if (!parts.length) return [];
  const texts = (e: Entry) => plain([e.word, ...(e.on ? [e.on] : [])].flatMap((k) => [translate('en', k), translate('ar', k)]).join(' ') + ' ' + (e.more || ''));
  // The ones with it in their own name come before the ones on a page of that name.
  const named = (e: Entry) => { const s = plain(translate('en', e.word) + ' ' + translate('ar', e.word)); return parts.every((p) => s.includes(p)) ? 0 : 1; };
  return ALL_SETTINGS.filter((e) => (signedIn || !e.me) && parts.every((p) => texts(e).includes(p))).map((e, i) => [named(e), i, e] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
}
