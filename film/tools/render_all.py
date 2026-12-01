#!/usr/bin/env python3
"""Render every chunk of the film to lossless intermediates (out/shots/NN_<shot>_<from>.mkv), in parallel.
   render_all.py [--film 2|3] [--lang zh|en] [--paper white] [--par 3] [--only shotA,shotB:300] [--force shotA,shotB:300]
   --film 2: the second film (out/shots2/); its grid of nine tiles must be rendered first (tools/tiles.py)
   --film 3: the third film, in one language at a time (out/shots3_zh/, out/shots3_en/); its nine plates
             must be rendered first (tools/tiles.py --film 3). --paper white: its white edition
             (out/shots3_zh_white/, out/shots3_en_white/)
   Chunks whose file already has the right frame count are skipped unless forced; a chunk is named by its
   shot, or shot:first-frame when a shot is split (open, filt, panel)."""
import subprocess, os, sys, json, time, concurrent.futures as cf
F = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
args = sys.argv[1:]
FILM2 = '--film' in args and args[args.index('--film') + 1] == '2'
FILM3 = '--film' in args and args[args.index('--film') + 1] == '3'
LANG = args[args.index('--lang') + 1] if '--lang' in args else 'zh'
PAPER = args[args.index('--paper') + 1] if '--paper' in args else 'cream'
OUT = os.path.join(F, f'out/shots3_{LANG}' + ('' if PAPER == 'cream' else '_' + PAPER) if FILM3 else 'out/shots2' if FILM2 else 'out/shots'); os.makedirs(OUT, exist_ok=True)
JOBS = [('open', 0, 479), ('open', 480, 959), ('sources', 0, 479)]
JOBS += [(f'mode{i}', 0, n - 1) for i, n in zip(range(1, 10), [120, 120, 120, 120, 60, 60, 120, 120, 120])]
JOBS += [(f'mat{i}', 0, 239) for i in range(1, 5)]
JOBS += [('filt', 0, 299), ('filt', 300, 599)]
JOBS += [(f'combo{i}', 0, 59) for i in range(1, 7)]
JOBS += [('panel', 0, 239), ('panel', 240, 479)]
JOBS += [(f'pres{i}', 0, n - 1) for i, n in zip(range(1, 6), [120, 120, 120, 60, 60])]
JOBS += [('outro', 0, 479)]
assert sum(b - a + 1 for _, a, b in JOBS) == 5760
if FILM2:
    JOBS = [('o2', 0, 359), ('o2', 360, 719)] + [(f'tour{i}', 0, 239) for i in range(1, 9)]
    JOBS += [('live', a, a + 479) for a in range(0, 2400, 480)] + [('outro2', 0, 479)]
    assert sum(b - a + 1 for _, a, b in JOBS) == 5520
if FILM3:
    # (f3_yours shows a tooltip over frames 716-858: no chunk may begin there)
    # (a chunk that begins inside a shot replays the shot up to there first, so the shots are cut in two at most)
    CUTS = {'f3_cover': [0, 576], 'f3_need': [0, 288], 'f3_start': [0, 576, 1152], 'f3_modes': [0, 576, 1152],
            'f3_spec': [0, 144], 'f3_yours': [0, 504, 1008], 'f3_auto': [0, 360, 720], 'f3_end': [0, 360, 720]}
    JOBS = [(s, a, b - 1) for s, cuts in CUTS.items() for a, b in zip(cuts, cuts[1:])]
    assert sum(b - a + 1 for _, a, b in JOBS) == 5760
CFG = ['--cfg', json.dumps({'lang': LANG, 'paper': PAPER})] if FILM3 else []
par = int(args[args.index('--par') + 1]) if '--par' in args else 3
force = set(args[args.index('--force') + 1].split(',')) if '--force' in args else set()
only = set(args[args.index('--only') + 1].split(',')) if '--only' in args else None

def path(i): s, a, b = JOBS[i]; return os.path.join(OUT, f'{i:02d}_{s}_{a:04d}.mkv')
def nframes(p):
    if not os.path.exists(p): return -1
    r = subprocess.run(['ffprobe', '-v', 'error', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', p], capture_output=True, text=True)
    try: return int(r.stdout.strip())
    except ValueError: return -1
def run(i):
    s, a, b = JOBS[i]; p = path(i); want = b - a + 1
    if s not in force and f'{s}:{a}' not in force and nframes(p) == want: return (i, 'skip', 0, '')
    t0 = time.time()
    r = subprocess.run(['node', os.path.join(F, 'tools/render.js'), s, '--video', p, '--from', str(a), '--to', str(b)] + CFG, capture_output=True, text=True)
    ok = r.returncode == 0 and nframes(p) == want and 'pageerror' not in r.stdout
    return (i, 'ok' if ok else 'FAIL', time.time() - t0, (r.stdout[-600:] + r.stderr[-600:]) if not ok else r.stdout.strip().splitlines()[0][:200] if r.stdout.strip() else '')

todo = [i for i in range(len(JOBS)) if only is None or JOBS[i][0] in only or f'{JOBS[i][0]}:{JOBS[i][1]}' in only]
# longest first
todo.sort(key=lambda i: -(JOBS[i][2] - JOBS[i][1] + 1 + JOBS[i][1]))
t0 = time.time(); bad = 0
with cf.ThreadPoolExecutor(max_workers=par) as ex:
    for i, st, dt, msg in ex.map(run, todo):
        print(f'[{time.time() - t0:6.0f}s] {JOBS[i][0]:9s} {JOBS[i][1]:4d}-{JOBS[i][2]:4d} {st:5s} {dt:6.0f}s  {msg}', flush=True)
        bad += st == 'FAIL'
with open(os.path.join(OUT, 'list.txt'), 'w') as fh:
    for i in range(len(JOBS)): fh.write(f"file '{path(i)}'\n")
print('done, failures:', bad, 'total', round(time.time() - t0), 's')
sys.exit(1 if bad else 0)
