"""Hearing it before it's used: measures some songs, and makes a few clips at the app's level beside what they were.
What it makes leaves here sealed (only whoever asked can open it)."""
import importlib.util, os, subprocess, sys, tempfile, urllib.request

HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import sound_level as level
spec = importlib.util.spec_from_file_location('clips', os.path.join(HERE, 'video-shrink.py')); clips = importlib.util.module_from_spec(spec); spec.loader.exec_module(clips)


def main():
    os.makedirs('out', exist_ok=True)
    with tempfile.TemporaryDirectory() as work:
        for i, song in enumerate(os.environ.get('SONGS', '').split()):
            path = os.path.join(work, f's{i}.m4a')
            try:
                with open(path, 'wb') as f:
                    clips.fetch_into('https://zqahlelnmxknwunixknl.supabase.co/storage/v1/object/public/luka-media/' + song.removeprefix('/media/'), f)
                print('song', i, level.measure(path))
            except Exception as problem:  # noqa: BLE001
                print('song', i, type(problem).__name__)
        want = {int(x) for x in os.environ.get('CLIPS', '').split()}
        for job in clips.call('/bigvideo/pending').get('jobs') or []:
            if job.get('kind') != 'front' or job.get('of') != 'wave' or job['id'] not in want:
                continue
            whole, after = os.path.join(work, 'whole.mp4'), os.path.join(work, 'after.mp4')
            with open(whole, 'wb') as f:
                clips.fetch_into(job['video'], f)
            rate = subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name,bit_rate,sample_rate,channels', '-of', 'csv=p=0', whole], capture_output=True, text=True).stdout.strip()
            print('clip', job['id'], rate, 'was', level.measure(whole), end=' ')
            print('now', level.measure(after) if level.leveled(whole, after) else 'left')
            if os.path.exists(after):
                for name, path in (('was', whole), ('now', after)):
                    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, '-map', '0:v:0', '-map', '0:a:0', '-vf', 'scale=-2:854,format=yuv420p', '-r', '30', '-c:v', 'libx264', '-crf', '27', '-preset', 'fast', '-c:a', 'copy', f'out/{job["id"]}-{name}.mp4'], check=True)
                os.remove(after)


if __name__ == '__main__':
    main()
