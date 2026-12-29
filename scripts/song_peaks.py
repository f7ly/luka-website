"""Finding a recording by the peaks of its spectrum and when they come (written for LuKa; no outside code).

A sound becomes a list of points: the moments and pitches that stand out over everything near them. Those are
still there after a phone's microphone, a car, a room and people talking. Points are looked up two at a time
(one's pitch, the step to the other, the time between them). Pitch is counted in equal steps up a scale, so a
sound that was sped up, slowed or moved to another pitch is undone by sliding and stretching its points,
without making the sound again."""
import base64, subprocess, zlib
import numpy as np
from scipy.ndimage import maximum_filter, uniform_filter

RATE = 8000
SIZE, HOP = 1024, 160          # 128 ms looked at, every 20 ms
SEC = HOP / RATE
LOW, HIGH = 180.0, 3700.0      # what a phone's microphone and a small speaker both keep
STEP = np.log(1.012)           # one step of pitch
STEPS = int(np.log(HIGH / LOW) / STEP) + 1
REACH, GAP = 63, 0.044         # pairs: at most this many steps apart, time counted in these
FAR = 32 * GAP


def sound(path, start=0.0, length=None):
    """A file's sound as numbers."""
    cut = (['-ss', str(start)] if start else []) + (['-t', str(length)] if length else [])
    out = subprocess.run(['ffmpeg', '-v', 'error', *cut, '-i', path, '-vn', '-ac', '1', '-ar', str(RATE), '-f', 's16le', '-'], capture_output=True, timeout=300)
    return np.frombuffer(out.stdout, dtype='<i2').astype(np.float32) / 32768


def points(x, most=24):
    """(seconds, pitch in steps) of what stands out, at most this many a second."""
    if len(x) < SIZE * 4:
        return np.zeros((0, 2), dtype=np.float32)
    n = 1 + (len(x) - SIZE) // HOP
    window = np.hanning(SIZE).astype(np.float32)
    lo, hi = int(LOW * SIZE / RATE), int(HIGH * SIZE / RATE) + 1
    log = np.empty((n, hi - lo + 1), dtype=np.float32)
    for a in range(0, n, 4000):
        at = np.arange(a, min(n, a + 4000))[:, None] * HOP + np.arange(SIZE)
        log[a:a + len(at)] = np.log(np.abs(np.fft.rfft(x[at] * window, axis=1))[:, lo:hi + 1] + 1e-4)
    # Against what's around it, so a speaker's or a room's colour doesn't choose the points.
    over = log - uniform_filter(log, (51, 41), mode='nearest')
    top = (log == maximum_filter(log, (13, 15), mode='nearest')) & (over > 0.7) & (log > -5)
    top[:, 0] = top[:, -1] = False; top[0] = top[-1] = False
    t, f = np.nonzero(top)
    if not len(t):
        return np.zeros((0, 2), dtype=np.float32)
    strong = over[t, f]
    # The strongest of each second.
    second = (t * SEC).astype(np.int64)
    order = np.lexsort((-strong, second))
    first = np.r_[True, second[order][1:] != second[order][:-1]]
    rank = np.arange(len(order)) - np.maximum.accumulate(np.where(first, np.arange(len(order)), 0))
    keep = np.sort(order[rank < most]); t, f = t[keep], f[keep]

    def between(a, b, c):  # where the peak really is, between two cells
        low = a - 2 * b + c
        return np.where(np.abs(low) > 1e-6, np.clip(0.5 * (a - c) / np.where(low == 0, 1, low), -0.5, 0.5), 0)
    at = t + between(log[t - 1, f], log[t, f], log[t + 1, f])
    hz = (f + lo + between(log[t, f - 1], log[t, f], log[t, f + 1])) * RATE / SIZE
    out = np.stack([at * SEC, np.log(hz / LOW) / STEP], axis=1).astype(np.float32)
    return out[np.argsort(out[:, 0], kind='stable')]


def pack(p):
    """Points as text to keep: about 4 bytes each before squeezing."""
    t = np.round(p[:, 0] / 0.01).astype(np.int64); f = np.clip(np.round(p[:, 1] * 100), 0, 65535).astype('<u2')
    return base64.b64encode(zlib.compress(np.diff(t, prepend=0).astype('<u2').tobytes() + f.tobytes(), 9)).decode()


def unpack(text):
    raw = zlib.decompress(base64.b64decode(text)); n = len(raw) // 4
    t = np.cumsum(np.frombuffer(raw[:2 * n], '<u2').astype(np.int64)) * 0.01
    return np.stack([t, np.frombuffer(raw[2 * n:], '<u2') / 100], axis=1).astype(np.float32)


def pairs(p, fan, look=70):
    """Each point with the next few near it: (from, to)."""
    n = len(p); used = np.zeros(n, dtype=np.int16); a, b = [], []
    for k in range(1, min(look, n)):
        i = np.arange(n - k); j = i + k
        gap = p[j, 0] - p[i, 0]
        good = (gap >= GAP * 1.5) & (gap < FAR) & (np.abs(p[j, 1] - p[i, 1]) <= REACH) & (used[:n - k] < fan)
        i = i[good]; used[i] += 1; a.append(i); b.append(i + k)
    return (np.concatenate(a), np.concatenate(b)) if a else (np.zeros(0, int), np.zeros(0, int))


