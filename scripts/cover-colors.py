"""Works out the main colour of each cover for the app's player background (like Spotify).

Reads the covers that have no colour yet from the site, picks the strongest common colour of each
picture, and sends the results back in small batches. Run by the "Pull audio" workflow.
"""
import colorsys
import io
import json
import os
import sys
import urllib.request

from PIL import Image

SITE = 'https://lukahere.com'


def token():
    url = os.environ['ACTIONS_ID_TOKEN_REQUEST_URL'] + '&audience=lukahere.com'
    req = urllib.request.Request(url, headers={'Authorization': 'bearer ' + os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})
    return json.load(urllib.request.urlopen(req))['value']


def call(path, data=None):
    req = urllib.request.Request(
        SITE + path,
        data=json.dumps(data).encode() if data is not None else None,
        headers={'Authorization': 'Bearer ' + token(), 'content-type': 'application/json'},
        method='POST' if data is not None else 'GET',
    )
    return json.load(urllib.request.urlopen(req, timeout=60))


def main_colour(raw):
    img = Image.open(io.BytesIO(raw)).convert('RGB')
    img.thumbnail((96, 96))
    pal = img.quantize(colors=8, method=Image.Quantize.MEDIANCUT)
    palette = pal.getpalette()
    best, best_score = (40, 40, 44), -1.0
    for count, idx in sorted(pal.getcolors(), reverse=True):
        r, g, b = palette[idx * 3: idx * 3 + 3]
        _, light, sat = colorsys.rgb_to_hls(r / 255, g / 255, b / 255)
        # Skip the black bars and blown-out whites many video thumbnails have.
        if light < 0.08 or light > 0.92:
            continue
        score = count * (0.35 + sat)
        if score > best_score:
            best, best_score = (r, g, b), score
    return '#%02x%02x%02x' % best


def absolute(url):
    return url if url.startswith('http') else SITE + url


def upright_covers():
    """Shorts: use YouTube's full upright picture (oardefault) instead of the one with black bars."""
    todo = call('/api/app/covers/pending')['tracks']
    print('Upright covers to check:', len(todo))
    done = []
    for item in todo:
        url = 'https://i.ytimg.com/vi/%s/oardefault.jpg' % item['youtube_id']
        try:
            raw = urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'LuKa'}), timeout=20).read()
            w, h = Image.open(io.BytesIO(raw)).size
            if h > w and w >= 300:
                done.append({'id': item['id'], 'artwork_url': url})
        except Exception:
            pass
        if len(done) == 40:
            call('/api/app/covers', {'items': done})
            done = []
    if done:
        call('/api/app/covers', {'items': done})


def run():
    try:
        upright_covers()
    except Exception as error:
        print('upright covers skipped:', error)
    todo = call('/api/app/colors/pending')['tracks']
    print('Covers without a colour:', len(todo))
    done = []
    for item in todo:
        try:
            req = urllib.request.Request(absolute(item['artwork_url']), headers={'User-Agent': 'LuKa'})
            done.append({'id': item['id'], 'color': main_colour(urllib.request.urlopen(req, timeout=30).read())})
        except Exception as error:  # one missing picture should not stop the rest
            print('skip', item['id'], error)
        if len(done) == 40:
            call('/api/app/colors', {'items': done})
            done = []
    if done:
        call('/api/app/colors', {'items': done})
    print('Colours saved.')


if __name__ == '__main__':
    sys.exit(run())
