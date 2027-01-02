"""Small copies of the pictures of waves and stories posted before every one had one. What's done is skipped."""
import importlib.util
import os
import sys

spec = importlib.util.spec_from_file_location('fit', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cover-fit.py'))
fit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fit)


def run():
    count = {'made': 0, 'had': 0, 'failed': 0, 'size': 0}
    at = 0
    while at is not None:
        r = fit.call('/api/app/covers/waves', {'from': at})
        for k in count:
            count[k] += r[k]
        at = r['next']
    print('Small pictures of waves and stories: %(made)d made, %(had)d there already, %(failed)d failed' % count)
    print('Size: %d KB' % (count['size'] // 1024))
    return 1 if count['failed'] else 0


if __name__ == '__main__':
    sys.exit(run())
