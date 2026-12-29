"""Content ID for LuKa: finds which song a wave's or a story's own sound contains, like TikTok does.

1. Every public song is printed once (Chromaprint, the whole song), the most played first and a few
   each run; the print is saved to the server and kept in the Actions cache (prints/).
2. Each video still unchecked: its sound is printed and looked up. Candidates come from matching the
   top bits of each 1/8-second frame (fast); each candidate is then checked frame by frame (the share
   of bits that differ). Enough frames in a row that agree (about 5 seconds, even with talking or
   noise over it) means the song is in the video.
"""
import base64, json, os, re, subprocess, sys, tarfile, tempfile, time, urllib.request
from concurrent.futures import ThreadPoolExecutor
import numpy as np
import song_peaks, song_tune

API = 'https://lukahere.com/api/app'
HERE = 'prints'
POINTS = 'prints/points'
KEPT = 'kept/sounds'   # both, between runs, locked with the server's key
FRAME = 0.1238  # seconds per Chromaprint frame
WINDOW = 24     # frames looked at together (about 3 seconds)
GOOD = 0.33     # at most this share of bits differ in a window for it to count as the song
ORIGINALS = 1 << 32  # original sounds of waves are numbered from here on the shelf
SAME = 0.84     # how close a changed sound has to come once its change is undone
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


# The same recording is often posted faster, slower, or at another pitch. Undone one by one: 'rate' is speed and
# pitch together (sped up, slowed), 'tempo' is speed alone, 'pitch' is pitch alone; 'clean' takes the rumble and
# hiss of a phone's microphone off.
SPEEDS = tuple(sorted((round(0.7 + 0.025 * i, 3) for i in range(33) if i != 12), key=lambda v: abs(v - 1)))  # 0.7 to 1.5
SEMITONES = (0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 2.5, -2.5, 3, -3, 4, -4)
RATE = 11025


def undo(kind, v):
    """How to take one change off a sound (for ffmpeg)."""
    if kind == 'clean':
        return 'highpass=f=180,lowpass=f=3800,dynaudnorm=f=250'
    if kind == 'rate':
        return f'asetrate={round(RATE / v)},aresample={RATE}'
    if kind == 'tempo':
        return f'atempo={1 / v:.5f}'
    k = 2 ** (v / 12)
    return f'asetrate={round(RATE / k)},aresample={RATE},atempo={k:.5f}'


CHANGES = [('clean', 0)] + [('rate', v) for v in SPEEDS] + [('tempo', v) for v in SPEEDS if round(v * 20, 3) % 1 == 0] + [('pitch', n) for n in SEMITONES]


def heard(shelf, wav, q, skip, work):
    """The song in a sound: as it is first, then with what may have been done to it undone."""
    hit = shelf.find(q, skip=skip)
    if hit:
        return hit, None
    # Under talking, echo or a loud room.
    hit = shelf.find(q, skip=skip, deep=True)
    if hit and (hit[2] >= 64 or hit[3] >= 0.88):
        return hit, 'under'

    def undone(change):
        out = os.path.join(work, '%s%s.wav' % change)
        try:
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-af', undo(*change), '-ac', '1', '-ar', str(RATE), out], check=True, timeout=120)
            got, _ = printed(out)
            os.remove(out)
            return change, got
        except Exception:
            return change, np.zeros(0, dtype=np.uint32)

    with ThreadPoolExecutor(4) as pool:
        close = []
        for change, got in pool.map(undone, CHANGES):
            hit = shelf.find(got, skip=skip, deep=True)
            if hit:
                close.append((hit[2] / max(1, len(got) - WINDOW + 1), hit, change))
        # So many tries give chance many chances, so a likely one has to prove itself: at exactly the right
        # speed the same recording agrees far better, and another song doesn't.
        close.sort(key=lambda x: (-x[0], -x[1][3]))
        best = None
        for _, first, (kind, v) in close[:4]:
            near = [(kind, v)] if kind == 'clean' else [(kind, round(v + d, 4) if kind == 'pitch' else round(v * (1 + d / 12), 4)) for d in (0, 0.06, -0.06, 0.12, -0.12, 0.2, -0.2)]
            for change, got in pool.map(undone, near):
                hit = shelf.find(got, skip=skip, deep=True, only=first[0])
                if hit and hit[2] >= 36 and hit[3] >= SAME and (best is None or hit[3] > best[0][3]):
                    best = (hit, '%s%s' % (change[0], change[1] or ''))
            if best and best[0][3] >= 0.9:
                break
    return best or (None, None)


