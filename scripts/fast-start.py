"""Fast start for the app's audio files.

An .m4a file has an index ("moov") that the player needs before it can play. When the index sits
at the end, the iPhone has to fetch the end of the file first, which delays the start. This checks
the first bytes of every file (cheap) and rewrites only the files whose index is at the end, with
the index moved to the front (no re-encoding: same sound, same size). Run by "Fast start" workflow.
"""
import json
import os
import struct
import subprocess
import sys
import tempfile
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor

SITE = 'https://lukahere.com'
UA = 'Mozilla/5.0 (LuKa Studio workflow)'


def token():
    url = os.environ['ACTIONS_ID_TOKEN_REQUEST_URL'] + '&audience=lukahere.com'
    req = urllib.request.Request(url, headers={'Authorization': 'bearer ' + os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})
    return json.load(urllib.request.urlopen(req))['value']


def call(path, method='GET', raw=None, kind='application/json'):
    req = urllib.request.Request(SITE + path, data=raw, method=method,
                                 headers={'Authorization': 'Bearer ' + token(), 'content-type': kind, 'User-Agent': UA})
    return json.load(urllib.request.urlopen(req, timeout=120))


def index_first(url):
    """True when 'moov' comes before 'mdat' in the file's top-level boxes (read from the first 256 KB)."""
    req = urllib.request.Request(url, headers={'Range': 'bytes=0-262143', 'User-Agent': UA})
    head = urllib.request.urlopen(req, timeout=60).read()
    pos = 0
    while pos + 8 <= len(head):
        size, kind = struct.unpack('>I4s', head[pos:pos + 8])
        if size == 1 and pos + 16 <= len(head):
            size = struct.unpack('>Q', head[pos + 8:pos + 16])[0]
        if kind in (b'moov', b'moof'):
            return True
        if kind == b'mdat':
            return False
        if size < 8:
            break
        pos += size
    return False


def fix(item):
    try:
        if index_first(item['url']):
            call('/api/app/audio/fast/%d' % item['id'], method='POST', raw=b'{}')
            return 'ok'
        with tempfile.TemporaryDirectory() as tmp:
            src, out = os.path.join(tmp, 'a.m4a'), os.path.join(tmp, 'b.m4a')
            with urllib.request.urlopen(urllib.request.Request(item['url'], headers={'User-Agent': UA}), timeout=300) as r, open(src, 'wb') as f:
                f.write(r.read())
            subprocess.run(['ffmpeg', '-nostdin', '-loglevel', 'error', '-y', '-i', src, '-map', '0:a', '-c', 'copy', '-movflags', '+faststart', out], check=True)
            with open(out, 'rb') as f:
                call('/api/app/audio/fast/%d' % item['id'], method='PUT', raw=f.read(), kind='audio/mp4')
        return 'fixed'
    except Exception as error:
        print('skip', item['id'], error, flush=True)
        return 'failed'


def run():
    start = time.time()
    totals = {'ok': 0, 'fixed': 0, 'failed': 0}
    seen = set()
    while time.time() - start < 50 * 60:
        todo = [t for t in call('/api/app/audio/fast/pending')['tracks'] if t['id'] not in seen]
        if not todo:
            break
        seen.update(t['id'] for t in todo)
        with ThreadPoolExecutor(max_workers=8) as pool:
            for result in pool.map(fix, todo):
                totals[result] += 1
        print('So far: %(ok)d already fast, %(fixed)d rewritten, %(failed)d skipped' % totals, flush=True)
    print('Fast start: %(ok)d already fast, %(fixed)d rewritten, %(failed)d skipped' % totals)


if __name__ == '__main__':
    sys.exit(run())
