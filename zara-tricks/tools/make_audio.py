#!/usr/bin/env python3
"""Generate Zara's Tricks sounds (original synthesis, no downloaded audio).

Outputs mono 32 kHz WAV files in ../audio/, each low-passed at 4 kHz
(4th-order Butterworth, applied forwards and backwards = 48 dB/octave),
with 100 ms fade-in/out, peak normalised to about -12 dBFS.
"""
import numpy as np, wave, os, subprocess, json

SR = 32000
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "audio")
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(7)

def env_adsr(n, attack, release):
    t = np.arange(n) / SR
    dur = n / SR
    a = np.clip(t / max(attack, 1e-4), 0, 1)
    r = np.clip((dur - t) / max(release, 1e-4), 0, 1)
    return np.minimum(a, r) ** 1.5

def voice(dur, f0, f1, formants, breath=0.25, vib=0.0):
    n = int(dur * SR)
    t = np.arange(n) / SR
    f = f0 * (f1 / f0) ** (t / dur)
    if vib:
        f = f * (1 + vib * np.sin(2 * np.pi * 5.5 * t))
    phase = 2 * np.pi * np.cumsum(f) / SR
    src = np.zeros(n)
    for h in range(1, 14):
        src += np.sin(h * phase) / h ** 1.1
    # crude formant colouring via FFT
    spec = np.fft.rfft(src)
    freqs = np.fft.rfftfreq(n, 1 / SR)
    gain = np.zeros_like(freqs)
    for fc, bw, g in formants:
        gain += g * np.exp(-0.5 * ((freqs - fc) / bw) ** 2)
    gain += 0.05
    src = np.fft.irfft(spec * gain, n)
    noise = rng.standard_normal(n)
    noise = np.convolve(noise, np.ones(6) / 6, mode="same")
    return src / (np.abs(src).max() + 1e-9) + breath * noise

def bark(dur=0.34, f0=330, f1=230, happy=True):
    v = voice(dur, f0, f1, [(520, 160, 1.0), (1150, 260, 0.55), (2300, 400, 0.18)], breath=0.18)
    n = len(v)
    e = env_adsr(n, 0.035, 0.16)
    # a little "w" shape
    t = np.arange(n) / SR
    e *= 0.75 + 0.25 * np.sin(np.pi * np.clip(t / dur, 0, 1))
    return v * e

def woof():
    v = voice(0.42, 240, 170, [(420, 140, 1.0), (900, 220, 0.4), (1800, 350, 0.1)], breath=0.12)
    n = len(v)
    return v * env_adsr(n, 0.06, 0.22)

def chew(seed, dur=0.55):
    r = np.random.default_rng(seed)
    n = int(dur * SR)
    out = np.zeros(n)
    # a few soft fibrous crunches
    for k, start in enumerate([0.02, 0.2, 0.38]):
        m = int(0.13 * SR)
        s = int(start * SR)
        if s + m > n:
            m = n - s
        noise = r.standard_normal(m)
        # band-limit crunch to low-mid
        noise = np.convolve(noise, np.hanning(24), mode="same")
        e = env_adsr(m, 0.025, 0.08) * (0.8 - 0.15 * k)
        out[s:s + m] += noise * e
    # soft low squeak of rope fibres
    t = np.arange(n) / SR
    out += 0.12 * np.sin(2 * np.pi * (180 + 30 * np.sin(2 * np.pi * 3 * t)) * t) * env_adsr(n, 0.08, 0.2)
    return out

def write(name, x):
    x = x / (np.abs(x).max() + 1e-9)
    fade = int(0.1 * SR)
    ramp = np.linspace(0, 1, fade) ** 2
    x[:fade] *= ramp
    x[-fade:] *= ramp[::-1]
    raw = os.path.join(OUT, name + ".raw.wav")
    with wave.open(raw, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((x * 0.8 * 32767).astype(np.int16).tobytes())
    dst = os.path.join(OUT, name + ".wav")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", raw,
                    "-af", "lowpass=f=4000:poles=2,lowpass=f=4000:poles=2", dst], check=True)
    os.remove(raw)
    # peak normalise to -12 dBFS
    with wave.open(dst, "rb") as w:
        data = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float64) / 32768
    peak = np.abs(data).max()
    target = 10 ** (-12 / 20)
    data = data * (target / peak)
    with wave.open(dst, "wb") as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(np.round(data * 32767).astype(np.int16).tobytes())
    return dst

def measure(path):
    with wave.open(path, "rb") as w:
        sr = w.getframerate()
        x = np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float64) / 32768
    peak = 20 * np.log10(np.abs(x).max() + 1e-12)
    spec = np.abs(np.fft.rfft(x)) ** 2
    freqs = np.fft.rfftfreq(len(x), 1 / sr)
    total = spec.sum()
    above = spec[freqs > 4000].sum() / total
    centroid = (spec * freqs).sum() / total
    return {"file": os.path.basename(path), "seconds": round(len(x) / sr, 2),
            "peak_dbfs": round(float(peak), 2), "energy_above_4khz_pct": round(float(above * 100), 3),
            "spectral_centroid_hz": round(float(centroid)), "bytes": os.path.getsize(path)}

if __name__ == "__main__":
    files = [
        write("zara_bark_happy", bark()),
        write("zara_woof_soft", woof()),
        write("zara_rope_chew_01", chew(1)),
        write("zara_rope_chew_02", chew(2, 0.62)),
    ]
    report = [measure(f) for f in files]
    for r in report:
        print(r)
    json.dump(report, open(os.path.join(os.path.dirname(OUT), "tools", "audio_report.json"), "w"), indent=1)
