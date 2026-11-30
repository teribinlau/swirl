"""Soundtrack of the third film ("Instructions for Use"): 100 BPM, 40 bars, 96 s, stereo.

A warm, swung groove instead of the first two films' straight electronics: an electric piano comping
jazz chords (Dm9 - G13 - Cmaj9 - A7b9), a round bass, a tight kit with a backbeat, a vibraphone tune.
The app listens to it the way it would to a record, so the kit is kept legible for its rhythm
analyser: kick and snare never fall on the same step, hats are short, and the bass plays with the kick.

  bars  1- 4  cover      a drop falls (bar 1, beat 2), chords bloom, the kit sneaks in
  bars  5- 6  you need   rim clicks, bass
  bars  7-10  01 open    the full groove
  bars 11-14  02 sound   + the tune
  bars 15-23  03 modes   the fullest groove; bar 23 breaks down to kick and claps
  bars 24-30  04 yours   B section (Fmaj7 - Fm6 - Em7 - A7 - Dm7 - G7sus), pad, a build in bar 30
  bars 31-35  05 auto    full, tambourine; bars 34-35: congas answer each other left and right (Surround)
  bars 36-37  finale     everything
  bars 38-40  end card   the last chord rings out; a drop on bar 40

Output: <dir>/music3.wav (48 kHz stereo float32) + <dir>/music3_meta.json (hit times, section map).
"""
import json, sys, time
import numpy as np
from scipy import signal
from scipy.io import wavfile
import synth as base
from synth import (SR, mtof, sos_filt, tv_lowpass, env_ar, noise, Mix, rng,
                   make_hat, make_shaker, make_crash, make_boom, make_riser, make_downlifter, make_clap, bell_note)
from synth2 import make_kick2, make_snare2

BPM = 100.0
BEAT = 60.0 / BPM            # 0.6 s
BAR = 4 * BEAT               # 2.4 s
S16 = BEAT / 4               # 0.15 s
BARS = 40
N = int(round(BARS * BAR * SR))
assert N == base.N, 'the mix buffers of synth.py are sized for 96 s'
SWING = 0.022                # the off 16ths come this much late

def t16(bar, step):
    """time of a 16th: bar is 1-indexed, step 0..15; odd steps swing"""
    return (bar - 1) * BAR + step * S16 + (SWING if step % 2 else 0.0)

def section(bar):
    for name, a, b in SECTIONS:
        if a <= bar <= b: return name
SECTIONS = [('cover', 1, 4), ('need', 5, 6), ('open', 7, 10), ('sound', 11, 14), ('modes', 15, 23),
            ('yours', 24, 30), ('auto', 31, 35), ('finale', 36, 37), ('outro', 38, 40)]

# ----------------------------------------------------------------------------- harmony
# name: (bass note, rootless voicing)
CH = {
    'Dm9':   (38, [53, 57, 60, 64]),
    'G13':   (43, [53, 57, 59, 64]),
    'Cmaj9': (36, [52, 55, 59, 62]),
    'A7b9':  (45, [55, 58, 61, 64]),
    'Fmaj9': (41, [57, 60, 64, 67]),
    'Fm6':   (41, [56, 60, 62, 67]),
    'Em7':   (40, [55, 59, 62, 64]),
    'Dm7':   (38, [53, 57, 60, 65]),
    'G7sus': (43, [53, 57, 60, 62]),
    'C69':   (36, [52, 55, 57, 62]),
}
A_LOOP = ['Dm9', 'G13', 'Cmaj9', 'A7b9']
B_SEQ = ['Fmaj9', 'Fm6', 'Em7', 'A7b9', 'Dm7', 'G7sus', 'G13']        # bars 24-30
def chord(bar):
    if 24 <= bar <= 30: return B_SEQ[bar - 24]
    if bar >= 38: return 'C69'
    return A_LOOP[(bar - 1) % 4]

