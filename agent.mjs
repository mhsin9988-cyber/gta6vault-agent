/**
 * ClipPulse 24/7 Autonomous Original ASMR Studio Agent
 * Inspired by & Upgraded Beyond @ASMRCALM.1 (100% Free, PC-OFF, Copyright-Free):
 *
 * Daily Automated Output (6,400 / 10,000 free YouTube Data API units/day — 0% Gmail quota):
 *  - 3x Monetizable Shorts (9:16 1080x1920, 65-95s, interactive comment-bait hooks + 4-stage reveals)
 *  - 1x Monetizable Long Video (16:9 1920x1080, 9:00+ min 6-chapter deep relaxation + YouTube Chapters + HD Thumbnail)
 *
 * ZERO yt-dlp, ZERO YOUTUBE_COOKIES, ZERO bot blocks, ZERO copyright claims!
 * Uses ONLY your existing 4 GitHub Secrets: GEMINI_API_KEY, YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, YOUTUBE_REFRESH_TOKEN.
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { GoogleGenAI, Type } from '@google/genai';
import { google } from 'googleapis';

const HISTORY_FILE = './history.json';
const RENDERER_FILE = './asmr_render.py';
const ASMR_RENDER_PY = "#!/usr/bin/env python3\n\"\"\"\nClipPulse 24/7 Original ASMR Studio Renderer\nZero external assets, zero copyright risk, 48kHz stereo binaural Foley audio.\n\"\"\"\nimport argparse\nimport json\nimport math\nimport os\nimport random\nimport struct\nimport subprocess\nimport sys\nimport wave\nfrom typing import Dict, List, Tuple\n\nimport numpy as np\nfrom PIL import Image, ImageDraw, ImageFilter, ImageFont\n\nSAMPLE_RATE = 48000\n\nPALETTES: Dict[str, Dict[str, Tuple[int, int, int]]] = {\n    \"rose-quartz\": {\n        \"bg_top\": (34, 22, 32),\n        \"bg_bot\": (18, 12, 22),\n        \"desk\": (56, 36, 48),\n        \"board_outer\": (238, 174, 196),\n        \"board_inner\": (250, 214, 226),\n        \"board_rim\": (255, 236, 243),\n        \"hole\": (166, 118, 136),\n        \"accent\": (255, 136, 178),\n        \"accent2\": (255, 210, 172),\n        \"glow\": (255, 170, 200),\n        \"text\": (255, 248, 252),\n    },\n    \"lavender-mist\": {\n        \"bg_top\": (26, 22, 44),\n        \"bg_bot\": (14, 12, 26),\n        \"desk\": (42, 36, 68),\n        \"board_outer\": (196, 178, 240),\n        \"board_inner\": (228, 218, 250),\n        \"board_rim\": (244, 238, 255),\n        \"hole\": (132, 116, 172),\n        \"accent\": (176, 146, 255),\n        \"accent2\": (134, 224, 248),\n        \"glow\": (192, 165, 255),\n        \"text\": (250, 248, 255),\n    },\n    \"matcha-mint\": {\n        \"bg_top\": (18, 34, 30),\n        \"bg_bot\": (10, 20, 18),\n        \"desk\": (30, 52, 46),\n        \"board_outer\": (166, 222, 198),\n        \"board_inner\": (212, 242, 228),\n        \"board_rim\": (236, 252, 245),\n        \"hole\": (104, 152, 132),\n        \"accent\": (108, 224, 178),\n        \"accent2\": (246, 226, 158),\n        \"glow\": (142, 238, 200),\n        \"text\": (246, 255, 250),\n    },\n    \"midnight-gold\": {\n        \"bg_top\": (18, 20, 32),\n        \"bg_bot\": (8, 10, 18),\n        \"desk\": (28, 32, 48),\n        \"board_outer\": (52, 56, 78),\n        \"board_inner\": (38, 42, 60),\n        \"board_rim\": (228, 190, 118),\n        \"hole\": (18, 20, 30),\n        \"accent\": (248, 204, 116),\n        \"accent2\": (146, 194, 255),\n        \"glow\": (255, 210, 128),\n        \"text\": (255, 250, 236),\n    },\n}\n\nFONT_CANDIDATES = [\n    \"/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf\",\n    \"/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf\",\n    \"/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf\",\n]\n\n\ndef load_font(size: int) -> ImageFont.FreeTypeFont:\n    for path in FONT_CANDIDATES:\n        if os.path.exists(path):\n            try:\n                return ImageFont.truetype(path, size=size)\n            except Exception:\n                pass\n    return ImageFont.load_default()\n\n\n# ---------------------------------------------------------------------------\n# 1. STROKE PATH LIBRARY FOR MAGNETIC BEAD BOARD (Normalized 0..1 coordinates)\n# ---------------------------------------------------------------------------\nGLYPH_STROKES: Dict[str, List[List[Tuple[float, float]]]] = {\n    \"0\": [[(0.5, 0.12), (0.76, 0.22), (0.82, 0.5), (0.76, 0.78), (0.5, 0.88), (0.24, 0.78), (0.18, 0.5), (0.24, 0.22), (0.5, 0.12)]],\n    \"1\": [[(0.32, 0.26), (0.52, 0.12), (0.52, 0.86)], [(0.3, 0.86), (0.74, 0.86)]],\n    \"2\": [[(0.22, 0.28), (0.38, 0.12), (0.64, 0.12), (0.78, 0.26), (0.76, 0.44), (0.22, 0.86), (0.8, 0.86)]],\n    \"3\": [[(0.24, 0.2), (0.52, 0.12), (0.76, 0.24), (0.74, 0.42), (0.48, 0.48), (0.78, 0.58), (0.78, 0.78), (0.52, 0.88), (0.22, 0.78)]],\n    \"4\": [[(0.66, 0.88), (0.66, 0.12), (0.18, 0.62), (0.84, 0.62)]],\n    \"5\": [[(0.76, 0.14), (0.26, 0.14), (0.24, 0.46), (0.56, 0.44), (0.78, 0.58), (0.76, 0.78), (0.5, 0.88), (0.22, 0.8)]],\n    \"6\": [[(0.72, 0.18), (0.48, 0.12), (0.24, 0.34), (0.22, 0.7), (0.44, 0.88), (0.74, 0.78), (0.78, 0.56), (0.54, 0.44), (0.24, 0.56)]],\n    \"7\": [[(0.2, 0.14), (0.8, 0.14), (0.42, 0.88)], [(0.38, 0.5), (0.68, 0.5)]],\n    \"8\": [[(0.5, 0.48), (0.26, 0.36), (0.28, 0.18), (0.5, 0.12), (0.72, 0.18), (0.74, 0.36), (0.5, 0.48), (0.22, 0.64), (0.26, 0.82), (0.5, 0.88), (0.74, 0.82), (0.78, 0.64), (0.5, 0.48)]],\n    \"9\": [[(0.76, 0.44), (0.52, 0.54), (0.24, 0.44), (0.24, 0.22), (0.5, 0.12), (0.76, 0.24), (0.78, 0.62), (0.56, 0.86), (0.28, 0.84)]],\n    \"HEART\": [[(0.5, 0.3), (0.38, 0.16), (0.2, 0.2), (0.14, 0.4), (0.26, 0.62), (0.5, 0.86), (0.74, 0.62), (0.86, 0.4), (0.8, 0.2), (0.62, 0.16), (0.5, 0.3)]],\n    \"STAR\": [[(0.5, 0.1), (0.62, 0.38), (0.9, 0.4), (0.68, 0.58), (0.76, 0.88), (0.5, 0.72), (0.24, 0.88), (0.32, 0.58), (0.1, 0.4), (0.38, 0.38), (0.5, 0.1)]],\n    \"CROWN\": [[(0.14, 0.76), (0.14, 0.3), (0.34, 0.52), (0.5, 0.2), (0.66, 0.52), (0.86, 0.3), (0.86, 0.76), (0.14, 0.76)]],\n    \"INFINITY\": [[(0.5, 0.5), (0.34, 0.32), (0.18, 0.36), (0.14, 0.5), (0.18, 0.64), (0.34, 0.68), (0.5, 0.5), (0.66, 0.32), (0.82, 0.36), (0.86, 0.5), (0.82, 0.64), (0.66, 0.68), (0.5, 0.5)]],\n    \"DIAMOND\": [[(0.5, 0.12), (0.84, 0.44), (0.5, 0.88), (0.16, 0.44), (0.5, 0.12)], [(0.16, 0.44), (0.84, 0.44)]],\n    \"MOON\": [[(0.68, 0.16), (0.42, 0.2), (0.24, 0.42), (0.26, 0.68), (0.48, 0.86), (0.74, 0.82), (0.54, 0.72), (0.46, 0.5), (0.54, 0.28), (0.68, 0.16)]],\n    \"SPIRAL\": [[(0.5 + 0.38 * (i / 48.0) * math.cos(i * 0.45), 0.5 + 0.38 * (i / 48.0) * math.sin(i * 0.45)) for i in range(49)]],\n    \"BUTTERFLY\": [\n        [(0.5, 0.48), (0.26, 0.2), (0.12, 0.36), (0.2, 0.54), (0.5, 0.52), (0.22, 0.66), (0.28, 0.84), (0.5, 0.66)],\n        [(0.5, 0.48), (0.74, 0.2), (0.88, 0.36), (0.8, 0.54), (0.5, 0.52), (0.78, 0.66), (0.72, 0.84), (0.5, 0.66)],\n    ],\n    \"SMILE\": [\n        [(0.5, 0.12), (0.78, 0.22), (0.88, 0.5), (0.78, 0.78), (0.5, 0.88), (0.22, 0.78), (0.12, 0.5), (0.22, 0.22), (0.5, 0.12)],\n        [(0.34, 0.36), (0.34, 0.42)],\n        [(0.66, 0.36), (0.66, 0.42)],\n        [(0.3, 0.58), (0.42, 0.7), (0.58, 0.7), (0.7, 0.58)],\n    ],\n}\n\n\ndef build_pattern_strokes(token: str) -> List[List[Tuple[float, float]]]:\n    key = token.strip().upper()\n    if key in GLYPH_STROKES:\n        return GLYPH_STROKES[key]\n    digits = [ch for ch in key if ch in GLYPH_STROKES]\n    if len(digits) >= 2:\n        combined: List[List[Tuple[float, float]]] = []\n        n = min(len(digits), 3)\n        pad = 0.06\n        slot_w = (1.0 - pad * 2) / n\n        for idx, ch in enumerate(digits[:n]):\n            x_off = pad + idx * slot_w\n            for stroke in GLYPH_STROKES[ch]:\n                combined.append([(x_off + x * slot_w * 0.92, 0.18 + y * 0.64) for (x, y) in stroke])\n        return combined\n    # Default fallback to STAR or HEART\n    return GLYPH_STROKES[\"HEART\"]\n\n\ndef resample_polyline(points: List[Tuple[float, float]], step: float = 0.014) -> List[Tuple[float, float]]:\n    if len(points) < 2:\n        return points\n    out: List[Tuple[float, float]] = [points[0]]\n    for i in range(len(points) - 1):\n        x0, y0 = points[i]\n        x1, y1 = points[i + 1]\n        dist = math.hypot(x1 - x0, y1 - y0)\n        steps = max(1, int(dist / step))\n        for s in range(1, steps + 1):\n            t = s / steps\n            out.append((x0 + (x1 - x0) * t, y0 + (y1 - y0) * t))\n    return out\n\n\n# ---------------------------------------------------------------------------\n# 2. 48kHz STEREO BINAURAL ASMR FOLEY SYNTHESIZER (PURE NUMPY)\n# ---------------------------------------------------------------------------\ndef make_pink_noise(n_samples: int, rng: np.random.Generator) -> np.ndarray:\n    white = rng.standard_normal(n_samples).astype(np.float32)\n    freqs = np.fft.rfftfreq(n_samples, d=1.0 / SAMPLE_RATE)\n    spec = np.fft.rfft(white)\n    # 1/f^0.65 soft cozy pink-brown slope\n    scale = 1.0 / np.maximum(freqs, 18.0) ** 0.65\n    scale[0] = 0.0\n    # Gentle low-pass around 3.2kHz for silky ASMR warmth\n    lpf = 1.0 / (1.0 + (freqs / 3200.0) ** 2)\n    pink = np.fft.irfft(spec * scale * lpf, n=n_samples).astype(np.float32)\n    peak = np.max(np.abs(pink)) + 1e-6\n    return pink / peak\n\n\ndef add_stereo_impulse(buf: np.ndarray, time_sec: float, mono_wave: np.ndarray, pan: float, gain: float) -> None:\n    idx = int(time_sec * SAMPLE_RATE)\n    if idx < 0 or idx >= buf.shape[0]:\n        return\n    end = min(buf.shape[0], idx + len(mono_wave))\n    n = end - idx\n    if n <= 0:\n        return\n    # Equal-power stereo pan (-1 left .. +1 right)\n    angle = (max(-1.0, min(1.0, pan)) + 1.0) * (math.pi / 4.0)\n    gl = math.cos(angle) * gain\n    gr = math.sin(angle) * gain\n    seg = mono_wave[:n]\n    buf[idx:end, 0] += seg * gl\n    buf[idx:end, 1] += seg * gr\n\n\ndef synth_magnetic_click(rng: np.random.Generator, bright: float = 1.0) -> np.ndarray:\n    dur = 0.032\n    t = np.linspace(0, dur, int(SAMPLE_RATE * dur), endpoint=False, dtype=np.float32)\n    f1 = rng.uniform(1950.0, 2650.0) * bright\n    f2 = rng.uniform(4800.0, 6600.0) * bright\n    f3 = rng.uniform(340.0, 490.0)\n    click = (\n        0.55 * np.sin(2.0 * np.pi * f1 * t) * np.exp(-t * 210.0)\n        + 0.35 * np.sin(2.0 * np.pi * f2 * t) * np.exp(-t * 340.0)\n        + 0.42 * np.sin(2.0 * np.pi * f3 * t) * np.exp(-t * 115.0)\n        + 0.18 * rng.standard_normal(len(t)).astype(np.float32) * np.exp(-t * 420.0)\n    )\n    return click.astype(np.float32)\n\n\ndef synth_sand_crunch(rng: np.random.Generator, dur: float = 0.065) -> np.ndarray:\n    n = int(SAMPLE_RATE * dur)\n    t = np.linspace(0, dur, n, endpoint=False, dtype=np.float32)\n    env = np.sin(np.pi * t / dur) ** 1.4\n    raw = rng.standard_normal(n).astype(np.float32)\n    # Emphasize crisp 1.4k-4.8k granular crunch\n    spec = np.fft.rfft(raw)\n    freqs = np.fft.rfftfreq(n, d=1.0 / SAMPLE_RATE)\n    bp = np.exp(-0.5 * ((freqs - rng.uniform(2200.0, 3400.0)) / 1350.0) ** 2)\n    shaped = np.fft.irfft(spec * bp, n=n).astype(np.float32)\n    # Add tiny crisp micro-grains\n    grains = (rng.random(n) > 0.965).astype(np.float32) * rng.uniform(-0.8, 0.8, n).astype(np.float32)\n    out = (shaped * 2.2 + grains * 0.35) * env\n    return out.astype(np.float32)\n\n\ndef synth_water_droplet(rng: np.random.Generator) -> np.ndarray:\n    dur = 0.11\n    n = int(SAMPLE_RATE * dur)\n    t = np.linspace(0, dur, n, endpoint=False, dtype=np.float32)\n    f0 = rng.uniform(520.0, 1180.0)\n    f1 = f0 * rng.uniform(1.65, 2.25)\n    # Upward pitch chirp creates authentic resonant water bubble \"plip\"\n    phase = 2.0 * np.pi * (f0 * t + 0.5 * (f1 - f0) * (t ** 2) / dur)\n    env = np.exp(-t * 38.0) * (1.0 - np.exp(-t * 600.0))\n    return (np.sin(phase) * env).astype(np.float32)\n\n\ndef synth_kalimba_note(freq: float) -> np.ndarray:\n    dur = 0.95\n    n = int(SAMPLE_RATE * dur)\n    t = np.linspace(0, dur, n, endpoint=False, dtype=np.float32)\n    attack = 1.0 - np.exp(-t * 420.0)\n    # Fundamental + soft wooden harmonic + glassy overtone\n    wave_sig = (\n        0.72 * np.sin(2.0 * np.pi * freq * t) * np.exp(-t * 3.2)\n        + 0.22 * np.sin(2.0 * np.pi * (freq * 2.0) * t) * np.exp(-t * 6.8)\n        + 0.08 * np.sin(2.0 * np.pi * (freq * 2.98) * t) * np.exp(-t * 14.0)\n        + 0.12 * np.sin(2.0 * np.pi * (freq * 0.5) * t) * np.exp(-t * 18.0)\n    )\n    return (wave_sig * attack).astype(np.float32)\n\n\ndef build_ambient_bed(duration_sec: float, ambient_layer: str, rng: np.random.Generator) -> np.ndarray:\n    n = int(duration_sec * SAMPLE_RATE)\n    buf = np.zeros((n, 2), dtype=np.float32)\n    if ambient_layer == \"pure-foley\":\n        # Ultra-gentle room tone so audio never sounds dead-silent\n        bed_l = make_pink_noise(n, rng) * 0.015\n        bed_r = make_pink_noise(n, rng) * 0.015\n        buf[:, 0] = bed_l\n        buf[:, 1] = bed_r\n        return buf\n\n    bed_l = make_pink_noise(n, rng)\n    bed_r = make_pink_noise(n, rng)\n    t = np.linspace(0, duration_sec, n, endpoint=False, dtype=np.float32)\n    slow_swell = 0.85 + 0.15 * np.sin(2.0 * np.pi * t / 14.0)\n\n    if ambient_layer == \"soft-rain\":\n        buf[:, 0] = bed_l * 0.11 * slow_swell\n        buf[:, 1] = bed_r * 0.11 * slow_swell\n        # Subtle organic raindrop ticks scattered softly\n        drop_count = int(duration_sec * 4.5)\n        for _ in range(drop_count):\n            ts = rng.uniform(0.1, max(0.2, duration_sec - 0.2))\n            pan = rng.uniform(-0.85, 0.85)\n            add_stereo_impulse(buf, ts, synth_water_droplet(rng), pan, rng.uniform(0.025, 0.065))\n    elif ambient_layer == \"night-crickets\":\n        buf[:, 0] = bed_l * 0.055 * slow_swell\n        buf[:, 1] = bed_r * 0.055 * slow_swell\n        # Soft gentle warm harmonic pad\n        pad = 0.022 * np.sin(2.0 * np.pi * 174.0 * t) + 0.016 * np.sin(2.0 * np.pi * 261.6 * t)\n        buf[:, 0] += pad * slow_swell\n        buf[:, 1] += pad * slow_swell\n    else:\n        # warm-room cozy brownian hush\n        buf[:, 0] = bed_l * 0.05 * slow_swell\n        buf[:, 1] = bed_r * 0.05 * slow_swell\n\n    return buf\n\n\ndef save_wav_stereo(path: str, audio: np.ndarray) -> None:\n    # Smooth 0.4s fade in & 0.8s fade out to eliminate clicks\n    fade_in = min(audio.shape[0], int(0.4 * SAMPLE_RATE))\n    fade_out = min(audio.shape[0], int(0.8 * SAMPLE_RATE))\n    audio[:fade_in] *= np.linspace(0.0, 1.0, fade_in, dtype=np.float32)[:, None]\n    audio[-fade_out:] *= np.linspace(1.0, 0.0, fade_out, dtype=np.float32)[:, None]\n\n    # Soft tanh limiter for lush warm saturation (never harsh digital clip)\n    peak = float(np.max(np.abs(audio))) + 1e-6\n    if peak > 0.92:\n        audio = audio * (0.92 / peak)\n    audio = np.tanh(audio * 1.12) * 0.92\n    pcm = np.clip(audio * 32767.0, -32767, 32767).astype(np.int16)\n\n    with wave.open(path, \"wb\") as wf:\n        wf.setnchannels(2)\n        wf.setsampwidth(2)\n        wf.setframerate(SAMPLE_RATE)\n        wf.writeframes(pcm.tobytes())\n\n\n# ---------------------------------------------------------------------------\n# 3. SHARED STUDIO VISUAL HELPERS\n# ---------------------------------------------------------------------------\ndef create_studio_backdrop(w: int, h: int, pal: Dict[str, Tuple[int, int, int]]) -> Image.Image:\n    y = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None]\n    x = np.linspace(-1.0, 1.0, w, dtype=np.float32)[None, :]\n    top = np.array(pal[\"bg_top\"], dtype=np.float32)\n    bot = np.array(pal[\"bg_bot\"], dtype=np.float32)\n    glow = np.array(pal[\"glow\"], dtype=np.float32)\n\n    base = top * (1.0 - y[..., None]) + bot * y[..., None]\n    # Soft overhead studio softbox vignette + warm radial glow\n    radial = np.exp(-((x ** 2) * 1.15 + ((y - 0.35) * 1.6) ** 2))\n    img = base + glow * (radial[..., None] * 0.22)\n    # Subtle warm vignette on edges\n    vig = 1.0 - 0.28 * np.clip((x ** 2) * 0.7 + ((y - 0.5) * 1.4) ** 2, 0.0, 1.0)\n    img = np.clip(img * vig[..., None], 0, 255).astype(np.uint8)\n    return Image.fromarray(img, mode=\"RGB\")\n\n\ndef create_chrome_bead_sprite(radius: int, accent: Tuple[int, int, int]) -> Image.Image:\n    size = radius * 2 + 8\n    cx = cy = size // 2\n    yy, xx = np.mgrid[0:size, 0:size].astype(np.float32)\n    dx = (xx - cx) / max(1.0, float(radius))\n    dy = (yy - cy) / max(1.0, float(radius))\n    r2 = dx * dx + dy * dy\n\n    rgba = np.zeros((size, size, 4), dtype=np.float32)\n    # Drop shadow slightly down-right\n    sdx = (xx - (cx + 1.5)) / max(1.0, float(radius) * 1.08)\n    sdy = (yy - (cy + 2.2)) / max(1.0, float(radius) * 1.08)\n    sr2 = sdx * sdx + sdy * sdy\n    shadow_alpha = np.clip(1.0 - sr2, 0.0, 1.0) ** 1.8 * 0.45\n    rgba[..., 3] = shadow_alpha * 255.0\n\n    # Metallic sphere shading\n    mask = r2 <= 1.0\n    nz = np.sqrt(np.maximum(0.0, 1.0 - np.minimum(1.0, r2)))\n    # Top-left key light + bottom-right accent rim reflection\n    lx, ly, lz = -0.45, -0.52, 0.72\n    diff = np.clip(dx * lx + dy * ly + nz * lz, 0.0, 1.0)\n    hx, hy, hz = -0.32, -0.38, 0.87\n    spec = np.clip(dx * hx + dy * hy + nz * hz, 0.0, 1.0) ** 14.0\n    rim = np.clip(dx * 0.55 + dy * 0.65 + nz * 0.25, 0.0, 1.0) ** 2.2\n\n    base_metal = 95.0 + 135.0 * diff\n    r_ch = base_metal + 140.0 * spec + accent[0] * 0.22 * rim\n    g_ch = base_metal + 140.0 * spec + accent[1] * 0.22 * rim\n    b_ch = base_metal + 145.0 * spec + accent[2] * 0.22 * rim\n\n    edge_aa = np.clip((1.0 - np.sqrt(np.maximum(0.0, r2))) * radius * 1.5, 0.0, 1.0)\n    rgba[mask, 0] = np.clip(r_ch[mask], 0, 255)\n    rgba[mask, 1] = np.clip(g_ch[mask], 0, 255)\n    rgba[mask, 2] = np.clip(b_ch[mask], 0, 255)\n    rgba[mask, 3] = np.maximum(rgba[mask, 3], edge_aa[mask] * 255.0)\n    return Image.fromarray(rgba.astype(np.uint8), mode=\"RGBA\")\n\n\ndef draw_top_prompt_banner(\n    frame: Image.Image,\n    hook_text: str,\n    stage_label: str,\n    pal: Dict[str, Tuple[int, int, int]],\n    is_vertical: bool,\n) -> None:\n    if not hook_text:\n        return\n    draw = ImageDraw.Draw(frame, \"RGBA\")\n    w, h = frame.size\n    font_main = load_font(42 if is_vertical else 34)\n    font_sub = load_font(24 if is_vertical else 22)\n\n    bbox = draw.textbbox((0, 0), hook_text, font=font_main)\n    tw = bbox[2] - bbox[0]\n    th = bbox[3] - bbox[1]\n    pad_x = 36\n    pad_y = 20\n    box_w = min(w - 80, tw + pad_x * 2)\n    box_h = th + pad_y * 2\n    bx0 = (w - box_w) // 2\n    by0 = int(h * (0.085 if is_vertical else 0.048))\n\n    # Frosted studio card\n    draw.rounded_rectangle(\n        [bx0, by0, bx0 + box_w, by0 + box_h],\n        radius=26,\n        fill=(14, 14, 22, 188),\n        outline=(*pal[\"accent\"], 210),\n        width=3,\n    )\n    draw.text(\n        (w // 2, by0 + box_h // 2),\n        hook_text,\n        font=font_main,\n        fill=pal[\"text\"],\n        anchor=\"mm\",\n    )\n\n    if stage_label:\n        sy = by0 + box_h + (26 if is_vertical else 20)\n        draw.text(\n            (w // 2, sy),\n            stage_label,\n            font=font_sub,\n            fill=(*pal[\"accent2\"], 235),\n            anchor=\"mm\",\n        )\n\n\ndef draw_bottom_progress(\n    frame: Image.Image,\n    progress: float,\n    cta_text: str,\n    pal: Dict[str, Tuple[int, int, int]],\n    is_vertical: bool,\n) -> None:\n    draw = ImageDraw.Draw(frame, \"RGBA\")\n    w, h = frame.size\n    bar_w = int(w * (0.74 if is_vertical else 0.52))\n    bar_x = (w - bar_w) // 2\n    bar_y = int(h * (0.90 if is_vertical else 0.93))\n    draw.rounded_rectangle([bar_x, bar_y, bar_x + bar_w, bar_y + 10], radius=5, fill=(255, 255, 255, 45))\n    fill_w = max(10, int(bar_w * max(0.0, min(1.0, progress))))\n    draw.rounded_rectangle([bar_x, bar_y, bar_x + fill_w, bar_y + 10], radius=5, fill=(*pal[\"accent\"], 235))\n\n    if cta_text:\n        font_cta = load_font(30 if is_vertical else 24)\n        draw.text(\n            (w // 2, bar_y - 34),\n            cta_text,\n            font=font_cta,\n            fill=(255, 255, 255, 220),\n            anchor=\"mm\",\n        )\n\n\n# ---------------------------------------------------------------------------\n# 4. ASMR ENGINE 1: TACTILE 3D MAGNETIC BEAD BOARD (Upgraded @ASMRCALM.1)\n# ---------------------------------------------------------------------------\ndef render_magnetic_board_segment(\n    out_mp4: str,\n    w: int,\n    h: int,\n    fps: int,\n    duration_sec: float,\n    palette_name: str,\n    ambient_layer: str,\n    patterns: List[str],\n    hook_text: str,\n    cta_text: str,\n    seed: int,\n) -> None:\n    rng = np.random.default_rng(seed)\n    pal = PALETTES.get(palette_name, PALETTES[\"rose-quartz\"])\n    is_vertical = h > w\n\n    bg = create_studio_backdrop(w, h, pal)\n    board_w = int(w * (0.86 if is_vertical else 0.56))\n    board_h = int(board_w * (1.06 if is_vertical else 0.72))\n    board_x = (w - board_w) // 2\n    board_y = int(h * (0.24 if is_vertical else 0.18))\n\n    # Draw beveled matte magnetic board onto base canvas once\n    base = bg.copy()\n    shadow_layer = Image.new(\"RGBA\", (w, h), (0, 0, 0, 0))\n    sd = ImageDraw.Draw(shadow_layer)\n    sd.rounded_rectangle(\n        [board_x + 12, board_y + 22, board_x + board_w + 12, board_y + board_h + 22],\n        radius=44,\n        fill=(0, 0, 0, 155),\n    )\n    shadow_layer = shadow_layer.filter(ImageFilter.GaussianBlur(radius=18))\n    base = Image.alpha_composite(base.convert(\"RGBA\"), shadow_layer).convert(\"RGB\")\n\n    bd = ImageDraw.Draw(base)\n    bd.rounded_rectangle(\n        [board_x, board_y, board_x + board_w, board_y + board_h],\n        radius=42,\n        fill=pal[\"board_outer\"],\n        outline=pal[\"board_rim\"],\n        width=5,\n    )\n    inset = 26\n    ix0, iy0 = board_x + inset, board_y + inset\n    ix1, iy1 = board_x + board_w - inset, board_y + board_h - inset\n    bd.rounded_rectangle([ix0, iy0, ix1, iy1], radius=28, fill=pal[\"board_inner\"])\n\n    cols = 23 if is_vertical else 29\n    rows = 24 if is_vertical else 20\n    pad_g = 34\n    cell_x = (ix1 - ix0 - pad_g * 2) / max(1, cols - 1)\n    cell_y = (iy1 - iy0 - pad_g * 2) / max(1, rows - 1)\n    bead_r = max(6, int(min(cell_x, cell_y) * 0.42))\n    hole_r = max(4, int(bead_r * 0.64))\n\n    grid_xy: List[List[Tuple[int, int]]] = []\n    for r in range(rows):\n        row_pts = []\n        for c in range(cols):\n            gx = int(ix0 + pad_g + c * cell_x)\n            gy = int(iy0 + pad_g + r * cell_y)\n            row_pts.append((gx, gy))\n            bd.ellipse([gx - hole_r, gy - hole_r, gx + hole_r, gy + hole_r], fill=pal[\"hole\"])\n            bd.ellipse(\n                [gx - hole_r + 1, gy - hole_r + 1, gx + hole_r - 1, gy + hole_r - 1],\n                outline=(0, 0, 0),\n                width=1,\n            )\n        grid_xy.append(row_pts)\n\n    bead_sprite = create_chrome_bead_sprite(bead_r, pal[\"accent\"])\n    bs_half = bead_sprite.size[0] // 2\n\n    # Pre-plan stages across total duration\n    seq = patterns if patterns else [\"7\", \"HEART\", \"88\", \"STAR\"]\n    total_frames = int(duration_sec * fps)\n    stage_frames = max(fps * 6, total_frames // len(seq))\n\n    audio_buf = build_ambient_bed(duration_sec, ambient_layer, rng)\n    wav_path = out_mp4 + \".wav\"\n\n    ffmpeg = subprocess.Popen(\n        [\n            \"ffmpeg\", \"-y\", \"-loglevel\", \"error\",\n            \"-f\", \"rawvideo\", \"-vcodec\", \"rawvideo\",\n            \"-pix_fmt\", \"rgb24\", \"-s\", f\"{w}x{h}\", \"-r\", str(fps),\n            \"-i\", \"-\",\n            \"-c:v\", \"libx264\", \"-preset\", \"veryfast\", \"-crf\", \"21\",\n            \"-pix_fmt\", \"yuv420p\",\n            out_mp4 + \".video.mp4\",\n        ],\n        stdin=subprocess.PIPE,\n    )\n\n    board_img = base.copy()\n    active_beads = np.zeros((rows, cols), dtype=bool)\n\n    for s_idx, token in enumerate(seq):\n        f_start = s_idx * stage_frames\n        f_end = total_frames if s_idx == len(seq) - 1 else min(total_frames, (s_idx + 1) * stage_frames)\n        seg_len = max(1, f_end - f_start)\n\n        strokes = [resample_polyline(st, step=0.012) for st in build_pattern_strokes(token)]\n        flat_pts: List[Tuple[float, float]] = [pt for st in strokes for pt in st]\n        if not flat_pts:\n            flat_pts = [(0.5, 0.5)]\n\n        draw_frames = int(seg_len * 0.66)\n        hold_frames = int(seg_len * 0.18)\n        erase_frames = max(1, seg_len - draw_frames - hold_frames)\n\n        board_img = base.copy()\n        active_beads[:, :] = False\n        stage_label = f\"Pattern {s_idx + 1}/{len(seq)}  •  {token}\"\n\n        for local_f in range(seg_len):\n            global_f = f_start + local_f\n            t_sec = global_f / float(fps)\n            stylus_pos = None\n\n            if local_f < draw_frames:\n                prog = local_f / float(max(1, draw_frames - 1))\n                p_idx = min(len(flat_pts) - 1, int(prog * len(flat_pts)))\n                prev_idx = max(0, int(((local_f - 1) / float(max(1, draw_frames - 1))) * len(flat_pts)))\n                # Activate beads along stylus sweep since previous frame\n                for k in range(prev_idx, p_idx + 1):\n                    nx, ny = flat_pts[k]\n                    px = ix0 + pad_g + nx * (ix1 - ix0 - pad_g * 2)\n                    py = iy0 + pad_g + ny * (iy1 - iy0 - pad_g * 2)\n                    stylus_pos = (px, py)\n                    # Pop nearby beads inside magnetic brush radius\n                    c_est = int(round((px - (ix0 + pad_g)) / max(1.0, cell_x)))\n                    r_est = int(round((py - (iy0 + pad_g)) / max(1.0, cell_y)))\n                    for rr in range(max(0, r_est - 1), min(rows, r_est + 2)):\n                        for cc in range(max(0, c_est - 1), min(cols, c_est + 2)):\n                            if not active_beads[rr, cc]:\n                                gx, gy = grid_xy[rr][cc]\n                                if math.hypot(gx - px, gy - py) <= min(cell_x, cell_y) * 0.72:\n                                    active_beads[rr, cc] = True\n                                    board_img.paste(bead_sprite, (gx - bs_half, gy - bs_half), bead_sprite)\n                                    pan = (gx / float(w)) * 2.0 - 1.0\n                                    jitter = rng.uniform(0.0, 0.018)\n                                    add_stereo_impulse(\n                                        audio_buf,\n                                        t_sec + jitter,\n                                        synth_magnetic_click(rng, bright=1.05),\n                                        pan,\n                                        rng.uniform(0.28, 0.42),\n                                    )\n            elif local_f < draw_frames + hold_frames:\n                # Admire completed pattern cleanly\n                stylus_pos = None\n            else:\n                # Satisfying cascading left-to-right magnetic wipe-erase wave!\n                ep = (local_f - draw_frames - hold_frames) / float(max(1, erase_frames - 1))\n                wipe_col = int(ep * (cols + 2))\n                erased_any = False\n                for cc in range(0, min(cols, wipe_col)):\n                    for rr in range(rows):\n                        if active_beads[rr, cc]:\n                            active_beads[rr, cc] = False\n                            erased_any = True\n                            gx, gy = grid_xy[rr][cc]\n                            # Restore clean pinhole\n                            crop_box = (gx - bs_half, gy - bs_half, gx + bs_half, gy + bs_half)\n                            board_img.paste(base.crop(crop_box), (gx - bs_half, gy - bs_half))\n                            pan = (gx / float(w)) * 2.0 - 1.0\n                            add_stereo_impulse(\n                                audio_buf,\n                                t_sec + rng.uniform(0.0, 0.02),\n                                synth_magnetic_click(rng, bright=0.82),\n                                pan,\n                                rng.uniform(0.16, 0.28),\n                            )\n                if erased_any or ep < 0.96:\n                    wx = ix0 + pad_g + ep * (ix1 - ix0 - pad_g * 2)\n                    stylus_pos = (wx, (iy0 + iy1) * 0.5)\n\n            frame = board_img.copy()\n\n            # Draw sleek 3D magnetic stylus when active\n            if stylus_pos is not None:\n                sx, sy = stylus_pos\n                ov = ImageDraw.Draw(frame, \"RGBA\")\n                # Magnetic field halo\n                ov.ellipse([sx - 34, sy - 34, sx + 34, sy + 34], fill=(*pal[\"accent\"], 46))\n                ov.ellipse([sx - 18, sy - 18, sx + 18, sy + 18], outline=(*pal[\"accent2\"], 190), width=3)\n                # Sleek angled stylus body\n                ov.line([(sx + 8, sy + 10), (sx + 130, sy + 150)], fill=(0, 0, 0, 95), width=26)\n                ov.line([(sx, sy), (sx + 120, sy + 135)], fill=pal[\"board_outer\"], width=22)\n                ov.line([(sx + 6, sy + 6), (sx + 112, sy + 125)], fill=pal[\"board_rim\"], width=7)\n                # Chrome magnetic tip\n                ov.ellipse([sx - 11, sy - 11, sx + 11, sy + 11], fill=(235, 240, 248, 255), outline=(90, 96, 115, 255), width=2)\n\n            draw_top_prompt_banner(frame, hook_text, stage_label, pal, is_vertical)\n            draw_bottom_progress(frame, global_f / float(max(1, total_frames - 1)), cta_text, pal, is_vertical)\n            ffmpeg.stdin.write(frame.tobytes())\n\n    ffmpeg.stdin.close()\n    ffmpeg.wait()\n    save_wav_stereo(wav_path, audio_buf)\n    mux_video_audio(out_mp4 + \".video.mp4\", wav_path, out_mp4)\n\n\n# ---------------------------------------------------------------------------\n# 5. ASMR ENGINE 2: VELVET KINETIC SAND CARVING\n# ---------------------------------------------------------------------------\ndef render_kinetic_sand_segment(\n    out_mp4: str,\n    w: int,\n    h: int,\n    fps: int,\n    duration_sec: float,\n    palette_name: str,\n    ambient_layer: str,\n    hook_text: str,\n    cta_text: str,\n    seed: int,\n) -> None:\n    rng = np.random.default_rng(seed)\n    pal = PALETTES.get(palette_name, PALETTES[\"matcha-mint\"])\n    is_vertical = h > w\n\n    # Create rich tactile micro-grain rainbow-pastel kinetic sand bed\n    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)\n    nx = xx / float(w)\n    ny = yy / float(h)\n    c1 = np.array(pal[\"board_outer\"], dtype=np.float32)\n    c2 = np.array(pal[\"accent2\"], dtype=np.float32)\n    c3 = np.array(pal[\"board_inner\"], dtype=np.float32)\n\n    wave_blend = 0.5 + 0.5 * np.sin((nx * 2.4 + ny * 1.6) * math.pi)\n    sand_rgb = c1 * (1.0 - ny[..., None]) + c2 * (ny[..., None] * 0.55) + c3 * (wave_blend[..., None] * 0.45)\n    grain = rng.normal(0.0, 9.5, (h, w, 1)).astype(np.float32)\n    sand_base = np.clip(sand_rgb + grain, 0, 255).astype(np.uint8)\n    base_img = Image.fromarray(sand_base, mode=\"RGB\")\n\n    total_frames = int(duration_sec * fps)\n    audio_buf = build_ambient_bed(duration_sec, ambient_layer, rng)\n    wav_path = out_mp4 + \".wav\"\n\n    ffmpeg = subprocess.Popen(\n        [\n            \"ffmpeg\", \"-y\", \"-loglevel\", \"error\",\n            \"-f\", \"rawvideo\", \"-vcodec\", \"rawvideo\",\n            \"-pix_fmt\", \"rgb24\", \"-s\", f\"{w}x{h}\", \"-r\", str(fps),\n            \"-i\", \"-\",\n            \"-c:v\", \"libx264\", \"-preset\", \"veryfast\", \"-crf\", \"21\",\n            \"-pix_fmt\", \"yuv420p\",\n            out_mp4 + \".video.mp4\",\n        ],\n        stdin=subprocess.PIPE,\n    )\n\n    passes = [\n        (\"Silky Wave Ridges\", \"sine\"),\n        (\"Precision Spiral Carving\", \"spiral\"),\n        (\"Crisp Chevron Lines\", \"chevron\"),\n        (\"Zen Ripple Grooves\", \"sine2\"),\n    ]\n    pass_len = max(fps * 5, total_frames // len(passes))\n\n    canvas = base_img.copy()\n    for p_idx, (p_label, p_kind) in enumerate(passes):\n        f_start = p_idx * pass_len\n        f_end = total_frames if p_idx == len(passes) - 1 else min(total_frames, (p_idx + 1) * pass_len)\n        seg = max(1, f_end - f_start)\n        canvas = base_img.copy()\n        cdraw = ImageDraw.Draw(canvas, \"RGBA\")\n\n        cx_mid, cy_mid = w * 0.5, h * 0.52\n        prev_pts: List[Tuple[float, float]] = []\n\n        for lf in range(seg):\n            gf = f_start + lf\n            t_sec = gf / float(fps)\n            u = lf / float(max(1, seg - 1))\n\n            # Compute multi-tooth carving comb tips\n            teeth = 7\n            curr_pts: List[Tuple[float, float]] = []\n            if p_kind == \"spiral\":\n                angle = u * math.pi * 8.0\n                rad = (min(w, h) * 0.08) + u * (min(w, h) * 0.34)\n                for ti in range(teeth):\n                    rr = rad + (ti - teeth // 2) * 18.0\n                    curr_pts.append((cx_mid + rr * math.cos(angle), cy_mid + rr * math.sin(angle)))\n            elif p_kind == \"chevron\":\n                y_pos = h * 0.16 + u * (h * 0.68)\n                zig = abs(((u * 6.0) % 2.0) - 1.0) - 0.5\n                x_center = w * 0.5 + zig * (w * 0.28)\n                for ti in range(teeth):\n                    curr_pts.append((x_center + (ti - teeth // 2) * 34.0, y_pos))\n            else:\n                freq = 3.0 if p_kind == \"sine\" else 5.0\n                y_pos = h * 0.16 + u * (h * 0.68)\n                x_center = w * 0.5 + math.sin(u * math.pi * freq) * (w * 0.22)\n                for ti in range(teeth):\n                    curr_pts.append((x_center + (ti - teeth // 2) * 38.0, y_pos))\n\n            if prev_pts:\n                for (px, py), (qx, qy) in zip(prev_pts, curr_pts):\n                    # 3D beveled groove: dark shadow inner channel + warm highlight crest\n                    cdraw.line([(px, py), (qx, qy)], fill=(28, 20, 32, 140), width=16)\n                    cdraw.line([(px - 5, py - 5), (qx - 5, qy - 5)], fill=(255, 250, 245, 95), width=5)\n                if lf % 2 == 0:\n                    pan = (curr_pts[teeth // 2][0] / float(w)) * 2.0 - 1.0\n                    add_stereo_impulse(audio_buf, t_sec, synth_sand_crunch(rng, 0.075), pan, 0.26)\n\n            prev_pts = curr_pts\n\n            frame = canvas.copy()\n            # Draw sleek metallic carving comb\n            fd = ImageDraw.Draw(frame, \"RGBA\")\n            p0, p1 = curr_pts[0], curr_pts[-1]\n            fd.line([p0, p1], fill=(22, 22, 30, 120), width=26)\n            fd.line([(p0[0], p0[1] - 4), (p1[0], p1[1] - 4)], fill=(235, 238, 245, 255), width=16)\n            fd.line([(p0[0], p0[1] - 7), (p1[0], p1[1] - 7)], fill=(255, 255, 255, 220), width=4)\n\n            draw_top_prompt_banner(frame, hook_text, f\"Pass {p_idx + 1}/{len(passes)}  •  {p_label}\", pal, is_vertical)\n            draw_bottom_progress(frame, gf / float(max(1, total_frames - 1)), cta_text, pal, is_vertical)\n            ffmpeg.stdin.write(frame.tobytes())\n\n    ffmpeg.stdin.close()\n    ffmpeg.wait()\n    save_wav_stereo(wav_path, audio_buf)\n    mux_video_audio(out_mp4 + \".video.mp4\", wav_path, out_mp4)\n\n\n# ---------------------------------------------------------------------------\n# 6. ASMR ENGINE 3: COZY RAIN & GLOWING LAMP RIPPLES (Matches @ASMRCALM.1)\n# ---------------------------------------------------------------------------\ndef render_rain_lamp_segment(\n    out_mp4: str,\n    w: int,\n    h: int,\n    fps: int,\n    duration_sec: float,\n    palette_name: str,\n    hook_text: str,\n    cta_text: str,\n    seed: int,\n) -> None:\n    rng = np.random.default_rng(seed)\n    pal = PALETTES.get(palette_name, PALETTES[\"midnight-gold\"])\n    is_vertical = h > w\n\n    # Cozy dark night window + warm glowing lamp bokeh backdrop\n    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)\n    nx = xx / float(w)\n    ny = yy / float(h)\n\n    lamp_x = 0.5\n    lamp_y = 0.37 if is_vertical else 0.42\n    dist_lamp = np.sqrt(((nx - lamp_x) * (w / float(h))) ** 2 + (ny - lamp_y) ** 2)\n    halo = np.exp(-(dist_lamp * 3.1) ** 1.55)\n    core = np.exp(-(dist_lamp * 10.5) ** 2.0)\n\n    night_top = np.array([12.0, 16.0, 30.0], dtype=np.float32)\n    night_bot = np.array([7.0, 10.0, 20.0], dtype=np.float32)\n    warm_glow = np.array(pal[\"glow\"], dtype=np.float32)\n    base_arr = night_top * (1.0 - ny[..., None]) + night_bot * ny[..., None]\n    base_arr += warm_glow * (halo[..., None] * 0.72) + np.array([255.0, 245.0, 224.0]) * (core[..., None] * 0.65)\n    base_img = Image.fromarray(np.clip(base_arr, 0, 255).astype(np.uint8), mode=\"RGB\")\n\n    # Add cozy frosted bedside lamp silhouette\n    bd = ImageDraw.Draw(base_img, \"RGBA\")\n    lx, ly = int(w * lamp_x), int(h * lamp_y)\n    shade_r = int(min(w, h) * 0.14)\n    bd.ellipse([lx - shade_r, ly - shade_r, lx + shade_r, ly + shade_r], fill=(255, 242, 214, 215))\n    bd.rounded_rectangle([lx - 18, ly + shade_r - 6, lx + 18, ly + shade_r + 74], radius=9, fill=(72, 58, 52, 240))\n    bd.rounded_rectangle([lx - 68, ly + shade_r + 66, lx + 68, ly + shade_r + 86], radius=10, fill=(54, 44, 42, 245))\n\n    total_frames = int(duration_sec * fps)\n    audio_buf = build_ambient_bed(duration_sec, \"soft-rain\", rng)\n    wav_path = out_mp4 + \".wav\"\n\n    # Raindrops & expanding glowing water ripples\n    num_streaks = 75\n    streaks = [\n        [rng.uniform(0, w), rng.uniform(0, h), rng.uniform(14.0, 28.0), rng.uniform(22.0, 48.0)]\n        for _ in range(num_streaks)\n    ]\n    ripples: List[List[float]] = []  # [x, y, age, max_r]\n    motes = [[rng.uniform(0, w), rng.uniform(0, h), rng.uniform(0.6, 2.2), rng.uniform(0, 6.28)] for _ in range(28)]\n\n    ffmpeg = subprocess.Popen(\n        [\n            \"ffmpeg\", \"-y\", \"-loglevel\", \"error\",\n            \"-f\", \"rawvideo\", \"-vcodec\", \"rawvideo\",\n            \"-pix_fmt\", \"rgb24\", \"-s\", f\"{w}x{h}\", \"-r\", str(fps),\n            \"-i\", \"-\",\n            \"-c:v\", \"libx264\", \"-preset\", \"veryfast\", \"-crf\", \"21\",\n            \"-pix_fmt\", \"yuv420p\",\n            out_mp4 + \".video.mp4\",\n        ],\n        stdin=subprocess.PIPE,\n    )\n\n    water_top = int(h * (0.60 if is_vertical else 0.64))\n\n    for f in range(total_frames):\n        t_sec = f / float(fps)\n        frame = base_img.copy()\n        ov = ImageDraw.Draw(frame, \"RGBA\")\n\n        # Soft breathing lamp glow pulse\n        pulse = 0.5 + 0.5 * math.sin(t_sec * 0.95)\n        pr = int(shade_r * (1.35 + 0.16 * pulse))\n        ov.ellipse([lx - pr, ly - pr, lx + pr, ly + pr], fill=(*pal[\"glow\"], int(24 + 22 * pulse)))\n\n        # Tranquil water pool reflection horizon\n        ov.rectangle([0, water_top, w, h], fill=(10, 14, 28, 128))\n        ov.line([(0, water_top), (w, water_top)], fill=(*pal[\"glow\"], 95), width=2)\n\n        # Spawn musical ripple every ~0.85s\n        if f % max(10, int(fps * 0.85)) == 0:\n            rx = float(rng.uniform(w * 0.14, w * 0.86))\n            ry = float(rng.uniform(water_top + 28, h * 0.86))\n            ripples.append([rx, ry, 0.0, float(rng.uniform(75.0, 155.0))])\n            pan = (rx / float(w)) * 2.0 - 1.0\n            add_stereo_impulse(audio_buf, t_sec, synth_water_droplet(rng), pan, rng.uniform(0.18, 0.30))\n\n        # Update & draw ripples\n        next_ripples = []\n        for rp in ripples:\n            rp[2] += 1.0 / float(fps)\n            life = rp[2] / 2.2\n            if life < 1.0:\n                rad = 10.0 + life * rp[3]\n                alpha = int((1.0 - life) ** 1.4 * 190)\n                ov.ellipse(\n                    [rp[0] - rad, rp[1] - rad * 0.34, rp[0] + rad, rp[1] + rad * 0.34],\n                    outline=(*pal[\"accent2\"], alpha),\n                    width=3,\n                )\n                if life > 0.18:\n                    rad2 = rad * 0.62\n                    ov.ellipse(\n                        [rp[0] - rad2, rp[1] - rad2 * 0.34, rp[0] + rad2, rp[1] + rad2 * 0.34],\n                        outline=(*pal[\"glow\"], int(alpha * 0.65)),\n                        width=2,\n                    )\n                next_ripples.append(rp)\n        ripples = next_ripples\n\n        # Falling raindrops\n        for st in streaks:\n            st[1] += st[2]\n            st[0] -= st[2] * 0.12\n            if st[1] > water_top:\n                st[1] = rng.uniform(-60, -10)\n                st[0] = rng.uniform(0, w + 80)\n            ov.line([(st[0], st[1]), (st[0] - st[3] * 0.12, st[1] + st[3])], fill=(210, 228, 255, 95), width=2)\n\n        # Warm floating bokeh fireflies\n        for mt in motes:\n            mt[1] -= mt[2] * 0.45\n            mt[0] += math.sin(t_sec * 1.1 + mt[3]) * 0.6\n            if mt[1] < 0:\n                mt[1] = h * 0.85\n            r_m = 4 + int(2 * math.sin(t_sec * 2.0 + mt[3]))\n            ov.ellipse([mt[0] - r_m, mt[1] - r_m, mt[0] + r_m, mt[1] + r_m], fill=(*pal[\"glow\"], 95))\n\n        draw_top_prompt_banner(frame, hook_text, \"Cozy Rain & Warm Lamp ASMR\", pal, is_vertical)\n        draw_bottom_progress(frame, f / float(max(1, total_frames - 1)), cta_text, pal, is_vertical)\n        ffmpeg.stdin.write(frame.tobytes())\n\n    ffmpeg.stdin.close()\n    ffmpeg.wait()\n    save_wav_stereo(wav_path, audio_buf)\n    mux_video_audio(out_mp4 + \".video.mp4\", wav_path, out_mp4)\n\n\n# ---------------------------------------------------------------------------\n# 7. ASMR ENGINE 4: HYPNOTIC CRYSTAL PENDULUM SYNC & KALIMBA TAPS\n# ---------------------------------------------------------------------------\ndef render_crystal_pendulum_segment(\n    out_mp4: str,\n    w: int,\n    h: int,\n    fps: int,\n    duration_sec: float,\n    palette_name: str,\n    ambient_layer: str,\n    hook_text: str,\n    cta_text: str,\n    seed: int,\n) -> None:\n    rng = np.random.default_rng(seed)\n    pal = PALETTES.get(palette_name, PALETTES[\"lavender-mist\"])\n    is_vertical = h > w\n\n    base_img = create_studio_backdrop(w, h, pal)\n    total_frames = int(duration_sec * fps)\n    audio_buf = build_ambient_bed(duration_sec, ambient_layer, rng)\n    wav_path = out_mp4 + \".wav\"\n\n    # Relaxing C-major pentatonic scale across 12 pendulums\n    scale_hz = [261.63, 293.66, 329.63, 392.00, 440.00, 523.25, 587.33, 659.25, 783.99, 880.00, 1046.50, 1174.66]\n    num_balls = 12\n    # All pendulums re-sync cleanly at cycle_sec (e.g. ~45s) for irresistible watch-to-end climax!\n    cycle_sec = max(30.0, min(60.0, duration_sec * 0.82))\n    base_osc = 14.0\n\n    # Pre-synthesize kalimba notes once\n    note_waves = [synth_kalimba_note(f) for f in scale_hz]\n    prev_signs = [1.0] * num_balls\n    flash_timers = [0.0] * num_balls\n\n    ffmpeg = subprocess.Popen(\n        [\n            \"ffmpeg\", \"-y\", \"-loglevel\", \"error\",\n            \"-f\", \"rawvideo\", \"-vcodec\", \"rawvideo\",\n            \"-pix_fmt\", \"rgb24\", \"-s\", f\"{w}x{h}\", \"-r\", str(fps),\n            \"-i\", \"-\",\n            \"-c:v\", \"libx264\", \"-preset\", \"veryfast\", \"-crf\", \"21\",\n            \"-pix_fmt\", \"yuv420p\",\n            out_mp4 + \".video.mp4\",\n        ],\n        stdin=subprocess.PIPE,\n    )\n\n    pivot_x = w * 0.5\n    pivot_y = h * (0.20 if is_vertical else 0.14)\n    min_len = h * (0.20 if is_vertical else 0.22)\n    max_len = h * (0.62 if is_vertical else 0.70)\n    max_angle = 0.58 if is_vertical else 0.72\n\n    for f in range(total_frames):\n        t_sec = f / float(fps)\n        frame = base_img.copy()\n        ov = ImageDraw.Draw(frame, \"RGBA\")\n\n        # Draw soft resonance guide arcs\n        for i in range(num_balls):\n            L = min_len + (max_len - min_len) * (i / float(num_balls - 1))\n            ov.arc(\n                [pivot_x - L, pivot_y - L, pivot_x + L, pivot_y + L],\n                start=90 - int(math.degrees(max_angle)),\n                end=90 + int(math.degrees(max_angle)),\n                fill=(255, 255, 255, 28),\n                width=2,\n            )\n\n        # Center chime bar\n        ov.line([(pivot_x, pivot_y + min_len - 20), (pivot_x, pivot_y + max_len + 20)], fill=(*pal[\"accent\"], 95), width=4)\n\n        pts_chain: List[Tuple[float, float]] = []\n        for i in range(num_balls):\n            L = min_len + (max_len - min_len) * (i / float(num_balls - 1))\n            freq = (base_osc + i) / cycle_sec\n            angle = max_angle * math.cos(2.0 * math.pi * freq * t_sec)\n            bx = pivot_x + L * math.sin(angle)\n            by = pivot_y + L * math.cos(angle)\n            pts_chain.append((bx, by))\n\n            # Trigger kalimba tap when pendulum crosses center resonance bar\n            sign = 1.0 if angle >= 0 else -1.0\n            if sign != prev_signs[i] and f > 2:\n                flash_timers[i] = 1.0\n                pan = ((i / float(num_balls - 1)) * 1.4 - 0.7) * sign\n                add_stereo_impulse(audio_buf, t_sec, note_waves[i], pan, 0.16)\n            prev_signs[i] = sign\n            flash_timers[i] = max(0.0, flash_timers[i] - 1.8 / float(fps))\n\n            # String & luminous crystal orb\n            ov.line([(pivot_x, pivot_y), (bx, by)], fill=(255, 255, 255, 55), width=2)\n            glow_r = int(28 + 20 * flash_timers[i])\n            blend = i / float(num_balls - 1)\n            cr = int(pal[\"accent\"][0] * (1.0 - blend) + pal[\"accent2\"][0] * blend)\n            cg = int(pal[\"accent\"][1] * (1.0 - blend) + pal[\"accent2\"][1] * blend)\n            cb = int(pal[\"accent\"][2] * (1.0 - blend) + pal[\"accent2\"][2] * blend)\n            ov.ellipse([bx - glow_r, by - glow_r, bx + glow_r, by + glow_r], fill=(cr, cg, cb, int(55 + 115 * flash_timers[i])))\n            orb_r = 16 if is_vertical else 18\n            ov.ellipse([bx - orb_r, by - orb_r, bx + orb_r, by + orb_r], fill=(cr, cg, cb, 245), outline=(255, 255, 255, 220), width=2)\n            ov.ellipse([bx - orb_r * 0.45, by - orb_r * 0.55, bx - orb_r * 0.05, by - orb_r * 0.15], fill=(255, 255, 255, 230))\n\n        # Connecting harmonic curve between orbs\n        if len(pts_chain) > 1:\n            ov.line(pts_chain, fill=(*pal[\"text\"], 110), width=3)\n\n        sync_remaining = max(0, int(cycle_sec - (t_sec % cycle_sec)))\n        stage_lbl = \"Perfect Harmony Sync!\" if sync_remaining <= 1 else f\"Full Sync in {sync_remaining}s  •  Pentatonic ASMR\"\n        draw_top_prompt_banner(frame, hook_text, stage_lbl, pal, is_vertical)\n        draw_bottom_progress(frame, f / float(max(1, total_frames - 1)), cta_text, pal, is_vertical)\n        ffmpeg.stdin.write(frame.tobytes())\n\n    ffmpeg.stdin.close()\n    ffmpeg.wait()\n    save_wav_stereo(wav_path, audio_buf)\n    mux_video_audio(out_mp4 + \".video.mp4\", wav_path, out_mp4)\n\n\ndef mux_video_audio(video_mp4: str, wav_path: str, out_mp4: str) -> None:\n    subprocess.run(\n        [\n            \"ffmpeg\", \"-y\", \"-loglevel\", \"error\",\n            \"-i\", video_mp4,\n            \"-i\", wav_path,\n            \"-c:v\", \"copy\",\n            \"-af\", \"loudnorm=I=-16:TP=-1.5:LRA=11\",\n            \"-c:a\", \"aac\", \"-b:a\", \"192k\", \"-ar\", \"48000\",\n            \"-shortest\", \"-movflags\", \"+faststart\",\n            out_mp4,\n        ],\n        check=True,\n    )\n    for tmp in (video_mp4, wav_path):\n        if os.path.exists(tmp):\n            os.remove(tmp)\n\n\n# ---------------------------------------------------------------------------\n# 8. HIGH-CTR CUSTOM 1280x720 HD THUMBNAIL GENERATOR (FOR LONG VIDEOS)\n# ---------------------------------------------------------------------------\ndef generate_long_thumbnail(out_jpg: str, headline: str, subtitle: str, palette_name: str) -> None:\n    pal = PALETTES.get(palette_name, PALETTES[\"rose-quartz\"])\n    w, h = 1280, 720\n    img = create_studio_backdrop(w, h, pal)\n    draw = ImageDraw.Draw(img, \"RGBA\")\n\n    # Decorative luminous ASMR magnetic beads cluster on right half\n    bead_sprite = create_chrome_bead_sprite(22, pal[\"accent\"])\n    bx_off = int(w * 0.62)\n    by_off = int(h * 0.16)\n    draw.rounded_rectangle([bx_off - 30, by_off - 30, w - 55, h - 75], radius=34, fill=(*pal[\"board_outer\"], 235), outline=(*pal[\"board_rim\"], 255), width=5)\n    heart = build_pattern_strokes(\"HEART\")[0]\n    for (nx, ny) in resample_polyline(heart, step=0.045):\n        px = int(bx_off + 20 + nx * (w - bx_off - 120))\n        py = int(by_off + 15 + ny * (h - by_off - 135))\n        img.paste(bead_sprite, (px - 26, py - 26), bead_sprite)\n\n    # Clean high-contrast left editorial headline\n    font_big = load_font(66)\n    font_sub = load_font(34)\n    font_badge = load_font(26)\n\n    draw.rounded_rectangle([64, 72, 396, 126], radius=16, fill=(*pal[\"accent\"], 235))\n    draw.text((230, 99), \"48kHz BINAURAL ASMR\", font=font_badge, fill=(18, 12, 24), anchor=\"mm\")\n\n    words = headline.strip().split()\n    lines: List[str] = []\n    cur = \"\"\n    for wd in words:\n        cand = f\"{cur} {wd}\".strip()\n        if len(cand) <= 18:\n            cur = cand\n        else:\n            if cur:\n                lines.append(cur)\n            cur = wd\n    if cur:\n        lines.append(cur)\n    lines = lines[:3]\n\n    y_cursor = 205\n    for ln in lines:\n        draw.text((68, y_cursor + 4), ln, font=font_big, fill=(0, 0, 0, 180))\n        draw.text((64, y_cursor), ln, font=font_big, fill=pal[\"text\"])\n        y_cursor += 86\n\n    draw.text((64, h - 110), subtitle[:42], font=font_sub, fill=pal[\"accent2\"])\n    img.convert(\"RGB\").save(out_jpg, quality=94)\n\n\ndef concat_chapters(chapter_files: List[str], out_mp4: str) -> None:\n    list_file = out_mp4 + \".chapters.txt\"\n    with open(list_file, \"w\", encoding=\"utf-8\") as f:\n        for cf in chapter_files:\n            f.write(f\"file '{os.path.abspath(cf)}'\\n\")\n    subprocess.run(\n        [\n            \"ffmpeg\", \"-y\", \"-loglevel\", \"error\",\n            \"-f\", \"concat\", \"-safe\", \"0\", \"-i\", list_file,\n            \"-c:v\", \"libx264\", \"-preset\", \"veryfast\", \"-crf\", \"21\",\n            \"-c:a\", \"aac\", \"-b:a\", \"192k\", \"-ar\", \"48000\",\n            \"-movflags\", \"+faststart\",\n            out_mp4,\n        ],\n        check=True,\n    )\n    os.remove(list_file)\n    for cf in chapter_files:\n        if os.path.exists(cf):\n            os.remove(cf)\n\n\ndef main() -> None:\n    parser = argparse.ArgumentParser()\n    parser.add_argument(\"--plan\", required=True, help=\"Path to JSON render plan\")\n    parser.add_argument(\"--out\", required=True, help=\"Output MP4 path\")\n    parser.add_argument(\"--thumb\", default=\"\", help=\"Optional output JPG thumbnail path\")\n    args = parser.parse_args()\n\n    with open(args.plan, \"r\", encoding=\"utf-8\") as f:\n        plan = json.load(f)\n\n    fmt = plan.get(\"format\", \"short\")\n    w = 1080 if fmt == \"short\" else 1920\n    h = 1920 if fmt == \"short\" else 1080\n    fps = 24\n    seed = int(plan.get(\"seed\", random.randint(1000, 999999)))\n\n    if fmt == \"short\":\n        style = plan.get(\"style\", \"magnetic-board\")\n        duration = float(plan.get(\"durationSec\", 75))\n        pal = plan.get(\"palette\", \"rose-quartz\")\n        ambient = plan.get(\"ambientLayer\", \"soft-rain\")\n        hook = plan.get(\"hookPrompt\", \"Comment your lucky number!\")\n        cta = plan.get(\"ctaText\", \"Which number next? Comment below\")\n        patterns = plan.get(\"patterns\", [\"7\", \"HEART\", \"77\", \"STAR\"])\n\n        print(f\"Rendering 9:16 ASMR Short ({style}, {duration}s, palette={pal})...\", flush=True)\n        if style == \"kinetic-sand\":\n            render_kinetic_sand_segment(args.out, w, h, fps, duration, pal, ambient, hook, cta, seed)\n        elif style == \"rain-lamp\":\n            render_rain_lamp_segment(args.out, w, h, fps, duration, pal, hook, cta, seed)\n        elif style == \"crystal-pendulum\":\n            render_crystal_pendulum_segment(args.out, w, h, fps, duration, pal, ambient, hook, cta, seed)\n        else:\n            render_magnetic_board_segment(args.out, w, h, fps, duration, pal, ambient, patterns, hook, cta, seed)\n    else:\n        chapters = plan.get(\"chapters\", [])\n        if not chapters:\n            chapters = [\n                {\"style\": \"magnetic-board\", \"durationSec\": 90, \"palette\": \"rose-quartz\", \"patterns\": [\"1\", \"HEART\", \"7\", \"STAR\"], \"hookPrompt\": \"Chapter 1 • Magnetic Bead Board ASMR\"},\n                {\"style\": \"rain-lamp\", \"durationSec\": 90, \"palette\": \"midnight-gold\", \"hookPrompt\": \"Chapter 2 • Cozy Rain & Bedside Lamp\"},\n                {\"style\": \"kinetic-sand\", \"durationSec\": 90, \"palette\": \"matcha-mint\", \"hookPrompt\": \"Chapter 3 • Velvet Kinetic Sand Carving\"},\n                {\"style\": \"crystal-pendulum\", \"durationSec\": 90, \"palette\": \"lavender-mist\", \"hookPrompt\": \"Chapter 4 • Crystal Pendulum Harmony\"},\n                {\"style\": \"magnetic-board\", \"durationSec\": 90, \"palette\": \"lavender-mist\", \"patterns\": [\"MOON\", \"INFINITY\", \"CROWN\", \"DIAMOND\"], \"hookPrompt\": \"Chapter 5 • Calm Geometric Patterns\"},\n                {\"style\": \"rain-lamp\", \"durationSec\": 90, \"palette\": \"rose-quartz\", \"hookPrompt\": \"Chapter 6 • Deep Sleep Rain Fade-Out\"},\n            ]\n        ambient = plan.get(\"ambientLayer\", \"soft-rain\")\n        cta = plan.get(\"ctaText\", \"Headphones Recommended • Deep Sleep & Study ASMR\")\n        chapter_files: List[str] = []\n        for idx, ch in enumerate(chapters):\n            ch_out = f\"{args.out}.ch{idx}.mp4\"\n            st = ch.get(\"style\", \"magnetic-board\")\n            dur = float(ch.get(\"durationSec\", 90))\n            pal = ch.get(\"palette\", \"rose-quartz\")\n            hook = ch.get(\"hookPrompt\", f\"Chapter {idx + 1} • Relaxing ASMR\")\n            pats = ch.get(\"patterns\", [\"7\", \"HEART\", \"STAR\", \"MOON\"])\n            print(f\"Rendering 16:9 Long Chapter {idx + 1}/{len(chapters)} ({st}, {dur}s, {pal})...\", flush=True)\n            if st == \"kinetic-sand\":\n                render_kinetic_sand_segment(ch_out, w, h, fps, dur, pal, ambient, hook, cta, seed + idx * 31)\n            elif st == \"rain-lamp\":\n                render_rain_lamp_segment(ch_out, w, h, fps, dur, pal, hook, cta, seed + idx * 31)\n            elif st == \"crystal-pendulum\":\n                render_crystal_pendulum_segment(ch_out, w, h, fps, dur, pal, ambient, hook, cta, seed + idx * 31)\n            else:\n                render_magnetic_board_segment(ch_out, w, h, fps, dur, pal, ambient, pats, hook, cta, seed + idx * 31)\n            chapter_files.append(ch_out)\n\n        print(\"Stitching monetizable 16:9 multi-chapter ASMR Long Video...\", flush=True)\n        concat_chapters(chapter_files, args.out)\n\n        if args.thumb:\n            generate_long_thumbnail(\n                args.thumb,\n                plan.get(\"thumbnailHeadline\", \"DEEP CALM ASMR\"),\n                plan.get(\"thumbnailSubtitle\", \"Magnetic Board • Rain • Sleep\"),\n                plan.get(\"palette\", \"rose-quartz\"),\n            )\n\n    print(f\"ASMR render complete: {args.out}\", flush=True)\n\n\nif __name__ == \"__main__\":\n    main()\n";

const ENABLED_STYLES = (process.env.ASMR_STYLES || 'magnetic-board,kinetic-sand,rain-lamp,crystal-pendulum')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const AMBIENT_LAYER = (process.env.ASMR_AMBIENT_LAYER || 'soft-rain').trim();
const PALETTE_MODE = (process.env.ASMR_PALETTE_MODE || 'rotate-luxury').trim();
const SHORT_DURATION_SEC = Math.max(65, Math.min(110, Number(process.env.SHORT_DURATION_SEC || '75')));
const LONG_DURATION_SEC = Math.max(510, Math.min(720, Number(process.env.LONG_DURATION_SEC || '540')));
const INTERACTIVE_PROMPTS = (process.env.INTERACTIVE_PROMPTS || 'true').trim().toLowerCase() !== 'false';
const AUTO_THUMBNAIL = (process.env.AUTO_THUMBNAIL || 'true').trim().toLowerCase() !== 'false';
const VISIBILITY = process.env.UPLOAD_VISIBILITY || 'public';

const LUXURY_PALETTES = ['rose-quartz', 'lavender-mist', 'matcha-mint', 'midnight-gold'];
const ALL_PATTERN_POOL = [
  ['7', '77', 'HEART', '777'],
  ['1', '2', '3', 'STAR'],
  ['8', 'INFINITY', '88', 'CROWN'],
  ['5', 'MOON', '55', 'DIAMOND'],
  ['9', 'SPIRAL', '99', 'BUTTERFLY'],
  ['4', 'SMILE', '44', 'HEART'],
  ['3', 'CROWN', '33', 'STAR'],
  ['6', 'DIAMOND', '66', 'MOON'],
  ['2', 'BUTTERFLY', '22', 'INFINITY'],
  ['0', 'STAR', '100', 'HEART'],
];

function loadHistory() {
  if (!fs.existsSync(HISTORY_FILE)) {
    return { uploadedClipKeys: [], runCount: 0, recentTitles: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
    return {
      uploadedClipKeys: Array.isArray(parsed.uploadedClipKeys) ? parsed.uploadedClipKeys : [],
      runCount: Number(parsed.runCount || parsed.uploadedClipKeys?.length || 0),
      recentTitles: Array.isArray(parsed.recentTitles) ? parsed.recentTitles.slice(-25) : [],
    };
  } catch {
    return { uploadedClipKeys: [], runCount: 0, recentTitles: [] };
  }
}

function saveHistory(data) {
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(data, null, 2));
}

function cleanupTempFiles() {
  for (const file of ['render-plan.json', 'output_asmr.mp4', 'thumbnail.jpg', RENDERER_FILE]) {
    try {
      if (fs.existsSync(file)) fs.unlinkSync(file);
    } catch {
      // Ignore cleanup errors
    }
  }
}

function resolveVideoFormat(history) {
  const manual = (process.env.MANUAL_FORMAT || '').trim().toLowerCase();
  if (manual === 'short' || manual === 'long') return manual;

  const eventCron = (process.env.GITHUB_EVENT_SCHEDULE || '').trim();
  const longCron = (process.env.LONG_VIDEO_CRON || '').trim();
  if (eventCron && longCron && eventCron === longCron) {
    return 'long';
  }
  if (manual === 'auto') {
    return history.runCount % 4 === 3 ? 'long' : 'short';
  }
  return 'short';
}

function pickPalette(runIdx) {
  if (PALETTE_MODE !== 'rotate-luxury' && LUXURY_PALETTES.includes(PALETTE_MODE)) {
    return PALETTE_MODE;
  }
  return LUXURY_PALETTES[runIdx % LUXURY_PALETTES.length];
}

function formatChapterTimestamp(sec) {
  const m = Math.floor(sec / 60);
  const s = String(Math.floor(sec % 60)).padStart(2, '0');
  return `${m}:${s}`;
}

function buildFallbackPlan(format, runIdx) {
  const styles = ENABLED_STYLES.length ? ENABLED_STYLES : ['magnetic-board', 'kinetic-sand', 'rain-lamp', 'crystal-pendulum'];
  const palette = pickPalette(runIdx);

  if (format === 'short') {
    const style = styles[runIdx % styles.length];
    const patterns = ALL_PATTERN_POOL[runIdx % ALL_PATTERN_POOL.length];
    const luckyNum = patterns[0];

    const presets = {
      'magnetic-board': {
        hookPrompt: `Comment your lucky number! (${luckyNum}?)`,
        ctaText: 'Which number or shape next? Comment below',
        title: `Comment Your Lucky Number! ✨ Satisfying Magnetic Board ASMR #${runIdx + 1} #Shorts`,
        description: `Watch the 3D chrome beads pop up in 48kHz binaural ASMR! Today's sequence: ${patterns.join(' -> ')} with full magnetic wave erase.\n\nComment YOUR lucky number or birth digit for tomorrow's video!\n\n#Shorts #ASMR #MagneticBoard #OddlySatisfying #CalmASMR`,
        tags: ['asmr', 'magnetic board asmr', 'oddly satisfying', 'relaxing sounds', 'shorts', 'calm asmr', 'binaural asmr'],
      },
      'kinetic-sand': {
        hookPrompt: 'Turn volume UP for crisp sand crunch!',
        ctaText: 'Rate this ASMR texture 1 to 10 below',
        title: `Oddly Satisfying Velvet Kinetic Sand Carving ASMR ✨ Deep Crunch #Shorts`,
        description: `4 satisfying kinetic sand carving passes (waves, spiral, chevron & zen ripples) with 48kHz stereo granular crunch.\n\nRate how relaxing this felt from 1 to 10 in the comments!\n\n#Shorts #ASMR #KineticSand #Satisfying #RelaxingASMR`,
        tags: ['asmr', 'kinetic sand', 'sand carving', 'oddly satisfying', 'sleep asmr', 'shorts', 'tactile asmr'],
      },
      'rain-lamp': {
        hookPrompt: 'Take 1 slow deep breath with me...',
        ctaText: 'Comment your bedtime hour below',
        title: `Cozy Glowing Lamp & Soft Rain Ripples ASMR 🌧️ Instant Calm #Shorts`,
        description: `Pause your scrolling for 75 seconds of warm bedside lamp glow, gentle rain streaks, and 48kHz stereo water ripples.\n\nHeadphones recommended for instant stress relief.\n\n#Shorts #ASMR #RainSounds #SleepASMR #CozyVibes`,
        tags: ['asmr', 'rain sounds', 'cozy lamp', 'sleep asmr', 'anxiety relief', 'shorts', 'relaxing'],
      },
      'crystal-pendulum': {
        hookPrompt: 'Wait until all 12 sync in harmony!',
        ctaText: 'Did you stay until full sync? Comment YES',
        title: `Wait Until All 12 Sync ✨ Hypnotic Crystal Pendulum & Kalimba ASMR #Shorts`,
        description: `12 luminous crystal pendulums striking relaxing pentatonic kalimba chimes until they align in pure geometric harmony.\n\nHeadphones recommended!\n\n#Shorts #ASMR #OddlySatisfying #Kalimba #Hypnotic`,
        tags: ['asmr', 'pendulum wave', 'kalimba asmr', 'oddly satisfying', 'hypnotic', 'shorts', 'relaxing'],
      },
    };

    const chosen = presets[style] || presets['magnetic-board'];
    return {
      format: 'short',
      style,
      durationSec: SHORT_DURATION_SEC,
      palette,
      ambientLayer: AMBIENT_LAYER,
      patterns,
      hookPrompt: INTERACTIVE_PROMPTS ? chosen.hookPrompt : '',
      ctaText: INTERACTIVE_PROMPTS ? chosen.ctaText : 'Headphones Recommended • 48kHz Binaural ASMR',
      title: chosen.title,
      description: chosen.description,
      tags: chosen.tags,
      seed: 10000 + runIdx * 97,
    };
  }

  // Monetizable 9-12 min Multi-Chapter Long Video (6 chapters)
  const chapterCount = 6;
  const chDur = Math.max(85, Math.round(LONG_DURATION_SEC / chapterCount));
  const chapterTemplates = [
    { style: 'magnetic-board', palette: 'rose-quartz', patterns: ALL_PATTERN_POOL[runIdx % ALL_PATTERN_POOL.length], label: 'Rose Quartz Magnetic Bead Board ASMR' },
    { style: 'rain-lamp', palette: 'midnight-gold', patterns: [], label: 'Cozy Glowing Bedside Lamp & Raindrops' },
    { style: 'kinetic-sand', palette: 'matcha-mint', patterns: [], label: 'Velvet Pastel Kinetic Sand Carving' },
    { style: 'crystal-pendulum', palette: 'lavender-mist', patterns: [], label: 'Luminous Crystal Pendulum & Kalimba Sync' },
    { style: 'magnetic-board', palette: 'lavender-mist', patterns: ALL_PATTERN_POOL[(runIdx + 3) % ALL_PATTERN_POOL.length], label: 'Lavender Magnetic Patterns & Wave Erase' },
    { style: 'rain-lamp', palette: 'rose-quartz', patterns: [], label: 'Deep Sleep Soft Rain Fade-Out' },
  ];

  const chapters = chapterTemplates.map((tpl, idx) => ({
    style: styles.includes(tpl.style) ? tpl.style : styles[idx % styles.length],
    durationSec: chDur,
    palette: tpl.palette,
    patterns: tpl.patterns,
    hookPrompt: `Chapter ${idx + 1} • ${tpl.label}`,
  }));

  const chapterLines = chapters
    .map((ch, i) => `${formatChapterTimestamp(i * chDur)} ${ch.hookPrompt}`)
    .join('\n');

  const mins = Math.round((chDur * chapterCount) / 60);
  return {
    format: 'long',
    durationSec: chDur * chapterCount,
    palette,
    ambientLayer: AMBIENT_LAYER,
    ctaText: 'Headphones Recommended • 48kHz Binaural Deep Calm ASMR',
    chapters,
    thumbnailHeadline: `${mins} MIN DEEP CALM ASMR`,
    thumbnailSubtitle: 'Magnetic Board • Cozy Rain • Sleep',
    title: `${mins} Minutes of Satisfying Magnetic Board, Cozy Rain & Sand ASMR for Deep Sleep & Study (Vol. ${runIdx + 1})`,
    description: `Welcome to your cozy 48kHz binaural ASMR sanctuary! Close your eyes, study, or unwind with ${mins} minutes of 100% original tactile magnetic bead clicks, velvet kinetic sand carving, crystal kalimba chimes, and gentle rain.\n\n⏱️ Chapters:\n${chapterLines}\n\n🎧 Headphones recommended for full Left-to-Right binaural sound.\n💬 Comment which chapter relaxed you the most!\n\n#ASMR #SleepASMR #MagneticBoardASMR #RelaxingSounds #StudyASMR #OddlySatisfying`,
    tags: ['asmr', 'sleep asmr', 'magnetic board asmr', 'rain sounds for sleeping', 'kinetic sand asmr', 'study asmr', 'binaural asmr', 'relaxing video'],
    seed: 50000 + runIdx * 131,
  };
}

async function planAsmrEpisodeWithGemini(format, history) {
  const fallback = buildFallbackPlan(format, history.runCount);
  if (!process.env.GEMINI_API_KEY) return fallback;

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const models = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];
  const recentTitlesText = history.recentTitles.slice(-12).join(' | ') || 'None yet';

  const prompt =
    format === 'short'
      ? `You are a viral YouTube ASMR Shorts producer inspired by top channels like @ASMRCALM.1 (Magnetic Board writing, Kinetic Sand, Cozy Rain Lamp, Crystal Pendulum).
Design ONE fresh, ultra-engaging, high-retention ${SHORT_DURATION_SEC}-second vertical YouTube Short concept.
Style assigned for this run: "${fallback.style}" (palette: "${fallback.palette}").
Previously used titles (DO NOT repeat): ${recentTitlesText}

RETENTION RULES:
- hookPrompt: Short, irresistible 4-7 word interactive question or curiosity prompt shown at top of screen (e.g., "Comment your birth month digit!", "Guess this lucky number!", "Wait for #4 — so satisfying!"). ASCII text only (no emojis in hookPrompt/ctaText so DejaVu font renders crisply).
- ctaText: 5-8 word engagement CTA at bottom (ASCII text only).
- patterns: Exactly 4 items picked from ["0","1","2","3","4","5","6","7","8","9","11","22","33","44","55","77","88","99","777","HEART","STAR","CROWN","INFINITY","DIAMOND","MOON","SPIRAL","BUTTERFLY","SMILE"].
- title: Catchy YouTube Shorts title under 75 chars (emojis allowed here, end with #Shorts).
- description: Warm 2-3 sentence ASMR description + 5 high-reach hashtags (#Shorts #ASMR ...).
- tags: 6-8 SEO tags.`
      : `You are a viral YouTube ASMR Long-Form producer creating a ${Math.round(LONG_DURATION_SEC / 60)}-minute 6-chapter relaxing ASMR video for sleep, study, and deep calm (unlocking 4,000 watch hours & mid-roll monetization).
Previously used titles (DO NOT repeat): ${recentTitlesText}

REQUIREMENTS:
- title: High-CTR soothing YouTube title under 85 characters (e.g., "9 Minutes of Magnetic Board & Cozy Rain ASMR for Instant Deep Sleep").
- thumbnailHeadline: 3-5 bold uppercase ASCII words for the custom HD thumbnail (e.g., "9 MIN SLEEP ASMR").
- thumbnailSubtitle: Short 3-5 word ASCII subtitle (e.g., "Magnetic Board • Soft Rain").
- descriptionIntro: Warm 2-sentence intro inviting viewers to relax with headphones and comment their favorite chapter.
- tags: 8-10 high-search ASMR SEO tags.`;

  for (const model of models) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema:
            format === 'short'
              ? {
                  type: Type.OBJECT,
                  properties: {
                    hookPrompt: { type: Type.STRING },
                    ctaText: { type: Type.STRING },
                    patterns: { type: Type.ARRAY, items: { type: Type.STRING } },
                    title: { type: Type.STRING },
                    description: { type: Type.STRING },
                    tags: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                }
              : {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    thumbnailHeadline: { type: Type.STRING },
                    thumbnailSubtitle: { type: Type.STRING },
                    descriptionIntro: { type: Type.STRING },
                    tags: { type: Type.ARRAY, items: { type: Type.STRING } },
                  },
                },
        },
      });

      if (response.text) {
        const parsed = JSON.parse(response.text.trim());
        const stripNonAscii = (s) => String(s || '').replace(/[^\x20-\x7E]/g, '').trim();

        if (format === 'short') {
          const validPatterns = Array.isArray(parsed.patterns) && parsed.patterns.length >= 3
            ? parsed.patterns.slice(0, 4).map((p) => String(p).toUpperCase().trim())
            : fallback.patterns;
          return {
            ...fallback,
            hookPrompt: INTERACTIVE_PROMPTS ? (stripNonAscii(parsed.hookPrompt) || fallback.hookPrompt) : '',
            ctaText: INTERACTIVE_PROMPTS ? (stripNonAscii(parsed.ctaText) || fallback.ctaText) : fallback.ctaText,
            patterns: validPatterns,
            title: String(parsed.title || fallback.title).slice(0, 95),
            description: String(parsed.description || fallback.description).slice(0, 1200),
            tags: Array.isArray(parsed.tags) && parsed.tags.length ? parsed.tags.slice(0, 12) : fallback.tags,
          };
        } else {
          const chDur = fallback.chapters[0]?.durationSec || 90;
          const chapterLines = fallback.chapters
            .map((ch, i) => `${formatChapterTimestamp(i * chDur)} ${ch.hookPrompt}`)
            .join('\n');
          const intro = String(parsed.descriptionIntro || 'Unwind with 48kHz binaural ASMR crafted for deep sleep and study focus.').trim();
          return {
            ...fallback,
            title: String(parsed.title || fallback.title).slice(0, 95),
            thumbnailHeadline: stripNonAscii(parsed.thumbnailHeadline).slice(0, 32) || fallback.thumbnailHeadline,
            thumbnailSubtitle: stripNonAscii(parsed.thumbnailSubtitle).slice(0, 40) || fallback.thumbnailSubtitle,
            description: `${intro}\n\n⏱️ Chapters:\n${chapterLines}\n\n🎧 Headphones recommended for full Left-to-Right binaural ASMR.\n💬 Comment which chapter relaxed you most!\n\n#ASMR #SleepASMR #MagneticBoardASMR #RelaxingSounds #StudyASMR`,
            tags: Array.isArray(parsed.tags) && parsed.tags.length ? parsed.tags.slice(0, 12) : fallback.tags,
          };
        }
      }
    } catch (err) {
      console.warn(`Gemini ASMR planner (${model}) fallback triggered:`, err.message || err);
    }
  }

  return fallback;
}

async function uploadToYouTube(videoPath, thumbPath, plan) {
  const oauth2 = new google.auth.OAuth2(
    process.env.YOUTUBE_CLIENT_ID,
    process.env.YOUTUBE_CLIENT_SECRET
  );
  oauth2.setCredentials({ refresh_token: process.env.YOUTUBE_REFRESH_TOKEN });
  const youtube = google.youtube({ version: 'v3', auth: oauth2 });

  const isShort = plan.format === 'short';
  const cleanTitle = isShort && !/#shorts/i.test(plan.title)
    ? `${plan.title.slice(0, 88)} #Shorts`
    : plan.title.slice(0, 96);

  console.log(`Uploading ${isShort ? '9:16 ASMR Short' : '16:9 Monetizable ASMR Long Video'}: "${cleanTitle}"...`);

  const res = await youtube.videos.insert({
    part: ['snippet', 'status'],
    requestBody: {
      snippet: {
        title: cleanTitle,
        description: plan.description,
        tags: plan.tags || ['ASMR', 'Satisfying', 'Relaxing'],
        categoryId: '24', // Entertainment / Relaxation
        defaultLanguage: 'en',
      },
      status: {
        privacyStatus: VISIBILITY,
        selfDeclaredMadeForKids: false,
      },
    },
    media: {
      body: fs.createReadStream(videoPath),
    },
  });

  const videoId = res.data.id;
  console.log(`Uploaded successfully! https://www.youtube.com/${isShort ? 'shorts/' : 'watch?v='}${videoId}`);

  if (!isShort && AUTO_THUMBNAIL && videoId && thumbPath && fs.existsSync(thumbPath)) {
    try {
      await youtube.thumbnails.set({
        videoId,
        media: {
          mimeType: 'image/jpeg',
          body: fs.createReadStream(thumbPath),
        },
      });
      console.log('Uploaded custom 1280x720 HD ASMR thumbnail!');
    } catch (thumbErr) {
      console.warn('Custom thumbnail skipped (verify phone number in YouTube Studio to enable custom thumbnails):', thumbErr.message || thumbErr);
    }
  }

  return videoId;
}

async function run() {
  if (!process.env.YOUTUBE_REFRESH_TOKEN) throw new Error('Missing YOUTUBE_REFRESH_TOKEN secret.');
  if (!process.env.YOUTUBE_CLIENT_ID || !process.env.YOUTUBE_CLIENT_SECRET) {
    throw new Error('Missing YOUTUBE_CLIENT_ID or YOUTUBE_CLIENT_SECRET.');
  }

  cleanupTempFiles();
  const history = loadHistory();
  const format = resolveVideoFormat(history);
  console.log(`=== ClipPulse 24/7 Original ASMR Studio | Format: ${format.toUpperCase()} | Episode #${history.runCount + 1} ===`);

  try {
    const plan = await planAsmrEpisodeWithGemini(format, history);
    fs.writeFileSync(RENDERER_FILE, ASMR_RENDER_PY, 'utf8');
    fs.writeFileSync('render-plan.json', JSON.stringify(plan, null, 2), 'utf8');

    const renderArgs = [RENDERER_FILE, '--plan', 'render-plan.json', '--out', 'output_asmr.mp4'];
    if (format === 'long' && AUTO_THUMBNAIL) {
      renderArgs.push('--thumb', 'thumbnail.jpg');
    }

    execFileSync('python3', renderArgs, { stdio: 'inherit' });

    if (!fs.existsSync('output_asmr.mp4')) {
      throw new Error('ASMR renderer did not produce output_asmr.mp4.');
    }

    const uploadedId = await uploadToYouTube('output_asmr.mp4', 'thumbnail.jpg', plan);
    history.runCount = (history.runCount || 0) + 1;
    history.uploadedClipKeys.push(`asmr-${format}-${uploadedId || Date.now()}`);
    history.recentTitles = [...(history.recentTitles || []), plan.title].slice(-30);
    saveHistory(history);
    console.log(`Episode #${history.runCount} completed & saved to history.json!`);
  } finally {
    cleanupTempFiles();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
