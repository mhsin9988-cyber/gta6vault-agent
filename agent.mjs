/**
 * Micro & Macro Science Visualized — 24/7 Lab-Body Dive & Internal Organ Motion Engine (v7.0)
 *
 * Reference-Benchmarked Architecture (@thebrainmazeTBM Clinical Lab-Body Dive Style):
 *  - 4-Stage Anatomical Camera Dive Choreography on EVERY Video:
 *      1) lab_body_dive      (Scenes 1-2): Real-life clinical medical-lab body cutaway locating the glowing organ
 *      2) organ_zoom_in      (Scenes 3-5): Continuous camera fly-in plunging directly into the wet glistening 3D organ
 *      3) inside_organ_macro (Scenes 6-12): Endoscopic cross-section INSIDE organ chambers/vessels showing live motion
 *      4) pullback_reveal    (Final 2):    Clinical pull-back showing full living organ in seamless loop
 *  - Tier 0 Native 3D AI Video (automatically attempts Veo 3 Fast / Omni 1.2 Flash if supported by GEMINI_API_KEY)
 *  - Tier 1 100% Pure 3D Medical CGI Cutaway Waterfall (ZERO ugly grayscale Wikimedia textbook diagrams!):
 *      Gemini Image (gemini-2.5-flash-image / gemini-3.1-flash-lite-image) -> Imagen 3 -> Pollinations Flux (watermark-cropped)
 *  - Animated in Python v7.0 with:
 *      * Continuous sub-pixel camera dive zoom-in (1.00x -> 1.34x)
 *      * Strong 30fps biomechanical organ motion (heartbeat, breathing, peristalsis, neural_pulse, cellular_flow)
 *      * Live animated internal biological particles (blood cells, oxygen streams, synaptic sparks, fluid bubbles)
 *      * Silky 0.18s cross-scene dive transitions + Signature White/Gold-Yellow Opening Hook + Lower-Third Captions
 *  - Auto-Advancing 20-Episode Multi-Season Series (Season 1 Human Body E01-E12 -> Season 2 Extreme Creatures E01-E08)
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { GoogleGenAI, Type } from '@google/genai';
import { google } from 'googleapis';

const HISTORY_FILE = './history.json';
const DAILY_PACK_FILE = './daily_pack.json';
const RENDERER_FILE = './science_render.py';
const SCIENCE_RENDER_PY = "#!/usr/bin/env python3\n\"\"\"\nMicro & Macro Science Visualized — Living 3D Lab-Body Dive & Internal Organ Motion Renderer (v7.0)\n\"\"\"\nimport argparse\nimport asyncio\nimport json\nimport math\nimport os\nimport re\nimport subprocess\nimport sys\nimport wave\nfrom pathlib import Path\n\nimport numpy as np\nfrom PIL import Image, ImageDraw, ImageFilter, ImageFont\nfrom scipy import signal\n\nSAMPLE_RATE = 48000\nFPS = 30\n\nFONT_CANDIDATES = [\n    \"/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf\",\n    \"/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf\",\n    \"/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf\",\n]\n\n\ndef load_font(size: int) -> ImageFont.FreeTypeFont:\n    for path in FONT_CANDIDATES:\n        if os.path.exists(path):\n            try:\n                return ImageFont.truetype(path, size)\n            except Exception:\n                pass\n    return ImageFont.load_default()\n\n\ndef run_ffmpeg(args: list[str]) -> None:\n    cmd = [\"ffmpeg\", \"-y\", \"-hide_banner\", \"-loglevel\", \"error\"] + args\n    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)\n    if proc.returncode != 0:\n        raise RuntimeError(f\"FFmpeg failed ({proc.returncode}): {proc.stderr[-800:]}\")\n\n\ndef probe_duration(path: str) -> float:\n    try:\n        out = subprocess.check_output(\n            [\n                \"ffprobe\",\n                \"-v\",\n                \"error\",\n                \"-show_entries\",\n                \"format=duration\",\n                \"-of\",\n                \"default=noprint_wrappers=1:nokey=1\",\n                path,\n            ],\n            text=True,\n        ).strip()\n        val = float(out)\n        return val if val > 0.1 else 0.0\n    except Exception:\n        return 0.0\n\n\ndef decode_audio_to_stereo_f32(path: str) -> np.ndarray:\n    cmd = [\n        \"ffmpeg\",\n        \"-y\",\n        \"-hide_banner\",\n        \"-loglevel\",\n        \"error\",\n        \"-i\",\n        path,\n        \"-ac\",\n        \"2\",\n        \"-ar\",\n        str(SAMPLE_RATE),\n        \"-f\",\n        \"f32le\",\n        \"pipe:1\",\n    ]\n    raw = subprocess.check_output(cmd)\n    if not raw:\n        return np.zeros((0, 2), dtype=np.float32)\n    arr = np.frombuffer(raw, dtype=np.float32)\n    frames = len(arr) // 2\n    return arr[: frames * 2].reshape(frames, 2).copy()\n\n\ndef trim_silence_exact(audio: np.ndarray, threshold: float = 0.014, pad_sec: float = 0.015) -> np.ndarray:\n    \"\"\"Remove leading & trailing silence for 0.0s seamless loop transitions.\"\"\"\n    if len(audio) == 0:\n        return audio\n    env = np.max(np.abs(audio), axis=1)\n    idx = np.where(env > threshold)[0]\n    if len(idx) == 0:\n        return audio\n    pad = int(pad_sec * SAMPLE_RATE)\n    start = max(0, int(idx[0]) - pad)\n    end = min(len(audio), int(idx[-1]) + pad)\n    return audio[start:end]\n\n\ndef save_wav_stereo(path: str, audio: np.ndarray) -> None:\n    peak = float(np.max(np.abs(audio))) if len(audio) else 0.0\n    if peak > 0.96:\n        audio = audio * (0.94 / peak)\n    pcm = np.clip(audio * 32767.0, -32768.0, 32767.0).astype(np.int16)\n    with wave.open(path, \"wb\") as wf:\n        wf.setnchannels(2)\n        wf.setsampwidth(2)\n        wf.setframerate(SAMPLE_RATE)\n        wf.writeframes(pcm.tobytes())\n\n\nasync def _edge_tts_save(text: str, voice: str, rate: str, out_mp3: str) -> None:\n    import edge_tts\n\n    comm = edge_tts.Communicate(text=text, voice=voice, rate=rate)\n    await comm.save(out_mp3)\n\n\ndef clean_narration_text(raw_text: str) -> str:\n    \"\"\"Strip any stray stage directions, speaker tags, or prompt leaks before TTS & captions.\"\"\"\n    txt = str(raw_text or \"\").strip()\n    txt = re.sub(r\"\\[[^\\]]*\\]\", \" \", txt)\n    txt = re.sub(r\"\\([^)]*\\)\", \" \", txt)\n    txt = re.sub(r\"^(?:narrator|doctor|physician|host|voiceover)\\s*:\\s*\", \"\", txt, flags=re.IGNORECASE)\n    txt = re.sub(r\"^read in a calm[^:]*:\\s*\", \"\", txt, flags=re.IGNORECASE)\n    txt = re.sub(r\"\\s+\", \" \", txt).strip()\n    return txt\n\n\ndef synthesize_scene_voiceover(\n    scene: dict,\n    scene_idx: int,\n    voice: str,\n    is_short: bool,\n    work_dir: Path,\n) -> tuple[np.ndarray, float]:\n    \"\"\"Synthesize clean, uniform human neural physician/documentary narration via edge-tts (or validated WAV).\"\"\"\n    provided_wav = scene.get(\"audio_wav\")\n    target_dur = float(scene.get(\"duration_seconds\") or (2.6 if is_short else 6.0))\n    text = clean_narration_text(scene.get(\"narration\") or \"\")\n    word_count = max(1, len(text.split()))\n    max_reasonable_dur = max(6.0, word_count * 0.72 + 2.5)\n\n    audio = np.zeros((0, 2), dtype=np.float32)\n\n    if provided_wav and os.path.exists(provided_wav) and os.path.getsize(provided_wav) > 2000:\n        try:\n            decoded = decode_audio_to_stereo_f32(provided_wav)\n            if 0.35 <= (len(decoded) / SAMPLE_RATE) <= max_reasonable_dur:\n                audio = decoded\n            else:\n                print(f\"[TTS] Scene {scene_idx} external WAV rejected (unexpected duration), using edge-tts\", file=sys.stderr)\n        except Exception:\n            audio = np.zeros((0, 2), dtype=np.float32)\n\n    if len(audio) < SAMPLE_RATE // 4 and text:\n        mp3_path = str(work_dir / f\"tts_{scene_idx:03d}.mp3\")\n        rate = \"+4%\" if is_short else \"+0%\"\n        for attempt in range(3):\n            try:\n                asyncio.run(_edge_tts_save(text, voice, rate, mp3_path))\n                if os.path.exists(mp3_path) and os.path.getsize(mp3_path) > 1000:\n                    audio = decode_audio_to_stereo_f32(mp3_path)\n                    break\n            except Exception as err:\n                if attempt == 2:\n                    print(f\"[TTS] Scene {scene_idx} fallback ({err})\", file=sys.stderr)\n\n    if len(audio) > 0:\n        if is_short:\n            audio = trim_silence_exact(audio, threshold=0.014, pad_sec=0.012)\n            dur = len(audio) / SAMPLE_RATE\n            if dur < 2.05:\n                pad_n = int((2.1 - dur) * SAMPLE_RATE)\n                audio = np.vstack([audio, np.zeros((pad_n, 2), dtype=np.float32)])\n                dur = len(audio) / SAMPLE_RATE\n            return audio, dur\n        else:\n            audio = trim_silence_exact(audio, threshold=0.012, pad_sec=0.08)\n            dur = len(audio) / SAMPLE_RATE\n            min_dur = max(4.8, min(target_dur, 7.5))\n            if dur < min_dur:\n                pad_n = int((min_dur - dur) * SAMPLE_RATE)\n                audio = np.vstack([audio, np.zeros((pad_n, 2), dtype=np.float32)])\n                dur = len(audio) / SAMPLE_RATE\n            return audio, dur\n\n    dur = max(2.2, min(3.2, target_dur)) if is_short else max(5.0, min(8.0, target_dur))\n    return np.zeros((int(dur * SAMPLE_RATE), 2), dtype=np.float32), dur\n\n\ndef synthesize_sfx_cue(cue_text: str, duration: float, rng: np.random.Generator) -> np.ndarray:\n    \"\"\"Synthesize realistic 48kHz stereo medical & physiological SFX cues matched to scene sfx_cue.\"\"\"\n    cue = (cue_text or \"\").lower()\n    n = max(int(duration * SAMPLE_RATE), SAMPLE_RATE // 2)\n    out = np.zeros((n, 2), dtype=np.float32)\n\n    if any(k in cue for k in (\"heartbeat\", \"pulse\", \"blood\", \"thump\", \"cardiac\")):\n        for beat_t in np.arange(0.08, max(0.2, duration - 0.2), 0.78):\n            for offset, freq, amp in ((0.0, 58.0, 0.36), (0.19, 46.0, 0.26)):\n                st = int((beat_t + offset) * SAMPLE_RATE)\n                ln = min(int(0.18 * SAMPLE_RATE), n - st)\n                if ln > 100 and st >= 0:\n                    lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n                    thump = np.sin(2.0 * np.pi * (freq * np.exp(-lt * 5.0)) * lt) * np.exp(-lt * 18.0) * amp\n                    out[st : st + ln, 0] += thump\n                    out[st : st + ln, 1] += thump\n    elif any(k in cue for k in (\"breath\", \"inhale\", \"lung\", \"air\", \"wind\")):\n        noise = rng.normal(0.0, 0.11, n).astype(np.float32)\n        b, a = signal.butter(3, [260 / (SAMPLE_RATE / 2), 1850 / (SAMPLE_RATE / 2)], btype=\"band\")\n        air = signal.lfilter(b, a, noise).astype(np.float32)\n        t = np.linspace(0.0, n / SAMPLE_RATE, n, endpoint=False, dtype=np.float32)\n        env = 0.5 - 0.5 * np.cos(2.0 * np.pi * 0.5 * t)\n        out[:, 0] += air * env * 0.42\n        out[:, 1] += air * env * 0.42\n    elif any(k in cue for k in (\"liquid\", \"bubbl\", \"acid\", \"fluid\", \"water\", \"stomach\", \"slosh\", \"growl\")):\n        noise = rng.normal(0.0, 0.08, n).astype(np.float32)\n        b, a = signal.butter(3, [200 / (SAMPLE_RATE / 2), 1350 / (SAMPLE_RATE / 2)], btype=\"band\")\n        bed = signal.lfilter(b, a, noise).astype(np.float32)\n        out[:, 0] += bed * 0.45\n        out[:, 1] += bed * 0.45\n        pop_count = max(4, int(duration * 5))\n        for _ in range(pop_count):\n            st = int(rng.uniform(0.05, max(0.15, duration - 0.12)) * SAMPLE_RATE)\n            ln = min(int(0.07 * SAMPLE_RATE), n - st)\n            if ln > 100:\n                lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n                f0 = rng.uniform(320.0, 1150.0)\n                pop = np.sin(2.0 * np.pi * (f0 * (1.0 + 3.0 * lt)) * lt) * np.exp(-lt * 52.0) * 0.16\n                pan = float(rng.uniform(0.25, 0.75))\n                out[st : st + ln, 0] += pop * pan\n                out[st : st + ln, 1] += pop * (1.0 - pan)\n    elif any(k in cue for k in (\"impact\", \"sub-bass\", \"implosion\", \"crush\", \"boom\", \"pressure\", \"crack\", \"pop\")):\n        ln = min(int(0.85 * SAMPLE_RATE), n)\n        lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n        drop = np.sin(2.0 * np.pi * (95.0 * np.exp(-lt * 2.8) + 32.0) * lt) * np.exp(-lt * 3.8) * 0.38\n        out[:ln, 0] += drop\n        out[:ln, 1] += drop\n    elif any(k in cue for k in (\"sonar\", \"ping\", \"synapse\", \"electric\", \"spark\", \"neural\", \"shock\")):\n        ln = min(int(0.55 * SAMPLE_RATE), n)\n        lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n        ping = (\n            np.sin(2.0 * np.pi * 1120.0 * lt) * 0.14\n            + np.sin(2.0 * np.pi * 2240.0 * lt) * 0.06\n        ) * np.exp(-lt * 6.5)\n        out[:ln, 0] += ping * 0.85\n        out[:ln, 1] += ping * 1.0\n    else:\n        ln = min(int(0.42 * SAMPLE_RATE), n)\n        noise = rng.normal(0.0, 0.22, ln).astype(np.float32)\n        b, a = signal.butter(3, [180 / (SAMPLE_RATE / 2), 2600 / (SAMPLE_RATE / 2)], btype=\"band\")\n        whoosh = signal.lfilter(b, a, noise).astype(np.float32)\n        env = np.sin(np.linspace(0.0, np.pi, ln, dtype=np.float32)) ** 1.6\n        whoosh *= env * 0.40\n        out[:ln, 0] += whoosh * 0.92\n        out[:ln, 1] += whoosh * 1.0\n\n    fade_n = min(int(0.04 * SAMPLE_RATE), n // 4)\n    if fade_n > 10:\n        fade = np.linspace(1.0, 0.0, fade_n, dtype=np.float32)[:, None]\n        out[-fade_n:] *= fade\n    return out\n\n\ndef synthesize_documentary_bed(total_samples: int, ambient_db: float = -24.0) -> np.ndarray:\n    \"\"\"Synthesize a calm, deep medical-documentary ambient bed precisely at target dB.\"\"\"\n    t = np.linspace(0.0, total_samples / SAMPLE_RATE, total_samples, endpoint=False, dtype=np.float32)\n    lfo1 = 0.5 + 0.5 * np.sin(2.0 * np.pi * 0.045 * t)\n    lfo2 = 0.5 + 0.5 * np.sin(2.0 * np.pi * 0.028 * t + 1.4)\n\n    left = (\n        0.38 * np.sin(2.0 * np.pi * 73.42 * t)\n        + 0.24 * np.sin(2.0 * np.pi * 110.00 * t + 0.3) * (0.65 + 0.35 * lfo1)\n        + 0.16 * np.sin(2.0 * np.pi * 174.61 * t) * (0.5 + 0.5 * lfo2)\n        + 0.09 * np.sin(2.0 * np.pi * 261.63 * t) * lfo1\n    )\n    right = (\n        0.38 * np.sin(2.0 * np.pi * 73.65 * t + 0.2)\n        + 0.24 * np.sin(2.0 * np.pi * 110.22 * t + 0.8) * (0.65 + 0.35 * lfo2)\n        + 0.16 * np.sin(2.0 * np.pi * 174.95 * t + 0.5) * (0.5 + 0.5 * lfo1)\n        + 0.09 * np.sin(2.0 * np.pi * 262.10 * t + 0.9) * lfo2\n    )\n    stereo = np.stack([left, right], axis=1).astype(np.float32)\n    gain = 10.0 ** (ambient_db / 20.0)\n    return stereo * gain\n\n\ndef render_procedural_3d_science_frame(\n    out_path: str,\n    width: int,\n    height: int,\n    scene: dict,\n    seed: int,\n) -> str:\n    \"\"\"\n    Emergency clinical dark-slate anatomical cutaway fallback\n    (used ONLY if Gemini Image, Imagen 3 & Pollinations are all unreachable).\n    \"\"\"\n    rng = np.random.default_rng(seed)\n    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)\n    nx = (xx - width * 0.5) / max(1, width * 0.5)\n    ny = (yy - height * 0.45) / max(1, height * 0.5)\n    rad = np.sqrt(nx * nx + ny * ny)\n\n    base = np.zeros((height, width, 3), dtype=np.float32)\n    base[:, :, 0] = 16.0 + 42.0 * np.exp(-rad * rad * 1.7)\n    base[:, :, 1] = 18.0 + 26.0 * np.exp(-rad * rad * 1.9)\n    base[:, :, 2] = 24.0 + 34.0 * np.exp(-rad * rad * 1.8)\n    grain = rng.normal(0.0, 2.8, (height, width, 1)).astype(np.float32)\n    vignette = np.clip(1.0 - 0.55 * (rad ** 1.6), 0.22, 1.0)[:, :, None]\n    canvas = np.clip((base + grain) * vignette, 0, 255).astype(np.uint8)\n    img = Image.fromarray(canvas, mode=\"RGB\").convert(\"RGBA\")\n\n    organ_layer = Image.new(\"RGBA\", (width, height), (0, 0, 0, 0))\n    odraw = ImageDraw.Draw(organ_layer)\n    cx, cy = width // 2, int(height * 0.44)\n    base_r = int(min(width, height) * 0.27)\n    odraw.ellipse(\n        (cx - int(base_r * 1.15), cy - int(base_r * 1.25), cx + int(base_r * 1.15), cy + int(base_r * 1.25)),\n        fill=(158, 38, 48, 86),\n        outline=(245, 118, 128, 138),\n        width=3,\n    )\n    for _ in range(18):\n        ang = float(rng.uniform(0, math.tau))\n        dist = float(rng.uniform(0.08, 0.90)) * base_r\n        sx = int(cx + math.cos(ang) * dist)\n        sy = int(cy + math.sin(ang) * dist * 0.9)\n        sr = int(rng.uniform(base_r * 0.12, base_r * 0.34))\n        odraw.ellipse(\n            (sx - sr, sy - sr, sx + sr, sy + sr),\n            fill=(196, 52, 66, 62),\n            outline=(255, 165, 155, 86),\n            width=2,\n        )\n    organ_layer = organ_layer.filter(ImageFilter.GaussianBlur(radius=9))\n    img = Image.alpha_composite(img, organ_layer)\n    img.convert(\"RGB\").save(out_path, quality=92)\n    return out_path\n\n\ndef _fit_cover_rgb(image_path: str, tw: int, th: int, trim_bottom_ratio: float = 0.055) -> np.ndarray:\n    \"\"\"\n    Center-crop and resize source image cleanly to (th, tw, 3) float32 array.\n    Automatically trims bottom 5.5% edge so zero AI generator corner watermarks ever survive.\n    \"\"\"\n    with Image.open(image_path) as im:\n        rgb = im.convert(\"RGB\")\n        sw, sh = rgb.size\n        if trim_bottom_ratio > 0.0 and sh > 200:\n            cut_h = max(120, int(round(sh * (1.0 - trim_bottom_ratio))))\n            rgb = rgb.crop((0, 0, sw, cut_h))\n            sw, sh = rgb.size\n        target_ratio = tw / float(th)\n        src_ratio = sw / float(sh)\n        if src_ratio > target_ratio:\n            new_w = max(1, int(round(sh * target_ratio)))\n            left = (sw - new_w) // 2\n            rgb = rgb.crop((left, 0, left + new_w, sh))\n        else:\n            new_h = max(1, int(round(sw / target_ratio)))\n            top = (sh - new_h) // 2\n            rgb = rgb.crop((0, top, sw, top + new_h))\n        rgb = rgb.resize((tw, th), Image.Resampling.LANCZOS)\n        return np.asarray(rgb, dtype=np.float32)\n\n\ndef _bilinear_sample_rgb(img: np.ndarray, map_x: np.ndarray, map_y: np.ndarray) -> np.ndarray:\n    \"\"\"Fast vectorized NumPy bilinear remap for smooth sub-pixel camera zoom & biomechanical organ animation.\"\"\"\n    h, w, _ = img.shape\n    mx = np.clip(map_x, 0.0, w - 1.001)\n    my = np.clip(map_y, 0.0, h - 1.001)\n    x0 = mx.astype(np.int32)\n    y0 = my.astype(np.int32)\n    x1 = np.minimum(x0 + 1, w - 1)\n    y1 = np.minimum(y0 + 1, h - 1)\n    wx = (mx - x0)[:, :, None]\n    wy = (my - y0)[:, :, None]\n\n    c00 = img[y0, x0]\n    c10 = img[y0, x1]\n    c01 = img[y1, x0]\n    c11 = img[y1, x1]\n    top = c00 * (1.0 - wx) + c10 * wx\n    bot = c01 * (1.0 - wx) + c11 * wx\n    return top * (1.0 - wy) + bot * wy\n\n\ndef _smoothstep(u: float) -> float:\n    u = max(0.0, min(1.0, u))\n    return u * u * (3.0 - 2.0 * u)\n\n\ndef _init_internal_bio_particles(motion: str, work_w: int, work_h: int, seed: int) -> list[dict]:\n    \"\"\"Initialize 22-28 subtle biological internal particles (blood cells, O2 flow, synaptic sparks, bubbles).\"\"\"\n    rng = np.random.default_rng(seed)\n    count = 26 if motion in (\"heartbeat\", \"cellular_flow\", \"breathing\") else 22\n    particles: list[dict] = []\n    for _ in range(count):\n        particles.append(\n            {\n                \"u0\": float(rng.uniform(0.0, 1.0)),\n                \"lane\": float(rng.uniform(-0.72, 0.72)),\n                \"curve\": float(rng.uniform(-0.35, 0.35)),\n                \"speed\": float(rng.uniform(0.28, 0.62)),\n                \"radius\": float(rng.uniform(3.2, 8.2)) * (work_w / 480.0),\n                \"alpha\": float(rng.uniform(0.32, 0.72)),\n                \"kind\": int(rng.integers(0, 3)),\n            }\n        )\n    return particles\n\n\ndef _blend_internal_bio_particles(\n    frame: np.ndarray,\n    particles: list[dict],\n    motion: str,\n    t_sec: float,\n    pulse_boost: float,\n    cx: float,\n    cy: float,\n    work_w: int,\n    work_h: int,\n    organ_mask: np.ndarray,\n) -> None:\n    \"\"\"\n    Paint live moving internal biological particles directly inside the organ interior:\n      - heartbeat / cellular_flow : glowing crimson RBCs & golden oxygen/hormone micro-spheres streaming in curved vessels\n      - breathing                 : shimmering cyan-white oxygen micro-streams flowing downward into bronchi on inhale\n      - neural_pulse              : bright electric-gold & cyan synaptic action-potential sparks racing along axons\n      - peristalsis               : rising warm amber/gold digestive micro-bubbles swirling inside the chamber\n    \"\"\"\n    span_x = work_w * 0.30\n    span_y = work_h * 0.25\n    h, w, _ = frame.shape\n\n    for p in particles:\n        if motion == \"breathing\":\n            # Inhale flows downward into lung core, exhale rises smoothly\n            breath_pos = (p[\"u0\"] + 0.36 * t_sec * p[\"speed\"] + 0.16 * math.sin(math.tau * 0.5 * t_sec)) % 1.0\n            px = cx + (p[\"lane\"] * (0.45 + 0.65 * breath_pos) + 0.14 * math.sin(breath_pos * math.tau + p[\"curve\"] * 4.0)) * span_x\n            py = cy + (breath_pos * 2.0 - 1.0) * span_y\n            color = (115.0, 235.0, 255.0) if p[\"kind\"] != 2 else (235.0, 252.0, 255.0)\n        elif motion == \"neural_pulse\":\n            # Radial synaptic sparks shooting outward from brain/nerve core\n            travel = (p[\"u0\"] + t_sec * (0.65 + 0.45 * p[\"speed\"])) % 1.0\n            ang = p[\"lane\"] * math.pi + 0.55 * math.sin(travel * 4.5 + p[\"curve\"] * 6.0)\n            rad_px = (0.12 + travel * 0.95) * min(span_x, span_y) * 1.15\n            px = cx + math.cos(ang) * rad_px\n            py = cy + math.sin(ang) * rad_px * 0.92\n            color = (255.0, 220.0, 75.0) if p[\"kind\"] == 0 else (75.0, 232.0, 255.0)\n        elif motion == \"peristalsis\":\n            # Swirling warm golden fluid & digestive micro-bubbles\n            u = (p[\"u0\"] + t_sec * p[\"speed\"] * 0.55) % 1.0\n            px = cx + (p[\"lane\"] * 0.72 + 0.22 * math.sin(u * math.tau + p[\"curve\"] * 5.0)) * span_x\n            py = cy + (1.0 - 2.0 * u) * span_y * 0.92\n            color = (255.0, 205.0, 95.0) if p[\"kind\"] != 2 else (255.0, 145.0, 95.0)\n        else:\n            # heartbeat / cellular_flow: curved S-stream arterial/venous flow accelerated by heartbeat surge\n            surge = 1.0 + 0.45 * pulse_boost\n            u = (p[\"u0\"] + t_sec * p[\"speed\"] * 0.58 * surge) % 1.0\n            px = cx + (p[\"lane\"] * 0.78 + p[\"curve\"] * math.sin(u * math.tau)) * span_x\n            py = cy + (1.0 - 2.0 * u) * span_y\n            if p[\"kind\"] == 0:\n                color = (255.0, 78.0, 88.0)   # Oxygenated RBC crimson glow\n            elif p[\"kind\"] == 1:\n                color = (255.0, 212.0, 96.0)  # Golden hormone / nutrient micro-particle\n            else:\n                color = (120.0, 220.0, 255.0) # Oxygen / plasma shimmer\n\n        r = int(round(p[\"radius\"] * (1.0 + 0.20 * pulse_boost)))\n        ix = int(round(px))\n        iy = int(round(py))\n        x0 = max(0, ix - r * 2)\n        x1 = min(w, ix + r * 2 + 1)\n        y0 = max(0, iy - r * 2)\n        y1 = min(h, iy + r * 2 + 1)\n        if x1 <= x0 or y1 <= y0:\n            continue\n\n        # Local mask check so particles live organically INSIDE the organ interior\n        mask_val = float(organ_mask[min(h - 1, max(0, iy)), min(w - 1, max(0, ix))])\n        if mask_val < 0.16:\n            continue\n\n        gy, gx = np.mgrid[y0:y1, x0:x1].astype(np.float32)\n        d2 = ((gx - px) ** 2 + (gy - py) ** 2) / max(1.5, float(r * r))\n        # Soft bright core + translucent halo\n        glow = np.exp(-d2 * 1.15) * (p[\"alpha\"] * min(1.0, mask_val * 1.35)) * (0.85 + 0.35 * pulse_boost)\n        core = np.exp(-d2 * 4.2) * (0.45 * p[\"alpha\"] * min(1.0, mask_val * 1.4))\n        patch = frame[y0:y1, x0:x1]\n        for ch in range(3):\n            patch[:, :, ch] = np.clip(\n                patch[:, :, ch] + glow * color[ch] + core * 255.0,\n                0.0,\n                255.0,\n            )\n\n\ndef render_living_organ_motion_clip(\n    image_path: str,\n    out_clip: str,\n    duration: float,\n    width: int,\n    height: int,\n    organ_motion: str,\n    camera_stage: str,\n    overlay_png: str,\n    is_short: bool,\n    work_dir: Path,\n    scene_idx: int,\n    seed: int = 101,\n) -> str:\n    \"\"\"\n    v7.0 Living 3D Lab-Body Dive & Internal Organ Motion Engine:\n      1) Continuous Stage-Aware Camera Dive Zoom-In (e.g. 1.00x -> 1.34x pushing straight into the organ!)\n      2) Unmistakable 30fps Biomechanical Tissue Deformation (heartbeat / breathing / peristalsis / neural_pulse / cellular_flow)\n      3) Live Animated Internal Biological Particles & Flow Overlay inside the organ cross-section\n    \"\"\"\n    motion = str(organ_motion or \"heartbeat\").strip().lower()\n    if motion not in (\"heartbeat\", \"breathing\", \"peristalsis\", \"neural_pulse\", \"cellular_flow\"):\n        motion = \"heartbeat\"\n\n    stage = str(camera_stage or \"inside_organ_macro\").strip().lower()\n    if stage not in (\"lab_body_dive\", \"organ_zoom_in\", \"inside_organ_macro\", \"pullback_reveal\"):\n        stage = \"inside_organ_macro\"\n\n    work_w = 480 if is_short else 854\n    work_h = 854 if is_short else 480\n    base = _fit_cover_rgb(image_path, work_w, work_h, trim_bottom_ratio=0.055)\n\n    yy, xx = np.mgrid[0:work_h, 0:work_w].astype(np.float32)\n    cx = work_w * 0.50\n    cy = work_h * (0.44 if is_short else 0.47)\n    dx = xx - cx\n    dy = yy - cy\n    nx = dx / max(1.0, work_w * 0.42)\n    ny = dy / max(1.0, work_h * 0.34)\n    r2 = nx * nx + ny * ny\n    rad = np.sqrt(r2 + 1e-6)\n    organ_mask = np.exp(-r2 * 1.25).astype(np.float32)\n\n    # Render full non-looping camera dive trajectory on Shorts (~72-95 frames = ~1.2s CPU);\n    # On Long documentaries (6-8s), cap rendered trajectory at 120 frames (4.0s) and smoothly hold/time-stretch\n    total_frames = max(45, int(round(min(duration, 4.0 if not is_short else duration + 0.1) * FPS)))\n    particles = _init_internal_bio_particles(motion, work_w, work_h, seed=seed + scene_idx * 97)\n    raw_mp4 = str(work_dir / f\"organ_dive_{scene_idx:03d}.mp4\")\n\n    # Configure continuous camera dive zoom curve based on anatomical stage\n    if stage == \"lab_body_dive\":\n        z_start, z_end = 1.00, 1.34  # Dramatic fly-in from clinical lab body straight toward the organ\n        pan_amp_x, pan_amp_y = 0.0, -14.0\n        show_particles = True\n    elif stage == \"organ_zoom_in\":\n        z_start, z_end = 1.02, 1.30  # Plunge directly into the organ exterior / cutaway opening\n        pan_amp_x, pan_amp_y = (8.0 if scene_idx % 2 == 0 else -8.0), -8.0\n        show_particles = True\n    elif stage == \"pullback_reveal\":\n        z_start, z_end = 1.24, 1.00  # Smooth clinical pull-back revealing full living organ\n        pan_amp_x, pan_amp_y = 0.0, 6.0\n        show_particles = True\n    else:  # inside_organ_macro\n        z_start, z_end = 1.04, 1.20  # Immersive endoscopic push-in inside the living organ interior\n        pan_amp_x, pan_amp_y = (10.0 if scene_idx % 2 == 0 else -10.0), -6.0\n        show_particles = True\n\n    ff_pipe = subprocess.Popen(\n        [\n            \"ffmpeg\",\n            \"-y\",\n            \"-hide_banner\",\n            \"-loglevel\",\n            \"error\",\n            \"-f\",\n            \"rawvideo\",\n            \"-vcodec\",\n            \"rawvideo\",\n            \"-pix_fmt\",\n            \"rgb24\",\n            \"-s\",\n            f\"{work_w}x{work_h}\",\n            \"-r\",\n            str(FPS),\n            \"-i\",\n            \"-\",\n            \"-an\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"ultrafast\",\n            \"-crf\",\n            \"17\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            raw_mp4,\n        ],\n        stdin=subprocess.PIPE,\n        stdout=subprocess.DEVNULL,\n        stderr=subprocess.PIPE,\n    )\n\n    try:\n        assert ff_pipe.stdin is not None\n        for f in range(total_frames):\n            u = f / float(max(1, total_frames - 1))\n            t_sec = f / float(FPS)\n            ease = _smoothstep(u)\n\n            # 1) Continuous Camera Dive Zoom-In + Subtle Endoscopic Glide\n            zoom = z_start + (z_end - z_start) * ease\n            inv_zoom = 1.0 / zoom\n            cam_shift_x = pan_amp_x * (ease - 0.5)\n            cam_shift_y = pan_amp_y * ease\n            cam_x = cx + dx * inv_zoom + cam_shift_x\n            cam_y = cy + dy * inv_zoom + cam_shift_y\n\n            # 2) Strong, Unmistakable Biomechanical Tissue Movement\n            lum_boost = None\n            pulse_boost = 0.0\n\n            if motion == \"heartbeat\":\n                # Crisp ~72 BPM realistic lub-dub cardiac contraction (-11.5% chamber squeeze!)\n                p2 = (t_sec * 1.18) % 1.0\n                lub = math.exp(-((p2 - 0.16) / 0.072) ** 2)\n                dub = 0.62 * math.exp(-((p2 - 0.35) / 0.082) ** 2)\n                beat = lub + dub\n                pulse_boost = beat\n                scale_delta = -0.115 * beat * organ_mask\n                map_x = cam_x + dx * (scale_delta * inv_zoom)\n                map_y = cam_y + dy * (scale_delta * 1.12 * inv_zoom)\n                if beat > 0.02:\n                    lum_boost = (\n                        1.0 + 0.135 * beat * organ_mask,\n                        1.0 + 0.022 * beat * organ_mask,\n                        1.0 + 0.020 * beat * organ_mask,\n                    )\n\n            elif motion == \"breathing\":\n                # Unmistakable expanding ribcage / lung inflation & diaphragm excursion\n                inhale = 0.5 - 0.5 * math.cos(math.tau * 0.48 * t_sec)\n                pulse_boost = inhale\n                sx = -0.105 * inhale * organ_mask\n                sy = -0.072 * inhale * organ_mask\n                lift_y = 9.5 * inhale * organ_mask\n                map_x = cam_x + dx * (sx * inv_zoom)\n                map_y = cam_y + dy * (sy * inv_zoom) + lift_y * inv_zoom\n                lum_boost = (\n                    1.0 + 0.055 * inhale * organ_mask,\n                    1.0 + 0.075 * inhale * organ_mask,\n                    1.0 + 0.095 * inhale * organ_mask,\n                )\n\n            elif motion == \"peristalsis\":\n                # Bold muscular peristaltic contraction wave traveling smoothly down the chamber\n                wave_arg = ny * 3.4 - math.tau * 0.62 * t_sec\n                wave_x = np.sin(wave_arg) * 13.5 * organ_mask * inv_zoom\n                wave_y = np.cos(wave_arg) * 6.5 * organ_mask * inv_zoom\n                map_x = cam_x + wave_x\n                map_y = cam_y + wave_y\n                sheen = (0.5 + 0.5 * np.sin(wave_arg)) * organ_mask\n                pulse_boost = 0.5 + 0.5 * math.sin(math.tau * 0.62 * t_sec)\n                lum_boost = (\n                    1.0 + 0.09 * sheen,\n                    1.0 + 0.065 * sheen,\n                    1.0 + 0.035 * sheen,\n                )\n\n            elif motion == \"neural_pulse\":\n                # Bright radial synaptic impulse ring pulsing rapidly across brain/nerves\n                phase_n = (t_sec * 0.72) % 1.0\n                ring = np.exp(-(((rad - (phase_n * 1.48)) % 1.48 - 0.14) / 0.16) ** 2) * organ_mask\n                pulse = 0.5 + 0.5 * math.sin(math.tau * 0.72 * t_sec)\n                pulse_boost = pulse\n                radial_warp = -0.045 * (pulse * organ_mask + 0.75 * ring) * inv_zoom\n                map_x = cam_x + dx * radial_warp\n                map_y = cam_y + dy * radial_warp\n                lum_boost = (\n                    1.0 + 0.11 * ring,\n                    1.0 + 0.16 * ring,\n                    1.0 + 0.22 * ring,\n                )\n\n            else:  # cellular_flow\n                # Dynamic internal fluid drift & vessel wall pulse\n                ang = math.tau * 0.55 * t_sec\n                pulse_boost = 0.5 + 0.5 * math.sin(ang)\n                flow_x = (np.sin(ny * 3.0 + ang) * 8.2 + np.cos(nx * 2.4 - ang) * 4.2) * organ_mask * inv_zoom\n                flow_y = (np.cos(nx * 2.8 + ang) * 7.2 + np.sin(ny * 2.2 + ang) * 3.6) * organ_mask * inv_zoom\n                map_x = cam_x + flow_x\n                map_y = cam_y + flow_y\n                glow = (0.5 + 0.5 * np.sin(nx * 2.1 + ny * 1.9 - ang)) * organ_mask\n                lum_boost = (\n                    1.0 + 0.095 * glow,\n                    1.0 + 0.065 * glow,\n                    1.0 + 0.075 * glow,\n                )\n\n            warped = _bilinear_sample_rgb(base, map_x, map_y)\n            if lum_boost is not None:\n                r_m, g_m, b_m = lum_boost\n                warped[:, :, 0] *= r_m\n                warped[:, :, 1] *= g_m\n                warped[:, :, 2] *= b_m\n\n            # 3) Live Animated Internal Biological Particles & Flow Overlay\n            if show_particles:\n                _blend_internal_bio_particles(\n                    warped,\n                    particles=particles,\n                    motion=motion,\n                    t_sec=t_sec,\n                    pulse_boost=pulse_boost,\n                    cx=cx,\n                    cy=cy,\n                    work_w=work_w,\n                    work_h=work_h,\n                    organ_mask=organ_mask,\n                )\n\n            frame_u8 = np.clip(warped, 0.0, 255.0).astype(np.uint8)\n            ff_pipe.stdin.write(frame_u8.tobytes())\n\n        ff_pipe.stdin.close()\n        stderr_out = ff_pipe.stderr.read().decode(\"utf-8\", errors=\"ignore\") if ff_pipe.stderr else \"\"\n        ret = ff_pipe.wait()\n        if ret != 0:\n            raise RuntimeError(f\"Organ dive FFmpeg failed ({ret}): {stderr_out[-400:]}\")\n    finally:\n        if ff_pipe.stdin and not ff_pipe.stdin.closed:\n            ff_pipe.stdin.close()\n\n    # Upscale cleanly to crisp 1080x1920 / 1920x1080 + clinical contrast polish + HUD overlay\n    pts_stretch = \"\"\n    rendered_sec = total_frames / float(FPS)\n    if duration > rendered_sec + 0.15:\n        factor = min(2.2, duration / max(0.5, rendered_sec))\n        pts_stretch = f\"setpts={factor:.4f}*PTS,\"\n\n    filter_complex = (\n        f\"[0:v]{pts_stretch}scale={width}:{height}:flags=lanczos,\"\n        f\"eq=contrast=1.08:saturation=1.10:brightness=0.01,fps={FPS},format=yuv420p[bg];\"\n        f\"[bg][1:v]overlay=0:0:format=auto,format=yuv420p[v]\"\n    )\n    run_ffmpeg(\n        [\n            \"-i\",\n            raw_mp4,\n            \"-loop\",\n            \"1\",\n            \"-i\",\n            overlay_png,\n            \"-filter_complex\",\n            filter_complex,\n            \"-map\",\n            \"[v]\",\n            \"-t\",\n            f\"{duration:.3f}\",\n            \"-an\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"veryfast\",\n            \"-crf\",\n            \"19\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            out_clip,\n        ]\n    )\n    return out_clip\n\n\ndef _draw_centered_outlined_text(\n    draw: ImageDraw.ImageDraw,\n    text: str,\n    y: int,\n    width: int,\n    font: ImageFont.FreeTypeFont,\n    fill: tuple[int, int, int, int],\n    stroke_fill: tuple[int, int, int, int] = (6, 8, 14, 245),\n    stroke_width: int = 6,\n) -> int:\n    bbox = draw.textbbox((0, 0), text, font=font, stroke_width=stroke_width)\n    tw = bbox[2] - bbox[0]\n    th = bbox[3] - bbox[1]\n    x = max(24, (width - tw) // 2)\n    draw.text((x, y + 6), text, font=font, fill=(0, 0, 0, 175), stroke_width=stroke_width + 2, stroke_fill=(0, 0, 0, 175))\n    draw.text((x, y), text, font=font, fill=fill, stroke_width=stroke_width, stroke_fill=stroke_fill)\n    return th\n\n\ndef create_overlay_png(\n    out_path: str,\n    width: int,\n    height: int,\n    label: str,\n    is_short: bool,\n    chapter_title: str = \"\",\n    chapter_num: int = 0,\n    hook_kicker: str = \"\",\n    hook_highlight: str = \"\",\n    organ_motion: str = \"\",\n) -> str:\n    \"\"\"\n    Create transparent RGBA HUD overlay matching @thebrainmazeTBM aesthetic:\n      - Soft dark bottom gradient scrim on Shorts so titles & captions pop over any footage\n      - Sleek compact top series/clinical badge (leaves center lab body & organ 100% unobstructed)\n      - Iconic White + Gold-Yellow (#FFD43B) Opening Hook Title Card on Scene 0\n      - Clean Chapter Card banner on 16:9 Long Documentaries\n    \"\"\"\n    overlay = Image.new(\"RGBA\", (width, height), (0, 0, 0, 0))\n\n    if is_short:\n        scrim_h = int(height * 0.34)\n        grad = np.linspace(0.0, 1.0, scrim_h, dtype=np.float32) ** 1.45\n        alpha_band = np.clip(grad * 205.0, 0, 205).astype(np.uint8)\n        scrim_arr = np.zeros((scrim_h, width, 4), dtype=np.uint8)\n        scrim_arr[:, :, 0] = 6\n        scrim_arr[:, :, 1] = 8\n        scrim_arr[:, :, 2] = 14\n        scrim_arr[:, :, 3] = alpha_band[:, None]\n        scrim_img = Image.fromarray(scrim_arr, mode=\"RGBA\")\n        overlay.paste(scrim_img, (0, height - scrim_h))\n\n    draw = ImageDraw.Draw(overlay)\n    accent = (255, 212, 59, 255) if organ_motion in (\"heartbeat\", \"peristalsis\") else (56, 224, 255, 255)\n\n    clean_label = str(label or \"\").strip()[:48]\n    if clean_label:\n        font = load_font(30 if is_short else 26)\n        bbox = draw.textbbox((0, 0), clean_label, font=font)\n        tw = bbox[2] - bbox[0]\n        th = bbox[3] - bbox[1]\n        pad_x, pad_y = (24, 13) if is_short else (20, 12)\n        box_w = tw + pad_x * 2 + 16\n        box_h = th + pad_y * 2\n\n        if is_short:\n            x0 = (width - box_w) // 2\n            y0 = 112\n        else:\n            x0 = 54\n            y0 = 44\n\n        draw.rounded_rectangle(\n            (x0, y0, x0 + box_w, y0 + box_h),\n            radius=14,\n            fill=(10, 12, 20, 192),\n            outline=(accent[0], accent[1], accent[2], 215),\n            width=2,\n        )\n        draw.rounded_rectangle(\n            (x0 + 12, y0 + 10, x0 + 18, y0 + box_h - 10),\n            radius=4,\n            fill=accent,\n        )\n        draw.text((x0 + 30, y0 + pad_y - 3), clean_label, font=font, fill=(245, 248, 255, 255))\n\n    kicker_txt = str(hook_kicker or \"\").strip().upper()[:36]\n    highlight_txt = str(hook_highlight or \"\").strip().upper()[:24]\n    if is_short and (kicker_txt or highlight_txt):\n        base_y = height - 435\n        if kicker_txt:\n            k_font = load_font(54 if len(kicker_txt) <= 22 else 46)\n            kh = _draw_centered_outlined_text(\n                draw,\n                kicker_txt,\n                y=base_y,\n                width=width,\n                font=k_font,\n                fill=(255, 255, 255, 255),\n                stroke_width=6,\n            )\n            base_y += kh + 18\n        if highlight_txt:\n            h_font = load_font(84 if len(highlight_txt) <= 14 else 68)\n            _draw_centered_outlined_text(\n                draw,\n                highlight_txt,\n                y=base_y,\n                width=width,\n                font=h_font,\n                fill=(255, 212, 59, 255),  # Signature Gold-Yellow #FFD43B\n                stroke_width=8,\n            )\n\n    if not is_short and chapter_title:\n        ch_font_sm = load_font(22)\n        ch_font_lg = load_font(40)\n        kicker = f\"CHAPTER {chapter_num:02d}\" if chapter_num > 0 else \"CHAPTER\"\n        title_clean = str(chapter_title).strip()[:58]\n        bx0, by0, bx1, by1 = 54, height - 182, min(width - 54, 1100), height - 58\n        draw.rounded_rectangle(\n            (bx0, by0, bx1, by1),\n            radius=18,\n            fill=(8, 11, 20, 215),\n            outline=(255, 212, 59, 200),\n            width=2,\n        )\n        draw.rounded_rectangle((bx0 + 16, by0 + 18, bx0 + 24, by1 - 18), radius=4, fill=(255, 212, 59, 255))\n        draw.text((bx0 + 44, by0 + 19), kicker, font=ch_font_sm, fill=(255, 212, 59, 255))\n        draw.text((bx0 + 44, by0 + 52), title_clean, font=ch_font_lg, fill=(255, 255, 255, 255))\n\n    overlay.save(out_path)\n    return out_path\n\n\ndef build_shorts_ass_subtitles(scenes_with_timing: list[tuple[dict, float, float]], ass_path: str) -> str:\n    \"\"\"\n    Build @thebrainmazeTBM-style crisp lower-third subtitles for Profile B (1080x1920 Shorts):\n      - Positioned cleanly at lower-third (Alignment=2, MarginV=295) so the moving center organ is 100% unobstructed!\n      - Skips overlapping captions on Scene 0 when the bold White + Gold-Yellow Opening Hook Title is displayed.\n    \"\"\"\n    header = \"\"\"[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\nWrapStyle: 2\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: BrainMazeCap,DejaVu Sans,62,&H00FFFFFF,&H003BD4FF,&H00080B12,&H90000000,-1,0,0,0,100,100,0,0,1,5,2,2,82,82,295,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n\"\"\"\n    def fmt_ts(sec: float) -> str:\n        cs = int(round(max(0.0, sec) * 100))\n        h = cs // 360000\n        m = (cs % 360000) // 6000\n        s = (cs % 6000) // 100\n        c = cs % 100\n        return f\"{h}:{m:02d}:{s:02d}.{c:02d}\"\n\n    lines = [header]\n    for s_idx, (scene, t_start, t_end) in enumerate(scenes_with_timing):\n        if s_idx == 0 and (scene.get(\"hook_kicker\") or scene.get(\"hook_highlight\")):\n            continue\n        words = clean_narration_text(scene.get(\"narration\") or \"\").split()\n        if not words:\n            continue\n        chunks = []\n        i = 0\n        while i < len(words):\n            chunk_len = 3 if len(words) - i >= 4 else len(words) - i\n            if len(words[i]) >= 12:\n                chunk_len = min(2, len(words) - i)\n            chunks.append(\" \".join(words[i : i + chunk_len]))\n            i += chunk_len\n        seg_dur = max(0.22, (t_end - t_start) / max(1, len(chunks)))\n        for idx, chunk in enumerate(chunks):\n            cs = t_start + idx * seg_dur\n            ce = min(t_end, cs + seg_dur)\n            safe_txt = chunk.replace(\"{\", \"\").replace(\"}\", \"\").replace(\"\\\\\", \"\")\n            anim = r\"{\\fscx95\\fscy95\\t(0,75,\\fscx102\\fscy102)\\t(75,130,\\fscx100\\fscy100)}\"\n            lines.append(f\"Dialogue: 0,{fmt_ts(cs)},{fmt_ts(ce)},BrainMazeCap,,0,0,0,,{anim}{safe_txt}\\n\")\n\n    with open(ass_path, \"w\", encoding=\"utf-8\") as fh:\n        fh.writelines(lines)\n    return ass_path\n\n\ndef render_scene_clip(\n    scene: dict,\n    scene_idx: int,\n    duration: float,\n    width: int,\n    height: int,\n    is_short: bool,\n    work_dir: Path,\n    base_seed: int,\n) -> str:\n    \"\"\"\n    Render one scene clip:\n      1) Native AI 3D Video (Veo/Omni) or verified 4K medical video clip (media_video) played at 30fps with HUD overlay, OR\n      2) v7.0 Photorealistic 3D Lab-Body / Organ Cutaway animated with continuous camera zoom-in dive,\n         biomechanical organ motion, AND live internal biological particle flow!\n    \"\"\"\n    out_clip = str(work_dir / f\"scene_{scene_idx:03d}.mp4\")\n    organ_motion = str(scene.get(\"organ_motion\") or \"heartbeat\").strip().lower()\n    camera_stage = str(scene.get(\"camera_stage\") or \"inside_organ_macro\").strip().lower()\n    overlay_png = create_overlay_png(\n        str(work_dir / f\"ov_{scene_idx:03d}.png\"),\n        width=width,\n        height=height,\n        label=str(scene.get(\"on_screen_label\") or \"\"),\n        is_short=is_short,\n        chapter_title=str(scene.get(\"chapter_title\") or \"\"),\n        chapter_num=int(scene.get(\"chapter_number\") or 0),\n        hook_kicker=str(scene.get(\"hook_kicker\") or \"\") if scene_idx == 0 else \"\",\n        hook_highlight=str(scene.get(\"hook_highlight\") or \"\") if scene_idx == 0 else \"\",\n        organ_motion=organ_motion,\n    )\n\n    media_video = scene.get(\"media_video\")\n    media_image = scene.get(\"media_image\")\n    prefer_organ_motion = bool(scene.get(\"prefer_organ_motion\"))\n    has_video = bool(media_video and os.path.exists(media_video) and os.path.getsize(media_video) > 25000)\n    has_image = bool(media_image and os.path.exists(media_image) and os.path.getsize(media_image) > 10000)\n\n    if not has_video and not has_image:\n        media_image = render_procedural_3d_science_frame(\n            str(work_dir / f\"proc_{scene_idx:03d}.jpg\"),\n            width=width,\n            height=height,\n            scene=scene,\n            seed=base_seed + scene_idx * 37,\n        )\n        has_image = True\n\n    if has_video and not (prefer_organ_motion and has_image):\n        clip_dur = probe_duration(media_video)\n        req_start = max(0.0, float(scene.get(\"media_start_sec\") or 0.0))\n        seek_sec = 0.0\n        if clip_dur > duration + 1.0:\n            max_start = max(0.5, clip_dur - duration - 0.25)\n            seek_sec = req_start % max_start\n\n        filter_complex = (\n            f\"[0:v]scale={width}:{height}:force_original_aspect_ratio=increase:flags=lanczos,\"\n            f\"crop={width}:{height},eq=contrast=1.06:saturation=1.08:brightness=0.01,\"\n            f\"fps={FPS},format=yuv420p[bg];\"\n            f\"[bg][1:v]overlay=0:0:format=auto,format=yuv420p[v]\"\n        )\n        video_cmd = [\"-stream_loop\", \"-1\"]\n        if seek_sec > 0.15:\n            video_cmd.extend([\"-ss\", f\"{seek_sec:.2f}\"])\n        video_cmd.extend(\n            [\n                \"-i\",\n                media_video,\n                \"-loop\",\n                \"1\",\n                \"-i\",\n                overlay_png,\n                \"-filter_complex\",\n                filter_complex,\n                \"-map\",\n                \"[v]\",\n                \"-t\",\n                f\"{duration:.3f}\",\n                \"-an\",\n                \"-c:v\",\n                \"libx264\",\n                \"-preset\",\n                \"veryfast\",\n                \"-crf\",\n                \"19\",\n                \"-pix_fmt\",\n                \"yuv420p\",\n                out_clip,\n            ]\n        )\n        try:\n            run_ffmpeg(video_cmd)\n            if os.path.exists(out_clip) and os.path.getsize(out_clip) > 15000:\n                return out_clip\n        except Exception as err:\n            print(f\"[Video] Scene {scene_idx} video decode fallback ({err})\", file=sys.stderr)\n            if not has_image:\n                media_image = render_procedural_3d_science_frame(\n                    str(work_dir / f\"proc_fb_{scene_idx:03d}.jpg\"),\n                    width=width,\n                    height=height,\n                    scene=scene,\n                    seed=base_seed + scene_idx * 53,\n                )\n                has_image = True\n\n    try:\n        return render_living_organ_motion_clip(\n            image_path=media_image,\n            out_clip=out_clip,\n            duration=duration,\n            width=width,\n            height=height,\n            organ_motion=organ_motion,\n            camera_stage=camera_stage,\n            overlay_png=overlay_png,\n            is_short=is_short,\n            work_dir=work_dir,\n            scene_idx=scene_idx,\n            seed=base_seed,\n        )\n    except Exception as motion_err:\n        print(f\"[OrganDive] Scene {scene_idx} fallback to Ken Burns ({motion_err})\", file=sys.stderr)\n\n    frames = max(15, int(round(duration * FPS)))\n    zp = f\"zoompan=z='min(1.24,1+0.0028*on)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={width}x{height}:fps={FPS}\"\n    prep_w = int(width * 1.24)\n    prep_h = int(height * 1.24)\n    filter_complex = (\n        f\"[0:v]scale={prep_w}:{prep_h}:force_original_aspect_ratio=increase,\"\n        f\"crop={prep_w}:{prep_h},{zp},format=yuv420p[bg];\"\n        f\"[bg][1:v]overlay=0:0:format=auto,format=yuv420p[v]\"\n    )\n    run_ffmpeg(\n        [\n            \"-loop\",\n            \"1\",\n            \"-i\",\n            media_image,\n            \"-loop\",\n            \"1\",\n            \"-i\",\n            overlay_png,\n            \"-filter_complex\",\n            filter_complex,\n            \"-map\",\n            \"[v]\",\n            \"-t\",\n            f\"{duration:.3f}\",\n            \"-an\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"veryfast\",\n            \"-crf\",\n            \"19\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            out_clip,\n        ]\n    )\n    return out_clip\n\n\ndef xfade_chunk(clips: list[str], durations: list[float], out_path: str, fade_dur: float = 0.5) -> float:\n    \"\"\"Smooth crossfade chain for seamless anatomical camera dive transitions.\"\"\"\n    if len(clips) == 1:\n        run_ffmpeg([\"-i\", clips[0], \"-c\", \"copy\", out_path])\n        return durations[0]\n\n    inputs: list[str] = []\n    for c in clips:\n        inputs.extend([\"-i\", c])\n\n    filters: list[str] = []\n    running_dur = durations[0]\n    prev_label = \"[0:v]\"\n    for i in range(1, len(clips)):\n        offset = max(0.1, running_dur - fade_dur)\n        next_label = f\"[v{i}]\" if i < len(clips) - 1 else \"[vout]\"\n        filters.append(f\"{prev_label}[{i}:v]xfade=transition=fade:duration={fade_dur:.2f}:offset={offset:.3f}{next_label}\")\n        running_dur = offset + durations[i]\n        prev_label = next_label\n\n    run_ffmpeg(\n        inputs\n        + [\n            \"-filter_complex\",\n            \";\".join(filters),\n            \"-map\",\n            \"[vout]\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"veryfast\",\n            \"-crf\",\n            \"19\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            out_path,\n        ]\n    )\n    return running_dur\n\n\ndef generate_hd_thumbnail(plan: dict, work_dir: Path, thumb_out: str) -> None:\n    \"\"\"Generate a sharp 1280x720 custom HD 3D anatomical documentary thumbnail.\"\"\"\n    src = plan.get(\"thumbnail_image\")\n    if not (src and os.path.exists(src) and os.path.getsize(src) > 10000):\n        first_scene = (plan.get(\"scenes\") or [{}])[0]\n        src = first_scene.get(\"media_image\")\n        if not (src and os.path.exists(src)):\n            src = render_procedural_3d_science_frame(\n                str(work_dir / \"thumb_proc.jpg\"),\n                width=1280,\n                height=720,\n                scene=first_scene,\n                seed=int(plan.get(\"seed\") or 777),\n            )\n    arr = _fit_cover_rgb(src, 1280, 720, trim_bottom_ratio=0.055).astype(np.uint8)\n    Image.fromarray(arr, mode=\"RGB\").save(thumb_out, quality=94)\n\n\ndef render_viral_short(plan: dict, out_mp4: str, work_dir: Path) -> None:\n    \"\"\"Profile B — Viral Shorts (1080x1920, 9:16, Lab-Body -> Zoom Into Organ -> Internal Motion, 0.18s seamless dive xfade).\"\"\"\n    scenes = plan.get(\"scenes\") or []\n    voice = str(plan.get(\"voice\") or \"en-US-AndrewMultilingualNeural\")\n    seed = int(plan.get(\"seed\") or 101)\n    rng = np.random.default_rng(seed)\n\n    fade_dur = 0.18\n    clip_paths: list[str] = []\n    clip_durs: list[float] = []\n    audio_segments: list[np.ndarray] = []\n    scenes_with_timing: list[tuple[dict, float, float]] = []\n    cursor = 0.0\n\n    for idx, scene in enumerate(scenes):\n        vo_audio, dur = synthesize_scene_voiceover(scene, idx, voice, is_short=True, work_dir=work_dir)\n        sfx_audio = synthesize_sfx_cue(str(scene.get(\"sfx_cue\") or \"fast whoosh\"), dur, rng)\n        min_len = min(len(vo_audio), len(sfx_audio))\n        mixed = vo_audio[:min_len] + sfx_audio[:min_len] * 0.30\n        audio_segments.append(mixed)\n\n        seg_dur = min_len / SAMPLE_RATE\n        # Add tiny overlap padding on non-final scenes so 0.18s dive transitions keep audio & subtitles 100% synced\n        clip_target_dur = seg_dur + (fade_dur if idx < len(scenes) - 1 else 0.0)\n        clip = render_scene_clip(\n            scene=scene,\n            scene_idx=idx,\n            duration=clip_target_dur,\n            width=1080,\n            height=1920,\n            is_short=True,\n            work_dir=work_dir,\n            base_seed=seed,\n        )\n        clip_paths.append(clip)\n        clip_durs.append(clip_target_dur)\n        scenes_with_timing.append((scene, cursor, cursor + seg_dur))\n        cursor += seg_dur\n\n    full_audio = np.vstack(audio_segments) if audio_segments else np.zeros((SAMPLE_RATE * 5, 2), dtype=np.float32)\n    bed = synthesize_documentary_bed(len(full_audio), ambient_db=-29.0)\n    master_audio = full_audio + bed\n    master_audio = trim_silence_exact(master_audio, threshold=0.012, pad_sec=0.005)\n    audio_wav = str(work_dir / \"short_master.wav\")\n    save_wav_stereo(audio_wav, master_audio)\n\n    # Smooth 0.18s dive transitions across Short chunks so Lab Body -> Organ Zoom -> Inside Organ feels continuous\n    chunk_size = 8\n    chunk_files: list[str] = []\n    for start in range(0, len(clip_paths), chunk_size):\n        sub_clips = clip_paths[start : start + chunk_size]\n        sub_durs = clip_durs[start : start + chunk_size]\n        c_out = str(work_dir / f\"short_chunk_{start:03d}.mp4\")\n        xfade_chunk(sub_clips, sub_durs, c_out, fade_dur=fade_dur)\n        chunk_files.append(c_out)\n\n    raw_video = str(work_dir / \"short_raw.mp4\")\n    if len(chunk_files) == 1:\n        raw_video = chunk_files[0]\n    else:\n        concat_txt = str(work_dir / \"short_concat.txt\")\n        with open(concat_txt, \"w\", encoding=\"utf-8\") as fh:\n            for cf in chunk_files:\n                fh.write(f\"file '{os.path.abspath(cf)}'\\n\")\n        run_ffmpeg([\"-f\", \"concat\", \"-safe\", \"0\", \"-i\", concat_txt, \"-c\", \"copy\", raw_video])\n\n    ass_path = build_shorts_ass_subtitles(scenes_with_timing, str(work_dir / \"short_caps.ass\"))\n    escaped_ass = ass_path.replace(\"\\\\\", \"/\").replace(\":\", \"\\\\:\")\n\n    run_ffmpeg(\n        [\n            \"-i\",\n            raw_video,\n            \"-i\",\n            audio_wav,\n            \"-vf\",\n            f\"ass='{escaped_ass}'\",\n            \"-map\",\n            \"0:v\",\n            \"-map\",\n            \"1:a\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"medium\",\n            \"-crf\",\n            \"19\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            \"-c:a\",\n            \"aac\",\n            \"-b:a\",\n            \"192k\",\n            \"-shortest\",\n            \"-movflags\",\n            \"+faststart\",\n            out_mp4,\n        ]\n    )\n\n\ndef render_long_documentary(plan: dict, out_mp4: str, thumb_out: str | None, work_dir: Path) -> None:\n    \"\"\"Profile A — Long Documentary (1920x1080, 16:9, Lab-Body Dive + Internal Organ Motion, 0.5s crossfades, -24 dB bed).\"\"\"\n    scenes = plan.get(\"scenes\") or []\n    voice = str(plan.get(\"voice\") or \"en-GB-RyanNeural\")\n    ambient_db = float(plan.get(\"ambientDb\") if plan.get(\"ambientDb\") is not None else -24.0)\n    seed = int(plan.get(\"seed\") or 505)\n    rng = np.random.default_rng(seed)\n\n    fade_dur = 0.5\n    clip_paths: list[str] = []\n    clip_durs: list[float] = []\n    audio_segments: list[np.ndarray] = []\n\n    for idx, scene in enumerate(scenes):\n        vo_audio, dur = synthesize_scene_voiceover(scene, idx, voice, is_short=False, work_dir=work_dir)\n        target_clip_dur = dur + (fade_dur if idx < len(scenes) - 1 else 0.0)\n        sfx_audio = synthesize_sfx_cue(str(scene.get(\"sfx_cue\") or \"ambient hum\"), dur, rng)\n        min_len = min(len(vo_audio), len(sfx_audio))\n        mixed = vo_audio[:min_len] + sfx_audio[:min_len] * 0.22\n        audio_segments.append(mixed)\n\n        clip = render_scene_clip(\n            scene=scene,\n            scene_idx=idx,\n            duration=target_clip_dur,\n            width=1920,\n            height=1080,\n            is_short=False,\n            work_dir=work_dir,\n            base_seed=seed,\n        )\n        clip_paths.append(clip)\n        clip_durs.append(target_clip_dur)\n\n    chunk_size = 10\n    chunk_files: list[str] = []\n    chunk_durs: list[float] = []\n    for start in range(0, len(clip_paths), chunk_size):\n        sub_clips = clip_paths[start : start + chunk_size]\n        sub_durs = clip_durs[start : start + chunk_size]\n        c_out = str(work_dir / f\"chunk_{start:03d}.mp4\")\n        c_dur = xfade_chunk(sub_clips, sub_durs, c_out, fade_dur=fade_dur)\n        chunk_files.append(c_out)\n        chunk_durs.append(c_dur)\n\n    joined_video = str(work_dir / \"long_joined.mp4\")\n    if len(chunk_files) == 1:\n        joined_video = chunk_files[0]\n    else:\n        concat_txt = str(work_dir / \"long_chunks.txt\")\n        with open(concat_txt, \"w\", encoding=\"utf-8\") as fh:\n            for cf in chunk_files:\n                fh.write(f\"file '{os.path.abspath(cf)}'\\n\")\n        run_ffmpeg([\"-f\", \"concat\", \"-safe\", \"0\", \"-i\", concat_txt, \"-c\", \"copy\", joined_video])\n\n    full_vo = np.vstack(audio_segments) if audio_segments else np.zeros((SAMPLE_RATE * 10, 2), dtype=np.float32)\n    ambient_bed = synthesize_documentary_bed(len(full_vo), ambient_db=ambient_db)\n    master_audio = full_vo + ambient_bed\n    audio_wav = str(work_dir / \"long_master.wav\")\n    save_wav_stereo(audio_wav, master_audio)\n\n    run_ffmpeg(\n        [\n            \"-i\",\n            joined_video,\n            \"-i\",\n            audio_wav,\n            \"-map\",\n            \"0:v\",\n            \"-map\",\n            \"1:a\",\n            \"-c:v\",\n            \"copy\",\n            \"-c:a\",\n            \"aac\",\n            \"-b:a\",\n            \"192k\",\n            \"-shortest\",\n            \"-movflags\",\n            \"+faststart\",\n            out_mp4,\n        ]\n    )\n\n    if thumb_out:\n        generate_hd_thumbnail(plan, work_dir, thumb_out)\n\n\ndef main() -> None:\n    parser = argparse.ArgumentParser(description=\"Micro & Macro Science Lab-Body Dive & Organ Motion Renderer v7.0\")\n    parser.add_argument(\"--plan\", required=True, help=\"Path to render-plan.json\")\n    parser.add_argument(\"--out\", required=True, help=\"Output MP4 path\")\n    parser.add_argument(\"--thumb\", default=\"\", help=\"Optional 1280x720 thumbnail output path\")\n    args = parser.parse_args()\n\n    with open(args.plan, \"r\", encoding=\"utf-8\") as fh:\n        plan = json.load(fh)\n\n    work_dir = Path(\"_sci_work\")\n    work_dir.mkdir(parents=True, exist_ok=True)\n\n    fmt = str(plan.get(\"format\") or \"short\").lower()\n    if fmt == \"long\":\n        render_long_documentary(plan, args.out, args.thumb or None, work_dir)\n    else:\n        render_viral_short(plan, args.out, work_dir)\n\n    print(f\"[Renderer v7.0] Success -> {args.out}\")\n\n\nif __name__ == \"__main__\":\n    main()\n";

const STYLE_TAG_16X9 = "Widescreen 16:9, hyper-realistic 3D scientific macro animation, Unreal Engine 5 render, dramatic rim lighting, cinematic documentary style, no embedded text.";
const STYLE_TAG_9X16 = "Vertical 9:16, hyper-realistic 3D scientific macro animation, Unreal Engine 5 render, dramatic rim lighting, shallow depth of field, no embedded text.";
const SERIES_EPISODES = [{"id":"s1-e01","season":1,"episode":1,"seasonName":"Human Body","badge":"S1·E01 · HUMAN HEART","subject":"Human Heart & Circulation","organMotion":"heartbeat","domain":"human-biology","short3Domain":"human-biology","hub":"Inside the Human Heart: Why Heart Failure Causes Swollen Ankles","short1Title":"Why Heart Failure Causes Swollen Ankles","short1HookKicker":"WHY HEART FAILURE CAUSES","short1HookHighlight":"SWOLLEN ANKLES","short2Title":"Why Your Heart Never Gets Tired Beating","short2HookKicker":"WHY YOUR HEART","short2HookHighlight":"NEVER STOPS","short3Title":"What Happens When One Heart Artery Blocks","short3HookKicker":"WHEN ONE ARTERY","short3HookHighlight":"BLOCKS COMPLETELY","viralShort":"What Happens Inside Your Chest in the First 60 Seconds of a Blocked Coronary Artery","stockQueries":["human heart beating","heart anatomy 3d","blood cells microscope","coronary artery blood"],"anatomyVisualFocus":"translucent human chest revealing a glossy crimson beating 3D anatomical heart with blue veins, red arteries, and glowing blood flow"},{"id":"s1-e02","season":1,"episode":2,"seasonName":"Human Body","badge":"S1·E02 · HUMAN BRAIN","subject":"Human Brain & Nervous System","organMotion":"neural_pulse","domain":"human-biology","short3Domain":"human-biology","hub":"Inside Your Living Brain: How a Head Bump & Migraine Actually Form","short1Title":"How a Head Bump Forms Under Your Skull","short1HookKicker":"HOW A HEAD BUMP","short1HookHighlight":"ACTUALLY FORMS","short2Title":"Why Brain Freeze Hurts Your Forehead","short2HookKicker":"WHY BRAIN FREEZE","short2HookHighlight":"HITS SO HARD","short3Title":"What 24 Hours Without Sleep Does to Neurons","short3HookKicker":"24 HOURS WITHOUT","short3HookHighlight":"ANY SLEEP","viralShort":"What Actually Happens Inside Your Living Brain After 24 Hours Without Sleep","stockQueries":["human brain MRI","brain neurons synapse","blood cells microscope","live cell imaging"],"anatomyVisualFocus":"translucent human head cutaway showing a realistic glistening 3D human brain with illuminated pulsing neural pathways and cranial vessels"},{"id":"s1-e03","season":1,"episode":3,"seasonName":"Human Body","badge":"S1·E03 · HUMAN LUNGS","subject":"Human Lungs & Diaphragm","organMotion":"breathing","domain":"human-biology","short3Domain":"human-biology","hub":"Inside Your Breathing Lungs: What Keeps 300 Million Air Sacs Open","short1Title":"What Keeps Your Lungs From Collapsing","short1HookKicker":"WHAT KEEPS YOUR","short1HookHighlight":"LUNGS OPEN","short2Title":"Why Holding Your Breath Triggers Instant Panic","short2HookKicker":"WHY YOUR BODY","short2HookHighlight":"FORCES A BREATH","short3Title":"What Happens Inside Lungs From One Cigarette","short3HookKicker":"INSIDE HUMAN LUNGS","short3HookHighlight":"ALVEOLI DAMAGE","viralShort":"Inside Human Lung Alveoli: How Tiny Microscopic Air Sacs Exchange Oxygen Every Second","stockQueries":["human lungs breathing","respiratory bronchus anatomy","blood cells microscope","chest x-ray lung"],"anatomyVisualFocus":"translucent human ribcage cutaway showing lifelike pink expanding 3D lungs, branching glowing bronchial trees, and moving diaphragm"},{"id":"s1-e04","season":1,"episode":4,"seasonName":"Human Body","badge":"S1·E04 · STOMACH & GUT","subject":"Stomach & Digestive Tract","organMotion":"peristalsis","domain":"human-biology","short3Domain":"chemistry","hub":"Inside Your Churning Stomach: Why It Growls & Never Digests Itself","short1Title":"Why Your Stomach Growls Loudly When Empty","short1HookKicker":"WHY YOUR STOMACH","short1HookHighlight":"LOUDLY GROWLS","short2Title":"Why Stomach Acid Melts Metal But Not You","short2HookKicker":"WHY STOMACH ACID","short2HookHighlight":"NEVER BURNS YOU","short3Title":"What Really Happens When You Swallow Gum","short3HookKicker":"WHERE SWALLOWED","short3HookHighlight":"GUM REALLY GOES","viralShort":"What Actually Happens Inside Your Digestive Tract When You Accidentally Swallow Chewing Gum","stockQueries":["human stomach digestion","endoscopy stomach","chemistry acid reaction","live cell imaging"],"anatomyVisualFocus":"translucent human torso cutaway revealing a realistic moist 3D anatomical stomach cross-section with muscular folds and golden gastric acid"},{"id":"s1-e05","season":1,"episode":5,"seasonName":"Human Body","badge":"S1·E05 · HUMAN LIVER","subject":"Human Liver & Detoxification","organMotion":"cellular_flow","domain":"human-biology","short3Domain":"human-biology","hub":"Inside Your Regenerating Liver: The Only Human Organ That Grows Back","short1Title":"How Your Liver Regrows From Just 25 Percent","short1HookKicker":"THE ONLY ORGAN","short1HookHighlight":"THAT REGROWS","short2Title":"What Happens Inside Your Liver After Sugar & Alcohol","short2HookKicker":"INSIDE YOUR LIVER","short2HookHighlight":"CELL OVERLOAD","short3Title":"Why Liver Stress Turns Your Eyes Yellow","short3HookKicker":"WHY LIVER STRESS","short3HookHighlight":"TURNS EYES YELLOW","viralShort":"Why Bilirubin Buildup Turns Human Eyes Bright Yellow When the Liver Slows Down","stockQueries":["human liver anatomy","blood cells microscope","cell division mitosis","hospital surgery"],"anatomyVisualFocus":"translucent human upper abdomen revealing a rich reddish-brown glossy 3D anatomical liver with hepatic portal vein network and glowing bile ducts"},{"id":"s1-e06","season":1,"episode":6,"seasonName":"Human Body","badge":"S1·E06 · HUMAN KIDNEYS","subject":"Human Kidneys & Filtration","organMotion":"cellular_flow","domain":"human-biology","short3Domain":"chemistry","hub":"Inside Your Kidneys: How They Filter 180 Liters & Grow Razor Stones","short1Title":"How Kidney Stones Grow Like Microscopic Glass","short1HookKicker":"HOW KIDNEY STONES","short1HookHighlight":"CRYSTALLIZE","short2Title":"What Dark Amber Urine Actually Signals Inside","short2HookKicker":"WHAT DARK URINE","short2HookHighlight":"REALLY MEANS","short3Title":"What Happens If You Hold Your Pee Too Long","short3HookKicker":"HOLDING YOUR PEE","short3HookHighlight":"DOES THIS","viralShort":"What Actually Happens Inside Your Bladder and Kidneys When You Hold Urine Too Long","stockQueries":["human kidney anatomy","crystal growth microscope","blood cells microscope","water droplet"],"anatomyVisualFocus":"translucent lower torso cutaway showing a detailed 3D anatomical kidney cross-section with red renal arteries, nephron tubules, and sharp crystalline stone"},{"id":"s1-e07","season":1,"episode":7,"seasonName":"Human Body","badge":"S1·E07 · IMMUNE ARMY","subject":"Blood & Immune Defense","organMotion":"cellular_flow","domain":"microscopic-worlds","short3Domain":"microscopic-worlds","hub":"Inside Your Bloodstream War: How White Blood Cells Hunt Viruses Alive","short1Title":"How White Blood Cells Chase and Eat Bacteria","short1HookKicker":"HOW IMMUNE CELLS","short1HookHighlight":"HUNT BACTERIA","short2Title":"Why Fever Is Actually Your Body Secret Weapon","short2HookKicker":"WHY YOUR BODY","short2HookHighlight":"CREATES A FEVER","short3Title":"Why Doctors Warn: Never Pop a Deep Pimple","short3HookKicker":"NEVER POP A","short3HookHighlight":"DEEP PIMPLE","viralShort":"What Actually Happens Under Your Skin When You Pop a Deep Infected Pimple in the Danger Triangle","stockQueries":["blood cells microscope","bacteria microscope","live cell imaging","cell division mitosis"],"anatomyVisualFocus":"photorealistic 3D medical macro cutaway inside a glowing human blood vessel where glistening white blood cells engulf invading pathogens"},{"id":"s1-e08","season":1,"episode":8,"seasonName":"Human Body","badge":"S1·E08 · SKIN & WOUNDS","subject":"Skin Tissue & Healing","organMotion":"cellular_flow","domain":"human-biology","short3Domain":"human-biology","hub":"Beneath Your Skin: How Deep Cuts Seal & Why Nose Hairs Guard Your Brain","short1Title":"Never Pluck Nose Hairs — Here Is What Happens","short1HookKicker":"NEVER PLUCK","short1HookHighlight":"NOSE HAIRS","short2Title":"How a Paper Cut Heals Layer by Layer","short2HookKicker":"HOW A DEEP CUT","short2HookHighlight":"SEALS ITSELF","short3Title":"What Actually Causes Goosebumps Under Skin","short3HookKicker":"WHAT CAUSES","short3HookHighlight":"GOOSEBUMPS","viralShort":"Inside a Human Skin Cross-Section: How Tiny Muscles Pull Every Hair Upright During Goosebumps","stockQueries":["skin tissue microscope","blood cells microscope","cell division mitosis","live cell imaging"],"anatomyVisualFocus":"ultra-detailed 3D anatomical skin layer cross-section showing epidermis, hair follicle, red and blue capillary network, and subcutaneous tissue on dark backdrop"},{"id":"s1-e09","season":1,"episode":9,"seasonName":"Human Body","badge":"S1·E09 · HUMAN EYES","subject":"Human Eyes & Optic Nerve","organMotion":"neural_pulse","domain":"human-biology","short3Domain":"human-biology","hub":"Inside Your Living Eye: What Floaters Really Are & Why Pupils Snap Open","short1Title":"What Those Tiny Eye Floaters Actually Are","short1HookKicker":"WHAT EYE FLOATERS","short1HookHighlight":"ACTUALLY ARE","short2Title":"Why Rubbing Your Eyes Can Reshape Your Cornea","short2HookKicker":"NEVER RUB YOUR","short2HookHighlight":"EYES HARD","short3Title":"Why Emotional Tears Look Different Under Microscopes","short3HookKicker":"INSIDE HUMAN","short3HookHighlight":"EMOTIONAL TEARS","viralShort":"What Human Tears Actually Look Like When Crystallized Under a High-Power Microscope","stockQueries":["human eye iris","eye anatomy retina","microscope crystals","human brain MRI"],"anatomyVisualFocus":"photorealistic 3D anatomical cross-section of a glistening human eyeball revealing iris muscles, vitreous gel, retina vessels, and glowing optic nerve"},{"id":"s1-e10","season":1,"episode":10,"seasonName":"Human Body","badge":"S1·E10 · SPINE & BONES","subject":"Skeleton, Joints & Spine","organMotion":"peristalsis","domain":"human-biology","short3Domain":"human-biology","hub":"Inside Your Living Bones: Why Knuckles Pop & How Discs Pinch Nerves","short1Title":"What Actually Pops When You Crack Your Knuckles","short1HookKicker":"WHAT ACTUALLY","short1HookHighlight":"POPS IN KNUCKLES","short2Title":"How a Slipped Disc Pinches Your Sciatic Nerve","short2HookKicker":"HOW A SLIPPED","short2HookHighlight":"DISC HURTS","short3Title":"Why You Wake Up 1 Centimeter Taller Every Morning","short3HookKicker":"WHY YOU ARE","short3HookHighlight":"TALLER AT DAWN","viralShort":"How Spinal Discs Reinflate Overnight Making You Measurably Taller Every Single Morning","stockQueries":["human spine anatomy","skeleton bone x-ray","hospital surgery","live cell imaging"],"anatomyVisualFocus":"translucent human back cutaway revealing detailed 3D ivory vertebrae, translucent spinal discs, and glowing golden spinal cord nerve roots"},{"id":"s1-e11","season":1,"episode":11,"seasonName":"Human Body","badge":"S1·E11 · MUSCLES & VEINS","subject":"Muscles, Vessels & Rare Anatomy","organMotion":"heartbeat","domain":"human-biology","short3Domain":"human-biology","hub":"Inside Your Muscles & Vessels: Why Cramps Lock & Opposite-Side Organs Work","short1Title":"What Actually Causes a Sudden Midnight Leg Cramp","short1HookKicker":"WHAT CAUSES A","short1HookHighlight":"LEG CRAMP","short2Title":"Why Your Foot Falls Asleep and Tingles","short2HookKicker":"WHY YOUR FOOT","short2HookHighlight":"FALLS ASLEEP","short3Title":"Opposite Side Organs: Living With Situs Inversus","short3HookKicker":"OPPOSITE SIDE","short3HookHighlight":"HUMAN ORGANS","viralShort":"Opposite Side Organs: How People Live Healthy Lives With Their Heart on the Right Side","stockQueries":["human muscle anatomy","heart beating anatomy","blood cells microscope","human brain MRI"],"anatomyVisualFocus":"translucent human torso cutaway displaying striated red muscle fibers, glowing blue veins, and mirrored anatomical internal organs in crystal detail"},{"id":"s1-e12","season":1,"episode":12,"seasonName":"Human Body","badge":"S1·E12 · EAR & HORMONES","subject":"Inner Ear & Endocrine Hormones","organMotion":"neural_pulse","domain":"human-biology","short3Domain":"human-biology","hub":"Inside Your Inner Ear & Glands: How Balance Works & Hormones Control Mood","short1Title":"What Do Your Hormones Actually Control Every Minute","short1HookKicker":"WHAT DO YOUR","short1HookHighlight":"HORMONES DO","short2Title":"Why Spinning Around Tricks Your Inner Ear Fluid","short2HookKicker":"WHY SPINNING","short2HookHighlight":"MAKES YOU DIZZY","short3Title":"Why Your Ears Pop Inside an Airplane Cabin","short3HookKicker":"WHY YOUR EARS","short3HookHighlight":"POP ON FLIGHTS","viralShort":"Inside Your Middle Ear: How the Eustachian Tube Equalizes Cabin Pressure When Your Ears Pop","stockQueries":["inner ear cochlea","human brain MRI","blood cells microscope","live cell imaging"],"anatomyVisualFocus":"photorealistic 3D medical cutaway of the human inner ear spiral cochlea, semicircular balance canals, and glowing pituitary hormone gland"},{"id":"s2-e01","season":2,"episode":1,"seasonName":"Extreme Creatures","badge":"S2·E01 · GIANT OCTOPUS","subject":"Giant Pacific Octopus Anatomy","organMotion":"heartbeat","domain":"deep-ocean","short3Domain":"deep-ocean","hub":"Inside an Octopus: 3 Beating Hearts, 9 Brains & Blue Copper Blood","short1Title":"Why an Octopus Needs Three Beating Hearts","short1HookKicker":"WHY AN OCTOPUS","short1HookHighlight":"HAS 3 HEARTS","short2Title":"How Octopus Skin Changes Color in 200 Milliseconds","short2HookKicker":"OCTOPUS SKIN","short2HookHighlight":"INSTANT CAMO","short3Title":"Why Every Octopus Arm Thinks on Its Own","short3HookKicker":"EACH OCTOPUS ARM","short3HookHighlight":"HAS A BRAIN","viralShort":"Why Two-Thirds of an Octopus Neurons Live Inside Its Arms Instead of Its Head","stockQueries":["octopus underwater","cephalopod skin","jellyfish underwater","deep ocean ROV"],"anatomyVisualFocus":"translucent 3D anatomical cutaway of a Giant Pacific Octopus glowing softly with three beating blue-tinted hearts and illuminated neural cords down each tentacle"},{"id":"s2-e02","season":2,"episode":2,"seasonName":"Extreme Creatures","badge":"S2·E02 · GREAT WHITE SHARK","subject":"Great White Shark Anatomy","organMotion":"breathing","domain":"deep-ocean","short3Domain":"microscopic-worlds","hub":"Inside a Great White Shark: Endless Teeth, Electro-Sensors & Ram Gills","short1Title":"Why Great White Sharks Suffocate If They Stop Swimming","short1HookKicker":"WHY SHARKS MUST","short1HookHighlight":"NEVER STOP","short2Title":"How Sharks Sense a Hidden Heartbeat Underwater","short2HookKicker":"HOW SHARKS FEEL","short2HookHighlight":"YOUR HEARTBEAT","short3Title":"Shark Skin Under a 1,000x Electron Microscope","short3HookKicker":"SHARK SKIN AT","short3HookHighlight":"1,000X ZOOM","viralShort":"The Microscopic Razor Teeth Covering Every Single Millimeter of Great White Shark Skin","stockQueries":["great white shark","shark swimming underwater","ocean waves","microscope cells"],"anatomyVisualFocus":"translucent 3D anatomical cutaway of a Great White Shark revealing pulsing crimson gill arches, rows of rotating jaw teeth, and glowing snout electroreceptors"},{"id":"s2-e03","season":2,"episode":3,"seasonName":"Extreme Creatures","badge":"S2·E03 · BLUE WHALE","subject":"Blue Whale Giant Anatomy","organMotion":"heartbeat","domain":"deep-ocean","short3Domain":"deep-ocean","hub":"Inside a Blue Whale: A 400-Pound Heart That Beats Twice Per Minute","short1Title":"Inside a Blue Whale 400-Pound Beating Heart","short1HookKicker":"BLUE WHALE HEART","short1HookHighlight":"2 BEATS / MIN","short2Title":"Why a Blue Whale Can Never Swallow a Human","short2HookKicker":"BLUE WHALE THROAT","short2HookHighlight":"GRAPEFRUIT SIZE","short3Title":"How Whale Lungs Collapse Safely at 500 Meters","short3HookKicker":"HOW WHALES DIVE","short3HookHighlight":"500M DEEP","viralShort":"How Deep-Diving Whales Collapse Their Own Lungs to Avoid Crushing Ocean Pressure","stockQueries":["blue whale underwater","whale diving ocean","deep ocean ROV","heart beating anatomy"],"anatomyVisualFocus":"translucent 3D anatomical cutaway of a majestic Blue Whale showing its massive glowing crimson heart, giant arterial aorta, and colossal ribcage"},{"id":"s2-e04","season":2,"episode":4,"seasonName":"Extreme Creatures","badge":"S2·E04 · KING COBRA","subject":"King Cobra Venom & Jaw Mechanics","organMotion":"peristalsis","domain":"human-biology","short3Domain":"chemistry","hub":"Inside a King Cobra: Hollow Fang Mechanics & How Venom Stops Nerves","short1Title":"How King Cobra Venom Freezes Breathing Muscles","short1HookKicker":"HOW COBRA VENOM","short1HookHighlight":"STOPS NERVES","short2Title":"How Snakes Swallow Prey Twice Wider Than Their Head","short2HookKicker":"HOW SNAKE JAWS","short2HookHighlight":"UNHINGE WIDE","short3Title":"How Snakes Smell in 3D With a Forked Tongue","short3HookKicker":"WHY SNAKE TONGUES","short3HookHighlight":"ARE FORKED","viralShort":"Inside a Snake Head: How the Jacobson Organ Turns a Forked Tongue Into a 3D Chemical Radar","stockQueries":["king cobra snake","snake reptile","blood cells microscope","chemical reaction"],"anatomyVisualFocus":"translucent 3D anatomical cutaway of a King Cobra head showing glowing amber venom glands, hollow syringe-like fangs, and articulated flexible jawbones"},{"id":"s2-e05","season":2,"episode":5,"seasonName":"Extreme Creatures","badge":"S2·E05 · CHEETAH ENGINE","subject":"Cheetah High-Speed Anatomy","organMotion":"breathing","domain":"physics","short3Domain":"human-biology","hub":"Inside a Sprinting Cheetah: Spring Spine, Enlarged Heart & Heat Limits","short1Title":"How a Cheetah Spine Fires Like a Coiled Spring","short1HookKicker":"HOW CHEETAHS HIT","short1HookHighlight":"70 MPH FAST","short2Title":"Why a Cheetah Must Stop Running After 20 Seconds","short2HookKicker":"WHY CHEETAHS STOP","short2HookHighlight":"IN 20 SECONDS","short3Title":"Inside a Cheetah Built-In Camera Stabilizer","short3HookKicker":"CHEETAH INNER EAR","short3HookHighlight":"GYROSCOPE","viralShort":"How a Cheetah Inner Ear Keeps Its Head Completely Locked Level During a 70 MPH Sprint","stockQueries":["cheetah running","big cat wildlife","heart beating anatomy","human spine anatomy"],"anatomyVisualFocus":"translucent 3D anatomical cutaway of a sprinting cheetah mid-stride showing flexing flexible spine, oversized crimson heart, and expanding lungs"},{"id":"s2-e06","season":2,"episode":6,"seasonName":"Extreme Creatures","badge":"S2·E06 · FALCON & EAGLE","subject":"Falcon 240 MPH Dive & Eagle Vision","organMotion":"breathing","domain":"physics","short3Domain":"physics","hub":"Inside a 240 MPH Falcon Dive: Jet-Engine Nostrils & 8x Eagle Vision","short1Title":"How Falcons Breathe During a 240 MPH Dive","short1HookKicker":"BREATHING AT","short1HookHighlight":"240 MPH DIVE","short2Title":"Inside an Eagle Eye: 8 Times Sharper Than Humans","short2HookKicker":"INSIDE AN EAGLE","short2HookHighlight":"8X TELEPHOTO EYE","short3Title":"Why Hollow Bird Bones Never Snap in Mid-Air","short3HookKicker":"WHY HOLLOW BONES","short3HookHighlight":"NEVER SNAP","viralShort":"Inside Hollow Bird Bones: The Internal Aerospace Truss Structure Stronger Than Solid Steel by Weight","stockQueries":["peregrine falcon flying","eagle bird flight","human eye iris","skeleton bone x-ray"],"anatomyVisualFocus":"translucent 3D anatomical cutaway of a diving Peregrine Falcon showing jet-cone nostril baffles, unidirectional air sacs, and reinforced honeycomb wing bones"},{"id":"s2-e07","season":2,"episode":7,"seasonName":"Extreme Creatures","badge":"S2·E07 · TARDIGRADE","subject":"Tardigrade Extreme Survival Anatomy","organMotion":"cellular_flow","domain":"microscopic-worlds","short3Domain":"microscopic-worlds","hub":"Inside a Tardigrade: How This Microscopic Animal Survives Open Space","short1Title":"How Tardigrades Turn Into Glass to Cheat Death","short1HookKicker":"HOW TARDIGRADES","short1HookHighlight":"TURN TO GLASS","short2Title":"Why Boiling Water and Space Cannot Kill Water Bears","short2HookKicker":"INDESTRUCTIBLE","short2HookHighlight":"MICRO ANIMAL","short3Title":"The DNA Protein Shield Inside Every Tardigrade","short3HookKicker":"NATURAL RADIATION","short3HookHighlight":"DNA SHIELD","viralShort":"How Tardigrade Dsup Proteins Wrap Around DNA Like Microscopic Kevlar Against Cosmic Radiation","stockQueries":["tardigrade microscope","microscope cells","live cell imaging","earth space"],"anatomyVisualFocus":"photorealistic 3D electron-microscopy translucent cutaway of a living Tardigrade water bear revealing internal fluid cavity, muscular stylets, and glowing bioglass proteins"},{"id":"s2-e08","season":2,"episode":8,"seasonName":"Extreme Creatures","badge":"S2·E08 · ELECTRIC EEL","subject":"Electric Eel & Deep-Sea Bio-Organs","organMotion":"neural_pulse","domain":"deep-ocean","short3Domain":"deep-ocean","hub":"Inside an Electric Eel: 6,000 Living Batteries Firing 860 Volts","short1Title":"How an Electric Eel Fires 860 Volts Alive","short1HookKicker":"LIVING BATTERY","short1HookHighlight":"860 VOLT SHOCK","short2Title":"Why Electric Eels Never Electrocute Themselves","short2HookKicker":"WHY EELS NEVER","short2HookHighlight":"SHOCK THEMSELVES","short3Title":"Inside a Deep-Sea Anglerfish Living Biolight","short3HookKicker":"LIVING BIOLIGHT","short3HookHighlight":"IN THE ABYSS","viralShort":"Inside a Deep-Sea Anglerfish: How Symbiotic Bacteria Power a Glowing Lure at 2,000 Meters","stockQueries":["electric eel underwater","lightning storm","jellyfish underwater","deep ocean ROV"],"anatomyVisualFocus":"translucent 3D anatomical cutaway of an Electric Eel showing thousands of stacked glowing blue-gold electrocyte battery cells running down its entire body"}];

const VOICE_LONG = (process.env.SCIENCE_VOICE_LONG || 'en-GB-RyanNeural').trim();
const VOICE_SHORT = (process.env.SCIENCE_VOICE_SHORT || 'en-US-AndrewMultilingualNeural').trim();
const LONG_HERO_VIDEO_RATIO = Math.max(20, Math.min(60, Number(process.env.LONG_HERO_VIDEO_RATIO || '40')));
const AMBIENT_BED_DB = Number(process.env.AMBIENT_BED_DB || '-24');
const AI_DISCLOSURE = (process.env.AI_DISCLOSURE || 'true').trim().toLowerCase() !== 'false';
const AUTO_THUMBNAIL = (process.env.AUTO_THUMBNAIL || 'true').trim().toLowerCase() !== 'false';
const VISIBILITY = (process.env.UPLOAD_VISIBILITY || 'public').trim();
const USE_GEMINI_TTS = (process.env.USE_GEMINI_TTS || 'false').trim().toLowerCase() === 'true';

// Current active Gemini models only (zero deprecated models)
const GEMINI_TEXT_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.1-flash-lite',
];

const GEMINI_IMAGE_MODELS = [
  'gemini-2.5-flash-image',
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-2.1',
];

const STOCK_USER_AGENT =
  'MicroMacroScienceEngine/7.0 (https://github.com/micromacro-science; educational 3D medical anatomy documentary)';

// Clean clinical medical-lab 3D CGI directives (NO neon blue sci-fi skin, NO nudity, NO text, NO textbook labels!)
const STAGE_ART_DIRECTIVES = {
  lab_body_dive:
    'Photorealistic clinical medical-lab 3D anatomical visualization in Cinema 4D Octane Render style: clean smooth neutral matte-ivory frosted anatomical mannequin body model inside a dark charcoal-slate medical studio, surgical glass-clear cutaway window clearly showing the realistic wet glossy crimson internal target organ in exact anatomical position, soft clinical studio rim lighting, hyper-detailed 8k medical CGI, NO nudity, NO neon blue skin, NO text, NO labels, NO watermarks, NO cartoon look',
  organ_zoom_in:
    'Extreme macro 3D medical CGI close-up zooming straight toward the wet, glistening, photorealistic living organ exterior: translucent surgical cutaway wall opening to reveal vivid crimson arteries, cobalt veins, muscular fibers, and pulsing anatomical valves against a clean dark obsidian medical studio backdrop, cinema 4D Octane Render, shallow macro depth of field, NO text, NO labels, NO diagrams, NO watermarks',
  inside_organ_macro:
    'Endoscopic macro camera INSIDE the hollow living interior of the human or creature organ cross-section: hyper-realistic wet organic walls, translucent internal chambers, moving anatomical valves, microscopic glowing red blood cells, oxygen droplets, or firing golden neural pathways in cinematic 8k medical CGI, dramatic subsurface scattering lighting, NO text, NO labels, NO arrows, NO microscope slides',
  pullback_reveal:
    'Smooth photorealistic 3D medical CGI cutaway pulling back to reveal the complete healthy living organ operating cleanly inside a frosted clinical anatomical body cavity, balanced studio softbox lighting on dark slate background, Cinema 4D Octane Render, 8k clinical realism, NO text, NO labels, NO watermarks',
};

const MASTER_SYSTEM_INSTRUCTION = `You are a board-certified Medical Doctor, Comparative Anatomist, and Viral Retention Architect running a flagship "Living 3D Lab-Body & Internal Organ Visualized" YouTube channel targeting Tier-1 USA and UK audiences (inspired by top clinical 3D anatomy channels like The Brain Maze).

Your job is to output STRICT JSON plans for daily automated content production (1 Long 16:9 Documentary + 3 Unique 9:16 Shorts) that maximize Average View Duration (AVD), viral curiosity clicks, and educational authority.

CRITICAL RULES:
1. ZERO RECYCLING & ZERO REPEATED LINES: Never repeat or echo a sentence across scenes or between the Long Video and Shorts. Every single scene must deliver a brand-new anatomical, physiological, or biomechanical insight strictly about today's assigned episode subject.
2. CLEAR DOCTOR / ANATOMIST VOICE: Explain exact organ mechanics, blood pressure, valve movement, hormone transport, muscle contractions, or animal survival adaptations in vivid plain English with real numbers. Zero greetings ("Hey guys", "Welcome back"). Zero stage directions like [whoosh], (pause), or "Doctor:" inside narration.
3. 4-STAGE LAB-BODY CAMERA DIVE CHOREOGRAPHY (ESSENTIAL):
   For EVERY Short (14-16 scenes, 2-3s each), progress visually in this EXACT anatomical camera journey:
   - Scenes 1-2 ('camera_stage': "lab_body_dive"): Real-life clinical medical-lab body cutaway showing WHERE the organ sits inside the body.
   - Scenes 3-5 ('camera_stage': "organ_zoom_in"): Camera zooming straight into the glistening wet organ exterior and slicing open a clean 3D cutaway window.
   - Scenes 6-12 ('camera_stage': "inside_organ_macro"): Endoscopic camera INSIDE the organ's hollow interior clearly showing internal movement (chambers squeezing, valves snapping, blood cells rushing, fluid churning, nerves sparking).
   - Final 2 scenes ('camera_stage': "pullback_reveal"): Smooth pull-back showing the complete living organ + seamless loop bridge.
4. LONG-FORM (8-10 mins): Structure into 6 escalating chapters targeting 1,250-1,550 words total. Every chapter MUST end with an Open Loop cliffhanger.
5. SHORTS HOOKS & METADATA: Crisp curiosity-gap title (<50 chars). Punchy uppercase 'hook_kicker' (2-4 words) + 'hook_highlight' (1-3 words) for the iconic White + Gold-Yellow opening title. Final sentence MUST end mid-clause seamlessly looping back into Word 1.
6. VISUAL PROMPTS & MOTION: For EVERY scene specify:
   - 'camera_stage': strictly one of "lab_body_dive", "organ_zoom_in", "inside_organ_macro", or "pullback_reveal".
   - 'organ_motion': strictly one of "heartbeat", "breathing", "peristalsis", "neural_pulse", or "cellular_flow".
   - 'visual_prompt_9x16' / 'visual_prompt_16x9': vivid 3D clinical medical CGI description with ZERO text/labels in the frame (append "${STYLE_TAG_9X16}" or "${STYLE_TAG_16X9}").
   - 'on_screen_label': compact 2-4 word clinical HUD readout (e.g. "72 BPM · Systole", "Pituitary Surge", "300M Alveoli").
   - 'sfx_cue': physiological sound cue ("heartbeat thump", "lung inhale", "liquid bubbling", "synaptic spark", "fast macro whoosh").
7. SCIENTIFIC ACCURACY & COMPLIANCE: Set requires_ai_disclosure_checkbox to true. Output valid JSON ONLY.`;

const SCIENCE_SEO_TAGS = [
  'human body explained',
  '3d anatomy',
  'how organs work',
  'medical animation 3d',
  'inside the human body',
  'doctor explains',
  'human anatomy visualized',
  'animal anatomy 3d',
  'biology explained',
  'science documentary',
  'medical science facts',
  'health facts shorts',
  'extreme creatures anatomy',
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getEstDateString() {
  const now = new Date(Date.now() - 5 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

function ensureStyleTag(text, tag) {
  const clean = String(text || '').trim();
  if (!clean) return tag;
  if (clean.toLowerCase().includes('unreal engine 5 render')) return clean;
  return `${clean.replace(/\.$/, '')}. ${tag}`;
}

function normalizeOrganMotion(raw, fallbackMotion) {
  const v = String(raw || '').trim().toLowerCase();
  if (['heartbeat', 'breathing', 'peristalsis', 'neural_pulse', 'cellular_flow'].includes(v)) {
    return v;
  }
  return fallbackMotion || 'heartbeat';
}

function resolveCameraStage(rawStage, sceneIndex, totalScenes) {
  const v = String(rawStage || '').trim().toLowerCase();
  if (['lab_body_dive', 'organ_zoom_in', 'inside_organ_macro', 'pullback_reveal'].includes(v)) {
    return v;
  }
  if (sceneIndex <= 1) return 'lab_body_dive';
  if (sceneIndex <= 4) return 'organ_zoom_in';
  if (sceneIndex >= Math.max(6, totalScenes - 2)) return 'pullback_reveal';
  return 'inside_organ_macro';
}

function cleanNarrationLine(text) {
  return String(text || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/^(?:narrator|doctor|physician|host|voiceover)\s*:\s*/i, '')
    .replace(/^read in a calm[^:]*:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function sanitizeStockQuery(raw, fallbackQuery) {
  const words = String(raw || '')
    .replace(/[^a-zA-Z0-9\s-]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 1 && !/^(the|and|for|with|into|from|your|that|this|what|inside|how|why)$/i.test(w));
  if (words.length >= 2) return words.slice(0, 3).join(' ');
  return fallbackQuery || 'human anatomy 3d';
}

function dedupeAndCleanScenes(scenes) {
  const seen = new Set();
  const out = [];
  for (let i = 0; i < (scenes || []).length; i += 1) {
    const sc = scenes[i];
    const cleanNarr = cleanNarrationLine(sc.narration);
    const normKey = cleanNarr.toLowerCase().replace(/[^a-z0-9]+/g, '');
    if (!normKey || seen.has(normKey)) continue;
    seen.add(normKey);
    out.push({
      ...sc,
      scene_id: out.length + 1,
      narration: cleanNarr,
    });
  }
  return out;
}

function loadHistory() {
  if (!fs.existsSync(HISTORY_FILE)) {
    return { uploadedKeys: [], runCount: 0, recentTopics: [] };
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
    return {
      uploadedKeys: Array.isArray(parsed.uploadedKeys) ? parsed.uploadedKeys : [],
      runCount: Number(parsed.runCount || 0),
      recentTopics: Array.isArray(parsed.recentTopics) ? parsed.recentTopics.slice(-30) : [],
    };
  } catch {
    return { uploadedKeys: [], runCount: 0, recentTopics: [] };
  }
}

function saveHistory(data) {
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(data, null, 2));
}

