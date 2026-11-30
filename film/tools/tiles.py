#!/usr/bin/env python3
"""Film 2: render the nine tiles of "one beat, nine moves" (shots tile_<MODE> in stage/shots2/live.js) and cut
them into the PNG frames the `live` shot shows: out/tiles/<MODE>/0000.png ... (528 x 297, a tile's size at 1080p).
   tiles.py [--par 3] [--force] [MODE ...]"""
import subprocess, os, sys, time, concurrent.futures as cf
F = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(F, 'out/tiles'); os.makedirs(OUT, exist_ok=True)
MODES = ['SMOKE', 'INK', 'RAINBOW', 'AQUA', 'BLINK', 'VORTEX', 'KALEIDO', 'COMET', 'PULSE']
FRAMES = 264
args = sys.argv[1:]
par = int(args[args.index('--par') + 1]) if '--par' in args else 3
force = '--force' in args
only = [a for a in args if a in MODES] or MODES

def run(mode):
    d = os.path.join(OUT, mode); mkv = os.path.join(OUT, mode + '.mkv')
    if not force and os.path.isdir(d) and len([f for f in os.listdir(d) if f.endswith('.png')]) == FRAMES: return (mode, 'skip', 0)
    t0 = time.time()
    r = subprocess.run(['node', os.path.join(F, 'tools/render.js'), 'tile_' + mode, '--video', mkv], capture_output=True, text=True,
                       env=dict(os.environ, SWIRL_SCALE='1'))
    if r.returncode != 0: return (mode, 'FAIL ' + (r.stdout[-400:] + r.stderr[-400:]), time.time() - t0)
    os.makedirs(d, exist_ok=True)
    for f in os.listdir(d): os.remove(os.path.join(d, f))
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', mkv, '-vf', 'scale=528:297:flags=lanczos', '-start_number', '0', os.path.join(d, '%04d.png')], check=True)
    n = len([f for f in os.listdir(d) if f.endswith('.png')])
    return (mode, 'ok' if n == FRAMES else f'FAIL {n} frames', time.time() - t0)

t0 = time.time()
with cf.ThreadPoolExecutor(max_workers=par) as ex:
    for mode, st, dt in ex.map(run, only):
        print(f'[{time.time() - t0:6.0f}s] {mode:8s} {st[:300]}  {dt:5.0f}s', flush=True)
