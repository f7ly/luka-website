"""Small copies of the covers kept before every cover had one. Run by the "Check covers" workflow; what's done is skipped."""
import importlib.util
import io
import os
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor

from PIL import Image

spec = importlib.util.spec_from_file_location('fit', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cover-fit.py'))
fit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fit)


def there(link):
    try:
        req = urllib.request.Request(link, method='HEAD', headers={'User-Agent': 'LuKa'})
        return urllib.request.urlopen(req, timeout=30).status == 200
    except Exception:
        return False


def one(item):
    for _ in range(3):
        try:
            if there(item['small']):
                return 'had', 0, 0
            whole = fit.fetch(item['cover'])
            small = fit.small_copy(Image.open(io.BytesIO(whole)))
            fit.call('/api/app/covers/small/%d' % item['id'], raw=small, kind='image/jpeg')
            return 'made', len(whole), len(small)
        except Exception as error:
            print('again', item['id'], error)
    return 'failed', 0, 0


def run():
    todo = fit.call('/api/app/covers/small')['tracks']
    with ThreadPoolExecutor(max_workers=8) as pool:
        done = list(pool.map(one, todo))
    count = {k: sum(1 for d in done if d[0] == k) for k in ('made', 'had', 'failed')}
    print('Small covers: %(made)d made, %(had)d there already, %(failed)d failed' % count)
    print('Size: %d KB whole, %d KB small' % (sum(d[1] for d in done) // 1024, sum(d[2] for d in done) // 1024))
    return 1 if count['failed'] else 0


if __name__ == '__main__':
    sys.exit(run())