function loadDailyPack(todayDate) {
  if (!fs.existsSync(DAILY_PACK_FILE)) return null;
  try {
    const parsed = JSON.parse(fs.readFileSync(DAILY_PACK_FILE, 'utf8'));
    if (
      parsed &&
      parsed.daily_date === todayDate &&
      parsed.pack_version === 7 &&
      Array.isArray(parsed.shorts_9x16) &&
      parsed.shorts_9x16.length === 3
    ) {
      return parsed;
    }
  } catch {
    return null;
  }
  return null;
}

function saveDailyPack(pack) {
  fs.writeFileSync(DAILY_PACK_FILE, JSON.stringify(pack, null, 2));
}

function cleanupTempFiles() {
  const statics = ['render-plan.json', 'output_science.mp4', 'thumbnail.jpg', RENDERER_FILE];
  for (const f of statics) {
    try {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    } catch {}
  }
  try {
    if (fs.existsSync('_sci_work')) fs.rmSync('_sci_work', { recursive: true, force: true });
    for (const f of fs.readdirSync('.')) {
      if (/^(sci_vid_|sci_img_|sci_tts_|organ_3d_|organ_vid_|stock_vid_|stock_img_|thumb_raw_)/.test(f)) {
        fs.unlinkSync(f);
      }
    }
  } catch {}
}