# ----------------------------------------------------------------------------- voices
def epiano(m, dur, vel=1.0):
    """an electric piano: a tine that barks when struck hard and mellows as it rings"""
    n = int((dur + 0.9) * SR); t = np.arange(n) / SR
    f0 = mtof(m)
    ph = 2 * np.pi * f0 * t
    idx = (0.9 + 1.6 * vel) * np.exp(-t / 0.22) + 0.25
    body = np.sin(ph + idx * np.sin(ph))
    tine = np.sin(14.0 * ph) * np.exp(-t / 0.045) * 0.09 * vel
    second = np.sin(2 * ph + 0.3) * np.exp(-t / 0.5) * 0.12
    amp = (1 - np.exp(-t / 0.004)) * np.exp(-t / (0.9 + 0.4 * (60 - m) / 24)) * np.clip(1 - (t - dur) / 0.35, 0, 1)
    return (body + tine + second) * amp * vel

def bass(m, dur, vel=1.0):
    """a round, plucked bass: mostly fundamental, a little growl when it starts"""
    n = int((dur + 0.12) * SR); t = np.arange(n) / SR
    f0 = mtof(m)
    ph = 2 * np.pi * f0 * t
    x = np.sin(ph + 0.55 * np.exp(-t / 0.09) * np.sin(2 * ph)) + 0.22 * np.sin(2 * ph) * np.exp(-t / 0.3) + 0.08 * np.sin(3 * ph) * np.exp(-t / 0.12)
    amp = (1 - np.exp(-t / 0.006)) * np.exp(-t / 0.75) * np.clip(1 - (t - dur) / 0.1, 0, 1)
    return np.tanh(1.5 * x * amp * vel) / 1.5

def vibe(m, dur, vel=1.0):
    """a vibraphone bar: a pure tone with a slow tremolo and a bright, short strike"""
    n = int((dur + 1.4) * SR); t = np.arange(n) / SR
    f0 = mtof(m)
    ph = 2 * np.pi * f0 * t
    trem = 1.0 - 0.28 * (0.5 - 0.5 * np.cos(2 * np.pi * 5.6 * t))
    x = np.sin(ph) + 0.28 * np.sin(4.0 * ph) * np.exp(-t / 0.18) + 0.1 * np.sin(10.0 * ph) * np.exp(-t / 0.03)
    amp = (1 - np.exp(-t / 0.002)) * np.exp(-t / 1.1) * np.clip(1 - (t - (dur + 1.1)) / 0.3, 0, 1)
    return x * amp * trem * vel

def rim():
    n = int(0.09 * SR); t = np.arange(n) / SR
    click = sos_filt(noise(n), 'band', [1500, 6000], 2) * np.exp(-t / 0.004)
    tone = np.sin(2 * np.pi * 820 * t) * np.exp(-t / 0.018) + 0.6 * np.sin(2 * np.pi * 1730 * t) * np.exp(-t / 0.012)
    return 0.8 * click + 0.7 * tone

def conga(f, decay=0.11):
    n = int(decay * 6 * SR); t = np.arange(n) / SR
    ph = 2 * np.pi * (f * t + 0.35 * f * 0.012 * (1 - np.exp(-t / 0.012)))
    slap = sos_filt(noise(n), 'band', [1800, 5200], 2) * np.exp(-t / 0.006) * 0.35
    return (np.sin(ph) + 0.3 * np.sin(2.01 * ph)) * np.exp(-t / decay) * (1 - np.exp(-t / 0.001)) + slap

def tamb():
    n = int(0.09 * SR); t = np.arange(n) / SR
    x = sos_filt(noise(n), 'high', 6500, 3)
    for f in (7300.0, 8900.0, 10400.0): x += 0.5 * np.sin(2 * np.pi * f * t + rng.uniform(0, 6.28))
    return x * np.exp(-t / 0.022) * (1 - np.exp(-t / 0.0008))

