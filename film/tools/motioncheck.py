#!/usr/bin/env python3
"""motioncheck.py <video> [--film 2|3]: frame-to-frame difference analysis — finds frozen frames and unexpected single-frame jumps."""
import sys, subprocess, numpy as np
W, H = 320, 180
r = subprocess.run(['ffmpeg', '-v', 'error', '-i', sys.argv[1], '-vf', f'scale={W}:{H}:flags=area,format=gray', '-f', 'rawvideo', '-'], capture_output=True)
a = np.frombuffer(r.stdout, np.uint8).reshape(-1, H, W).astype(np.int16)
n = len(a); d = np.abs(a[1:] - a[:-1]).mean(axis=(1, 2))          # d[i] = diff between frame i and i+1
print('frames', n, 'median diff', round(float(np.median(d)), 3))
CUTS = set()
for s, lens in [(1440, [120, 120, 120, 120, 60, 60, 120, 120, 120]), (2400, [240] * 4), (3360, [600] + [60] * 6), (4320, [480]), (4800, [120, 120, 120, 60, 60]), (5280, [480])]:
    f = s
    for L in lens: CUTS.add(f); f += L
CUTS |= {960}
FILT = {3360 + x for x in [60, 120, 180, 240, 300, 360, 420, 480, 510, 540, 570]}
known = CUTS | FILT | {716 + 0, 1080, 2460, 2760}
if '--film' in sys.argv and sys.argv[sys.argv.index('--film') + 1] == '2':
    # film 2: the cuts of the tour (every two bars from bar 7), the grid, the end card; and the moments the
    # picture is meant to change at once: the tiles fall away, the clicks, random and autoplay switching
    CUTS = set(range(720, 2641, 240)) | {5040}
    known = CUTS | {2880, 3118, 3119, 3120, 3121, 3571, 3572, 3600, 3601, 3602, 3603, 3604, 4529, 4530, 4531, 4532, 4078, 4079, 4080, 4081, 4560, 4561, 4562, 4800, 4801, 4802, 3840, 3841, 3842}
if '--film' in sys.argv and sys.argv[sys.argv.index('--film') + 1] == '3':
    # film 3 (a bar is 144 frames): the shots begin under a sheet, so their cuts show nothing; the picture is meant to
    # change at once where a material or a filter is clicked (step 4), where autoplay changes the scene, and on
    # the flash into the finale
    B = lambda bar: (bar - 1) * 144
    hits = [B(24) + f for f in [72, 144, 252] + [288 + 36 * k for k in range(8)] + [576, 612]] + [B(31) + 144, B(31) + 672, B(36), B(36) + 144, B(36) + 286]
    hits += [B(15) + 144 * j for j in range(1, 8)]                 # step 3: a click on a mode (Aqua brings its glow, Blink its pond, at once)
    known = {h + k for h in hits for k in range(0, 4)}
    known |= set(range(B(24) + 722, B(24) + 732))                  # the tooltip comes up
    known |= set(range(B(24) + 856, B(24) + 896))                  # the panel scrolls to its end
    known |= set(range(B(31) + 716, B(31) + 721))                  # the flash
    known |= set(range(B(11) + 90, B(11) + 95))                    # step 2: Smoke answers a kick with a burst of plumes
# frozen: consecutive frames identical while the picture is not black
bright = a.mean(axis=(1, 2))
frozen = [i + 1 for i in range(n - 1) if d[i] < 0.02 and bright[i] > 4]
def runs(xs):
    out = []; 
    for x in xs:
        if out and x == out[-1][1] + 1: out[-1][1] = x
        else: out.append([x, x])
    return out
print('frozen frame runs (first..last):', [(a_, b_) for a_, b_ in runs(frozen)][:40])
# jumps: diff much larger than both neighbours, not at a known cut
jumps = []
for i in range(2, n - 3):
    loc = np.median(np.r_[d[i - 6:i], d[i + 1:i + 7]]) if i > 6 and i < n - 8 else np.median(d)
    if d[i] > 6 and d[i] > 4 * (loc + 0.3) and (i + 1) not in known: jumps.append((i + 1, round(float(d[i]), 1), round(float(loc), 2)))
print('unexpected jumps (frame, diff, local median):', jumps)
print('diff at known cuts:', {c: round(float(d[c - 1]), 1) for c in sorted(known) if 0 < c < n})
