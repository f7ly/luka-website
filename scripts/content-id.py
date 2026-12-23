"""Content ID for LuKa: finds which song a wave's or a story's own sound contains, like TikTok does.

1. Every public song is printed once (Chromaprint, the whole song), the most played first and a few
   each run; the print is saved to the server and kept in the Actions cache (prints/).
2. Each video still unchecked: its sound is printed and looked up. Candidates come from matching the
   top bits of each 1/8-second frame (fast); each candidate is then checked frame by frame (the share
   of bits that differ). Enough frames in a row that agree (about 5 seconds, even with talking or
   noise over it) means the song is in the video.
"""
import base64, json, os, re, subprocess, sys, tempfile, time, urllib.request
import numpy as np

API = 'https://lukahere.com/api/app'
HERE = 'prints'
FRAME = 0.1238  # seconds per Chromaprint frame
WINDOW = 24     # frames looked at together (about 3 seconds)
GOOD = 0.33     # at most this share of bits differ in a window for it to count as the song
ORIGINALS = 1 << 32  # original sounds of waves are numbered from here on the shelf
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


def sound_of(video, path):
    """The video's own sound (only the part that plays), as the printer likes it."""
    start, end = float(video.get('from') or 0), float(video.get('to') or 0)
    cut = (['-ss', str(start)] if start else []) + (['-t', str(end - start)] if end > start else ['-t', '600'])
    subprocess.run(['ffmpeg', '-v', 'error', '-y', *cut, '-i', video['file'], '-vn', '-ac', '1', '-ar', '11025', path], check=True, timeout=300)


def loud(path):
    """Whether there's anything to hear."""
    said = subprocess.run(['ffmpeg', '-hide_banner', '-i', path, '-af', 'volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr
    level = re.search(r'mean_volume: (-?[0-9.]+|-inf)', said)
    return bool(level) and level.group(1) != '-inf' and float(level.group(1)) > -50


def pictures(path, work):
    """Four small pictures from along the video, to be looked at against the rules."""
    said = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], capture_output=True, text=True).stdout.strip()
    length = float(said) if re.fullmatch(r'[0-9.]+', said) else 4.0
    out = []
    for i, part in enumerate((0.08, 0.35, 0.62, 0.9)):
        name = os.path.join(work, f'look{i}.jpg')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(length * part), '-i', path, '-frames:v', '1', '-vf', "scale='min(480,iw)':-2", '-q:v', '6', name], timeout=120)
        if os.path.exists(name):
            with open(name, 'rb') as f:
                out.append(base64.b64encode(f.read()).decode())
    return out


def own_sound(video, work):
    """The video's sound as a file by itself: its original sound."""
    out = os.path.join(work, 'own.m4a')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video['kept'], '-vn', '-t', '180', '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart', out], check=True, timeout=300)
    with open(out, 'rb') as f:
        body = f.read()
    urllib.request.urlopen(urllib.request.Request(video['own']['url'], data=body, method='PUT', headers={'content-type': 'audio/mp4', 'user-agent': 'curl/8.5.0', 'x-upsert': 'true', 'cache-control': 'max-age=31536000'}), timeout=180).read()


