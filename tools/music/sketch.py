"""Plays the four sketches of chapter one's music into public/music/*.mp3.

    python3 tools/music/sketch.py [calm frost fight warm]

Needs numpy and ffmpeg. All four share one theme in D, so they blend into each
other. Each file rings out after its last bar; src/music.js starts the next
round at `loop` seconds, which this script prints, so the repeat has no gap.
"""
import subprocess
import sys
from pathlib import Path

import numpy as np

SR = 44100
OUT = Path(__file__).resolve().parents[2] / "public" / "music"
rng = np.random.default_rng(7)

# The theme as (beats, note); 0 is a rest. Sixteen bars of four beats.
THEME = [
    (1.5, 69), (.5, 71), (1, 69), (1, 66),  (2, 74), (.5, 73), (.5, 71), (1, 69),
    (1.5, 71), (.5, 69), (1, 67), (1, 71),  (3, 69), (1, 0),
    (1.5, 69), (.5, 71), (1, 74), (1, 76),  (2, 78), (1, 76), (1, 74),
    (1.5, 76), (.5, 74), (1, 71), (1, 73),  (3, 74), (1, 0),
    (1.5, 78), (.5, 76), (2, 74),           (1, 74), (1, 71), (2, 67),
    (1.5, 69), (.5, 74), (2, 78),           (3, 76), (1, 0),
    (1.5, 79), (.5, 78), (1, 76), (1, 74),  (1, 78), (1, 74), (2, 69),
    (1, 71), (1, 74), (1, 73), (1, 76),     (4, 74),
]
D, Bm, G, A, Fs, Em = (50, 57, 62, 66), (47, 54, 62, 66), (43, 55, 59, 62), (45, 57, 61, 64), (42, 57, 62, 66), (40, 55, 59, 64)
CHORDS = [D, Bm, G, A, D, G, A, D, Bm, G, Fs, A, G, Fs, Em, D]
Dm, Bb, Gm, F, C, Am = (38, 50, 57, 62, 65), (34, 46, 58, 62, 65), (31, 43, 58, 62, 67), (41, 53, 57, 60, 65), (36, 48, 55, 60, 64), (33, 45, 57, 61, 64)


def hz(note):
    return 440 * 2 ** ((note - 69) / 12)


class Track:
    def __init__(self, bpm, bars, tail=6):
        self.beat = 60 / bpm
        self.loop = bars * 4 * self.beat
        self.dry = np.zeros((2, int((self.loop + tail) * SR)))
        self.wet = np.zeros_like(self.dry)  # what goes into the hall

    def add(self, beat, sound, gain, pan=0.0, hall=0.4):
        # Nobody plays exactly on the beat.
        i = max(0, int((beat * self.beat + rng.normal(0, 0.006)) * SR))
        sound = sound[: self.dry.shape[1] - i]
        angle = (pan + 1) * np.pi / 4
        for ch, k in enumerate((np.cos(angle), np.sin(angle))):
            self.dry[ch, i : i + len(sound)] += sound * gain * k
            self.wet[ch, i : i + len(sound)] += sound * gain * k * hall


def spectrum_noise(n, low, high):
    f = np.fft.rfftfreq(n, 1 / SR)
    s = rng.normal(size=len(f)) + 1j * rng.normal(size=len(f))
    s *= np.exp(-((np.log2(np.maximum(f, 1)) - np.log2(np.sqrt(low * high))) ** 2) / (2 * (np.log2(high / low) / 2.5) ** 2))
    x = np.fft.irfft(s, n)
    return x / np.abs(x).max()


def envelope(n, attack, release):
    t = np.arange(n) / SR
    up = np.clip(t / attack, 0, 1)
    down = np.clip((n / SR - t) / release, 0, 1)
    return (np.sin(up * np.pi / 2) * np.sin(down * np.pi / 2)) ** 1.5


def strings(note, seconds, attack=0.7, release=1.2, bright=1.0, players=5):
    """A section: several slightly mistuned players with their own vibrato."""
    n = int((seconds + release) * SR)
    t = np.arange(n) / SR
    f = hz(note)
    out = np.zeros(n)
    for _ in range(players):
        rate, depth = rng.uniform(4.6, 5.8), rng.uniform(0.0015, 0.0035)
        vibrato = depth * np.sin(2 * np.pi * rate * t + rng.uniform(0, 6.28)) * np.clip(t / 0.8, 0, 1)
        phase = 2 * np.pi * np.cumsum(f * (1 + rng.normal(0, 0.0022) + vibrato)) / SR + rng.uniform(0, 6.28)
        for h in range(1, 13):
            if f * h > 9000:
                break
            body = 1 + 0.6 * np.exp(-((f * h - 480) / 220) ** 2) + 0.4 * np.exp(-((f * h - 1300) / 500) ** 2)
            out += np.sin(phase * h + h) * body / h * np.exp(-f * h / (1700 * bright))
    return out / players * envelope(n, attack, release)


