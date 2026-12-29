"""Hearing the same tune in another performance (written for LuKa; no outside code): which notes sound, half a second at
a time, whatever the octave, looked for along every song in every key and a little faster or slower. It is much less
sure than the peaks (song_peaks.py), so what it finds is only ever for a person to look at."""
import base64, zlib
import numpy as np
RATE = 8000; SIZE, HOP = 4096, 800; EACH = 5     # 10 looks a second, 5 of them together: 2 a second
CLASSES = 24                                     # quarter tones: the scales here use them
TEMPOS = [.8, .85, .9, .94, .97, 1.0, 1.03, 1.06, 1.1, 1.16, 1.22]


def tune(x):
    """(time, 24): how much each note stands out."""
    n = 1 + (len(x) - SIZE) // HOP
    if n < EACH * 4:
        return np.zeros((0, CLASSES), np.float32)
    lo, hi = int(130 * SIZE / RATE), int(2100 * SIZE / RATE); window = np.hanning(SIZE).astype(np.float32)
    out = np.zeros((n, CLASSES), np.float32)
    for a in range(0, n, 1500):
        at = np.arange(a, min(n, a + 1500))[:, None] * HOP + np.arange(SIZE)
        m = np.log(np.abs(np.fft.rfft(x[at] * window, axis=1))[:, lo - 1:hi + 2] + 1e-3)
        c = np.cumsum(np.pad(m, ((0, 0), (13, 12)), 'edge'), axis=1); near = (c[:, 25:] - c[:, :-25]) / 25; near = np.pad(near, ((0, 0), (0, m.shape[1] - near.shape[1])), 'edge')
        mid = m[:, 1:-1]; top = (mid > m[:, :-2]) & (mid >= m[:, 2:]) & (mid - near[:, 1:-1] > .8)
        t, f = np.nonzero(top); l, r = m[t, f], m[t, f + 2]; b = mid[t, f]; low = l - 2 * b + r
        bin_ = f + lo + np.clip(np.where(np.abs(low) > 1e-6, .5 * (l - r) / np.where(low == 0, 1, low), 0), -.5, .5)
        k = CLASSES * np.log2(bin_ * RATE / SIZE / 440); w = np.minimum(b - near[t, f + 1], 4); k0 = np.floor(k); part = k - k0
        np.add.at(out, (a + t, k0.astype(int) % CLASSES), w * (1 - part)); np.add.at(out, (a + t, (k0.astype(int) + 1) % CLASSES), w * part)
    n = len(out) // EACH * EACH
    return flat(np.sqrt(out[:n].reshape(-1, EACH, CLASSES).mean(1)))


def flat(c):
    """What changes, not the notes the whole song sits on."""
    c = c - c.mean(1, keepdims=True); c = c - .7 * c.mean(0, keepdims=True)
    return (c / (np.sqrt((c ** 2).sum(1, keepdims=True)) + .3)).astype(np.float32)


def pack(c):
    """Kept as text: sixteen steps a note, two notes to a byte."""
    v = np.clip(np.round(c * 10) + 7, 0, 15).astype(np.uint8).reshape(-1)
    return base64.b64encode(zlib.compress((v[::2] << 4 | v[1::2]).tobytes(), 9)).decode()


def unpack(text):
    b = np.frombuffer(zlib.decompress(base64.b64decode(text)), np.uint8)
    return ((np.stack([b >> 4, b & 15], 1).reshape(-1, CLASSES).astype(np.float32) - 7) / 10)


ALIKE, CLEAR = .3, .07   # so alike, and so much more than the next song


def nearest(tunes, q):
    """The one song whose tune stands out from all the others, or None: (id, how alike)."""
    if len(q) < 30 or len(tunes.ids) < 2:
        return None
    k = max(0, len(q) - 120) // 2; r = tunes.ask(q[k:k + 120]); a, b = sorted(r, key=r.get, reverse=True)[:2]
    return (a, float(r[a])) if r[a] > ALIKE and r[a] - r[b] > CLEAR else None


class Tunes:
    def __init__(self, kept, gap=200):
        self.ids = list(kept); self.start = []; at = 0
        for i in self.ids:
            self.start.append(at); at += len(kept[i]) + gap
        self.n = int(2 ** np.ceil(np.log2(at + 400))); all_ = np.zeros((CLASSES, self.n), np.float32)
        for s, i in zip(self.start, self.ids):
            all_[:, s:s + len(kept[i])] = kept[i].T
        self.end = [s + len(kept[i]) for s, i in zip(self.start, self.ids)]
        self.f = np.conj(np.fft.fft(np.fft.rfft(all_, axis=1), axis=0).astype(np.complex64))

    def ask(self, q):
        """Each song's best place: {id: how alike}."""
        best = np.full(len(self.ids), -1.0)
        for tempo in TEMPOS:
            m = int(len(q) / tempo); at = np.linspace(0, len(q) - 1, m); i = np.minimum(at.astype(int), len(q) - 2); w = (at - i)[:, None]
            p = q[i] * (1 - w) + q[i + 1] * w; p = p / (np.sqrt((p ** 2).sum(1, keepdims=True)) + 1e-6)
            f = np.fft.fft(np.fft.rfft(p.T, self.n, axis=1), axis=0); c = np.fft.irfft(np.fft.ifft(np.conj(f * self.f), axis=0), self.n, axis=1).max(0) / m
            best = np.maximum(best, [c[s:max(s + 1, e - m // 2)].max() for s, e in zip(self.start, self.end)])
        return dict(zip(self.ids, best))
