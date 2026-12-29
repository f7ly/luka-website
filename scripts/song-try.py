"""How well songs are found: clips made from the app's own songs, with what happens to them in real life done to
them, and clips of songs that aren't on the shelf. Only numbers are printed.
  get          fetch the songs asked for (kept small, for this try only)
  run N OF     one share of the clips"""
import json, multiprocessing, os, subprocess, sys, tempfile, time, urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor
import numpy as np
from scipy.signal import butter, fftconvolve, resample_poly, sosfilt
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import song_peaks as sp
SR = 16000; KEPT = 'try-songs'; VOICES = 'try-voices'
FILES = 'https://zqahlelnmxknwunixknl.supabase.co/storage/v1/object/public/luka-media/audio/'


def songs():
    with open(os.environ['GITHUB_EVENT_PATH']) as f:
        return [s.split('|') for s in json.load(f)['inputs']['songs'].split()]


def get():
    os.makedirs(KEPT, exist_ok=True); os.makedirs(VOICES, exist_ok=True)

    def one(s):
        out = f'{KEPT}/{s[0]}.ogg'
        if os.path.exists(out):
            return 0
        with tempfile.NamedTemporaryFile(suffix='.m4a') as f:
            try:
                f.write(urllib.request.urlopen(urllib.request.Request(FILES + s[1], headers={'user-agent': 'curl/8.5.0'}), timeout=120).read()); f.flush()
                subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f.name, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'libopus', '-b:a', '48k', out], check=True, timeout=200)
            except Exception as e:  # noqa: BLE001
                print('not fetched', type(e).__name__); return 0
        return 1
    with ThreadPoolExecutor(6) as pool:
        print('fetched', sum(pool.map(one, songs())), 'of', len(songs()))
    talk = ['والله اليوم الجو حلو وطلعنا مع الشباب على البحر وجلسنا نسولف لين الليل وبعدها رحنا نتعشى في المطعم الجديد اللي فتح', 'شوفوا المكان كيف صاير زحمة ما تصدقون كم واحد جاي اليوم كلهم يبون يدخلون وما فيه مواقف أبد يا جماعة الخير',
            'So today we are driving out to the desert and the road is completely empty, the windows are open and I love this weather so much', 'طيب خلونا نبدأ الشرح أول شي تفتحون الإعدادات بعدين تختارون القسم الثاني وتضغطون على الزر اللي فوق على اليمين']
    n = 0
    for i, words in enumerate(talk):
        for v, pitch, fast in ((f'm{1 + i}', 40, 165), (f'f{1 + i % 4}', 60, 150), ('m7', 30, 180)):
            subprocess.run(['espeak-ng', '-v', ('en' if words[0] == 'S' else 'ar') + '+' + v, '-p', str(pitch), '-s', str(fast), '-w', f'{VOICES}/{n}.wav', words], check=True); n += 1


def load(path, a=0.0, d=None):
    cut = (['-ss', str(a)] if a else []) + (['-t', str(d)] if d else [])
    return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', *cut, '-i', path, '-ac', '1', '-ar', str(SR), '-f', 's16le', '-'], capture_output=True).stdout, '<i2').astype(np.float32) / 32768


def af(x, chain):
    return np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-af', chain, '-ar', str(SR), '-f', 'f32le', '-'], input=x.astype('<f4').tobytes(), capture_output=True).stdout, '<f4')


power = lambda x: float((x ** 2).mean()) + 1e-12
def mix(x, n, db):
    """x with n under it, db louder than n."""
    n = np.resize(n, len(x)); return x + n * np.sqrt(power(x) / power(n) / 10 ** (db / 10))
def band(x, lo, hi, order=4):
    return sosfilt(butter(order, (lo, hi), 'bandpass', fs=SR, output='sos'), x)
def room(x, rng, long, direct):
    """Played by a speaker in a room and heard from a few steps away."""
    n = int(SR * long * 1.2); tail = rng.normal(size=n) * np.exp(-6.9 * np.arange(n) / SR / long); tail[:int(.004 * SR)] = 0
    ir = tail / np.sqrt((tail ** 2).sum()) / direct; ir[0] = 1; return fftconvolve(x, ir)[:len(x)]