def choir(note, seconds, attack=1.0, release=1.6):
    n = int((seconds + release) * SR)
    t = np.arange(n) / SR
    f = hz(note)
    out = np.zeros(n)
    for _ in range(5):
        wander = 0.004 * np.sin(2 * np.pi * rng.uniform(4.4, 5.6) * t + rng.uniform(0, 6.28))
        phase = 2 * np.pi * np.cumsum(f * (1 + rng.normal(0, 0.003) + wander)) / SR + rng.uniform(0, 6.28)
        for h in range(1, 16):
            x = f * h
            vowel = sum(k * np.exp(-((x - c) / w) ** 2) for c, w, k in ((620, 130, 1), (1050, 160, 0.55), (2700, 300, 0.12)))
            out += np.sin(phase * h) * (vowel + 0.12 / h)
    return out / 5 * envelope(n, attack, release)


def flute(note, seconds):
    n = int((seconds + 0.25) * SR)
    t = np.arange(n) / SR
    swell = np.clip((t - 0.25) / 0.5, 0, 1)
    phase = 2 * np.pi * np.cumsum(hz(note) * (1 + 0.005 * swell * np.sin(2 * np.pi * 5.1 * t))) / SR
    tone = np.sin(phase) + 0.32 * np.sin(2 * phase) + 0.14 * np.sin(3 * phase) + 0.04 * np.sin(4 * phase)
    breath = spectrum_noise(n, hz(note), hz(note) * 4) * (0.05 + 0.16 * np.exp(-t / 0.05))
    return (tone * (1 + 0.12 * swell * np.sin(2 * np.pi * 5.1 * t + 1)) + breath) * envelope(n, 0.07, 0.22)


def harp(note, ring=2.6, bright=1.0):
    n = int(ring * 1.6 * SR)
    t = np.arange(n) / SR
    f = hz(note)
    out = np.zeros(n)
    for h in range(1, 15):
        x = f * h * np.sqrt(1 + 0.0002 * h * h)
        if x > 10000:
            break
        pluck = np.sin(np.pi * h * 0.28) / h**1.15 * np.exp(-h / (9 * bright))
        out += pluck * np.sin(2 * np.pi * x * t) * np.exp(-t * (2.2 / ring + h * 0.55) * (f / 300) ** 0.35)
    return out * np.clip(t / 0.003, 0, 1) * np.clip((t[-1] - t) / 0.1, 0, 1)


def glass(note, ring=5.0):
    n = int(ring * SR)
    t = np.arange(n) / SR
    out = np.zeros(n)
    for ratio, k, decay in ((1, 1, 0.7), (2.76, 0.35, 1.5), (5.4, 0.16, 3), (8.93, 0.06, 5)):
        out += k * np.sin(2 * np.pi * hz(note) * ratio * t) * np.exp(-t * decay)
    out += 0.6 * np.sin(2 * np.pi * hz(note) * 1.003 * t) * np.exp(-t * 0.8)
    return out * np.clip(t / 0.006, 0, 1) * np.clip((ring - t) / 0.4, 0, 1)


def horn(note, seconds, power=1.0):
    n = int((seconds + 0.3) * SR)
    t = np.arange(n) / SR
    env = envelope(n, 0.09, 0.3)
    out = np.zeros(n)
    for _ in range(3):
        phase = 2 * np.pi * np.cumsum(hz(note) * (1 + rng.normal(0, 0.002) - 0.012 * np.exp(-t / 0.04))) / SR + rng.uniform(0, 6.28)
        for h in range(1, 13):
            # Brass gets brighter the harder it is blown.
            out += np.sin(phase * h) / h**0.7 * env ** (1 + h * 0.22) * np.exp(-hz(note) * h / (1500 * power))
    return out / 3


def drum(pitch=62, ring=0.9, skin=0.35):
    n = int(ring * 2.2 * SR)
    t = np.arange(n) / SR
    phase = 2 * np.pi * np.cumsum(pitch * (1 + 1.1 * np.exp(-t / 0.028))) / SR
    body = np.sin(phase) * np.exp(-t / (ring * 0.36)) + 0.4 * np.sin(1.59 * phase) * np.exp(-t / (ring * 0.17))
    hit = spectrum_noise(n, 180, 2600) * np.exp(-t / 0.035) * skin * 3
    return (body + hit) * np.clip((t[-1] - t) / 0.05, 0, 1)