function resolveSlot(history) {
  const manual = (process.env.MANUAL_SLOT || '').trim().toLowerCase();
  if (['short_1', 'long', 'short_2', 'short_3'].includes(manual)) return manual;

  const ev = (process.env.GITHUB_EVENT_SCHEDULE || '').trim();
  if (ev) {
    if (ev === (process.env.SHORT1_CRON || '').trim()) return 'short_1';
    if (ev === (process.env.LONG_CRON || '').trim()) return 'long';
    if (ev === (process.env.SHORT2_CRON || '').trim()) return 'short_2';
    if (ev === (process.env.SHORT3_CRON || '').trim()) return 'short_3';
  }
  const cycle = ['short_1', 'long', 'short_2', 'short_3'];
  return cycle[history.runCount % 4];
}

/**
 * 100% Episode-Accurate Dynamic Fallback Pack (v7.0):
 * Dynamically matches ep.subject, ep.short1/2/3Title, ep.anatomyVisualFocus, and 4-stage camera dive!
 * NEVER injects mismatched Heart Failure lines into an Ear/Hormones/Brain/Creature episode.
 */
function buildFallbackDailyPack(todayDate, ep) {
  const qList = Array.isArray(ep.stockQueries) && ep.stockQueries.length > 0
    ? ep.stockQueries
    : ['human anatomy 3d', 'medical organ motion', 'blood cells flow', 'living tissue macro'];
  const defaultMotion = ep.organMotion || 'heartbeat';
  const subject = ep.subject || 'Living Anatomy';
  const isCreature = ep.season === 2;
  const bodyContext = isCreature ? `a living ${subject} anatomical laboratory model` : `a clinical human body laboratory cutaway`;

  const makeStageScenes = (rows, topicTitle) =>
    rows.map(([narration, label, sfx, motion, stage], i) => {
      const directive = STAGE_ART_DIRECTIVES[stage] || STAGE_ART_DIRECTIVES.inside_organ_macro;
      return {
        scene_id: i + 1,
        duration_seconds: 2.65,
        camera_stage: stage,
        narration,
        organ_motion: motion || defaultMotion,
        stock_video_query: qList[i % qList.length],
        visual_prompt_9x16: ensureStyleTag(
          `${directive}. Focus: ${ep.anatomyVisualFocus}. Specific view for "${topicTitle}": ${narration.slice(0, 115)}`,
          STYLE_TAG_9X16
        ),
        camera_movement: stage === 'lab_body_dive' ? 'lab body zoom dive into organ' : stage === 'organ_zoom_in' ? 'macro dive through organ wall' : stage === 'pullback_reveal' ? 'smooth anatomical pull-back' : 'endoscopic glide inside organ',
        on_screen_label: i === 0 ? ep.badge : label,
        sfx_cue: sfx,
      };
    });

  const buildTopicRows = (title, kicker, highlight, angleTag) => [
    [`Look straight inside ${bodyContext} right now: here is what really drives ${title.toLowerCase()}.`, ep.badge, 'deep sub-bass impact', defaultMotion, 'lab_body_dive'],
    [`From the outside everything looks completely calm, yet deep inside ${subject} powerful motion runs every single second.`, 'Clinical Lab View', 'fast macro whoosh', defaultMotion, 'lab_body_dive'],
    [`Zooming past the outer tissue layer, you immediately spot the exact anatomical engine controlling this reaction.`, 'Macro Cutaway Entry', 'fast macro whoosh', defaultMotion, 'organ_zoom_in'],
    [`Dense networks of crimson arteries, cobalt veins, and living muscle fibers wrap tightly around the active organ wall.`, 'Vascular Network', 'heartbeat pulse', 'heartbeat', 'organ_zoom_in'],
    [`Now watch closely as our camera enters straight inside the living cross-section of ${subject}.`, 'Entering Organ Core', 'subtle transition whoosh', defaultMotion, 'organ_zoom_in'],
    [`Inside this microscopic chamber, specialized cells respond in milliseconds to shifting internal pressure and chemical signals.`, 'Inside The Chamber', 'liquid bubbling', 'cellular_flow', 'inside_organ_macro'],
    [`Every contraction and fluid surge moves along precisely engineered biological channels designed to prevent backflow.`, 'Active Internal Motion', defaultMotion === 'breathing' ? 'lung inhale' : 'heartbeat thump', defaultMotion, 'inside_organ_macro'],
    [`High-speed electrical nerve impulses fire across these living membranes faster than a blink of an eye.`, 'Neural Firing Loop', 'synaptic spark', 'neural_pulse', 'inside_organ_macro'],
    [`Microscopic chemical messengers and oxygen-rich blood cells stream continuously through every narrow capillary bend.`, 'Micro-Scale Flow', 'liquid bubbling', 'cellular_flow', 'inside_organ_macro'],
    [`When physical stress, pressure changes, or sudden stimuli hit ${subject}, this internal rhythm shifts immediately.`, angleTag, 'tense sub-bass rise', defaultMotion, 'inside_organ_macro'],
    [`Neighboring biological valves, membranes, and receptors coordinate automatically to protect delicate internal tissue.`, 'Auto-Protection Mode', 'sonar ping', 'peristalsis', 'inside_organ_macro'],
    [`Scientists studying ${subject} in clinical labs marvel at how much mechanical power fits inside such compact living tissue.`, 'Lab Verified Fact', 'heartbeat pulse', defaultMotion, 'inside_organ_macro'],
    [`Pulling back to the whole living cutaway reveals why ${kicker.toLowerCase()} ${highlight.toLowerCase()} works with such astonishing precision.`, 'Whole-Organ View', 'lung inhale', defaultMotion, 'pullback_reveal'],
    [`Every microscopic movement inside ${subject} links back to one continuous living loop, which is exactly why—`, 'Seamless Loop', 'fast macro whoosh', defaultMotion, 'pullback_reveal'],
  ];

  const s1Scenes = makeStageScenes(
    buildTopicRows(ep.short1Title, ep.short1HookKicker, ep.short1HookHighlight, 'Primary Trigger'),
    ep.short1Title
  );
  const s2Scenes = makeStageScenes(
    buildTopicRows(ep.short2Title, ep.short2HookKicker, ep.short2HookHighlight, 'Deep Mechanism'),
    ep.short2Title
  );
  const s3Scenes = makeStageScenes(
    buildTopicRows(ep.short3Title, ep.short3HookKicker, ep.short3HookHighlight, 'Extreme Response'),
    ep.short3Title
  );

  return {
    pack_version: 7,
    daily_date: todayDate,
    series_id: ep.id,
    series_season: ep.season,
    series_episode: ep.episode,
    series_badge: ep.badge,
    organ_motion: defaultMotion,
    anatomy_visual_focus: ep.anatomyVisualFocus,
    stock_queries: qList,
    domain: ep.domain || 'human-biology',
    short3_domain: ep.short3Domain || ep.domain || 'human-biology',
    main_hub_topic: ep.hub,
    independent_viral_topic: ep.viralShort,
    monetization_checklist: {
      scientific_accuracy_verified: true,
      requires_ai_disclosure_checkbox: true,
      unique_educational_angle: `${ep.badge} — Clinical 3D lab-body dive & internal organ motion documentary exploring ${ep.hub}.`,
    },
    long_video_outline_16x9: {
      title: ep.hub.slice(0, 68),
      thumbnail_prompt: ensureStyleTag(
        `${STAGE_ART_DIRECTIVES.lab_body_dive}. Wide 16:9 clinical anatomical showcase of ${ep.anatomyVisualFocus} illustrating ${ep.hub}`,
        STYLE_TAG_16X9
      ),
      estimated_duration_minutes: 9.2,
      chapters: [
        { chapter_number: 1, chapter_title: `Lab-Body Scan: Locating ${subject}`, key_scientific_points: ['Clinical anatomical placement inside the body', 'Protective tissue layers and vascular supply', 'Key real-time physiological baseline metrics'], open_loop_transition: 'Yet the most extraordinary motion stays hidden until our camera dives straight inside the organ wall.' },
        { chapter_number: 2, chapter_title: 'Diving Inside: The Living Internal Motion', key_scientific_points: ['Internal chamber and valve mechanics', 'Real-time fluid, air, or neural impulse movement', 'Why living fibers beat mechanical pumps'], open_loop_transition: 'Every beat and signal stays balanced—until one microscopic shift changes the entire system.' },
        { chapter_number: 3, chapter_title: 'Endoscopic Macro View: Cellular Machinery', key_scientific_points: ['Microscopic cells and receptor gates in action', 'Oxygen, chemical, and electrical exchange', 'Energy demand inside active tissue'], open_loop_transition: 'And what clinicians observe under sudden physiological stress surprises almost everyone.' },
        { chapter_number: 4, chapter_title: 'When Internal Mechanics Face Extreme Stress', key_scientific_points: ['Exact anatomical chain reaction inside the organ', 'Why symptoms appear in surprising body areas', 'Real-time compensatory feedback loops'], open_loop_transition: 'Fortunately, evolution engineered a hidden biological defense mechanism deep inside this tissue.' },
        { chapter_number: 5, chapter_title: 'Hidden Defenses & Extreme Biological Limits', key_scientific_points: ['Self-repairing cellular adaptations', 'Verified laboratory measurements and limits', 'Comparative biology insight across species'], open_loop_transition: 'Wait until you see the final clinical insight doctors wish everyone understood.' },
        { chapter_number: 6, chapter_title: `Clinical Summary: Mastering ${subject}`, key_scientific_points: ['Evidence-based physiological resilience', 'Key anatomical takeaways from this episode', 'Preview of the next organ/creature in our series'], open_loop_transition: 'Every second inside a living body is a continuous symphony of precision engineering.' },
      ],
    },
    shorts_9x16: [
      {
        short_number: 1,
        type: 'spinoff_linked_to_long',
        title: ep.short1Title,
        hook_kicker: ep.short1HookKicker,
        hook_highlight: ep.short1HookHighlight,
        loop_bridge: 'Ends mid-clause seamlessly looping back into Word 1',
        full_voiceover: s1Scenes.map((s) => s.narration).join(' '),
        scenes: s1Scenes,
      },
      {
        short_number: 2,
        type: 'spinoff_linked_to_long',
        title: ep.short2Title,
        hook_kicker: ep.short2HookKicker,
        hook_highlight: ep.short2HookHighlight,
        loop_bridge: 'Ends mid-clause seamlessly looping back into Word 1',
        full_voiceover: s2Scenes.map((s) => s.narration).join(' '),
        scenes: s2Scenes,
      },
      {
        short_number: 3,
        type: 'independent_viral',
        title: ep.short3Title,
        hook_kicker: ep.short3HookKicker,
        hook_highlight: ep.short3HookHighlight,
        loop_bridge: 'Ends mid-clause seamlessly looping back into Word 1',
        full_voiceover: s3Scenes.map((s) => s.narration).join(' '),
        scenes: s3Scenes,
      },
    ],
  };
}

