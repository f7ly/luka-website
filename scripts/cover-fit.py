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
    """The picture inside the black bars: edges are cut while a whole row or column stays near black."""
    grey = img.convert('L').filter(ImageFilter.MedianFilter(3))
    w, h = grey.size
    px = grey.load()

    # A bar is flat black: almost no pixel above 22. Dark photos still have light and grain in them.
    def dark_row(y):
        return sum(1 for x in range(0, w, 2) if px[x, y] > 22) < (w // 2) * 0.005

    def dark_col(x, top, bottom):
        return sum(1 for y in range(top, bottom, 2) if px[x, y] > 22) < ((bottom - top) // 2) * 0.005

    top, bottom = 0, h
    while top < h // 2 and dark_row(top):
        top += 1
    while bottom > h // 2 and dark_row(bottom - 1):
        bottom -= 1
    left, right = 0, w
    while left < w // 2 and dark_col(left, top, bottom):
        left += 1
    while right > w // 2 and dark_col(right - 1, top, bottom):
        right -= 1
    # YouTube's bars are the same on both sides; a dark edge on one side only is part of the photo.
    if abs(top - (h - bottom)) > h * 0.03:
        top, bottom = 0, h
    if abs(left - (w - right)) > w * 0.03:
        left, right = 0, w
    return left, top, right, bottom


def run():
    todo = call('/api/app/covers/fit/pending')['tracks']
    print('Covers to check:', len(todo))
    cut = kept = failed = 0
    for item in todo:
        try:
            img = best_picture(item['youtube_id'], item.get('artwork_url') or '')
            if img is None:
                failed += 1
                continue
            w, h = img.size
            left, top, right, bottom = content_box(img)
            cw, ch = right - left, bottom - top
            # A picture that is almost all black (a dark night photo) is left as it is.
            if cw < w * 0.2 or ch < h * 0.2:
                left, top, right, bottom, cw, ch = 0, 0, w, h, w, h
            ratio = cw / ch
            if cw < w * 0.98 or ch < h * 0.98:
                # A pixel more off each cut edge, so no thin dark line stays.
                box = (left + (1 if left else 0), top + (1 if top else 0), right - (1 if right < w else 0), bottom - (1 if bottom < h else 0))
                clean = img.crop(box)
                clean.thumbnail((1280, 1280))
                out = io.BytesIO()
                clean.save(out, 'JPEG', quality=88, optimize=True, progressive=True)
                call('/api/app/covers/fit/%d?ratio=%.4f' % (item['id'], clean.width / clean.height), raw=out.getvalue(), kind='image/jpeg')
                cut += 1
                print('cut', item['id'], '%dx%d -> %dx%d' % (w, h, clean.width, clean.height))
            else:
                call('/api/app/covers/fit/%d/ok?ratio=%.4f' % (item['id'], ratio), data={})
                kept += 1
        except Exception as error:  # one bad picture should not stop the rest
            failed += 1
            print('skip', item['id'], error)
    print('Covers: %d cut, %d already clean, %d skipped' % (cut, kept, failed))


if __name__ == '__main__':
    sys.exit(run())