def hall(wet, seconds, dark):
    """Convolves with decaying noise that loses its treble as it fades."""
    n = int(seconds * SR)
    t = np.arange(n) / SR
    size = wet.shape[1] + n
    out = np.zeros_like(wet)
    for ch in range(2):
        ir = sum(
            spectrum_noise(n, lo, hi) * np.exp(-t * 6.9 / (seconds * k)) * g
            for lo, hi, k, g in ((90, 500, 1.0, 1.0), (500, 2200, 0.85, 1.0), (2200, 8000, 0.5, 1 - dark))
        )
        ir *= np.clip(t / 0.018, 0, 1)
        ir /= np.sqrt((ir**2).sum())
        out[ch] = np.fft.irfft(np.fft.rfft(wet[ch], size) * np.fft.rfft(ir, size), size)[: wet.shape[1]]
    return out


def play_theme(track, instrument, gain, start=0, stretch=1.0, shift=0, minor=False, pan=0.0, hall=0.5, notes=THEME, legato=1.02):
    beat = start
    for length, note in notes:
        if note:
            if minor and note % 12 in (6, 11, 1):  # F sharp, B and C sharp sink into D minor
                note -= 1
            seconds = length * stretch * track.beat * legato
            track.add(beat, instrument(note + shift, seconds), gain * rng.uniform(0.92, 1.05), pan, hall)
        beat += length * stretch


def calm():
    """Golden autumn: harp and flute over soft strings."""
    t = Track(70, 32)
    for round_ in range(2):
        for bar, chord in enumerate(CHORDS):
            at = (round_ * 16 + bar) * 4
            tones = [chord[0], chord[1], chord[2], chord[3], chord[1] + 12, chord[3], chord[2], chord[1]]
            for i, note in enumerate(tones):
                t.add(at + i / 2, harp(note), 0.30 * (1.15 if i == 0 else rng.uniform(0.75, 1)), -0.35, 0.45)
            for note, pan in zip(chord, (0.0, -0.4, 0.4, 0.2)):
                t.add(at, strings(note, 4 * t.beat, 1.1, 1.6, 0.7), 0.050 if round_ == 0 else 0.066, pan, 0.7)
    play_theme(t, flute, 0.12, start=0, pan=0.15, hall=0.6)
    play_theme(t, lambda n, s: strings(n, s, 0.18, 0.4, 0.9, 4), 0.085, start=64, pan=-0.15, hall=0.6)
    play_theme(t, flute, 0.07, start=96, shift=12, pan=0.25, hall=0.8, notes=THEME[24:])
    return t, 2.6, 0.35


