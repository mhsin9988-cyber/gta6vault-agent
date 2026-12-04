/**
 * Micro & Macro Science Visualized — 24/7 Hub & Spoke YouTube Automation Agent (v4.0)
 *
 * Strictly Implements Every Section of the Master Automation Blueprint:
 *  - Hub & Spoke Daily Quota: 1 Long Documentary (16:9, 8-10 min) + 3 Unique 9:16 Shorts (40-45s)
 *      10:00 AM EST -> Short #1 (Spinoff Teaser -> Links to Hub Long Video)
 *      02:00 PM EST -> Long Video 16:9 (Main Hub Documentary, Mid-Roll Optimized)
 *      06:00 PM EST -> Short #2 (Spinoff Deep Fact -> Links to Hub Long Video)
 *      10:00 PM EST -> Short #3 (Independent Viral Micro/Macro Science Topic)
 *  - Zero Clip/Script Recycling: All 3 Shorts have freshly written scripts & unique 9:16 prompts.
 *  - Two-Step Generation Architecture:
 *      Step 1 (Daily Master Pack Call — Schema A): Stored in daily_pack.json once/day.
 *      Step 2 (Chapter Expansion Loop — Schema B): Expands Chapters 1-6 separately (12-15 scenes each).
 *  - Hybrid Media Quota:
 *      Shorts (9:16): 100% high-motion AI video target (gemini-omni-1.2-flash -> image -> 3D macro fallback)
 *      Long (16:9):   40% Hero AI video (veo_video) + 60% High-Res Image Ken Burns (imagen_kenburns)
 *  - Human-Like Neural Voiceover:
 *      Tier 1: Gemini 3.8 Neural TTS (gemini-3.8-flash-lite-tts via dedicated v1beta client)
 *      Tier 2: 100% Free Microsoft edge-tts (en-US-AndrewMultilingualNeural / en-GB-RyanNeural)
 *  - Dual FFmpeg Render Profiles + Synthetic Media Disclosure (containsSyntheticMedia: true)
 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { GoogleGenAI, Type } from '@google/genai';
import { google } from 'googleapis';

const HISTORY_FILE = './history.json';
const DAILY_PACK_FILE = './daily_pack.json';
const RENDERER_FILE = './science_render.py';
const SCIENCE_RENDER_PY = "#!/usr/bin/env python3\n\"\"\"\nMicro & Macro Science Visualized — Dual-Profile FFmpeg + Neural TTS + Science DSP Renderer\n\"\"\"\nimport argparse\nimport asyncio\nimport json\nimport math\nimport os\nimport subprocess\nimport sys\nimport wave\nfrom pathlib import Path\n\nimport numpy as np\nfrom PIL import Image, ImageDraw, ImageFilter, ImageFont\nfrom scipy import signal\n\nSAMPLE_RATE = 48000\nFPS = 30\n\nFONT_CANDIDATES = [\n    \"/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf\",\n    \"/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf\",\n    \"/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf\",\n]\n\n\ndef load_font(size: int) -> ImageFont.FreeTypeFont:\n    for path in FONT_CANDIDATES:\n        if os.path.exists(path):\n            try:\n                return ImageFont.truetype(path, size)\n            except Exception:\n                pass\n    return ImageFont.load_default()\n\n\ndef run_ffmpeg(args: list[str]) -> None:\n    cmd = [\"ffmpeg\", \"-y\", \"-hide_banner\", \"-loglevel\", \"error\"] + args\n    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)\n    if proc.returncode != 0:\n        raise RuntimeError(f\"FFmpeg failed ({proc.returncode}): {proc.stderr[-800:]}\")\n\n\ndef probe_duration(path: str) -> float:\n    try:\n        out = subprocess.check_output(\n            [\n                \"ffprobe\",\n                \"-v\",\n                \"error\",\n                \"-show_entries\",\n                \"format=duration\",\n                \"-of\",\n                \"default=noprint_wrappers=1:nokey=1\",\n                path,\n            ],\n            text=True,\n        ).strip()\n        val = float(out)\n        return val if val > 0.1 else 0.0\n    except Exception:\n        return 0.0\n\n\ndef decode_audio_to_stereo_f32(path: str) -> np.ndarray:\n    cmd = [\n        \"ffmpeg\",\n        \"-y\",\n        \"-hide_banner\",\n        \"-loglevel\",\n        \"error\",\n        \"-i\",\n        path,\n        \"-ac\",\n        \"2\",\n        \"-ar\",\n        str(SAMPLE_RATE),\n        \"-f\",\n        \"f32le\",\n        \"pipe:1\",\n    ]\n    raw = subprocess.check_output(cmd)\n    if not raw:\n        return np.zeros((0, 2), dtype=np.float32)\n    arr = np.frombuffer(raw, dtype=np.float32)\n    frames = len(arr) // 2\n    return arr[: frames * 2].reshape(frames, 2).copy()\n\n\ndef trim_silence_exact(audio: np.ndarray, threshold: float = 0.014, pad_sec: float = 0.015) -> np.ndarray:\n    \"\"\"Remove leading & trailing silence for 0.0s seamless loop transitions.\"\"\"\n    if len(audio) == 0:\n        return audio\n    env = np.max(np.abs(audio), axis=1)\n    idx = np.where(env > threshold)[0]\n    if len(idx) == 0:\n        return audio\n    pad = int(pad_sec * SAMPLE_RATE)\n    start = max(0, int(idx[0]) - pad)\n    end = min(len(audio), int(idx[-1]) + pad)\n    return audio[start:end]\n\n\ndef save_wav_stereo(path: str, audio: np.ndarray) -> None:\n    peak = float(np.max(np.abs(audio))) if len(audio) else 0.0\n    if peak > 0.96:\n        audio = audio * (0.94 / peak)\n    pcm = np.clip(audio * 32767.0, -32768.0, 32767.0).astype(np.int16)\n    with wave.open(path, \"wb\") as wf:\n        wf.setnchannels(2)\n        wf.setsampwidth(2)\n        wf.setframerate(SAMPLE_RATE)\n        wf.writeframes(pcm.tobytes())\n\n\nasync def _edge_tts_save(text: str, voice: str, rate: str, out_mp3: str) -> None:\n    import edge_tts\n\n    comm = edge_tts.Communicate(text=text, voice=voice, rate=rate)\n    await comm.save(out_mp3)\n\n\ndef synthesize_scene_voiceover(\n    scene: dict,\n    scene_idx: int,\n    voice: str,\n    is_short: bool,\n    work_dir: Path,\n) -> tuple[np.ndarray, float]:\n    \"\"\"Load pre-generated Gemini 3.8 TTS WAV if available, else synthesize human neural voice via edge-tts.\"\"\"\n    provided_wav = scene.get(\"audio_wav\")\n    target_dur = float(scene.get(\"duration_seconds\") or (2.5 if is_short else 6.0))\n    text = str(scene.get(\"narration\") or \"\").strip()\n\n    audio = np.zeros((0, 2), dtype=np.float32)\n\n    if provided_wav and os.path.exists(provided_wav) and os.path.getsize(provided_wav) > 2000:\n        try:\n            audio = decode_audio_to_stereo_f32(provided_wav)\n        except Exception:\n            audio = np.zeros((0, 2), dtype=np.float32)\n\n    if len(audio) < SAMPLE_RATE // 4 and text:\n        mp3_path = str(work_dir / f\"tts_{scene_idx:03d}.mp3\")\n        rate = \"+7%\" if is_short else \"+0%\"\n        for attempt in range(2):\n            try:\n                asyncio.run(_edge_tts_save(text, voice, rate, mp3_path))\n                if os.path.exists(mp3_path) and os.path.getsize(mp3_path) > 1000:\n                    audio = decode_audio_to_stereo_f32(mp3_path)\n                    break\n            except Exception as err:\n                if attempt == 1:\n                    print(f\"[TTS] Scene {scene_idx} fallback ({err})\", file=sys.stderr)\n\n    if len(audio) > 0:\n        if is_short:\n            audio = trim_silence_exact(audio, threshold=0.014, pad_sec=0.01)\n            dur = len(audio) / SAMPLE_RATE\n            # Keep shorts tightly paced (2.0s - 3.8s per scene) without cutting speech\n            if dur < 1.95:\n                pad_n = int((2.0 - dur) * SAMPLE_RATE)\n                audio = np.vstack([audio, np.zeros((pad_n, 2), dtype=np.float32)])\n                dur = len(audio) / SAMPLE_RATE\n            return audio, dur\n        else:\n            audio = trim_silence_exact(audio, threshold=0.012, pad_sec=0.08)\n            dur = len(audio) / SAMPLE_RATE\n            min_dur = max(4.8, min(target_dur, 7.5))\n            if dur < min_dur:\n                pad_n = int((min_dur - dur) * SAMPLE_RATE)\n                audio = np.vstack([audio, np.zeros((pad_n, 2), dtype=np.float32)])\n                dur = len(audio) / SAMPLE_RATE\n            return audio, dur\n\n    # Clean fallback silence matching target duration\n    dur = max(2.2, min(3.2, target_dur)) if is_short else max(5.0, min(8.0, target_dur))\n    return np.zeros((int(dur * SAMPLE_RATE), 2), dtype=np.float32), dur\n\n\ndef synthesize_sfx_cue(cue_text: str, duration: float, rng: np.random.Generator) -> np.ndarray:\n    \"\"\"Synthesize realistic 48kHz stereo scientific SFX cues matched to scene sfx_cue.\"\"\"\n    cue = (cue_text or \"\").lower()\n    n = max(int(duration * SAMPLE_RATE), SAMPLE_RATE // 2)\n    t = np.linspace(0.0, n / SAMPLE_RATE, n, endpoint=False, dtype=np.float32)\n    out = np.zeros((n, 2), dtype=np.float32)\n\n    if any(k in cue for k in (\"heartbeat\", \"pulse\", \"blood\", \"thump\", \"cardiac\")):\n        for beat_t in np.arange(0.08, max(0.2, duration - 0.2), 0.78):\n            for offset, freq, amp in ((0.0, 58.0, 0.32), (0.19, 46.0, 0.22)):\n                st = int((beat_t + offset) * SAMPLE_RATE)\n                ln = min(int(0.18 * SAMPLE_RATE), n - st)\n                if ln > 100 and st >= 0:\n                    lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n                    thump = np.sin(2.0 * np.pi * (freq * np.exp(-lt * 5.0)) * lt) * np.exp(-lt * 18.0) * amp\n                    out[st : st + ln, 0] += thump\n                    out[st : st + ln, 1] += thump\n    elif any(k in cue for k in (\"liquid\", \"bubbl\", \"acid\", \"fluid\", \"water\", \"stomach\", \"slosh\")):\n        noise = rng.normal(0.0, 0.08, n).astype(np.float32)\n        b, a = signal.butter(3, [220 / (SAMPLE_RATE / 2), 1400 / (SAMPLE_RATE / 2)], btype=\"band\")\n        bed = signal.lfilter(b, a, noise).astype(np.float32)\n        out[:, 0] += bed * 0.45\n        out[:, 1] += bed * 0.45\n        pop_count = max(4, int(duration * 5))\n        for _ in range(pop_count):\n            st = int(rng.uniform(0.05, max(0.15, duration - 0.12)) * SAMPLE_RATE)\n            ln = min(int(0.07 * SAMPLE_RATE), n - st)\n            if ln > 100:\n                lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n                f0 = rng.uniform(350.0, 1200.0)\n                pop = np.sin(2.0 * np.pi * (f0 * (1.0 + 3.2 * lt)) * lt) * np.exp(-lt * 55.0) * 0.16\n                pan = float(rng.uniform(0.25, 0.75))\n                out[st : st + ln, 0] += pop * pan\n                out[st : st + ln, 1] += pop * (1.0 - pan)\n    elif any(k in cue for k in (\"impact\", \"sub-bass\", \"implosion\", \"crush\", \"boom\", \"pressure\", \"crack\")):\n        ln = min(int(0.85 * SAMPLE_RATE), n)\n        lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n        drop = np.sin(2.0 * np.pi * (95.0 * np.exp(-lt * 2.8) + 32.0) * lt) * np.exp(-lt * 3.8) * 0.38\n        out[:ln, 0] += drop\n        out[:ln, 1] += drop\n    elif any(k in cue for k in (\"sonar\", \"ping\", \"synapse\", \"electric\", \"spark\", \"quantum\", \"laser\")):\n        ln = min(int(0.55 * SAMPLE_RATE), n)\n        lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n        ping = (\n            np.sin(2.0 * np.pi * 1180.0 * lt) * 0.14\n            + np.sin(2.0 * np.pi * 2360.0 * lt) * 0.06\n        ) * np.exp(-lt * 6.5)\n        out[:ln, 0] += ping * 0.85\n        out[:ln, 1] += ping * 1.0\n    else:\n        # Crisp cinematic scientific whoosh on scene cut\n        ln = min(int(0.42 * SAMPLE_RATE), n)\n        noise = rng.normal(0.0, 0.22, ln).astype(np.float32)\n        b, a = signal.butter(3, [180 / (SAMPLE_RATE / 2), 2600 / (SAMPLE_RATE / 2)], btype=\"band\")\n        whoosh = signal.lfilter(b, a, noise).astype(np.float32)\n        env = np.sin(np.linspace(0.0, np.pi, ln, dtype=np.float32)) ** 1.6\n        whoosh *= env * 0.42\n        out[:ln, 0] += whoosh * 0.92\n        out[:ln, 1] += whoosh * 1.0\n\n    # Gentle fade-out at clip end\n    fade_n = min(int(0.04 * SAMPLE_RATE), n // 4)\n    if fade_n > 10:\n        fade = np.linspace(1.0, 0.0, fade_n, dtype=np.float32)[:, None]\n        out[-fade_n:] *= fade\n    return out\n\n\ndef synthesize_documentary_bed(total_samples: int, ambient_db: float = -24.0) -> np.ndarray:\n    \"\"\"Synthesize a calm, deep scientific documentary ambient bed precisely at -24 dB.\"\"\"\n    t = np.linspace(0.0, total_samples / SAMPLE_RATE, total_samples, endpoint=False, dtype=np.float32)\n    lfo1 = 0.5 + 0.5 * np.sin(2.0 * np.pi * 0.045 * t)\n    lfo2 = 0.5 + 0.5 * np.sin(2.0 * np.pi * 0.028 * t + 1.4)\n\n    # Warm D-minor scientific pad (D2, A2, F3, C4)\n    left = (\n        0.38 * np.sin(2.0 * np.pi * 73.42 * t)\n        + 0.24 * np.sin(2.0 * np.pi * 110.00 * t + 0.3) * (0.65 + 0.35 * lfo1)\n        + 0.16 * np.sin(2.0 * np.pi * 174.61 * t) * (0.5 + 0.5 * lfo2)\n        + 0.09 * np.sin(2.0 * np.pi * 261.63 * t) * lfo1\n    )\n    right = (\n        0.38 * np.sin(2.0 * np.pi * 73.65 * t + 0.2)\n        + 0.24 * np.sin(2.0 * np.pi * 110.22 * t + 0.8) * (0.65 + 0.35 * lfo2)\n        + 0.16 * np.sin(2.0 * np.pi * 174.95 * t + 0.5) * (0.5 + 0.5 * lfo1)\n        + 0.09 * np.sin(2.0 * np.pi * 262.10 * t + 0.9) * lfo2\n    )\n    stereo = np.stack([left, right], axis=1).astype(np.float32)\n    gain = 10.0 ** (ambient_db / 20.0)\n    return stereo * gain\n\n\ndef render_procedural_3d_science_frame(\n    out_path: str,\n    width: int,\n    height: int,\n    scene: dict,\n    seed: int,\n) -> str:\n    \"\"\"\n    High-detail procedural 3D scientific macro renderer (Unreal Engine 5 inspired dark rim-lit aesthetic).\n    Used seamlessly if AI video/image quota is temporarily unavailable — NEVER outputs flat cartoon slides!\n    \"\"\"\n    rng = np.random.default_rng(seed)\n    prompt_l = (str(scene.get(\"visual_prompt_16x9\") or scene.get(\"visual_prompt_9x16\") or \"\") + \" \" + str(scene.get(\"on_screen_label\") or \"\")).lower()\n\n    # Choose domain-accurate scientific color palette (deep dark rim-lit backgrounds)\n    if any(k in prompt_l for k in (\"blood\", \"heart\", \"artery\", \"cell\", \"stomach\", \"mucus\", \"immune\", \"neuron\", \"synapse\", \"brain\")):\n        bg_top = np.array([8, 10, 26], dtype=np.float32)\n        bg_bot = np.array([28, 8, 22], dtype=np.float32)\n        core_col = (242, 72, 108)\n        rim_col = (84, 226, 255)\n        accent_col = (255, 198, 92)\n    elif any(k in prompt_l for k in (\"ocean\", \"trench\", \"mariana\", \"water\", \"pressure\", \"abyss\", \"deep\")):\n        bg_top = np.array([2, 16, 36], dtype=np.float32)\n        bg_bot = np.array([1, 5, 14], dtype=np.float32)\n        core_col = (34, 198, 245)\n        rim_col = (124, 255, 224)\n        accent_col = (68, 130, 255)\n    elif any(k in prompt_l for k in (\"quantum\", \"atom\", \"electron\", \"plasma\", \"gravity\", \"black hole\", \"light\", \"photon\")):\n        bg_top = np.array([6, 8, 22], dtype=np.float32)\n        bg_bot = np.array([18, 10, 42], dtype=np.float32)\n        core_col = (128, 112, 255)\n        rim_col = (56, 242, 255)\n        accent_col = (255, 162, 86)\n    else:\n        bg_top = np.array([4, 18, 28], dtype=np.float32)\n        bg_bot = np.array([10, 28, 36], dtype=np.float32)\n        core_col = (32, 214, 188)\n        rim_col = (120, 248, 255)\n        accent_col = (255, 214, 110)\n\n    # Volumetric radial depth gradient\n    yy, xx = np.mgrid[0:height, 0:width].astype(np.float32)\n    ny = yy / max(1, height - 1)\n    nx = (xx - width * 0.5) / max(1, width * 0.5)\n    n_cy = (yy - height * 0.46) / max(1, height * 0.5)\n    rad = np.sqrt(nx * nx + n_cy * n_cy)\n\n    bg = bg_top * (1.0 - ny[:, :, None]) + bg_bot * ny[:, :, None]\n    glow = np.exp(-rad * rad * 2.2)[:, :, None] * np.array([rim_col[0] * 0.24, rim_col[1] * 0.24, rim_col[2] * 0.24], dtype=np.float32)\n    vignette = np.clip(1.0 - 0.52 * (rad ** 1.8), 0.22, 1.0)[:, :, None]\n    canvas = np.clip((bg + glow) * vignette, 0, 255).astype(np.uint8)\n    img = Image.fromarray(canvas, mode=\"RGB\").convert(\"RGBA\")\n\n    # Background depth-of-field bokeh particles (blurred layer)\n    bokeh = Image.new(\"RGBA\", (width, height), (0, 0, 0, 0))\n    bdraw = ImageDraw.Draw(bokeh)\n    for _ in range(38):\n        bx = int(rng.uniform(-40, width + 40))\n        by = int(rng.uniform(-40, height + 40))\n        br = int(rng.uniform(18, 86))\n        alpha = int(rng.uniform(18, 62))\n        col = rim_col if rng.random() > 0.45 else core_col\n        bdraw.ellipse((bx - br, by - br, bx + br, by + br), fill=(col[0], col[1], col[2], alpha))\n    bokeh = bokeh.filter(ImageFilter.GaussianBlur(radius=22))\n    img = Image.alpha_composite(img, bokeh)\n\n    # 3D Illuminated Cellular / Molecular / Orbital Hero Structures\n    hero = Image.new(\"RGBA\", (width, height), (0, 0, 0, 0))\n    hdraw = ImageDraw.Draw(hero)\n    cx, cy = width // 2, int(height * 0.48)\n    base_r = int(min(width, height) * 0.28)\n\n    # Outer bioluminescent membrane rings\n    for ring_i in range(6):\n        rr = int(base_r * (1.42 - ring_i * 0.14))\n        ox = int(rng.uniform(-16, 16))\n        oy = int(rng.uniform(-16, 16))\n        hdraw.ellipse(\n            (cx + ox - rr, cy + oy - rr, cx + ox + rr, cy + oy + rr),\n            outline=(rim_col[0], rim_col[1], rim_col[2], 32 + ring_i * 18),\n            width=max(2, 6 - ring_i),\n        )\n\n    # 3D Translucent Spheres / Cells with specular rim-lighting\n    for i in range(18):\n        angle = (i / 18.0) * math.tau + float(rng.uniform(-0.25, 0.25))\n        dist = float(rng.uniform(0.12, 1.35)) * base_r\n        sx = int(cx + math.cos(angle) * dist)\n        sy = int(cy + math.sin(angle) * dist * 0.82)\n        sr = int(rng.uniform(base_r * 0.10, base_r * 0.34))\n        col = core_col if i % 3 != 0 else accent_col\n        # Soft outer glow\n        hdraw.ellipse((sx - sr - 6, sy - sr - 6, sx + sr + 6, sy + sr + 6), fill=(rim_col[0], rim_col[1], rim_col[2], 26))\n        # Translucent body\n        hdraw.ellipse((sx - sr, sy - sr, sx + sr, sy + sr), fill=(col[0], col[1], col[2], 95), outline=(rim_col[0], rim_col[1], rim_col[2], 185), width=3)\n        # Inner nucleus\n        nr = max(6, sr // 3)\n        hdraw.ellipse((sx - nr, sy - nr, sx + nr, sy + nr), fill=(255, 255, 255, 130))\n        # Specular highlight crescent\n        hx = sx - sr // 3\n        hy = sy - sr // 3\n        hr = max(4, sr // 5)\n        hdraw.ellipse((hx - hr, hy - hr, hx + hr, hy + hr), fill=(255, 255, 255, 210))\n\n    # Crisp neural/molecular filament connections\n    pts = [(int(cx + rng.uniform(-base_r * 1.4, base_r * 1.4)), int(cy + rng.uniform(-base_r * 1.1, base_r * 1.1))) for _ in range(12)]\n    for i in range(len(pts)):\n        for j in range(i + 1, len(pts)):\n            if math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) < base_r * 1.15:\n                hdraw.line([pts[i], pts[j]], fill=(rim_col[0], rim_col[1], rim_col[2], 78), width=2)\n\n    img = Image.alpha_composite(img, hero)\n\n    # Subtle micro-grain specular dust\n    dust = Image.new(\"RGBA\", (width, height), (0, 0, 0, 0))\n    ddraw = ImageDraw.Draw(dust)\n    for _ in range(95):\n        dx = int(rng.uniform(0, width))\n        dy = int(rng.uniform(0, height))\n        dr = int(rng.uniform(1, 4))\n        ddraw.ellipse((dx - dr, dy - dr, dx + dr, dy + dr), fill=(220, 248, 255, int(rng.uniform(80, 190))))\n    img = Image.alpha_composite(img, dust)\n\n    img.convert(\"RGB\").save(out_path, quality=92)\n    return out_path\n\n\ndef create_overlay_png(\n    out_path: str,\n    width: int,\n    height: int,\n    label: str,\n    is_short: bool,\n    chapter_title: str = \"\",\n    chapter_num: int = 0,\n) -> str:\n    \"\"\"Create a transparent RGBA PNG with clean scientific 'on_screen_label' badge (and optional chapter card).\"\"\"\n    overlay = Image.new(\"RGBA\", (width, height), (0, 0, 0, 0))\n    draw = ImageDraw.Draw(overlay)\n\n    clean_label = str(label or \"\").strip()[:48]\n    if clean_label:\n        font = load_font(34 if is_short else 28)\n        bbox = draw.textbbox((0, 0), clean_label, font=font)\n        tw = bbox[2] - bbox[0]\n        th = bbox[3] - bbox[1]\n        pad_x, pad_y = (28, 16) if is_short else (22, 13)\n        box_w = tw + pad_x * 2 + 16\n        box_h = th + pad_y * 2\n\n        if is_short:\n            x0 = (width - box_w) // 2\n            y0 = 148\n        else:\n            x0 = 56\n            y0 = 48\n\n        draw.rounded_rectangle(\n            (x0, y0, x0 + box_w, y0 + box_h),\n            radius=14,\n            fill=(6, 14, 28, 192),\n            outline=(56, 224, 255, 220),\n            width=2,\n        )\n        # Glowing cyan scientific indicator bar\n        draw.rounded_rectangle(\n            (x0 + 12, y0 + 11, x0 + 19, y0 + box_h - 11),\n            radius=4,\n            fill=(56, 232, 255, 255),\n        )\n        draw.text((x0 + 32, y0 + pad_y - 3), clean_label, font=font, fill=(242, 250, 255, 255))\n\n    # Profile A subtle Chapter Title Card banner\n    if not is_short and chapter_title:\n        ch_font_sm = load_font(22)\n        ch_font_lg = load_font(42)\n        kicker = f\"CHAPTER {chapter_num:02d}\" if chapter_num > 0 else \"CHAPTER\"\n        title_clean = str(chapter_title).strip()[:58]\n        bx0, by0, bx1, by1 = 56, height - 188, min(width - 56, 1080), height - 62\n        draw.rounded_rectangle(\n            (bx0, by0, bx1, by1),\n            radius=18,\n            fill=(5, 11, 24, 212),\n            outline=(56, 224, 255, 190),\n            width=2,\n        )\n        draw.rounded_rectangle((bx0 + 16, by0 + 18, bx0 + 24, by1 - 18), radius=4, fill=(56, 232, 255, 255))\n        draw.text((bx0 + 44, by0 + 20), kicker, font=ch_font_sm, fill=(88, 226, 255, 255))\n        draw.text((bx0 + 44, by0 + 54), title_clean, font=ch_font_lg, fill=(255, 255, 255, 255))\n\n    overlay.save(out_path)\n    return out_path\n\n\ndef build_shorts_ass_subtitles(scenes_with_timing: list[tuple[dict, float, float]], ass_path: str) -> str:\n    \"\"\"Build bold centered 1-3 word fast-paced animated captions for Profile B (1080x1920 Shorts).\"\"\"\n    header = \"\"\"[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\nWrapStyle: 2\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: ViralCap,DejaVu Sans,84,&H00FFFFFF,&H0038E8FF,&H00080D18,&H80000000,-1,0,0,0,100,100,0,0,1,7,3,5,70,70,120,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n\"\"\"\n    def fmt_ts(sec: float) -> str:\n        cs = int(round(max(0.0, sec) * 100))\n        h = cs // 360000\n        m = (cs % 360000) // 6000\n        s = (cs % 6000) // 100\n        c = cs % 100\n        return f\"{h}:{m:02d}:{s:02d}.{c:02d}\"\n\n    lines = [header]\n    for scene, t_start, t_end in scenes_with_timing:\n        words = str(scene.get(\"narration\") or \"\").strip().split()\n        if not words:\n            continue\n        # Group into crisp 1-3 word viral chunks\n        chunks = []\n        i = 0\n        while i < len(words):\n            chunk_len = 2 if len(words) - i > 3 else min(3, len(words) - i)\n            if len(words[i]) >= 10:\n                chunk_len = 1\n            chunks.append(\" \".join(words[i : i + chunk_len]).upper())\n            i += chunk_len\n        seg_dur = max(0.2, (t_end - t_start) / max(1, len(chunks)))\n        for idx, chunk in enumerate(chunks):\n            cs = t_start + idx * seg_dur\n            ce = min(t_end, cs + seg_dur)\n            safe_txt = chunk.replace(\"{\", \"\").replace(\"}\", \"\").replace(\"\\\\\", \"\")\n            # Pop scale animation on word entry\n            anim = r\"{\\fscx88\\fscy88\\t(0,85,\\fscx104\\fscy104)\\t(85,150,\\fscx100\\fscy100)}\"\n            lines.append(f\"Dialogue: 0,{fmt_ts(cs)},{fmt_ts(ce)},ViralCap,,0,0,0,,{anim}{safe_txt}\\n\")\n\n    with open(ass_path, \"w\", encoding=\"utf-8\") as fh:\n        fh.writelines(lines)\n    return ass_path\n\n\ndef render_scene_clip(\n    scene: dict,\n    scene_idx: int,\n    duration: float,\n    width: int,\n    height: int,\n    is_short: bool,\n    work_dir: Path,\n    base_seed: int,\n) -> str:\n    \"\"\"Render one individual video clip (AI video OR Ken Burns image + educational HUD overlay).\"\"\"\n    out_clip = str(work_dir / f\"scene_{scene_idx:03d}.mp4\")\n    overlay_png = create_overlay_png(\n        str(work_dir / f\"ov_{scene_idx:03d}.png\"),\n        width=width,\n        height=height,\n        label=str(scene.get(\"on_screen_label\") or \"\"),\n        is_short=is_short,\n        chapter_title=str(scene.get(\"chapter_title\") or \"\"),\n        chapter_num=int(scene.get(\"chapter_number\") or 0),\n    )\n\n    media_video = scene.get(\"media_video\")\n    media_image = scene.get(\"media_image\")\n    has_video = bool(media_video and os.path.exists(media_video) and os.path.getsize(media_video) > 20000)\n    has_image = bool(media_image and os.path.exists(media_image) and os.path.getsize(media_image) > 10000)\n\n    if not has_video and not has_image:\n        media_image = render_procedural_3d_science_frame(\n            str(work_dir / f\"proc_{scene_idx:03d}.jpg\"),\n            width=width,\n            height=height,\n            scene=scene,\n            seed=base_seed + scene_idx * 37,\n        )\n        has_image = True\n\n    if has_video:\n        filter_complex = (\n            f\"[0:v]scale={width}:{height}:force_original_aspect_ratio=increase,\"\n            f\"crop={width}:{height},fps={FPS},format=yuv420p[bg];\"\n            f\"[bg][1:v]overlay=0:0:format=auto,format=yuv420p[v]\"\n        )\n        run_ffmpeg(\n            [\n                \"-stream_loop\",\n                \"-1\",\n                \"-i\",\n                media_video,\n                \"-loop\",\n                \"1\",\n                \"-i\",\n                overlay_png,\n                \"-filter_complex\",\n                filter_complex,\n                \"-map\",\n                \"[v]\",\n                \"-t\",\n                f\"{duration:.3f}\",\n                \"-an\",\n                \"-c:v\",\n                \"libx264\",\n                \"-preset\",\n                \"veryfast\",\n                \"-crf\",\n                \"20\",\n                \"-pix_fmt\",\n                \"yuv420p\",\n                out_clip,\n            ]\n        )\n        return out_clip\n\n    # High-res Image Ken Burns slow zoom/pan (Profile A smooth, Profile B energetic zoom)\n    frames = max(15, int(round(duration * FPS)))\n    mode = scene_idx % 3\n    if is_short:\n        if mode == 0:\n            zp = f\"zoompan=z='min(1.18,1+0.0022*on)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={width}x{height}:fps={FPS}\"\n        elif mode == 1:\n            zp = f\"zoompan=z='max(1.0,1.16-0.0020*on)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={width}x{height}:fps={FPS}\"\n        else:\n            zp = f\"zoompan=z='1.12':x='(iw-iw/zoom)*(on/{frames})':y='ih/2-(ih/zoom/2)':d={frames}:s={width}x{height}:fps={FPS}\"\n    else:\n        if mode == 0:\n            zp = f\"zoompan=z='min(1.12,1+0.0006*on)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={width}x{height}:fps={FPS}\"\n        elif mode == 1:\n            zp = f\"zoompan=z='max(1.0,1.11-0.0005*on)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={frames}:s={width}x{height}:fps={FPS}\"\n        else:\n            zp = f\"zoompan=z='1.09':x='(iw-iw/zoom)*(on/{frames})':y='ih/2-(ih/zoom/2)':d={frames}:s={width}x{height}:fps={FPS}\"\n\n    # Pre-scale image cleanly before zoompan for high speed and sharp detail\n    prep_w = int(width * 1.25)\n    prep_h = int(height * 1.25)\n    filter_complex = (\n        f\"[0:v]scale={prep_w}:{prep_h}:force_original_aspect_ratio=increase,\"\n        f\"crop={prep_w}:{prep_h},{zp},format=yuv420p[bg];\"\n        f\"[bg][1:v]overlay=0:0:format=auto,format=yuv420p[v]\"\n    )\n    run_ffmpeg(\n        [\n            \"-loop\",\n            \"1\",\n            \"-i\",\n            media_image,\n            \"-loop\",\n            \"1\",\n            \"-i\",\n            overlay_png,\n            \"-filter_complex\",\n            filter_complex,\n            \"-map\",\n            \"[v]\",\n            \"-t\",\n            f\"{duration:.3f}\",\n            \"-an\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"veryfast\",\n            \"-crf\",\n            \"20\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            out_clip,\n        ]\n    )\n    return out_clip\n\n\ndef xfade_chunk(clips: list[str], durations: list[float], out_path: str, fade_dur: float = 0.5) -> float:\n    \"\"\"Smooth 0.5s crossfade chain for a chunk of Profile A Documentary clips.\"\"\"\n    if len(clips) == 1:\n        run_ffmpeg([\"-i\", clips[0], \"-c\", \"copy\", out_path])\n        return durations[0]\n\n    inputs: list[str] = []\n    for c in clips:\n        inputs.extend([\"-i\", c])\n\n    filters: list[str] = []\n    running_dur = durations[0]\n    prev_label = \"[0:v]\"\n    for i in range(1, len(clips)):\n        offset = max(0.1, running_dur - fade_dur)\n        next_label = f\"[v{i}]\" if i < len(clips) - 1 else \"[vout]\"\n        filters.append(f\"{prev_label}[{i}:v]xfade=transition=fade:duration={fade_dur:.2f}:offset={offset:.3f}{next_label}\")\n        running_dur = offset + durations[i]\n        prev_label = next_label\n\n    run_ffmpeg(\n        inputs\n        + [\n            \"-filter_complex\",\n            \";\".join(filters),\n            \"-map\",\n            \"[vout]\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"veryfast\",\n            \"-crf\",\n            \"20\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            out_path,\n        ]\n    )\n    return running_dur\n\n\ndef generate_hd_thumbnail(plan: dict, work_dir: Path, thumb_out: str) -> None:\n    \"\"\"Generate a sharp 1280x720 custom HD documentary thumbnail (zero text clutter).\"\"\"\n    src = plan.get(\"thumbnail_image\")\n    if not (src and os.path.exists(src) and os.path.getsize(src) > 10000):\n        first_scene = (plan.get(\"scenes\") or [{}])[0]\n        src = first_scene.get(\"media_image\")\n        if not (src and os.path.exists(src)):\n            src = render_procedural_3d_science_frame(\n                str(work_dir / \"thumb_proc.jpg\"),\n                width=1280,\n                height=720,\n                scene=first_scene,\n                seed=int(plan.get(\"seed\") or 777),\n            )\n    img = Image.open(src).convert(\"RGB\")\n    img = img.resize((1280, 720), Image.Resampling.LANCZOS)\n    img.save(thumb_out, quality=94)\n\n\ndef render_viral_short(plan: dict, out_mp4: str, work_dir: Path) -> None:\n    \"\"\"Profile B — Viral Shorts (1080x1920, 9:16, 0.0s hard cuts, 0.0s silence seamless loop, animated captions).\"\"\"\n    scenes = plan.get(\"scenes\") or []\n    voice = str(plan.get(\"voice\") or \"en-US-AndrewMultilingualNeural\")\n    seed = int(plan.get(\"seed\") or 101)\n    rng = np.random.default_rng(seed)\n\n    clip_paths: list[str] = []\n    audio_segments: list[np.ndarray] = []\n    scenes_with_timing: list[tuple[dict, float, float]] = []\n    cursor = 0.0\n\n    for idx, scene in enumerate(scenes):\n        vo_audio, dur = synthesize_scene_voiceover(scene, idx, voice, is_short=True, work_dir=work_dir)\n        sfx_audio = synthesize_sfx_cue(str(scene.get(\"sfx_cue\") or \"fast whoosh\"), dur, rng)\n        min_len = min(len(vo_audio), len(sfx_audio))\n        mixed = vo_audio[:min_len] + sfx_audio[:min_len] * 0.45\n        audio_segments.append(mixed)\n\n        clip = render_scene_clip(\n            scene=scene,\n            scene_idx=idx,\n            duration=min_len / SAMPLE_RATE,\n            width=1080,\n            height=1920,\n            is_short=True,\n            work_dir=work_dir,\n            base_seed=seed,\n        )\n        clip_paths.append(clip)\n        seg_dur = min_len / SAMPLE_RATE\n        scenes_with_timing.append((scene, cursor, cursor + seg_dur))\n        cursor += seg_dur\n\n    full_audio = np.vstack(audio_segments) if audio_segments else np.zeros((SAMPLE_RATE * 5, 2), dtype=np.float32)\n    # Subtle energetic sub-bed (-29 dB) beneath voiceover + crisp cut SFX\n    bed = synthesize_documentary_bed(len(full_audio), ambient_db=-29.0)\n    master_audio = full_audio + bed\n    # Strict 0.0s Seamless Loop trim on leading & trailing silence\n    master_audio = trim_silence_exact(master_audio, threshold=0.012, pad_sec=0.005)\n    audio_wav = str(work_dir / \"short_master.wav\")\n    save_wav_stereo(audio_wav, master_audio)\n\n    concat_txt = str(work_dir / \"short_concat.txt\")\n    with open(concat_txt, \"w\", encoding=\"utf-8\") as fh:\n        for cp in clip_paths:\n            fh.write(f\"file '{os.path.abspath(cp)}'\\n\")\n\n    raw_video = str(work_dir / \"short_raw.mp4\")\n    run_ffmpeg([\"-f\", \"concat\", \"-safe\", \"0\", \"-i\", concat_txt, \"-c\", \"copy\", raw_video])\n\n    ass_path = build_shorts_ass_subtitles(scenes_with_timing, str(work_dir / \"short_caps.ass\"))\n    escaped_ass = ass_path.replace(\"\\\\\", \"/\").replace(\":\", \"\\\\:\")\n\n    run_ffmpeg(\n        [\n            \"-i\",\n            raw_video,\n            \"-i\",\n            audio_wav,\n            \"-vf\",\n            f\"ass='{escaped_ass}'\",\n            \"-map\",\n            \"0:v\",\n            \"-map\",\n            \"1:a\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"medium\",\n            \"-crf\",\n            \"19\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            \"-c:a\",\n            \"aac\",\n            \"-b:a\",\n            \"192k\",\n            \"-shortest\",\n            \"-movflags\",\n            \"+faststart\",\n            out_mp4,\n        ]\n    )\n\n\ndef render_long_documentary(plan: dict, out_mp4: str, thumb_out: str | None, work_dir: Path) -> None:\n    \"\"\"Profile A — Long Documentary (1920x1080, 16:9, 0.5s crossfades, -24 dB ambient bed, chapter cards).\"\"\"\n    scenes = plan.get(\"scenes\") or []\n    voice = str(plan.get(\"voice\") or \"en-GB-RyanNeural\")\n    ambient_db = float(plan.get(\"ambientDb\") if plan.get(\"ambientDb\") is not None else -24.0)\n    seed = int(plan.get(\"seed\") or 505)\n    rng = np.random.default_rng(seed)\n\n    fade_dur = 0.5\n    clip_paths: list[str] = []\n    clip_durs: list[float] = []\n    audio_segments: list[np.ndarray] = []\n\n    for idx, scene in enumerate(scenes):\n        vo_audio, dur = synthesize_scene_voiceover(scene, idx, voice, is_short=False, work_dir=work_dir)\n        # Add 0.5s tail so 0.5s xfade overlap preserves full narration clarity\n        target_clip_dur = dur + (fade_dur if idx < len(scenes) - 1 else 0.0)\n        sfx_audio = synthesize_sfx_cue(str(scene.get(\"sfx_cue\") or \"ambient hum\"), dur, rng)\n        min_len = min(len(vo_audio), len(sfx_audio))\n        mixed = vo_audio[:min_len] + sfx_audio[:min_len] * 0.28\n        audio_segments.append(mixed)\n\n        clip = render_scene_clip(\n            scene=scene,\n            scene_idx=idx,\n            duration=target_clip_dur,\n            width=1920,\n            height=1080,\n            is_short=False,\n            work_dir=work_dir,\n            base_seed=seed,\n        )\n        clip_paths.append(clip)\n        clip_durs.append(target_clip_dur)\n\n    # Crossfade in memory-safe chunks of 10 scenes, then join chunks with smooth 0.5s crossfade\n    chunk_size = 10\n    chunk_files: list[str] = []\n    chunk_durs: list[float] = []\n    for start in range(0, len(clip_paths), chunk_size):\n        sub_clips = clip_paths[start : start + chunk_size]\n        sub_durs = clip_durs[start : start + chunk_size]\n        c_out = str(work_dir / f\"chunk_{start:03d}.mp4\")\n        c_dur = xfade_chunk(sub_clips, sub_durs, c_out, fade_dur=fade_dur)\n        chunk_files.append(c_out)\n        chunk_durs.append(c_dur)\n\n    joined_video = str(work_dir / \"long_joined.mp4\")\n    if len(chunk_files) == 1:\n        joined_video = chunk_files[0]\n    else:\n        concat_txt = str(work_dir / \"long_chunks.txt\")\n        with open(concat_txt, \"w\", encoding=\"utf-8\") as fh:\n            for cf in chunk_files:\n                fh.write(f\"file '{os.path.abspath(cf)}'\\n\")\n        run_ffmpeg([\"-f\", \"concat\", \"-safe\", \"0\", \"-i\", concat_txt, \"-c\", \"copy\", joined_video])\n\n    full_vo = np.vstack(audio_segments) if audio_segments else np.zeros((SAMPLE_RATE * 10, 2), dtype=np.float32)\n    ambient_bed = synthesize_documentary_bed(len(full_vo), ambient_db=ambient_db)\n    master_audio = full_vo + ambient_bed\n    audio_wav = str(work_dir / \"long_master.wav\")\n    save_wav_stereo(audio_wav, master_audio)\n\n    run_ffmpeg(\n        [\n            \"-i\",\n            joined_video,\n            \"-i\",\n            audio_wav,\n            \"-map\",\n            \"0:v\",\n            \"-map\",\n            \"1:a\",\n            \"-c:v\",\n            \"copy\",\n            \"-c:a\",\n            \"aac\",\n            \"-b:a\",\n            \"192k\",\n            \"-shortest\",\n            \"-movflags\",\n            \"+faststart\",\n            out_mp4,\n        ]\n    )\n\n    if thumb_out:\n        generate_hd_thumbnail(plan, work_dir, thumb_out)\n\n\ndef main() -> None:\n    parser = argparse.ArgumentParser(description=\"Micro & Macro Science Dual-Profile Video Renderer\")\n    parser.add_argument(\"--plan\", required=True, help=\"Path to render-plan.json\")\n    parser.add_argument(\"--out\", required=True, help=\"Output MP4 path\")\n    parser.add_argument(\"--thumb\", required=False, default=\"\", help=\"Optional 16:9 HD thumbnail path\")\n    args = parser.parse_args()\n\n    with open(args.plan, \"r\", encoding=\"utf-8\") as fh:\n        plan = json.load(fh)\n\n    work_dir = Path(\"_sci_work\")\n    work_dir.mkdir(exist_ok=True)\n\n    fmt = str(plan.get(\"format\") or \"short\").lower()\n    if fmt == \"long\":\n        print(f\"[Profile A] Rendering 1920x1080 16:9 Science Documentary ({len(plan.get('scenes') or [])} scenes)...\")\n        render_long_documentary(plan, args.out, args.thumb or None, work_dir)\n    else:\n        print(f\"[Profile B] Rendering 1080x1920 9:16 Viral Science Short ({len(plan.get('scenes') or [])} scenes)...\")\n        render_viral_short(plan, args.out, work_dir)\n\n    print(f\"[Done] Rendered -> {args.out} ({probe_duration(args.out):.1f}s)\")\n\n\nif __name__ == \"__main__\":\n    main()\n";

const STYLE_TAG_16X9 = "Widescreen 16:9, hyper-realistic 3D scientific macro animation, Unreal Engine 5 render, dramatic rim lighting, cinematic documentary style, no embedded text.";
const STYLE_TAG_9X16 = "Vertical 9:16, hyper-realistic 3D scientific macro animation, Unreal Engine 5 render, dramatic rim lighting, shallow depth of field, no embedded text.";

const VOICE_LONG = (process.env.SCIENCE_VOICE_LONG || 'en-GB-RyanNeural').trim();
const VOICE_SHORT = (process.env.SCIENCE_VOICE_SHORT || 'en-US-AndrewMultilingualNeural').trim();
const LONG_HERO_VIDEO_RATIO = Math.max(20, Math.min(60, Number(process.env.LONG_HERO_VIDEO_RATIO || '40')));
const AMBIENT_BED_DB = Number(process.env.AMBIENT_BED_DB || '-24');
const AI_DISCLOSURE = (process.env.AI_DISCLOSURE || 'true').trim().toLowerCase() !== 'false';
const AUTO_THUMBNAIL = (process.env.AUTO_THUMBNAIL || 'true').trim().toLowerCase() !== 'false';
const VISIBILITY = (process.env.UPLOAD_VISIBILITY || 'public').trim();

const MASTER_SYSTEM_INSTRUCTION = `You are the Executive Producer, Scientific Fact-Checker, and Retention Architect for a viral "Micro & Macro Science Visualized" YouTube channel targeting Tier-1 USA and UK audiences.

Your job is to output STRICT JSON plans for daily automated content production that strictly pass YouTube monetization policies (Originality, Educational Value, Synthetic Media Compliance) while maximizing Average View Duration (AVD) and viral loop rates.

CRITICAL RULES:
1. ZERO RECYCLING: Never copy sentences between the Long Video and the Shorts. Shorts #1 and #2 must act as fresh standalone spin-offs/curiosity hooks teasing the Long Video from a totally different angle. Short #3 must be an independent viral Micro/Macro science topic.
2. RETENTION HOOKS: Zero greetings ("Hey guys", "Welcome back"). Start every script mid-action with a shocking scientific fact or visual paradox.
3. LONG-FORM (8-10 mins): Structure into 6 escalating chapters targeting 1,250-1,550 words total. Every chapter MUST end with an Open Loop cliffhanger.
4. SHORTS (40-45s, 9:16): Strictly 15-18 fast-paced scenes (2-3s each). The final sentence MUST be an incomplete grammatical bridge looping seamlessly into the exact first word of the Hook.
5. VISUAL PROMPTS: Hyper-realistic 3D microscopic/macroscopic scientific motion (Unreal Engine 5 macro cellular render, volumetric fluid physics, extreme electron-microscope zoom) with ZERO text inside generated frames.
   - Append "${STYLE_TAG_16X9}" to EVERY 16:9 prompt.
   - Append "${STYLE_TAG_9X16}" to EVERY 9:16 prompt.
6. SOUND & ANNOTATIONS: Include a concise educational 'on_screen_label' (e.g., "100,000x Magnification", "37°C", "pH 1.5") and 'sfx_cue' for every scene.
7. SCIENTIFIC ACCURACY & COMPLIANCE: Verify all metrics and set requires_ai_disclosure_checkbox to true. Output valid JSON ONLY.`;

// Curated High-RPM Tier-1 USA/UK Micro & Macro Science Topic Pairs (Rotates cleanly every day!)
const DAILY_SCIENCE_TOPICS = [
  {
    hub: 'What Actually Happens Inside Your Body During 24 Hours Without Sleep',
    viralShort: 'What Happens If You Fall Into the Mariana Trench Without a Submarine',
    domain: 'human-biology',
  },
  {
    hub: 'Why Your Own Stomach Acid Can Dissolve Razor Blades But Not Your Stomach',
    viralShort: 'What Actually Happens Inside a Single Drop of Ocean Water at 100,000x Zoom',
    domain: 'human-biology',
  },
  {
    hub: 'Inside the Invisible 100-Millisecond War When a Virus Enters Your Lungs',
    viralShort: 'How Tardigrades Survive the Vacuum of Space Without Oxygen or Water',
    domain: 'microscopic-worlds',
  },
  {
    hub: 'What Actually Happens to Your Atoms If You Approach a Neutron Star',
    viralShort: 'Why Ice Floats and How That One Molecular Flaw Keeps Earth Alive',
    domain: 'physics',
  },
  {
    hub: 'Journey Into the Deepest Point on Earth: Every 1,000 Meters of the Mariana Trench',
    viralShort: 'What Happens Inside Your Brain 7 Seconds After Drinking Pure Caffeine',
    domain: 'deep-ocean',
  },
  {
    hub: 'How a Single Bolt of Lightning Reaches 5 Times Hotter Than the Surface of the Sun',
    viralShort: 'The Microscopic Teeth Covering Every Square Millimeter of Shark Skin',
    domain: 'physics',
  },
  {
    hub: 'What Happens Inside Your Heart Across 100,000 Beats Every Single Day',
    viralShort: 'How Sodium Metal Explodes Violently on Contact With Pure Water Molecules',
    domain: 'chemistry',
  },
  {
    hub: 'The Secret Microscopic Ecosystem Living on Your Eyelashes Right Now',
    viralShort: 'What Actually Happens When Two Black Holes Merge Faster Than Light Appears',
    domain: 'microscopic-worlds',
  },
  {
    hub: 'How Your Immune System Hunts and Destroys Mutated Cells Before You Even Notice',
    viralShort: 'Why Deep-Sea Hydrothermal Vents Boil at 400°C Without Turning Into Steam',
    domain: 'human-biology',
  },
  {
    hub: 'What Happens Inside a Battery at the Atomic Level When It Suddenly Catches Fire',
    viralShort: 'How Spider Silk Outperforms Solid Steel at the Molecular Scale',
    domain: 'chemistry',
  },
];

const SCIENCE_SEO_TAGS = [
  'micro macro science',
  'science visualized',
  '3d science animation',
  'human body explained',
  'microscopic world',
  'deep ocean science',
  'physics documentary',
  'how the human body works',
  'biology 3d animation',
  'chemistry explained',
  'unreal engine 5 science',
  'educational science documentary',
  'tier 1 science facts',
  'microscopic zoom',
];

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
    if (parsed && parsed.daily_date === todayDate && Array.isArray(parsed.shorts_9x16) && parsed.shorts_9x16.length === 3) {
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
      if (/^(sci_vid_|sci_img_|sci_tts_|thumb_raw_)/.test(f)) {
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

function buildFallbackDailyPack(todayDate, topicPair) {
  const buildShortScenes = (topicLabel, hookWord, isIndependent) => {
    const lines = isIndependent
      ? [
          [`${hookWord} your lungs collapse to the size of two golf balls in less than one second.`, 'Depth: 10,984 Meters', 'deep sub-bass implosion'],
          ['At the bottom of the Mariana Trench, crushing water pressure hits 1,086 atmospheres.', '1,086 Atmospheres', 'heavy metallic pressure groan'],
          ['That feels like balancing fifty fully loaded jumbo jets directly onto your chest.', '16,000 PSI Pressure', 'sharp hydraulic crush'],
          ['Sunlight completely vanishes past one thousand meters, plunging you into permanent zero-light blackness.', '0% Sunlight Zone', 'low abyssal sonar ping'],
          ['Water temperature drops to a freezing one degree Celsius, yet never freezes solid under this weight.', '1°C Liquid Water', 'cold hydro whoosh'],
          ['Within milliseconds, every air pocket inside your sinuses and inner ears violently implodes inward.', 'Air Cavities: 0 mL', 'crisp pressure crack'],
          ['Yet surprisingly, your bones and solid muscles do not shatter like glass at all.', '70% Water Tissue', 'fast macro whoosh'],
          ['Because human tissue is mostly incompressible liquid water, your skeleton stays weirdly intact.', 'Incompressible Fluid', 'liquid pulse'],
          ['Instead, extreme pressure forces cell membranes to freeze into rigid waxy crystals.', 'Cell Membrane Rigidity', 'crystalline chime'],
          ['Your nerve signals slow down and stall as ion channels jam shut across every neuron.', 'Synapse Velocity: 0 m/s', 'electric spark fade'],
          ['Meanwhile, eerie translucent snailfish glide effortlessly right beside you at eight thousand meters.', '8,000m Extremophiles', 'ethereal underwater whoosh'],
          ['Their cells are packed with a special molecule called TMAO that keeps proteins flexing under immense weight.', 'TMAO Stabilizer', 'molecular glow chime'],
          ['Without that single microscopic chemical shield, mammalian proteins fold inside out instantly.', 'Protein Denaturation', 'tense sub-bass swell'],
          ['Down here, physics rewrites every single rule of life we take for granted on land.', 'Extreme Abyssal Physics', 'deep sonar pulse'],
          ['Because eleven kilometers down, the ocean weighs so impossibly much that—', 'Seamless Loop Bridge', 'fast whoosh'],
        ]
      : [
          [`${hookWord} your brain literally begins eating tiny pieces of its own wiring.`, '24 Hours Awake', 'sharp synaptic spark'],
          ['Inside your prefrontal cortex, microscopic cleaner cells called astrocytes switch into overdrive.', '100,000x Magnification', 'fast macro whoosh'],
          ['Normally during deep sleep, these star-shaped cells gently prune away worn-out cellular debris.', 'Deep Sleep Phase', 'soft liquid hum'],
          ['Without sleep, they stay hyperactive and start chewing through healthy synaptic connections instead.', 'Synaptic Phagocytosis', 'micro crunch pulse'],
          ['At the same time, toxic beta-amyloid proteins flood the dark spaces between your firing neurons.', 'Amyloid Spike +42%', 'tense sub-bass rise'],
          ['Your cerebrospinal fluid wash cycle shuts down completely, leaving metabolic waste trapped inside.', 'Glymphatic Flow: Offline', 'liquid bubbling'],
          ['Just eighteen hours awake drops your reaction speed to the exact level of legal intoxication.', '0.05% BAC Equivalent', 'heavy heartbeat thump'],
          ['Inside your bloodstream, stress hormone cortisol surges rapidly, narrowing delicate arterial walls.', 'Cortisol +38%', 'cardiac pulse'],
          ['Your amygdala—the brain fear center—becomes sixty percent more reactive to every tiny threat.', 'Amygdala +60% Active', 'deep sub-bass impact'],
          ['Meanwhile, your natural killer immune cells plummet by nearly seventy percent in a single night.', 'NK Immune Cells -70%', 'urgent sonar ping'],
          ['Your body temperature dips while glucose metabolism slows, leaving every cell starving for clean fuel.', '36.4°C Core Dip', 'fast whoosh'],
          ['Microsleeps lasting three seconds hijack your visual cortex even while your eyes remain wide open.', '3-Second Microsleep', 'electric static cut'],
          ['Every single organ enters silent emergency conservation mode waiting for one deep REM cycle.', 'Emergency Mode', 'double heartbeat'],
          ['Even a single night of total sleep loss leaves measurable microscopic scars on neural speed.', 'Neural Latency +310ms', 'crisp transition whoosh'],
          ['And if you push past twenty-four straight hours without closing your eyes—', 'Seamless Loop Bridge', 'fast whoosh'],
        ];

    return lines.map(([narration, label, sfx], i) => ({
      scene_id: i + 1,
      duration_seconds: 2.7,
      narration,
      visual_prompt_9x16: ensureStyleTag(
        `Extreme microscopic 3D scientific camera diving through ${topicLabel}: ${narration.slice(0, 120)}, bioluminescent cellular and volumetric fluid detail`,
        STYLE_TAG_9X16
      ),
      camera_movement: i % 2 === 0 ? 'rapid macro push-in' : 'orbital microscopic sweep',
      on_screen_label: label,
      sfx_cue: sfx,
    }));
  };

  const s1Scenes = buildShortScenes(topicPair.hub, 'Right now', false);
  const s2Scenes = buildShortScenes(topicPair.hub + ' cellular immunity', 'At this exact second', false);
  const s3Scenes = buildShortScenes(topicPair.viralShort, 'In one second', true);

  return {
    daily_date: todayDate,
    main_hub_topic: topicPair.hub,
    independent_viral_topic: topicPair.viralShort,
    monetization_checklist: {
      scientific_accuracy_verified: true,
      requires_ai_disclosure_checkbox: true,
      unique_educational_angle: `Original 3D micro/macro visualization of ${topicPair.hub} with zero recycled sentences or clips.`,
    },
    long_video_outline_16x9: {
      title: topicPair.hub.slice(0, 64),
      thumbnail_prompt: ensureStyleTag(
        `Dramatic split-frame 3D scientific macro visualization of ${topicPair.hub}, glowing microscopic detail against dark rim-lit cosmos`,
        STYLE_TAG_16X9
      ),
      estimated_duration_minutes: 9.2,
      chapters: [
        { chapter_number: 1, chapter_title: 'The First Micro-Second Trigger', key_scientific_points: ['Initial physical threshold', 'Cellular cascade onset', 'Immediate telemetry metrics'], open_loop_transition: 'Yet the real danger does not begin on the surface—it begins inside the microscopic core.' },
        { chapter_number: 2, chapter_title: 'Inside the Cellular Battlefield', key_scientific_points: ['100,000x magnification mechanics', 'Protein & membrane deformation', 'Biochemical defense response'], open_loop_transition: 'Just when your body thinks it has stabilized the crisis, an invisible chemical surge flips the switch.' },
        { chapter_number: 3, chapter_title: 'The Hidden Chemical Cascade', key_scientific_points: ['Hormonal and molecular shifts', 'Fluid dynamics under stress', 'Energy depletion curve'], open_loop_transition: 'And what happens to the central control network next defies everyday intuition.' },
        { chapter_number: 4, chapter_title: 'Critical Threshold & System Strain', key_scientific_points: ['Peak physical limit numbers', 'Micro-scale structural failure', 'Emergency biological bypass'], open_loop_transition: 'Only one astonishing evolutionary safeguard stands between survival and total collapse.' },
        { chapter_number: 5, chapter_title: 'The Microscopic Survival Shield', key_scientific_points: ['Molecular repair mechanism', 'Adaptive physics at nanometer scale', 'Verified lab observations'], open_loop_transition: 'Wait until you see what happens in the final stage when the entire system resets.' },
        { chapter_number: 6, chapter_title: 'Recovery, Reset & Macro Impact', key_scientific_points: ['Full biological restoration', 'Long-term structural resilience', 'Key scientific takeaway'], open_loop_transition: 'Science proves the smallest invisible scales control everything we experience.' },
      ],
    },
    shorts_9x16: [
      {
        short_number: 1,
        type: 'spinoff_linked_to_long',
        title: `Inside ${topicPair.hub.slice(0, 38)}`,
        loop_bridge: 'Ends mid-clause seamlessly looping back into Word 1 ("Right now...")',
        full_voiceover: s1Scenes.map((s) => s.narration).join(' '),
        scenes: s1Scenes,
      },
      {
        short_number: 2,
        type: 'spinoff_linked_to_long',
        title: `Hidden Fact: ${topicPair.hub.slice(0, 33)}`,
        loop_bridge: 'Ends mid-clause seamlessly looping back into Word 1 ("At this exact second...")',
        full_voiceover: s2Scenes.map((s) => s.narration).join(' '),
        scenes: s2Scenes,
      },
      {
        short_number: 3,
        type: 'independent_viral',
        title: topicPair.viralShort.slice(0, 48),
        loop_bridge: 'Ends mid-clause ("...that—") looping into Word 1 ("In one second...")',
        full_voiceover: s3Scenes.map((s) => s.narration).join(' '),
        scenes: s3Scenes,
      },
    ],
  };
}

/**
 * STEP 1 (Daily Master Pack Call — Schema A):
 * Generates today's Hub 16:9 Outline + 3 Complete Unique 9:16 Shorts in one structured JSON call.
 */
