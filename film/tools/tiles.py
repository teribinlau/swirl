#!/usr/bin/env python3
"""Film 2: render the nine tiles of "one beat, nine moves" (shots tile_<MODE> in stage/shots2/live.js) and cut
them into the PNG frames the `live` shot shows: out/tiles/<MODE>/0000.png ... (528 x 297, a tile's size at 1080p).
Film 3 (--film 3): the nine plates of its specimen sheet (shots f3_tile_<MODE> in stage/shots3/modes.js):
out/tiles3/<MODE>/0000.png ... (400 x 225).
   tiles.py [--film 3] [--par 3] [--force] [MODE ...]"""
import subprocess, os, sys, time, concurrent.futures as cf
F = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODES = ['SMOKE', 'INK', 'RAINBOW', 'AQUA', 'BLINK', 'VORTEX', 'KALEIDO', 'COMET', 'PULSE']
args = sys.argv[1:]
FILM3 = '--film' in args and args[args.index('--film') + 1] == '3'
OUT = os.path.join(F, 'out/tiles3' if FILM3 else 'out/tiles'); os.makedirs(OUT, exist_ok=True)
FRAMES, SHOT, SIZE = (144, 'f3_tile_', '400:225') if FILM3 else (264, 'tile_', '528:297')
par = int(args[args.index('--par') + 1]) if '--par' in args else 3
force = '--force' in args
only = [a for a in args if a in MODES] or MODES

def run(mode):
    d = os.path.join(OUT, mode); mkv = os.path.join(OUT, mode + '.mkv')
    if not force and os.path.isdir(d) and len([f for f in os.listdir(d) if f.endswith('.png')]) == FRAMES: return (mode, 'skip', 0)
    t0 = time.time()
    r = subprocess.run(['node', os.path.join(F, 'tools/render.js'), SHOT + mode, '--video', mkv], capture_output=True, text=True,
                       env=dict(os.environ, SWIRL_SCALE='1'))
    if r.returncode != 0: return (mode, 'FAIL ' + (r.stdout[-400:] + r.stderr[-400:]), time.time() - t0)
    os.makedirs(d, exist_ok=True)
    for f in os.listdir(d): os.remove(os.path.join(d, f))
    subprocess.run(['ffmpeg', '-y', '-loglevel', 'error', '-i', mkv, '-vf', f'scale={SIZE}:flags=lanczos', '-start_number', '0', os.path.join(d, '%04d.png')], check=True)
    n = len([f for f in os.listdir(d) if f.endswith('.png')])
    return (mode, 'ok' if n == FRAMES else f'FAIL {n} frames', time.time() - t0)

t0 = time.time()
with cf.ThreadPoolExecutor(max_workers=par) as ex:
    for mode, st, dt in ex.map(run, only):
        print(f'[{time.time() - t0:6.0f}s] {mode:8s} {st[:300]}  {dt:5.0f}s', flush=True)
