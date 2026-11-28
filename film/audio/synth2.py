"""SWIRL film 2 ("跟着节拍") soundtrack — synthesised from scratch, with the instruments of synth.py.

120 BPM, 46 bars (92 s), A minor.  | Fmaj7 | Gadd9 | Am7 | Em7 |
The drums are built to be heard apart: in the first half the kick and the snare never land
together (a backbeat), so the app's rhythm analyser can tell them apart and every mode shows
both gestures; after the drop the groove turns four-on-the-floor house.

  bars  1-4   the kit comes in one drum at a time: kick, + snare, + hats, + fill
  bars  5-6   title — full backbeat, bass
  bars  7-24  nine modes, two bars each — backbeat with variations, lead from bar 15
  bars 25-26  breakdown — no drums, riser
  bars 27-34  drop: house (kick on every beat, claps on 2 and 4 on top of it)
  bars 35-42  autoplay — house; bar 40 breaks after beat 2, bar 41 drops again
  bars 43-46  outro

Output: music2.wav (48 kHz stereo float32) + music2_meta.json (kick / snare / clap / hat times).
"""
import json, sys, time
import numpy as np
from scipy import signal
from scipy.io import wavfile
import synth as base
from synth import (SR, BPM, BEAT, BAR, S16, mtof, CHORDS, chord_of, sos_filt, tv_lowpass, wt_osc, env_ar, noise,
                   make_kick, make_clap, make_hat, make_shaker, make_crash, make_boom, make_riser, make_downlifter,
                   bass_note, pluck_note, bell_note)

BARS = 46
N = int(round(BARS * BAR * SR))
rng = base.rng

def bar_t(bar, step=0): return (bar - 1) * BAR + step * S16
def in_(bar, *ranges): return any(a <= bar <= b for a, b in ranges)

BACKBEAT = lambda b: b <= 24
HOUSE    = lambda b: in_(b, (27, 43))
BASS_BB  = lambda b: in_(b, (5, 24))
BASS_H   = lambda b: in_(b, (27, 43))
LEAD     = lambda b: in_(b, (15, 24), (31, 38), (41, 42))

class Mix:
    def __init__(self): self.b = np.zeros((2, N + SR * 6))
    def add(self, sig, t, gain=1.0, pan=0.0):
        i = int(round(t * SR))
        if i < 0: sig = sig[..., -i:]; i = 0
        n = sig.shape[-1]
        if i >= self.b.shape[1]: return
        n = min(n, self.b.shape[1] - i)
        if sig.ndim == 1:
            a = (pan + 1) * np.pi / 4
            self.b[0, i:i + n] += sig[:n] * gain * np.cos(a) * 1.41421356
            self.b[1, i:i + n] += sig[:n] * gain * np.sin(a) * 1.41421356
        else:
            self.b[:, i:i + n] += sig[:, :n] * gain

def make_kick2():
    """film 1's kick with a softer beater: its click is a short low-mid knock instead of a bright
    burst of noise, so it does not sound (or analyse) like a snare"""
    n = int(0.5 * SR); t = np.arange(n) / SR
    ph = 2 * np.pi * (46.0 * t + 150.0 * 0.034 * (1 - np.exp(-t / 0.034)) + 60.0 * 0.007 * (1 - np.exp(-t / 0.007)))
    amp = np.exp(-t / 0.19) * (1 - np.exp(-t / 0.0015)) * np.clip(1 - (t - 0.38) / 0.12, 0, 1)
    body = np.tanh(2.0 * np.sin(ph) * amp) / np.tanh(2.0)
    knock = sos_filt(noise(n), 'band', [700, 1800]) * np.exp(-t / 0.0025) * 0.07
    return body + knock