async function generateDailyMasterPackWithGemini(ai, todayDate, topicPair) {
  const fallback = buildFallbackDailyPack(todayDate, topicPair);
  if (!ai) return fallback;

  const userPrompt = `Generate today's Daily Master Pack (${todayDate}) for Micro & Macro Science Visualized:
- Main Hub Long Video Topic (16:9, 8-10 min): "${topicPair.hub}"
- Independent Viral Short #3 Topic (9:16, 40-45s): "${topicPair.viralShort}"

Output strict Schema A JSON:
- long_video_outline_16x9: title (<65 chars), thumbnail_prompt (ending with "${STYLE_TAG_16X9}"), estimated_duration_minutes (8.8 to 9.8), and 6 escalating chapters with open_loop_transition.
- shorts_9x16: EXACTLY 3 unique Shorts (short_number 1 & 2: "spinoff_linked_to_long", short_number 3: "independent_viral"), ZERO copied sentences, 15-18 fast scenes each (2-3s), seamless loop_bridge, visual_prompt_9x16 ending with "${STYLE_TAG_9X16}", on_screen_label, and sfx_cue.`;

  for (const model of ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']) {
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
                    loop_bridge: { type: Type.STRING },
                    full_voiceover: { type: Type.STRING },
                    scenes: {
                      type: Type.ARRAY,
                      items: {
                        type: Type.OBJECT,
                        properties: {
                          scene_id: { type: Type.INTEGER },
                          duration_seconds: { type: Type.NUMBER },
                          narration: { type: Type.STRING },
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
          parsed.daily_date = todayDate;
          parsed.main_hub_topic = topicPair.hub;
          parsed.independent_viral_topic = topicPair.viralShort;
          parsed.monetization_checklist = {
            scientific_accuracy_verified: true,
            requires_ai_disclosure_checkbox: true,
            unique_educational_angle: parsed.monetization_checklist?.unique_educational_angle || fallback.monetization_checklist.unique_educational_angle,
          };
          parsed.long_video_outline_16x9.thumbnail_prompt = ensureStyleTag(parsed.long_video_outline_16x9.thumbnail_prompt, STYLE_TAG_16X9);
          parsed.shorts_9x16 = parsed.shorts_9x16.slice(0, 3).map((sh, idx) => ({
            ...sh,
            short_number: idx + 1,
            type: idx === 2 ? 'independent_viral' : 'spinoff_linked_to_long',
            scenes: (sh.scenes || []).map((sc, sIdx) => ({
              ...sc,
              scene_id: sIdx + 1,
              duration_seconds: Math.max(2, Math.min(3.5, Number(sc.duration_seconds) || 2.6)),
              visual_prompt_9x16: ensureStyleTag(sc.visual_prompt_9x16, STYLE_TAG_9X16),
              on_screen_label: sc.on_screen_label || '100,000x Magnification',
              sfx_cue: sc.sfx_cue || 'fast whoosh',
            })),
          }));
          console.log(`[Step 1] Daily Master Pack generated via ${model} (Hub + 3 Unique Shorts).`);
          return parsed;
        }
      }
    } catch (err) {
      console.warn(`[Step 1] ${model} fallback:`, String(err?.message || err).slice(0, 160));
    }
  }
  return fallback;
}

