// The app's icons: one family on a grid of 24, drawn as a font (assets/icons/luka-icons.ttf) so they stay sharp at any size and
// take any colour. In the font's own order. A name ending in -on is the filled one.
const NAMES = `
  camera photo sticker plus mic send check back next more reply forward pen copy
  star trash unsend video song poll later search mute pin timer archive report block
  person people close lock retry play pause eye-off flip flash-off layout up down gear
  share trim text filters hash at expand place globe clock undo redo volume no-song
  cut adjust picture tray nav smile font boxed align bars comment download spark sun
  key eye mail reload plane insights highlight bin heart home home-on inbox inbox-on person-on
  people-on heart-on comment-on share-on sliders no-heart speed frame link add-story save save-on add-person-on pen-on
  steps-on menu calendar doc grid grid-on song-on lock-on play-line photos-on clip playlist-add headphones qr
  add-person sort bell less-person history cloud-down analytics posts schedule settings shield help sign-out mail-dot
  phone face-id moon steps logo minus info alert warning check-circle check-circle-on close-circle-on close-circle plus-circle
  minus-circle circle dot-on radio-on play-circle-on play-circle pause-circle-on send-circle-on down-circle-on down-circle arrow-left arrow-right arrow-down caret
  compose caret-up volume-off stop contract swap list open unlock palette star-on pin-on bell-on next-b
  back-b plus-b check-b close-b search-b flash flash-on
  pulse books t-play t-pause t-next t-recent t-shuffle t-repeat t-comment t-heart t-heart-on t-share t-lines t-upload t-gift t-bars t-spark t-people t-gear t-dots t-down t-close
  id-card house passport licence youtube note instagram wave letter sure
`;
export const GLYPHS: Record<string, number> = Object.fromEntries(NAMES.trim().split(/\s+/).map((n, i) => [n, 0xe000 + i]));