class Shelf:
    """Every song's print, looked up by the top 20 bits of a frame."""

    def __init__(self, songs):
        self.songs = songs
        order_ids = sorted(songs)
        keys = np.concatenate([songs[i] for i in order_ids]) >> 12
        ids = np.concatenate([np.full(len(songs[i]), i, dtype=np.int64) for i in order_ids])
        places = np.concatenate([np.arange(len(songs[i]), dtype=np.int32) for i in order_ids])
        order = np.argsort(keys, kind='stable')
        self.keys, self.ids, self.places = keys[order], ids[order], places[order]

    def find(self, q, skip=()):
        """(song, frames off, frames that agree, how close) for the song in this sound, or None."""
        if len(q) < NEED:
            return None
        qk = q >> 12
        lo = np.searchsorted(self.keys, qk, 'left'); hi = np.searchsorted(self.keys, qk, 'right')
        # A frame everything shares (silence) is no help.
        spans = [(i, lo[i], hi[i]) for i in range(len(q)) if 0 < hi[i] - lo[i] <= 1500]
        if not spans:
            return None
        ids = np.concatenate([self.ids[a:b] for _, a, b in spans]).astype(np.int64)
        offs = np.concatenate([self.places[a:b].astype(np.int64) - i for i, a, b in spans])
        pairs, votes = np.unique(ids * (1 << 24) + offs + (1 << 23), return_counts=True)
        best = None
        for at in np.argsort(-votes, kind='stable')[:40]:
            if votes[at] < 3:
                break
            tid = int(pairs[at] >> 24); off = int(pairs[at] & ((1 << 24) - 1)) - (1 << 23)
            if tid in skip:
                continue
            ref = self.songs[tid]
            a, b = max(0, -off), min(len(q), len(ref) - off)
            if b - a < NEED:
                continue
            # Agreeing on a sound that hardly changes (a drone, silence) proves nothing.
            err = differ(q[a:b], ref[a + off:b + off])
            win = np.convolve(err, np.ones(WINDOW) / WINDOW, mode='valid')
            ok = win < GOOD
            if ok.any():
                moving = np.convolve(np.r_[0, differ(q[a + 1:b], q[a:b - 1]) > 0.03].astype(float), np.ones(WINDOW), mode='valid')
                ok &= moving >= WINDOW / 3
            good = int(ok.sum())
            # Songs of the same kind can sound alike for a couple of seconds: a short match has to be close.
            if (good >= 34 or (good >= NEED - WINDOW and 1 - win.min() >= 0.86)) and (best is None or (good, 1 - win.min()) > (best[2], best[3])):
                best = (tid, off, good, float(1 - win.min()))
        return best


def try_out(shelf, times=200):
    """How well it does on the real songs: a noisy 15 seconds of one must give that song, and with
    that song taken away, nothing (or the same song's other version). Only numbers are printed."""
    rng = np.random.default_rng(7)
    ids = [i for i in shelf.songs if len(shelf.songs[i]) > 400]
    for noise in (0.08, 0.16, 0.24):
        right = wrong = missed = other = 0
        for tid in rng.choice(ids, min(times, len(ids)), replace=False):
            tid = int(tid); ref = shelf.songs[tid]
            at = int(rng.integers(0, len(ref) - 121))
            flips = (rng.random((120, 32)) < noise)
            q = ref[at:at + 120] ^ (flips * (1 << np.arange(32, dtype=np.uint64))).sum(axis=1).astype(np.uint32)
            hit = shelf.find(q)
            if not hit: missed += 1
            elif hit[0] == tid: right += 1
            else: wrong += 1
            if noise < 0.1:
                stranger = shelf.find(ref[at:at + 120], skip=(tid,))
                if stranger:
                    other += 1
                    print('  without', tid, '->', stranger[0], 'agree', stranger[2], 'close', round(stranger[3], 2))
        print('try-out noise', noise, 'right', right, 'another', wrong, 'missed', missed, 'found with the song away', other)


