"""Finds Shorts among the app's songs and takes them out.

A song counts as a Short when YouTube itself serves it as one (/shorts/<id> answers 200), or when its
sound file is a minute long or less. Everything published is checked, not only upright pictures:
many Shorts have a wide thumbnail.
"""
import json, os, subprocess, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor

API = 'https://lukahere.com/api/app'


def token():
    req = urllib.request.Request(os.environ['ACTIONS_ID_TOKEN_REQUEST_URL'] + '&audience=lukahere.com',
                                 headers={'Authorization': 'Bearer ' + os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})
    return json.load(urllib.request.urlopen(req))['value']


def call(path, data=None):
    req = urllib.request.Request(API + path, data=json.dumps(data).encode() if data is not None else None,
                                 headers={'Authorization': 'Bearer ' + token(), 'content-type': 'application/json', 'user-agent': 'curl/8.5.0'})
    return json.load(urllib.request.urlopen(req, timeout=60))


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


opener = urllib.request.build_opener(NoRedirect)


def youtube_short(yt):
    req = urllib.request.Request('https://www.youtube.com/shorts/' + yt, method='HEAD', headers={
        'accept-language': 'en-US,en', 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'})
    try:
        r = opener.open(req, timeout=20)
        return r.status == 200
    except urllib.error.HTTPError as e:
        if 300 <= e.code < 400:
            return False if '/watch' in (e.headers.get('location') or '') else None
        return None
    except Exception:
        return None


def seconds(media):
    if not media:
        return 0
    try:
        out = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', media],
                             capture_output=True, text=True, timeout=40).stdout.strip()
        return float(out or 0)
    except Exception:
        return 0


def check(t):
    short = youtube_short(t['youtubeId'])
    secs = seconds(t['media'])
    if short is not True and 0 < secs <= 60:
        short = True
    return {'id': t['id'], 'youtubeId': t['youtubeId'], 'short': short, 'secs': round(secs)}


def main():
    tracks, offset = [], 0
    while True:
        page = call(f'/shorts/all?offset={offset}')['tracks']
        tracks += page
        if len(page) < 1000:
            break
        offset += 1000
    print('songs to check:', len(tracks), flush=True)
    found = []
    with ThreadPoolExecutor(12) as pool:
        for i, r in enumerate(pool.map(check, tracks)):
            if r['short']:
                found.append(r)
                print('short:', r, flush=True)
            if i % 500 == 0:
                print('checked', i, flush=True)
    # Only Shorts are sent: the rest stays as it is.
    for i in range(0, len(found), 400):
        print(call('/shorts', {'items': [{'id': r['id'], 'youtubeId': r['youtubeId'], 'short': True} for r in found[i:i + 400]]}), flush=True)
    print('shorts taken out:', len(found))


if __name__ == '__main__':
    sys.exit(main())
