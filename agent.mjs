/**
 * StickMind Lab — 24/7 Automated 30FPS Stickman Explainer Engine (v11.0)
 * Powered by Google AI Pro (Gemini Director + Optional Google Flow Bridge) + GitHub Actions
 *
 * REPLACES MANUAL CLAUDE SKILL + CAPCUT MOBILE WORKFLOWS WITH 100% HANDS-FREE AUTOMATION:
 *  - Step 1: Gemini 2.5 Flash directs today's Stickman Series Episode (1 Long 16:9 + 3 Unique 9:16 Shorts),
 *            choosing exact per-line stickman pose, facial emotion, animated whiteboard prop, studio theme,
 *            punchy callout keyword, and comic SFX cue for EVERY single spoken line!
 *  - Step 2: Optional Priority #0 Google Flow Bridge: if you drop custom Google Flow Stickman MP4 clips
 *            into 'flow_clips/<slot>/', agent.mjs automatically splits & trims them to exact voiceover timing.
 *  - Step 3: Default 100% Automatic 30FPS Stickman Renderer ('stickman_render.py'): renders smooth, expressive
 *            30fps lip-synced Stickman animations with animated charts, lightbulbs, spinning brain gears,
 *            99% vs 1% split-screens, bold viral captions, SFX, and custom 1280x720 thumbnails at $0 extra API cost!
 *  - Step 4: Publishes automatically to YouTube on your 4 daily peak EST slots using your existing 4 secrets!
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { GoogleGenAI, Type } from '@google/genai';
import { google } from 'googleapis';

const HISTORY_FILE = './history.json';
const DAILY_PACK_FILE = './daily_pack.json';
const RENDERER_FILE = './stickman_render.py';
const STICKMAN_RENDER_PY = "#!/usr/bin/env python3\n\"\"\"\nStickMind Lab — 30FPS Animated Stickman Explainer Engine (v11.0)\n\"\"\"\nimport argparse\nimport asyncio\nimport json\nimport math\nimport os\nimport re\nimport subprocess\nimport sys\nimport wave\nfrom pathlib import Path\n\nimport numpy as np\nfrom PIL import Image, ImageDraw, ImageFont\nfrom scipy import signal\n\nSAMPLE_RATE = 48000\nFPS = 30\n\nFONT_CANDIDATES = [\n    \"/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf\",\n    \"/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf\",\n    \"/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf\",\n]\n\nFONT_CACHE: dict[int, ImageFont.FreeTypeFont] = {}\n\n\ndef load_font(size: int) -> ImageFont.FreeTypeFont:\n    if size in FONT_CACHE:\n        return FONT_CACHE[size]\n    for path in FONT_CANDIDATES:\n        if os.path.exists(path):\n            try:\n                fnt = ImageFont.truetype(path, size)\n                FONT_CACHE[size] = fnt\n                return fnt\n            except Exception:\n                pass\n    fnt = ImageFont.load_default()\n    FONT_CACHE[size] = fnt\n    return fnt\n\n\ndef run_ffmpeg(args: list[str]) -> None:\n    cmd = [\"ffmpeg\", \"-y\", \"-hide_banner\", \"-loglevel\", \"error\"] + args\n    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)\n    if proc.returncode != 0:\n        raise RuntimeError(f\"FFmpeg failed ({proc.returncode}): {proc.stderr[-800:]}\")\n\n\ndef probe_duration(path: str) -> float:\n    try:\n        out = subprocess.check_output(\n            [\n                \"ffprobe\",\n                \"-v\",\n                \"error\",\n                \"-show_entries\",\n                \"format=duration\",\n                \"-of\",\n                \"default=noprint_wrappers=1:nokey=1\",\n                path,\n            ],\n            text=True,\n        ).strip()\n        val = float(out)\n        return val if val > 0.1 else 0.0\n    except Exception:\n        return 0.0\n\n\ndef decode_audio_to_stereo_f32(path: str) -> np.ndarray:\n    cmd = [\n        \"ffmpeg\",\n        \"-y\",\n        \"-hide_banner\",\n        \"-loglevel\",\n        \"error\",\n        \"-i\",\n        path,\n        \"-ac\",\n        \"2\",\n        \"-ar\",\n        str(SAMPLE_RATE),\n        \"-f\",\n        \"f32le\",\n        \"pipe:1\",\n    ]\n    raw = subprocess.check_output(cmd)\n    if not raw:\n        return np.zeros((0, 2), dtype=np.float32)\n    arr = np.frombuffer(raw, dtype=np.float32)\n    frames = len(arr) // 2\n    return arr[: frames * 2].reshape(frames, 2).copy()\n\n\ndef trim_silence_exact(audio: np.ndarray, threshold: float = 0.014, pad_sec: float = 0.02) -> np.ndarray:\n    \"\"\"Remove leading & trailing silence for snappy stickman pacing and seamless loop cuts.\"\"\"\n    if len(audio) == 0:\n        return audio\n    env = np.max(np.abs(audio), axis=1)\n    idx = np.where(env > threshold)[0]\n    if len(idx) == 0:\n        return audio\n    pad = int(pad_sec * SAMPLE_RATE)\n    start = max(0, int(idx[0]) - pad)\n    end = min(len(audio), int(idx[-1]) + pad)\n    return audio[start:end]\n\n\ndef compute_lip_sync_envelope(audio: np.ndarray, total_frames: int) -> np.ndarray:\n    \"\"\"Compute normalized per-frame speech loudness [0..1] for real-time stickman lip-sync.\"\"\"\n    if len(audio) == 0 or total_frames <= 0:\n        return np.zeros(max(1, total_frames), dtype=np.float32)\n    mono = np.mean(np.abs(audio), axis=1)\n    samples_per_frame = max(1, len(mono) // total_frames)\n    env = np.zeros(total_frames, dtype=np.float32)\n    for f in range(total_frames):\n        s0 = f * samples_per_frame\n        s1 = min(len(mono), s0 + samples_per_frame)\n        if s1 > s0:\n            env[f] = float(np.sqrt(np.mean(mono[s0:s1] ** 2)))\n    peak = float(np.percentile(env, 95)) if len(env) else 0.0\n    if peak > 0.005:\n        env = np.clip(env / (peak * 0.92), 0.0, 1.0)\n    else:\n        env[:] = 0.0\n    # Smooth slightly across neighboring frames so jaw motion looks fluid\n    if total_frames >= 3:\n        env = np.convolve(env, np.array([0.22, 0.56, 0.22], dtype=np.float32), mode=\"same\")\n    return env\n\n\ndef save_wav_stereo(path: str, audio: np.ndarray) -> None:\n    peak = float(np.max(np.abs(audio))) if len(audio) else 0.0\n    if peak > 0.96:\n        audio = audio * (0.94 / peak)\n    pcm = np.clip(audio * 32767.0, -32768.0, 32767.0).astype(np.int16)\n    with wave.open(path, \"wb\") as wf:\n        wf.setnchannels(2)\n        wf.setsampwidth(2)\n        wf.setframerate(SAMPLE_RATE)\n        wf.writeframes(pcm.tobytes())\n\n\nasync def _edge_tts_save(text: str, voice: str, rate: str, out_mp3: str) -> None:\n    import edge_tts\n\n    comm = edge_tts.Communicate(text=text, voice=voice, rate=rate)\n    await comm.save(out_mp3)\n\n\ndef clean_narration_text(raw_text: str) -> str:\n    \"\"\"Strip any stray stage directions, speaker tags, or prompt leaks before TTS & captions.\"\"\"\n    txt = str(raw_text or \"\").strip()\n    txt = re.sub(r\"\\[[^\\]]*\\]\", \" \", txt)\n    txt = re.sub(r\"\\([^)]*\\)\", \" \", txt)\n    txt = re.sub(r\"^(?:narrator|stickman|host|speaker|voiceover|doctor)\\s*:\\s*\", \"\", txt, flags=re.IGNORECASE)\n    txt = re.sub(r\"^read in a calm[^:]*:\\s*\", \"\", txt, flags=re.IGNORECASE)\n    txt = re.sub(r\"\\s+\", \" \", txt).strip()\n    return txt\n\n\ndef synthesize_scene_voiceover(\n    scene: dict,\n    scene_idx: int,\n    voice: str,\n    is_short: bool,\n    work_dir: Path,\n) -> tuple[np.ndarray, float]:\n    \"\"\"Synthesize crisp, engaging storytelling narration via edge-tts (or validated WAV).\"\"\"\n    provided_wav = scene.get(\"audio_wav\")\n    target_dur = float(scene.get(\"duration_seconds\") or (3.4 if is_short else 5.8))\n    text = clean_narration_text(scene.get(\"narration\") or \"\")\n    word_count = max(1, len(text.split()))\n    max_reasonable_dur = max(6.5, word_count * 0.72 + 2.5)\n\n    audio = np.zeros((0, 2), dtype=np.float32)\n\n    if provided_wav and os.path.exists(provided_wav) and os.path.getsize(provided_wav) > 2000:\n        try:\n            decoded = decode_audio_to_stereo_f32(provided_wav)\n            if 0.35 <= (len(decoded) / SAMPLE_RATE) <= max_reasonable_dur:\n                audio = decoded\n        except Exception:\n            audio = np.zeros((0, 2), dtype=np.float32)\n\n    if len(audio) < SAMPLE_RATE // 4 and text:\n        mp3_path = str(work_dir / f\"tts_{scene_idx:03d}.mp3\")\n        rate = \"+4%\" if is_short else \"+1%\"\n        for attempt in range(3):\n            try:\n                asyncio.run(_edge_tts_save(text, voice, rate, mp3_path))\n                if os.path.exists(mp3_path) and os.path.getsize(mp3_path) > 1000:\n                    audio = decode_audio_to_stereo_f32(mp3_path)\n                    break\n            except Exception as err:\n                if attempt == 2:\n                    print(f\"[TTS] Scene {scene_idx} fallback ({err})\", file=sys.stderr)\n\n    if len(audio) > 0:\n        if is_short:\n            audio = trim_silence_exact(audio, threshold=0.014, pad_sec=0.025)\n            dur = len(audio) / SAMPLE_RATE\n            if dur < 2.1:\n                pad_n = int((2.15 - dur) * SAMPLE_RATE)\n                audio = np.vstack([audio, np.zeros((pad_n, 2), dtype=np.float32)])\n                dur = len(audio) / SAMPLE_RATE\n            return audio, dur\n        else:\n            audio = trim_silence_exact(audio, threshold=0.012, pad_sec=0.07)\n            dur = len(audio) / SAMPLE_RATE\n            min_dur = max(4.2, min(target_dur, 7.2))\n            if dur < min_dur:\n                pad_n = int((min_dur - dur) * SAMPLE_RATE)\n                audio = np.vstack([audio, np.zeros((pad_n, 2), dtype=np.float32)])\n                dur = len(audio) / SAMPLE_RATE\n            return audio, dur\n\n    dur = max(2.4, min(3.8, target_dur)) if is_short else max(4.6, min(7.5, target_dur))\n    return np.zeros((int(dur * SAMPLE_RATE), 2), dtype=np.float32), dur\n\n\ndef synthesize_sfx_cue(cue_text: str, duration: float, rng: np.random.Generator) -> np.ndarray:\n    \"\"\"Synthesize crisp 48kHz stereo Stickman explainer & comic SFX cues.\"\"\"\n    cue = (cue_text or \"\").lower()\n    n = max(int(duration * SAMPLE_RATE), SAMPLE_RATE // 2)\n    out = np.zeros((n, 2), dtype=np.float32)\n\n    if any(k in cue for k in (\"ding\", \"idea\", \"lightbulb\", \"chime\", \"coin\", \"cash\", \"success\", \"trophy\")):\n        ln = min(int(0.65 * SAMPLE_RATE), n)\n        lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n        bell = (\n            np.sin(2.0 * np.pi * 1174.66 * lt) * 0.16\n            + np.sin(2.0 * np.pi * 1760.0 * lt) * 0.10\n            + np.sin(2.0 * np.pi * 2349.32 * lt) * 0.05\n        ) * np.exp(-lt * 5.8)\n        out[:ln, 0] += bell\n        out[:ln, 1] += bell * 0.96\n    elif any(k in cue for k in (\"pop\", \"bubble\", \"click\", \"check\", \"snap\")):\n        ln = min(int(0.14 * SAMPLE_RATE), n)\n        lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n        f_sweep = 360.0 + 980.0 * np.exp(-lt * 22.0)\n        pop = np.sin(2.0 * np.pi * f_sweep * lt) * np.exp(-lt * 34.0) * 0.28\n        out[:ln, 0] += pop\n        out[:ln, 1] += pop\n    elif any(k in cue for k in (\"buzzer\", \"wrong\", \"error\", \"alert\", \"warning\", \"crash\", \"drain\")):\n        ln = min(int(0.45 * SAMPLE_RATE), n)\n        lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n        buzz = (\n            np.sin(2.0 * np.pi * 155.0 * lt) * 0.16\n            + np.sin(2.0 * np.pi * 232.0 * lt) * 0.10\n        ) * np.exp(-lt * 5.2)\n        out[:ln, 0] += buzz\n        out[:ln, 1] += buzz\n    elif any(k in cue for k in (\"tick\", \"clock\", \"timer\", \"countdown\")):\n        for tick_t in np.arange(0.06, max(0.2, duration - 0.15), 0.50):\n            st = int(tick_t * SAMPLE_RATE)\n            ln = min(int(0.05 * SAMPLE_RATE), n - st)\n            if ln > 50 and st >= 0:\n                lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n                click = np.sin(2.0 * np.pi * 1650.0 * lt) * np.exp(-lt * 90.0) * 0.18\n                out[st : st + ln, 0] += click\n                out[st : st + ln, 1] += click\n    elif any(k in cue for k in (\"scribble\", \"chalk\", \"marker\", \"draw\", \"write\", \"sketch\")):\n        ln = min(int(0.42 * SAMPLE_RATE), n)\n        noise = rng.normal(0.0, 0.11, ln).astype(np.float32)\n        b, a = signal.butter(3, [900 / (SAMPLE_RATE / 2), 3600 / (SAMPLE_RATE / 2)], btype=\"band\")\n        scratch = signal.lfilter(b, a, noise).astype(np.float32)\n        lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n        mod = (0.5 + 0.5 * np.sin(2.0 * np.pi * 16.0 * lt)) * np.exp(-lt * 3.5)\n        out[:ln, 0] += scratch * mod * 0.55\n        out[:ln, 1] += scratch * mod * 0.55\n    elif any(k in cue for k in (\"impact\", \"boom\", \"shock\", \"sub-bass\", \"drop\", \"mindblown\")):\n        ln = min(int(0.65 * SAMPLE_RATE), n)\n        lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n        drop = np.sin(2.0 * np.pi * (95.0 * np.exp(-lt * 3.0) + 36.0) * lt) * np.exp(-lt * 4.8) * 0.30\n        out[:ln, 0] += drop\n        out[:ln, 1] += drop\n    else:\n        # Crisp transition whoosh\n        ln = min(int(0.32 * SAMPLE_RATE), n)\n        noise = rng.normal(0.0, 0.14, ln).astype(np.float32)\n        b, a = signal.butter(3, [220 / (SAMPLE_RATE / 2), 2600 / (SAMPLE_RATE / 2)], btype=\"band\")\n        whoosh = signal.lfilter(b, a, noise).astype(np.float32)\n        env = np.sin(np.linspace(0.0, np.pi, ln, dtype=np.float32)) ** 1.5\n        whoosh *= env * 0.30\n        out[:ln, 0] += whoosh * 0.94\n        out[:ln, 1] += whoosh\n\n    fade_n = min(int(0.04 * SAMPLE_RATE), n // 4)\n    if fade_n > 10:\n        fade = np.linspace(1.0, 0.0, fade_n, dtype=np.float32)[:, None]\n        out[-fade_n:] *= fade\n    return out\n\n\ndef synthesize_explainer_bed(total_samples: int, ambient_db: float = -26.0) -> np.ndarray:\n    \"\"\"Synthesize a clean, rhythmic minimalist explainer lo-fi pulse bed so Stickman videos feel lively.\"\"\"\n    t = np.linspace(0.0, total_samples / SAMPLE_RATE, total_samples, endpoint=False, dtype=np.float32)\n    # Warm gentle chord progression pulsing softly at 105 BPM (subtle under narration)\n    bar_idx = (np.floor(t / 2.28).astype(np.int32)) % 4\n    roots = np.array([130.81, 110.00, 146.83, 98.00], dtype=np.float32)[bar_idx]\n    thirds = np.array([164.81, 130.81, 174.61, 123.47], dtype=np.float32)[bar_idx]\n    fifths = np.array([196.00, 164.81, 220.00, 146.83], dtype=np.float32)[bar_idx]\n\n    pulse = 0.65 + 0.35 * np.sin(2.0 * np.pi * (105.0 / 60.0) * t)\n    phase_r = np.cumsum(2.0 * np.pi * roots / SAMPLE_RATE)\n    phase_3 = np.cumsum(2.0 * np.pi * thirds / SAMPLE_RATE)\n    phase_5 = np.cumsum(2.0 * np.pi * fifths / SAMPLE_RATE)\n\n    left = (0.34 * np.sin(phase_r) + 0.22 * np.sin(phase_3) + 0.16 * np.sin(phase_5)) * pulse\n    right = (0.34 * np.sin(phase_r + 0.18) + 0.22 * np.sin(phase_3 + 0.35) + 0.16 * np.sin(phase_5 + 0.22)) * pulse\n    stereo = np.stack([left, right], axis=1).astype(np.float32)\n    gain = 10.0 ** (ambient_db / 20.0)\n    return stereo * gain\n\n\n# ======================================================================================\n# 30FPS STICKMAN VISUAL ENGINE (THEMES, ARTICULATED SKELETON, LIP-SYNC, ANIMATED PROPS)\n# ======================================================================================\n\nTHEMES = {\n    \"dark_chalkboard\": {\n        \"bg_center\": (28, 36, 54),\n        \"bg_edge\": (13, 17, 26),\n        \"grid\": (44, 56, 80),\n        \"ink\": (246, 248, 252),\n        \"head_fill\": (22, 29, 44),\n        \"shadow\": (6, 9, 15),\n        \"accent\": (250, 204, 21),      # Gold #FACC15\n        \"accent2\": (56, 189, 248),     # Sky #38BDF8\n        \"positive\": (34, 197, 94),     # Emerald #22C55E\n        \"danger\": (244, 63, 94),       # Rose #F43F5E\n        \"muted\": (148, 163, 184),\n        \"ground\": (71, 85, 105),\n        \"card_bg\": (24, 32, 48),\n        \"card_border\": (56, 72, 102),\n    },\n    \"warm_whiteboard\": {\n        \"bg_center\": (252, 250, 244),\n        \"bg_edge\": (235, 230, 218),\n        \"grid\": (214, 208, 196),\n        \"ink\": (24, 24, 29),\n        \"head_fill\": (255, 254, 250),\n        \"shadow\": (185, 178, 165),\n        \"accent\": (234, 88, 12),       # Bold Orange-Amber\n        \"accent2\": (37, 99, 235),      # Royal Blue\n        \"positive\": (22, 163, 74),     # Green\n        \"danger\": (220, 38, 38),       # Crimson\n        \"muted\": (100, 116, 139),\n        \"ground\": (120, 113, 108),\n        \"card_bg\": (255, 255, 255),\n        \"card_border\": (203, 198, 188),\n    },\n    \"cream_sketch\": {\n        \"bg_center\": (248, 241, 227),\n        \"bg_edge\": (228, 217, 198),\n        \"grid\": (209, 197, 176),\n        \"ink\": (30, 41, 59),\n        \"head_fill\": (253, 249, 240),\n        \"shadow\": (178, 166, 146),\n        \"accent\": (217, 119, 6),       # Warm Amber\n        \"accent2\": (14, 116, 144),     # Deep Teal\n        \"positive\": (21, 128, 61),     # Forest Green\n        \"danger\": (185, 28, 28),       # Red Ink\n        \"muted\": (100, 116, 139),\n        \"ground\": (120, 113, 108),\n        \"card_bg\": (255, 252, 245),\n        \"card_border\": (196, 184, 164),\n    },\n}\n\nBG_CACHE: dict[tuple[str, int, int], Image.Image] = {}\n\n\ndef get_theme_dict(name: str) -> dict:\n    key = str(name or \"dark_chalkboard\").strip().lower()\n    if key in THEMES:\n        return THEMES[key]\n    return THEMES[\"dark_chalkboard\"]\n\n\ndef build_stage_background(theme_name: str, w: int, h: int) -> Image.Image:\n    \"\"\"Pre-render crisp studio chalkboard/whiteboard backdrop with soft spotlight & subtle architectural dot grid.\"\"\"\n    key = (theme_name, w, h)\n    if key in BG_CACHE:\n        return BG_CACHE[key]\n\n    th = get_theme_dict(theme_name)\n    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)\n    nx = (xx - w * 0.5) / max(1.0, w * 0.55)\n    ny = (yy - h * 0.44) / max(1.0, h * 0.55)\n    rad = np.clip(np.sqrt(nx * nx + ny * ny), 0.0, 1.35)\n    t = np.clip(rad / 1.25, 0.0, 1.0) ** 1.35\n\n    bg = np.zeros((h, w, 3), dtype=np.float32)\n    for c in range(3):\n        bg[:, :, c] = th[\"bg_center\"][c] * (1.0 - t) + th[\"bg_edge\"][c] * t\n\n    img = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8), mode=\"RGB\")\n    draw = ImageDraw.Draw(img)\n\n    # Subtle dot grid like modern whiteboard / studio animation tools\n    step = 44 if w >= 700 else 36\n    dot_col = th[\"grid\"]\n    for gy in range(step, h, step):\n        for gx in range(step, w, step):\n            draw.ellipse((gx - 1, gy - 1, gx + 1, gy + 1), fill=dot_col)\n\n    # Subtle framing border\n    pad = 22\n    _safe_rounded_rect(draw, (pad, pad, w - pad, h - pad), radius=24, outline=th[\"card_border\"], width=2)\n\n    BG_CACHE[key] = img\n    return img\n\n\ndef _ease_out_back(u: float) -> float:\n    u = max(0.0, min(1.0, u))\n    c1 = 1.70158\n    c3 = c1 + 1.0\n    return 1.0 + c3 * ((u - 1.0) ** 3) + c1 * ((u - 1.0) ** 2)\n\n\ndef _safe_rounded_rect(\n    draw: ImageDraw.ImageDraw,\n    box: tuple[float, float, float, float],\n    radius: int = 8,\n    fill=None,\n    outline=None,\n    width: int = 1,\n) -> None:\n    \"\"\"Crash-proof rounded rectangle: guarantees x1 >= x0, y1 >= y0, and valid corner radius on every frame.\"\"\"\n    x0, y0, x1, y1 = box\n    xa, xb = (x0, x1) if x0 <= x1 else (x1, x0)\n    ya, yb = (y0, y1) if y0 <= y1 else (y1, y0)\n    bw = xb - xa\n    bh = yb - ya\n    if bw < 2.0 or bh < 2.0:\n        return\n    r = max(0, min(int(radius), int(bw * 0.45), int(bh * 0.45)))\n    draw.rounded_rectangle((xa, ya, xb, yb), radius=r, fill=fill, outline=outline, width=max(1, int(width)))\n\n\ndef _thick_line(draw: ImageDraw.ImageDraw, p0: tuple[float, float], p1: tuple[float, float], color: tuple[int, int, int], width: int) -> None:\n    x0, y0 = p0\n    x1, y1 = p1\n    draw.line((x0, y0, x1, y1), fill=color, width=width)\n    r = max(1, width // 2)\n    draw.ellipse((x0 - r, y0 - r, x0 + r, y0 + r), fill=color)\n    draw.ellipse((x1 - r, y1 - r, x1 + r, y1 + r), fill=color)\n\n\ndef draw_stickman(\n    draw: ImageDraw.ImageDraw,\n    cx: float,\n    ground_y: float,\n    scale: float,\n    pose: str,\n    emotion: str,\n    t_sec: float,\n    mouth_open: float,\n    th: dict,\n    facing: float = 1.0,\n    tint_color: tuple[int, int, int] | None = None,\n) -> None:\n    \"\"\"\n    Draw an expressive, cleanly proportioned 30fps animated stickman character.\n    Supports 11 poses, 8 emotions, blinking, breathing, and real audio-reactive lip sync.\n    \"\"\"\n    ink = tint_color or th[\"ink\"]\n    sw = max(5, int(round(9.0 * scale)))\n    head_r = 46.0 * scale\n    torso_len = 112.0 * scale\n    upper_arm = 54.0 * scale\n    lower_arm = 50.0 * scale\n    upper_leg = 58.0 * scale\n    lower_leg = 56.0 * scale\n\n    pose_key = str(pose or \"explaining\").strip().lower()\n    emo_key = str(emotion or \"neutral\").strip().lower()\n\n    # Continuous life motion: breathing + energetic bounce when walking/running/celebrating\n    breath = math.sin(t_sec * 3.1) * 3.5 * scale\n    bob_y = 0.0\n    stride = 0.0\n    lean_x = 0.0\n\n    if pose_key == \"walking\":\n        stride = math.sin(t_sec * 6.4)\n        bob_y = -abs(math.cos(t_sec * 6.4)) * 9.0 * scale\n        lean_x = 8.0 * facing * scale\n    elif pose_key == \"running\":\n        stride = math.sin(t_sec * 11.0)\n        bob_y = -abs(math.cos(t_sec * 11.0)) * 16.0 * scale\n        lean_x = 20.0 * facing * scale\n    elif pose_key == \"celebrating\":\n        bob_y = -abs(math.sin(t_sec * 7.2)) * 22.0 * scale\n    elif pose_key in (\"stressed\", \"shocked\"):\n        lean_x = math.sin(t_sec * 24.0) * 2.5 * scale\n        bob_y = -3.0 * scale\n    elif pose_key == \"sitting_phone\":\n        lean_x = 12.0 * facing * scale\n        bob_y = 22.0 * scale\n\n    # Ground contact shadow\n    sh_rx = 48.0 * scale\n    sh_ry = 9.0 * scale\n    draw.ellipse((cx - sh_rx, ground_y - sh_ry, cx + sh_rx, ground_y + sh_ry), fill=th[\"shadow\"])\n\n    # Anchor joints\n    hip_x = cx + lean_x * 0.25\n    hip_y = ground_y - (upper_leg + lower_leg) * 0.93 + bob_y\n    shoulder_x = hip_x + lean_x\n    shoulder_y = hip_y - torso_len + breath\n    head_cx = shoulder_x + lean_x * 0.18 + math.sin(t_sec * 2.4) * 2.2 * scale\n    head_cy = shoulder_y - head_r - 12.0 * scale + math.sin(t_sec * 4.2) * (1.8 * mouth_open * scale)\n\n    # ---- LEGS ----\n    if pose_key in (\"walking\", \"running\"):\n        amp = 38.0 if pose_key == \"running\" else 24.0\n        l_foot = (hip_x + stride * amp * scale, ground_y - max(0.0, stride) * 14.0 * scale)\n        r_foot = (hip_x - stride * amp * scale, ground_y - max(0.0, -stride) * 14.0 * scale)\n        l_knee = ((hip_x + l_foot[0]) * 0.5 + 10.0 * facing * scale, (hip_y + l_foot[1]) * 0.5 - 6.0 * scale)\n        r_knee = ((hip_x + r_foot[0]) * 0.5 + 10.0 * facing * scale, (hip_y + r_foot[1]) * 0.5 - 6.0 * scale)\n    elif pose_key == \"celebrating\":\n        spread = (26.0 + 10.0 * abs(math.sin(t_sec * 7.2))) * scale\n        l_foot = (hip_x - spread, ground_y + bob_y * 0.55)\n        r_foot = (hip_x + spread, ground_y + bob_y * 0.55)\n        l_knee = (hip_x - spread * 0.72, (hip_y + l_foot[1]) * 0.5)\n        r_knee = (hip_x + spread * 0.72, (hip_y + r_foot[1]) * 0.5)\n    elif pose_key == \"sitting_phone\":\n        # Draw simple stool/chair outline behind hip\n        stool_y = hip_y + 8.0 * scale\n        _thick_line(draw, (hip_x - 32 * scale, stool_y), (hip_x + 24 * scale, stool_y), th[\"muted\"], max(3, sw - 3))\n        _thick_line(draw, (hip_x - 24 * scale, stool_y), (hip_x - 28 * scale, ground_y), th[\"muted\"], max(3, sw - 3))\n        _thick_line(draw, (hip_x + 16 * scale, stool_y), (hip_x + 20 * scale, ground_y), th[\"muted\"], max(3, sw - 3))\n        l_knee = (hip_x + 42.0 * facing * scale, hip_y + 12.0 * scale)\n        r_knee = (hip_x + 54.0 * facing * scale, hip_y + 18.0 * scale)\n        l_foot = (l_knee[0] + 6.0 * facing * scale, ground_y)\n        r_foot = (r_knee[0] + 10.0 * facing * scale, ground_y)\n    else:\n        stance = 24.0 * scale\n        l_foot = (hip_x - stance, ground_y)\n        r_foot = (hip_x + stance, ground_y)\n        l_knee = (hip_x - stance * 0.75, (hip_y + ground_y) * 0.5)\n        r_knee = (hip_x + stance * 0.75, (hip_y + ground_y) * 0.5)\n\n    _thick_line(draw, (hip_x, hip_y), l_knee, ink, sw)\n    _thick_line(draw, l_knee, l_foot, ink, sw)\n    _thick_line(draw, (hip_x, hip_y), r_knee, ink, sw)\n    _thick_line(draw, r_knee, r_foot, ink, sw)\n\n    # ---- TORSO ----\n    _thick_line(draw, (hip_x, hip_y), (shoulder_x, shoulder_y), ink, sw + 1)\n\n    # ---- ARMS (Pose-driven animated kinematics) ----\n    wave = math.sin(t_sec * 4.5)\n    wave2 = math.cos(t_sec * 3.8)\n    l_elb = (shoulder_x - 34 * scale, shoulder_y + 38 * scale)\n    l_hand = (shoulder_x - 52 * scale, shoulder_y + 72 * scale)\n    r_elb = (shoulder_x + 36 * scale, shoulder_y + 34 * scale)\n    r_hand = (shoulder_x + 62 * scale, shoulder_y + 52 * scale)\n\n    if pose_key == \"pointing\":\n        # Right arm points up/out toward prop with energetic pulse\n        l_elb = (shoulder_x - 36 * facing * scale, shoulder_y + 36 * scale)\n        l_hand = (shoulder_x - 24 * facing * scale, shoulder_y + 68 * scale)\n        r_elb = (shoulder_x + 44 * facing * scale, shoulder_y - 6 * scale + wave * 5 * scale)\n        r_hand = (shoulder_x + 92 * facing * scale, shoulder_y - 44 * scale + wave * 8 * scale)\n    elif pose_key == \"thinking\":\n        # Hand tapping chin, other hand on hip\n        l_elb = (shoulder_x - 42 * scale, shoulder_y + 32 * scale)\n        l_hand = (hip_x - 16 * scale, hip_y - 10 * scale)\n        r_elb = (shoulder_x + 38 * facing * scale, shoulder_y + 24 * scale)\n        r_hand = (head_cx + 12 * facing * scale, head_cy + head_r * 0.85 + wave * 3 * scale)\n    elif pose_key == \"celebrating\":\n        l_elb = (shoulder_x - 44 * scale, shoulder_y - 24 * scale + wave * 8 * scale)\n        l_hand = (shoulder_x - 66 * scale, shoulder_y - 78 * scale + wave * 12 * scale)\n        r_elb = (shoulder_x + 44 * scale, shoulder_y - 24 * scale - wave * 8 * scale)\n        r_hand = (shoulder_x + 66 * scale, shoulder_y - 78 * scale - wave * 12 * scale)\n    elif pose_key in (\"stressed\", \"shocked\"):\n        # Both hands clutching sides of head\n        l_elb = (shoulder_x - 56 * scale, shoulder_y - 6 * scale)\n        l_hand = (head_cx - head_r * 0.96, head_cy + 4 * scale + wave * 3 * scale)\n        r_elb = (shoulder_x + 56 * scale, shoulder_y - 6 * scale)\n        r_hand = (head_cx + head_r * 0.96, head_cy + 4 * scale - wave * 3 * scale)\n    elif pose_key == \"facepalm\":\n        l_elb = (shoulder_x - 32 * scale, shoulder_y + 38 * scale)\n        l_hand = (shoulder_x - 40 * scale, shoulder_y + 78 * scale)\n        r_elb = (shoulder_x + 40 * facing * scale, shoulder_y + 10 * scale)\n        r_hand = (head_cx + 4 * facing * scale, head_cy + 2 * scale)\n    elif pose_key in (\"walking\", \"running\"):\n        amp_a = 42.0 if pose_key == \"running\" else 26.0\n        l_elb = (shoulder_x - stride * amp_a * 0.6 * scale, shoulder_y + 32 * scale)\n        l_hand = (shoulder_x - stride * amp_a * scale, shoulder_y + 52 * scale)\n        r_elb = (shoulder_x + stride * amp_a * 0.6 * scale, shoulder_y + 32 * scale)\n        r_hand = (shoulder_x + stride * amp_a * scale, shoulder_y + 52 * scale)\n    elif pose_key == \"sitting_phone\":\n        l_elb = (shoulder_x + 22 * facing * scale, shoulder_y + 36 * scale)\n        l_hand = (shoulder_x + 58 * facing * scale, shoulder_y + 22 * scale)\n        r_elb = (shoulder_x + 30 * facing * scale, shoulder_y + 42 * scale)\n        r_hand = (shoulder_x + 62 * facing * scale, shoulder_y + 26 * scale)\n        # Draw glowing smartphone in hands\n        px, py = l_hand[0] + 6 * facing * scale, l_hand[1] - 18 * scale\n        _safe_rounded_rect(\n            draw,\n            (px - 10 * scale, py - 18 * scale, px + 10 * scale, py + 18 * scale),\n            radius=max(2, int(4 * scale)),\n            fill=th[\"accent2\"],\n            outline=ink,\n            width=max(2, int(3 * scale)),\n        )\n    else:\n        # 'explaining' — expressive natural gesturing synced with speech loudness\n        g_amp = (0.35 + 0.65 * mouth_open) * scale\n        l_elb = (shoulder_x - 42 * scale, shoulder_y + 26 * scale + wave2 * 6 * g_amp)\n        l_hand = (shoulder_x - 74 * scale, shoulder_y + 6 * scale + wave * 18 * g_amp)\n        r_elb = (shoulder_x + 44 * scale, shoulder_y + 20 * scale - wave * 6 * g_amp)\n        r_hand = (shoulder_x + 82 * scale, shoulder_y - 12 * scale - wave2 * 18 * g_amp)\n\n    _thick_line(draw, (shoulder_x, shoulder_y + 6 * scale), l_elb, ink, sw)\n    _thick_line(draw, l_elb, l_hand, ink, sw)\n    _thick_line(draw, (shoulder_x, shoulder_y + 6 * scale), r_elb, ink, sw)\n    _thick_line(draw, r_elb, r_hand, ink, sw)\n\n    # Round cartoon hands\n    hr = max(4, int(7.5 * scale))\n    draw.ellipse((l_hand[0] - hr, l_hand[1] - hr, l_hand[0] + hr, l_hand[1] + hr), fill=th[\"head_fill\"], outline=ink, width=max(2, sw // 2))\n    draw.ellipse((r_hand[0] - hr, r_hand[1] - hr, r_hand[0] + hr, r_hand[1] + hr), fill=th[\"head_fill\"], outline=ink, width=max(2, sw // 2))\n\n    # ---- HEAD ----\n    draw.ellipse(\n        (head_cx - head_r, head_cy - head_r, head_cx + head_r, head_cy + head_r),\n        fill=th[\"head_fill\"],\n        outline=ink,\n        width=sw,\n    )\n\n    # ---- FACE (Blinking Eyes, Expressive Eyebrows, Audio-Reactive Lip-Sync Mouth) ----\n    eye_dx = 15.0 * scale\n    eye_y = head_cy - 6.0 * scale\n    blink_cycle = t_sec % 3.4\n    is_blinking = 3.18 < blink_cycle < 3.32\n    eye_r = (6.8 if emo_key in (\"shocked\", \"mindblown\") else 5.2) * scale\n\n    for side in (-1, 1):\n        ex = head_cx + side * eye_dx + 3.0 * facing * scale\n        if is_blinking:\n            draw.line((ex - eye_r, eye_y, ex + eye_r, eye_y), fill=ink, width=max(3, int(4 * scale)))\n        elif emo_key in (\"happy\", \"celebrating\"):\n            draw.arc(\n                (ex - eye_r * 1.4, eye_y - eye_r, ex + eye_r * 1.4, eye_y + eye_r * 1.4),\n                start=200,\n                end=340,\n                fill=ink,\n                width=max(3, int(4.5 * scale)),\n            )\n        else:\n            draw.ellipse((ex - eye_r, eye_y - eye_r, ex + eye_r, eye_y + eye_r), fill=ink)\n            # Crisp specular highlight dot in eye\n            sp = max(1.5, 2.0 * scale)\n            draw.ellipse((ex - eye_r * 0.35 - sp, eye_y - eye_r * 0.35 - sp, ex - eye_r * 0.35 + sp, eye_y - eye_r * 0.35 + sp), fill=th[\"head_fill\"])\n\n        # Eyebrows\n        by = eye_y - 13.0 * scale\n        bw = max(3, int(4.2 * scale))\n        if emo_key == \"angry\":\n            draw.line((ex - 9 * scale, by - side * 5 * scale, ex + 9 * scale, by + side * 4 * scale), fill=ink, width=bw)\n        elif emo_key in (\"stressed\", \"sad\"):\n            draw.line((ex - 9 * scale, by + side * 4 * scale, ex + 9 * scale, by - side * 4 * scale), fill=ink, width=bw)\n        elif emo_key in (\"curious\", \"smug\"):\n            lift = -5.0 * scale if side == 1 else 2.0 * scale\n            draw.line((ex - 9 * scale, by + lift, ex + 9 * scale, by + lift - 3 * scale), fill=ink, width=bw)\n        elif emo_key in (\"shocked\", \"mindblown\"):\n            draw.arc((ex - 10 * scale, by - 9 * scale, ex + 10 * scale, by + 5 * scale), 200, 340, fill=ink, width=bw)\n\n    # Mouth (Audio-Reactive Lip Sync!)\n    my = head_cy + 17.0 * scale\n    mx = head_cx + 2.5 * facing * scale\n    mw = 13.0 * scale\n    if mouth_open > 0.14:\n        mh = (4.5 + 11.5 * mouth_open) * scale\n        draw.ellipse((mx - mw * 0.85, my - mh * 0.55, mx + mw * 0.85, my + mh * 0.75), fill=th[\"danger\"], outline=ink, width=max(2, int(3.5 * scale)))\n    else:\n        if emo_key in (\"happy\", \"celebrating\", \"smug\"):\n            draw.arc((mx - mw, my - 9 * scale, mx + mw, my + 9 * scale), 15, 165, fill=ink, width=max(3, int(4.5 * scale)))\n        elif emo_key in (\"shocked\", \"mindblown\"):\n            r_o = 7.5 * scale\n            draw.ellipse((mx - r_o, my - r_o, mx + r_o, my + r_o), fill=th[\"danger\"], outline=ink, width=max(2, int(3.5 * scale)))\n        elif emo_key in (\"angry\", \"stressed\", \"sad\"):\n            draw.arc((mx - mw, my - 2 * scale, mx + mw, my + 14 * scale), 195, 345, fill=ink, width=max(3, int(4.5 * scale)))\n        else:\n            draw.line((mx - mw * 0.8, my + 2 * scale, mx + mw * 0.8, my + 2 * scale), fill=ink, width=max(3, int(4.2 * scale)))\n\n    # Expressive emotion comic particles (sweat drop / mindblown lines / sparkles)\n    if emo_key in (\"stressed\", \"shocked\"):\n        drop_y = head_cy - head_r * 0.5 + ((t_sec * 42.0) % 24.0) * scale\n        drop_x = head_cx + head_r * 1.18\n        draw.polygon(\n            [(drop_x, drop_y - 10 * scale), (drop_x - 6 * scale, drop_y + 4 * scale), (drop_x + 6 * scale, drop_y + 4 * scale)],\n            fill=th[\"accent2\"],\n        )\n        draw.ellipse((drop_x - 6 * scale, drop_y, drop_x + 6 * scale, drop_y + 10 * scale), fill=th[\"accent2\"])\n    elif emo_key == \"mindblown\":\n        for k in range(6):\n            ang = -math.pi * 0.85 + k * (math.pi * 0.7 / 5.0) + math.sin(t_sec * 6.0) * 0.08\n            r0 = head_r * 1.25\n            r1 = head_r * (1.58 + 0.14 * math.sin(t_sec * 9.0 + k))\n            _thick_line(\n                draw,\n                (head_cx + math.cos(ang) * r0, head_cy + math.sin(ang) * r0),\n                (head_cx + math.cos(ang) * r1, head_cy + math.sin(ang) * r1),\n                th[\"accent\"],\n                max(3, int(4.5 * scale)),\n            )\n\n\ndef draw_animated_prop(\n    draw: ImageDraw.ImageDraw,\n    prop_name: str,\n    cx: float,\n    cy: float,\n    size: float,\n    t_sec: float,\n    pop_scale: float,\n    th: dict,\n) -> None:\n    \"\"\"Draw 12 bold, continuously animated explainer props/diagrams that visually act out the script.\"\"\"\n    s = size * max(0.28, pop_scale)\n    prop = str(prop_name or \"lightbulb\").strip().lower()\n    ink = th[\"ink\"]\n    w_line = max(3, int(round(5.0 * (s / 120.0))))\n\n    # Clean floating whiteboard card behind diagram so prop always pops with crisp hierarchy\n    card_w = s * 1.38\n    card_h = s * 1.05\n    _safe_rounded_rect(\n        draw,\n        (cx - card_w, cy - card_h, cx + card_w, cy + card_h),\n        radius=max(10, int(24 * max(0.28, pop_scale))),\n        fill=th[\"card_bg\"],\n        outline=th[\"card_border\"],\n        width=3,\n    )\n\n    if prop == \"lightbulb\":\n        glow = 0.5 + 0.5 * math.sin(t_sec * 6.0)\n        br = s * 0.44\n        # Animated light rays\n        for k in range(8):\n            ang = k * (math.tau / 8.0) + t_sec * 0.35\n            r0 = br * 1.24\n            r1 = br * (1.52 + 0.18 * glow)\n            _thick_line(\n                draw,\n                (cx + math.cos(ang) * r0, cy - s * 0.10 + math.sin(ang) * r0),\n                (cx + math.cos(ang) * r1, cy - s * 0.10 + math.sin(ang) * r1),\n                th[\"accent\"],\n                max(3, w_line),\n            )\n        draw.ellipse((cx - br, cy - s * 0.10 - br, cx + br, cy - s * 0.10 + br), fill=th[\"accent\"], outline=ink, width=w_line)\n        # Screw base\n        bw = br * 0.48\n        _safe_rounded_rect(draw, (cx - bw, cy + br * 0.72, cx + bw, cy + br * 1.28), radius=6, fill=th[\"muted\"], outline=ink, width=w_line)\n        # Inner filament\n        _thick_line(draw, (cx - br * 0.18, cy + br * 0.65), (cx - br * 0.12, cy - s * 0.10), ink, max(2, w_line - 2))\n        _thick_line(draw, (cx + br * 0.18, cy + br * 0.65), (cx + br * 0.12, cy - s * 0.10), ink, max(2, w_line - 2))\n        _thick_line(draw, (cx - br * 0.18, cy - s * 0.10), (cx + br * 0.18, cy - s * 0.10), ink, max(2, w_line - 2))\n\n    elif prop in (\"money_chart\", \"crash_chart\"):\n        is_up = prop == \"money_chart\"\n        col = th[\"positive\"] if is_up else th[\"danger\"]\n        x0, y0 = cx - s * 0.95, cy + s * 0.62\n        x1, y1 = cx + s * 0.95, cy - s * 0.62\n        # Axes\n        _thick_line(draw, (x0, y0), (x1, y0), th[\"muted\"], max(3, w_line - 1))\n        _thick_line(draw, (x0, y0), (x0, y1), th[\"muted\"], max(3, w_line - 1))\n        # Animated bars growing cleanly over time (strictly positive height even on frame 0!)\n        grow = 0.14 + 0.86 * min(1.0, t_sec / 0.85)\n        heights = [0.22, 0.40, 0.56, 0.76, 0.95] if is_up else [0.92, 0.72, 0.54, 0.34, 0.18]\n        bar_w = (x1 - x0) / 7.0\n        pts = []\n        for idx, frac in enumerate(heights):\n            bx = x0 + (idx + 0.85) * ((x1 - x0) / 5.8)\n            pulse = 1.0 + 0.04 * math.sin(t_sec * 4.5 + idx)\n            bh = max(6.0, (y0 - y1) * frac * grow * pulse)\n            bar_bot = y0 - 2.0\n            bar_top = min(bar_bot - 4.0, y0 - bh)\n            _safe_rounded_rect(\n                draw,\n                (bx - bar_w * 0.42, bar_top, bx + bar_w * 0.42, bar_bot),\n                radius=6,\n                fill=col if idx >= 3 else th[\"accent2\"],\n                outline=ink,\n                width=max(2, w_line - 2),\n            )\n            pts.append((bx, bar_top - 10.0))\n        # Trend arrow line\n        for i in range(len(pts) - 1):\n            _thick_line(draw, pts[i], pts[i + 1], th[\"accent\"] if is_up else th[\"danger\"], max(3, w_line))\n        # Big symbol\n        fnt = load_font(max(24, int(36 * (s / 120.0))))\n        sym = \"$$$\" if is_up else \"DROP!\"\n        draw.text((cx - s * 0.78, y1 - 8), sym, font=fnt, fill=col)\n\n    elif prop == \"brain_gears\":\n        # Stylized twin brain lobes + two interlocking rotating gears\n        r_lobe = s * 0.52\n        draw.ellipse((cx - r_lobe * 1.45, cy - r_lobe * 0.9, cx + r_lobe * 0.15, cy + r_lobe * 0.85), fill=th[\"card_bg\"], outline=th[\"accent2\"], width=w_line)\n        draw.ellipse((cx - r_lobe * 0.15, cy - r_lobe * 0.9, cx + r_lobe * 1.45, cy + r_lobe * 0.85), fill=th[\"card_bg\"], outline=th[\"accent2\"], width=w_line)\n        # Spinning gears inside\n        for gx, gy, gr, spd, col in (\n            (cx - s * 0.32, cy - s * 0.02, s * 0.30, 1.8, th[\"accent\"]),\n            (cx + s * 0.30, cy + s * 0.08, s * 0.24, -2.25, th[\"positive\"]),\n        ):\n            for k in range(8):\n                ang = k * (math.tau / 8.0) + t_sec * spd\n                _thick_line(\n                    draw,\n                    (gx + math.cos(ang) * gr * 0.72, gy + math.sin(ang) * gr * 0.72),\n                    (gx + math.cos(ang) * gr * 1.18, gy + math.sin(ang) * gr * 1.18),\n                    col,\n                    max(4, w_line),\n                )\n            draw.ellipse((gx - gr * 0.82, gy - gr * 0.82, gx + gr * 0.82, gy + gr * 0.82), fill=col, outline=ink, width=max(2, w_line - 1))\n            draw.ellipse((gx - gr * 0.32, gy - gr * 0.32, gx + gr * 0.32, gy + gr * 0.32), fill=th[\"card_bg\"], outline=ink, width=max(2, w_line - 2))\n\n    elif prop == \"clock\":\n        cr = s * 0.68\n        draw.ellipse((cx - cr, cy - cr, cx + cr, cy + cr), fill=th[\"head_fill\"], outline=ink, width=w_line + 1)\n        # Tick marks\n        for k in range(12):\n            ang = k * (math.tau / 12.0)\n            _thick_line(\n                draw,\n                (cx + math.cos(ang) * cr * 0.78, cy + math.sin(ang) * cr * 0.78),\n                (cx + math.cos(ang) * cr * 0.92, cy + math.sin(ang) * cr * 0.92),\n                th[\"muted\"],\n                max(2, w_line - 2),\n            )\n        # Fast sweeping minute hand + hour hand\n        ang_m = t_sec * 4.2 - math.pi / 2.0\n        ang_h = t_sec * 0.55 - math.pi / 3.0\n        _thick_line(draw, (cx, cy), (cx + math.cos(ang_h) * cr * 0.48, cy + math.sin(ang_h) * cr * 0.48), ink, w_line + 1)\n        _thick_line(draw, (cx, cy), (cx + math.cos(ang_m) * cr * 0.72, cy + math.sin(ang_m) * cr * 0.72), th[\"danger\"], max(3, w_line - 1))\n        draw.ellipse((cx - 7, cy - 7, cx + 7, cy + 7), fill=th[\"accent\"], outline=ink, width=2)\n\n    elif prop == \"phone_scroll\":\n        pw, ph = s * 0.46, s * 0.78\n        pad_x = max(3.0, pw * 0.14)\n        pad_y = max(4.0, ph * 0.14)\n        _safe_rounded_rect(draw, (cx - pw, cy - ph, cx + pw, cy + ph), radius=18, fill=th[\"shadow\"], outline=ink, width=w_line)\n        _safe_rounded_rect(draw, (cx - pw + pad_x, cy - ph + pad_y, cx + pw - pad_x, cy + ph - pad_y), radius=10, fill=th[\"bg_center\"])\n        # Scrolling colorful feed cards inside phone\n        scroll = (t_sec * 90.0) % max(4.0, ph * 0.85)\n        inner_top = cy - ph + pad_y + 4.0\n        inner_bot = cy + ph - pad_y - 4.0\n        card_h_in = max(4.0, ph * 0.28)\n        for k in range(4):\n            by = inner_top + ((k * ph * 0.42 - scroll) % max(8.0, ph * 1.55))\n            if inner_top <= by and (by + card_h_in) <= inner_bot:\n                col = [th[\"danger\"], th[\"accent\"], th[\"accent2\"], th[\"positive\"]][k % 4]\n                _safe_rounded_rect(draw, (cx - pw + pad_x * 1.8, by, cx + pw - pad_x * 1.8, by + card_h_in), radius=8, fill=col)\n        # Floating red notification badges\n        pop_b = 1.0 + 0.12 * math.sin(t_sec * 8.0)\n        bx, by = cx + pw * 0.92, cy - ph * 0.72\n        br = max(6.0, 20.0 * (s / 120.0) * pop_b)\n        draw.ellipse((bx - br, by - br, bx + br, by + br), fill=th[\"danger\"], outline=ink, width=3)\n        fnt = load_font(max(14, int(22 * (s / 120.0))))\n        draw.text((bx - 9, by - 12), \"99\", font=fnt, fill=(255, 255, 255))\n\n    elif prop == \"versus_check_x\":\n        # Left Red X Box vs Right Green Check Box\n        bw, bh = s * 0.56, s * 0.62\n        lx, rx = cx - s * 0.64, cx + s * 0.64\n        _safe_rounded_rect(draw, (lx - bw, cy - bh, lx + bw, cy + bh), radius=16, fill=th[\"bg_center\"], outline=th[\"danger\"], width=w_line)\n        _safe_rounded_rect(draw, (rx - bw, cy - bh, rx + bw, cy + bh), radius=16, fill=th[\"bg_center\"], outline=th[\"positive\"], width=w_line)\n        # Animated Red X\n        xr = s * 0.28 * (0.95 + 0.08 * math.sin(t_sec * 5.0))\n        _thick_line(draw, (lx - xr, cy - xr), (lx + xr, cy + xr), th[\"danger\"], w_line + 3)\n        _thick_line(draw, (lx + xr, cy - xr), (lx - xr, cy + xr), th[\"danger\"], w_line + 3)\n        # Animated Green Check\n        cr = s * 0.30 * (0.95 + 0.08 * math.cos(t_sec * 5.0))\n        _thick_line(draw, (rx - cr * 0.8, cy + cr * 0.05), (rx - cr * 0.15, cy + cr * 0.72), th[\"positive\"], w_line + 3)\n        _thick_line(draw, (rx - cr * 0.15, cy + cr * 0.72), (rx + cr * 0.9, cy - cr * 0.62), th[\"positive\"], w_line + 3)\n\n    elif prop == \"battery_drain\":\n        bw, bh = s * 0.85, s * 0.44\n        pad = max(3.0, min(bw, bh) * 0.18)\n        _safe_rounded_rect(draw, (cx - bw, cy - bh, cx + bw, cy + bh), radius=14, fill=th[\"bg_center\"], outline=ink, width=w_line)\n        _safe_rounded_rect(draw, (cx + bw, cy - bh * 0.42, cx + bw + max(6.0, s * 0.12), cy + bh * 0.42), radius=5, fill=ink)\n        lvl = 0.15 + 0.78 * (0.5 - 0.5 * math.cos(t_sec * 2.2))\n        col = th[\"danger\"] if lvl < 0.32 else (th[\"accent\"] if lvl < 0.65 else th[\"positive\"])\n        inner_w = max(4.0, (bw * 2.0 - pad * 2.0) * lvl)\n        _safe_rounded_rect(draw, (cx - bw + pad, cy - bh + pad, cx - bw + pad + inner_w, cy + bh - pad), radius=8, fill=col)\n\n    elif prop == \"trophy\":\n        pulse = 1.0 + 0.06 * math.sin(t_sec * 5.5)\n        tr = s * 0.46 * pulse\n        draw.pieslice((cx - tr, cy - tr * 1.15, cx + tr, cy + tr * 0.72), start=0, end=180, fill=th[\"accent\"], outline=ink, width=w_line)\n        draw.rectangle((cx - tr, cy - tr * 0.55, cx + tr, cy - tr * 0.15), fill=th[\"accent\"], outline=ink, width=w_line)\n        _thick_line(draw, (cx, cy + tr * 0.68), (cx, cy + tr * 1.15), th[\"accent\"], w_line + 4)\n        _safe_rounded_rect(draw, (cx - tr * 0.62, cy + tr * 1.08, cx + tr * 0.62, cy + tr * 1.38), radius=6, fill=th[\"accent\"], outline=ink, width=w_line)\n        # Star sparkles\n        for dx, dy in ((-tr * 1.35, -tr * 0.45), (tr * 1.35, -tr * 0.55), (0, -tr * 1.15)):\n            sr = (8.0 + 5.0 * abs(math.sin(t_sec * 6.0 + dx))) * (s / 120.0)\n            _thick_line(draw, (cx + dx - sr, cy + dy), (cx + dx + sr, cy + dy), th[\"accent\"], 3)\n            _thick_line(draw, (cx + dx, cy + dy - sr), (cx + dx, cy + dy + sr), th[\"accent\"], 3)\n\n    elif prop == \"books_stack\":\n        colors = [th[\"accent2\"], th[\"positive\"], th[\"accent\"]]\n        for i, col in enumerate(colors):\n            bx = cx + (i - 1) * 10\n            by = cy + s * 0.48 - i * (s * 0.34)\n            _safe_rounded_rect(draw, (bx - s * 0.72, by - s * 0.15, bx + s * 0.72, by + s * 0.15), radius=8, fill=col, outline=ink, width=max(2, w_line - 1))\n            draw.line((bx - s * 0.52, by, bx + s * 0.52, by), fill=th[\"head_fill\"], width=3)\n        # Rising knowledge arrow\n        ay_off = math.sin(t_sec * 5.0) * 8.0\n        _thick_line(draw, (cx + s * 0.92, cy + s * 0.45), (cx + s * 0.92, cy - s * 0.55 + ay_off), th[\"positive\"], w_line + 2)\n        _thick_line(draw, (cx + s * 0.92, cy - s * 0.55 + ay_off), (cx + s * 0.72, cy - s * 0.32 + ay_off), th[\"positive\"], w_line + 2)\n        _thick_line(draw, (cx + s * 0.92, cy - s * 0.55 + ay_off), (cx + s * 1.12, cy - s * 0.32 + ay_off), th[\"positive\"], w_line + 2)\n\n    elif prop == \"heart_pulse\":\n        beat = 1.0 + 0.12 * math.exp(-(((t_sec * 1.3) % 1.0 - 0.18) / 0.08) ** 2)\n        hr = s * 0.36 * beat\n        draw.ellipse((cx - hr * 1.18, cy - hr * 1.05, cx + hr * 0.08, cy + hr * 0.22), fill=th[\"danger\"])\n        draw.ellipse((cx - hr * 0.08, cy - hr * 1.05, cx + hr * 1.18, cy + hr * 0.22), fill=th[\"danger\"])\n        draw.polygon([(cx - hr * 1.12, cy - hr * 0.20), (cx + hr * 1.12, cy - hr * 0.20), (cx, cy + hr * 1.25)], fill=th[\"danger\"])\n        # Live ECG zig-zag across bottom\n        ecg_y = cy + s * 0.58\n        pts = [\n            (cx - s * 0.95, ecg_y),\n            (cx - s * 0.42, ecg_y),\n            (cx - s * 0.24, ecg_y - s * 0.36 * beat),\n            (cx - s * 0.05, ecg_y + s * 0.22),\n            (cx + s * 0.18, ecg_y - s * 0.16),\n            (cx + s * 0.95, ecg_y),\n        ]\n        for i in range(len(pts) - 1):\n            _thick_line(draw, pts[i], pts[i + 1], th[\"accent\"], max(3, w_line - 1))\n\n    else:\n        # 'warning_sign'\n        pulse = 1.0 + 0.07 * math.sin(t_sec * 7.5)\n        r = s * 0.68 * pulse\n        tri = [(cx, cy - r), (cx - r * 1.08, cy + r * 0.78), (cx + r * 1.08, cy + r * 0.78)]\n        draw.polygon(tri, fill=th[\"accent\"], outline=ink)\n        _thick_line(draw, tri[0], tri[1], ink, w_line)\n        _thick_line(draw, tri[1], tri[2], ink, w_line)\n        _thick_line(draw, tri[2], tri[0], ink, w_line)\n        _thick_line(draw, (cx, cy - r * 0.42), (cx, cy + r * 0.18), ink, w_line + 4)\n        draw.ellipse((cx - 8, cy + r * 0.35, cx + 8, cy + r * 0.52), fill=ink)\n\n\ndef draw_callout_header(\n    draw: ImageDraw.ImageDraw,\n    text: str,\n    cx: float,\n    y: float,\n    max_width: float,\n    pop_scale: float,\n    th: dict,\n    is_short: bool,\n) -> None:\n    \"\"\"Draw a bold animated whiteboard keyword callout with an underline swipe.\"\"\"\n    clean = str(text or \"\").strip().upper()[:30]\n    if not clean:\n        return\n    fsize = (44 if len(clean) <= 16 else 36) if is_short else (36 if len(clean) <= 20 else 30)\n    fnt = load_font(fsize)\n    bbox = draw.textbbox((0, 0), clean, font=fnt)\n    tw = bbox[2] - bbox[0]\n    th_h = bbox[3] - bbox[1]\n    if tw > max_width:\n        fnt = load_font(max(22, int(fsize * (max_width / max(1, tw)))))\n        bbox = draw.textbbox((0, 0), clean, font=fnt)\n        tw = bbox[2] - bbox[0]\n        th_h = bbox[3] - bbox[1]\n\n    tx = cx - tw * 0.5\n    ty = y\n    draw.text((tx + 2, ty + 3), clean, font=fnt, fill=th[\"shadow\"])\n    draw.text((tx, ty), clean, font=fnt, fill=th[\"ink\"])\n    # Animated marker underline swipe\n    ul_w = tw * min(1.0, pop_scale)\n    _thick_line(draw, (cx - ul_w * 0.5, ty + th_h + 12), (cx + ul_w * 0.5, ty + th_h + 12), th[\"accent\"], 6)\n\n\ndef render_stickman_scene_clip(\n    scene: dict,\n    scene_idx: int,\n    duration: float,\n    width: int,\n    height: int,\n    lip_env: np.ndarray,\n    overlay_png: str,\n    is_short: bool,\n    work_dir: Path,\n) -> str:\n    \"\"\"\n    Render a 100% REAL 30FPS FRAME-BY-FRAME ANIMATED STICKMAN CLIP directly in Python + FFmpeg!\n    Zero still images, zero external video API fees, crisp lip-sync + expressive gestures + animated props!\n    \"\"\"\n    work_w = 720 if is_short else 960\n    work_h = 1280 if is_short else 540\n    total_frames = max(30, int(round(duration * FPS)))\n\n    theme_name = str(scene.get(\"theme\") or (\"dark_chalkboard\" if scene_idx % 3 != 1 else \"warm_whiteboard\")).strip().lower()\n    th = get_theme_dict(theme_name)\n    base_bg = build_stage_background(theme_name, work_w, work_h)\n\n    pose = str(scene.get(\"pose\") or \"explaining\").strip().lower()\n    emotion = str(scene.get(\"emotion\") or \"neutral\").strip().lower()\n    prop = str(scene.get(\"prop\") or \"lightbulb\").strip().lower()\n    callout = str(scene.get(\"callout_text\") or scene.get(\"on_screen_label\") or \"\").strip()\n\n    raw_mp4 = str(work_dir / f\"stick_raw_{scene_idx:03d}.mp4\")\n    out_clip = str(work_dir / f\"scene_{scene_idx:03d}.mp4\")\n\n    ff_pipe = subprocess.Popen(\n        [\n            \"ffmpeg\",\n            \"-y\",\n            \"-hide_banner\",\n            \"-loglevel\",\n            \"error\",\n            \"-f\",\n            \"rawvideo\",\n            \"-vcodec\",\n            \"rawvideo\",\n            \"-pix_fmt\",\n            \"rgb24\",\n            \"-s\",\n            f\"{work_w}x{work_h}\",\n            \"-r\",\n            str(FPS),\n            \"-i\",\n            \"-\",\n            \"-an\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"ultrafast\",\n            \"-crf\",\n            \"18\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            raw_mp4,\n        ],\n        stdin=subprocess.PIPE,\n        stdout=subprocess.DEVNULL,\n        stderr=subprocess.PIPE,\n    )\n\n    try:\n        assert ff_pipe.stdin is not None\n        for f in range(total_frames):\n            t_sec = f / float(FPS)\n            pop_u = _ease_out_back(min(1.0, t_sec / 0.28))\n            mouth_open = float(lip_env[min(f, len(lip_env) - 1)]) if len(lip_env) else 0.0\n\n            frame = base_bg.copy()\n            draw = ImageDraw.Draw(frame)\n\n            if is_short:\n                # 9:16 VERTICAL STAGE (720x1280)\n                ground_y = 925.0\n                _thick_line(draw, (64, ground_y + 4), (work_w - 64, ground_y + 4), th[\"ground\"], 5)\n\n                # Top callout keyword (skip on Scene 0 if Hook Title is shown below, or keep nicely above prop)\n                if callout:\n                    draw_callout_header(draw, callout, work_w * 0.5, 118.0, work_w - 120.0, pop_u, th, is_short=True)\n\n                if pose == \"versus_split\":\n                    # Iconic Viral 99% vs 1% Split-Screen Two-Stickman Comparison!\n                    _thick_line(draw, (work_w * 0.5, 220), (work_w * 0.5, ground_y), th[\"muted\"], 4)\n                    f_lbl = load_font(34)\n                    draw.text((130, 232), \"99%\", font=f_lbl, fill=th[\"danger\"])\n                    draw.text((work_w * 0.5 + 110, 232), \"TOP 1%\", font=f_lbl, fill=th[\"positive\"])\n                    draw_stickman(draw, work_w * 0.25, ground_y, 0.88, \"stressed\", \"stressed\", t_sec, mouth_open * 0.4, th, facing=1.0, tint_color=th[\"danger\"])\n                    draw_stickman(draw, work_w * 0.75, ground_y, 0.92, \"celebrating\", \"happy\", t_sec, mouth_open, th, facing=-1.0, tint_color=th[\"positive\"])\n                else:\n                    # Upper-middle Animated Visual Prop\n                    draw_animated_prop(draw, prop, work_w * 0.5, 405.0, 128.0, t_sec, pop_u, th)\n                    # Center-lower Expressive Talking Stickman gesturing cleanly below prop\n                    char_x = work_w * (0.48 if pose in (\"pointing\", \"thinking\") else 0.50)\n                    if pose in (\"walking\", \"running\"):\n                        char_x = work_w * 0.25 + ((t_sec * 120.0) % (work_w * 0.50))\n                    draw_stickman(draw, char_x, ground_y, 0.98, pose, emotion, t_sec, mouth_open, th, facing=1.0)\n            else:\n                # 16:9 WIDESCREEN STAGE (960x540)\n                ground_y = 455.0\n                _thick_line(draw, (52, ground_y + 4), (work_w - 52, ground_y + 4), th[\"ground\"], 4)\n\n                if pose == \"versus_split\":\n                    _thick_line(draw, (work_w * 0.5, 95), (work_w * 0.5, ground_y), th[\"muted\"], 4)\n                    f_lbl = load_font(30)\n                    draw.text((195, 102), \"99%\", font=f_lbl, fill=th[\"danger\"])\n                    draw.text((work_w * 0.5 + 175, 102), \"TOP 1%\", font=f_lbl, fill=th[\"positive\"])\n                    draw_stickman(draw, work_w * 0.26, ground_y, 0.86, \"stressed\", \"stressed\", t_sec, mouth_open * 0.4, th, facing=1.0, tint_color=th[\"danger\"])\n                    draw_stickman(draw, work_w * 0.74, ground_y, 0.88, \"celebrating\", \"happy\", t_sec, mouth_open, th, facing=-1.0, tint_color=th[\"positive\"])\n                    if callout:\n                        draw_callout_header(draw, callout, work_w * 0.5, 36.0, work_w - 140.0, pop_u, th, is_short=False)\n                else:\n                    # Left Stickman narrator pointing toward Right Whiteboard Diagram!\n                    char_x = 240.0\n                    if pose in (\"walking\", \"running\"):\n                        char_x = 130.0 + ((t_sec * 95.0) % 240.0)\n                    draw_stickman(draw, char_x, ground_y, 0.96, pose, emotion, t_sec, mouth_open, th, facing=1.0)\n                    if callout:\n                        draw_callout_header(draw, callout, 665.0, 52.0, 460.0, pop_u, th, is_short=False)\n                    draw_animated_prop(draw, prop, 665.0, 275.0, 125.0, t_sec, pop_u, th)\n\n            ff_pipe.stdin.write(frame.tobytes())\n\n        ff_pipe.stdin.close()\n        stderr_out = ff_pipe.stderr.read().decode(\"utf-8\", errors=\"ignore\") if ff_pipe.stderr else \"\"\n        ret = ff_pipe.wait()\n        if ret != 0:\n            raise RuntimeError(f\"Stickman FFmpeg pipe failed ({ret}): {stderr_out[-400:]}\")\n    finally:\n        if ff_pipe.stdin and not ff_pipe.stdin.closed:\n            ff_pipe.stdin.close()\n\n    # Scale cleanly to 1080x1920 or 1920x1080 + composite Hook/Chapter overlay\n    filter_complex = (\n        f\"[0:v]scale={width}:{height}:flags=lanczos,fps={FPS},format=yuv420p[bg];\"\n        f\"[bg][1:v]overlay=0:0:format=auto,format=yuv420p[v]\"\n    )\n    run_ffmpeg(\n        [\n            \"-i\",\n            raw_mp4,\n            \"-loop\",\n            \"1\",\n            \"-i\",\n            overlay_png,\n            \"-filter_complex\",\n            filter_complex,\n            \"-map\",\n            \"[v]\",\n            \"-t\",\n            f\"{duration:.3f}\",\n            \"-an\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"veryfast\",\n            \"-crf\",\n            \"19\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            out_clip,\n        ]\n    )\n    return out_clip\n\n\ndef _draw_centered_outlined_text(\n    draw: ImageDraw.ImageDraw,\n    text: str,\n    y: int,\n    width: int,\n    font: ImageFont.FreeTypeFont,\n    fill: tuple[int, int, int, int],\n    stroke_fill: tuple[int, int, int, int] = (6, 8, 14, 245),\n    stroke_width: int = 6,\n) -> int:\n    bbox = draw.textbbox((0, 0), text, font=font, stroke_width=stroke_width)\n    tw = bbox[2] - bbox[0]\n    th = bbox[3] - bbox[1]\n    x = max(24, (width - tw) // 2)\n    draw.text((x, y + 5), text, font=font, fill=(0, 0, 0, 175), stroke_width=stroke_width + 2, stroke_fill=(0, 0, 0, 175))\n    draw.text((x, y), text, font=font, fill=fill, stroke_width=stroke_width, stroke_fill=stroke_fill)\n    return th\n\n\ndef create_overlay_png(\n    out_path: str,\n    width: int,\n    height: int,\n    is_short: bool,\n    chapter_title: str = \"\",\n    chapter_num: int = 0,\n    hook_kicker: str = \"\",\n    hook_highlight: str = \"\",\n) -> str:\n    \"\"\"Create crisp transparent overlay for Scene 0 Hook Title (Shorts) or Chapter Banner (16:9 Long).\"\"\"\n    overlay = Image.new(\"RGBA\", (width, height), (0, 0, 0, 0))\n    draw = ImageDraw.Draw(overlay)\n\n    if is_short:\n        # Subtle top-left StickMind Lab monogram line\n        draw.rectangle((48, 0, 52, 130), fill=(250, 204, 21, 210))\n        brand_font = load_font(22)\n        draw.text((64, 102), \"SM\", font=brand_font, fill=(250, 204, 21, 225))\n\n        kicker_txt = str(hook_kicker or \"\").strip().upper()[:34]\n        highlight_txt = str(hook_highlight or \"\").strip().upper()[:22]\n        if kicker_txt or highlight_txt:\n            scrim_h = int(height * 0.28)\n            grad = np.linspace(0.0, 1.0, scrim_h, dtype=np.float32) ** 1.5\n            alpha_band = np.clip(grad * 175.0, 0, 175).astype(np.uint8)\n            scrim_arr = np.zeros((scrim_h, width, 4), dtype=np.uint8)\n            scrim_arr[:, :, 0] = 8\n            scrim_arr[:, :, 1] = 10\n            scrim_arr[:, :, 2] = 16\n            scrim_arr[:, :, 3] = alpha_band[:, None]\n            overlay.paste(Image.fromarray(scrim_arr, mode=\"RGBA\"), (0, height - scrim_h))\n            draw = ImageDraw.Draw(overlay)\n\n            base_y = height - 445\n            if kicker_txt:\n                k_font = load_font(48 if len(kicker_txt) <= 22 else 40)\n                kh = _draw_centered_outlined_text(\n                    draw, kicker_txt, y=base_y, width=width, font=k_font, fill=(255, 255, 255, 255), stroke_width=5\n                )\n                base_y += kh + 14\n            if highlight_txt:\n                h_font = load_font(76 if len(highlight_txt) <= 14 else 62)\n                _draw_centered_outlined_text(\n                    draw, highlight_txt, y=base_y, width=width, font=h_font, fill=(255, 212, 59, 255), stroke_width=7\n                )\n    else:\n        if chapter_title:\n            ch_font_sm = load_font(22)\n            ch_font_lg = load_font(38)\n            kicker = f\"CHAPTER {chapter_num:02d}\" if chapter_num > 0 else \"CHAPTER\"\n            title_clean = str(chapter_title).strip()[:54]\n            bx0, by0, bx1, by1 = 54, height - 168, min(width - 54, 1080), height - 52\n            _safe_rounded_rect(\n                draw,\n                (bx0, by0, bx1, by1),\n                radius=18,\n                fill=(10, 14, 24, 220),\n                outline=(250, 204, 21, 210),\n                width=2,\n            )\n            _safe_rounded_rect(draw, (bx0 + 16, by0 + 16, bx0 + 24, by1 - 16), radius=4, fill=(250, 204, 21, 255))\n            draw.text((bx0 + 44, by0 + 18), kicker, font=ch_font_sm, fill=(250, 204, 21, 255))\n            draw.text((bx0 + 44, by0 + 50), title_clean, font=ch_font_lg, fill=(255, 255, 255, 255))\n\n    overlay.save(out_path)\n    return out_path\n\n\ndef build_shorts_ass_subtitles(scenes_with_timing: list[tuple[dict, float, float]], ass_path: str) -> str:\n    \"\"\"Build crisp bold viral Stickman Shorts captions cleanly in the safe lower-third zone.\"\"\"\n    header = \"\"\"[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\nWrapStyle: 2\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: StickCap,DejaVu Sans,52,&H00FFFFFF,&H0015CCFA,&H00080A10,&H80000000,-1,0,0,0,100,100,0,0,1,5,2,2,95,95,380,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n\"\"\"\n\n    def fmt_ts(sec: float) -> str:\n        cs = int(round(max(0.0, sec) * 100))\n        h = cs // 360000\n        m = (cs % 360000) // 6000\n        s = (cs % 6000) // 100\n        c = cs % 100\n        return f\"{h}:{m:02d}:{s:02d}.{c:02d}\"\n\n    lines = [header]\n    for s_idx, (scene, t_start, t_end) in enumerate(scenes_with_timing):\n        if s_idx == 0 and (scene.get(\"hook_kicker\") or scene.get(\"hook_highlight\")):\n            continue\n        words = clean_narration_text(scene.get(\"narration\") or \"\").split()\n        if not words:\n            continue\n        # Punchy 3-5 word chunks for high mobile retention\n        chunks = []\n        i = 0\n        while i < len(words):\n            rem = len(words) - i\n            chunk_len = 4 if rem >= 6 else (3 if rem >= 4 else rem)\n            chunks.append(\" \".join(words[i : i + chunk_len]))\n            i += chunk_len\n        seg_dur = max(0.32, (t_end - t_start) / max(1, len(chunks)))\n        for idx, chunk in enumerate(chunks):\n            cs = t_start + idx * seg_dur\n            ce = min(t_end, cs + seg_dur)\n            safe_txt = chunk.replace(\"{\", \"\").replace(\"}\", \"\").replace(\"\\\\\", \"\")\n            lines.append(f\"Dialogue: 0,{fmt_ts(cs)},{fmt_ts(ce)},StickCap,,0,0,0,,{safe_txt}\\n\")\n\n    with open(ass_path, \"w\", encoding=\"utf-8\") as fh:\n        fh.writelines(lines)\n    return ass_path\n\n\ndef trim_and_fit_video_clip(\n    media_video: str,\n    overlay_png: str,\n    out_clip: str,\n    duration: float,\n    width: int,\n    height: int,\n    scene: dict,\n) -> bool:\n    \"\"\"Priority #0 Google Flow Bridge trimmer: fits dropped Flow Veo 3 Stickman MP4 clips cleanly.\"\"\"\n    clip_dur = probe_duration(media_video)\n    provider = str(scene.get(\"video_provider\") or \"\").lower()\n    is_flow = (\"flow\" in provider) or (\"omni\" in provider)\n    req_start = max(0.0, float(scene.get(\"media_start_sec\") or 0.0))\n\n    seek_sec = 0.0\n    pts_filter = \"\"\n    use_stream_loop = False\n\n    if clip_dur > duration + 0.25:\n        max_start = max(0.0, clip_dur - duration - 0.10)\n        if is_flow:\n            seek_sec = min(req_start, max_start) if req_start > 0.05 else min(0.08, max_start)\n        else:\n            default_offset = min(max_start, clip_dur * 0.15) if clip_dur > duration + 2.0 else 0.0\n            seek_sec = (req_start if req_start > 0.0 else default_offset) % max(0.15, max_start)\n    elif 0.5 < clip_dur < duration:\n        ratio = duration / clip_dur\n        if ratio <= 1.22:\n            pts_filter = f\"setpts={ratio:.4f}*PTS,\"\n        else:\n            use_stream_loop = True\n    else:\n        use_stream_loop = True\n\n    filter_complex = (\n        f\"[0:v]{pts_filter}scale={width}:{height}:force_original_aspect_ratio=increase:flags=lanczos,\"\n        f\"crop={width}:{height},fps={FPS},format=yuv420p[bg];\"\n        f\"[bg][1:v]overlay=0:0:format=auto,format=yuv420p[v]\"\n    )\n\n    video_cmd: list[str] = []\n    if use_stream_loop:\n        video_cmd.extend([\"-stream_loop\", \"-1\"])\n    if seek_sec > 0.05:\n        video_cmd.extend([\"-ss\", f\"{seek_sec:.3f}\"])\n\n    video_cmd.extend(\n        [\n            \"-i\",\n            media_video,\n            \"-loop\",\n            \"1\",\n            \"-i\",\n            overlay_png,\n            \"-filter_complex\",\n            filter_complex,\n            \"-map\",\n            \"[v]\",\n            \"-t\",\n            f\"{duration:.3f}\",\n            \"-an\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"veryfast\",\n            \"-crf\",\n            \"19\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            out_clip,\n        ]\n    )\n    run_ffmpeg(video_cmd)\n    return bool(os.path.exists(out_clip) and os.path.getsize(out_clip) > 15000)\n\n\ndef render_scene_clip(\n    scene: dict,\n    scene_idx: int,\n    duration: float,\n    width: int,\n    height: int,\n    lip_env: np.ndarray,\n    is_short: bool,\n    work_dir: Path,\n) -> tuple[str, str]:\n    \"\"\"\n    Render one unique 30fps animated Stickman scene clip:\n      1) If user dropped a custom Google Flow Veo 3 MP4 clip -> auto-trim & fit cleanly!\n      2) Default (100% Automatic $0 cost): Render crisp 30fps frame-by-frame animated Stickman video!\n    \"\"\"\n    out_clip = str(work_dir / f\"scene_{scene_idx:03d}.mp4\")\n    overlay_png = create_overlay_png(\n        str(work_dir / f\"ov_{scene_idx:03d}.png\"),\n        width=width,\n        height=height,\n        is_short=is_short,\n        chapter_title=str(scene.get(\"chapter_title\") or \"\"),\n        chapter_num=int(scene.get(\"chapter_number\") or 0),\n        hook_kicker=str(scene.get(\"hook_kicker\") or \"\") if scene_idx == 0 else \"\",\n        hook_highlight=str(scene.get(\"hook_highlight\") or \"\") if scene_idx == 0 else \"\",\n    )\n\n    media_video = scene.get(\"media_video\")\n    if media_video and os.path.exists(media_video) and os.path.getsize(media_video) > 25000:\n        try:\n            if trim_and_fit_video_clip(media_video, overlay_png, out_clip, duration, width, height, scene):\n                return out_clip, \"google-flow\"\n        except Exception as err:\n            print(f\"[FlowTrim] Scene {scene_idx + 1} fell back to 30fps Stickman ({err})\", file=sys.stderr)\n\n    clip_path = render_stickman_scene_clip(\n        scene=scene,\n        scene_idx=scene_idx,\n        duration=duration,\n        width=width,\n        height=height,\n        lip_env=lip_env,\n        overlay_png=overlay_png,\n        is_short=is_short,\n        work_dir=work_dir,\n    )\n    return clip_path, \"stickman-30fps\"\n\n\ndef xfade_chunk(clips: list[str], durations: list[float], out_path: str, fade_dur: float = 0.12) -> float:\n    \"\"\"Crisp editorial cross-cut chain between 30fps animated Stickman scenes.\"\"\"\n    if len(clips) == 1:\n        run_ffmpeg([\"-i\", clips[0], \"-c\", \"copy\", out_path])\n        return durations[0]\n\n    inputs: list[str] = []\n    for c in clips:\n        inputs.extend([\"-i\", c])\n\n    filters: list[str] = []\n    running_dur = durations[0]\n    prev_label = \"[0:v]\"\n    for i in range(1, len(clips)):\n        offset = max(0.08, running_dur - fade_dur)\n        next_label = f\"[v{i}]\" if i < len(clips) - 1 else \"[vout]\"\n        filters.append(f\"{prev_label}[{i}:v]xfade=transition=fade:duration={fade_dur:.2f}:offset={offset:.3f}{next_label}\")\n        running_dur = offset + durations[i]\n        prev_label = next_label\n\n    run_ffmpeg(\n        inputs\n        + [\n            \"-filter_complex\",\n            \";\".join(filters),\n            \"-map\",\n            \"[vout]\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"veryfast\",\n            \"-crf\",\n            \"19\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            out_path,\n        ]\n    )\n    return running_dur\n\n\ndef generate_stickman_thumbnail(plan: dict, thumb_out: str) -> None:\n    \"\"\"Generate a high-CTR 1280x720 custom Stickman YouTube thumbnail automatically.\"\"\"\n    w, h = 1280, 720\n    th = get_theme_dict(\"dark_chalkboard\")\n    img = build_stage_background(\"dark_chalkboard\", w, h).copy()\n    draw = ImageDraw.Draw(img)\n\n    first_scene = (plan.get(\"scenes\") or [{}])[0]\n    prop = str(first_scene.get(\"prop\") or \"lightbulb\")\n    pose = str(first_scene.get(\"pose\") or \"pointing\")\n    if pose == \"versus_split\":\n        pose = \"pointing\"\n\n    _thick_line(draw, (64, 620), (w - 64, 620), th[\"ground\"], 6)\n    draw_stickman(draw, 300.0, 615.0, 1.45, pose, \"mindblown\", 0.4, 0.75, th, facing=1.0)\n    draw_animated_prop(draw, prop, 945.0, 395.0, 165.0, 0.6, 1.0, th)\n\n    title_words = str(plan.get(\"title\") or \"BRAIN HACKS\").upper().split()\n    line1 = \" \".join(title_words[:3])[:22]\n    line2 = \" \".join(title_words[3:6])[:20] or \"EXPLAINED\"\n\n    f1 = load_font(68)\n    f2 = load_font(86)\n    draw.text((545, 76), line1, font=f1, fill=(255, 255, 255))\n    draw.text((545, 156), line2, font=f2, fill=th[\"accent\"])\n    img.save(thumb_out, quality=94)\n\n\ndef render_viral_short(plan: dict, out_mp4: str, work_dir: Path) -> tuple[int, int]:\n    \"\"\"Profile B — Viral Stickman Shorts (1080x1920, 9:16, 30fps lip-synced Stickman animation).\"\"\"\n    scenes = plan.get(\"scenes\") or []\n    voice = str(plan.get(\"voice\") or \"en-US-AndrewMultilingualNeural\")\n    seed = int(plan.get(\"seed\") or 101)\n    rng = np.random.default_rng(seed)\n\n    fade_dur = 0.12\n    clip_paths: list[str] = []\n    clip_durs: list[float] = []\n    audio_segments: list[np.ndarray] = []\n    scenes_with_timing: list[tuple[dict, float, float]] = []\n    cursor = 0.0\n    animated_count = 0\n\n    for idx, scene in enumerate(scenes):\n        vo_audio, dur = synthesize_scene_voiceover(scene, idx, voice, is_short=True, work_dir=work_dir)\n        sfx_audio = synthesize_sfx_cue(str(scene.get(\"sfx_cue\") or \"pop\"), dur, rng)\n        min_len = min(len(vo_audio), len(sfx_audio))\n        mixed = vo_audio[:min_len] + sfx_audio[:min_len] * 0.25\n        audio_segments.append(mixed)\n\n        seg_dur = min_len / SAMPLE_RATE\n        clip_target_dur = seg_dur + (fade_dur if idx < len(scenes) - 1 else 0.0)\n        lip_env = compute_lip_sync_envelope(vo_audio[:min_len], max(30, int(round(clip_target_dur * FPS))))\n\n        clip, mode = render_scene_clip(\n            scene=scene,\n            scene_idx=idx,\n            duration=clip_target_dur,\n            width=1080,\n            height=1920,\n            lip_env=lip_env,\n            is_short=True,\n            work_dir=work_dir,\n        )\n        animated_count += 1\n        print(f\"[Stickman Short] Scene {idx + 1}/{len(scenes)} rendered ({seg_dur:.2f}s | {mode} | pose={scene.get('pose')} prop={scene.get('prop')})\")\n        clip_paths.append(clip)\n        clip_durs.append(clip_target_dur)\n        scenes_with_timing.append((scene, cursor, cursor + seg_dur))\n        cursor += seg_dur\n\n    full_audio = np.vstack(audio_segments) if audio_segments else np.zeros((SAMPLE_RATE * 5, 2), dtype=np.float32)\n    bed = synthesize_explainer_bed(len(full_audio), ambient_db=-29.0)\n    master_audio = trim_silence_exact(full_audio + bed, threshold=0.012, pad_sec=0.008)\n    audio_wav = str(work_dir / \"short_master.wav\")\n    save_wav_stereo(audio_wav, master_audio)\n\n    chunk_size = 8\n    chunk_files: list[str] = []\n    for start in range(0, len(clip_paths), chunk_size):\n        sub_clips = clip_paths[start : start + chunk_size]\n        sub_durs = clip_durs[start : start + chunk_size]\n        c_out = str(work_dir / f\"short_chunk_{start:03d}.mp4\")\n        xfade_chunk(sub_clips, sub_durs, c_out, fade_dur=fade_dur)\n        chunk_files.append(c_out)\n\n    raw_video = str(work_dir / \"short_raw.mp4\")\n    if len(chunk_files) == 1:\n        raw_video = chunk_files[0]\n    else:\n        concat_txt = str(work_dir / \"short_concat.txt\")\n        with open(concat_txt, \"w\", encoding=\"utf-8\") as fh:\n            for cf in chunk_files:\n                fh.write(f\"file '{os.path.abspath(cf)}'\\n\")\n        run_ffmpeg([\"-f\", \"concat\", \"-safe\", \"0\", \"-i\", concat_txt, \"-c\", \"copy\", raw_video])\n\n    ass_path = build_shorts_ass_subtitles(scenes_with_timing, str(work_dir / \"short_caps.ass\"))\n    escaped_ass = ass_path.replace(\"\\\\\", \"/\").replace(\":\", \"\\\\:\")\n\n    run_ffmpeg(\n        [\n            \"-i\",\n            raw_video,\n            \"-i\",\n            audio_wav,\n            \"-vf\",\n            f\"ass='{escaped_ass}'\",\n            \"-map\",\n            \"0:v\",\n            \"-map\",\n            \"1:a\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"medium\",\n            \"-crf\",\n            \"19\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            \"-c:a\",\n            \"aac\",\n            \"-b:a\",\n            \"192k\",\n            \"-shortest\",\n            \"-movflags\",\n            \"+faststart\",\n            out_mp4,\n        ]\n    )\n    return animated_count, len(scenes)\n\n\ndef render_long_documentary(plan: dict, out_mp4: str, thumb_out: str | None, work_dir: Path) -> tuple[int, int]:\n    \"\"\"Profile A — Long Stickman Explainer (1920x1080, 16:9, 30fps lip-synced Stickman animation).\"\"\"\n    scenes = plan.get(\"scenes\") or []\n    voice = str(plan.get(\"voice\") or \"en-GB-RyanNeural\")\n    ambient_db = float(plan.get(\"ambientDb\") if plan.get(\"ambientDb\") is not None else -26.0)\n    seed = int(plan.get(\"seed\") or 505)\n    rng = np.random.default_rng(seed)\n\n    fade_dur = 0.28\n    clip_paths: list[str] = []\n    clip_durs: list[float] = []\n    audio_segments: list[np.ndarray] = []\n    animated_count = 0\n\n    for idx, scene in enumerate(scenes):\n        vo_audio, dur = synthesize_scene_voiceover(scene, idx, voice, is_short=False, work_dir=work_dir)\n        sfx_audio = synthesize_sfx_cue(str(scene.get(\"sfx_cue\") or \"scribble\"), dur, rng)\n        min_len = min(len(vo_audio), len(sfx_audio))\n        mixed = vo_audio[:min_len] + sfx_audio[:min_len] * 0.22\n        audio_segments.append(mixed)\n\n        seg_dur = min_len / SAMPLE_RATE\n        target_clip_dur = seg_dur + (fade_dur if idx < len(scenes) - 1 else 0.0)\n        lip_env = compute_lip_sync_envelope(vo_audio[:min_len], max(30, int(round(target_clip_dur * FPS))))\n\n        clip, mode = render_scene_clip(\n            scene=scene,\n            scene_idx=idx,\n            duration=target_clip_dur,\n            width=1920,\n            height=1080,\n            lip_env=lip_env,\n            is_short=False,\n            work_dir=work_dir,\n        )\n        animated_count += 1\n        clip_paths.append(clip)\n        clip_durs.append(target_clip_dur)\n\n    chunk_size = 10\n    chunk_files: list[str] = []\n    for start in range(0, len(clip_paths), chunk_size):\n        sub_clips = clip_paths[start : start + chunk_size]\n        sub_durs = clip_durs[start : start + chunk_size]\n        c_out = str(work_dir / f\"chunk_{start:03d}.mp4\")\n        xfade_chunk(sub_clips, sub_durs, c_out, fade_dur=fade_dur)\n        chunk_files.append(c_out)\n\n    raw_video = str(work_dir / \"long_raw.mp4\")\n    if len(chunk_files) == 1:\n        raw_video = chunk_files[0]\n    else:\n        concat_txt = str(work_dir / \"long_concat.txt\")\n        with open(concat_txt, \"w\", encoding=\"utf-8\") as fh:\n            for cf in chunk_files:\n                fh.write(f\"file '{os.path.abspath(cf)}'\\n\")\n        run_ffmpeg([\"-f\", \"concat\", \"-safe\", \"0\", \"-i\", concat_txt, \"-c\", \"copy\", raw_video])\n\n    full_audio = np.vstack(audio_segments) if audio_segments else np.zeros((SAMPLE_RATE * 10, 2), dtype=np.float32)\n    bed = synthesize_explainer_bed(len(full_audio), ambient_db=ambient_db)\n    master_audio = full_audio + bed\n    audio_wav = str(work_dir / \"long_master.wav\")\n    save_wav_stereo(audio_wav, master_audio)\n\n    run_ffmpeg(\n        [\n            \"-i\",\n            raw_video,\n            \"-i\",\n            audio_wav,\n            \"-map\",\n            \"0:v\",\n            \"-map\",\n            \"1:a\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"veryfast\",\n            \"-crf\",\n            \"20\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            \"-c:a\",\n            \"aac\",\n            \"-b:a\",\n            \"192k\",\n            \"-shortest\",\n            \"-movflags\",\n            \"+faststart\",\n            out_mp4,\n        ]\n    )\n\n    if thumb_out:\n        generate_stickman_thumbnail(plan, thumb_out)\n    return animated_count, len(scenes)\n\n\ndef main() -> None:\n    parser = argparse.ArgumentParser(description=\"StickMind Lab 30FPS Animated Stickman Renderer v11.0\")\n    parser.add_argument(\"--plan\", required=True)\n    parser.add_argument(\"--out\", required=True)\n    parser.add_argument(\"--thumb\", default=\"\")\n    parser.add_argument(\"--preview-frame\", default=\"\", help=\"Optional path to save a single rendered PNG frame for smoke-test verification\")\n    args = parser.parse_args()\n\n    with open(args.plan, \"r\", encoding=\"utf-8\") as fh:\n        plan = json.load(fh)\n\n    if args.preview_frame:\n        is_short = str(plan.get(\"format\") or \"short\").lower() == \"short\"\n        w, h = (720, 1280) if is_short else (960, 540)\n        sc = (plan.get(\"scenes\") or [{}])[0]\n        theme_name = str(sc.get(\"theme\") or \"dark_chalkboard\")\n        th = get_theme_dict(theme_name)\n        frame = build_stage_background(theme_name, w, h).copy()\n        draw = ImageDraw.Draw(frame)\n        if is_short:\n            _thick_line(draw, (64, 929), (w - 64, 929), th[\"ground\"], 5)\n            draw_callout_header(draw, str(sc.get(\"callout_text\") or \"DOPAMINE TRAP\"), w * 0.5, 118.0, w - 120.0, 1.0, th, True)\n            draw_animated_prop(draw, str(sc.get(\"prop\") or \"lightbulb\"), w * 0.5, 405.0, 128.0, 0.8, 1.0, th)\n            draw_stickman(draw, w * 0.48, 925.0, 0.98, str(sc.get(\"pose\") or \"pointing\"), str(sc.get(\"emotion\") or \"mindblown\"), 0.8, 0.72, th, 1.0)\n        else:\n            _thick_line(draw, (52, 459), (w - 52, 459), th[\"ground\"], 4)\n            draw_stickman(draw, 240.0, 455.0, 0.96, str(sc.get(\"pose\") or \"pointing\"), str(sc.get(\"emotion\") or \"happy\"), 0.8, 0.72, th, 1.0)\n            draw_callout_header(draw, str(sc.get(\"callout_text\") or \"TOP 1% MINDSET\"), 665.0, 52.0, 460.0, 1.0, th, False)\n            draw_animated_prop(draw, str(sc.get(\"prop\") or \"money_chart\"), 665.0, 275.0, 125.0, 0.8, 1.0, th)\n        frame.save(args.preview_frame)\n        print(f\"[Stickman Preview] Saved sample frame -> {args.preview_frame}\")\n        return\n\n    work_dir = Path(\"_stick_work\")\n    work_dir.mkdir(exist_ok=True)\n    fmt = str(plan.get(\"format\") or \"short\").lower()\n\n    if fmt == \"long\":\n        done, total = render_long_documentary(plan, args.out, args.thumb or None, work_dir)\n    else:\n        done, total = render_viral_short(plan, args.out, work_dir)\n\n    dur = probe_duration(args.out)\n    print(f\"[Stickman Engine v11.0] Render complete -> {args.out} ({dur:.2f}s | {done}/{total} 30FPS ANIMATED STICKMAN CLIPS, 0 still slides)\")\n\n\nif __name__ == \"__main__\":\n    main()\n";

const STYLE_TAG_16X9 = "Widescreen 16:9, hyper-realistic 3D scientific macro animation, Unreal Engine 5 render, dramatic rim lighting, cinematic documentary style, no embedded text.";
const STYLE_TAG_9X16 = "Vertical 9:16, hyper-realistic 3D scientific macro animation, Unreal Engine 5 render, dramatic rim lighting, shallow depth of field, no embedded text.";
const SERIES_EPISODES = [{"id":"s1-e01","season":1,"episode":1,"seasonName":"Mind & Psychology","badge":"S1·E01 · DOPAMINE TRAP","subject":"The Dopamine Scroll Trap & Focus Reset","organMotion":"neural_pulse","defaultPose":"sitting_phone","defaultProp":"phone_scroll","defaultTheme":"dark_chalkboard","domain":"human-biology","short3Domain":"human-biology","hub":"Why 99% of People Stay Addicted to Cheap Dopamine (Stickman Explained)","short1Title":"Why Your Phone Secretly Destroys Your Drive","short1HookKicker":"WHY YOUR PHONE","short1HookHighlight":"KILLS YOUR DRIVE","short2Title":"The 15-Minute Boredom Trick That Rewires Focus","short2HookKicker":"15 MINUTES OF","short2HookHighlight":"PURE BOREDOM","short3Title":"99% vs 1%: How Successful People Start Their Morning","short3HookKicker":"99% VS TOP 1%","short3HookHighlight":"MORNING HABIT","viralShort":"99% vs Top 1%: What Actually Happens in Your Brain During the First 10 Minutes After Waking Up","stockQueries":["dopamine loop","phone addiction","focus reset","brain habits"],"anatomyVisualFocus":"Minimalist white stickman on a dark slate studio stage contrasting infinite smartphone scrolling against glowing brain gears and rising focus bars"},{"id":"s1-e02","season":1,"episode":2,"seasonName":"Mind & Psychology","badge":"S1·E02 · PROCRASTINATION","subject":"Why Smart Brains Procrastinate Until Midnight","organMotion":"neural_pulse","defaultPose":"stressed","defaultProp":"clock","defaultTheme":"warm_whiteboard","domain":"human-biology","short3Domain":"human-biology","hub":"Why You Procrastinate Even When You Want to Succeed (Brain Science)","short1Title":"Procrastination Is Not Laziness — It Is Fear","short1HookKicker":"YOU ARE NOT LAZY","short1HookHighlight":"IT IS THIS","short2Title":"The 2-Minute Rule That Tricks a Stubborn Brain","short2HookKicker":"THE 2-MINUTE","short2HookHighlight":"BRAIN CHEAT CODE","short3Title":"Why Deadlines Suddenly Give You Superhuman Energy","short3HookKicker":"WHY DEADLINES","short3HookHighlight":"TRIGGER PANIC","viralShort":"Why Your Brain Refuses to Start a 10-Minute Task Until the Last Possible Hour","stockQueries":["procrastination clock","two minute rule","brain panic","habit trigger"],"anatomyVisualFocus":"Animated stickman sweating beside a fast-ticking clock, shifting into a confident stickman crossing off simple micro-steps on a crisp whiteboard"},{"id":"s1-e03","season":1,"episode":3,"seasonName":"Mind & Psychology","badge":"S1·E03 · DARK PSYCHOLOGY","subject":"7 Everyday Manipulation Tricks Used on You","organMotion":"neural_pulse","defaultPose":"pointing","defaultProp":"warning_sign","defaultTheme":"dark_chalkboard","domain":"human-biology","short3Domain":"human-biology","hub":"7 Dark Psychology Tricks People Use on You Every Day (And How to Beat Them)","short1Title":"The Silent Pause Trick That Makes People Confess","short1HookKicker":"THE 4-SECOND","short1HookHighlight":"SILENCE TRICK","short2Title":"How the Door-in-the-Face Trick Controls Your Yes","short2HookKicker":"HOW SALESMEN","short2HookHighlight":"HIJACK YOUR YES","short3Title":"3 Signs Someone Is Secretly Respecting You","short3HookKicker":"3 HIDDEN SIGNS","short3HookHighlight":"SILENT RESPECT","viralShort":"3 Subtle Body Language Signals That Instantly Reveal Someone Truly Respects You","stockQueries":["dark psychology","body language","social respect","persuasion"],"anatomyVisualFocus":"Expressive stickman on dark chalkboard pointing at glowing warning triangles, speech pause timers, and two stickmen in a psychological standoff"},{"id":"s1-e04","season":1,"episode":4,"seasonName":"Mind & Psychology","badge":"S1·E04 · OVERTHINKING","subject":"Why Intelligent People Overthink Everything","organMotion":"neural_pulse","defaultPose":"thinking","defaultProp":"brain_gears","defaultTheme":"dark_chalkboard","domain":"human-biology","short3Domain":"human-biology","hub":"Why Smart People Overthink Everything at 2 AM (And the 60-Second Cure)","short1Title":"Why Your Brain Replays Embarrassing Memories at 2 AM","short1HookKicker":"WHY YOUR BRAIN","short1HookHighlight":"LOOPS AT 2 AM","short2Title":"The Brain Dump Method That Stops Anxiety Fast","short2HookKicker":"ONE PAPER TRICK","short2HookHighlight":"STOPS OVERTHINKING","short3Title":"The Spotlight Effect: Nobody Is Actually Watching You","short3HookKicker":"BRUTAL TRUTH:","short3HookHighlight":"NOBODY IS WATCHING","viralShort":"The Spotlight Effect Explained: Why Nobody Remembers the Mistake You Still Worry About","stockQueries":["overthinking brain","anxiety loop","spotlight effect","mental clarity"],"anatomyVisualFocus":"Stressed stickman under giant spinning brain gears transitioning to a calm stickman writing clear bullet notes on a bright clean whiteboard"},{"id":"s1-e05","season":1,"episode":5,"seasonName":"Mind & Psychology","badge":"S1·E05 · HABIT LOOP","subject":"The 1% Atomic Habit Loop Visualized","organMotion":"cellular_flow","defaultPose":"walking","defaultProp":"money_chart","defaultTheme":"warm_whiteboard","domain":"human-biology","short3Domain":"physics","hub":"How 1% Daily Habits Turn Average People Unstoppable in 12 Months","short1Title":"Why 99% Quit Right Before Results Explode","short1HookKicker":"WHY 99% QUIT","short1HookHighlight":"ONE WEEK EARLY","short2Title":"Never Miss Twice: The Only Habit Rule You Need","short2HookKicker":"THE ONE RULE","short2HookHighlight":"NEVER MISS TWICE","short3Title":"How Tiny 1% Gains Become 37x Better in 1 Year","short3HookKicker":"1% EVERY DAY","short3HookHighlight":"EQUALS 37X","viralShort":"The Math of 1% Better Every Day: Why Small Invisible Habits Crush Giant Motivation Bursts","stockQueries":["atomic habits","compound growth","daily consistency","habit chart"],"anatomyVisualFocus":"Walking stickman climbing a rising exponential bar chart beside glowing green checkmarks vs a burnt-out stickman crashing on Day 5"},{"id":"s1-e06","season":1,"episode":6,"seasonName":"Mind & Psychology","badge":"S1·E06 · HALO EFFECT","subject":"How Humans Judge You in 0.1 Seconds","organMotion":"neural_pulse","defaultPose":"explaining","defaultProp":"versus_check_x","defaultTheme":"dark_chalkboard","domain":"human-biology","short3Domain":"human-biology","hub":"The Halo Effect: Why People Judge Your Entire Life in 100 Milliseconds","short1Title":"People Decide If They Trust You in 0.1 Seconds","short1HookKicker":"JUDGED IN","short1HookHighlight":"0.1 SECONDS","short2Title":"3 Small Posture Shifts That Radiate Instant Confidence","short2HookKicker":"3 POSTURE SHIFTS","short2HookHighlight":"INSTANT CHARISMA","short3Title":"Why Speaking 15% Slower Makes You Sound Smarter","short3HookKicker":"SPEAK 15% SLOWER","short3HookHighlight":"SOUND SMARTER","viralShort":"Why Confident Speakers Pause Before Answering While Nervous People Rush Every Word","stockQueries":["halo effect","first impression","confidence posture","charisma voice"],"anatomyVisualFocus":"Side-by-side split-screen comparing a slumped nervous stickman against an upright calm stickman with golden checkmark badges"},{"id":"s1-e07","season":1,"episode":7,"seasonName":"Mind & Psychology","badge":"S1·E07 · PARADOX OF CHOICE","subject":"Why Too Many Options Freeze Your Brain","organMotion":"neural_pulse","defaultPose":"facepalm","defaultProp":"battery_drain","defaultTheme":"cream_sketch","domain":"human-biology","short3Domain":"human-biology","hub":"Decision Fatigue: Why Making 35,000 Choices a Day Leaves You Exhausted","short1Title":"Why You Scroll Netflix for 40 Minutes and Watch Nothing","short1HookKicker":"TOO MANY CHOICES","short1HookHighlight":"FREEZE YOUR BRAIN","short2Title":"Why Billionaires Wear the Exact Same Outfit Daily","short2HookKicker":"WHY BILLIONAIRES","short2HookHighlight":"WEAR ONE SHIRT","short3Title":"The 3-Option Rule That Doubles Your Daily Energy","short3HookKicker":"CUT YOUR CHOICES","short3HookHighlight":"DOUBLE ENERGY","viralShort":"How Reducing Trivial Morning Decisions Protects Your Willpower Battery All Day","stockQueries":["decision fatigue","paradox of choice","mental battery","minimalist habits"],"anatomyVisualFocus":"Stickman doing a facepalm beside a draining red battery bar that recharges green once cluttered choices shrink to three clean options"},{"id":"s1-e08","season":1,"episode":8,"seasonName":"Mind & Psychology","badge":"S1·E08 · MEMORY PALACE","subject":"How Memory Champions Remember 100 Facts Fast","organMotion":"neural_pulse","defaultPose":"pointing","defaultProp":"books_stack","defaultTheme":"warm_whiteboard","domain":"human-biology","short3Domain":"human-biology","hub":"Why You Forget 70% of Everything You Read (And How to Remember Anything)","short1Title":"Why Re-Reading Notes Is the Worst Way to Study","short1HookKicker":"STOP RE-READING","short1HookHighlight":"DO THIS INSTEAD","short2Title":"The Feynman Trick: Learn Any Hard Skill in Half the Time","short2HookKicker":"THE FEYNMAN","short2HookHighlight":"LEARNING HACK","short3Title":"How Spaced Repetition Locks Memories for Years","short3HookKicker":"BEAT THE","short3HookHighlight":"FORGETTING CURVE","viralShort":"The Forgetting Curve Explained: Why Testing Yourself Once Beats Reading Five Times","stockQueries":["memory hack","feynman technique","spaced repetition","study faster"],"anatomyVisualFocus":"Expressive stickman pointing at stacked books with a rising knowledge arrow and glowing lightbulb insights on clean whiteboard"},{"id":"s1-e09","season":1,"episode":9,"seasonName":"Mind & Psychology","badge":"S1·E09 · SOCIAL ANXIETY","subject":"How to Instantly Walk Into Any Room Calmly","organMotion":"breathing","defaultPose":"explaining","defaultProp":"heart_pulse","defaultTheme":"dark_chalkboard","domain":"human-biology","short3Domain":"human-biology","hub":"Why Awkward Silence Terrifies Humans (And How Charismatic People Own It)","short1Title":"The Double-Inhale Sigh That Drops Heart Rate Fast","short1HookKicker":"2-SECOND BREATH","short1HookHighlight":"CALMS PANIC FAST","short2Title":"One Question That Makes Anyone Love Talking to You","short2HookKicker":"ONE SIMPLE QUESTION","short2HookHighlight":"INSTANT LIKABILITY","short3Title":"Why Trying to Impress People Actually Pushes Them Away","short3HookKicker":"STOP TRYING TO","short3HookHighlight":"IMPRESS PEOPLE","viralShort":"The Psychology of Instant Rapport: Why Genuine Curiosity Beats Showing Off Every Time","stockQueries":["calm anxiety","social charisma","heart rate breath","conversation hack"],"anatomyVisualFocus":"Animated stickman beside a live pulsing heart ECG monitor shifting from rapid panic spikes into a smooth calm rhythm"},{"id":"s1-e10","season":1,"episode":10,"seasonName":"Mind & Psychology","badge":"S1·E10 · SILENT BURNOUT","subject":"Why Rest Feels Guilty in Modern Hustle Culture","organMotion":"breathing","defaultPose":"stressed","defaultProp":"battery_drain","defaultTheme":"dark_chalkboard","domain":"human-biology","short3Domain":"human-biology","hub":"Why You Still Feel Exhausted After 8 Hours of Sleep (7 Types of Rest)","short1Title":"Scrolling on the Couch Is NOT Real Rest","short1HookKicker":"COUCH SCROLLING","short1HookHighlight":"IS NOT REST","short2Title":"5 Early Warning Signs of Silent Burnout","short2HookKicker":"5 SILENT SIGNS","short2HookHighlight":"OF BURNOUT","short3Title":"Why a 20-Minute Walk Beats a Double Espresso","short3HookKicker":"20-MINUTE WALK","short3HookHighlight":"BEATS CAFFEINE","viralShort":"Why Your Brain Burns More Energy Doomscrolling in Bed Than Taking a Quiet Walk","stockQueries":["silent burnout","mental rest","battery recharge","sleep energy"],"anatomyVisualFocus":"Tired stickman next to a blinking red 10% battery bar transforming into an energized walking stickman with a full green charge"},{"id":"s1-e11","season":1,"episode":11,"seasonName":"Mind & Psychology","badge":"S1·E11 · SUNK COST TRAP","subject":"Why Humans Keep Investing in Failing Choices","organMotion":"neural_pulse","defaultPose":"shocked","defaultProp":"crash_chart","defaultTheme":"cream_sketch","domain":"human-biology","short3Domain":"physics","hub":"The Sunk Cost Fallacy: Why Knowing When to Quit Makes You Smarter","short1Title":"Why You Finish Terrible Movies Just Because You Paid","short1HookKicker":"THE SUNK COST","short1HookHighlight":"MONEY TRAP","short2Title":"Ask This 1 Question Before Quitting Anything","short2HookKicker":"ASK THIS ONE","short2HookHighlight":"GENIUS QUESTION","short3Title":"Why Winners Quit Bad Paths Faster Than Everyone Else","short3HookKicker":"WHY SMART WINNERS","short3HookHighlight":"QUIT EARLY","viralShort":"Why Strategic Quitting Is Actually the Fastest Shortcut to Finding What Works","stockQueries":["sunk cost","smart quitting","decision bias","psychology trap"],"anatomyVisualFocus":"Shocked stickman staring at a crashing red arrow chart before switching lanes to a gleaming gold trophy path"},{"id":"s1-e12","season":1,"episode":12,"seasonName":"Mind & Psychology","badge":"S1·E12 · COMFORT ZONE","subject":"Why Staying Comfortable Secretly Shrinks Your Life","organMotion":"heartbeat","defaultPose":"running","defaultProp":"trophy","defaultTheme":"dark_chalkboard","domain":"human-biology","short3Domain":"human-biology","hub":"How One Year of Discomfort Can Permanently Change Your Next Ten Years","short1Title":"Your Comfort Zone Is Actually a Slow Trap","short1HookKicker":"COMFORT ZONE","short1HookHighlight":"THE HIDDEN TRAP","short2Title":"The 5-Second Countdown That Kills Hesitation","short2HookKicker":"COUNT 5-4-3-2-1","short2HookHighlight":"KILL HESITATION","short3Title":"Why Confidence Comes AFTER Action, Never Before","short3HookKicker":"CONFIDENCE COMES","short3HookHighlight":"AFTER ACTION","viralShort":"Why Waiting Until You Feel Ready Guarantees You Will Stay Stuck Forever","stockQueries":["comfort zone","action confidence","self discipline","growth mindset"],"anatomyVisualFocus":"Running stickman sprinting out of a tiny box toward a glowing gold trophy with bold kinetic whiteboard callouts"},{"id":"s2-e01","season":2,"episode":1,"seasonName":"Money & Systems","badge":"S2·E01 · SYSTEMS VS GOALS","subject":"Why Top Performers Build Systems Instead of Goals","organMotion":"cellular_flow","defaultPose":"versus_split","defaultProp":"versus_check_x","defaultTheme":"dark_chalkboard","domain":"physics","short3Domain":"physics","hub":"Why Rich People Think in Systems While 99% Chase Motivation Goals","short1Title":"Winners and Losers Have the Exact Same Goals","short1HookKicker":"WINNERS & LOSERS","short1HookHighlight":"HAVE SAME GOALS","short2Title":"How to Design an Environment That Forces Success","short2HookKicker":"FIX YOUR ROOM","short2HookHighlight":"FIX YOUR LIFE","short3Title":"Why Relying on Willpower Always Fails by Friday","short3HookKicker":"WILLPOWER FAILS","short3HookHighlight":"SYSTEMS WIN","viralShort":"99% vs Top 1%: Why Changing Your Environment Beats Trying Harder Every Single Time","stockQueries":["systems vs goals","wealth mindset","environment design","daily systems"],"anatomyVisualFocus":"Split-screen comparing a stressed 99% stickman chasing fleeting motivation vs a calm 1% stickman running a smooth automated system"},{"id":"s2-e02","season":2,"episode":2,"seasonName":"Money & Systems","badge":"S2·E02 · COMPOUNDING","subject":"The Insane Math of Compounding Visualized","organMotion":"cellular_flow","defaultPose":"pointing","defaultProp":"money_chart","defaultTheme":"warm_whiteboard","domain":"physics","short3Domain":"physics","hub":"How Compounding Actually Works (Why Starting 5 Years Early Doubles Wealth)","short1Title":"Would You Take $1 Million Today or a Doubling Penny?","short1HookKicker":"$1 MILLION OR","short1HookHighlight":"1 DOUBLING PENNY?","short2Title":"Why Your First $100k Feels Impossible — Then Snowballs","short2HookKicker":"THE FIRST $100K","short2HookHighlight":"SNOWBALL EFFECT","short3Title":"The Hidden Cost of Waiting Just 5 Years to Invest","short3HookKicker":"WAITING 5 YEARS","short3HookHighlight":"COSTS HALF","viralShort":"The Doubling Penny Puzzle Explained: Why Human Brains Cannot Understand Exponential Growth","stockQueries":["compound interest","money growth","wealth snowball","finance explained"],"anatomyVisualFocus":"Animated stickman pointing at a skyrocketing green exponential money chart with bold dollar milestones on clean whiteboard"},{"id":"s2-e03","season":2,"episode":3,"seasonName":"Money & Systems","badge":"S2·E03 · LIFESTYLE CREEP","subject":"Why High Earners Still Live Paycheck to Paycheck","organMotion":"heartbeat","defaultPose":"shocked","defaultProp":"crash_chart","defaultTheme":"dark_chalkboard","domain":"physics","short3Domain":"human-biology","hub":"Lifestyle Inflation: How a Higher Salary Secretly Keeps People Broke","short1Title":"Why Making Double the Money Rarely Makes You Richer","short1HookKicker":"DOUBLE SALARY","short1HookHighlight":"STILL BROKE?","short2Title":"The 50-30-20 Money Rule Explained in 30 Seconds","short2HookKicker":"50-30-20 RULE","short2HookHighlight":"IN 30 SECONDS","short3Title":"The 72-Hour Rule That Stops Impulse Buying Forever","short3HookKicker":"WAIT 72 HOURS","short3HookHighlight":"SAVE THOUSANDS","viralShort":"The 72-Hour Purchase Rule: How One Simple Pause Saves Thousands Every Year","stockQueries":["lifestyle inflation","money traps","budget rule","impulse buying"],"anatomyVisualFocus":"Shocked stickman watching expenses rise alongside salary until a clean golden shield locks in savings automatically"},{"id":"s2-e04","season":2,"episode":4,"seasonName":"Money & Systems","badge":"S2·E04 · DEEP WORK","subject":"How 2 Hours of Deep Work Beats 8 Hours of Busyness","organMotion":"neural_pulse","defaultPose":"explaining","defaultProp":"clock","defaultTheme":"warm_whiteboard","domain":"physics","short3Domain":"human-biology","hub":"Deep Work Explained: Why One Notification Costs You 23 Minutes of Focus","short1Title":"One Phone Buzz Costs Your Brain 23 Full Minutes","short1HookKicker":"ONE NOTIFICATION","short1HookHighlight":"COSTS 23 MINUTES","short2Title":"Why Multitasking Secretly Drops Your IQ by 10 Points","short2HookKicker":"MULTITASKING IS","short2HookHighlight":"A TOTAL MYTH","short3Title":"The 90-Minute Focus Block Used by Top Creators","short3HookKicker":"90-MINUTE BLOCK","short3HookHighlight":"3X OUTPUT","viralShort":"Attention Residue Explained: Why Checking One Quick Message Ruins Your Entire Hour","stockQueries":["deep work","focus block","multitasking myth","productivity"],"anatomyVisualFocus":"Stickman slicing through notification clutter beside a ticking 90-minute focus clock and rising productivity bars"},{"id":"s2-e05","season":2,"episode":5,"seasonName":"Money & Systems","badge":"S2·E05 · LEVERAGE","subject":"Why Hard Work Alone Never Makes You Wealthy","organMotion":"cellular_flow","defaultPose":"pointing","defaultProp":"lightbulb","defaultTheme":"dark_chalkboard","domain":"physics","short3Domain":"physics","hub":"The 4 Types of Leverage: Why Effort Without Leverage Hits a Wall","short1Title":"Why Trading Hours for Dollars Has a Hard Ceiling","short1HookKicker":"TIME FOR MONEY","short1HookHighlight":"HAS A CEILING","short2Title":"Code & Media: The Permissionless Leverage of 2026","short2HookKicker":"BUILD ONCE","short2HookHighlight":"EARN WHILE SLEEPING","short3Title":"The 80/20 Rule: 20% of Work Drives 80% of Results","short3HookKicker":"THE 80/20 RULE","short3HookHighlight":"VISUALIZED","viralShort":"Pareto Principle Explained: How Finding Your Vital 20% Cuts Busywork in Half","stockQueries":["leverage wealth","pareto 80 20","smart work","digital assets"],"anatomyVisualFocus":"Enlightened stickman under a glowing golden lightbulb showing one lever lifting massive results effortlessly"},{"id":"s2-e06","season":2,"episode":6,"seasonName":"Money & Systems","badge":"S2·E06 · ATTENTION ECONOMY","subject":"How Apps Are Engineered Like Slot Machines","organMotion":"neural_pulse","defaultPose":"sitting_phone","defaultProp":"phone_scroll","defaultTheme":"dark_chalkboard","domain":"human-biology","short3Domain":"human-biology","hub":"The Attention Economy: How Free Apps Quietly Charge You 4 Hours Every Day","short1Title":"Why Pull-to-Refresh Was Copied From Casino Slots","short1HookKicker":"YOUR FEED IS A","short1HookHighlight":"SLOT MACHINE","short2Title":"Turn Your Phone Grayscale for 48 Hours — Watch This","short2HookKicker":"TRY GRAYSCALE","short2HookHighlight":"FOR 48 HOURS","short3Title":"If the Product Is Free, Your Attention Is the Product","short3HookKicker":"IF IT IS FREE","short3HookHighlight":"YOU ARE THE PRODUCT","viralShort":"Why Turning Your Smartphone Screen Black and White Instantly Cuts Screen Time in Half","stockQueries":["attention economy","slot machine app","digital detox","screen time"],"anatomyVisualFocus":"Stickman trapped on a glowing scrolling phone transitioning to a free energized stickman stepping out into clear focus"},{"id":"s2-e07","season":2,"episode":7,"seasonName":"Money & Systems","badge":"S2·E07 · SKILL STACKING","subject":"How Average People Beat Geniuses With Skill Stacking","organMotion":"cellular_flow","defaultPose":"celebrating","defaultProp":"books_stack","defaultTheme":"cream_sketch","domain":"physics","short3Domain":"physics","hub":"Skill Stacking Explained: How Being Top 25% at 3 Skills Makes You Top 1%","short1Title":"You Do Not Need to Be #1 in the World to Get Rich","short1HookKicker":"FORGET BEING #1","short1HookHighlight":"STACK 3 SKILLS","short2Title":"The 3 High-Income Skills Every Creator Needs Now","short2HookKicker":"3 SKILLS THAT","short2HookHighlight":"MULTIPLY INCOME","short3Title":"The 20-Hour Rule: Learn Any New Skill Surprisingly Fast","short3HookKicker":"JUST 20 HOURS","short3HookHighlight":"TO LEARN ANYTHING","viralShort":"Why 20 Focused Hours of Deliberate Practice Beats 10,000 Hours of Random Guessing","stockQueries":["skill stacking","20 hour rule","high income skills","career growth"],"anatomyVisualFocus":"Celebrating stickman beside three stacked colorful skill blocks launching a green arrow straight to a gold trophy"},{"id":"s2-e08","season":2,"episode":8,"seasonName":"Money & Systems","badge":"S2·E08 · 30-DAY DISCIPLINE","subject":"How to Rebuild Unstoppable Discipline in 30 Days","organMotion":"heartbeat","defaultPose":"celebrating","defaultProp":"trophy","defaultTheme":"dark_chalkboard","domain":"human-biology","short3Domain":"human-biology","hub":"The 30-Day Discipline Reset: How to Stop Starting Over Every Monday","short1Title":"Why Motivation Dies Every Wednesday Morning","short1HookKicker":"MOTIVATION DIES","short1HookHighlight":"DISCIPLINE STAYS","short2Title":"Keep One Tiny Promise to Yourself Every Day","short2HookKicker":"ONE DAILY PROMISE","short2HookHighlight":"BUILDS SELF-TRUST","short3Title":"How to Disappear for 30 Days and Shock Everyone","short3HookKicker":"30 DAYS OF","short3HookHighlight":"SILENT FOCUS","viralShort":"The Self-Trust Formula: Why Keeping One Small Daily Promise Rebuilds Total Confidence","stockQueries":["discipline reset","self trust","30 day challenge","unstoppable habits"],"anatomyVisualFocus":"Stickman climbing from day 1 to day 30 beside a glowing golden trophy and bold rising progress bars"}];

const VOICE_LONG = (process.env.SCIENCE_VOICE_LONG || 'en-GB-RyanNeural').trim();
const VOICE_SHORT = (process.env.SCIENCE_VOICE_SHORT || 'en-US-AndrewMultilingualNeural').trim();
const AMBIENT_BED_DB = Number(process.env.AMBIENT_BED_DB || '-26');
const AI_DISCLOSURE = (process.env.AI_DISCLOSURE || 'true').trim().toLowerCase() !== 'false';
const AUTO_THUMBNAIL = (process.env.AUTO_THUMBNAIL || 'true').trim().toLowerCase() !== 'false';
const VISIBILITY = (process.env.UPLOAD_VISIBILITY || 'public').trim();

// Current active 2026 Gemini models only (zero deprecated/retired models)
const GEMINI_TEXT_MODELS = [
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-3.1-flash-lite',
];

const VALID_POSES = [
  'explaining',
  'pointing',
  'thinking',
  'walking',
  'running',
  'shocked',
  'stressed',
  'celebrating',
  'facepalm',
  'sitting_phone',
  'versus_split',
];

const VALID_EMOTIONS = [
  'neutral',
  'happy',
  'curious',
  'shocked',
  'stressed',
  'angry',
  'smug',
  'mindblown',
];

const VALID_PROPS = [
  'lightbulb',
  'money_chart',
  'crash_chart',
  'brain_gears',
  'clock',
  'phone_scroll',
  'versus_check_x',
  'battery_drain',
  'trophy',
  'books_stack',
  'heart_pulse',
  'warning_sign',
];

const VALID_THEMES = ['dark_chalkboard', 'warm_whiteboard', 'cream_sketch'];

const STICKMAN_SEO_TAGS = [
  'stickman animation',
  'stickman explained',
  'psychology facts',
  'self improvement',
  'human psychology',
  'dopamine detox',
  'productivity hacks',
  'money mindset',
  'brain hacks',
  'whiteboard animation',
  'habits explained',
  'mental models',
  'animated explainer',
];

const STICKMAN_DIRECTOR_INSTRUCTION = `You are a viral Faceless Stickman YouTube Director and Behavioral Psychology Scriptwriter targeting Tier-1 USA and UK audiences (inspired by top animated stickman explainer channels like Paint Explainer, Whiteboard Psychology, and viral Stickman Shorts).

Your job is to output STRICT JSON plans for daily automated Stickman video production (1 Long 16:9 Explainer + 3 Unique 9:16 Shorts) that maximize Average View Duration (AVD), curiosity, and clarity.

CRITICAL DIRECTION RULES:
1. DYNAMIC STORY-DRIVEN BEATS (8 to 11 beats per Short, ~3.2-4.4 seconds per beat = 34-46 seconds total):
   - Every beat MUST contain ONE crisp, conversational spoken sentence (9-17 words) with punchy psychology/money/habit insight.
   - NEVER repeat a sentence or filler line. Zero greetings ("Hey guys", "Welcome back"). Zero bracketed stage directions inside narration.
2. EXACT 1:1 STICKMAN CHOREOGRAPHY PER SPOKEN LINE:
   For EVERY spoken line, choose the exact matching visual fields from these strict enums:
   - pose: one of [explaining, pointing, thinking, walking, running, shocked, stressed, celebrating, facepalm, sitting_phone, versus_split]
   - emotion: one of [neutral, happy, curious, shocked, stressed, angry, smug, mindblown]
   - prop: one of [lightbulb, money_chart, crash_chart, brain_gears, clock, phone_scroll, versus_check_x, battery_drain, trophy, books_stack, heart_pulse, warning_sign]
   - theme: one of [dark_chalkboard, warm_whiteboard, cream_sketch] (vary naturally or keep bold dark_chalkboard / warm_whiteboard contrast!)
   - callout_text: 2 to 4 bold UPPERCASE whiteboard words that reinforce THIS exact spoken sentence (e.g., "DOPAMINE TRAP", "2-MINUTE RULE", "99% VS 1%").
   - sfx_cue: one of [pop, ding, whoosh, scribble, buzzer, tick, impact] matched to the beat's emotional punch.
3. LONG-FORM 16:9 (8-10 mins): Structure into 6 escalating chapters with open-loop transitions so viewers watch through mid-roll ads.
4. SHORTS HOOKS: Crisp curiosity-gap title (<50 chars). Punchy uppercase 'hook_kicker' (2-4 words) + 'hook_highlight' (1-3 words).
5. Output valid JSON ONLY.`;

function getEstDateString() {
  const now = new Date(Date.now() - 5 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

function cleanNarrationLine(text) {
  return String(text || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/^(?:narrator|stickman|host|speaker|voiceover|doctor)\s*:\s*/i, '')
    .replace(/^read in a calm[^:]*:\s*/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeChoice(val, allowed, fallback) {
  const clean = String(val || '').trim().toLowerCase();
  return allowed.includes(clean) ? clean : fallback;
}

function dedupeAndCleanScenes(scenes, defaults) {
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
      pose: normalizeChoice(sc.pose, VALID_POSES, defaults?.pose || VALID_POSES[i % VALID_POSES.length]),
      emotion: normalizeChoice(sc.emotion, VALID_EMOTIONS, defaults?.emotion || 'curious'),
      prop: normalizeChoice(sc.prop, VALID_PROPS, defaults?.prop || VALID_PROPS[i % VALID_PROPS.length]),
      theme: normalizeChoice(sc.theme, VALID_THEMES, defaults?.theme || (i % 3 === 1 ? 'warm_whiteboard' : 'dark_chalkboard')),
      callout_text: String(sc.callout_text || sc.on_screen_label || '').trim().toUpperCase().slice(0, 28),
      sfx_cue: String(sc.sfx_cue || 'pop').trim(),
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
      parsed.pack_version === 11 &&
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
  const statics = ['render-plan.json', 'output_stickman.mp4', 'thumbnail.jpg', RENDERER_FILE];
  for (const f of statics) {
    try {
      if (fs.existsSync(f)) fs.unlinkSync(f);
    } catch {}
  }
  try {
    if (fs.existsSync('_stick_work')) fs.rmSync('_stick_work', { recursive: true, force: true });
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
 * 100% Episode-Accurate Animated Stickman Fallback Pack (v11.0):
 * Every single beat has distinct Stickman poses, emotions, animated props, and whiteboard callouts.
 */
function buildFallbackDailyPack(todayDate, ep) {
  const baseTheme = ep.defaultTheme || 'dark_chalkboard';
  const altTheme = baseTheme === 'dark_chalkboard' ? 'warm_whiteboard' : 'dark_chalkboard';
  const mainProp = ep.defaultProp || 'brain_gears';
  const mainPose = ep.defaultPose || 'explaining';

  const makeScenes = (title, kicker, highlight, focusProp, focusPose) => {
    const rows = [
      [
        `Most people have no idea why ${title.replace(/^why\s+/i, '').toLowerCase()} happens automatically every single day.`,
        focusPose,
        'shocked',
        focusProp,
        baseTheme,
        `${kicker.slice(0, 22)}`,
        'impact',
      ],
      [
        'You tell yourself today will be completely different, yet within ten minutes your brain slips back into autopilot.',
        'sitting_phone',
        'stressed',
        'phone_scroll',
        baseTheme,
        'BRAIN ON AUTOPILOT',
        'buzzer',
      ],
      [
        'Here is the hidden psychology trap running quietly behind the scenes right now.',
        'pointing',
        'curious',
        'brain_gears',
        altTheme,
        'THE HIDDEN TRAP',
        'scribble',
      ],
      [
        'Your brain is wired to avoid discomfort first and chase instant effortless rewards second.',
        'thinking',
        'curious',
        'battery_drain',
        baseTheme,
        'EASY REWARD LOOP',
        'pop',
      ],
      [
        'Every time you give in to that quick distraction, your motivation baseline drops even lower.',
        'facepalm',
        'stressed',
        'crash_chart',
        baseTheme,
        'MOTIVATION CRASH',
        'buzzer',
      ],
      [
        'Now compare what ninety-nine percent of people do versus the tiny top one percent.',
        'versus_split',
        'smug',
        'versus_check_x',
        altTheme,
        '99% VS TOP 1%',
        'whoosh',
      ],
      [
        'Instead of waiting to feel inspired, top performers shrink the first step until it takes under two minutes.',
        'pointing',
        'happy',
        'clock',
        baseTheme,
        'THE 2-MINUTE START',
        'tick',
      ],
      [
        'Once you cross that tiny threshold, momentum flips on like a switch and focus compounds automatically.',
        'walking',
        'mindblown',
        'lightbulb',
        altTheme,
        'MOMENTUM SWITCH',
        'ding',
      ],
      [
        'Do that consistently for thirty days and small boring actions explode into unstoppable results.',
        'celebrating',
        'happy',
        'money_chart',
        baseTheme,
        '30-DAY COMPOUND',
        'ding',
      ],
      [
        `Remember this simple shift tomorrow morning because ${highlight.toLowerCase()} starts with one small decision.`,
        'pointing',
        'smug',
        'trophy',
        baseTheme,
        highlight.slice(0, 22),
        'pop',
      ],
    ];

    return rows.map(([narration, pose, emotion, prop, theme, callout_text, sfx_cue], idx) => ({
      scene_id: idx + 1,
      duration_seconds: 3.6,
      narration,
      pose,
      emotion,
      prop,
      theme,
      callout_text,
      sfx_cue,
    }));
  };

  const s1Scenes = makeScenes(ep.short1Title, ep.short1HookKicker, ep.short1HookHighlight, mainProp, mainPose);
  const s2Scenes = makeScenes(ep.short2Title, ep.short2HookKicker, ep.short2HookHighlight, 'lightbulb', 'pointing');
  const s3Scenes = makeScenes(ep.short3Title, ep.short3HookKicker, ep.short3HookHighlight, 'versus_check_x', 'versus_split');

  return {
    pack_version: 11,
    daily_date: todayDate,
    series_id: ep.id,
    series_season: ep.season,
    series_episode: ep.episode,
    series_badge: ep.badge,
    default_pose: mainPose,
    default_prop: mainProp,
    default_theme: baseTheme,
    main_hub_topic: ep.hub,
    independent_viral_topic: ep.viralShort,
    monetization_checklist: {
      scientific_accuracy_verified: true,
      requires_ai_disclosure_checkbox: true,
      unique_educational_angle: `${ep.badge} — Original 30fps animated Stickman explainer breaking down ${ep.hub}.`,
    },
    long_video_outline_16x9: {
      title: ep.hub.slice(0, 68),
      estimated_duration_minutes: 9.0,
      chapters: [
        { chapter_number: 1, chapter_title: `The Invisible Loop Behind ${ep.subject}`, key_points: ['Why smart people fall into the exact same daily trap', 'How subconscious brain triggers run on autopilot', 'The real cost measured across one year'], open_loop_transition: 'Yet willpower is not the real reason people fail—something far sneakier happens inside your head.' },
        { chapter_number: 2, chapter_title: 'Inside the Brain: Why Your Habits Fight You', key_points: ['Instant gratification vs long-term reward math', 'How stress drains your decision battery', 'Why motivation always disappears by day three'], open_loop_transition: 'Now watch what happens when we compare the average approach against top performers side by side.' },
        { chapter_number: 3, chapter_title: '99% vs Top 1%: The Visual Breakdown', key_points: ['Goals vs repeatable daily systems', 'Environment design that removes friction', 'Why tiny boring wins outlast huge bursts'], open_loop_transition: 'Once you spot this pattern, one two-minute shift flips the entire game in your favor.' },
        { chapter_number: 4, chapter_title: 'The 2-Minute Rewire Method', key_points: ['Shrink the starting friction down to zero', 'Use visual cues and timed focus blocks', 'Track momentum without burning out'], open_loop_transition: 'Wait until you see the hidden trap that still catches almost everyone in week two.' },
        { chapter_number: 5, chapter_title: '3 Common Mistakes That Reset Progress', key_points: ['All-or-nothing perfectionism', 'Passive scrolling disguised as rest', 'Trying to change five habits at once'], open_loop_transition: 'Avoid those three mistakes and your next thirty days look completely unrecognizable.' },
        { chapter_number: 6, chapter_title: 'Your 30-Day Stickman Action Blueprint', key_points: ['One promise per day to rebuild self-trust', 'Weekly five-minute course corrections', 'How tiny 1% gains compound into massive results'], open_loop_transition: 'Start with just two minutes today and watch how fast your identity catches up.' },
      ],
    },
    shorts_9x16: [
      {
        short_number: 1,
        type: 'spinoff_linked_to_long',
        title: ep.short1Title,
        hook_kicker: ep.short1HookKicker,
        hook_highlight: ep.short1HookHighlight,
        scenes: s1Scenes,
      },
      {
        short_number: 2,
        type: 'spinoff_linked_to_long',
        title: ep.short2Title,
        hook_kicker: ep.short2HookKicker,
        hook_highlight: ep.short2HookHighlight,
        scenes: s2Scenes,
      },
      {
        short_number: 3,
        type: 'independent_viral',
        title: ep.short3Title,
        hook_kicker: ep.short3HookKicker,
        hook_highlight: ep.short3HookHighlight,
        scenes: s3Scenes,
      },
    ],
  };
}

async function generateDailyMasterPackWithGemini(ai, todayDate, ep) {
  const fallback = buildFallbackDailyPack(todayDate, ep);
  if (!ai) {
    console.warn('[Step 1] GEMINI_API_KEY missing -> using episode-accurate Stickman v11 fallback pack.');
    return fallback;
  }

  const userPrompt = `Direct today's Viral Stickman Explainer Episode Pack (${todayDate}):
- Series Episode: ${ep.badge} (Season ${ep.season}: ${ep.seasonName} — Subject: ${ep.subject})
- Visual Style Anchor: ${ep.anatomyVisualFocus}
- Main Hub 16:9 Explainer Topic (8-10 min): "${ep.hub}"
- Short #1 (Spinoff Hook): "${ep.short1Title}" (Kicker: "${ep.short1HookKicker}", Highlight: "${ep.short1HookHighlight}")
- Short #2 (Deep Fact): "${ep.short2Title}" (Kicker: "${ep.short2HookKicker}", Highlight: "${ep.short2HookHighlight}")
- Short #3 (Independent Viral): "${ep.viralShort}" (Kicker: "${ep.short3HookKicker}", Highlight: "${ep.short3HookHighlight}")

Produce 9 to 11 punchy spoken beats per Short where EVERY beat chooses the exact matching stickman pose, emotion, animated prop, studio theme, 2-4 word callout_text, and sfx_cue! Make every Short completely unique and gripping from Word 1.`;

  for (const model of GEMINI_TEXT_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: userPrompt,
        config: {
          systemInstruction: STICKMAN_DIRECTOR_INSTRUCTION,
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
                  estimated_duration_minutes: { type: Type.NUMBER },
                  chapters: {
                    type: Type.ARRAY,
                    items: {
                      type: Type.OBJECT,
                      properties: {
                        chapter_number: { type: Type.INTEGER },
                        chapter_title: { type: Type.STRING },
                        key_points: { type: Type.ARRAY, items: { type: Type.STRING } },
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
                    scenes: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          scene_id: { type: Type.INTEGER },
                          duration_seconds: { type: Type.NUMBER },
                          narration: { type: Type.STRING },
                          pose: { type: Type.STRING },
                          emotion: { type: Type.STRING },
                          prop: { type: Type.STRING },
                          theme: { type: Type.STRING },
                          callout_text: { type: Type.STRING },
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
          parsed.pack_version = 11;
          parsed.daily_date = todayDate;
          parsed.series_id = ep.id;
          parsed.series_season = ep.season;
          parsed.series_episode = ep.episode;
          parsed.series_badge = ep.badge;
          parsed.default_pose = ep.defaultPose || 'explaining';
          parsed.default_prop = ep.defaultProp || 'lightbulb';
          parsed.default_theme = ep.defaultTheme || 'dark_chalkboard';
          console.log(`[Step 1] Gemini (${model}) directed Stickman Pack (${ep.badge}): "${parsed.long_video_outline_16x9.title}"`);
          return parsed;
        }
      }
    } catch (err) {
      console.warn(`[Step 1] Gemini ${model} skipped:`, String(err?.message || err).slice(0, 120));
    }
  }
  return fallback;
}

async function expandChapterWithGemini(ai, dailyPack, chapter) {
  const defaultPose = dailyPack.default_pose || 'explaining';
  const defaultProp = dailyPack.default_prop || 'brain_gears';
  const defaultTheme = dailyPack.default_theme || 'dark_chalkboard';

  const makeFallbackChapter = () => {
    const pts = chapter.key_points || ['Understanding the mental model', 'Practical daily shift', 'Real-world compounding impact'];
    const poses = ['pointing', 'thinking', 'explaining', 'versus_split', 'walking', 'celebrating', 'shocked', 'pointing', 'explaining', 'thinking', 'walking', 'celebrating'];
    const props = ['brain_gears', 'clock', 'phone_scroll', 'versus_check_x', 'battery_drain', 'lightbulb', 'crash_chart', 'money_chart', 'books_stack', 'heart_pulse', 'warning_sign', 'trophy'];
    const emotions = ['curious', 'neutral', 'stressed', 'smug', 'curious', 'mindblown', 'shocked', 'happy', 'neutral', 'curious', 'happy', 'smug'];

    const lines = [
      `Welcome to chapter ${chapter.chapter_number}: ${chapter.chapter_title}.`,
      `At first glance, ${(pts[0] || chapter.chapter_title).toLowerCase()} looks completely harmless in daily life.`,
      'Most people repeat this exact mental habit every morning without noticing how much focus it steals.',
      'Picture your brain like a smartphone battery that starts each morning at one hundred percent.',
      `Whenever ${(pts[1] || 'distraction hits').toLowerCase()}, your brain burns willpower twice as fast as normal.`,
      'Compare two stickmen on screen right now: ninety-nine percent fight themselves using raw willpower.',
      'The top one percent redesign their environment so the right habit becomes the easiest default choice.',
      `That is why ${(pts[2] || 'small consistent systems').toLowerCase()} outperform giant bursts of weekend motivation.`,
      'Shrink the first action down until it feels almost too easy to skip even on your worst day.',
      'Every time you follow through on a tiny promise, your brain builds undeniable self-trust.',
      'Stack that simple win for thirty straight days and your daily baseline shifts permanently upward.',
      chapter.open_loop_transition || 'Now let us uncover the next hidden layer of this psychological system.',
    ];

    return lines.map((narration, idx) => ({
      scene_id: idx + 1,
      duration_seconds: 6.2,
      narration,
      pose: poses[idx % poses.length],
      emotion: emotions[idx % emotions.length],
      prop: props[idx % props.length],
      theme: idx % 3 === 1 ? 'warm_whiteboard' : defaultTheme,
      callout_text: idx === 0 ? chapter.chapter_title.slice(0, 24).toUpperCase() : `KEY INSIGHT #${idx}`,
      sfx_cue: idx % 3 === 0 ? 'scribble' : idx % 2 === 0 ? 'pop' : 'ding',
    }));
  };

  if (!ai) return makeFallbackChapter();

  const prompt = `Expand Chapter ${chapter.chapter_number} ("${chapter.chapter_title}") of the 16:9 Stickman Explainer "${dailyPack.long_video_outline_16x9.title}" into 12 to 14 engaging animated Stickman beats (~220-260 words total).
Key points to cover: ${(chapter.key_points || []).join(' | ')}
End smoothly with this Open Loop transition: "${chapter.open_loop_transition}"
For EVERY beat choose exact: narration, pose, emotion, prop, theme, callout_text (2-4 uppercase words), sfx_cue. Zero repeated sentences.`;

  for (const model of GEMINI_TEXT_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: STICKMAN_DIRECTOR_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    scene_id: { type: Type.INTEGER },
                    duration_seconds: { type: Type.NUMBER },
                    narration: { type: Type.STRING },
                    pose: { type: Type.STRING },
                    emotion: { type: Type.STRING },
                    prop: { type: Type.STRING },
                    theme: { type: Type.STRING },
                    callout_text: { type: Type.STRING },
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
          console.log(`[Step 2] Chapter ${chapter.chapter_number} expanded via ${model} (${parsed.scenes.length} Stickman beats)`);
          return parsed.scenes;
        }
      }
    } catch (err) {
      console.warn(`[Step 2] Chapter ${chapter.chapter_number} ${model} skipped:`, String(err?.message || err).slice(0, 100));
    }
  }
  return makeFallbackChapter();
}

/**
 * OPTIONAL PRIORITY #0 — GOOGLE FLOW BRIDGE (v11.0):
 * If you drop custom Google Flow Veo 3 Stickman MP4 clips in 'flow_clips/<slot>/',
 * agent.mjs auto-splits & trims them cleanly. When empty (default), the 30fps Python Stickman Engine runs!
 */
function naturalSortFilenames(names) {
  return [...names].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
}

function loadGoogleFlowDrop(slot) {
  const candidateDirs = [path.join('flow_clips', slot)];
  if (slot === 'short_1') candidateDirs.push('flow_clips');

  for (const dir of candidateDirs) {
    if (!fs.existsSync(dir)) continue;
    let entries = [];
    try {
      entries = fs.readdirSync(dir);
    } catch {
      continue;
    }
    const videoNames = naturalSortFilenames(
      entries.filter((name) => {
        if (!/\.(mp4|mov|webm)$/i.test(name)) return false;
        const full = path.join(dir, name);
        try {
          return fs.statSync(full).isFile() && fs.statSync(full).size > 25000;
        } catch {
          return false;
        }
      })
    );
    if (videoNames.length === 0) continue;

    const videoFiles = videoNames.map((n) => path.join(dir, n));
    const consumedRepoPaths = videoNames.map((n) => path.posix.join(dir.replace(/\\/g, '/'), n));

    let scriptData = null;
    const scriptFile = path.join(dir, 'flow_script.json');
    if (fs.existsSync(scriptFile)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(scriptFile, 'utf8'));
        if (parsed && Array.isArray(parsed.scenes) && parsed.scenes.length > 0) {
          scriptData = parsed;
          consumedRepoPaths.push(path.posix.join(dir.replace(/\\/g, '/'), 'flow_script.json'));
        }
      } catch (err) {
        console.warn('[Google Flow Bridge] Could not parse flow_script.json:', String(err?.message || err).slice(0, 100));
      }
    }

    return {
      folder: dir.replace(/\\/g, '/'),
      videoFiles,
      scriptData,
      consumedRepoPaths,
    };
  }
  return null;
}

