"""Makes "Evening loop", the music of the example "Music through effects": python docs/music/evening_loop.py out.wav

Written for Circuit Lab from the rules of harmony alone, with no samples and nobody's melody: every sound is worked out here. 32 bars at 96 BPM (80 s),
in C major around ii-V-I-vi with ninths, made as a ring: what rings on past the end is heard at the start, so it repeats without a seam. The file has
a little more on both sides (LEAD), so that the player can turn round inside it, away from what an MP3 encoder does at a file's ends.
Something is heard in every octave from 40 Hz to 14 kHz, for the filters to work on; nothing is loud, sharp or sudden, so it can go on for long.
"""
import sys
import wave
from pathlib import Path

import numpy as np

SR, BPM, BARS, LEAD = 44100, 96, 32, 0.25
BEAT = 60 / BPM
BAR = 4 * BEAT
N = round(BARS * BAR * SR)
rng = np.random.default_rng(4711)
hz = lambda m: 440 * 2 ** ((m - 69) / 12)


def track():
    return np.zeros(N)


def put(t, at, x, gain=1.0):
    """Adds x at the time `at` (s), round the ring."""
    i = round(at * SR) % N
    k = min(len(x), N - i)
    t[i:i + k] += gain * x[:k]
    if k < len(x):
        t[:len(x) - k] += gain * x[k:]


def env(n, a, d, hold=None, r=0.05):
    """Attack a, then falling with the time constant d; let go after `hold`."""
    s = np.arange(n) / SR
    e = np.minimum(s / a, 1) * np.exp(-np.maximum(s - a, 0) / d)
    if hold is not None:
        e *= np.where(s < hold, 1, np.exp(-(s - hold) / r))
    return e * np.minimum((n - np.arange(n)) / (0.004 * SR), 1)


def band(x, lo=0, hi=0, order=2):
    """Filters round the ring (or a sound by itself, with silence behind it): Butterworth slopes, no phase shift."""
    n = len(x)
    f = np.fft.rfftfreq(n, 1 / SR)
    g = np.ones(len(f))
    if lo:
        g *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** (2 * order))
    if hi:
        g *= 1 / np.sqrt(1 + (f / hi) ** (2 * order))
    return np.fft.irfft(np.fft.rfft(x) * g, n)


