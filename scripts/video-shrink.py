"""Heavy story videos: joins the pieces the phone sent, keeps the chosen part (60 seconds at most),
and shrinks it to fit in one file (1080p on the short side's limit, up to 60 fps, about 44 MB)."""
import json, os, subprocess, sys, tempfile, time, urllib.request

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
    send(job['out']['url'], out)
    return length


def has_sound(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=index', '-of', 'csv=p=0', path], capture_output=True, text=True).stdout
    return bool(out.strip())


def is_hdr(path):
    out = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=color_transfer', '-of', 'csv=p=0', path], capture_output=True, text=True).stdout
    return out.strip().strip(',') in ('arib-std-b67', 'smpte2084')


# An iPhone's HDR beside ordinary video: brought to the same colours, or one of the two would look washed out.
PLAIN = 'zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p,'


def join_command(parts, width, height, back, out, video, fps):
    """One video out of several: each part whole inside the same shape, exactly as long as it was said to be."""
    k = min(1.0, 1080 / max(1, min(width, height)))
    w, h = (max(2, int(round(n * k / 2)) * 2) for n in (width, height))
    cmd, graph, names = ['ffmpeg', '-v', 'error', '-y'], [], ''
    for i, p in enumerate(parts):
        long = '%.6f' % p['seconds']
        cmd += ['-loop', '1', '-framerate', str(fps), '-t', long, '-i', p['path']] if p['kind'] == 'photo' else ['-ss', '%.3f' % p['from'], '-i', p['path']]
        graph.append(f"[{i}:v:0]fps={fps},{PLAIN if p.get('hdr') else ''}scale={w}:{h}:force_original_aspect_ratio=decrease:force_divisible_by=2:out_color_matrix=bt709:out_range=tv,pad={w}:{h}:(ow-iw)/2:(oh-ih)/2:color=0x{back},"
                     f"setsar=1,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv,tpad=stop_mode=clone:stop_duration=2,trim=duration={long},setpts=PTS-STARTPTS[v{i}]")
        if p['sound']:
            graph.append(f"[{i}:a:0]aresample=48000:async=1:first_pts=0,aformat=sample_fmts=fltp:channel_layouts=stereo,apad,atrim=duration={long},asetpts=PTS-STARTPTS[a{i}]")
        else:
            graph.append(f"anullsrc=r=48000:cl=stereo,aformat=sample_fmts=fltp,atrim=duration={long},asetpts=PTS-STARTPTS[a{i}]")
        names += f'[v{i}][a{i}]'
    graph.append(f'{names}concat=n={len(parts)}:v=1:a=1[v][a]')
    return cmd + ['-filter_complex', ';'.join(graph), '-map', '[v]', '-map', '[a]', '-r', str(fps), '-c:v', 'libx264', '-preset', 'medium', '-profile:v', 'high',
                  '-b:v', str(video), '-maxrate', str(int(video * 1.3)), '-bufsize', str(video * 2), '-g', str(fps),
                  '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart', out]


def join(job, work):
    """A wave made out of several videos and photos."""
    j, parts, fps = job['join'], [], 30
    for i, f in enumerate(j['files']):
        path = os.path.join(work, f'part{i}' + ('.jpg' if f['kind'] == 'photo' else ''))
        with open(path, 'wb') as whole:
            for url in f['parts']:
                fetch_into(url, whole)
        photo = f['kind'] == 'photo'
        if not photo and probe(path)[1] > 45:
            fps = 60
        parts.append({'path': path, 'kind': f['kind'], 'from': float(f.get('from') or 0), 'seconds': float(f['seconds']), 'sound': not photo and has_sound(path), 'hdr': not photo and is_hdr(path)})
    length = sum(p['seconds'] for p in parts)
    video = int(min(16_000_000, max(400_000, FIT * 8 / length - 128_000)) * 0.94)
    out = os.path.join(work, 'out.mp4')
    back = (j.get('back') or '#000000').lstrip('#')
    for attempt in range(3):
        subprocess.run(join_command(parts, j['width'], j['height'], back, out, video, fps), check=True)
        if os.path.getsize(out) <= FIT + 3 * 1024 * 1024:
            break
        video = int(video * 0.8)
    send(job['out']['url'], out)
    return length


def send(url, path):
    with open(path, 'rb') as f:
        body = f.read()
    req = urllib.request.Request(url, data=body, method='PUT', headers={'content-type': 'video/mp4', 'user-agent': 'curl/8.5.0', 'x-upsert': 'true'})
    urllib.request.urlopen(req, timeout=300).read()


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
        call('/bigvideo/done', {'kind': 'cover', 'of': job.get('of', ''), 'id': job['id'], 'ok': True, 'path': job['out']['path']})
        print('cover', job['id'], 'ready')
    except Exception as problem:  # noqa: BLE001
        print('cover', job['id'], 'failed:', problem, file=sys.stderr)
        call('/bigvideo/done', {'kind': 'cover', 'of': job.get('of', ''), 'id': job['id'], 'ok': False})


def index_first(path):
    """True when the file's index ('moov') comes before its pictures and sound ('mdat')."""
    with open(path, 'rb') as f:
        while True:
            head = f.read(8)
            if len(head) < 8:
                return True
            size, kind = int.from_bytes(head[:4], 'big'), head[4:]
            if kind == b'moov':
                return True
            if kind == b'mdat':
                return False
            skip = size - 8
            if size == 1:
                skip = int.from_bytes(f.read(8), 'big') - 16
            if size == 0 or skip < 0:
                return True
            f.seek(skip, 1)


def front(job, work):
    """The index moved to the front, nothing re-encoded, so the video starts with its first bytes."""
    ext = job.get('ext') if job.get('ext') in ('mp4', 'mov', 'm4v') else 'mp4'
    whole, out = os.path.join(work, 'whole.' + ext), os.path.join(work, 'out.' + ext)
    try:
        with open(whole, 'wb') as f:
            fetch_into(job['video'], f)
        if not index_first(whole):
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', whole, '-map', '0:v:0', '-map', '0:a?', '-c', 'copy', '-movflags', '+faststart', out], check=True)
            # Only when it came out whole.
            if abs(probe(out)[0] - probe(whole)[0]) < 0.5 and os.path.getsize(out) > os.path.getsize(whole) * 0.8:
                with open(out, 'rb') as f:
                    body = f.read()
                kind = 'video/quicktime' if ext == 'mov' else 'video/mp4'
                req = urllib.request.Request(job['out']['url'], data=body, method='PUT', headers={'content-type': kind, 'user-agent': 'curl/8.5.0', 'x-upsert': 'true', 'cache-control': 'max-age=31536000'})
                urllib.request.urlopen(req, timeout=300).read()
                print('front', job['of'], job['id'], 'moved')
    except Exception as problem:  # noqa: BLE001
        print('front', job['of'], job['id'], 'left as it is:', problem, file=sys.stderr)
    call('/bigvideo/done', {'kind': 'front', 'of': job['of'], 'id': job['id'], 'ok': True})


def main():
    for _ in range(10):
        jobs = call('/bigvideo/pending').get('jobs') or []
        if not jobs:
            return
        for job in jobs:
            with tempfile.TemporaryDirectory() as work:
                if job.get('kind') == 'front':
                    front(job, work)
                    continue
                if job.get('kind') == 'cover':
                    cover(job, work)
                    continue
                try:
                    try:
                        length = join(job, work) if job.get('join') else shrink(job, work)
                    except Exception as problem:  # noqa: BLE001
                        # (The network, most often: once more before it's given up.)
                        print(job.get('kind'), job['id'], 'again:', problem, file=sys.stderr)
                        time.sleep(5)
                        length = join(job, work) if job.get('join') else shrink(job, work)
                    call('/bigvideo/done', {'kind': job.get('kind', 'story'), 'id': job['id'], 'ok': True, 'path': job['out']['path'], 'duration': length})
                    print(job.get('kind'), job['id'], 'ready', round(length, 1), 's')
                except Exception as problem:  # noqa: BLE001
                    print(job.get('kind'), job['id'], 'failed:', problem, file=sys.stderr)
                    call('/bigvideo/done', {'kind': job.get('kind', 'story'), 'id': job['id'], 'ok': False})


if __name__ == '__main__':
    main()