function attachGoogleFlowClipsToScenes(scenes, flowDrop) {
  const clips = flowDrop.videoFiles;
  const total = scenes.length;
  const linesPerClip = clips.length >= total ? 1 : Math.max(1, Math.ceil(total / clips.length));
  for (let i = 0; i < total; i += 1) {
    const clipIdx = Math.min(clips.length - 1, Math.floor(i / linesPerClip));
    const subIdx = i % linesPerClip;
    scenes[i].media_video = clips[clipIdx];
    scenes[i].video_provider = 'google-flow';
    scenes[i].media_start_sec = linesPerClip > 1 ? Number((subIdx * 3.85).toFixed(2)) : 0;
  }
  console.log(`[Google Flow Bridge v11.0] Loaded ${clips.length} Google Flow Stickman MP4 clips from ${flowDrop.folder}/ across ${total} beats!`);
}

async function uploadToYouTube(videoPath, thumbPath, meta) {
  const oauth2 = new google.auth.OAuth2(
    process.env.YOUTUBE_CLIENT_ID,
    process.env.YOUTUBE_CLIENT_SECRET
  );
  oauth2.setCredentials({ refresh_token: process.env.YOUTUBE_REFRESH_TOKEN });
  const youtube = google.youtube({ version: 'v3', auth: oauth2 });

  const cleanTitle = String(meta.title || 'StickMind Lab Explained').slice(0, 96);
  const baseBody = {
    snippet: {
      title: cleanTitle,
      description: meta.description,
      tags: STICKMAN_SEO_TAGS,
      categoryId: '27', // Education (High Tier-1 USA/UK RPM for Psychology & Self-Improvement!)
      defaultLanguage: 'en',
      defaultAudioLanguage: 'en',
    },
    status: {
      privacyStatus: VISIBILITY,
      selfDeclaredMadeForKids: false,
      ...(AI_DISCLOSURE ? { containsSyntheticMedia: true } : {}),
    },
  };

  console.log(`[YouTube] Uploading ${meta.isShort ? '9:16 Stickman Short' : '16:9 Stickman Explainer'}: "${cleanTitle}"...`);

  let res;
  try {
    res = await youtube.videos.insert({
      part: ['snippet', 'status'],
      requestBody: baseBody,
      media: { body: fs.createReadStream(videoPath) },
    });
  } catch (err) {
    if (AI_DISCLOSURE && String(err?.message || '').toLowerCase().includes('synthetic')) {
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
      console.log('[YouTube] Uploaded custom 1280x720 Stickman HD thumbnail!');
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
  try {
    if (fs.existsSync('.flow_consumed.json')) fs.unlinkSync('.flow_consumed.json');
  } catch {}

  const history = loadHistory();
  const slot = resolveSlot(history);
  const todayDate = getEstDateString();

  const episodeIdx = Math.floor((history.runCount || 0) / 4) % SERIES_EPISODES.length;
  const activeEpisode = SERIES_EPISODES[episodeIdx];

  console.log(`=== StickMind Lab 30FPS Stickman Engine v11.0 | ${activeEpisode.badge} | Date: ${todayDate} | Slot: ${slot.toUpperCase()} ===`);

  const ai = process.env.GEMINI_API_KEY
    ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
    : null;

  const flowDrop = loadGoogleFlowDrop(slot);

  try {
    let dailyPack = loadDailyPack(todayDate);
    if (!dailyPack) {
      dailyPack = await generateDailyMasterPackWithGemini(ai, todayDate, activeEpisode);
      saveDailyPack(dailyPack);
    } else {
      console.log(`[Step 1] Loaded existing Stickman Pack (${dailyPack.series_badge || activeEpisode.badge}): "${dailyPack.long_video_outline_16x9.title}"`);
    }

    const isLong = slot === 'long';
    const seed = 110000 + history.runCount * 137;
    const defaults = {
      pose: activeEpisode.defaultPose || 'explaining',
      prop: activeEpisode.defaultProp || 'lightbulb',
      theme: activeEpisode.defaultTheme || 'dark_chalkboard',
    };

    let renderPlan;
    let uploadMeta;

    if (isLong) {
      let cleanAllScenes;
      let longTitle = dailyPack.long_video_outline_16x9.title;
      let seriesBadge = dailyPack.series_badge || activeEpisode.badge;
      let chBlock = '';

      if (flowDrop?.scriptData?.scenes?.length) {
        cleanAllScenes = dedupeAndCleanScenes(flowDrop.scriptData.scenes.map((sc) => ({ ...sc })), defaults);
        longTitle = flowDrop.scriptData.title || longTitle;
        seriesBadge = flowDrop.scriptData.series_badge || seriesBadge;
        chBlock = `0:00 ${longTitle}`;
      } else {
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
            estCursorSec += Number(sc.duration_seconds || 6.2);
          });
        }
        cleanAllScenes = dedupeAndCleanScenes(allScenes, defaults);
        chBlock = chapterTimestamps.join('\n');
      }

      if (flowDrop) {
        attachGoogleFlowClipsToScenes(cleanAllScenes, flowDrop);
      }

      renderPlan = {
        format: 'long',
        title: longTitle,
        series_badge: seriesBadge,
        voice: VOICE_LONG,
        ambientDb: AMBIENT_BED_DB,
        seed,
        scenes: cleanAllScenes,
      };

      uploadMeta = {
        isShort: false,
        title: longTitle,
        description: `🧠 STICKMIND LAB SERIES: ${seriesBadge} (Season ${dailyPack.series_season || activeEpisode.season}: ${activeEpisode.seasonName})\n\n${dailyPack.monetization_checklist.unique_educational_angle}\n\n⏱️ Chapters:\n${chBlock}\n\n✏️ Subscribe to StickMind Lab for daily animated stickman psychology, habits, focus & money mindset breakdowns!\n\n#stickman #psychology #selfimprovement #habits #mindset #explained`,
      };
    } else {
      const shortIdx = slot === 'short_1' ? 0 : slot === 'short_2' ? 1 : 2;
      const shortData = dailyPack.shorts_9x16[shortIdx] || dailyPack.shorts_9x16[0];
      const useFlowScript = Boolean(flowDrop?.scriptData?.scenes?.length);
      const rawScenes = useFlowScript ? flowDrop.scriptData.scenes : shortData.scenes || [];
      const scenes = dedupeAndCleanScenes(rawScenes.map((sc) => ({ ...sc })), defaults);
      const shortTitle = (useFlowScript ? flowDrop.scriptData.title : shortData.title) || activeEpisode.short1Title;
      const seriesBadge = (useFlowScript ? flowDrop.scriptData.series_badge : dailyPack.series_badge) || activeEpisode.badge;

      if (scenes.length > 0) {
        scenes[0].hook_kicker = (useFlowScript ? flowDrop.scriptData.hook_kicker : shortData.hook_kicker) || activeEpisode.short1HookKicker;
        scenes[0].hook_highlight = (useFlowScript ? flowDrop.scriptData.hook_highlight : shortData.hook_highlight) || activeEpisode.short1HookHighlight;
      }

      if (flowDrop) {
        attachGoogleFlowClipsToScenes(scenes, flowDrop);
      }

      renderPlan = {
        format: 'short',
        title: shortTitle,
        series_badge: seriesBadge,
        voice: VOICE_SHORT,
        ambientDb: -29,
        seed,
        scenes,
      };

      const hubLink =
        shortData.type === 'spinoff_linked_to_long' && dailyPack.longVideoId
          ? `\n\n🎬 Watch the Full 16:9 Stickman Breakdown: https://www.youtube.com/watch?v=${dailyPack.longVideoId}`
          : shortData.type === 'spinoff_linked_to_long'
            ? `\n\n🎬 Full 16:9 Stickman Explainer "${dailyPack.long_video_outline_16x9.title}" premiering today at 2:00 PM EST!`
            : '';

      uploadMeta = {
        isShort: true,
        title: `${shortTitle} #Shorts`.slice(0, 96),
        description: `🧠 ${seriesBadge} | ${scenes.map((s) => s.narration).join(' ').slice(0, 240)}...${hubLink}\n\n✏️ Original 30fps Stickman Animation by StickMind Lab — Psychology, Habits & Money Explained Simply.\n\n#Shorts #stickman #psychology #mindset #habits #selfimprovement`,
      };
    }

    fs.writeFileSync(RENDERER_FILE, STICKMAN_RENDER_PY, 'utf8');
    fs.writeFileSync('render-plan.json', JSON.stringify(renderPlan, null, 2), 'utf8');

    const pyArgs = [RENDERER_FILE, '--plan', 'render-plan.json', '--out', 'output_stickman.mp4'];
    if (isLong && AUTO_THUMBNAIL) {
      pyArgs.push('--thumb', 'thumbnail.jpg');
    }

    execFileSync('python3', pyArgs, { stdio: 'inherit' });

    if (!fs.existsSync('output_stickman.mp4')) {
      throw new Error('Stickman renderer did not produce output_stickman.mp4.');
    }

    const uploadedId = await uploadToYouTube('output_stickman.mp4', 'thumbnail.jpg', uploadMeta);

    if (isLong && uploadedId) {
      dailyPack.longVideoId = uploadedId;
      saveDailyPack(dailyPack);
    }

    if (flowDrop?.consumedRepoPaths?.length) {
      fs.writeFileSync('.flow_consumed.json', JSON.stringify(flowDrop.consumedRepoPaths, null, 2));
    }

    history.runCount = (history.runCount || 0) + 1;
    history.uploadedKeys.push(`stick-${todayDate}-${slot}-${uploadedId || Date.now()}`);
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
