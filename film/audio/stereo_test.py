"""A stereo test signal for Surround: the same kit as film 2, with every drum put somewhere
between left and right on purpose. 120 BPM, 18 bars (36 s).

  bars  1-2   kick in the middle, snare hard left, hats hard right
  bars  3-4   kick in the middle, snare hard right, hats hard left
  bars  5-6   kick left on 1 and right on 3, snare right on 2 and left on 4, hats in the middle
  bars  7-8   the whole kit in the left channel only
  bars  9-10  the whole kit in the right channel only
  bars 11-12  kit in the middle; a plucked arpeggio jumping left, right, left, right
  bars 13-14  kit in the middle; a wide shaker on the offbeat 16ths, a wide clap on the "and" of 2
              and of 4 and a bed of air under them: as loud on the left as on the right, but a
              different sound in each (two unrelated noises)
  bars 15-16  the whole kit glides from hard left to hard right
  bars 17-18  two players, one on each side and nothing in the middle: kick and snare hard left,
              hats and the arpeggio hard right

Output: test/stereo.wav (48 kHz stereo float32) + test/stereo_meta.json
(kick / snare / hat times and, per bar, where each drum sits: -1 left .. 1 right; `wide` marks the
bars with the shaker and the claps (`claps`: the 16ths they fall on), `glide` the bars where
everything moves, `split` the bars with nothing in the middle).
"""
import json, os, sys
import numpy as np
from scipy.io import wavfile
import synth as base
from synth import SR, BPM, BEAT, BAR, S16, make_hat, make_shaker, make_clap, pluck_note, sos_filt, noise
from synth2 import make_kick2, make_snare2

BARS = 18
N = int(round(BARS * BAR * SR))
out = np.zeros((2, N + SR * 2))

def add(sig, t, gain, pan):
    """pan -1 .. 1: hard left / right is one channel only; the middle is both alike"""
    i = int(round(t * SR)); n = min(len(sig), out.shape[1] - i)
    l = 1.0 if pan <= 0 else 1.0 - pan
    r = 1.0 if pan >= 0 else 1.0 + pan
    out[0, i:i + n] += sig[:n] * gain * l
    out[1, i:i + n] += sig[:n] * gain * r

def bar_t(bar, step=0): return (bar - 1) * BAR + step * S16

def add_wide(make, t, gain):
    """the same kind of sound in both channels, made twice: alike in level, unrelated in detail"""
    for ch in range(2):
        sig = make(); i = int(round(t * SR)); n = min(len(sig), out.shape[1] - i)
        out[ch, i:i + n] += sig[:n] * gain

kick, snare, hat = make_kick2(), make_snare2(), make_hat(0.017)
CLAPS = [6, 14]         # the 16ths the wide claps fall on, in the bars that have them
kicks, snares, hats, plan = [], [], [], []
for bar in range(1, BARS + 1):
    phase = (bar - 1) // 2
    # where the kick on 1, the kick on 3, the snare on 2, the snare on 4 and the hats sit
    k1, k3, s2, s4, h = [(0, 0, -1, -1, 1), (0, 0, 1, 1, -1), (-1, 1, 1, -1, 0), (-1, -1, -1, -1, -1), (1, 1, 1, 1, 1), (0, 0, 0, 0, 0), (0, 0, 0, 0, 0), (0, 0, 0, 0, 0), (-1, -1, -1, -1, 1)][phase]
    glide = phase == 7
    # the glide: everything is where the time puts it, hard left at the start of bar 15, hard right at the end of bar 16
    at = lambda step, pan: (2 * ((bar - 15) * 16 + step) / 31 - 1) if glide else pan
    plan.append({'bar': bar, 'kick1': k1, 'kick3': k3, 'snare2': s2, 'snare4': s4, 'hats': h, 'wide': phase == 6, 'claps': CLAPS if phase == 6 else [], 'glide': glide, 'split': phase == 8})
    add(kick, bar_t(bar, 0), 0.9, at(0, k1)); add(kick, bar_t(bar, 8), 0.9, at(8, k3))
    kicks += [bar_t(bar, 0), bar_t(bar, 8)]
    add(snare, bar_t(bar, 4), 0.55, at(4, s2)); add(snare, bar_t(bar, 12), 0.55, at(12, s4))
    snares += [bar_t(bar, 4), bar_t(bar, 12)]
    for s in range(0, 16, 2):
        add(hat, bar_t(bar, s), 0.2 * [0.6, 1.0, 0.75, 0.5][(s // 2) % 4], at(s, h))
        hats.append(bar_t(bar, s))
    if phase == 6:
        for s in range(1, 16, 2): add_wide(make_shaker, bar_t(bar, s), 0.3)
        n = int(BAR * SR)
        air = lambda: sos_filt(noise(n), 'band', [400, 1800], 2) * np.minimum(1, np.minimum(np.arange(n), n - np.arange(n)) / (0.05 * SR))
        add_wide(air, bar_t(bar), 0.035)
    if phase in (5, 8):
        # an arpeggio on the offbeat 16ths: jumping from one side to the other (bars 11-12), or all on the right (17-18)
        notes = [69, 72, 76, 81, 76, 72, 69, 64]
        for j, s in enumerate(range(1, 16, 2)):
            add(pluck_note(notes[j], 0.9, bright=1.0), bar_t(bar, s), 0.22, 1 if phase == 8 else -1 if j % 2 == 0 else 1)

# the wide claps (a clap comes as a left and a right already: two unrelated noises under one envelope),
# made last, so that every other sound is the noise it was without them
for bar in range(1, BARS + 1):
    if (bar - 1) // 2 == 6:
        for s in CLAPS:
            clap = make_clap(); i = int(round(bar_t(bar, s) * SR)); n = min(clap.shape[1], out.shape[1] - i)
            out[:, i:i + n] += clap[:, :n] * 0.5

x = out[:, :N]
x = x / np.max(np.abs(x)) * 10 ** (-3 / 20)
d = sys.argv[1] if len(sys.argv) > 1 else 'test'
os.makedirs(d, exist_ok=True)
wavfile.write(os.path.join(d, 'stereo.wav'), SR, x.T.astype(np.float32))
r = lambda v: [round(t, 4) for t in sorted(v)]
json.dump({'sr': SR, 'bpm': BPM, 'bars': BARS, 'bar': BAR, 'beat': BEAT, 'kicks': r(kicks), 'snares': r(snares), 'hats': r(hats), 'plan': plan},
          open(os.path.join(d, 'stereo_meta.json'), 'w'))
print('stereo test: %d bars, %.1f s, peak %.1f dBFS' % (BARS, N / SR, 20 * np.log10(np.max(np.abs(x)))))
