#!/usr/bin/env python3
"""Film 3: the small sounds of a manual being used (pointer clicks, keys, pages and sheets moving, the seal,
ink blots) over music3.wav. Writes audio/sfx3.wav and audio/mix3.wav (music + sfx, brought to about -14 LUFS
by a fixed gain). The frames are those of the shots in stage/shots3/ (100 BPM: a beat is 36 frames, a bar 144)."""
import numpy as np, os, subprocess
from scipy import signal
from scipy.io import wavfile
F = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR, FPS, BAR = 48000, 60, 144
N = SR * 96
rng = np.random.default_rng(11)
out = np.zeros((N, 2))
B = lambda bar: (bar - 1) * BAR                       # first frame of a bar (1-indexed)
COVER, NEED, START, MODES, SPEC, YOURS, AUTO, END = B(1), B(5), B(7), B(15), B(23), B(24), B(31), B(36)

def place(x, frame, pan=0.0, gain_db=0.0):
    """x: mono array; pan -1..1 (equal power)"""
    i = int(round(frame / FPS * SR)); n = min(len(x), N - i)
    if n <= 0: return
    g = 10 ** (gain_db / 20); a = (pan + 1) * np.pi / 4
    out[i:i + n, 0] += x[:n] * g * np.cos(a); out[i:i + n, 1] += x[:n] * g * np.sin(a)

def bp(x, lo, hi):
    sos = signal.butter(2, [lo, hi], btype='band', fs=SR, output='sos'); return signal.sosfilt(sos, x)

def tick(f0, dur, amp, lo=1800, hi=5200, body=0.007):
    n = int(SR * dur); t = np.arange(n) / SR
    noise = bp(rng.standard_normal(n + 200), lo, hi)[200:] * np.exp(-t / 0.0016)
    return amp * (0.55 * noise / (np.abs(noise).max() + 1e-9) + 0.45 * np.sin(2 * np.pi * f0 * t) * np.exp(-t / body))

def click():
    """a mouse click: press and release, each a tiny band-limited tick over a soft thump"""
    x = np.zeros(int(SR * 0.12))
    a = tick(210, 0.03, 1.0); x[:len(a)] += a
    b = tick(260, 0.03, 0.6); j = int(SR * 0.062); x[j:j + len(b)] += b
    return x

def key(pitch=1.0):
    """a key of a keyboard going down: duller and shorter than a click"""
    return tick(150 * pitch, 0.035, 1.0, 900, 3200, 0.009)

def whoosh(dur, f0=350, f1=2600, peak=0.62):
    """filtered noise with a rising (or falling) centre frequency and a bell envelope peaking at `peak`: paper moving"""
    n = int(SR * dur); t = np.arange(n) / n
    env = np.where(t < peak, np.abs(np.sin(0.5 * np.pi * t / peak)) ** 2.2, np.cos(0.5 * np.pi * (t - peak) / (1 - peak)) ** 2)
    noise = rng.standard_normal(n)
    centres = np.geomspace(min(f0, f1), max(f0, f1), 7); pos = np.log(f0) + (np.log(f1) - np.log(f0)) * t
    y = np.zeros(n)
    for c in centres: y += bp(noise, c / 1.5, c * 1.5) * np.exp(-0.5 * ((pos - np.log(c)) / 0.42) ** 2)
    y *= env
    return y / (np.abs(y).max() + 1e-9)

def thud():
    """the seal coming down on the page: a low thump and the slap of rubber on paper"""
    n = int(SR * 0.32); t = np.arange(n) / SR
    low = np.sin(2 * np.pi * (46 * t + 34 * 0.05 * (1 - np.exp(-t / 0.05)))) * np.exp(-t / 0.075)
    slap = bp(rng.standard_normal(n), 500, 2600) * np.exp(-t / 0.012)
    y = low + 0.35 * slap / (np.abs(slap).max() + 1e-9)
    return y / np.abs(y).max()

def pop(f0=420.0, f1=980.0, dur=0.075):
    """a drop of ink opening in paper: a small rising blip"""
    n = int(SR * dur); t = np.arange(n) / SR
    f = f0 * (f1 / f0) ** (t / dur)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.022) * np.minimum(1, t / 0.002)
    return y

CLICK = click()
def clicks(frames, pan=0.0, db=-25.0):
    for f in frames: place(CLICK, f, pan, db)
def typing(first, last, n, pan=0.0, db=-31.0):
    for k in range(n): place(key(0.85 + 0.3 * rng.random()), first + (last - first) * k / n, pan + 0.1 * (rng.random() - 0.5), db + 2 * (rng.random() - 0.5))