/** The family's own drawing for a name from the older set; what isn't here is still drawn from that set. */
export const SAME: Record<string, string> = {
  close: 'close', 'close-outline': 'close', 'close-circle': 'close-circle-on', 'close-circle-outline': 'close-circle', 'chevron-back': 'back', 'chevron-forward': 'next', 'chevron-down': 'down',
  'chevron-up': 'up', 'arrow-back': 'arrow-left', 'arrow-forward': 'arrow-right', 'arrow-up': 'send', 'arrow-up-outline': 'send', person: 'person-on', 'person-outline': 'person',
  people: 'people-on', 'people-outline': 'people', 'person-add': 'add-person-on', 'person-add-outline': 'add-person', 'person-remove-outline': 'less-person', search: 'search', 'search-outline': 'search',
  play: 'play', 'play-outline': 'play-line', pause: 'pause', stop: 'stop', 'play-circle': 'play-circle-on', 'play-circle-outline': 'play-circle', 'pause-circle': 'pause-circle-on',
  add: 'plus', 'add-circle': 'plus-circle', 'add-circle-outline': 'plus-circle', remove: 'minus', 'remove-circle-outline': 'minus-circle', trash: 'trash', 'trash-outline': 'trash',
  checkmark: 'check', 'checkmark-circle': 'check-circle-on', 'checkmark-circle-outline': 'check-circle', 'radio-button-on': 'radio-on', 'radio-button-off': 'circle', 'ellipse-outline': 'circle', link: 'link',
  'link-outline': 'link', heart: 'heart-on', 'heart-outline': 'heart', 'heart-circle-outline': 'highlight', 'heart-dislike-outline': 'no-heart', images: 'photos-on', 'images-outline': 'photo',
  image: 'picture', 'image-outline': 'picture', 'ellipsis-horizontal': 'more', send: 'plane', 'paper-plane': 'plane', 'paper-plane-outline': 'plane', text: 'text',
  'text-outline': 'text', share: 'share-on', 'share-social': 'share-on', 'share-outline': 'share', 'arrow-redo': 'share-on', 'arrow-redo-outline': 'share', 'arrow-undo': 'reply',
  'arrow-undo-outline': 'reply', location: 'place', 'location-outline': 'place', 'navigate-outline': 'nav', 'musical-notes': 'song-on', 'musical-notes-outline': 'song', 'musical-note': 'song-on',
  'musical-note-outline': 'song', time: 'clock', 'time-outline': 'clock', timer: 'timer', 'timer-outline': 'timer', settings: 'gear', 'settings-outline': 'gear',
  'eye-off-outline': 'eye-off', 'eye-off': 'eye-off', eye: 'eye', 'eye-outline': 'eye', camera: 'camera', 'camera-outline': 'camera', create: 'compose',
  'create-outline': 'compose', pencil: 'pen-on', 'pencil-outline': 'pen', 'stats-chart': 'bars', 'stats-chart-outline': 'poll', 'bar-chart-outline': 'bars', analytics: 'analytics',
  'analytics-outline': 'analytics', at: 'at', 'at-outline': 'at', happy: 'smile', 'happy-outline': 'smile', ban: 'block', 'ban-outline': 'block',
  star: 'star-on', 'star-outline': 'star', cut: 'cut', 'cut-outline': 'cut', download: 'download', 'download-outline': 'download', chatbubble: 'comment-on',
  'chatbubble-outline': 'comment', 'chatbubble-ellipses': 'inbox-on', 'chatbubble-ellipses-outline': 'inbox', 'chatbox-ellipses-outline': 'inbox', 'arrow-up-circle': 'send-circle-on', 'arrow-down-circle': 'down-circle-on', 'arrow-down-circle-outline': 'down-circle',
  options: 'sliders', 'options-outline': 'sliders', filter: 'sliders', 'funnel-outline': 'sliders', 'alert-circle': 'alert', 'alert-circle-outline': 'alert', warning: 'warning',
  'information-circle': 'info', 'information-circle-outline': 'info', 'help-circle': 'help', 'help-circle-outline': 'help', notifications: 'bell-on', 'notifications-outline': 'bell', 'notifications-off': 'mute',
  'notifications-off-outline': 'mute', archive: 'archive', 'archive-outline': 'archive', bookmark: 'save-on', 'bookmark-outline': 'save', home: 'home-on', 'home-outline': 'home',
  pin: 'pin-on', 'pin-outline': 'pin', 'lock-closed': 'lock-on', 'lock-closed-outline': 'lock', 'lock-open-outline': 'unlock', menu: 'menu', 'albums-outline': 'posts',
  copy: 'copy', 'copy-outline': 'copy', open: 'open', 'open-outline': 'open', list: 'list', 'list-outline': 'list', videocam: 'video',
  'videocam-outline': 'video', sparkles: 'spark', 'sparkles-outline': 'spark', flag: 'report', 'flag-outline': 'report', mic: 'mic', 'mic-outline': 'mic',
  'volume-high': 'volume', 'volume-high-outline': 'volume', 'volume-medium': 'volume', 'volume-medium-outline': 'volume', 'volume-mute': 'volume-off', 'volume-mute-outline': 'volume-off', refresh: 'retry',
  'refresh-outline': 'retry', 'reload-outline': 'reload', 'shield-checkmark': 'shield', 'shield-checkmark-outline': 'shield', moon: 'moon', 'moon-outline': 'moon', sunny: 'sun',
  'sunny-outline': 'sun', key: 'key', 'key-outline': 'key', 'color-palette-outline': 'palette', 'color-palette': 'palette', 'qr-code-outline': 'qr', 'calendar-outline': 'calendar',
  today: 'calendar', 'earth-outline': 'globe', 'globe-outline': 'globe', 'exit-outline': 'sign-out', 'log-out': 'sign-out', 'caret-down': 'caret', 'caret-up': 'caret-up',
  'cloud-download-outline': 'cloud-down', 'expand-outline': 'expand', 'contract-outline': 'contract', 'scan-outline': 'frame', 'swap-vertical': 'sort', 'swap-horizontal': 'swap', 'swap-horizontal-outline': 'swap',
  speedometer: 'speed', 'speedometer-outline': 'speed', 'color-filter-outline': 'filters', mail: 'mail', 'mail-outline': 'mail', 'mail-unread-outline': 'mail-dot', headset: 'headphones',
  'headset-outline': 'headphones', 'file-tray-outline': 'tray', 'file-tray': 'tray', 'document-text-outline': 'doc', 'document-outline': 'doc', 'phone-portrait': 'phone', 'phone-portrait-outline': 'phone',
  'grid-outline': 'grid', footsteps: 'steps-on', 'footsteps-outline': 'steps',
  flash: 'flash-on', 'flash-outline': 'flash',
};
