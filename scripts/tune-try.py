"""How often another performance of a song is found by its tune. Only numbers are printed."""
import json, multiprocessing, os, sys
from concurrent.futures import ProcessPoolExecutor
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import song_peaks as sp, song_tune as st
import importlib; tr = importlib.import_module('song-try')
IN = json.load(open(os.environ['GITHUB_EVENT_PATH']))['inputs']; PAIRS = [tuple(map(int, p.split('-'))) for p in IN['pairs'].split()]
FORK = multiprocessing.get_context('fork'); T = K = None


def one(i):
    x = sp.sound(f'{tr.KEPT}/{i}.ogg'); return i, x, st.tune(x), sp.points(x)
def ask(job):
    kind, i, mate, secs, seed, how = job; rng = np.random.default_rng(seed); x = X[i]; n = secs * 8000
    if len(x) < n * 1.1: return None
    a = int(rng.uniform(.1, .9) * (len(x) - n)); y = x[a:a + n]
    if how == 'mic':
        y = tr.resample_poly(tr.phone(tr.mix(tr.room(tr.resample_poly(y, 2, 1).astype(np.float32), rng, .5, 1), tr.voice(rng, 2 * n), 6)), 1, 2).astype(np.float32)
    r = T.ask(st.tune(y)); r.pop(i); v = np.array(list(r.values())); mid = np.median(v); dev = np.median(np.abs(v - mid)) * 1.48; order = sorted(r, key=r.get, reverse=True)
    return kind, i, mate, secs, how, (order.index(mate) + 1 if mate else 0), round(float(r[mate]), 3) if mate else 0, order[0], round(float(r[order[0]]), 3), round(float(r[order[1]]), 3), round(float((r[order[0]] - mid) / dev), 2)


if __name__ == '__main__':
    ids = [int(s[0]) for s in tr.songs() if os.path.exists(f'{tr.KEPT}/{s[0]}.ogg')]
    with ProcessPoolExecutor(4, mp_context=FORK) as pool: got = list(pool.map(one, ids))
    X = {i: x for i, x, _, _ in got}; T = st.Tunes({i: c for i, _, c, _ in got}); shelf = sp.Shelf({i: p for i, _, _, p in got})
    PAIRS = [(a, b) for a, b in PAIRS if a in X and b in X]; same = set()
    for a, b in PAIRS:
        m = len(X[a]) // 2; g = shelf.listen(sp.points(X[a][m - 160000:m + 160000], 30)); hit = g and b in (g['id'], *g['same'])
        # (Itself is always there: is the other one just as sure?)
        if hit: same.add((a, b))
        print('PAIR', a, b, 'same recording' if hit else 'another')
    rng = np.random.default_rng(5); mates = {}; jobs = []
    for a, b in PAIRS: mates.setdefault(a, set()).add(b); mates.setdefault(b, set()).add(a)
    for secs in (20, 40):
        for how in ('as is', 'mic'):
            for a, b in PAIRS:
                for i, j in ((a, b), (b, a)):
                    jobs += [('same' if (a, b) in same else 'other', i, j, secs, int(rng.integers(1 << 31)), how) for _ in range(2)]
            jobs += [('none', i, 0, secs, int(rng.integers(1 << 31)), how) for i in ids if i not in mates]
    print('songs', len(ids), 'clips', len(jobs))
    with ProcessPoolExecutor(4, mp_context=FORK) as pool:
        for r in pool.map(ask, jobs, chunksize=4):
            if r: print('T', json.dumps(r, separators=(',', ':')))
