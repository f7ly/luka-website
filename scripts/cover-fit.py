"""Cover checker: makes every YouTube cover in the app show exactly, without black bars or guessing.

For each frequency not checked yet it takes YouTube's best picture of the video, finds the real
picture inside it (YouTube pads upright and older videos with black bars, and its 4:3 sizes add
more bars on top and bottom), cuts the bars off and saves the clean picture with its exact shape.
Pictures that need no cutting only get their exact shape saved. Run by the "Pull audio" workflow.
"""
import io
import json
import os
import sys
import time
from concurrent.futures import ThreadPoolExecutor
import urllib.request

from PIL import Image, ImageFilter

SITE = 'https://lukahere.com'


def token():
    url = os.environ['ACTIONS_ID_TOKEN_REQUEST_URL'] + '&audience=lukahere.com'
    req = urllib.request.Request(url, headers={'Authorization': 'bearer ' + os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})
    return json.load(urllib.request.urlopen(req))['value']


def call(path, data=None, raw=None, kind='application/json'):
    body = raw if raw is not None else (json.dumps(data).encode() if data is not None else None)
    req = urllib.request.Request(SITE + path, data=body, method='POST' if body is not None else 'GET',
                                 headers={'Authorization': 'Bearer ' + token(), 'content-type': kind, 'User-Agent': 'Mozilla/5.0 (LuKa Studio workflow)'})
    return json.load(urllib.request.urlopen(req, timeout=60))


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': 'LuKa'})
    return urllib.request.urlopen(req, timeout=30).read()


def best_picture(youtube_id, current):
    """YouTube's largest real picture (maxres is missing for some videos: a 120x90 placeholder)."""
    for name in ('maxresdefault', 'sddefault', 'hqdefault'):
        try:
            img = Image.open(io.BytesIO(fetch('https://i.ytimg.com/vi/%s/%s.jpg' % (youtube_id, name)))).convert('RGB')
            if img.width >= 400:
                return img
        except Exception:
            pass
    if current and current.startswith('http'):
        return Image.open(io.BytesIO(fetch(current))).convert('RGB')
    return None


def content_box(img):
    """The picture inside the bars YouTube adds around it. A bar is a whole row or column of one flat
    colour: black, or the solid colour behind a square release cover (red, grey, white…)."""
    rgb = img.convert('RGB').filter(ImageFilter.MedianFilter(3))
    w, h = rgb.size
    px = rgb.load()

    def close(a, b):
        return max(abs(a[0] - b[0]), abs(a[1] - b[1]), abs(a[2] - b[2])) <= 26

    def flat_row(y, ref):
        return sum(1 for x in range(0, w, 2) if not close(px[x, y], ref)) < (w // 2) * 0.005

    def flat_col(x, top, bottom, ref):
        return sum(1 for y in range(top, bottom, 2) if not close(px[x, y], ref)) < ((bottom - top) // 2) * 0.005

    top, bottom = 0, h
    ref = px[w // 2, 0]
    while top < h // 2 and flat_row(top, ref):
        top += 1
    ref = px[w // 2, h - 1]
    while bottom > h // 2 and flat_row(bottom - 1, ref):
        bottom -= 1
    left, right = 0, w
    mid = (top + bottom) // 2
    ref = px[0, mid]
    while left < w // 2 and flat_col(left, top, bottom, ref):
        left += 1
    ref = px[w - 1, mid]
    while right > w // 2 and flat_col(right - 1, top, bottom, ref):
        right -= 1
    # YouTube's bars are the same on both sides; a flat edge on one side only is part of the photo.
    if abs(top - (h - bottom)) > h * 0.03:
        top, bottom = 0, h
    if abs(left - (w - right)) > w * 0.03:
        left, right = 0, w
    return left, top, right, bottom


def blurred_sides(img):
    """A square cover on a wide picture whose sides are the same cover blurred (how YouTube shows
    release art): the side strips have almost no fine detail next to the centre."""
    w, h = img.size
    if w < h * 1.25:
        return None
    grey = img.convert('L').resize((w // 2, h // 2))
    gw, gh = grey.size
    edges = grey.filter(ImageFilter.FIND_EDGES).load()
    side = (gw - gh) // 2

    def detail(x0, x1):
        total = n = 0
        for x in range(x0 + 2, x1 - 2, 2):
            for y in range(2, gh - 2, 2):
                total += edges[x, y]
                n += 1
        return total / max(1, n)

    centre = detail(side, side + gh)
    if centre < 6:
        return None
    if detail(0, side) < centre * 0.22 and detail(gw - side, gw) < centre * 0.22:
        x = (w - h) // 2
        return (x, 0, x + h, h)
    return None


def small_copy(img):
    """The same picture for lists, about a tenth of the size."""
    small = img.convert('RGB')
    small.thumbnail((400, 400), Image.LANCZOS)
    out = io.BytesIO()
    small.save(out, 'JPEG', quality=78, optimize=True, progressive=True)
    return out.getvalue()


def check(item):
    """One cover: 'cut', 'kept' or 'failed'."""
    try:
        img = best_picture(item['youtube_id'], item.get('artwork_url') or '')
        if img is None:
            return 'failed'
        w, h = img.size
        left, top, right, bottom = content_box(img)
        # Releases only: their wide YouTube picture is the square cover on its own blurred copy.
        if (left, top, right, bottom) == (0, 0, w, h) and int(item.get('from_release') or 0):
            square = blurred_sides(img)
            if square:
                left, top, right, bottom = square
        cw, ch = right - left, bottom - top
        # A picture that is almost all black (a dark night photo) is left as it is.
        if cw < w * 0.2 or ch < h * 0.2:
            left, top, right, bottom, cw, ch = 0, 0, w, h, w, h
        if cw < w * 0.98 or ch < h * 0.98:
            # A pixel more off each cut edge, so no thin dark line stays.
            box = (left + (1 if left else 0), top + (1 if top else 0), right - (1 if right < w else 0), bottom - (1 if bottom < h else 0))
            clean = img.crop(box)
            clean.thumbnail((1280, 1280))
            out = io.BytesIO()
            clean.save(out, 'JPEG', quality=88, optimize=True, progressive=True)
            small = small_copy(clean)
            call('/api/app/covers/fit/%d?ratio=%.4f&small=%d' % (item['id'], clean.width / clean.height, len(small)), raw=small + out.getvalue(), kind='image/jpeg')
            return 'cut'
        call('/api/app/covers/fit/%d/ok?ratio=%.4f' % (item['id'], cw / ch), data={})
        return 'kept'
    except Exception as error:  # one bad picture should not stop the rest
        print('skip', item['id'], error)
        return 'failed'


def run():
    """Upright-looking covers first, then the rest; batches until none is left (or ~45 minutes)."""
    start = time.time()
    totals = {'cut': 0, 'kept': 0, 'failed': 0}
    seen = set()
    while time.time() - start < 45 * 60:
        todo = [t for t in call('/api/app/covers/fit/pending')['tracks'] if t['id'] not in seen]
        if not todo:
            break
        seen.update(t['id'] for t in todo)
        with ThreadPoolExecutor(max_workers=8) as pool:
            for result in pool.map(check, todo):
                totals[result] += 1
        print('Covers so far: %(cut)d cut, %(kept)d already clean, %(failed)d skipped' % totals, flush=True)
    print('Covers: %(cut)d cut, %(kept)d already clean, %(failed)d skipped' % totals)


if __name__ == '__main__':
    sys.exit(run())