def song_first(shelf, q, best, how, skip=()):
    """Another wave's sound is often one of the app's songs itself: the song goes before that wave."""
    if best and best[0] < ORIGINALS:
        return best, how
    others = tuple(i for i in shelf.songs if i >= ORIGINALS) + tuple(skip)
    hit = shelf.find(q, skip=others)
    if hit:
        return hit, None
    hit = shelf.find(q, skip=others, deep=True)
    if hit and (hit[2] >= 64 or hit[3] >= 0.88):
        return hit, 'under'
    return best, how


def pictures(path, work):
    """Small pictures from along the video (more for a longer one), to be looked at against the rules."""
    said = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path], capture_output=True, text=True).stdout.strip()
    length = float(said) if re.fullmatch(r'[0-9.]+', said) else 4.0
    out = []
    count = max(4, min(12, round(length / 5)))
    for i, part in enumerate(0.04 + 0.92 * k / (count - 1) for k in range(count)):
        name = os.path.join(work, f'look{i}.jpg')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(length * part), '-i', path, '-frames:v', '1', '-vf', "scale='min(480,iw)':-2", '-q:v', '6', name], timeout=120)
        if os.path.exists(name):
            with open(name, 'rb') as f:
                out.append(base64.b64encode(f.read()).decode())
    return out


def voice(video, work):
    """The voice as a small file (speech needs no more), sent to be written down."""
    out = os.path.join(work, 'voice.mp3')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video['kept'], '-vn', '-t', '600', '-ac', '1', '-ar', '16000', '-b:a', '32k', out], check=True, timeout=300)
    with open(out, 'rb') as f:
        req = urllib.request.Request(API + '/contentid/words?id=' + str(video['id']), data=f.read(), headers={'Authorization': 'Bearer ' + token(), 'content-type': 'audio/mpeg', 'user-agent': 'curl/8.5.0'})
    said = json.load(urllib.request.urlopen(req, timeout=120))
    print('  words:', said.get('lines'), 'lines', '(no answer)' if said.get('failed') else '')


def own_sound(video, work):
    """The video's sound as a file by itself: its original sound."""
    out = os.path.join(work, 'own.m4a')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', video['kept'], '-vn', '-t', '180', '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart', out], check=True, timeout=300)
    with open(out, 'rb') as f:
        body = f.read()
    urllib.request.urlopen(urllib.request.Request(video['own']['url'], data=body, method='PUT', headers={'content-type': 'audio/mp4', 'user-agent': 'curl/8.5.0', 'x-upsert': 'true', 'cache-control': 'max-age=31536000'}), timeout=180).read()


