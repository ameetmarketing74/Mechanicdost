"""Original music and sounds for the promo videos, made from plain maths. No samples, so there is nothing to license."""
import json, sys, wave
import numpy as np
SR = 48000
spec = json.load(open(sys.argv[1])); T = spec['total']; N = int(T * SR); rng = np.random.default_rng(7)
mix = np.zeros((N + SR * 4, 2))

def put(sound, at, gain=1.0, pan=0.0):
    i = int(max(0, at) * SR); s = sound[:len(mix) - i]
    mix[i:i + len(s), 0] += s * gain * np.sqrt((1 - pan) / 2); mix[i:i + len(s), 1] += s * gain * np.sqrt((1 + pan) / 2)
def tt(d): return np.arange(int(d * SR)) / SR
def hz(m): return 440 * 2 ** ((m - 69) / 12)
def smooth(x, n): return np.convolve(x, np.ones(n) / n, 'same')

def pluck(m, d=1.4):
    """Plucked string, tumbi-like."""
    t = tt(d); return sum(np.sin(2 * np.pi * hz(m) * k * np.sqrt(1 + .0004 * k * k) * t) * np.exp(-t * (2.6 + 1.7 * k)) / k ** 1.1 for k in range(1, 8)) * np.minimum(1, t * 900)
def pad(ms, d):
    t = tt(d); env = np.minimum(1, t / .5) * np.minimum(1, (d - t) / .5)
    return sum(np.sin(2 * np.pi * hz(m) * f * t + m) for m in ms for f in (1, 1.003, .997)) * env / 9
def bass(m, d): t = tt(d); return (np.sin(2 * np.pi * hz(m) * t) + .3 * np.sin(4 * np.pi * hz(m) * t)) * np.exp(-t * 2.2) * np.minimum(1, t * 300)
def dhol_low(): t = tt(.38); return np.sin(2 * np.pi * (58 * t + 5 * (1 - np.exp(-t * 26)))) * np.exp(-t * 10)
def dhol_high(): t = tt(.13); n = rng.normal(size=len(t)); return (.55 * np.sin(2 * np.pi * 330 * t) + .4 * (n - smooth(n, 12))) * np.exp(-t * 42)
def shaker(): t = tt(.06); n = rng.normal(size=len(t)); return (n - smooth(n, 5)) * np.exp(-t * 70) * np.minimum(1, t * 400)
def click(): t = tt(.07); return np.sin(2 * np.pi * (1500 - 7000 * t) * t) * np.exp(-t * 75)
def swish(d=.36): t = tt(d); n = smooth(rng.normal(size=len(t)), 9); return n * np.sin(np.pi * t / d) ** 2
def bell(ms=(81, 88), d=1.4): t = tt(d); return sum(np.sin(2 * np.pi * hz(m) * t) * np.exp(-t * 3.6) + .25 * np.sin(2 * np.pi * hz(m) * 2.76 * t) * np.exp(-t * 9) for m in ms) / 2
def engine(d): t = tt(d); return (smooth(rng.normal(size=len(t)), 160) * 5 + .4 * np.sin(2 * np.pi * 46 * t)) * (.75 + .25 * np.sin(2 * np.pi * 13 * t))

# Music: 100 beats a minute, D major pentatonic, four chords. It opens up when the repair starts.
beat = .6; chords = [(50, (62, 66, 69)), (47, (62, 66, 71)), (43, (62, 67, 71)), (45, (61, 64, 69))]
tune = [74, None, 78, 81, None, 78, 76, 74, 71, None, 74, 76, None, 74, 71, 69, 71, None, 74, 78, None, 76, 74, 71, 73, None, 76, 81, None, 78, 76, 73]
lift = next(b['from'] for b in spec['beats'] if b['key'] == 'repair'); bar = 0
while bar * 4 * beat < T:
    at = bar * 4 * beat; root, notes = chords[bar % 4]; big = at >= lift - 1.2; put(pad(notes, 4 * beat + .4), at, .16)
    for k in (0, 1.5, 2.5): put(bass(root - 12, .9), at + k * beat, .34)
    for k in range(8):
        note = tune[(bar % 4) * 8 + k]
        if note and at + k * beat / 2 > 1: put(pluck(note), at + k * beat / 2, .17 if big else .12, -.25 + .07 * k)
        if at > 2: put(shaker(), at + k * beat / 2, .05 if k % 2 else .025, .3)
    if at > 2:
        for k in ((0, 1.5, 2, 3) if big else (0, 2)): put(dhol_low(), at + k * beat, .5)
        for k in ((.5, 1, 1.75, 2.5, 3, 3.5) if big else (1, 3)): put(dhol_high(), at + k * beat, .15, .12)
    bar += 1

for b in spec['beats']:
    if b['key'] != 'scene': put(swish(), b['from'] - .08, .55, .3)
    if b['tap']: put(click(), b['to'] - .48, .5, .35)
    if b['key'] == 'alert':
        for k in range(3):
            for j in range(4): put(bell((84 + 3 * (j % 2),), .3), b['from'] + .1 + k * .9 + j * .11, .4, .3)
    if b['key'] in ('arrived', 'code'): put(bell((81,)), b['from'] + .1, .3)
    if b['key'] in ('done', 'end'): put(bell(), b['from'] + .15, .38)
first = engine(2.4) * np.linspace(1, 0, int(2.4 * SR)); put(first, 0, .32)
last = engine(3.2) * np.minimum(1, tt(3.2) / 1) * np.linspace(1, 0, int(3.2 * SR)); put(last, spec['beats'][-1]['from'] + .2, .4, .2)

out = mix[:N]; fade = int(.9 * SR); out[-fade:] *= np.linspace(1, 0, fade)[:, None] ** 1.5
out = np.tanh(out / np.abs(out).max() * 1.5) * .8
with wave.open(sys.argv[2], 'wb') as f: f.setnchannels(2); f.setsampwidth(2); f.setframerate(SR); f.writeframes((out * 32767).astype('<i2').tobytes())
