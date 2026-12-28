#!/usr/bin/env python3
"""Reads every video of the artists' YouTube / YouTube Music links with yt-dlp (no YouTube API
quota) and sends them to the server, which adds only the new ones.

The rule: a YouTube channel link is videos -> frequencies (its whole Videos tab).
A Topic / YouTube Music link is releases -> its videos and its Releases tab (albums, singles).
Playlist links (?list=): every song in them, as releases.
"""
import concurrent.futures, json, os, subprocess, sys, urllib.parse, urllib.request, datetime

API = 'https://lukahere.com'
UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'


def token():
    req = urllib.request.Request(os.environ['ACTIONS_ID_TOKEN_REQUEST_URL'] + '&audience=lukahere.com',
                                 headers={'Authorization': 'Bearer ' + os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})
    return json.load(urllib.request.urlopen(req))['value']


def call(path, data=None):
    req = urllib.request.Request(API + path, data=json.dumps(data).encode() if data is not None else None,
                                 headers={'Authorization': 'Bearer ' + token(), 'content-type': 'application/json', 'user-agent': UA},
                                 method='POST' if data is not None else 'GET')
    return json.load(urllib.request.urlopen(req, timeout=120))


COOKIES = []
if os.path.exists('cookies.txt') and 'youtube' in open('cookies.txt', errors='ignore').read():
    COOKIES = ['--cookies', 'cookies.txt']


def flat(url, limit=1000):
    try:
        out = subprocess.run(['yt-dlp', *COOKIES, '--no-warnings', '--flat-playlist', '--extractor-args', 'youtubetab:approximate_date', '-I', f'1:{limit}', '-J', url],
                             capture_output=True, text=True, timeout=300)
        return (json.loads(out.stdout or '{}') or {}).get('entries') or []
    except Exception as e:  # noqa: BLE001
        print('  could not read', url, e)
        return []


def flat_info(url, limit=5000):
    try:
        out = subprocess.run(['yt-dlp', *COOKIES, '--no-warnings', '--flat-playlist', '--extractor-args', 'youtubetab:approximate_date', '-I', f'1:{limit}', '-J', url],
                             capture_output=True, text=True, timeout=300)
        if out.returncode and not out.stdout:
            print('  yt-dlp:', (out.stderr or '').strip()[-300:])
        return json.loads(out.stdout or '{}') or {}
    except Exception as e:  # noqa: BLE001
        print('  could not read', url, e)
        return {}


def when(entry):
    if entry.get('timestamp'):
        return datetime.datetime.utcfromtimestamp(entry['timestamp']).strftime('%Y-%m-%dT%H:%M:%SZ')
    d = entry.get('upload_date') or ''
    return f'{d[:4]}-{d[4:6]}-{d[6:8]}T00:00:00Z' if len(d) == 8 else None


def own_title(vid):
    """A video's name as its maker wrote it (a channel's list may give it translated), or nothing."""
    try:
        page = 'https://www.youtube.com/oembed?format=json&url=' + urllib.parse.quote('https://www.youtube.com/watch?v=' + vid, safe='')
        return str(json.load(urllib.request.urlopen(urllib.request.Request(page, headers={'user-agent': UA}), timeout=10)).get('title') or '')
    except Exception:  # noqa: BLE001 - the list's name stays
        return ''


def named(videos, fresh, ask=None):
    """The same videos, the new ones under their own names."""
    new = [v['id'] for v in videos if v['id'] in set(fresh)]
    with concurrent.futures.ThreadPoolExecutor(8) as pool:
        names = dict(zip(new, pool.map(ask or own_title, new)))
    return [{**v, 'title': names.get(v['id']) or v['title']} for v in videos]


def videos_of(entries, release):
    out = []
    for e in entries:
        if not isinstance(e, dict):
            continue
        vid = e.get('id') or ''
        # Left out: Shorts, live streams (and their recordings), and anything over an hour.
        if '/shorts/' in (e.get('url') or '') or e.get('live_status') in ('is_live', 'was_live', 'post_live', 'is_upcoming'):
            continue
        if (e.get('duration') or 0) > 3600:
            continue
        # Clips of a minute or less are Shorts in all but name: never songs.
        if 0 < (e.get('duration') or 0) <= 60:
            continue
        if len(vid) == 11 and (e.get('ie_key') in (None, 'Youtube') or 'watch' in (e.get('url') or '') or e.get('_type') == 'url'):
            out.append({'id': vid, 'title': e.get('title') or '', 'published': when(e), 'release': release})
    return out


def base_of(link):
    u = urllib.parse.urlparse(link.strip())
    path = u.path.rstrip('/')
    for tab in ('/videos', '/releases', '/featured', '/shorts', '/streams', '/playlists'):
        if path.endswith(tab):
            path = path[: -len(tab)]
    return 'https://www.youtube.com' + path


def read_link(link, release):
    q = urllib.parse.parse_qs(urllib.parse.urlparse(link).query)
    if q.get('list'):
        return videos_of(flat(link, 3000), True)
    base = base_of(link)
    info = flat_info(base + '/videos', 5000)
    found = videos_of(info.get('entries') or [], release)
    print(f"  {base}: channel '{info.get('channel') or info.get('uploader') or '?'}' ({info.get('channel_id') or '?'}), {len(found)} videos")
    if not release:
        return found  # a YouTube channel: its videos only (frequencies)
    # Topic / YouTube Music: the Releases tab, albums and singles (each one a playlist).
    releases = flat(base + '/releases', 300)
    print(f"  {base}: {len(releases)} releases")
    for pl in releases:
        if not isinstance(pl, dict):
            continue
        url = pl.get('url') or ''
        pid = pl.get('id', '')
        if 'list=' not in url:
            if not pid.startswith(('OLAK', 'PL', 'RDCLAK', 'VL')):
                continue
            url = 'https://www.youtube.com/playlist?list=' + pid
        found += videos_of(flat(url, 500), True)
    return found


def main():
    only = os.environ.get('ARTIST', '').strip()
    targets = call('/api/app/channels/targets' + (f'?artist={only}' if only else ''))['artists']
    for a in targets:
        try:
            read_artist(a)
        except Exception as e:  # noqa: BLE001 - one artist failing must not stop the rest
            import traceback
            traceback.print_exc()
            print(f"artist {a['id']}: failed ({e})")


def read_artist(a):
    found = []
    print(f"artist {a['id']}")
    for link in a['channel']:
        found += read_link(link, False)
    for link in a['topic']:
        found += read_link(link, True)
    if not found:
        print(f"artist {a['id']}: nothing read")
        return
    # One entry per video; the first place it was found decides: a channel's Videos tab makes it
    # a frequency, a Releases tab / Topic / playlist makes it a release.
    unique, seen = [], set()
    for v in found:
        if v['id'] not in seen:
            seen.add(v['id'])
            unique.append(v)
    added = moved = 0
    for i in range(0, len(unique), 1500):  # in parts, so the server stays within its limits
        part = unique[i:i + 1500]
        part = named(part, call('/api/app/channels', {'artist_id': a['id'], 'videos': part, 'ask': True}).get('fresh') or [])
        r = call('/api/app/channels', {'artist_id': a['id'], 'videos': part, 'reclassify': os.environ.get('RECLASSIFY') == 'true'})
        added += r.get('added') or 0
        moved += r.get('moved') or 0
    print(f"artist {a['id']}: {len(unique)} videos, {added} new, {moved} moved between frequencies and releases")


if __name__ == '__main__':
    sys.exit(main())
