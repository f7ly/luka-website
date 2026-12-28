"""How loud a clip or a song is, and bringing it to the app's one level: a quiet one up, a too loud one down, its peaks held
just under the top so nothing breaks. The pictures aren't touched."""
import re, subprocess

LEVEL = -12.0   # LUFS, how loud everything is heard
TOP = -1.0      # dBTP, the highest a peak may reach
MOST = 14.0     # dB, the most a quiet one is raised (more would raise its hiss)
NEAR = 1.0      # dB, close enough to be left alone


def measure(path):
    """(LUFS, peak in dBTP), or None when there's no sound or only silence."""
    said = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', path, '-map', '0:a:0', '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    tail = said[said.rfind('Summary:'):] if 'Summary:' in said else ''
    loud, peak = re.search(r'I:\s*(-?[\d.]+|-inf) LUFS', tail), re.search(r'Peak:\s*(-?[\d.]+|-inf) dBFS', tail)
    if not loud or not peak or 'inf' in loud.group(1) + peak.group(1) or float(loud.group(1)) < -55:
        return None
    return float(loud.group(1)), float(peak.group(1))


def gain_for(loud):
    return max(-20.0, min(MOST, LEVEL - loud))


def chain(gain):
    # Held at four times the rate, so the peaks between the samples are held too.
    return f'volume={gain:.2f}dB,aresample=192000,alimiter=limit={10 ** (TOP / 20):.4f}:attack=5:release=60:level=disabled,aresample=48000'


def leveled(path, out, video=True, bits='256k'):
    """Writes `path` at the app's level to `out`. False when it's near enough already, or has no sound."""
    now = measure(path)
    if not now or (abs(LEVEL - now[0]) <= NEAR and now[1] <= TOP + 1):
        return False
    kept = ['-map', '0:v:0', '-c:v', 'copy'] if video else ['-vn']
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', path, *kept, '-map', '0:a:0', '-af', chain(gain_for(now[0])), '-c:a', 'aac', '-b:a', bits, '-ac', '2', '-ar', '48000', '-movflags', '+faststart', out], check=True)
    return True