def main():
    os.makedirs(HERE, exist_ok=True)
    todo = call('/contentid/pending?more=' + str(int(os.environ.get('MORE') or 12)))
    # 1. New songs: print them, save the prints.
    batch, new = [], 0
    for song in todo['songs']:
        try:
            with tempfile.NamedTemporaryFile(suffix='.m4a') as f:
                fetch(song['url'], f.name)
                arr, secs = printed(f.name)
            if len(arr) < 40:
                continue
            with open(os.path.join(HERE, f"{song['id']}.txt"), 'w') as f:
                f.write(pack(arr))
            new += 1
            batch.append({'id': song['id'], 'print': pack(arr), 'seconds': secs})
            if len(batch) >= 20:
                call('/contentid/prints', {'items': batch}); batch = []
        except Exception as e:
            print('song', song['id'], 'skipped:', e)
    if batch:
        call('/contentid/prints', {'items': batch})
    print('printed', new, 'songs,', max(0, todo['left'] - new), 'to go')
    # Videos that had nothing before are looked up again when there are new songs.
    asked = todo['videos'] + todo['again']
    trial = os.environ.get('TRY') == 'yes'
    wait = os.environ.get('WAIT') == 'yes'
    if not asked and not trial and not wait:
        return
    # Only songs anyone can open now. Prints made before but not in this cache come from the server.
    want = set(todo['printed']) | {x['id'] for x in todo['songs']}
    have = {int(n[:-4]) for n in os.listdir(HERE) if n.endswith('.txt')}
    missing = [i for i in todo['printed'] if i not in have]
    for k in range(0, len(missing), 300):
        for p in call('/contentid/prints?ids=' + ','.join(map(str, missing[k:k + 300])))['prints']:
            with open(os.path.join(HERE, f"{p['id']}.txt"), 'w') as f:
                f.write(p['print'])
    songs = {}
    for n in os.listdir(HERE):
        if n.endswith('.txt') and int(n[:-4]) in want:
            try:
                with open(os.path.join(HERE, n)) as f:
                    songs[int(n[:-4])] = unpack(f.read())
            except Exception:
                pass
    if not songs:
        return
    # Other waves' original sounds stand on the same shelf, under numbers of their own.
    for o in todo.get('originals') or []:
        songs[ORIGINALS + o['id']] = unpack(o['print'])
    shelf = Shelf(songs)
    # Started while a video is still going up: ready here, it's checked the moment it's posted.
    began = time.time()
    while wait and not todo['videos'] and time.time() - began < 100:
        time.sleep(2)
        todo = call('/contentid/pending?more=0')
        asked = todo['videos'] + todo['again']
    results = []
    for video in asked:
        found = {'kind': video['kind'], 'id': video['id'], 'trackId': None}
        work_dir = tempfile.TemporaryDirectory()
        try:
            if video.get('print'):
                q = unpack(video['print'])
            else:
                with tempfile.TemporaryDirectory(dir=work_dir.name) as work:
                    video['file'] = os.path.join(work, 'video')
                    fetch(video['url'], video['file'])
                    kinds = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', video['file']], capture_output=True, text=True)
                    if kinds.returncode:
                        # Not a video that plays: said so, and not tried again.
                        found.update(file='bad'); results.append(found); print(video['kind'], video['id'], 'unreadable')
                        continue
                    found['file'] = 'ok'
                    if video['kind'] == 'wave':
                        found['frames'] = pictures(video['file'], work)
                    if kinds.stdout.strip():
                        sound_of(video, os.path.join(work, 'sound.wav'))
                        q, _ = printed(os.path.join(work, 'sound.wav'))
                        if loud(os.path.join(work, 'sound.wav')):
                            os.replace(video['file'], os.path.join(work_dir.name, 'keep')); video['kept'] = os.path.join(work_dir.name, 'keep')
                    else:
                        q = np.zeros(0, dtype=np.uint32)  # no sound at all
                if len(q) >= NEED:
                    found['print'] = pack(q)
            best = shelf.find(q, skip=(ORIGINALS + video['id'],) if video['kind'] == 'wave' else ())
            if best and best[0] >= ORIGINALS:
                if video['kind'] == 'wave':
                    found.update(waveId=best[0] - ORIGINALS, sound='original')
            elif best:
                found.update(trackId=best[0], offset=round(max(0, best[1]) * FRAME, 1), score=round(best[3], 3), sound='song')
            elif video.get('own') and video.get('kept'):
                try:
                    own_sound(video, work_dir.name)
                    found.update(own=video['own']['path'], sound='own')
                except Exception as e:
                    print('  its own sound was not kept:', e)
            elif not video.get('print'):
                found['sound'] = 'none'
        except Exception as e:
            print(video['kind'], video['id'], 'not checked:', e)
            continue
        print(video['kind'], video['id'], '->', found['trackId'], found.get('score', ''))
        results.append(found)
        # Told one by one: a wave waits at the gate for this.
        call('/contentid/results', {'items': results}); results = []
    if results:
        call('/contentid/results', {'items': results})
    if trial:
        try_out(shelf)


if __name__ == '__main__':
    main()