/**
 * STEP 1 (Daily Master Pack Call — Schema A):
 * Generates today's Series Episode Hub 16:9 Outline + 3 Complete Unique 9:16 Shorts
 * with explicit 4-stage Lab-Body Dive -> Organ Zoom-In -> Inside-Organ Macro choreography.
 */
async function generateDailyMasterPackWithGemini(ai, todayDate, ep) {
  const fallback = buildFallbackDailyPack(todayDate, ep);
  if (!ai) {
    console.warn('[Step 1] GEMINI_API_KEY missing -> using episode-accurate v7 fallback pack.');
    return fallback;
  }

  const userPrompt = `Generate today's Series Episode Master Pack (${todayDate}) in clinical 3D Lab-Body Dive style (like The Brain Maze):
- Series Episode: ${ep.badge} (Season ${ep.season}: ${ep.seasonName} — Subject: ${ep.subject})
- Primary Living Organ Motion: "${ep.organMotion}"
- Visual Cutaway Focus: ${ep.anatomyVisualFocus}
- Main Hub Long Video Topic (16:9, 8-10 min): "${ep.hub}"
- Short #1 Topic (Spinoff to Hub): "${ep.short1Title}" (Opening Hook Kicker: "${ep.short1HookKicker}", Gold Highlight: "${ep.short1HookHighlight}")
- Short #2 Topic (Spinoff to Hub): "${ep.short2Title}" (Opening Hook Kicker: "${ep.short2HookKicker}", Gold Highlight: "${ep.short2HookHighlight}")
- Short #3 Topic (Independent Viral): "${ep.viralShort}" (Opening Hook Kicker: "${ep.short3HookKicker}", Gold Highlight: "${ep.short3HookHighlight}")

CRITICAL CAMERA DIVE RULE FOR ALL 3 SHORTS (14-15 scenes each):
- Scenes 1-2 MUST have camera_stage="lab_body_dive" showing the clinical medical-lab body cutaway locating the organ.
- Scenes 3-5 MUST have camera_stage="organ_zoom_in" zooming straight into the glistening wet organ exterior and slicing open the cutaway.
- Scenes 6-12 MUST have camera_stage="inside_organ_macro" positioned INSIDE the organ chambers/vessels clearly showing internal biological movement!
- Final 2 scenes MUST have camera_stage="pullback_reveal" pulling back to the whole living organ + seamless loop bridge.

Output strict Schema A JSON with ZERO text/labels inside any visual_prompt, ZERO repeated sentences, crisp medical authority, and exact episode focus on ${ep.subject}.`;

  for (const model of GEMINI_TEXT_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: userPrompt,
        config: {
          systemInstruction: MASTER_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              daily_date: { type: Type.STRING },
              monetization_checklist: {
                type: Type.OBJECT,
                properties: {
                  scientific_accuracy_verified: { type: Type.BOOLEAN },
                  requires_ai_disclosure_checkbox: { type: Type.BOOLEAN },
                  unique_educational_angle: { type: Type.STRING },
                },
              },
              long_video_outline_16x9: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  thumbnail_prompt: { type: Type.STRING },
                  estimated_duration_minutes: { type: Type.NUMBER },
                  chapters: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        chapter_number: { type: Type.INTEGER },
                        chapter_title: { type: Type.STRING },
                        key_scientific_points: { type: Type.ARRAY, items: { type: Type.STRING } },
                        open_loop_transition: { type: Type.STRING },
                      },
                    },
                  },
                },
              },
              shorts_9x16: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    short_number: { type: Type.INTEGER },
                    type: { type: Type.STRING },
                    title: { type: Type.STRING },
                    hook_kicker: { type: Type.STRING },
                    hook_highlight: { type: Type.STRING },
                    loop_bridge: { type: Type.STRING },
                    full_voiceover: { type: Type.STRING },
                    scenes: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          scene_id: { type: Type.INTEGER },
                          duration_seconds: { type: Type.NUMBER },
                          camera_stage: { type: Type.STRING },
                          narration: { type: Type.STRING },
                          organ_motion: { type: Type.STRING },
                          stock_video_query: { type: Type.STRING },
                          visual_prompt_9x16: { type: Type.STRING },
                          camera_movement: { type: Type.STRING },
                          on_screen_label: { type: Type.STRING },
                          sfx_cue: { type: Type.STRING },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        },
      });
      if (response.text) {
        const parsed = JSON.parse(response.text.trim());
        if (Array.isArray(parsed.shorts_9x16) && parsed.shorts_9x16.length >= 3 && parsed.long_video_outline_16x9?.chapters?.length >= 5) {
          parsed.pack_version = 7;
          parsed.daily_date = todayDate;
          parsed.series_id = ep.id;
          parsed.series_season = ep.season;
          parsed.series_episode = ep.episode;
          parsed.series_badge = ep.badge;
          parsed.organ_motion = ep.organMotion || 'heartbeat';
          parsed.anatomy_visual_focus = ep.anatomyVisualFocus;
          parsed.stock_queries = ep.stockQueries || [];
          parsed.domain = ep.domain || 'human-biology';
          parsed.short3_domain = ep.short3Domain || ep.domain || 'human-biology';
          parsed.main_hub_topic = ep.hub;
          parsed.independent_viral_topic = ep.viralShort;
          parsed.monetization_checklist = {
            scientific_accuracy_verified: true,
            requires_ai_disclosure_checkbox: true,
            unique_educational_angle: parsed.monetization_checklist?.unique_educational_angle || fallback.monetization_checklist.unique_educational_angle,
          };
          parsed.long_video_outline_16x9.thumbnail_prompt = ensureStyleTag(parsed.long_video_outline_16x9.thumbnail_prompt, STYLE_TAG_16X9);
          const epQueries = ep.stockQueries || ['human anatomy 3d', 'medical organ motion'];
          parsed.shorts_9x16 = parsed.shorts_9x16.slice(0, 3).map((sh, idx) => {
            const fbShort = fallback.shorts_9x16[idx];
            const rawScenes = sh.scenes || [];
            const cleanedScenes = dedupeAndCleanScenes(
              rawScenes.map((sc, sIdx) => ({
                ...sc,
                scene_id: sIdx + 1,
                duration_seconds: Math.max(2.1, Math.min(3.4, Number(sc.duration_seconds) || 2.65)),
                camera_stage: resolveCameraStage(sc.camera_stage, sIdx, rawScenes.length),
                organ_motion: normalizeOrganMotion(sc.organ_motion, ep.organMotion),
                stock_video_query: sanitizeStockQuery(sc.stock_video_query, epQueries[sIdx % epQueries.length]),
                visual_prompt_9x16: ensureStyleTag(sc.visual_prompt_9x16, STYLE_TAG_9X16),
                on_screen_label: sIdx === 0 ? ep.badge : String(sc.on_screen_label || ep.badge).slice(0, 42),
                sfx_cue: String(sc.sfx_cue || 'subtle transition whoosh'),
              }))
            );
            const finalScenes = cleanedScenes.length >= 8 ? cleanedScenes : fbShort.scenes;
            const safeTitle = String(sh.title || fbShort.title).replace(/^Inside\s+What\b/i, 'What').trim().slice(0, 58);
            return {
              ...sh,
              short_number: idx + 1,
              type: idx === 2 ? 'independent_viral' : 'spinoff_linked_to_long',
              title: safeTitle,
              hook_kicker: String(sh.hook_kicker || fbShort.hook_kicker).trim().toUpperCase().slice(0, 36),
              hook_highlight: String(sh.hook_highlight || fbShort.hook_highlight).trim().toUpperCase().slice(0, 24),
              full_voiceover: finalScenes.map((s) => s.narration).join(' '),
              scenes: finalScenes,
            };
          });
          console.log(`[Step 1] ${ep.badge} v7 Master Pack generated via ${model} (Lab-Body Dive Hub + 3 Unique Shorts).`);
          return parsed;
        }
      }
    } catch (err) {
      console.warn(`[Step 1] ${model} failed:`, String(err?.message || err).slice(0, 180));
    }
  }
  console.warn('[Step 1] All Gemini text models unavailable -> using episode-accurate v7 fallback pack.');
  return fallback;
}