def swing(step):
    """The time of a 16th in its bar, the second of each two a little late (56 %)."""
    return (step // 2) * BEAT / 2 + (step % 2) * BEAT / 4 * 1.12


# ---- harmony: (root of the bass, the chord above C3), a chord a bar ----
C = {
    'Dm9': (38, [53, 57, 60, 64]), 'G13': (43, [53, 57, 59, 64]), 'Cmaj9': (36, [52, 55, 59, 62]), 'Am9': (45, [55, 60, 64, 71]),
    'Fmaj9': (41, [52, 57, 60, 67]), 'Em7': (40, [50, 55, 59, 64]), 'Gsus': (43, [53, 57, 60, 62]), 'E7': (40, [50, 56, 59, 64]),
}
A = ['Dm9', 'G13', 'Cmaj9', 'Am9']
B = ['Fmaj9', 'Em7', 'Dm9', 'Gsus', 'Fmaj9', 'E7', 'Am9', 'G13']
song = A + A + A + A + B + A + A
at = lambda bar: C[song[bar]]


def keys():
    """Electric piano: two sines, one bending the other, softer and duller as it dies away."""
    t = track()
    for bar in range(BARS):
        root, ch = at(bar)
        hits = [(0, 1.0, 1.7), (7, 0.62, 0.55), (10, 0.75, 1.3)] if bar % 2 == 0 else [(0, 0.95, 2.0), (6, 0.6, 0.5), (11, 0.7, 1.1)]
        for step, v, ln in hits:
            for k, m in enumerate(ch):
                n = int((ln + 1.2) * SR)
                s = np.arange(n) / SR
                f = hz(m) * (1 + 0.0006 * rng.standard_normal())
                idx = 1.5 * v * np.exp(-s / 0.35) + 0.25
                x = np.sin(2 * np.pi * f * s + idx * np.sin(2 * np.pi * f * s)) + 0.10 * v * np.sin(2 * np.pi * 14 * f * s) * np.exp(-s / 0.06)
                put(t, bar * BAR + swing(step) + 0.006 * k + 0.003 * rng.random(), x * env(n, 0.004, 1.1, ln, 0.18), v * 0.24)
    return band(t, 170, 7000)


def pad():
    """Saw waves a little apart, dark, that breathe."""
    t = track()
    for bar in range(BARS):
        root, ch = at(bar)
        n = int((BAR + 0.9) * SR)
        s = np.arange(n) / SR
        e = np.minimum(s / 0.5, 1) * np.minimum(np.maximum(BAR + 0.9 - s, 0) / 0.8, 1)
        for m in ch:
            for dt in (-0.09, 0.0, 0.08):
                f = hz(m + dt)
                ph = rng.random()
                x = sum(np.sin(2 * np.pi * (f * h * s + ph * h)) / h ** 1.25 for h in range(1, 14) if f * h < 6000)
                put(t, bar * BAR - 0.12, x * e, 0.055)
    slow = np.arange(N) / N * 2 * np.pi
    dark, light = band(t, 230, 900), band(t, 230, 3800)
    m = 0.45 + 0.35 * np.sin(4 * slow - 1.2)
    return dark * (1 - m) + light * m


def bass():
    """A round bass: a sine for the floor, its overtones for small speakers."""
    t = track()
    for bar in range(BARS):
        root, ch = at(bar)
        nxt = at((bar + 1) % BARS)[0]
        line = [(0, root, 1.35, 1.0), (6, root + 12, 0.28, 0.7), (8, root + 7, 0.6, 0.85), (14, nxt + (2 if nxt < root else -2 if nxt > root else 7), 0.28, 0.65)]
        if bar % 4 == 3:
            line.insert(3, (11, root + 12, 0.25, 0.6))
        for step, m, ln, v in line:
            n = int((ln + 0.25) * SR)
            s = np.arange(n) / SR
            f = hz(m)
            x = np.sin(2 * np.pi * f * s) + 0.30 * np.sin(4 * np.pi * f * s) * np.exp(-s / 0.5) + 0.16 * np.sin(6 * np.pi * f * s) * np.exp(-s / 0.25) + 0.07 * np.sin(10 * np.pi * f * s) * np.exp(-s / 0.12)
            put(t, bar * BAR + swing(step), np.tanh(1.2 * x) * env(n, 0.008, 1.6, ln, 0.05), v * 0.5)
    return band(t, 32, 1400)


def pluck():
    """Sixteenths over the chord, up high, quiet: which of them are played comes from E(9,16), turned each bar."""
    t = track()
    for bar in range(BARS):
        root, ch = at(bar)
        notes = [m + 12 for m in ch] + [ch[0] + 24, ch[1] + 24, ch[2] + 24]
        for step in range(16):
            if (step * 9 + bar * 3) % 16 >= 9:
                continue
            m = notes[(step * 3 + bar * 2) % len(notes)]
            v = 0.55 + 0.35 * (step % 4 == 0) + 0.12 * rng.random()
            n = int(0.7 * SR)
            s = np.arange(n) / SR
            x = sum(np.sin(2 * np.pi * hz(m) * h * s) / h * np.exp(-s * h / 0.42) for h in (1, 2, 3, 4, 5, 6, 8) if hz(m) * h < 14000)
            put(t, bar * BAR + swing(step) + 0.004 * rng.random(), x * env(n, 0.002, 0.22), v * (0.105 if 8 <= bar < 24 else 0.085))
    return band(t, 420, 9500)


def lead():
    """A soft voice, half of the time: a motif, answered, taken a step on, and let go (chord notes on the strong beats)."""
    t = track()
    # (step in 16ths, note, length in 16ths)
    ph = {
        8: [(4, 76, 3), (7, 77, 1), (8, 76, 4), (14, 72, 2)], 9: [(0, 74, 6), (8, 71, 4)], 10: [(4, 79, 3), (7, 76, 1), (8, 74, 4), (14, 71, 2)], 11: [(0, 72, 8)],
        12: [(4, 76, 3), (7, 77, 1), (8, 81, 4), (14, 79, 2)], 13: [(0, 77, 5), (6, 76, 2), (8, 74, 4)], 14: [(2, 71, 2), (4, 74, 4), (10, 76, 6)], 15: [(4, 72, 3), (8, 71, 6)],
        16: [(0, 72, 4), (6, 76, 2), (8, 79, 6)], 17: [(0, 76, 3), (4, 74, 2), (6, 71, 6)], 18: [(0, 72, 4), (6, 77, 2), (8, 81, 6)], 19: [(0, 79, 4), (6, 77, 2), (8, 74, 6)],
        20: [(0, 76, 4), (6, 79, 2), (8, 84, 7)], 21: [(0, 83, 4), (6, 80, 2), (8, 76, 6)], 22: [(0, 76, 6), (8, 72, 3), (12, 71, 3)], 23: [(0, 71, 4), (6, 74, 8)],
        28: [(4, 76, 3), (7, 77, 1), (8, 76, 6)], 29: [(4, 74, 3), (8, 71, 6)], 30: [(4, 74, 3), (7, 76, 1), (8, 79, 6)], 31: [(0, 76, 4), (6, 72, 8)],
    }
    for bar, notes in ph.items():
        for step, m, ln in notes:
            d = ln * BEAT / 4 * 0.96
            n = int((d + 0.35) * SR)
            s = np.arange(n) / SR
            vib = 0.16 * np.clip((s - 0.25) / 0.4, 0, 1) * np.sin(2 * np.pi * 4.8 * s)
            p = 2 * np.pi * np.cumsum(hz(m + vib)) / SR
            x = np.sin(p) + 0.22 * np.sin(2 * p) + 0.16 * np.sin(3 * p) + 0.05 * np.sin(5 * p)
            put(t, bar * BAR + swing(step), x * env(n, 0.03, 2.5, d, 0.09), 0.17)
    return band(t, 300, 7000)


def kick():
    t = track()
    n = int(0.42 * SR)
    s = np.arange(n) / SR
    x = np.sin(2 * np.pi * (49 * s + 95 * 0.032 * (1 - np.exp(-s / 0.032)))) * np.exp(-s / 0.13) + 0.10 * np.sin(2 * np.pi * 1900 * s) * np.exp(-s / 0.004)
    for bar in range(BARS):
        for step, v in [(0, 1), (7, 0.55), (10, 0.85)] if bar % 2 == 0 else [(0, 1), (8, 0.75), (11, 0.6)]:
            put(t, bar * BAR + swing(step), x * env(n, 0.0015, 9), v * 0.62)
    return t


def snare():
    t = track()
    n = int(0.32 * SR)
    s = np.arange(n) / SR
    for bar in range(BARS):
        for step, v in [(4, 1), (12, 1)] + ([(15, 0.28)] if bar % 4 == 3 else []) + ([(9, 0.2)] if bar % 2 else []):
            air = band(np.concatenate([rng.standard_normal(n), np.zeros(n)]), 900, 7500)[:n] * np.exp(-s / 0.075)
            body = np.sin(2 * np.pi * 186 * s) * np.exp(-s / 0.05) + 0.5 * np.sin(2 * np.pi * 331 * s) * np.exp(-s / 0.03)
            put(t, bar * BAR + swing(step) + 0.008, (0.42 * air + 0.5 * body) * env(n, 0.002, 9), v * 0.34)
    return t


def tops():
    """Shaker, hats and a far cymbal: the top two octaves, soft."""
    t = track()
    def hiss(n, lo, hi):
        return band(np.concatenate([rng.standard_normal(n), np.zeros(n)]), lo, hi, 3)[:n]
    for bar in range(BARS):
        for step in range(16):
            n = int(0.12 * SR)
            s = np.arange(n) / SR
            v = (1.0 if step % 4 == 2 else 0.6 if step % 2 == 0 else 0.38) * (0.85 + 0.3 * rng.random())
            put(t, bar * BAR + swing(step) + 0.003 * rng.random(), hiss(n, 5200, 12500) * np.minimum(s / 0.012, 1) * np.exp(-s / 0.03), v * 0.075)
        for step in (2, 6, 10, 14):
            n = int((0.34 if step == 14 else 0.13) * SR)
            s = np.arange(n) / SR
            put(t, bar * BAR + swing(step), hiss(n, 6800, 14000) * np.exp(-s / (0.12 if step == 14 else 0.035)), 0.075 if 4 <= bar else 0.05)
        if bar % 8 == 0:
            n = int(2.6 * SR)
            s = np.arange(n) / SR
            put(t, bar * BAR, hiss(n, 3500, 13000) * np.exp(-s / 0.8), 0.07)
    return t


def room(x, length, dark, seed):
    """An echoing room, round the ring."""
    r = np.random.default_rng(seed)
    n = int(length * 1.6 * SR)
    s = np.arange(n) / SR
    h = np.zeros(N)
    h[int(0.018 * SR):int(0.018 * SR) + n] = r.standard_normal(n) * np.exp(-s * 6.9 / length)
    h = band(h, 260, dark)
    h /= np.sqrt(np.sum(h ** 2))
    return np.fft.irfft(np.fft.rfft(x) * np.fft.rfft(h), N)


PARTS = dict(kick=kick, snare=snare, tops=tops, bass=bass, keys=keys, pad=pad, pluck=pluck, lead=lead)
LEVEL = dict(kick=0.95, snare=2.2, tops=1.9, bass=0.66, keys=0.92, pad=1.1, pluck=2.7, lead=1.3)


def mix(parts):
    K, S, T, BA, KE, PA, PL, LE = (LEVEL[k] * parts[k] for k in PARTS)
    # everything that is held gives way to the drum a little
    f = np.exp(-np.arange(N) / (0.11 * SR))
    duck = np.fft.irfft(np.fft.rfft(np.abs(K)) * np.fft.rfft(f / f.sum()), N)
    duck = 1 - 0.42 * np.clip(duck / np.quantile(duck, 0.995), 0, 1)
    echo = 0.30 * np.roll(PL + 0.7 * LE, round(0.75 * BEAT * SR)) + 0.12 * np.roll(PL + 0.7 * LE, round(1.5 * BEAT * SR))
    wet = 0.26 * room(0.55 * KE + 0.7 * PA + 0.7 * PL + 0.9 * LE + echo, 2.4, 6500, 1) + 0.13 * room(S + 0.3 * T, 0.9, 8000, 2)
    x = band(K + S + T + duck * (BA + KE + PA + PL) + LE + 0.8 * echo + wet, 28, 15000)
    x = x + 0.4 * band(x, 2200, 0, 1)                                      # (a little more light on top)
    x = np.tanh(0.95 * x / np.quantile(np.abs(x), 0.9995))                  # (the few highest peaks rounded off)
    return 0.89 * x / np.max(np.abs(x))


if __name__ == '__main__':
    keep = Path(sys.argv[2]) if len(sys.argv) > 2 and sys.argv[2] != '-v' else None      # (the layers, kept for trying other levels)
    if keep and keep.exists():
        parts = dict(np.load(keep))
    else:
        parts = {k: f() for k, f in PARTS.items()}
        if keep:
            np.savez(keep, **parts)
    x = mix(parts)
    e = round(LEAD * SR)
    y = np.concatenate([x[-e:], x, x[:e]])
    with wave.open(sys.argv[1], 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((y * 32767).astype('<i2').tobytes())
    if '-v' in sys.argv:
        P = np.abs(np.fft.rfft(x)) ** 2
        f = np.fft.rfftfreq(N, 1 / SR)
        print('rms', round(20 * np.log10(np.sqrt(np.mean(x ** 2))), 1), 'dBFS, loop', N / SR, 's')
        for lo in (31.5, 63, 125, 250, 500, 1000, 2000, 4000, 8000):
            q = P[(f >= lo) & (f < 2 * lo)].sum()
            print(f'{lo:>6}-{2 * lo:<6} {10 * np.log10(q / P.sum()):6.1f} dB')
        sec = x[:N // (BARS // 8) * (BARS // 8)].reshape(BARS // 8, -1)
        print('8-bar loudness', [float(round(20 * np.log10(np.sqrt(np.mean(q ** 2))), 1)) for q in sec], ' seam', abs(x[0] - x[-1]).round(4), 'against usual', np.abs(np.diff(x)).mean().round(4))
        for k, v in parts.items():
            print(f'  {k:6} rms {20 * np.log10(np.sqrt(np.mean(v ** 2))):.1f}')