def frost():
    """The same theme, half as fast and freezing over: glass, wind, a low drone."""
    t = Track(56, 16)
    for start in range(0, 16, 4):
        chord = (Dm, Bb, Gm, Am)[start // 4]
        for note, pan in zip(chord[:4], (0, 0.3, -0.5, 0.5)):
            t.add(start * 4, strings(note, 16 * t.beat, 4, 4, 0.35), 0.055, pan, 0.8)
        t.add(start * 4 + 6, strings(chord[-1] + 24, 8 * t.beat, 3, 3, 0.8, 3), 0.012, -0.3, 1.0)
    for beat, note in ((0, 81), (3, 77), (8, 86), (11, 81), (16, 82), (22, 77), (27, 74), (32, 79), (35, 82), (41, 74), (48, 81), (50.5, 85), (56, 88), (59, 81)):
        t.add(beat, glass(note), 0.085, rng.uniform(-0.6, 0.6), 1.0)
        if rng.random() < 0.6:
            t.add(beat + 1.5, glass(note + 12, 3), 0.022, rng.uniform(-0.8, 0.8), 1.0)
    n = t.dry.shape[1]
    clock = np.arange(n) / SR
    for ch in range(2):
        gusts = (0.5 + 0.5 * np.sin(2 * np.pi * clock * 5 / t.loop + ch * 0.9)) ** 2 * (0.7 + 0.3 * np.sin(2 * np.pi * clock * 13 / t.loop + ch))
        t.dry[ch] += spectrum_noise(n, 280, 900) * gusts * 0.055 * np.clip(clock / 5, 0, 1) * np.clip((n / SR - clock) / 5, 0, 1)
    return t, 5.0, 0.15


def fight():
    """The golem: drums, driving low strings and the theme in minor on horns."""
    t = Track(126, 32)
    line = [Dm, Dm, Bb, C, Dm, Dm, Gm, Am, Bb, C, Dm, F, Gm, Bb, Am, Am] * 2
    accents = (1, .45, .45, .8, .45, .45, .8, .45)
    for bar, chord in enumerate(line):
        at = bar * 4
        full = bar >= 16
        for i, k in enumerate(accents):
            root = chord[1] + (12 if i in (3, 6) else 0)
            t.add(at + i / 2, strings(root, 0.12, 0.015, 0.14, 1.5, 4), 0.20 * k, -0.25, 0.25)
            t.add(at + i / 2, strings(root - 12, 0.12, 0.015, 0.16, 1.5, 3), 0.20 * k, 0.25, 0.25)
            if full:
                t.add(at + i / 2, strings(chord[-1] + 12, 0.09, 0.012, 0.12, 1.3, 3), 0.055 * k, 0.4, 0.4)
        for beat, k, pitch in ((0, 1, 52), (1.5, .55, 66), (2, .4, 84), (2.5, .7, 58), (3.5, .45, 84)):
            t.add(at + beat, drum(pitch), 0.34 * k, rng.uniform(-0.3, 0.3), 0.35)
        if bar % 8 == 7:
            for i in range(8):
                t.add(at + 2 + i / 4, drum(74 - i * 2, 0.6), 0.10 + 0.03 * i, (i % 2) - 0.5, 0.4)
        for note, pan in zip(chord[2:], (-0.4, 0, 0.4)):
            t.add(at, strings(note, 4 * t.beat, 0.12, 0.4, 0.9, 4), 0.040, pan, 0.5)
    # Horns call the theme's opening across the bars.
    call = [(3, 62), (1, 64), (4, 65), (3, 70), (1, 69), (4, 67), (3, 62), (1, 65), (4, 69), (3, 70), (1, 67), (4, 69),
            (3, 74), (1, 70), (4, 67), (3, 69), (1, 74), (4, 72), (3, 70), (1, 67), (4, 74), (4, 73), (4, 69)]
    play_theme(t, horn, 0.085, start=0, notes=call, shift=-12, hall=0.55)
    play_theme(t, horn, 0.085, start=64, notes=call, hall=0.55, pan=-0.2)
    play_theme(t, lambda n, s: choir(n, s, 0.25, 0.5), 0.07, start=64, notes=call, hall=0.7, pan=0.2)
    return t, 1.8, 0.3


def warm():
    """The crystal burns again: the theme for everyone, with choir and bells."""
    t = Track(74, 16)
    for bar, chord in enumerate(CHORDS):
        at = bar * 4
        for i, note in enumerate([chord[0], chord[1], chord[2], chord[3], chord[1] + 12, chord[2] + 12, chord[3], chord[2]]):
            t.add(at + i / 2, harp(note, bright=1.3), 0.25 * rng.uniform(0.8, 1.05), -0.35, 0.45)
        for note, pan in zip(chord, (0, -0.4, 0.4, 0.2)):
            t.add(at, strings(note, 4 * t.beat, 0.7, 1.4), 0.085, pan, 0.6)
            if note > 50:
                t.add(at, choir(note + (12 if note < 57 else 0), 4 * t.beat), 0.050, -pan, 0.8)
        t.add(at, strings(chord[0] - 12 if chord[0] > 45 else chord[0], 4 * t.beat, 0.5, 1.2), 0.07, 0, 0.4)
        if bar % 2 == 0:
            t.add(at, glass(chord[3] + 24, 3.5), 0.026, 0.5, 0.9)
        if bar in (0, 8, 12):
            t.add(at, drum(55, 1.4, 0.12), 0.22, 0, 0.6)
    play_theme(t, lambda n, s: strings(n, s, 0.14, 0.4, 1.1), 0.15, pan=-0.1, hall=0.55)
    play_theme(t, horn, 0.050, shift=-12, pan=0.25, hall=0.6)
    play_theme(t, flute, 0.045, shift=12, start=32, notes=THEME[24:], pan=0.3, hall=0.8)
    return t, 3.0, 0.3


LOUDNESS = {"calm": -21, "frost": -24, "fight": -17, "warm": -19}  # LUFS


def render(name):
    track, seconds, dark = {"calm": calm, "frost": frost, "fight": fight, "warm": warm}[name]()
    mix = track.dry + hall(track.wet, seconds, dark)
    n = mix.shape[1]
    mix *= np.clip((n - np.arange(n)) / (SR * 0.8), 0, 1)
    mix *= 0.5 / np.abs(mix).max()
    OUT.mkdir(parents=True, exist_ok=True)
    source = ["ffmpeg", "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "2", "-i", "-"]
    data = mix.T.astype("<f4").tobytes()
    # Measured first, then one plain gain, so soft passages stay soft.
    report = subprocess.run(["ffmpeg", "-hide_banner", *source[4:], "-af", "ebur128", "-f", "null", "-"], input=data, capture_output=True, check=True)
    measured = float(report.stderr.decode().rsplit("I:", 1)[1].split("LUFS")[0])
    chain = f"highpass=f=28,volume={LOUDNESS[name] - measured:.2f}dB,alimiter=limit=0.89:level=false"
    subprocess.run([*source, "-af", chain, "-b:a", "128k", str(OUT / f"{name}.mp3")], input=data, check=True)
    print(f"{name}: loop {track.loop:.3f}")


if __name__ == "__main__":
    for name in sys.argv[1:] or LOUDNESS:
        render(name)