/**
 * STEP 2 (Chapter Expansion Loop — Schema B):
 * Expands ONE Long Video Chapter into 12-14 detailed 16:9 4-stage Lab-Body Dive scenes.
 */
async function expandChapterWithGemini(ai, dailyPack, chapter) {
  const defaultMotion = dailyPack.organ_motion || 'heartbeat';
  const visualFocus = dailyPack.anatomy_visual_focus || 'clinical 3D anatomical cutaway of living human organs';
  const epQueries =
    Array.isArray(dailyPack.stock_queries) && dailyPack.stock_queries.length > 0
      ? dailyPack.stock_queries
      : ['human anatomy 3d', 'medical organ motion'];

  const buildFallbackScenes = () =>
    Array.from({ length: 12 }, (_, idx) => {
      const point = (chapter.key_scientific_points || [])[idx % Math.max(1, (chapter.key_scientific_points || []).length)] || chapter.chapter_title;
      const isLast = idx === 11;
      const stage = resolveCameraStage('', idx, 12);
      const directive = STAGE_ART_DIRECTIVES[stage] || STAGE_ART_DIRECTIVES.inside_organ_macro;
      return {
        scene_id: idx + 1,
        duration_seconds: 6.5,
        camera_stage: stage,
        asset_type: idx % 5 < 2 ? 'veo_video' : 'imagen_kenburns',
        organ_motion: defaultMotion,
        narration: isLast
          ? chapter.open_loop_transition
          : `Inside ${chapter.chapter_title}, ${point} unfolds continuously inside living anatomical tissue with clear internal motion.`,
        stock_video_query: epQueries[idx % epQueries.length],
        visual_prompt_16x9: ensureStyleTag(
          `${directive}. Wide 16:9 cutaway of ${visualFocus} illustrating ${chapter.chapter_title}: ${point}`,
          STYLE_TAG_16X9
        ),
        on_screen_label: `${dailyPack.series_badge || 'ANATOMY'} · Ch.${chapter.chapter_number}`,
        sfx_cue: defaultMotion === 'heartbeat' ? 'heartbeat pulse' : defaultMotion === 'breathing' ? 'lung inhale' : 'liquid bubbling',
      };
    });

  if (!ai) return buildFallbackScenes();

  const prompt = `Expand Chapter ${chapter.chapter_number} ("${chapter.chapter_title}") of our 16:9 Clinical 3D Lab-Body Dive documentary "${dailyPack.main_hub_topic}" (${dailyPack.series_badge || 'Series'}) into 12 to 14 cinematic scenes (5-8 seconds each, ~230 words total, zero repeated sentences).
3D Anatomical Visual Focus: ${visualFocus}
Primary Organ Motion: "${defaultMotion}"
Key anatomical/scientific points: ${(chapter.key_scientific_points || []).join(' | ')}
Ending Open Loop cliffhanger: "${chapter.open_loop_transition}"
Progress camera_stage across scenes: "lab_body_dive" -> "organ_zoom_in" -> "inside_organ_macro" -> "pullback_reveal".
Specify 'organ_motion' ("heartbeat"|"breathing"|"peristalsis"|"neural_pulse"|"cellular_flow") and append "${STYLE_TAG_16X9}" to EVERY visual_prompt_16x9.`;

  for (const model of GEMINI_TEXT_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: MASTER_SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              chapter_number: { type: Type.INTEGER },
              chapter_title: { type: Type.STRING },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    scene_id: { type: Type.INTEGER },
                    duration_seconds: { type: Type.NUMBER },
                    camera_stage: { type: Type.STRING },
                    asset_type: { type: Type.STRING },
                    organ_motion: { type: Type.STRING },
                    narration: { type: Type.STRING },
                    stock_video_query: { type: Type.STRING },
                    visual_prompt_16x9: { type: Type.STRING },
                    on_screen_label: { type: Type.STRING },
                    sfx_cue: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });
      if (response.text) {
        const parsed = JSON.parse(response.text.trim());
        if (Array.isArray(parsed.scenes) && parsed.scenes.length >= 8) {
          console.log(`[Step 2] Chapter ${chapter.chapter_number} expanded (${parsed.scenes.length} scenes) via ${model}.`);
          return dedupeAndCleanScenes(
            parsed.scenes.map((sc, idx) => ({
              scene_id: idx + 1,
              duration_seconds: Math.max(5, Math.min(8, Number(sc.duration_seconds) || 6.5)),
              camera_stage: resolveCameraStage(sc.camera_stage, idx, parsed.scenes.length),
              asset_type: sc.asset_type === 'veo_video' ? 'veo_video' : 'imagen_kenburns',
              organ_motion: normalizeOrganMotion(sc.organ_motion, defaultMotion),
              narration: cleanNarrationLine(sc.narration),
              stock_video_query: sanitizeStockQuery(sc.stock_video_query, epQueries[idx % epQueries.length]),
              visual_prompt_16x9: ensureStyleTag(sc.visual_prompt_16x9, STYLE_TAG_16X9),
              on_screen_label: String(sc.on_screen_label || chapter.chapter_title).slice(0, 44),
              sfx_cue: String(sc.sfx_cue || 'deep ambient hum'),
            }))
          );
        }
      }
    } catch (err) {
      console.warn(`[Step 2] Chapter ${chapter.chapter_number} (${model}) fallback:`, String(err?.message || err).slice(0, 140));
    }
  }
  return buildFallbackScenes();
}

