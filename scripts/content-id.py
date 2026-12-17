"""Content ID for LuKa: finds which song a wave's own sound contains, like TikTok does.

1. Songs of the artists with Content ID on are printed once (Chromaprint, the whole song) and the
   print is saved to the server; prints are also kept in the Actions cache (prints/).
2. Each wave still unchecked: its sound is printed and looked up. Candidates come from matching the
   top bits of each 1/8-second frame (fast); each candidate is then checked frame by frame (the share
   of bits that differ). Enough frames in a row that agree (about 5 seconds, even with talking or
   noise over it) means the song is in the wave.
"""
import base64, json, os, subprocess, sys, tempfile, urllib.request
import numpy as np

API = 'https://lukahere.com/api/app'
HERE = 'prints'
FRAME = 0.1238  # seconds per Chromaprint frame
WINDOW = 24     # frames looked at together (about 3 seconds)
GOOD = 0.33     # at most this share of bits differ in a window for it to count as the song
NEED = 40       # frames that must agree (about 5 seconds)


def token():
    req = urllib.request.Request(os.environ['ACTIONS_ID_TOKEN_REQUEST_URL'] + '&audience=lukahere.com',
                                 headers={'Authorization': 'Bearer ' + os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})
    return json.load(urllib.request.urlopen(req))['value']


def call(path, data=None):
    req = urllib.request.Request(API + path, data=json.dumps(data).encode() if data is not None else None,
                                 headers={'Authorization': 'Bearer ' + token(), 'content-type': 'application/json', 'user-agent': 'curl/8.5.0'})
    return json.load(urllib.request.urlopen(req, timeout=180))


def fetch(url, path):
    req = urllib.request.Request(url, headers={'user-agent': 'curl/8.5.0'})
    with urllib.request.urlopen(req, timeout=180) as r, open(path, 'wb') as f:
        while True:
            chunk = r.read(1 << 16)
            if not chunk:
                break
            f.write(chunk)


def printed(path):
    out = subprocess.run(['fpcalc', '-raw', '-json', '-length', '0', path], capture_output=True, text=True, timeout=300)
    data = json.loads(out.stdout or '{}')
    return np.array(data.get('fingerprint') or [], dtype=np.int64).astype(np.uint32), float(data.get('duration') or 0)


def pack(arr):
    return base64.b64encode(arr.astype('<u4').tobytes()).decode()


def unpack(text):
    return np.frombuffer(base64.b64decode(text), dtype='<u4').astype(np.uint32)


BITS = np.array([bin(i).count('1') for i in range(256)], dtype=np.uint8)


def differ(a, b):
    """Share of the 32 bits that differ, frame by frame."""
    x = np.bitwise_xor(a, b).view(np.uint8).reshape(-1, 4)
    return BITS[x].sum(axis=1) / 32.0


def main():
    os.makedirs(HERE, exist_ok=True)
    todo = call('/contentid/pending')
    # 1. New songs: print them, save the prints.
    batch = []
    for song in todo['songs']:
        try:
            with tempfile.NamedTemporaryFile(suffix='.m4a') as f:
                fetch(song['url'], f.name)
                arr, secs = printed(f.name)
            if len(arr) < 40:
                continue
            open(os.path.join(HERE, f"{song['id']}.txt"), 'w').write(pack(arr))
            batch.append({'id': song['id'], 'print': pack(arr), 'seconds': secs})
            if len(batch) >= 20:
                call('/contentid/prints', {'items': batch}); batch = []
        except Exception as e:
            print('song', song['id'], 'skipped:', e)
    if batch:
        call('/contentid/prints', {'items': batch})
    print('printed', len(todo['songs']), 'songs')
    if not todo['waves']:
        return
    # Prints made before but not in this cache: fetched from the server.
    have = {int(n[:-4]) for n in os.listdir(HERE) if n.endswith('.txt')}
    missing = [i for i in todo['printed'] if i not in have]
    for k in range(0, len(missing), 300):
        for p in call('/contentid/prints?ids=' + ','.join(map(str, missing[k:k + 300])))['prints']:
            open(os.path.join(HERE, f"{p['id']}.txt"), 'w').write(p['print'])
    songs = {}
    for n in os.listdir(HERE):
        if n.endswith('.txt'):
            try:
                songs[int(n[:-4])] = unpack(open(os.path.join(HERE, n)).read())
            except Exception:
                pass
    if not songs:
        call('/contentid/results', {'items': [{'waveId': w['id'], 'trackId': None} for w in todo['waves']]})
        return
    # One index of every frame's top 20 bits: frame -> (song, place).
    ids, keys, places = [], [], []
    for tid, arr in songs.items():
        ids.append(np.full(len(arr), tid, dtype=np.int64)); keys.append(arr >> 12); places.append(np.arange(len(arr), dtype=np.int64))
    ids, keys, places = np.concatenate(ids), np.concatenate(keys), np.concatenate(places)
    order = np.argsort(keys, kind='stable')
    ids, keys, places = ids[order], keys[order], places[order]

    results = []
    for wave in todo['waves']:
        found = {'waveId': wave['id'], 'trackId': None}
        try:
            with tempfile.NamedTemporaryFile(suffix='.mp4') as f:
                fetch(wave['url'], f.name)
                q, _ = printed(f.name)
            if len(q) >= NEED:
                qk = q >> 12
                lo = np.searchsorted(keys, qk, 'left'); hi = np.searchsorted(keys, qk, 'right')
                votes = {}
                for i in range(len(q)):
                    if hi[i] - lo[i] > 400:  # a frame everything shares (silence): no help
                        continue
                    for j in range(lo[i], hi[i]):
                        key = (int(ids[j]), int(places[j]) - i)
                        votes[key] = votes.get(key, 0) + 1
                best = None
                for (tid, off), n in sorted(votes.items(), key=lambda kv: -kv[1])[:12]:
                    if n < 3:
                        break
                    ref = songs[tid]
                    a, b = max(0, -off), min(len(q), len(ref) - off)
                    if b - a < NEED:
                        continue
                    err = differ(q[a:b], ref[a + off:b + off])
                    win = np.convolve(err, np.ones(WINDOW) / WINDOW, mode='valid')
                    good = int((win < GOOD).sum())
                    if good >= NEED - WINDOW and (best is None or good > best[2]):
                        best = (tid, off, good, float(1 - win.min()))
                if best:
                    found = {'waveId': wave['id'], 'trackId': best[0], 'offset': round(max(0, best[1]) * FRAME, 1), 'score': round(best[3], 3)}
        except Exception as e:
            print('wave', wave['id'], 'not checked:', e)
            continue
        print('wave', wave['id'], '->', found.get('trackId'))
        results.append(found)
        if len(results) >= 50:
            call('/contentid/results', {'items': results}); results = []
    if results:
        call('/contentid/results', {'items': results})


if __name__ == '__main__':
    main()