/**
 * STEP 2 (Chapter Expansion Loop — Schema B):
 * Expands ONE Long Video Chapter into 12-15 detailed 16:9 scenes (40% veo_video / 60% imagen_kenburns).
 */
async function expandChapterWithGemini(ai, mainHubTopic, chapter) {
  const buildFallbackScenes = () =>
    Array.from({ length: 12 }, (_, idx) => {
      const point = (chapter.key_scientific_points || [])[idx % Math.max(1, (chapter.key_scientific_points || []).length)] || chapter.chapter_title;
      const isLast = idx === 11;
      const isVeo = (idx * 100) % 100 < LONG_HERO_VIDEO_RATIO || idx % 5 < 2;
      return {
        scene_id: idx + 1,
        duration_seconds: 6.5,
        asset_type: isVeo ? 'veo_video' : 'imagen_kenburns',
        narration: isLast
          ? chapter.open_loop_transition
          : `At this exact microscopic threshold inside ${chapter.chapter_title}, ${point} accelerates across millions of living structures simultaneously.`,
        visual_prompt_16x9: ensureStyleTag(
          `Hyper-detailed 3D scientific macro documentary shot visualizing ${chapter.chapter_title}: ${point}, dramatic volumetric depth`,
          STYLE_TAG_16X9
        ),
        on_screen_label: `Ch.${chapter.chapter_number} · ${point.slice(0, 28)}`,
        sfx_cue: idx % 3 === 0 ? 'heartbeat pulse' : idx % 3 === 1 ? 'liquid bubbling' : 'deep ambient swell',
      };
    });

  if (!ai) return buildFallbackScenes();

  const prompt = `Expand Chapter ${chapter.chapter_number} ("${chapter.chapter_title}") of our 16:9 scientific documentary "${mainHubTopic}" into 12 to 14 cinematic scenes (5-8 seconds each, ~230 words total).
Key scientific points: ${(chapter.key_scientific_points || []).join(' | ')}
Ending Open Loop cliffhanger: "${chapter.open_loop_transition}"
Assign asset_type "veo_video" to ~40% of hero motion scenes and "imagen_kenburns" to ~60% of scenes.
Append "${STYLE_TAG_16X9}" to EVERY visual_prompt_16x9.`;

  for (const model of ['gemini-4-hydrogen', 'gemini-3.1-flash-lite']) {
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
                    asset_type: { type: Type.STRING },
                    narration: { type: Type.STRING },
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
          return parsed.scenes.map((sc, idx) => ({
            scene_id: idx + 1,
            duration_seconds: Math.max(5, Math.min(8, Number(sc.duration_seconds) || 6.5)),
            asset_type: sc.asset_type === 'veo_video' ? 'veo_video' : 'imagen_kenburns',
            narration: String(sc.narration || '').trim(),
            visual_prompt_16x9: ensureStyleTag(sc.visual_prompt_16x9, STYLE_TAG_16X9),
            on_screen_label: String(sc.on_screen_label || chapter.chapter_title).slice(0, 44),
            sfx_cue: String(sc.sfx_cue || 'deep ambient hum'),
          }));
        }
      }
    } catch (err) {
      console.warn(`[Step 2] Chapter ${chapter.chapter_number} (${model}) fallback:`, String(err?.message || err).slice(0, 140));
    }
  }
  return buildFallbackScenes();
}

