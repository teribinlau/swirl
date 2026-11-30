"""A stereo test signal for Surround: the same kit as film 2, with every drum put somewhere
between left and right on purpose. 120 BPM, 12 bars (24 s).

  bars  1-2   kick in the middle, snare hard left, hats hard right
  bars  3-4   kick in the middle, snare hard right, hats hard left
  bars  5-6   kick left on 1 and right on 3, snare right on 2 and left on 4, hats in the middle
  bars  7-8   the whole kit in the left channel only
  bars  9-10  the whole kit in the right channel only
  bars 11-12  kit in the middle; a plucked arpeggio jumping left, right, left, right

Output: test/stereo.wav (48 kHz stereo float32) + test/stereo_meta.json
(kick / snare / hat times and, per bar, where each drum sits: -1 left .. 1 right).
"""
import json, os, sys
import numpy as np
from scipy.io import wavfile
import synth as base
from synth import SR, BPM, BEAT, BAR, S16, make_hat, pluck_note
from synth2 import make_kick2, make_snare2

BARS = 12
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

kick, snare, hat = make_kick2(), make_snare2(), make_hat(0.017)
kicks, snares, hats, plan = [], [], [], []
for bar in range(1, BARS + 1):
    phase = (bar - 1) // 2
    # where the kick on 1, the kick on 3, the snare on 2, the snare on 4 and the hats sit
    k1, k3, s2, s4, h = [(0, 0, -1, -1, 1), (0, 0, 1, 1, -1), (-1, 1, 1, -1, 0), (-1, -1, -1, -1, -1), (1, 1, 1, 1, 1), (0, 0, 0, 0, 0)][phase]
    plan.append({'bar': bar, 'kick1': k1, 'kick3': k3, 'snare2': s2, 'snare4': s4, 'hats': h})
    add(kick, bar_t(bar, 0), 0.9, k1); add(kick, bar_t(bar, 8), 0.9, k3)
    kicks += [bar_t(bar, 0), bar_t(bar, 8)]
    add(snare, bar_t(bar, 4), 0.55, s2); add(snare, bar_t(bar, 12), 0.55, s4)
    snares += [bar_t(bar, 4), bar_t(bar, 12)]
    for s in range(0, 16, 2):
        add(hat, bar_t(bar, s), 0.2 * [0.6, 1.0, 0.75, 0.5][(s // 2) % 4], h)
        hats.append(bar_t(bar, s))
    if phase == 5:
        # an arpeggio on the offbeat 16ths, jumping from one side to the other
        notes = [69, 72, 76, 81, 76, 72, 69, 64]
        for j, s in enumerate(range(1, 16, 2)):
            add(pluck_note(notes[j], 0.9, bright=1.0), bar_t(bar, s), 0.22, -1 if j % 2 == 0 else 1)

x = out[:, :N]
x = x / np.max(np.abs(x)) * 10 ** (-3 / 20)
d = sys.argv[1] if len(sys.argv) > 1 else 'test'
os.makedirs(d, exist_ok=True)
wavfile.write(os.path.join(d, 'stereo.wav'), SR, x.T.astype(np.float32))
r = lambda v: [round(t, 4) for t in sorted(v)]
json.dump({'sr': SR, 'bpm': BPM, 'bars': BARS, 'bar': BAR, 'beat': BEAT, 'kicks': r(kicks), 'snares': r(snares), 'hats': r(hats), 'plan': plan},
          open(os.path.join(d, 'stereo_meta.json'), 'w'))
print('stereo test: %d bars, %.1f s, peak %.1f dBFS' % (BARS, N / SR, 20 * np.log10(np.max(np.abs(x)))))