class Shelf:
    """Every song's print, looked up by parts of a frame's bits: the top 20 together (quick, for a sound as it
    is), and three parts of 12 (slower, still finds one that was changed or is under talking and echo)."""

    def __init__(self, songs):
        self.songs = songs
        self.order = np.array(sorted(songs), dtype=np.int64)
        every = np.concatenate([songs[int(i)] for i in self.order])
        self.of = np.concatenate([np.full(len(songs[int(i)]), n, dtype=np.int32) for n, i in enumerate(self.order)])
        self.at = np.concatenate([np.arange(len(songs[int(i)]), dtype=np.int32) for i in self.order])
        self.top = self.sort(every >> 12)
        self.every, self.parts = every, None

    @staticmethod
    def sort(keys):
        order = np.argsort(keys, kind='stable').astype(np.int32)
        return keys[order], order

    def votes(self, q, table, keys, most):
        sorted_keys, order = table
        lo = np.searchsorted(sorted_keys, keys, 'left'); hi = np.searchsorted(sorted_keys, keys, 'right')
        # A frame everything shares (silence) is no help.
        spans = [(i, lo[i], hi[i]) for i in range(len(q)) if 0 < hi[i] - lo[i] <= most]
        if not spans:
            return np.zeros(0, dtype=np.int64)
        rows = np.concatenate([order[a:b] for _, a, b in spans])
        back = np.repeat(np.array([i for i, _, _ in spans]), [b - a for _, a, b in spans])
        return (self.of[rows].astype(np.int64) << 24) + self.at[rows] - back + (1 << 23)

    def find(self, q, skip=(), deep=False, only=None):
        """(song, frames off, frames that agree, how close) for the song in this sound, or None."""
        if len(q) < NEED:
            return None
        if not deep:
            pairs, votes = np.unique(self.votes(q, self.top, q >> 12, 1500), return_counts=True)
        else:
            if self.parts is None:
                self.parts = [(n, self.sort((self.every >> n) & 0xfff)) for n in (20, 10, 0)]
            most = max(1500, len(self.every) // 4096 * 6)
            got = np.concatenate([self.votes(q, table, (q >> n) & 0xfff, most) for n, table in self.parts])
            # A changed sound drifts by a frame along the way: neighbours vote together.
            pairs, votes = np.unique(np.concatenate([got, got + 1]), return_counts=True)
        best = None
        for at in np.argsort(-votes, kind='stable')[:400 if only is not None else 60 if deep else 40]:
            if votes[at] < 3:
                break
            tid = int(self.order[pairs[at] >> 24]); off = int(pairs[at] & ((1 << 24) - 1)) - (1 << 23)
            if tid in skip or (only is not None and tid != only):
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


def locked(way, src, out, key):
    subprocess.run(['openssl', 'enc', *way, '-aes-256-cbc', '-pbkdf2', '-pass', 'env:LOCK', '-in', src, '-out', out], check=True, env={**os.environ, 'LOCK': key})


def open_kept(key):
    """What earlier runs made, if it's there."""
    if not key or not os.path.exists(KEPT):
        return
    try:
        with tempfile.NamedTemporaryFile() as f:
            locked(['-d'], KEPT, f.name, key)
            with tarfile.open(f.name) as t:
                t.extractall('.', filter='data')
    except Exception as e:
        print('kept sounds not opened:', type(e).__name__)


def keep(key):
    if not key:
        return
    os.makedirs(os.path.dirname(KEPT), exist_ok=True)
    with tempfile.NamedTemporaryFile() as f:
        with tarfile.open(f.name, 'w') as t:
            t.add(HERE)
        locked(['-salt'], f.name, KEPT, key)


def points_shelf(made):
    """Every song's points, looked up together. The ones this machine doesn't have come from the server."""
    def name(i): return os.path.join(POINTS, f'{i}.txt')
    missing = [i for i in made if not os.path.exists(name(i))]
    for k in range(0, len(missing), 100):
        for p in call('/contentid/peaks?ids=' + ','.join(map(str, missing[k:k + 100])))['peaks']:
            with open(name(p['id']), 'w') as f:
                f.write(p['peaks'] + '\n' + (p.get('tune') or ''))
    songs = {}
    for i in made:
        if os.path.exists(name(i)):
            with open(name(i)) as f:
                songs[int(i)] = song_peaks.unpack(f.readline().strip())
    songs = {i: p for i, p in songs.items() if len(p) >= 20}
    return song_peaks.Shelf(songs) if songs else None


def heard_in(shelf, path):
    """The song in a sound by its points: what the server is told, or None."""
    got = shelf.listen(song_peaks.points(song_peaks.sound(path), 30))
    if not got or not got['strength']:
        return None
    steps, speed = got['change']
    return {'id': got['id'], 'same': got['same'], 'score': got['score'], 'share': got['share'], 'parts': got['parts'], 'of': got['of'], 'from': got['from'], 'at': got['at'],
            'strength': got['strength'], 'how': 'pitch %.2f speed %.3f' % (2 ** (steps * 0.0172), speed) if abs(steps) > 1 or abs(speed - 1) > 0.012 else ''}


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


def by_points(made, later):
    """Every song in what was posted, by its points; told once its post is out, which never waits for this. What isn't
    a song's recording may be the same tune, sung or played by others: only for a person to look at."""
    shelf, others = points_shelf(made), []
    if not shelf:
        return

    def tell(kind, i, heard):
        call('/contentid/heard', {'items': [{'kind': kind, 'id': i, 'heard': heard}]})
    for kind, i, wav, _ in later:
        try:
            got = heard_in(shelf, wav)
            if got:
                tell(kind, i, got)
            else:
                others.append((kind, i, song_tune.tune(song_peaks.sound(wav))))
            print('points:', kind, '->', got['strength'] if got else 'none')
        except Exception as e:
            print('points:', kind, type(e).__name__)
    kept = {}
    for i in made if others else []:
        try:
            with open(os.path.join(POINTS, f'{i}.txt')) as f:
                c = song_tune.unpack(f.read().split('\n')[1])
            if len(c) > 30:
                kept[int(i)] = c
        except Exception:
            pass  # not made yet
    if len(kept) < 2:
        return
    tunes = song_tune.Tunes(kept)
    for kind, i, q in others:
        got = song_tune.nearest(tunes, q)
        if got:
            tell(kind, i, {'id': got[0], 'score': round(got[1] * 10, 2), 'share': round(got[1], 3), 'parts': 1, 'of': 1, 'from': 0, 'at': 0, 'strength': 'cover'})


def main():
    todo = call('/contentid/pending?more=' + str(int(os.environ.get('MORE') or 12)) + '&songs=' + re.sub('[^0-9,]', '', os.environ.get('SONGS') or ''))
    lock = todo.get('lock') or ''
    open_kept(lock)
    os.makedirs(POINTS, exist_ok=True)
    try:
        listen(todo)
    finally:
        keep(lock)


def listen(todo):
    # 1. New songs: print them, save the prints.
    batch, new = [], 0
    points = {x['id']: x for x in todo.get('peaks') or []}

    def point(song, path):
        x = song_peaks.sound(path); p = song_peaks.points(x); text = song_peaks.pack(p); tune = song_tune.pack(song_tune.tune(x))
        call('/contentid/peaks', {'items': [{'id': song['id'], 'file': song['file'], 'peaks': text, 'tune': tune, 'seconds': float(p[-1, 0]) if len(p) else 0}]})
        with open(os.path.join(POINTS, f"{song['id']}.txt"), 'w') as f:
            f.write(text + '\n' + tune)
        todo['peaked'].append(song['id'])
    for song in todo['songs']:
        try:
            with tempfile.NamedTemporaryFile(suffix='.m4a') as f:
                fetch(song['url'], f.name)
                arr, secs = printed(f.name)
                if song['id'] in points:  # fetched once for both
                    point(points.pop(song['id']), f.name)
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
    for song in points.values():
        try:
            with tempfile.NamedTemporaryFile(suffix='.m4a') as f:
                fetch(song['url'], f.name)
                point(song, f.name)
        except Exception as e:
            print('points', song['id'], 'skipped:', e)
    print('points for', len(todo.get('peaked') or []), 'songs,', todo.get('peaksLeft', 0), 'were to go')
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
    results, later = [], []
    points_on = todo.get('mode', 'off') != 'off' and bool(todo.get('peaked'))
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
                    found['frames'] = pictures(video['file'], work)
                    # A song was chosen for it (or its sound is off): only looked at.
                    if kinds.stdout.strip() and not video.get('look'):
                        sound_of(video, os.path.join(work, 'sound.wav'))
                        q, _ = printed(os.path.join(work, 'sound.wav'))
                        if loud(os.path.join(work, 'sound.wav')):
                            os.replace(video['file'], os.path.join(work_dir.name, 'keep')); video['kept'] = os.path.join(work_dir.name, 'keep')
                            os.replace(os.path.join(work, 'sound.wav'), os.path.join(work_dir.name, 'sound.wav')); video['wav'] = os.path.join(work_dir.name, 'sound.wav')
                    else:
                        q = np.zeros(0, dtype=np.uint32)  # no sound at all
                if len(q) >= NEED:
                    found['print'] = pack(q)
            skip = (ORIGINALS + video['id'],) if video['kind'] == 'wave' else ()
            if points_on and video.get('wav'):
                later.append((video['kind'], video['id'], video['wav'], work_dir))
            if video.get('wav'):
                best, how = song_first(shelf, q, *heard(shelf, video['wav'], q, skip, work_dir.name), skip)
            else:
                best, how = song_first(shelf, q, shelf.find(q, skip=skip), None, skip)
                # Looked up again from its print alone, and a new song is in it: listened to properly.
                if points_on and best and best[0] < ORIGINALS and video.get('url'):
                    video['file'] = os.path.join(work_dir.name, 'video'); wav = os.path.join(work_dir.name, 'sound.wav'); fetch(video['url'], video['file'])
                    sound_of(video, wav); later.append((video['kind'], video['id'], wav, work_dir))
            if how:
                found['how'] = how
            # Someone talking (not one of the app's songs): what they say is written down.
            if video.get('talk') and video.get('kept') and not (best and best[0] < ORIGINALS):
                try:
                    voice(video, work_dir.name)
                except Exception as e:
                    print('  its words were not written:', e)
            if best and best[0] >= ORIGINALS:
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
        print(video['kind'], '->', 'song' if found['trackId'] else found.get('sound', ''), found.get('score', ''), found.get('how', ''))
        results.append(found)
        # Told one by one: a wave waits at the gate for this.
        call('/contentid/results', {'items': results}); results = []
    if results:
        call('/contentid/results', {'items': results})
    if later:
        by_points(todo['peaked'], later)
    if trial:
        try_out(shelf)


if __name__ == '__main__':
    main()