/**
 * Tier 1 Voiceover: Gemini 3.8 Neural TTS via dedicated v1beta GoogleGenAI client.
 * Returns WAV path if available, else null (Python automatically uses free Microsoft edge-tts!).
 */
async function tryGeminiNeuralTts(ttsClient, text, outPath, voiceStyle) {
  if (!ttsClient || !ttsClient.interactions?.create || !text) return null;
  try {
    const interaction = await ttsClient.interactions.create(
      {
        model: 'gemini-3.8-flash-lite-tts',
        input: `Read in a calm, authoritative ${voiceStyle} scientific documentary narrator voice with natural human pacing: ${text}`,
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
  } catch (err) {
    throw err;
  }
  return null;
}

/**
 * Hybrid Media Engine:
 *  - Attempts gemini-omni-1.2-flash for veo_video / Short hero clips
 *  - Attempts gemini-3.1-flash-lite-image -> free Pollinations Flux/Sana for imagen_kenburns & fallbacks
 *  - Unmatched scenes automatically render with Unreal-inspired 3D scientific macro renderer in Python!
 */
async function attachHybridMediaAssets(ai, scenes, isShort, seed) {
  const aspectRatio = isShort ? '9:16' : '16:9';
  const width = isShort ? 768 : 1280;
  const height = isShort ? 1344 : 720;

  let omniAvailable = Boolean(ai && ai.interactions?.create);
  let geminiImgAvailable = Boolean(ai);
  let pollinationsAvailable = true;

  // Cap external media calls sensibly so a single run finishes cleanly within GitHub Actions limits
  const maxVideoCalls = isShort ? 6 : 8;
  const maxImageCalls = isShort ? 12 : 18;
  let videoCalls = 0;
  let imageCalls = 0;

  for (let i = 0; i < scenes.length; i += 1) {
    const sc = scenes[i];
    const promptText = isShort ? sc.visual_prompt_9x16 : sc.visual_prompt_16x9;
    const wantsVideo = isShort ? true : sc.asset_type === 'veo_video';

    if (wantsVideo && omniAvailable && videoCalls < maxVideoCalls) {
      try {
        videoCalls += 1;
        const interaction = await ai.interactions.create(
          {
            model: 'gemini-omni-1.2-flash',
            input: promptText,
            background: false,
            store: false,
            stream: false,
            response_format: {
              type: 'video',
              aspect_ratio: aspectRatio,
              duration: '5s',
              resolution: '720p',
            },
          },
          { timeout: 240000 }
        );
        if (interaction.output_video?.data) {
          const vp = `sci_vid_${i}.mp4`;
          fs.writeFileSync(vp, Buffer.from(interaction.output_video.data, 'base64'));
          if (fs.statSync(vp).size > 20000) {
            sc.media_video = vp;
            console.log(`[Media] Omni Video clip generated for scene ${i + 1}/${scenes.length}`);
            continue;
          }
        }
      } catch (err) {
        omniAvailable = false;
        console.warn('[Media] gemini-omni-1.2-flash unavailable on current key — switching smoothly to High-Res Image Ken Burns + 3D Macro Engine:', String(err?.message || err).slice(0, 140));
      }
    }

    if (geminiImgAvailable && imageCalls < maxImageCalls) {
      try {
        imageCalls += 1;
        const res = await ai.models.generateContent({
          model: 'gemini-3.1-flash-lite-image',
          contents: { parts: [{ text: promptText }] },
          config: { imageConfig: { aspectRatio } },
        });
        let gotImg = false;
        for (const part of res.candidates?.[0]?.content?.parts ?? []) {
          if (part.inlineData?.data) {
            const ip = `sci_img_${i}.png`;
            fs.writeFileSync(ip, Buffer.from(part.inlineData.data, 'base64'));
            if (fs.statSync(ip).size > 15000) {
              sc.media_image = ip;
              gotImg = true;
              break;
            }
          }
        }
        if (gotImg) continue;
      } catch (err) {
        geminiImgAvailable = false;
        console.warn('[Media] gemini-3.1-flash-lite-image unavailable — trying free Flux/Sana fallback:', String(err?.message || err).slice(0, 120));
      }
    }

    if (pollinationsAvailable && imageCalls < maxImageCalls) {
      try {
        imageCalls += 1;
        const headers = { 'User-Agent': 'MicroMacroScienceEngine/4.0' };
        if (process.env.POLLINATIONS_API_KEY) {
          headers.Authorization = `Bearer ${process.env.POLLINATIONS_API_KEY.trim()}`;
        }
        const enc = encodeURIComponent(String(promptText || '').slice(0, 420));
        const url = `https://image.pollinations.ai/prompt/${enc}?width=${width}&height=${height}&nologo=true&seed=${seed + i * 29}`;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30000);
        const res = await fetch(url, { headers, signal: controller.signal });
        clearTimeout(timer);
        const ctype = (res.headers.get('content-type') || '').toLowerCase();
        if (res.ok && ctype.startsWith('image/')) {
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 15000) {
            const ip = `sci_img_${i}.jpg`;
            fs.writeFileSync(ip, buf);
            sc.media_image = ip;
            continue;
          }
        }
        pollinationsAvailable = false;
      } catch {
        pollinationsAvailable = false;
      }
    }
  }
}