def key(one, step, gap):
    return (one.astype(np.int64) << 12) | ((step.astype(np.int64) + 64) << 5) | gap.astype(np.int64)


KEYS = 1 << 20

# What may have been done to a sound: (steps of pitch, times faster). Speed and pitch together, speed alone, pitch alone.
RATES = [(k, float(np.exp(k * STEP))) for k in range(-30, 35)]            # 0.70 to 1.50 times
TEMPOS = [(0, round(1 + 0.02 * k, 2)) for k in range(-13, 19) if k]      # 0.74 to 1.36 times
PITCHES = [(k, 1.0) for k in range(-25, 26) if k]                        # five semitones either way
CHANGES = sorted(set(RATES + TEMPOS + PITCHES), key=lambda c: abs(c[0]) / 30 + abs(np.log(c[1])))


def undo(p, change):
    """The points of a sound with a change taken off."""
    out = p.copy(); out[:, 0] *= change[1]; out[:, 1] -= change[0]
    return out[(out[:, 1] >= 0) & (out[:, 1] < STEPS)]


SURE = 11.5


def strength(m):
    """'strong' links by itself, 'weak' is for a person to look at, '' is nothing. A song that repeats itself fits in many
    places, so its score stays low: there, how much of the sound fits says it."""
    if m['score'] >= SURE or (m['score'] >= 6 and m['share'] >= 0.28 and m['votes'] >= 100):
        return 'strong'
    return 'weak' if m['score'] >= 8.5 and m.get('parts', 2) >= 2 or m['score'] >= 9.5 else ''