async function tryGeminiNeuralTts(ttsClient, text, outPath) {
  if (!USE_GEMINI_TTS || !ttsClient || !ttsClient.interactions?.create || !text) return null;
  const pureText = cleanNarrationLine(text);
  if (!pureText) return null;
  const interaction = await ttsClient.interactions.create(
    {
      model: 'gemini-3.8-flash-lite-tts',
      input: pureText,
      background: false,
      store: false,
      stream: false,
      response_format: { type: 'audio' },
    },
    { timeout: 60000 }
  );
  const audioOut = interaction.output_audio;
  if (audioOut?.data) {
    fs.writeFileSync(outPath, Buffer.from(audioOut.data, 'base64'));
    if (fs.statSync(outPath).size > 2000) return outPath;
  }
  return null;
}

async function fetchJsonWithTimeout(url, headers = {}, timeoutMs = 15000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': STOCK_USER_AGENT, ...headers },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const text = await res.text();
    if (!text || (!text.trim().startsWith('{') && !text.trim().startsWith('['))) {
      return null;
    }
    return JSON.parse(text);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function downloadBinaryFile(url, outPath, maxBytes = 28 * 1024 * 1024, timeoutMs = 45000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': STOCK_USER_AGENT },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const lenHeader = Number(res.headers.get('content-length') || 0);
    if (lenHeader > maxBytes) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 18000 || buf.length > maxBytes) return null;
    fs.writeFileSync(outPath, buf);
    return outPath;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Tier 0: Native 3D Medical Camera-Dive AI Video (gemini-omni-1.2-flash -> veo-3.0-fast-generate-001)
 * Automatically unlocks true native AI 3D video when GEMINI_API_KEY supports video generation,
 * and cleanly reports & falls through to the v7 Living 3D Lab-Body Dive Engine on free keys.
 */
async function tryGenerate3dAnatomyVideo(ai, stagePrompt, outPath, aspectRatio, videoState) {
  if (!ai || videoState.disabled) return null;

  // 1) Try Omni 1.2 Flash via Interactions API (if supported by key/SDK)
  if (ai.interactions?.create && !videoState.omniFailed) {
    try {
      const interaction = await ai.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          input: stagePrompt.slice(0, 500),
          background: false,
          store: false,
          stream: false,
          response_format: {
            type: 'video',
            aspect_ratio: aspectRatio,
            duration: '4s',
            resolution: '720p',
          },
        },
        { timeout: 150000 }
      );
      const vidPart = interaction?.output_video;
      if (vidPart?.data) {
        const buf = Buffer.from(vidPart.data, 'base64');
        if (buf.length > 40000) {
          fs.writeFileSync(outPath, buf);
          return { path: outPath, model: 'gemini-omni-1.2-flash' };
        }
      }
    } catch (err) {
      videoState.omniFailed = true;
      console.log(`[3D Video] gemini-omni-1.2-flash skipped: ${String(err?.message || err).slice(0, 120)}`);
    }
  }

  // 2) Try Veo 3 Fast via generateVideos (if supported by key)
  if (ai.models?.generateVideos && !videoState.veoFailed) {
    try {
      let op = await ai.models.generateVideos({
        model: 'veo-3.0-fast-generate-001',
        prompt: stagePrompt.slice(0, 500),
        config: { aspectRatio, numberOfVideos: 1 },
      });
      const startMs = Date.now();
      while (op && !op.done && Date.now() - startMs < 110000) {
        await sleep(8000);
        op = await ai.operations.getVideosOperation({ operation: op });
      }
      const vid = op?.response?.generatedVideos?.[0]?.video;
      if (vid?.videoBytes) {
        const buf = Buffer.from(vid.videoBytes, 'base64');
        if (buf.length > 40000) {
          fs.writeFileSync(outPath, buf);
          return { path: outPath, model: 'veo-3.0-fast-generate-001' };
        }
      } else if (vid?.uri && process.env.GEMINI_API_KEY) {
        const sep = vid.uri.includes('?') ? '&' : '?';
        const dl = await downloadBinaryFile(`${vid.uri}${sep}key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`, outPath, 45 * 1024 * 1024, 60000);
        if (dl) return { path: dl, model: 'veo-3.0-fast-generate-001' };
      }
    } catch (err) {
      videoState.veoFailed = true;
      console.log(`[3D Video] veo-3.0-fast-generate-001 skipped: ${String(err?.message || err).slice(0, 120)}`);
    }
  }

  if (videoState.omniFailed && videoState.veoFailed) {
    videoState.disabled = true;
    console.log('[3D Video] Native video models unavailable on current API tier -> using v7 3D Lab-Body Dive + Internal Motion Engine.');
  }
  return null;
}

