"""Render original day/night scores and ambience. Requires NumPy and imageio-ffmpeg."""

import subprocess
import tempfile
import wave
from pathlib import Path

import imageio_ffmpeg
import numpy as np


RATE = 44100
BEAT = .9
BEATS = 64
LENGTH = round(RATE * BEAT * BEATS)
DEST = Path(__file__).resolve().parents[1] / "public" / "assets" / "audio"
HARMONY = [
    (48, 55, 59, 64), (45, 52, 55, 60), (41, 53, 57, 64), (43, 55, 57, 62),
    (48, 55, 59, 64), (40, 52, 57, 60), (41, 53, 57, 64), (43, 53, 59, 62),
    (45, 52, 55, 60), (40, 52, 55, 62), (41, 53, 60, 64), (48, 55, 57, 64),
    (38, 53, 57, 60), (43, 55, 59, 64), (41, 53, 57, 62), (43, 53, 55, 62),
]
MELODY = [
    (0, 72), (.75, 76), (1.5, 79), (2.75, 76), (4.25, 74), (5.25, 72), (6.5, 69),
    (8, 72), (8.75, 77), (9.5, 81), (10.75, 79), (12.5, 74), (14.25, 67),
    (16, 72), (16.75, 76), (17.5, 79), (18.75, 84), (20.25, 83), (21.25, 79), (22.5, 76),
    (24, 77), (25.5, 76), (27, 72), (28.5, 71), (30.25, 74),
    (32, 72), (32.75, 76), (34.25, 81), (36, 79), (37.25, 76), (38.5, 74),
    (40, 72), (41.25, 77), (42.5, 81), (44, 84), (46.25, 79),
    (48, 77), (48.75, 81), (50.25, 76), (52, 74), (53.5, 71), (55, 76),
    (56, 77), (57.25, 74), (58.5, 72), (60, 71), (61.75, 67),
]


def mix(track, signal, at, pan=0.):
    indices = (np.arange(len(signal)) + round(at * RATE)) % len(track)
    angle = (pan + 1) * np.pi / 4
    track[indices, 0] += signal * np.cos(angle)
    track[indices, 1] += signal * np.sin(angle)


def note(track, key, at, duration, gain, instrument, pan=0.):
    t = np.arange(round(RATE * duration)) / RATE
    phase = 2 * np.pi * 440 * 2 ** ((key - 69) / 12) * t
    if instrument == "pad":
        sound = np.sin(phase) + .24 * np.sin(phase * 2.002) + .18 * np.sin(phase * .997)
        env = np.sin(np.pi * t / duration) ** 1.3
    else:
        mallet = instrument == "wood"
        attack = .008 if mallet else .016
        elapsed = t / duration
        sound = (np.sin(phase) +
                 (.25 if mallet else .34) * np.sin(phase * (3.01 if mallet else 2.005)) * np.exp(-t * 5.3) +
                 .12 * np.sin(phase * (4.17 if mallet else 3.992)) * np.exp(-t * 11))
        env = (1 - np.exp(-t / attack)) * np.exp(-3.2 * elapsed) * (1 - elapsed) ** 2
    voice = sound * env * gain
    mix(track, voice, at, pan)
    mix(track, voice * .15, at + .128, -.34 - pan * .15)
    mix(track, voice * .11, at + .205, .39 - pan * .12)
    mix(track, voice * .05, at + .303, .08 - pan * .20)


def score(night):
    track = np.zeros((LENGTH, 2))
    for bar, chord in enumerate(HARMONY):
        at = bar * 4 * BEAT
        if night:
            for i, key in enumerate(chord[1:]):
                note(track, key, at + i * .13, 4.5, .029, "pad", (i - 1) * .48)
            for beat, key in ((0, chord[0]), (2.5, chord[2]), (3.25, chord[3])):
                note(track, key, at + beat * BEAT, 2.7, .066, "celesta", -.25)
        else:
            note(track, chord[0], at, 1.5, .094, "wood", -.26)
            for i, beat in enumerate((.55, 1.5, 2.25, 3.15)):
                note(track, chord[1 + i % 3], at + beat * BEAT, 1.4, .053, "wood", (i % 3 - 1) * .26)
            if bar % 4 in (1, 3):
                note(track, chord[1] + 12, at + 3.6 * BEAT, .95, .029, "celesta", .46)
    for index, (beat, key) in enumerate(MELODY):
        if night and index % 8 not in (0, 2, 3, 5, 6):
            continue
        note(track, key - (12 if night and index % 5 == 2 else 0),
             (beat + (.16 if night else 0.)) * BEAT, 3.05 if night else 1.63,
             .102 if night else .116, "celesta", .13 * np.sin(index * 1.32))
    return track


def ambience(night):
    count = LENGTH
    rng = np.random.default_rng(530 + night)
    t = np.arange(count) / RATE
    track = np.zeros((count, 2))
    for channel in range(2):
        spectrum = np.fft.rfft(rng.standard_normal(count))
        freq = np.fft.rfftfreq(count, 1 / RATE)
        band = (freq / (95 + freq)) / (1 + (freq / (340 if night else 470)) ** 2) ** 2
        wind = np.fft.irfft(spectrum * band, n=count)
        swell = .62 + .22 * np.sin(2 * np.pi * t * 3 / (count / RATE) + channel * .34)
        track[:, channel] = wind * swell * .19
    for i, at in enumerate((2.1, 7.9, 12.5, 20.2, 25.6, 34.8, 41., 47.3, 54.1)):
        j = np.arange(round(RATE * (.45 if night else .36))) / RATE
        if night:
            bursts = (.5 + .5 * np.sin(2 * np.pi * 19 * j)) ** 5
            voice = np.sin(2 * np.pi * (1820 + 90 * (i % 4)) * j) * bursts
        else:
            voice = np.sin(2 * np.pi * (1020 * j + (720 + i * 44) * j * j - 1900 * j ** 3))
        env = np.sin(np.pi * j / len(j) * RATE) ** 2
        mix(track, voice * env * (.009 if night else .015), at, -.55 + (i % 4) * .34)
    return track


def export(name, track):
    with tempfile.TemporaryDirectory(dir=DEST) as directory:
        wav = str(Path(directory) / "source.wav")
        with wave.open(wav, "wb") as file:
            file.setparams((2, 2, RATE, 0, "NONE", "not compressed"))
            file.writeframes(np.rint(np.clip(track, -1, 1) * 32767).astype("<i2").tobytes())
        subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-v", "error", "-y", "-i", wav,
                        "-codec:a", "libmp3lame", "-q:a", "4", str(DEST / (name + ".mp3"))], check=True)


DEST.mkdir(parents=True, exist_ok=True)
for is_night in (False, True):
    name = "starlight" if is_night else "sunshine"
    export(name, score(is_night))
    export(name + "-ambience", ambience(is_night))