def drop(f_hi=1150.0, f_lo=380.0, dur=0.22):
    """a drop into water: a tone that falls fast, then a quiet higher echo of it"""
    n = int(dur * 3 * SR); t = np.arange(n) / SR
    f = f_lo + (f_hi - f_lo) * np.exp(-t / 0.028)
    x = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t / 0.07) * (1 - np.exp(-t / 0.0015))
    d = int(0.085 * SR)
    f2 = f_lo * 1.6 + (f_hi * 1.5 - f_lo * 1.6) * np.exp(-t / 0.02)
    y = np.sin(2 * np.pi * np.cumsum(f2) / SR) * np.exp(-t / 0.04) * (1 - np.exp(-t / 0.0015)) * 0.35
    x[d:] += y[:n - d]
    return x

def swell(dur, f_lo=500.0, f_hi=7000.0):
    """air rushing in: a reversed cymbal, more or less"""
    n = int(dur * SR); t = np.arange(n) / SR; u = t / dur
    out = []
    for _ in range(2):
        x = sos_filt(noise(n), 'high', 2500, 2)
        fc = f_lo * (f_hi / f_lo) ** u
        out.append(tv_lowpass(x, fc * 1.5, order=2) * u ** 2.6 * (1 - np.clip((u - 0.97) / 0.03, 0, 1)))
    return np.stack(out)

# ----------------------------------------------------------------------------- the piece
TUNE = {   # per bar of the A loop: (step, midi note, length in 16ths, velocity)
    0: [(0, 81, 3, 0.8), (3, 84, 3, 0.7), (6, 86, 2, 0.8), (8, 88, 4, 0.95), (12, 86, 2, 0.7), (14, 84, 2, 0.65)],
    1: [(0, 83, 6, 0.9), (6, 81, 2, 0.6), (8, 79, 4, 0.8), (12, 76, 3, 0.6)],
    2: [(0, 79, 3, 0.8), (3, 81, 3, 0.7), (6, 83, 2, 0.8), (8, 86, 4, 0.95), (12, 83, 2, 0.7), (14, 79, 2, 0.65)],
    3: [(0, 85, 6, 0.9), (6, 82, 2, 0.65), (8, 81, 4, 0.8), (14, 77, 1, 0.6), (15, 79, 1, 0.65)],
}
COMP = {   # electric piano rhythm: (step, length in 16ths, velocity)
    'a': [(0, 5, 0.85), (7, 2, 0.6), (10, 3, 0.75), (13, 2, 0.5)],
    'b': [(0, 3, 0.8), (3, 2, 0.5), (7, 2, 0.65), (10, 4, 0.75)],
    'held': [(0, 14, 0.7)],
    'stabs': [(0, 2, 0.9), (3, 2, 0.6), (6, 2, 0.75), (10, 2, 0.85), (13, 2, 0.6)],
}

