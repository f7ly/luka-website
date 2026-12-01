// Every word in the app, in Arabic and English. Arabic follows the website's plain Gulf wording.
export type Lang = 'ar' | 'en';

const words = {
  home: ['Home', 'الرئيسية'],
  search: ['Search', 'البحث'],
  library: ['Library', 'مكتبتي'],
  greetingMorning: ['Good morning', 'صباح الخير'],
  greetingEvening: ['Good evening', 'مساء الخير'],
  tagline: ['Let LuKa! take care of you', 'دع لوكا يهتم بك'],
  latest: ['Out now', 'نزلت'],
  frequencies: ['Frequencies', 'الترددات'],
  songs: ['Songs', 'الأغاني'],
  exclusives: ['Exclusives', 'الحصريييياات'],
  keepListening: ['Pick up where you left off', 'كمّل من وين وقفت'],
  allTracks: ['Everything by LuKa', 'كل شي من لوكا'],
  play: ['Play', 'تشغيل'],
  pause: ['Pause', 'إيقاف مؤقت'],
  next: ['Next', 'التالي'],
  previous: ['Previous', 'السابق'],
  shuffle: ['Shuffle', 'خلط'],
  repeat: ['Repeat', 'تكرار'],
  upNext: ['Up next', 'التالي في القائمة'],
  sleepTimer: ['Sleep timer', 'مؤقت النوم'],
  sleepOff: ['Off', 'إيقاف'],
  minutes: ['{n} min', '{n} دقيقة'],
  endOfTrack: ['End of track', 'نهاية المقطع'],
  sleepSet: ['Stops in {n} min', 'يوقف بعد {n} دقيقة'],
  share: ['Share', 'شارك'],
  like: ['Like', 'أعجبني'],
  liked: ['Liked songs', 'الأغاني اللي عجبتني'],
  addToPlaylist: ['Add to playlist', 'أضف لقائمة'],
  newPlaylist: ['New playlist', 'قائمة جديدة'],
  playlistName: ['Playlist name', 'اسم القائمة'],
  create: ['Create', 'سوّها'],
  cancel: ['Cancel', 'إلغاء'],
  save: ['Save', 'حفظ'],
  rename: ['Rename', 'تغيير الاسم'],
  delete: ['Delete', 'حذف'],
  removeFromPlaylist: ['Remove from this playlist', 'شيله من القائمة'],
  added: ['Added', 'انضاف'],
  searchHint: ['Songs, frequencies, videos', 'أغاني، ترددات، فيديوهات'],
  noResults: ['Nothing matches that.', 'ما لقينا شي بهالاسم.'],
  browse: ['Browse', 'تصفّح'],
  playlists: ['Playlists', 'القوائم'],
  emptyLibrary: ['Like songs or make a playlist and they show up here.', 'اللي يعجبك أو القوائم اللي تسويها تطلع هنا.'],
  signIn: ['Sign in', 'تسجيل الدخول'],
  signUp: ['Create account', 'حساب جديد'],
  signOut: ['Sign out', 'تسجيل خروج'],
  deleteAccount: ['Delete account', 'حذف الحساب'],
  deleteAccountAsk: ['Delete your account with its likes and playlists? This cannot be undone.', 'نحذف حسابك مع اللي عجبك وقوائمك؟ ما يمديك ترجعه.'],
  email: ['Email', 'الإيميل'],
  password: ['Password', 'كلمة المرور'],
  name: ['Name', 'الاسم'],
  haveAccount: ['Have an account? Sign in', 'عندك حساب؟ سجّل دخول'],
  noAccount: ['New here? Create an account', 'جديد؟ سوّ حساب'],
  signInToSave: ['Sign in to keep your likes and playlists.', 'سجّل دخول عشان تنحفظ أغانيك وقوائمك.'],
  account: ['Account', 'الحساب'],
  settings: ['Settings', 'الإعدادات'],
  language: ['Language', 'اللغة'],
  appearance: ['Look', 'الشكل'],
  system: ['Follow the phone', 'نفس الجوال'],
  darkMode: ['Dark', 'داكن'],
  lightMode: ['Light', 'فاتح'],
  notifications: ['New release alerts', 'تنبيه لما ينزل جديد'],
  artist: ['Artist', 'فنان'],
  about: ['About', 'عن الفنان'],
  popular: ['Popular', 'الأشهر'],
  follow: ['Accounts', 'الحسابات'],
  website: ['Website', 'الموقع'],
  opensIn: ['Opens in {app}', 'يفتح في {app}'],
  offline: ["Can't reach LuKa right now. Pull down to try again.", 'ما قدرنا نوصل للوكا الحين. اسحب لتحت وجرب مرة ثانية.'],
  tryAgain: ['Try again', 'جرب مرة ثانية'],
  nothingYet: ['Nothing here yet.', 'ما فيه شي هنا للحين.'],
  tracks: ['{n} tracks', '{n} مقطع'],
  madeBy: ['Made By who?', 'Made By who?'],
  soundsBetter: ['صوتياتي احلى', 'صوتياتي احلى'],
  goodbye: ['Signed out', 'طلعت من حسابك'],
  all: ['All', 'الكل'],
  today: ['Made for today', 'مقترح لك اليوم'],
  recents: ['Recently played', 'آخر اللي سمعته'],
  favoriteArtist: ['Your artist', 'فنانك'],
  profile: ['Profile', 'الملف الشخصي'],
  edit: ['Edit', 'تعديل'],
  editName: ['Your name', 'اسمك'],
  likedCount: ['{n} liked', '{n} أعجبك'],
  playlistsCount: ['{n} playlists', '{n} قائمة'],
  continueApple: ['Continue with Apple', 'المتابعة مع أبل'],
  orEmail: ['or with email', 'أو بالإيميل'],
  clearHistory: ['Clear listening history', 'امسح سجل الاستماع'],
  cleared: ['Cleared', 'انمسح'],
  alertsSettings: ['Alerts are managed in the iPhone settings.', 'التنبيهات تتحكم فيها من إعدادات الآيفون.'],
  openSettings: ['Open iPhone settings', 'افتح إعدادات الآيفون'],
  version: ['Version {v}', 'الإصدار {v}'],
  showAll: ['Show all', 'عرض الكل'],
  hello: ['Hi, {name}', 'هلا {name}'],
} as const;

export type WordKey = keyof typeof words;

export function translate(lang: Lang, key: WordKey, vars: Record<string, string | number> = {}) {
  const entry = words[key];
  let out: string = lang === 'ar' ? entry[1] : entry[0];
  for (const [name, value] of Object.entries(vars)) out = out.replace(`{${name}}`, String(value));
  return out;
}

export function deviceLang(): Lang {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().startsWith('ar') ? 'ar' : 'en';
  } catch {
    return 'ar';
  }
}