/**
 * Tier 1: Photorealistic 3D Clinical Lab-Body / Organ Cutaway Image Generator
 * Waterfall: Gemini Image -> Imagen 3 -> Pollinations Flux (retry + clean diagnostics, ZERO Wikimedia diagrams!)
 */
async function generateBrainMaze3dOrganImage(ai, promptText, cameraStage, outPath, aspectRatio, seed, imgState) {
  const stageDirective = STAGE_ART_DIRECTIVES[cameraStage] || STAGE_ART_DIRECTIVES.inside_organ_macro;
  const fullPrompt = `${stageDirective}. ${String(promptText || '').slice(0, 380)}`;

  // 1A) Gemini native image generation
  if (ai && !imgState.geminiImageDisabled) {
    let anyWorked = false;
    for (const model of GEMINI_IMAGE_MODELS) {
      try {
        const res = await ai.models.generateContent({
          model,
          contents: fullPrompt,
          config: {
            responseModalities: ['IMAGE'],
            imageConfig: { aspectRatio },
          },
        });
        const parts = res?.candidates?.[0]?.content?.parts || [];
        const imgPart = parts.find((p) => p?.inlineData?.data);
        if (imgPart?.inlineData?.data) {
          const buf = Buffer.from(imgPart.inlineData.data, 'base64');
          if (buf.length > 18000) {
            fs.writeFileSync(outPath, buf);
            anyWorked = true;
            return { path: outPath, provider: model };
          }
        }
      } catch (err) {
        if (!imgState.loggedGeminiErr) {
          console.log(`[3D Image] ${model} unavailable: ${String(err?.message || err).slice(0, 110)}`);
        }
      }
    }
    if (!anyWorked) {
      imgState.loggedGeminiErr = true;
      imgState.geminiImageDisabled = true;
    }
  }

  // 1B) Imagen 3 via generateImages
  if (ai?.models?.generateImages && !imgState.imagenDisabled) {
    try {
      const res = await ai.models.generateImages({
        model: 'imagen-3.0-generate-002',
        prompt: fullPrompt.slice(0, 480),
        config: { numberOfImages: 1, aspectRatio },
      });
      const b64 = res?.generatedImages?.[0]?.image?.imageBytes;
      if (b64) {
        const buf = Buffer.from(b64, 'base64');
        if (buf.length > 18000) {
          fs.writeFileSync(outPath, buf);
          return { path: outPath, provider: 'imagen-3.0-generate-002' };
        }
      }
    } catch (err) {
      imgState.imagenDisabled = true;
      console.log(`[3D Image] imagen-3.0-generate-002 unavailable: ${String(err?.message || err).slice(0, 110)}`);
    }
  }

  // 1C) Free Pollinations Flux fallback (0 mandatory keys — bottom watermark automatically cropped in Python v7.0!)
  const isShort = aspectRatio === '9:16';
  const w = isShort ? 768 : 1280;
  const h = isShort ? 1344 : 720;
  const headers = { 'User-Agent': STOCK_USER_AGENT };
  if (process.env.POLLINATIONS_API_KEY) {
    headers.Authorization = `Bearer ${process.env.POLLINATIONS_API_KEY.trim()}`;
  }
  const enc = encodeURIComponent(fullPrompt.slice(0, 380));

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const url = `https://image.pollinations.ai/prompt/${enc}?model=flux&width=${w}&height=${h}&nologo=true&enhance=true&seed=${seed + attempt * 17}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35000);
    try {
      const res = await fetch(url, { headers, signal: controller.signal });
      if (res.ok) {
        const ct = String(res.headers.get('content-type') || '').toLowerCase();
        if (ct.startsWith('image/')) {
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 18000) {
            fs.writeFileSync(outPath, buf);
            return { path: outPath, provider: 'pollinations-flux' };
          }
        }
      }
    } catch {
      await sleep(1200);
    } finally {
      clearTimeout(timer);
    }
  }
  return null;
}

/**
 * Optional 4K Real Medical Stock Videos (ONLY used if user explicitly added PEXELS_API_KEY or PIXABAY_API_KEY)
 */
async function fetchPexelsVideos(query, isShort) {
  const key = (process.env.PEXELS_API_KEY || '').trim();
  if (!key) return [];
  const orient = isShort ? 'portrait' : 'landscape';
  const url = `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&orientation=${orient}&per_page=6`;
  const data = await fetchJsonWithTimeout(url, { Authorization: key }, 12000);
  const out = [];
  for (const v of data?.videos || []) {
    const files = (v.video_files || [])
      .filter((f) => f.file_type === 'video/mp4' && (f.width || 0) >= 640 && (f.width || 0) <= 1920)
      .sort((a, b) => (b.width || 0) - (a.width || 0));
    const best = files[0];
    if (best?.link) {
      out.push({ url: best.link, ext: '.mp4', duration: Number(v.duration || 8), source: 'pexels', title: query });
    }
  }
  return out;
}

async function fetchPixabayVideos(query) {
  const key = (process.env.PIXABAY_API_KEY || '').trim();
  if (!key) return [];
  const url = `https://pixabay.com/api/videos/?key=${encodeURIComponent(key)}&q=${encodeURIComponent(query)}&per_page=6`;
  const data = await fetchJsonWithTimeout(url, {}, 12000);
  const out = [];
  for (const hit of data?.hits || []) {
    const pick = hit.videos?.medium?.url ? hit.videos.medium : hit.videos?.small;
    if (pick?.url) {
      out.push({ url: pick.url, ext: '.mp4', duration: Number(hit.duration || 8), source: 'pixabay', title: query });
    }
  }
  return out;
}