def build():
    t0 = time.time()
    drums, bassb, keys, lead, padb, perc, fxb = Mix(), Mix(), Mix(), Mix(), Mix(), Mix(), Mix()
    rev_send, dly_send = Mix(), Mix()
    kicks, snares, hats = [], [], []

    kick, snare, clap = make_kick2(), make_snare2(), make_clap()
    chat, ohat, shaker, tambo, rimshot = make_hat(0.016), make_hat(0.075, 6500.0), make_shaker(), tamb(), rim()
    crash, boom = make_crash(), make_boom()
    conga_lo, conga_hi = conga(196.0), conga(294.0, 0.085)

    for bar in range(1, BARS + 1):
        sec = section(bar)
        # ------------------------------------------------------------ kit
        K, S, level = [], [], 0.9
        if sec == 'cover':
            if bar >= 2: K, level = [0, 10], 0.62 if bar == 2 else 0.74
        elif sec == 'need': K = [0, 7, 10]
        elif sec in ('open', 'sound'): K = [0, 10] if bar % 2 else [0, 7, 10]
        elif sec == 'modes': K = [0, 8, 10] if bar == 23 else ([0, 10] if bar % 2 else [0, 7, 10])
        elif sec == 'yours': K = [0, 6, 10] if bar < 30 else [0, 6]
        elif sec == 'auto': K = [0, 7, 10]
        elif sec == 'finale': K = [0, 7, 10] if bar == 36 else [0, 7, 10]
        elif sec == 'outro': K = [0] if bar == 38 else []
        for s in K:
            g = level * (0.8 if s == 7 else 1.0)
            drums.add(kick, t16(bar, s), g); kicks.append(t16(bar, s))
        if sec in ('open', 'sound', 'modes', 'yours', 'auto', 'finale') and bar != 23:
            S = [4, 12]
        for s in S:
            drums.add(snare, t16(bar, s), 0.5); rev_send.add(snare, t16(bar, s), 0.1); snares.append(t16(bar, s))
        if sec == 'finale' or bar == 23:                              # claps: with the snare in the finale, alone in the breakdown
            for s in (4, 12):
                drums.add(clap, t16(bar, s), 0.34 if bar == 23 else 0.2); rev_send.add(clap, t16(bar, s), 0.12)
                if bar == 23: snares.append(t16(bar, s))
        if sec == 'need' or (sec == 'cover' and bar >= 3):            # rim clicks stand in for the snare
            for s in (4, 12): drums.add(rimshot, t16(bar, s), 0.36 if sec == 'need' else 0.26, pan=-0.1); rev_send.add(rimshot, t16(bar, s), 0.08)
        if bar in (4, 18, 22, 35):                                    # a pick-up into the next bar
            for s, g in ((13, 0.2), (14, 0.32), (15, 0.42)):
                drums.add(snare, t16(bar, s), g); snares.append(t16(bar, s))
        if bar == 30:                                                 # the build: a roll that tightens
            for s in list(range(8, 12, 2)) + list(range(12, 16)):
                g = 0.2 + 0.3 * (s - 8) / 8
                drums.add(snare, t16(bar, s), g); snares.append(t16(bar, s))
        # hats: 8ths with soft swung 16ths between, an open one before the bar line now and then
        if (sec == 'cover' and bar >= 3) or sec not in ('cover', 'outro'):
            quiet = 0.55 if sec in ('cover', 'need') else 1.0
            for s in range(16):
                if s == 14 and sec in ('modes', 'auto', 'finale') and bar % 2 == 0:
                    drums.add(ohat, t16(bar, s), 0.17, pan=0.2); hats.append(t16(bar, s)); continue
                if s % 2 == 0:
                    vel = [0.8, 0.5, 0.65, 0.5][(s // 2) % 4]
                    drums.add(chat, t16(bar, s), 0.2 * vel * quiet * (0.9 + 0.2 * rng.random()), pan=0.22); hats.append(t16(bar, s))
                elif s % 4 == 3 and sec not in ('cover', 'need'):
                    drums.add(chat, t16(bar, s), 0.075 * (0.8 + 0.4 * rng.random()), pan=0.22)
        if sec in ('sound', 'yours'):
            for s in range(16): perc.add(shaker, t16(bar, s) - 0.006, 0.1 * [0.5, 0.75, 0.6, 1.0][s % 4], pan=-0.35)
        if sec in ('auto', 'finale'):
            for s in range(16): perc.add(tambo, t16(bar, s), 0.08 * [1.0, 0.45, 0.7, 0.45][s % 4], pan=-0.3)
        if bar in (34, 35):                                           # congas: a question on the left, the answer on the right
            for s, drum, pan, g in ((1, conga_hi, -0.92, 0.5), (2, conga_hi, -0.92, 0.42), (3, conga_lo, -0.92, 0.55),
                                    (6, conga_lo, 0.92, 0.55), (9, conga_hi, 0.92, 0.5), (11, conga_hi, 0.92, 0.42),
                                    (13, conga_lo, -0.92, 0.5), (14, conga_hi, 0.92, 0.5), (15, conga_lo, 0.92, 0.5)):
                perc.add(drum, t16(bar, s), g, pan=pan)

        # ------------------------------------------------------------ bass
        name = chord(bar); root, voicing = CH[name]
        nxt = CH[chord(bar + 1)][0] if bar < BARS else root
        if sec == 'cover':
            if bar >= 2: bassb.add(bass(root, 9 * S16, 0.7), t16(bar, 0), 0.8)
        elif sec == 'outro':
            if bar == 38: bassb.add(bass(root, 14 * S16, 0.9), t16(bar, 0), 1.0)
        else:
            approach = nxt - 1 if nxt >= root else nxt + 1               # a half step into the next root
            pat = [(0, root, 3.5, 1.0), (6, root, 1.2, 0.7), (7, root + 12, 1.0, 0.55), (10, root + 7, 2.5, 0.9), (14, root + (10 if name != 'Cmaj9' else 9), 1.0, 0.6), (15, approach, 1.0, 0.75)]
            if bar == 23: pat = [(0, root, 3.0, 1.0), (8, root, 1.5, 0.9), (10, root + 7, 2.0, 0.9)]
            if bar == 30: pat = [(0, root, 6.0, 1.0), (6, root, 2.0, 0.8)]
            if bar == 37: pat = pat[:4] + [(13, root + 7, 1.0, 0.8)]
            for s, m, ln, vel in pat:
                bassb.add(bass(m, ln * S16, vel), t16(bar, s), 1.0)

        # ------------------------------------------------------------ electric piano
        if sec == 'cover': rhythm = [(4, 26, 0.55)] if bar == 1 else (COMP['held'] if bar < 4 else COMP['a'])      # bar 1: it blooms as the drop lands
        elif sec == 'outro': rhythm = [(0, 30, 0.8)] if bar == 38 else []
        elif bar == 23: rhythm = [(0, 2, 0.8), (8, 2, 0.7)]
        elif bar == 30: rhythm = COMP['held']
        elif sec == 'finale': rhythm = COMP['stabs']
        else: rhythm = COMP['a'] if bar % 2 else COMP['b']
        for s, ln, vel in rhythm:
            for j, m in enumerate(voicing):
                v = vel * (0.85 + 0.3 * rng.random()) * (1.0 if j else 0.9)
                tt = t16(bar, s) + 0.006 * j                               # the hand rolls the chord a little
                # a slow pan across the stereo field: the instrument's tremolo
                pan = 0.55 * np.sin(2 * np.pi * 0.31 * tt + j * 0.9)
                x = epiano(m, ln * S16, v)
                keys.add(x, tt, 0.22, pan=pan); rev_send.add(x, tt, 0.035)
        if bar == 38:                                                      # the last chord, spelled out upwards
            for j, m in enumerate([60, 64, 67, 69, 74, 76, 79, 84]):
                x = epiano(m, 6 * S16, 0.6 - 0.03 * j)
                keys.add(x, t16(bar, 4) + j * S16 * 1.5, 0.2, pan=-0.5 + j * 0.14); rev_send.add(x, t16(bar, 4) + j * S16 * 1.5, 0.06)

        # ------------------------------------------------------------ the tune
        plays = sec in ('sound', 'auto', 'finale') or (sec == 'modes' and bar in (17, 18, 21, 22)) or (sec == 'open' and bar >= 9)
        if plays:
            for s, m, ln, vel in TUNE[(bar - 1) % 4]:
                up = 12 if sec == 'finale' else 0
                x = vibe(m + up, ln * S16, vel * (0.8 if sec == 'open' else 1.0))
                lead.add(x, t16(bar, s), 0.3); dly_send.add(x, t16(bar, s), 0.09); rev_send.add(x, t16(bar, s), 0.07)
        if sec == 'yours' and bar < 30:                                    # B section: two long notes a bar
            for s, m in ((0, voicing[3] + 12), (8, voicing[2] + 12)):
                x = vibe(m, 6 * S16, 0.7)
                lead.add(x, t16(bar, s), 0.24); dly_send.add(x, t16(bar, s), 0.1); rev_send.add(x, t16(bar, s), 0.08)

        # ------------------------------------------------------------ pad (B section and the end)
        if sec == 'yours' or bar == 38:
            n = int((BAR + 0.8) * SR) if bar != 38 else int(6.5 * SR)
            e = env_ar(n, 0.5, 0.8 if bar != 38 else 4.5)
            tt = np.arange(n) / SR
            for j, m in enumerate(voicing + [voicing[0] + 12]):
                f = mtof(m)
                x = sum(np.sin(2 * np.pi * f * (1 + d) * tt + ph) for d, ph in ((-0.0025, 0.3 * j), (0.0, 1.1 * j), (0.003, 2.0 * j)))
                x = x + 0.3 * signal.sawtooth(2 * np.pi * f * tt + j)
                x = sos_filt(x, 'low', 1800, 2) * e
                padb.add(x, (bar - 1) * BAR, 0.05, pan=-0.6 + 0.3 * j); rev_send.add(x, (bar - 1) * BAR, 0.01)

    # ---------------------------------------------------------------- one-offs
    d = drop()
    fxb.add(d, BEAT, 0.9); rev_send.add(d, BEAT, 0.5)                          # the drop that starts it (bar 1, beat 2)
    d2 = drop(900.0, 300.0)
    fxb.add(d2, (40 - 1) * BAR + BEAT, 0.8); rev_send.add(d2, (40 - 1) * BAR + BEAT, 0.5)         # and the one that ends it
    for bar, dur, g in ((5, 1.2, 0.35), (7, 1.8, 0.5), (11, 1.2, 0.35), (15, 2.2, 0.6), (24, 1.8, 0.45), (31, 2.4, 0.7), (36, 2.4, 0.75), (38, 1.2, 0.4)):
        fxb.add(swell(dur), (bar - 1) * BAR - dur, g)
    for bar, g in ((7, 0.3), (15, 0.42), (31, 0.42), (36, 0.5), (38, 0.3)):
        drums.add(crash, (bar - 1) * BAR, g * 0.5); rev_send.add(crash, (bar - 1) * BAR, g * 0.1)
    fxb.add(make_riser(2.2), (31 - 1) * BAR - 2.2, 0.5)
    fxb.add(boom, (36 - 1) * BAR, 0.5); fxb.add(boom, (38 - 1) * BAR, 0.4)
    fxb.add(make_downlifter(1.6), (38 - 1) * BAR, 0.25)

    # ---------------------------------------------------------------- the kick makes room for itself
    sc = np.ones(drums.b.shape[1])
    for kt in kicks:
        i = int(kt * SR); n = int(0.36 * SR)
        e = 1.0 - 0.5 * np.exp(-np.arange(n) / SR / 0.09)
        e[:int(0.003 * SR)] = np.linspace(1.0, e[int(0.003 * SR)], int(0.003 * SR))
        sc[i:i + n] = np.minimum(sc[i:i + n], e)
    bassb.b *= 0.7 + 0.3 * sc
    keys.b *= 0.82 + 0.18 * sc
    padb.b *= sc

    # ---------------------------------------------------------------- delay (dotted 8th, left then right) and a room
    dl = int(0.45 * SR); x = dly_send.b
    dly = np.zeros_like(x)
    g = 1.0
    for k in range(1, 6):
        g *= 0.48
        src = x if k % 2 == 1 else x[::-1]
        dly[:, k * dl:] += src[:, :x.shape[1] - k * dl] * g
    dly = np.stack([sos_filt(sos_filt(dly[c], 'high', 400), 'low', 4800) for c in range(2)])
    n_ir = int(2.4 * SR); ti = np.arange(n_ir) / SR
    ir = []
    for _ in range(2):
        lo = sos_filt(noise(n_ir), 'low', 900) * np.exp(-ti / 0.5)
        mid = sos_filt(noise(n_ir), 'band', [900, 4500]) * np.exp(-ti / 0.42)
        hi = sos_filt(noise(n_ir), 'high', 4500) * np.exp(-ti / 0.2)
        h = (lo + mid + hi * 0.7) * (1 - np.exp(-ti / 0.01))
        ir.append(np.concatenate([np.zeros(int(0.018 * SR)), h]))
    ir = np.stack(ir); ir /= np.sqrt(np.sum(ir ** 2, axis=1, keepdims=True))
    rin = rev_send.b + 0.3 * dly
    rev = np.stack([signal.fftconvolve(rin[c], ir[c])[:rin.shape[1]] for c in range(2)])
    rev = np.stack([sos_filt(rev[c], 'high', 240) for c in range(2)])

    # ---------------------------------------------------------------- mix by numbers, against the fullest stretch (bars 15-22)
    stems = {'drums': drums.b, 'bass': bassb.b, 'keys': keys.b, 'lead': lead.b, 'pad': padb.b, 'perc': perc.b, 'delay': dly, 'reverb': rev}
    def rms_db(x): return 10 * np.log10(np.mean(x ** 2) + 1e-20)
    REF = {'pad': (24, 30), 'perc': (31, 36)}                                 # buses that are silent in bars 15-22 are levelled where they play
    TARGET = {'drums': -17.5, 'bass': -19.5, 'keys': -21.0, 'lead': -23.0, 'pad': -27.0, 'perc': -25.0, 'delay': -32.0, 'reverb': -28.0}
    music = np.zeros((2, N)); gains = {}
    for name, x in stems.items():
        a, b = REF.get(name, (15, 23))
        seg = x[:, int((a - 1) * BAR * SR):int((b - 1) * BAR * SR)]
        gains[name] = 10 ** ((TARGET[name] - rms_db(seg)) / 20)
        stems[name] = x[:, :N] * gains[name]
        music += stems[name]
    fx = fxb.b[:, :N]
    stems['fx'] = fx * (0.3 / np.max(np.abs(fx)))
    music += stems['fx']

    # ---------------------------------------------------------------- master
    music = np.stack([sos_filt(music[c], 'high', 27) for c in range(2)])
    music = music + 0.3 * np.stack([sos_filt(music[c], 'high', 5000, 1) for c in range(2)])
    music *= 10 ** (1.0 / 20)
    music = np.tanh(1.1 * music) / 1.1
    from scipy.ndimage import maximum_filter1d, uniform_filter1d
    la = int(0.003 * SR)
    peak = maximum_filter1d(np.max(np.abs(music), axis=0), size=2 * la + 1)
    thr = 10 ** (-1.0 / 20)
    gain = np.minimum(1.0, thr / np.maximum(peak, 1e-9))
    rel = int(0.09 * SR)
    gain = -maximum_filter1d(-gain, size=rel, origin=-(rel // 2))
    gain = uniform_filter1d(gain, size=la * 2 + 1)
    gain = np.minimum(gain, thr / np.maximum(peak, 1e-9))
    music *= gain
    tt = np.arange(N) / SR
    music *= np.clip(tt / 0.05, 0, 1) * np.clip((BARS * BAR - 0.1 - tt) / 2.5, 0, 1) ** 1.2
    print('built in %.1fs; limiter: max reduction %.1f dB, active %.1f%% of the time' % (time.time() - t0, -20 * np.log10(gain.min()), 100 * np.mean(gain < 0.999)))
    return music, stems, (kicks, snares, hats)

if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else '.'
    music, stems, (kicks, snares, hats) = build()
    wavfile.write(out + '/music3.wav', SR, music.T.astype(np.float32))
    r = lambda v: [round(float(t), 4) for t in sorted(v)]
    json.dump({'sr': SR, 'bpm': BPM, 'bars': BARS, 'bar': BAR, 'beat': BEAT, 'kicks': r(kicks), 'snares': r(snares), 'claps': r(snares), 'hats': r(hats),
               'sections': [{'name': n, 'from': a, 'to': b} for n, a, b in SECTIONS]}, open(out + '/music3_meta.json', 'w'))
    def db(x): return 20 * np.log10(max(x, 1e-9))
    print('peak %.2f dBFS  rms %.2f dBFS' % (db(np.max(np.abs(music))), db(np.sqrt(np.mean(music ** 2)))))
    for name, s in stems.items():
        print('  %-7s peak %6.1f dB  rms %6.1f dB' % (name, db(np.max(np.abs(s))), db(np.sqrt(np.mean(s ** 2)))))
    for name, a, b in SECTIONS:
        seg = music[:, int((a - 1) * BAR * SR):int(b * BAR * SR)]
        print('  bars %2d-%2d %-8s rms %6.1f dB  peak %6.1f dB' % (a, b, name, db(np.sqrt(np.mean(seg ** 2))), db(np.max(np.abs(seg)))))