class Shelf:
    """Every song's points on one long line, looked up by pairs."""
    BIN = 0.1

    def __init__(self, songs, fan=8):
        self.ids = sorted(songs); self.songs = songs
        ends = [float(songs[i][-1, 0]) + 60 if len(songs[i]) else 60 for i in self.ids]
        self.start = np.r_[0, np.cumsum(ends)]
        keys, where = [], []
        for n, i in enumerate(self.ids):
            p = songs[i]
            if len(p) < 20:
                continue
            a, b = pairs(p, fan)
            keys.append(key(np.round(p[a, 1]).astype(np.int64), np.round(p[b, 1] - p[a, 1]).astype(np.int64), np.floor((p[b, 0] - p[a, 0]) / GAP)).astype(np.int32))
            where.append((self.start[n] + p[a, 0]).astype(np.float64))
        keys, where = np.concatenate(keys), np.concatenate(where)
        order = np.argsort(keys, kind='stable')
        self.where = (where[order] / 0.01).astype(np.uint32)
        self.first = np.searchsorted(keys[order], np.arange(KEYS + 1)).astype(np.int64)
        self.bins = int(self.start[-1] / self.BIN) + 2
        self.crowded = max(400, int(len(keys) / KEYS * 25))

    def votes(self, p, fan=10):
        """How many pairs agree on each place the sound could start (the best few)."""
        a, b = pairs(p, fan)
        if not len(a):
            return []
        one, step, gap = p[a, 1], p[b, 1] - p[a, 1], (p[b, 0] - p[a, 0]) / GAP
        ks, ts = [], []

        def sides(v, edge=0.25):  # the nearest cell, and its neighbour when it's close to the edge
            r = np.round(v); d = v - r
            yield r, np.ones(len(v), bool)
            yield r + np.sign(d), np.abs(d) > edge
        for o, m1 in sides(one):
            for s, m2 in sides(step):
                for g, m3 in sides(gap - 0.5):
                    m = m1 & m2 & m3 & (np.abs(s) <= REACH) & (g >= 0) & (g < 32) & (o >= 0) & (o < 256)
                    ks.append(key(o[m], s[m], g[m])); ts.append(p[a[m], 0])
        ks, ts = np.concatenate(ks), np.concatenate(ts)
        lo, hi = self.first[ks], self.first[ks + 1]; many = hi - lo
        ok = (many > 0) & (many <= self.crowded); lo, many, ts = lo[ok], many[ok], ts[ok]
        if not len(lo):
            return []
        total = int(many.sum()); begin = np.cumsum(many) - many
        rows = np.arange(total) - np.repeat(begin - lo, many)
        at = self.where[rows] * 0.01 - np.repeat(ts, many)
        # One line for all songs: a count for every tenth of a second, neighbours together.
        n = np.bincount(np.clip(((at + 30) / self.BIN).astype(np.int64), 0, self.bins + 300), minlength=self.bins + 301).astype(np.int32)
        n[:-1] += n[1:]
        best = np.argpartition(-n, 6)[:6]
        return [(int(n[i]), (i + 1) * self.BIN - 30) for i in best]

    def song_at(self, line):
        return int(np.clip(np.searchsorted(self.start, line + 1.0, 'right') - 1, 0, len(self.ids) - 1))

    def agree(self, p, change, line, rng):
        """How much better the sound fits there than anywhere else in the same song: (score, share, change, where)."""
        n = self.song_at(line); ref = self.songs[self.ids[n]]; off = line - self.start[n]
        length = float(ref[-1, 0]) + 2
        grid = np.zeros((int(length / 0.03) + 4, STEPS + 6), dtype=bool)
        grid[(ref[:, 0] / 0.03).astype(int) + 1, np.round(ref[:, 1]).astype(int) + 2] = True
        grid = maximum_filter(grid, (3, 3))

        def hits(pts, offs):
            row = ((pts[:, 0][None] + np.asarray(offs)[:, None]) / 0.03).astype(int) + 1
            col = np.round(pts[:, 1]).astype(int) + 2
            ok = (row >= 0) & (row < len(grid))
            return (grid[np.clip(row, 0, len(grid) - 1), col] & ok).sum(axis=1), ok.sum(axis=1)
        best = (-1, None, None)
        near = off + np.arange(-0.15, 0.16, 0.03)
        for dt in (0, -0.004, 0.004, -0.008, 0.008, -0.012, 0.012):
            for ds in (0, -0.5, 0.5):
                c = (change[0] + ds, change[1] * (1 + dt)); q = undo(p, c)
                if len(q) < 12:
                    continue
                got, _ = hits(q, near - (p[0, 0] + p[-1, 0]) / 2 * change[1] * dt); k = int(got.argmax())
                if got[k] > best[0]:
                    best = (int(got[k]), c, float(near[k] - (p[0, 0] + p[-1, 0]) / 2 * change[1] * dt))
        if best[1] is None:
            return None
        q = undo(p, best[1]); span = float(q[-1, 0])
        away = rng.uniform(-span / 4, max(1.0, length - span * 0.75), 240); away = away[np.abs(away - best[2]) > 1.0]
        got, inside = hits(q, away); got = got[inside > len(q) * 0.7]
        if len(got) < 20:
            got = np.array([0.1 * len(q)])
        usual, wide = float(got.mean()), max(float(got.std()), np.sqrt(max(1.0, got.mean())))
        return (best[0] - usual) / wide, best[0] / len(q), best[1], best[2], self.ids[n]

    def find(self, p, changes=((0, 1.0),), tries=8, skip=()):
        """The song in these points: {id, score, share, votes, change, at} or None. The score is what decides."""
        rng = np.random.default_rng(5); seen = []; marks = {}
        for c in changes:
            seen += [(v, c, line) for v, line in self.votes(undo(p, c)) if self.ids[self.song_at(line)] not in skip]
        best = None
        for v, c, line in sorted(seen, key=lambda s: -s[0])[:tries]:
            got = self.agree(p, c, line, rng)
            if got and (best is None or got[0] > best['score']):
                best = {'id': got[4], 'score': round(got[0], 2), 'share': round(got[1], 3), 'votes': v, 'change': (round(got[2][0], 1), round(got[2][1], 4)), 'at': round(got[3], 2)}
            if got and best is not None:
                marks[got[4]] = max(marks.get(got[4], (0, 0, 0)), (round(got[0], 2), round(got[1], 3), v))
        if best:
            best['all'] = marks
        return best

    def listen(self, p, part=12.0, hop=6.0, sure=SURE, deep=True):
        """The whole sound in overlapping parts (a song may start in the middle): the best of them, how many parts agree,
        and every other song it could just as surely be (the same recording is often there more than once)."""
        if len(p) < 20:
            return None
        end = float(p[-1, 0]); starts = np.arange(0, max(hop, end - part + hop), hop); parts = []
        for s in starts:
            cut = p[(p[:, 0] >= s) & (p[:, 0] < s + part)].copy()
            if len(cut) >= 30:
                cut[:, 0] -= s; parts.append((float(s), cut))
        found = [(s, self.find(c)) for s, c in parts]
        good = [f for f in found if f[1]]
        if deep and not any(strength(f[1]) == 'strong' for f in good):
            # Something may have been done to it: the fullest few parts, with every change undone.
            for s, c in sorted(parts, key=lambda x: -len(x[1]))[:4]:
                got = self.find(c, CHANGES, tries=14)
                if got:
                    good.append((s, got))
                if got and got['score'] >= sure * 1.4:
                    break
        if not good:
            return None
        s, best = max(good, key=lambda f: f[1]['score'])
        # The other parts, asked only about this song with this change: more of them agreeing makes it surer.
        rng = np.random.default_rng(6); n = self.ids.index(best['id']); with_it = 0
        for s2, c in parts:
            got = self.agree(c, best['change'], self.start[n] + best['at'] + (s2 - s) * best['change'][1], rng)
            with_it += bool(got and got[0] >= 4)
        marks = {}
        for _, f in good:
            for i, m in f['all'].items():
                marks[i] = max(marks.get(i, m), m)
        best = {k: v for k, v in best.items() if k != 'all'}
        same = [i for i, m in marks.items() if i != best['id'] and strength({'score': m[0], 'share': m[1], 'votes': m[2]}) == 'strong']
        out = {**best, 'from': s, 'parts': with_it, 'of': len(parts), 'same': sorted(same, key=lambda i: marks[i], reverse=True)}
        return {**out, 'strength': strength(out)}