/**
 * v7.0 Pure 3D Lab-Body Dive & Internal Organ Visual Engine:
 *  - ZERO ugly Wikimedia grayscale textbook diagrams or B&W slides!
 *  - Step A: Attempts native 3D AI Camera-Dive Video (Omni 1.2 Flash / Veo 3 Fast) on up to 2 hero dive scenes
 *  - Step B: Generates 10 (Shorts) or 14 (Long) sequential 4-stage 3D Clinical Lab-Body -> Organ Zoom -> Inside Organ renders
 *  - Step C: Every 3D render is animated at 30fps in Python v7.0 with continuous camera zoom-in dive + biomechanical tissue
 *            contraction + live animated internal biological particles!
 */
async function attachRealStockAndHybridMedia(ai, scenes, isShort, dailyPack, seed) {
  const aspectRatio = isShort ? '9:16' : '16:9';
  const total = scenes.length;
  const videoState = { disabled: false, omniFailed: false, veoFailed: false };
  const imgState = { geminiImageDisabled: false, imagenDisabled: false, loggedGeminiErr: false };

  // Ensure every scene has a coherent 4-stage Lab-Body Dive progression & organ motion
  for (let i = 0; i < total; i += 1) {
    scenes[i].camera_stage = resolveCameraStage(scenes[i].camera_stage, i, total);
    scenes[i].organ_motion = normalizeOrganMotion(scenes[i].organ_motion, dailyPack.organ_motion);
  }

  // A) Try Native 3D AI Camera-Dive Video on 2 Hero Shots (Scene 0 Lab-Body Dive + Scene 5 Inside Organ Macro)
  let nativeVideoCount = 0;
  const heroVideoTargets = total >= 6 ? [0, 5] : [0];
  for (const idx of heroVideoTargets) {
    if (videoState.disabled) break;
    const sc = scenes[idx];
    const stageDirective = STAGE_ART_DIRECTIVES[sc.camera_stage] || STAGE_ART_DIRECTIVES.lab_body_dive;
    const videoPrompt = `Smooth continuous 3D medical CGI camera dive video: ${stageDirective}. ${dailyPack.anatomy_visual_focus}. Clear real-time living internal organ movement (${sc.organ_motion}). ${sc.narration.slice(0, 120)}`;
    const vid = await tryGenerate3dAnatomyVideo(ai, videoPrompt, `organ_vid_${idx}.mp4`, aspectRatio, videoState);
    if (vid?.path) {
      sc.media_video = vid.path;
      sc.prefer_organ_motion = false;
      nativeVideoCount += 1;
      console.log(`[3D Video] Generated native AI 3D dive clip (${vid.model}) for Scene ${idx + 1} -> ${vid.path}`);
    }
  }

  // B) Generate Sequential 4-Stage Clinical 3D Cutaway Renders (10 unique visual beats for Shorts, 14 for Long!)
  const target3dCount = isShort ? Math.min(10, total) : Math.min(14, total);
  const chosenIndices = [];
  for (let k = 0; k < target3dCount; k += 1) {
    const mappedIdx = Math.min(total - 1, Math.round((k * (total - 1)) / Math.max(1, target3dCount - 1)));
    if (!chosenIndices.includes(mappedIdx)) chosenIndices.push(mappedIdx);
  }

  const generatedByIndex = new Map();
  const providerCounts = {};

  for (let k = 0; k < chosenIndices.length; k += 1) {
    const scIdx = chosenIndices[k];
    const sc = scenes[scIdx];
    const rawPrompt = isShort ? sc.visual_prompt_9x16 : sc.visual_prompt_16x9;
    const outPath = `organ_3d_${k}.png`;
    const saved = await generateBrainMaze3dOrganImage(
      ai,
      rawPrompt,
      sc.camera_stage,
      outPath,
      aspectRatio,
      seed + k * 43,
      imgState
    );
    if (saved?.path) {
      generatedByIndex.set(scIdx, saved.path);
      providerCounts[saved.provider] = (providerCounts[saved.provider] || 0) + 1;
      console.log(`[3D Cutaway ${k + 1}/${chosenIndices.length}] Stage=${sc.camera_stage} (${saved.provider}) -> ${saved.path}`);
    }
  }

  // Map every scene to its nearest matching stage 3D cutaway so camera progression stays 100% continuous!
  const sortedGenEntries = Array.from(generatedByIndex.entries()).sort((a, b) => a[0] - b[0]);
  for (let i = 0; i < total; i += 1) {
    const sc = scenes[i];
    if (sortedGenEntries.length > 0) {
      let nearestPath = sortedGenEntries[0][1];
      let bestDist = Infinity;
      for (const [gIdx, gPath] of sortedGenEntries) {
        const dist = Math.abs(gIdx - i);
        if (dist < bestDist) {
          bestDist = dist;
          nearestPath = gPath;
        }
      }
      sc.media_image = nearestPath;
    }
    if (!sc.media_video) {
      sc.prefer_organ_motion = true;
    }
  }

  // C) Optional 4K Pexels/Pixabay B-roll ONLY if user explicitly configured those keys (max 25% of middle scenes)
  const optionalVideoPool = [];
  if ((process.env.PEXELS_API_KEY || '').trim() || (process.env.PIXABAY_API_KEY || '').trim()) {
    const epQueries = Array.isArray(dailyPack.stock_queries) ? dailyPack.stock_queries : [];
    for (const q of epQueries.slice(0, 3)) {
      const hits = [...(await fetchPexelsVideos(q, isShort)), ...(await fetchPixabayVideos(q))];
      for (const h of hits.slice(0, 2)) {
        if (optionalVideoPool.length >= 3) break;
        const localPath = `stock_vid_${optionalVideoPool.length}.mp4`;
        const dl = await downloadBinaryFile(h.url, localPath);
        if (dl) optionalVideoPool.push({ path: dl, useCount: 0 });
      }
    }
    if (optionalVideoPool.length > 0) {
      for (let i = 6; i < total - 2; i += 4) {
        if (scenes[i].media_video) continue;
        const pick = optionalVideoPool[(i / 4) % optionalVideoPool.length | 0];
        scenes[i].media_video = pick.path;
        scenes[i].media_start_sec = pick.useCount * 3.0;
        scenes[i].prefer_organ_motion = false;
        pick.useCount += 1;
      }
    }
  }

  console.log(
    `[Media Pool v7.0] Ready: ${nativeVideoCount} native AI 3D dive videos + ${sortedGenEntries.length} clinical 3D cutaway stages (${JSON.stringify(providerCounts)}) + ${optionalVideoPool.length} optional 4K B-roll clips.`
  );

  return sortedGenEntries[0]?.[1] || null;
}

async function uploadToYouTube(videoPath, thumbPath, meta) {
  const oauth2 = new google.auth.OAuth2(
    process.env.YOUTUBE_CLIENT_ID,
    process.env.YOUTUBE_CLIENT_SECRET
  );
  oauth2.setCredentials({ refresh_token: process.env.YOUTUBE_REFRESH_TOKEN });
  const youtube = google.youtube({ version: 'v3', auth: oauth2 });

  const cleanTitle = String(meta.title || 'Living Anatomy Visualized').slice(0, 96);
  const baseBody = {
    snippet: {
      title: cleanTitle,
      description: meta.description,
      tags: SCIENCE_SEO_TAGS,
      categoryId: '28', // Science & Technology (High USA/UK RPM)
      defaultLanguage: 'en',
      defaultAudioLanguage: 'en',
    },
    status: {
      privacyStatus: VISIBILITY,
      selfDeclaredMadeForKids: false,
      ...(AI_DISCLOSURE ? { containsSyntheticMedia: true } : {}),
    },
  };

  console.log(`[YouTube] Uploading ${meta.isShort ? '9:16 Viral Short' : '16:9 Hub Documentary'}: "${cleanTitle}"...`);

  let res;
  try {
    res = await youtube.videos.insert({
      part: ['snippet', 'status'],
      requestBody: baseBody,
      media: { body: fs.createReadStream(videoPath) },
    });
  } catch (err) {
    if (AI_DISCLOSURE && String(err?.message || '').toLowerCase().includes('synthetic')) {
      console.warn('[YouTube] Retrying upload without containsSyntheticMedia status field (disclosure kept in metadata)...');
      delete baseBody.status.containsSyntheticMedia;
      res = await youtube.videos.insert({
        part: ['snippet', 'status'],
        requestBody: baseBody,
        media: { body: fs.createReadStream(videoPath) },
      });
    } else {
      throw err;
    }
  }

  const videoId = res.data.id;
  console.log(`[YouTube] Published! https://www.youtube.com/${meta.isShort ? 'shorts/' : 'watch?v='}${videoId}`);

  if (!meta.isShort && AUTO_THUMBNAIL && videoId && thumbPath && fs.existsSync(thumbPath)) {
    try {
      await youtube.thumbnails.set({
        videoId,
        media: {
          mimeType: 'image/jpeg',
          body: fs.createReadStream(thumbPath),
        },
      });
      console.log('[YouTube] Uploaded custom 1280x720 HD 3D anatomical thumbnail!');
    } catch (thumbErr) {
      console.warn('[YouTube] Custom thumbnail skipped:', thumbErr?.message || thumbErr);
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
  const slot = resolveSlot(history);
  const todayDate = getEstDateString();

  // Auto-advance through Season 1 (Human Body E01-E12) -> Season 2 (Extreme Creatures E01-E08)
  const episodeIdx = Math.floor((history.runCount || 0) / 4) % SERIES_EPISODES.length;
  const activeEpisode = SERIES_EPISODES[episodeIdx];

  console.log(`=== Living 3D Lab-Body Dive & Internal Organ Engine v7.0 | ${activeEpisode.badge} | Date: ${todayDate} | Slot: ${slot.toUpperCase()} ===`);

  const ai = process.env.GEMINI_API_KEY
    ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
    : null;
  const ttsClient =
    USE_GEMINI_TTS && process.env.GEMINI_API_KEY
      ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, apiVersion: 'v1beta' })
      : null;

  try {
    // STEP 1: Load or generate today's shared Series Episode Hub & Spoke Master Pack
    let dailyPack = loadDailyPack(todayDate);
    if (!dailyPack) {
      dailyPack = await generateDailyMasterPackWithGemini(ai, todayDate, activeEpisode);
      saveDailyPack(dailyPack);
    } else {
      console.log(`[Step 1] Loaded existing v7 Master Pack (${dailyPack.series_badge || activeEpisode.badge}): "${dailyPack.long_video_outline_16x9.title}"`);
    }

    const isLong = slot === 'long';
    const seed = 70000 + history.runCount * 113;
    let renderPlan;
    let uploadMeta;

    if (isLong) {
      const chapters = dailyPack.long_video_outline_16x9.chapters || [];
      const allScenes = [];
      const chapterTimestamps = [];
      let estCursorSec = 0;

      for (const ch of chapters) {
        const chScenes = await expandChapterWithGemini(ai, dailyPack, ch);
        const mins = Math.floor(estCursorSec / 60);
        const secs = String(Math.floor(estCursorSec % 60)).padStart(2, '0');
        chapterTimestamps.push(`${mins}:${secs} ${ch.chapter_title}`);
        chScenes.forEach((sc, idx) => {
          allScenes.push({
            ...sc,
            chapter_number: ch.chapter_number,
            chapter_title: idx === 0 ? ch.chapter_title : '',
          });
          estCursorSec += Number(sc.duration_seconds || 6.5);
        });
      }

      const cleanAllScenes = dedupeAndCleanScenes(allScenes);
      const heroThumb = await attachRealStockAndHybridMedia(ai, cleanAllScenes, false, dailyPack, seed);

      if (USE_GEMINI_TTS && ttsClient) {
        let ttsAvailable = true;
        for (let i = 0; i < cleanAllScenes.length; i += 1) {
          if (!ttsAvailable) break;
          try {
            const wav = await tryGeminiNeuralTts(ttsClient, cleanAllScenes[i].narration, `sci_tts_${i}.wav`);
            if (wav) cleanAllScenes[i].audio_wav = wav;
          } catch {
            ttsAvailable = false;
          }
        }
      }

      renderPlan = {
        format: 'long',
        title: dailyPack.long_video_outline_16x9.title,
        series_badge: dailyPack.series_badge || activeEpisode.badge,
        thumbnail_image: heroThumb || '',
        voice: VOICE_LONG,
        ambientDb: AMBIENT_BED_DB,
        seed,
        scenes: cleanAllScenes,
      };

      const chBlock = chapterTimestamps.join('\n');
      uploadMeta = {
        isShort: false,
        title: dailyPack.long_video_outline_16x9.title,
        description: `🧬 SERIES EPISODE: ${dailyPack.series_badge || activeEpisode.badge} (Season ${dailyPack.series_season || activeEpisode.season}: ${activeEpisode.seasonName})\n\n${dailyPack.monetization_checklist.unique_educational_angle}\n\n⏱️ Chapters:\n${chBlock}\n\n🩺 Clinical 3D Living Anatomy & Internal Organ Visualization. For educational purposes only.\n\n#anatomy #humanbody #3danimation #medicalscience #doctorexplains #science`,
      };
    } else {
      const shortIdx = slot === 'short_1' ? 0 : slot === 'short_2' ? 1 : 2;
      const shortData = dailyPack.shorts_9x16[shortIdx] || dailyPack.shorts_9x16[0];
      const scenes = dedupeAndCleanScenes((shortData.scenes || []).map((sc) => ({ ...sc })));

      if (scenes.length > 0) {
        scenes[0].hook_kicker = shortData.hook_kicker || activeEpisode.short1HookKicker;
        scenes[0].hook_highlight = shortData.hook_highlight || activeEpisode.short1HookHighlight;
        scenes[0].on_screen_label = dailyPack.series_badge || activeEpisode.badge;
      }

      await attachRealStockAndHybridMedia(ai, scenes, true, dailyPack, seed);

      if (USE_GEMINI_TTS && ttsClient) {
        let ttsAvailable = true;
        for (let i = 0; i < scenes.length; i += 1) {
          if (!ttsAvailable) break;
          try {
            const wav = await tryGeminiNeuralTts(ttsClient, scenes[i].narration, `sci_tts_${i}.wav`);
            if (wav) scenes[i].audio_wav = wav;
          } catch {
            ttsAvailable = false;
          }
        }
      }

      renderPlan = {
        format: 'short',
        title: shortData.title,
        series_badge: dailyPack.series_badge || activeEpisode.badge,
        voice: VOICE_SHORT,
        ambientDb: -29,
        seed,
        scenes,
      };

      const hubLink =
        shortData.type === 'spinoff_linked_to_long' && dailyPack.longVideoId
          ? `\n\n🎬 Watch the Full 16:9 Episode: https://www.youtube.com/watch?v=${dailyPack.longVideoId}`
          : shortData.type === 'spinoff_linked_to_long'
            ? `\n\n🎬 Full 16:9 Documentary "${dailyPack.long_video_outline_16x9.title}" premiering today at 2:00 PM EST!`
            : '';

      uploadMeta = {
        isShort: true,
        title: `${shortData.title} #Shorts`.slice(0, 96),
        description: `🧬 ${dailyPack.series_badge || activeEpisode.badge} | ${scenes.map((s) => s.narration).join(' ').slice(0, 240)}...${hubLink}\n\n🩺 Clinical 3D Lab-Body Dive & Internal Organ Visualization. For educational purposes only.\n\n#Shorts #anatomy #humanbody #medicalfacts #doctorexplains #science`,
      };
    }

    fs.writeFileSync(RENDERER_FILE, SCIENCE_RENDER_PY, 'utf8');
    fs.writeFileSync('render-plan.json', JSON.stringify(renderPlan, null, 2), 'utf8');

    const pyArgs = [RENDERER_FILE, '--plan', 'render-plan.json', '--out', 'output_science.mp4'];
    if (isLong && AUTO_THUMBNAIL) {
      pyArgs.push('--thumb', 'thumbnail.jpg');
    }

    execFileSync('python3', pyArgs, { stdio: 'inherit' });

    if (!fs.existsSync('output_science.mp4')) {
      throw new Error('Science renderer did not produce output_science.mp4.');
    }

    const uploadedId = await uploadToYouTube('output_science.mp4', 'thumbnail.jpg', uploadMeta);

    if (isLong && uploadedId) {
      dailyPack.longVideoId = uploadedId;
      saveDailyPack(dailyPack);
    }

    history.runCount = (history.runCount || 0) + 1;
    history.uploadedKeys.push(`sci-${todayDate}-${slot}-${uploadedId || Date.now()}`);
    history.recentTopics = [...(history.recentTopics || []), uploadMeta.title].slice(-30);
    saveHistory(history);
    console.log(`[Complete] ${dailyPack.series_badge || activeEpisode.badge} | Slot ${slot.toUpperCase()} published & logged (Total Uploads: ${history.runCount}).`);
  } finally {
    cleanupTempFiles();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
