"""Heavy story videos: joins the pieces the phone sent, keeps the chosen part (60 seconds at most),
and shrinks it to fit in one file (1080p on the short side's limit, up to 60 fps, about 44 MB)."""
import json, os, subprocess, sys, tempfile, urllib.request

API = 'https://lukahere.com/api/app'
FIT = 44 * 1024 * 1024  # bytes the result may take
MAX = 60.0


def token():
    req = urllib.request.Request(os.environ['ACTIONS_ID_TOKEN_REQUEST_URL'] + '&audience=lukahere.com',
                                 headers={'Authorization': 'Bearer ' + os.environ['ACTIONS_ID_TOKEN_REQUEST_TOKEN']})
    return json.load(urllib.request.urlopen(req))['value']


def call(path, data=None):
    req = urllib.request.Request(API + path, data=json.dumps(data).encode() if data is not None else None,
                                 headers={'Authorization': 'Bearer ' + token(), 'content-type': 'application/json', 'user-agent': 'curl/8.5.0'})
    return json.load(urllib.request.urlopen(req, timeout=180))


def fetch_into(url, f):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'user-agent': 'curl/8.5.0'}), timeout=300) as r:
        while True:
            chunk = r.read(1 << 20)
            if not chunk:
                break
            f.write(chunk)


def probe(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=r_frame_rate:format=duration',
                          '-of', 'json', path], capture_output=True, text=True).stdout
    data = json.loads(out or '{}')
    duration = float(data.get('format', {}).get('duration') or 0)
    rate = (data.get('streams') or [{}])[0].get('r_frame_rate', '30/1')
    n, d = (rate.split('/') + ['1'])[:2]
    fps = float(n) / max(1.0, float(d or 1))
    return duration, fps


def shrink(job, work):
    whole = os.path.join(work, 'whole')
    with open(whole, 'wb') as f:
        for url in job['parts']:
            fetch_into(url, f)
    duration, fps = probe(whole)
    trim = job.get('trim') or {}
    start = max(0.0, float(trim.get('from') or 0))
    end = float(trim.get('to') or 0) or duration
    length = max(1.0, min(MAX, min(end, duration or end) - start))
    fps = 60 if fps > 45 else 30
    audio = 128_000
    video = int(min(16_000_000, max(1_500_000, FIT * 8 / length - audio) * 0.94))
    out = os.path.join(work, 'out.mp4')
    for attempt in range(3):
        cmd = ['ffmpeg', '-v', 'error', '-y', '-ss', str(start), '-i', whole, '-t', str(length),
               '-vf', "scale='if(gt(iw,ih),-2,min(1080,iw))':'if(gt(iw,ih),min(1080,ih),-2)',format=yuv420p",
               '-r', str(fps), '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high',
               '-b:v', str(video), '-maxrate', str(int(video * 1.3)), '-bufsize', str(video * 2),
               '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart', out]
        subprocess.run(cmd, check=True)
        if os.path.getsize(out) <= FIT + 3 * 1024 * 1024:
            break
        video = int(video * 0.8)
    with open(out, 'rb') as f:
        body = f.read()
    req = urllib.request.Request(job['out']['url'], data=body, method='PUT', headers={'content-type': 'video/mp4', 'user-agent': 'curl/8.5.0', 'x-upsert': 'true'})
    urllib.request.urlopen(req, timeout=300).read()
    return length


def cover(job, work):
    """A story video's cover: one frame from where it starts playing."""
    try:
        whole = os.path.join(work, 'video')
        with open(whole, 'wb') as f:
            fetch_into(job['video'], f)
        out = os.path.join(work, 'cover.jpg')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(max(0.0, float(job.get('at') or 0)) + 0.3), '-i', whole, '-frames:v', '1',
                        '-vf', "scale='min(1080,iw)':-2", '-q:v', '3', out], check=True)
        with open(out, 'rb') as f:
            body = f.read()
        req = urllib.request.Request(job['out']['url'], data=body, method='PUT', headers={'content-type': 'image/jpeg', 'user-agent': 'curl/8.5.0', 'x-upsert': 'true'})
        urllib.request.urlopen(req, timeout=120).read()
        call('/bigvideo/done', {'kind': 'cover', 'id': job['id'], 'ok': True, 'path': job['out']['path']})
        print('cover', job['id'], 'ready')
    except Exception as problem:  # noqa: BLE001
        print('cover', job['id'], 'failed:', problem, file=sys.stderr)
        call('/bigvideo/done', {'kind': 'cover', 'id': job['id'], 'ok': False})


def main():
    for _ in range(10):
        jobs = call('/bigvideo/pending').get('jobs') or []
        if not jobs:
            return
        for job in jobs:
            with tempfile.TemporaryDirectory() as work:
                if job.get('kind') == 'cover':
                    cover(job, work)
                    continue
                try:
                    length = shrink(job, work)
                    call('/bigvideo/done', {'kind': job.get('kind', 'story'), 'id': job['id'], 'ok': True, 'path': job['out']['path'], 'duration': length})
                    print(job.get('kind'), job['id'], 'ready', round(length, 1), 's')
                except Exception as problem:  # noqa: BLE001
                    print(job.get('kind'), job['id'], 'failed:', problem, file=sys.stderr)
                    call('/bigvideo/done', {'kind': job.get('kind', 'story'), 'id': job['id'], 'ok': False})


if __name__ == '__main__':
    main()
