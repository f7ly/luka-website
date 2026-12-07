"""Finds the YouTube video of each song that came from Spotify, so the pullers can get its sound.

For every song: search YouTube for "<artist> <title>", then keep the best result that is the same
length (within 8 seconds), carries the title, and is not a live, a Short or a festival clip. Videos
from the artist's own channel or its "- Topic" channel win. Nothing found: tried again later
(three times at most), and the song waits in the dashboard.
"""
import json, os, re, subprocess, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

API = 'https://lukahere.com/api/app'
UNWANTED = re.compile(r'(مهرجان|مسرح|festival|theat(er|re)|بث مباشر|بث حي|live\s?stream|\blive\b|لايف|حفل|concert|#shorts|\bshorts\b|cover|كفر|reaction|ريأكشن|karaoke|كاريوكي|instrumental|بدون موسيقى|slowed|sped up|remix|ريمكس)', re.I)


def token():
    req = urllib.request.Request(os.environ['ACTIONS_ID_TOKEN_REQUEST_URL'] + '&audience=lukahere.com',
                                 headers={'Authorization': 'Bearer ' + os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})
    return json.load(urllib.request.urlopen(req))['value']


def call(path, data=None):
    req = urllib.request.Request(API + path, data=json.dumps(data).encode() if data is not None else None,
                                 headers={'Authorization': 'Bearer ' + token(), 'content-type': 'application/json', 'user-agent': 'curl/8.5.0'})
    return json.load(urllib.request.urlopen(req, timeout=120))


def fold(v):
    v = re.sub(r'\(.*?\)|\[.*?\]', ' ', (v or '').lower())
    v = re.sub(r'[ً-ْـ]', '', v)
    v = re.sub('[أإآ]', 'ا', v).replace('ى', 'ي').replace('ة', 'ه')
    return ' '.join(re.findall(r'\w+', v))


def search(q, n=8):
    try:
        out = subprocess.run(['yt-dlp', '--flat-playlist', '-J', '--no-warnings', f'ytsearch{n}:{q}'],
                             capture_output=True, text=True, timeout=60).stdout
        return (json.loads(out or '{}').get('entries') or [])
    except Exception:
        return []


def best(song):
    want = fold(song['title'])
    words = [w for w in want.split() if len(w) > 1] or want.split()
    artist = fold(song['artist'])
    secs = song['seconds']
    picked, score_best = None, -1
    for q in (f"{song['artist']} {song['title']}", f"{song['title']} {song['artistFull']}"):
        for e in search(q):
            if not isinstance(e, dict):
                continue
            vid, title, channel = e.get('id') or '', e.get('title') or '', e.get('channel') or e.get('uploader') or ''
            dur = e.get('duration') or 0
            if len(vid) != 11 or '/shorts/' in (e.get('url') or '') or e.get('live_status') in ('is_live', 'was_live', 'post_live', 'is_upcoming'):
                continue
            if dur and dur <= 60:
                continue
            if UNWANTED.search(title) and not UNWANTED.search(song['title']):
                continue
            ft = fold(title)
            hits = sum(1 for w in words if w in ft)
            if words and hits < max(1, int(len(words) * 0.6)):
                continue
            if secs and dur and abs(dur - secs) > 8:
                continue
            score = hits * 3 + (10 if channel.endswith(' - Topic') else 0) + (6 if artist and artist.split()[0] in fold(channel) else 0) + (4 if secs and dur and abs(dur - secs) <= 3 else 0)
            if score > score_best:
                picked, score_best = vid, score
        if picked:
            break
    return {'id': song['id'], 'youtubeId': picked}


def main():
    songs = call('/spotify/unmatched')['tracks']
    print('songs to match:', len(songs), flush=True)
    with ThreadPoolExecutor(6) as pool:
        results = list(pool.map(best, songs))
    for r, s in zip(results, songs):
        print(('found ' + r['youtubeId']) if r['youtubeId'] else 'not found', '|', s['artist'], '-', s['title'], flush=True)
    for i in range(0, len(results), 200):
        print(call('/spotify/matched', {'items': results[i:i + 200]}), flush=True)


if __name__ == '__main__':
    sys.exit(main())