def make_snare2():
    """a backbeat snare with a body and a wide, bright crack: broadband enough to be heard as a snare"""
    n = int(0.3 * SR); t = np.arange(n) / SR
    tone = np.sin(2 * np.pi * (190 * t + 70 * 0.018 * (1 - np.exp(-t / 0.018)))) * np.exp(-t / 0.055)
    ring = np.sin(2 * np.pi * 335 * t) * np.exp(-t / 0.035)                      # the shell's overtone
    thwack = sos_filt(noise(n), 'band', [350, 2200], 2) * np.exp(-t / 0.045)      # the head: what the mid range hears
    crack = sos_filt(noise(n), 'band', [900, 9500], 2) * np.exp(-t / 0.085)
    snap = sos_filt(noise(n), 'high', 5000, 2) * np.exp(-t / 0.02) * 0.6
    return 0.55 * tone + 0.4 * ring + 0.55 * thwack + 0.85 * crack + snap

def build():
    t0 = time.time()
    drums, bassb, padb, arpb, leadb, fxb = Mix(), Mix(), Mix(), Mix(), Mix(), Mix()
    rev_send, dly_send = Mix(), Mix()
    kick_times, snare_times, clap_times, hat_times = [], [], [], []

    kick, clap, snare = make_kick2(), make_clap(), make_snare2()
    chat, ohat, shaker = make_hat(0.017), make_hat(0.085, 6500.0), make_shaker()
    crash, boom = make_crash(), make_boom()

    def K(bar, s, g=0.9): drums.add(kick, bar_t(bar, s), g); kick_times.append(bar_t(bar, s))
    def SN(bar, s, g=0.42): drums.add(snare, bar_t(bar, s), g); rev_send.add(snare, bar_t(bar, s), g * 0.3); snare_times.append(bar_t(bar, s))
    def H(bar, s, g, open_=False):
        if open_: drums.add(ohat, bar_t(bar, s), g, pan=0.18)
        else: drums.add(chat, bar_t(bar, s) + (0.004 if s % 2 else 0.0), g, pan=0.22)
        hat_times.append(bar_t(bar, s))

    for bar in range(1, BARS + 1):
        if BACKBEAT(bar):
            # ---- kick: on 1 and 3; later bars add the "and" of 2, or a push before 4
            ks = [0, 8]
            if bar >= 5 and bar % 2 == 0: ks = [0, 6, 8]
            if bar >= 5 and bar % 4 == 3: ks = [0, 8, 11]
            if bar in (12, 20, 24): ks = [0, 8]
            for s in ks: K(bar, s, 0.92 if s in (0, 8) else 0.72)
            # ---- snare on 2 and 4, never on a kick
            if bar >= 2:
                for s in (4, 12): SN(bar, s, 0.62 if bar >= 5 else 0.5)
            # ---- hats: 8ths from bar 3, 16ths (ghosted) from bar 13
            if bar >= 3:
                for s in range(0, 16, 2):
                    # the hats that lead are the ones after 1 and after 3, clear of kick, snare and notes: a note
                    # under a loud hat sounds like a snare to the analyser, and the lead and the bass play on 6 and 14
                    H(bar, s, 0.2 * [0.6, 1.0, 0.75, 0.5][(s // 2) % 4] * (0.85 + 0.3 * rng.random()), open_=(bar >= 9 and s == 10))
                if bar >= 13:
                    for s in range(1, 16, 2): H(bar, s, 0.07 * (0.8 + 0.4 * rng.random()))
            if bar >= 9 and bar % 2 == 1:
                for s in range(16): drums.add(shaker, bar_t(bar, s) - 0.006, 0.08 * [0.5, 0.75, 0.6, 1.0][s % 4], pan=-0.35)
            # ---- fills into the next phrase
            if bar in (4, 12, 20):
                for s, v in [(13, 0.45), (14, 0.6), (15, 0.8)]: SN(bar, s, 0.34 * v / 0.8)
            if bar == 24:
                for s, v in [(10, 0.4), (11, 0.5), (13, 0.6), (14, 0.75), (15, 0.9)]: SN(bar, s, 0.36 * v)
        elif HOUSE(bar):
            if bar == 40:                                   # the break: two beats, then a snare roll
                for s in (0, 4): K(bar, s)
                for s in (4,): drums.add(clap, bar_t(bar, s), 0.38); clap_times.append(bar_t(bar, s))
                for k, s in enumerate(range(8, 16)): SN(bar, s, 0.18 + 0.035 * k)
                for s in (0, 2, 4, 6): H(bar, s, 0.16)
                continue
            for beat in range(4):
                if bar == 43 and beat == 3: continue        # air before the outro
                K(bar, beat * 4, 0.62 if bar == 27 else 0.9)
            for s in (4, 12):
                drums.add(clap, bar_t(bar, s), 0.38); rev_send.add(clap, bar_t(bar, s), 0.13); clap_times.append(bar_t(bar, s))
            for s in range(16):
                if s % 4 == 2: H(bar, s, 0.21 * (0.9 + 0.2 * rng.random()), open_=True)
                elif bar >= 29 and bar != 43: H(bar, s, 0.15 * [0.55, 0.28, 0.0, 0.3][s % 4] * (0.85 + 0.3 * rng.random()))
            if in_(bar, (31, 38), (41, 42)):
                for s in range(16): drums.add(shaker, bar_t(bar, s) - 0.006, 0.1 * [0.5, 0.75, 0.6, 1.0][s % 4], pan=-0.35)
            if bar in (34, 38):
                for s, v in [(12, 0.5), (13, 0.6), (14, 0.75), (15, 0.9)]: SN(bar, s, 0.26 * v)
        elif bar == 44:
            for s in (0, 8): K(bar, s, 0.8)
        elif bar == 45:
            K(bar, 0, 0.95)

        # ---- bass
        root = CHORDS[chord_of(bar)][1]
        if BASS_BB(bar):
            pat = [(0, 0, 1.0, 3.0), (3, 0, 0.7, 1.4), (6, 7, 0.75, 1.4), (8, 0, 0.95, 2.6), (11, 12, 0.6, 1.0), (14, 10, 0.7, 1.4)]
            for s, off, vel, ln in pat: bassb.add(bass_note(root + off, ln * S16, vel), bar_t(bar, s), 0.34)
        if BASS_H(bar):
            pat = [(2, 0, 1.0, 1.7), (6, 0, 0.9, 1.7), (7, 12, 0.55, 0.8), (10, 0, 1.0, 1.7), (13, 7, 0.6, 0.8), (14, 0, 0.9, 1.5)]
            if bar == 40: pat = pat[:2]
            elif bar % 4 == 0: pat = pat[:5] + [(14, 12, 0.8, 0.9), (15, 7, 0.7, 0.9)]
            for s, off, vel, ln in pat: bassb.add(bass_note(root + off, ln * S16, vel), bar_t(bar, s), 0.34)
        if in_(bar, (25, 26), (44, 46)):                   # sub drone in the breakdown and the outro
            n = int(BAR * SR); t = np.arange(n) / SR
            sub = (np.sin(2 * np.pi * mtof(root) * t) + 0.25 * np.sin(2 * np.pi * mtof(root + 12) * t)) * env_ar(n, 0.25, 0.3)
            bassb.add(sub, bar_t(bar), 0.26 if bar < 44 else 0.18)

    # ---- pad: raw detuned saws, one shared filter
    raw = np.zeros((2, N + SR * 2))
    for bar in range(1, BARS + 1):
        notes = CHORDS[chord_of(bar)][0]
        if bar >= 44: notes = CHORDS['F'][0] if bar < 46 else CHORDS['Am'][0]
        n = int((BAR + 0.9) * SR)
        e = env_ar(n, 0.35 if bar < 3 or in_(bar, (25, 26)) else 0.09, 0.9, hold=BAR - 0.05)
        i = int(bar_t(bar) * SR)
        for j, m in enumerate(notes + [notes[0] - 12]):
            for d, pan in ((-7.0, -0.8), (0.0, 0.0), (7.5, 0.8)):
                o = wt_osc(mtof(m) * 2 ** (d / 1200.0), n, rng.random()) * e * (0.6 if j == 4 else 1.0)
                a = (pan + 1) * np.pi / 4
                raw[0, i:i + n] += o * np.cos(a); raw[1, i:i + n] += o * np.sin(a)
    tt = np.arange(raw.shape[1]) / SR
    bars_f = tt / BAR + 1
    cut = np.interp(bars_f, [1, 5, 5.01, 15, 25, 27, 31, 35, 41, 44, 47],
                    [300, 1500, 1400, 2000, 560, 2400, 2300, 2500, 2700, 1400, 380])
    cut *= 1.0 + 0.22 * np.sin(2 * np.pi * tt / (BAR * 2.0))
    pad = tv_lowpass(raw, cut, order=4)
    def mod_delay(x, b0, depth, rate, ph):
        d = (b0 + depth * np.sin(2 * np.pi * rate * tt + ph)) * SR
        return np.interp(np.arange(len(x)) - d, np.arange(len(x)), x, left=0.0)
    pad = np.stack([0.7 * pad[0] + 0.5 * mod_delay(pad[1], 0.013, 0.004, 0.23, 0.0),
                    0.7 * pad[1] + 0.5 * mod_delay(pad[0], 0.017, 0.005, 0.31, 1.7)])
    pad *= np.interp(bars_f, [1, 2, 5, 7, 15, 25, 27, 31, 35, 41, 44, 46, 47], [0.0, 0.8, 1.0, 0.85, 0.95, 1.3, 1.05, 1.0, 0.95, 1.05, 1.2, 0.9, 0.0])
    pad = np.stack([sos_filt(pad[0], 'high', 170), sos_filt(pad[1], 'high', 170)])
    padb.b[:, :pad.shape[1]] += pad * 0.105
    rev_send.b[:, :pad.shape[1]] += pad * 0.105 * np.interp(bars_f, [1, 5, 25, 27, 31, 44, 47], [0.7, 0.3, 0.8, 0.45, 0.3, 0.7, 0.8])

    # ---- arp (pluck)
    ACC = {0, 3, 6, 8, 11, 14}
    for bar in range(5, 45):
        notes = CHORDS[chord_of(bar)][0]
        tones = [m + 12 for m in notes] + [notes[0] + 24, notes[1] + 24]
        seq = [0, 2, 4, 1, 3, 5, 2, 4, 0, 3, 5, 1, 4, 2, 5, 3]
        if in_(bar, (25, 26)): steps = [0, 3, 6, 8, 11, 14]
        elif bar <= 24 or bar == 44: steps = range(0, 16, 2)     # 8ths under the backbeat: the snare needs the room
        else: steps = range(16)
        level = np.interp(bar, [5, 7, 15, 24, 25, 27, 31, 35, 41, 44], [0.5, 0.6, 0.7, 0.7, 0.85, 0.9, 1.05, 0.9, 1.05, 0.5])
        bright = np.interp(bar, [5, 7, 15, 25, 27, 31, 35, 41, 44], [0.6, 0.75, 1.0, 0.7, 0.8, 1.1, 0.9, 1.15, 0.6])
        for s in steps:
            vel = (1.0 if s in ACC else 0.55) * (0.9 + 0.2 * rng.random())
            y = pluck_note(tones[seq[s]], vel, bright=bright)
            t = bar_t(bar, s); pan = 0.45 * (1 if (s % 2 == 0) else -1)
            arpb.add(y, t, 0.1 * level, pan=pan)
            dly_send.add(y, t, 0.1 * level * (0.75 if in_(bar, (25, 26)) else 0.42), pan=-pan)
            rev_send.add(y, t, 0.1 * level * (0.8 if in_(bar, (25, 26)) else 0.22))

    # ---- lead bell: the 4-bar motif of film 1, in its second half an octave up
    MOTIF = [
        [(0, 76, 3), (3, 74, 3), (6, 72, 2), (8, 69, 6), (14, 72, 2)],
        [(0, 74, 3), (3, 72, 3), (6, 69, 2), (8, 67, 8)],
        [(0, 72, 3), (3, 76, 3), (6, 79, 2), (8, 76, 6), (14, 74, 2)],
        [(0, 71, 3), (3, 74, 3), (6, 67, 2), (8, 64, 8)],
    ]
    for bar in range(1, BARS + 1):
        if not LEAD(bar): continue
        up = 12 if in_(bar, (35, 38), (41, 42)) else 0
        for s, m, ln in MOTIF[(bar - 1) % 4]:
            if (bar - 1) % 8 == 7 and s >= 8: m = 67 if m == 64 else m
            y = bell_note(m + up, ln * S16, 0.85 if up else 1.0)
            t = bar_t(bar, s)
            leadb.add(y, t, 0.12, pan=-0.1); dly_send.add(y, t, 0.06, pan=0.3); rev_send.add(y, t, 0.054)
    for bar, s, m in [(25, 4, 81), (25, 12, 76), (26, 6, 79), (26, 12, 84)]:      # bells answering in the breakdown
        y = bell_note(m, 6 * S16, 0.7)
        leadb.add(y, bar_t(bar, s), 0.10, pan=0.25); rev_send.add(y, bar_t(bar, s), 0.09); dly_send.add(y, bar_t(bar, s), 0.06, pan=-0.3)

    # ---- FX: impacts, risers, reverse cymbals
    for bar, g_boom, g_crash in [(5, 0.7, 0.30), (7, 0.0, 0.2), (27, 0.85, 0.34), (35, 0.0, 0.22), (41, 0.7, 0.32), (45, 0.9, 0.34)]:
        t = bar_t(bar)
        if g_boom: fxb.add(boom, t, g_boom * 0.5)
        fxb.add(crash, t, g_crash); rev_send.add(crash, t, g_crash * 0.5)
        if bar in (5, 27, 45): fxb.add(make_downlifter(), t + 0.02, 0.10)
    for start, dur, g in [(bar_t(4), BAR, 0.2), (bar_t(25), 2 * BAR, 0.25), (bar_t(34, 8), BEAT * 2, 0.13), (bar_t(40, 4), BEAT * 3, 0.2), (bar_t(24, 8), BEAT * 2, 0.12)]:
        fxb.add(make_riser(dur), start, g)
    rc = make_crash(0.5)[:, ::-1]
    rc = rc[:, -int(1.2 * SR):] * np.linspace(0, 1, int(1.2 * SR)) ** 2
    for bar in (5, 27, 41, 45): fxb.add(rc, bar_t(bar) - 1.2, 0.2)
    n_air = int(4 * BAR * SR)
    air = np.stack([sos_filt(noise(n_air), 'band', [1800, 9000], 2) for _ in range(2)])
    fxb.add(air * np.interp(np.arange(n_air) / SR, [0, 1.5, 6, 8], [0, 0.6, 1.0, 0.0]), 0.0, 0.012)
    fxb.add(air * np.interp(np.arange(n_air) / SR, [0, 1, 6, 8], [0.8, 0.6, 0.3, 0.0]), bar_t(44), 0.010)

    # ---- sidechain pump from the kick
    sc = np.ones(drums.b.shape[1])
    for kt in kick_times:
        i = int(kt * SR); n = int(0.45 * SR)
        e = 1.0 - 0.62 * np.exp(-np.arange(n) / SR / 0.11)
        e[:int(0.003 * SR)] = np.linspace(1.0, e[int(0.003 * SR)], int(0.003 * SR))
        sc[i:i + n] = np.minimum(sc[i:i + n], e)
    bassb.b *= 0.55 + 0.45 * sc; padb.b *= sc; arpb.b *= 0.75 + 0.25 * sc; rev_send.b *= 0.8 + 0.2 * sc

    # ---- ping-pong delay (dotted 8th) and reverb, as in film 1
    d = int(0.375 * SR); x = dly_send.b
    dly = np.zeros_like(x); g = 1.0
    for k in range(1, 7):
        g *= 0.52
        src = x if k % 2 == 1 else x[::-1]
        dly[:, k * d:] += src[:, :x.shape[1] - k * d] * g
    dly = np.stack([sos_filt(sos_filt(dly[c], 'high', 350), 'low', 5200) for c in range(2)])
    n_ir = int(3.0 * SR); ti = np.arange(n_ir) / SR
    ir = []
    for _ in range(2):
        lo = sos_filt(noise(n_ir), 'low', 900) * np.exp(-ti / 0.62)
        mid = sos_filt(noise(n_ir), 'band', [900, 4500]) * np.exp(-ti / 0.48)
        hi = sos_filt(noise(n_ir), 'high', 4500) * np.exp(-ti / 0.24)
        h = (lo * 1.1 + mid + hi * 0.8) * (1 - np.exp(-ti / 0.012))
        ir.append(np.concatenate([np.zeros(int(0.025 * SR)), h]))
    ir = np.stack(ir); ir /= np.sqrt(np.sum(ir ** 2, axis=1, keepdims=True))
    rin = rev_send.b + 0.35 * dly
    rev = np.stack([signal.fftconvolve(rin[c], ir[c])[:rin.shape[1]] for c in range(2)])
    rev = np.stack([sos_filt(rev[0], 'high', 220), sos_filt(rev[1], 'high', 220)])

    # ---- levels: every bus against its RMS in a full backbeat section (bars 15-22)
    stems = {'drums': drums.b, 'bass': bassb.b, 'pad': padb.b, 'arp': arpb.b, 'lead': leadb.b, 'delay': dly, 'reverb': rev}
    a, b = int(bar_t(15) * SR), int(bar_t(23) * SR)
    def rms_db(x): return 10 * np.log10(np.mean(x ** 2) + 1e-20)
    TARGET = {'drums': -16.5, 'bass': -20.5, 'pad': -24.0, 'arp': -22.5, 'lead': -23.5, 'delay': -31.0, 'reverb': -27.5}
    music = np.zeros((2, N))
    for name, x in stems.items():
        stems[name] = x[:, :N] * 10 ** ((TARGET[name] - rms_db(x[:, a:b])) / 20)
        music += stems[name]
    fx = fxb.b[:, :N]; stems['fx'] = fx * (0.30 / np.max(np.abs(fx))); music += stems['fx']

    # ---- master: as film 1
    music = np.stack([sos_filt(music[c], 'high', 27) for c in range(2)])
    music = music + 0.42 * np.stack([sos_filt(music[c], 'high', 4500, 1) for c in range(2)])
    music *= 10 ** (base.MASTER_GAIN_DB / 20)
    music = np.tanh(1.15 * music) / 1.15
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
    music *= np.clip(tt / 0.6, 0, 1) * np.clip((BARS * BAR - 0.15 - tt) / 3.6, 0, 1) ** 1.3
    print('built in %.1fs; limiter: max reduction %.1f dB' % (time.time() - t0, -20 * np.log10(gain.min())))
    return music, stems, (kick_times, snare_times, clap_times, hat_times)

if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else '.'
    music, stems, (kicks, snares, claps, hats) = build()
    wavfile.write(out + '/music2.wav', SR, music.T.astype(np.float32))
    r = lambda v: [round(x, 4) for x in sorted(v)]
    json.dump({'sr': SR, 'bpm': BPM, 'bars': BARS, 'bar': BAR, 'beat': BEAT, 'kicks': r(kicks), 'snares': r(snares), 'claps': r(claps), 'hats': r(hats)},
              open(out + '/music2_meta.json', 'w'))
    def db(x): return 20 * np.log10(max(x, 1e-9))
    print('peak %.2f dBFS  rms %.2f dBFS' % (db(np.max(np.abs(music))), db(np.sqrt(np.mean(music ** 2)))))
    for a, b, label in [(1, 4, 'kit'), (5, 6, 'title'), (7, 24, 'modes'), (25, 26, 'breakdown'), (27, 34, 'drop'), (35, 42, 'autoplay'), (43, 46, 'outro')]:
        seg = music[:, int((a - 1) * BAR * SR):int(b * BAR * SR)]
        print('  bars %2d-%2d %-10s rms %6.1f dB  peak %6.1f dB' % (a, b, label, db(np.sqrt(np.mean(seg ** 2))), db(np.max(np.abs(seg)))))