def phone(x):
    """A phone's microphone: its own band, its levelling, and the video's sound file."""
    x = band(x, 120, 7000, 2); x = x / (np.abs(x).max() + 1e-9) * .8
    loud = np.sqrt(fftconvolve(x ** 2, np.ones(SR // 3) / (SR // 3), 'same') + 1e-5); x = np.tanh(x / loud ** .6 * .4)
    with tempfile.NamedTemporaryFile(suffix='.m4a') as f:
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-c:a', 'aac', '-b:a', '64k', f.name], input=x.astype('<f4').tobytes(), check=True); return load(f.name)
def wind(n, rng, gust=True):
    """An open window at speed: a deep roar that comes and goes, with hiss on top."""
    w = rng.normal(size=n); deep = sosfilt(butter(1, 180, 'low', fs=SR, output='sos'), w); out = deep / np.sqrt(power(deep)) + .22 * w
    if gust:
        g = np.interp(np.arange(n), np.arange(0, n + SR, SR // 2), rng.uniform(.35, 1.6, n // (SR // 2) + 3)[:len(np.arange(0, n + SR, SR // 2))]); out = out * g
    return out
def voice(rng, n):
    v = load(f'{VOICES}/{rng.integers(12)}.wav'); return np.resize(np.roll(v, int(rng.integers(len(v)))), n)
def crowd(rng, n):
    return sum(voice(rng, n) * rng.uniform(.4, 1) for _ in range(9))
def car(x, rng):
    return room(band(x, 90, 6000, 2), rng, .09, 1.6)


def middle(x, rng):
    """A song that starts in the middle of a clip."""
    n = len(x); a = voice(rng, int(11 * SR)); quiet = mix(a, rng.normal(size=len(a)), 20); return np.r_[quiet * np.sqrt(power(x) / power(quiet)), x[:int(9 * SR)], quiet[:int(7 * SR)] * np.sqrt(power(x) / power(quiet))]


WHAT = {
    'as it is': lambda x, r: x,
    'only 7 seconds': lambda x, r: x[:7 * SR],
    'starts in the middle, talking around it': middle,
    'faster 1.1-1.4': lambda x, r: af(x, f'asetrate={int(SR * r.uniform(1.1, 1.4))},aresample={SR}'),
    'slower 0.75-0.92': lambda x, r: af(x, f'asetrate={int(SR * r.uniform(.75, .92))},aresample={SR}'),
    'faster, same pitch': lambda x, r: af(x, f'atempo={r.uniform(1.08, 1.3):.4f}'),
    'pitch moved 1-3 semitones': lambda x, r: (lambda k: af(x, f'asetrate={int(SR * k)},aresample={SR},atempo={1 / k:.5f}'))(2 ** (r.choice([-1, 1]) * r.uniform(1, 3) / 12)),
    'talking over it, same loudness': lambda x, r: mix(x, voice(r, len(x)), 0),
    'talking over it, twice as loud': lambda x, r: mix(x, voice(r, len(x)), -6),
    'room, by microphone': lambda x, r: phone(mix(room(band(x, 150, 7000, 2), r, .5, 1), r.normal(size=len(x)), 15)),
    'car, by microphone': lambda x, r: phone(mix(car(x, r), wind(len(x), r, False), 6)),
    'car, window open': lambda x, r: phone(mix(car(x, r), wind(len(x), r), -3)),
    'car, window open, talking': lambda x, r: phone(mix(mix(car(x, r), wind(len(x), r), 0), voice(r, len(x)), 0)),
    'party, crowd as loud': lambda x, r: phone(mix(room(x, r, 1.1, .8), crowd(r, len(x)), 0)),
    'slowed, then by microphone': lambda x, r: phone(mix(room(af(x, f'asetrate={int(SR * r.uniform(.8, .92))},aresample={SR}'), r, .4, 1), r.normal(size=len(x)), 12)),
}
NOT = ['as it is', 'faster 1.1-1.4', 'room, by microphone', 'car, window open', 'party, crowd as loud']


def pts(i):
    return i, sp.points(sp.sound(f'{KEPT}/{i}.ogg'))


SHELF = None
def clip(job):
    kind, name, sid, seed = job
    rng = np.random.default_rng(seed)
    if sid:
        whole = load(f'{KEPT}/{sid}.ogg'); at = rng.uniform(.05, .85) * max(1, len(whole) / SR - 16); x = whole[int(at * SR):int((at + 15) * SR)]
        if power(x) < 1e-6:
            return None
        x = np.asarray(WHAT[name](x, rng), dtype=np.float32)
    else:
        x = {'talking only': lambda: voice(rng, 15 * SR), 'crowd only': lambda: phone(crowd(rng, 15 * SR)), 'wind only': lambda: phone(wind(15 * SR, rng))}[name]()
    x = resample_poly(x, 1, 2).astype(np.float32); x = x / (np.abs(x).max() + 1e-9) * .7
    began = time.time(); got = SHELF.listen(sp.points(x, 30))
    return kind, name, sid, got and {k: got[k] for k in ('id', 'score', 'share', 'votes', 'parts', 'of', 'change', 'same', 'strength')}, round(time.time() - began, 2)


def run(part, of):
    global SHELF
    every = [int(s[0]) for s in songs() if os.path.exists(f'{KEPT}/{s[0]}.ogg')]
    on, off = [i for n, i in enumerate(every) if n % 3], [i for n, i in enumerate(every) if n % 3 == 0]
    began = time.time()
    with ProcessPoolExecutor(4, mp_context=multiprocessing.get_context('fork')) as pool:
        kept = dict(pool.map(pts, on))
    SHELF = sp.Shelf(kept)
    each = int(os.environ.get('EACH') or 60); rng = np.random.default_rng(int(os.environ.get('SEED') or 3)); jobs = []
    for name in WHAT:
        jobs += [('song', name, int(i), int(rng.integers(1 << 31))) for i in rng.permutation(on)[:each]]
    for name in NOT:
        jobs += [('not', name, int(i), int(rng.integers(1 << 31))) for i in rng.permutation(off)[:each]]
    jobs += [('not', name, 0, int(rng.integers(1 << 31))) for name in ('talking only', 'crowd only', 'wind only') for _ in range(max(20, each))]
    jobs = jobs[part::of]
    print('shelf', len(on), 'songs', round(time.time() - began), 's;', len(jobs), 'clips')
    with ProcessPoolExecutor(4, mp_context=multiprocessing.get_context('fork')) as pool:
        for got in pool.map(clip, jobs, chunksize=4):
            if got:
                print('R', json.dumps(got, separators=(',', ':')))


if __name__ == '__main__':
    get() if sys.argv[1] == 'get' else run(int(sys.argv[2]), int(sys.argv[3]))