W = -31.0
# ---- cover
place(thud(), COVER + 432 - 1, 0.25, -17.0)                               # the seal
place(whoosh(0.66, 1500, 380, 0.45), COVER + 534, 0.0, W)                 # the next page slides up
# ---- you will need
for i in range(3): place(whoosh(0.5, 500, 1700, 0.5), NEED + 8 + 72 * i, -0.45 + 0.45 * i, W - 4)        # three circles drawn
place(whoosh(0.62, 600, 2600, 0.6), NEED + 250, 0.35, W + 1)              # the red sheet, from the right
# ---- steps 1 and 2
place(whoosh(0.56, 2400, 500, 0.3), START + 0, -0.3, W)                   # ... and off to the left
place(whoosh(0.72, 400, 1500, 0.6), START + 68, 0.3, W - 3)               # the window unrolls
typing(START + 86, START + 138, 17, 0.2)                                  # the address
place(key(0.7), START + 144, 0.2, -26.0)                                  # return
clicks([START + 252, START + 288], 0.25)                                  # Microphone, Allow
place(tick(520, 0.03, 1.0), START + 548, -0.6, -30.0); place(tick(660, 0.03, 1.0), START + 568, -0.6, -30.0)     # 1 rolls over to 2
for i in range(5): place(pop(380 + 60 * i, 760 + 110 * i, 0.06), START + 612 + 36 * i + 44, -0.25, -31.0)        # five cables plugged in
clicks([START + 864, START + 972], 0.1)                                   # Settings, + File
place(whoosh(0.74, 300, 2200, 0.72), START + 1108, 0.25, W + 1)           # the blue disc
# ---- step 3
place(whoosh(0.62, 2000, 420, 0.25), MODES + 0, 0.0, W)                   # the doors open
clicks([MODES + 144 * j for j in range(1, 8)], 0.45)                      # seven names
place(whoosh(0.5, 1600, 500, 0.4), MODES + 1120, 0.3, W - 2)              # the screen rolls up
for k, (c, r) in enumerate([(c, r) for r in range(3) for c in range(3)]): # nine blots
    place(pop(300 + 55 * k, 700 + 120 * k, 0.085), SPEC + 2 + (c + r) * 4, -0.1 + 0.4 * c, -29.0)
place(whoosh(0.42, 1500, 420, 0.3), SPEC + 114, 0.3, W - 3)               # ... and drawn back in
# ---- step 4
place(whoosh(0.6, 500, 1700, 0.55), YOURS + 8, -0.4, W - 1)               # the screen slides in from the left
clicks([YOURS + f for f in [72, 144, 252] + [288 + 36 * k for k in range(8)] + [576, 612, 648, 900]], -0.05)
for i in range(10): place(tick(300 + 26 * i, 0.03, 1.0, 1200, 4200), YOURS + 968 + i * 2.2 + 8, -0.8 + 0.17 * i, -30.0)      # ten slats shut
place(whoosh(0.7, 500, 2400, 0.75), YOURS + 964, 0.0, W + 1)
# ---- step 5
place(whoosh(0.62, 2200, 450, 0.25), AUTO + 0, 0.0, W)                    # ... and open
clicks([AUTO + 144, AUTO + 432, AUTO + 706], 0.5)                         # autoplay, surround, present
place(whoosh(0.68, 350, 2600, 0.8), AUTO + 680, 0.0, W + 2)               # the screen grows to the whole frame
# ---- finale and back cover
place(whoosh(0.56, 2200, 380, 0.3), END + 242, 0.3, W)                    # paper closes in
typing(END + 288 + 92, END + 288 + 134, 17, -0.4)                         # the address, once more
place(thud(), END + 432 - 1, 0.25, -17.0)                                 # the seal

peak = np.abs(out).max()
print('sfx peak dBFS', round(20 * np.log10(peak + 1e-12), 1))
wavfile.write(os.path.join(F, 'audio/sfx3.wav'), SR, out.astype(np.float32))

sr, music = wavfile.read(os.path.join(F, 'audio/music3.wav')); assert sr == SR
music = music.astype(np.float64) / (32768.0 if music.dtype == np.int16 else 1.0)
if len(music) < N: music = np.vstack([music, np.zeros((N - len(music), 2))])
music = music[:N]
GAIN_DB = float(os.environ.get('MIX_GAIN_DB', '-2.5'))
mix = (music + out) * 10 ** (GAIN_DB / 20)
print('mix peak dBFS', round(20 * np.log10(np.abs(mix).max()), 2))
wavfile.write(os.path.join(F, 'audio/mix3.wav'), SR, mix.astype(np.float32))
r = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', os.path.join(F, 'audio/mix3.wav'), '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True)
print(r.stderr[r.stderr.rfind('Summary:'):])
