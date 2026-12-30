"""Songs artists send from their phones: joins the pieces, checks there's something to hear, and makes an
m4a that plays anywhere (AAC, 256 kb/s, or less when it's very long, to stay in one file)."""
import json, os, re, subprocess, sys, tempfile, urllib.request

API = 'https://lukahere.com/api/app'
FIT = 46 * 1024 * 1024


def token():
    req = urllib.request.Request(os.environ['ACTIONS_ID_TOKEN_REQUEST_URL'] + '&audience=lukahere.com',
                                 headers={'Authorization': 'Bearer ' + os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})
    return json.load(urllib.request.urlopen(req))['value']


def call(path, data=None):
    req = urllib.request.Request(API + path, data=json.dumps(data).encode() if data is not None else None,
                                 headers={'Authorization': 'Bearer ' + token(), 'content-type': 'application/json', 'user-agent': 'curl/8.5.0'})
    return json.load(urllib.request.urlopen(req, timeout=180))


class Refused(Exception):
    pass


def make(whole, out):
    """Turns the file into an m4a; says why when it can't."""
    said = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=index,sample_rate:format=duration', '-of', 'json', whole], capture_output=True, text=True)
    data = json.loads(said.stdout or '{}')
    if said.returncode or not data:
        raise Refused('broken')
    if not data.get('streams'):
        raise Refused('nosound')
    length = float(data.get('format', {}).get('duration') or 0)
    if length > 3 * 3600:
        raise Refused('long')
    level = re.search(r'max_volume: (-?[0-9.]+|-inf)', subprocess.run(['ffmpeg', '-hide_banner', '-i', whole, '-map', '0:a:0', '-af', 'volumedetect', '-f', 'null', '-'], capture_output=True, text=True).stderr)
    if not level or level.group(1) == '-inf' or float(level.group(1)) < -60:
        raise Refused('silent')
    rate = 48000 if int(data['streams'][0].get('sample_rate') or 0) % 48000 == 0 else 44100
    bits = 256_000 if length < 60 else int(min(256_000, max(64_000, FIT * 8 / length * 0.95)))
    if subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', whole, '-map', '0:a:0', '-vn', '-map_metadata', '-1', '-c:a', 'aac', '-b:a', str(bits), '-ac', '2', '-ar', str(rate), '-movflags', '+faststart', out]).returncode:
        raise Refused('broken')
    return length


def main():
    for _ in range(10):
        jobs = call('/songfiles/pending').get('jobs') or []
        if not jobs:
            return
        for job in jobs:
            with tempfile.TemporaryDirectory() as work:
                whole, out = os.path.join(work, 'whole'), os.path.join(work, 'out.m4a')
                try:
                    with open(whole, 'wb') as f:
                        for url in job['parts']:
                            with urllib.request.urlopen(urllib.request.Request(url, headers={'user-agent': 'curl/8.5.0'}), timeout=300) as r:
                                while chunk := r.read(1 << 20):
                                    f.write(chunk)
                    length = make(whole, out)
                    with open(out, 'rb') as f:
                        body = f.read()
                    urllib.request.urlopen(urllib.request.Request(job['out']['url'], data=body, method='PUT', headers={'content-type': 'audio/mp4', 'user-agent': 'curl/8.5.0', 'x-upsert': 'true', 'cache-control': 'max-age=31536000'}), timeout=300).read()
                    call('/songfiles/done', {'id': job['id'], 'ok': True, 'path': job['out']['path'], 'seconds': length})
                    print('song', job['id'], 'ready', round(length), 's', len(body) >> 20, 'MB')
                except Exception as problem:  # noqa: BLE001
                    note = str(problem) if isinstance(problem, Refused) else 'broken'
                    print('song', job['id'], 'failed:', problem, file=sys.stderr)
                    call('/songfiles/done', {'id': job['id'], 'ok': False, 'note': note, 'path': job['out']['path']})


if __name__ == '__main__':
    main()