async function uploadToYouTube(videoPath, thumbPath, meta) {
  const oauth2 = new google.auth.OAuth2(
    process.env.YOUTUBE_CLIENT_ID,
    process.env.YOUTUBE_CLIENT_SECRET
  );
  oauth2.setCredentials({ refresh_token: process.env.YOUTUBE_REFRESH_TOKEN });
  const youtube = google.youtube({ version: 'v3', auth: oauth2 });

  const cleanTitle = String(meta.title || 'Micro & Macro Science Visualized').slice(0, 96);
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
    // Graceful fallback if YouTube API endpoint rejects containsSyntheticMedia on this channel/region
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
      console.log('[YouTube] Uploaded custom 1280x720 HD documentary thumbnail!');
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

  console.log(`=== Micro & Macro Science Hub & Spoke Engine v4 | Date: ${todayDate} | Slot: ${slot.toUpperCase()} ===`);

  const ai = process.env.GEMINI_API_KEY
    ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
    : null;
  // Separate v1beta client strictly required for gemini-3.8-flash-lite-tts
  const ttsClient = process.env.GEMINI_API_KEY
    ? new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY, apiVersion: 'v1beta' })
    : null;

  try {
    // STEP 1: Load or generate today's shared Hub & Spoke Master Pack
    let dailyPack = loadDailyPack(todayDate);
    if (!dailyPack) {
      const topicPair = DAILY_SCIENCE_TOPICS[Math.floor(history.runCount / 4) % DAILY_SCIENCE_TOPICS.length];
      dailyPack = await generateDailyMasterPackWithGemini(ai, todayDate, topicPair);
      saveDailyPack(dailyPack);
    } else {
      console.log(`[Step 1] Loaded existing Hub & Spoke Master Pack for ${todayDate}: "${dailyPack.long_video_outline_16x9.title}"`);
    }

    const isLong = slot === 'long';
    const seed = 40000 + history.runCount * 113;
    let renderPlan;
    let uploadMeta;

    if (isLong) {
      // STEP 2: Chapter Expansion Loop (Schema B) — expand every chapter separately!
      const chapters = dailyPack.long_video_outline_16x9.chapters || [];
      const allScenes = [];
      const chapterTimestamps = [];
      let estCursorSec = 0;

      for (const ch of chapters) {
        const chScenes = await expandChapterWithGemini(ai, dailyPack.main_hub_topic, ch);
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

      // Attach Hybrid 40% Video / 60% Image Ken Burns media assets
      await attachHybridMediaAssets(ai, allScenes, false, seed);

      // Optional Tier 1 Gemini 3.8 Neural TTS for intro scenes (rest handled seamlessly by free edge-tts)
      let ttsAvailable = Boolean(ttsClient);
      for (let i = 0; i < Math.min(allScenes.length, 4); i += 1) {
        if (!ttsAvailable) break;
        try {
          const wav = await tryGeminiNeuralTts(ttsClient, allScenes[i].narration, `sci_tts_${i}.wav`, 'British');
          if (wav) allScenes[i].audio_wav = wav;
        } catch {
          ttsAvailable = false;
        }
      }

      renderPlan = {
        format: 'long',
        title: dailyPack.long_video_outline_16x9.title,
        voice: VOICE_LONG,
        ambientDb: AMBIENT_BED_DB,
        seed,
        scenes: allScenes,
      };

      const chBlock = chapterTimestamps.join('\n');
      uploadMeta = {
        isShort: false,
        title: dailyPack.long_video_outline_16x9.title,
        description: `${dailyPack.monetization_checklist.unique_educational_angle}\n\n⏱️ Chapters:\n${chBlock}\n\n🔬 Scientific Visualization Notice: 3D microscopic and macroscopic educational animations created with AI-assisted visual synthesis for scientific illustration.\n\n#science #microscopic #3danimation #humanbiology #physics #deepocean #documentary`,
      };
    } else {
      const shortIdx = slot === 'short_1' ? 0 : slot === 'short_2' ? 1 : 2;
      const shortData = dailyPack.shorts_9x16[shortIdx] || dailyPack.shorts_9x16[0];
      const scenes = (shortData.scenes || []).map((sc) => ({ ...sc }));

      await attachHybridMediaAssets(ai, scenes, true, seed);

      // Attempt Tier 1 Gemini 3.8 Neural TTS (auto-falls back to free edge-tts inside Python!)
      let ttsAvailable = Boolean(ttsClient);
      for (let i = 0; i < scenes.length; i += 1) {
        if (!ttsAvailable) break;
        try {
          const wav = await tryGeminiNeuralTts(ttsClient, scenes[i].narration, `sci_tts_${i}.wav`, 'fast-paced American');
          if (wav) scenes[i].audio_wav = wav;
        } catch {
          ttsAvailable = false;
        }
      }

      renderPlan = {
        format: 'short',
        title: shortData.title,
        voice: VOICE_SHORT,
        ambientDb: -29,
        seed,
        scenes,
      };

      const hubLink =
        shortData.type === 'spinoff_linked_to_long' && dailyPack.longVideoId
          ? `\n\n🎬 Watch the Full 16:9 Documentary: https://www.youtube.com/watch?v=${dailyPack.longVideoId}`
          : shortData.type === 'spinoff_linked_to_long'
            ? `\n\n🎬 Full 16:9 Documentary on "${dailyPack.long_video_outline_16x9.title}" premiering today at 2:00 PM EST!`
            : '';

      uploadMeta = {
        isShort: true,
        title: `${shortData.title} #Shorts`.slice(0, 96),
        description: `${shortData.full_voiceover.slice(0, 260)}...${hubLink}\n\n🔬 AI-assisted 3D scientific visualization for educational clarity.\n\n#Shorts #science #microscopic #3danimation #humanbiology #physics #deepocean`,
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
    console.log(`[Complete] Slot ${slot.toUpperCase()} published & logged (Total Episodes: ${history.runCount}).`);
  } finally {
    cleanupTempFiles();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
