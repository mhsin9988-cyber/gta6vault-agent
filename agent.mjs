/**
 * StickMind Quiz Lab (@StickMindLab0) — 30FPS Interactive Psychology & Visual Quiz Engine (v12.0)
 * Powered by Google AI Pro (Gemini 2.5 Flash Quiz Director) + GitHub Actions
 *
 * BUILT DIRECTLY FROM THE @StickMindLab0 LIVE AUDIT TO BREAK OUT OF 0-VIEW JAIL:
 *  1) Interactive Psychology & Visual Quiz Format: 12 animated visual puzzles (choose_door, spot_liar,
 *     spot_odd, optical_illusion, choice_ab, memory_flash, body_language, brain_age, pipe_logic,
 *     scale_balance, shadow_match, personality_meter) + live 5-sec countdown bar & ticking SFX!
 *  2) 14-Day Anti-Spam Recovery Mode ('artifact_only' default): renders MP4 + zero-clipping HD Thumbnail +
 *     UPLOAD_COPY_PASTE.txt as a downloadable GitHub Artifact so you upload 1 Short/day manually in
 *     YouTube Studio for 14 days to rebuild organic Shorts Feed trust!
 *  3) Safe Auto-Publish Mode ('auto_youtube'): switch anytime after 14 days — enforces word-boundary
 *     clean titles (never clipped mid-word!) and unique per-episode metadata using your existing 4 secrets.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { GoogleGenAI, Type } from '@google/genai';
import { google } from 'googleapis';

const HISTORY_FILE = './history.json';
const DAILY_PACK_FILE = './daily_pack.json';
const RENDERER_FILE = './stickman_render.py';
const EXPORT_DIR = './ready_to_upload';
const STICKMAN_RENDER_PY = "#!/usr/bin/env python3\n\"\"\"\nStickMind Quiz Lab — 30FPS Interactive Psychology & Visual Quiz Engine (v12.0)\n\"\"\"\nimport argparse\nimport asyncio\nimport json\nimport math\nimport os\nimport re\nimport subprocess\nimport sys\nimport wave\nfrom pathlib import Path\n\nimport numpy as np\nfrom PIL import Image, ImageDraw, ImageFont\nfrom scipy import signal\n\nSAMPLE_RATE = 48000\nFPS = 30\n\nFONT_CANDIDATES = [\n    \"/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf\",\n    \"/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf\",\n    \"/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf\",\n]\n\nFONT_CACHE: dict[int, ImageFont.FreeTypeFont] = {}\n\n\ndef load_font(size: int) -> ImageFont.FreeTypeFont:\n    sz = max(12, int(size))\n    if sz in FONT_CACHE:\n        return FONT_CACHE[sz]\n    for path in FONT_CANDIDATES:\n        if os.path.exists(path):\n            try:\n                fnt = ImageFont.truetype(path, sz)\n                FONT_CACHE[sz] = fnt\n                return fnt\n            except Exception:\n                pass\n    fnt = ImageFont.load_default()\n    FONT_CACHE[sz] = fnt\n    return fnt\n\n\ndef run_ffmpeg(args: list[str]) -> None:\n    cmd = [\"ffmpeg\", \"-y\", \"-hide_banner\", \"-loglevel\", \"error\"] + args\n    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)\n    if proc.returncode != 0:\n        raise RuntimeError(f\"FFmpeg failed ({proc.returncode}): {proc.stderr[-800:]}\")\n\n\ndef probe_duration(path: str) -> float:\n    try:\n        out = subprocess.check_output(\n            [\n                \"ffprobe\",\n                \"-v\",\n                \"error\",\n                \"-show_entries\",\n                \"format=duration\",\n                \"-of\",\n                \"default=noprint_wrappers=1:nokey=1\",\n                path,\n            ],\n            text=True,\n        ).strip()\n        val = float(out)\n        return val if val > 0.1 else 0.0\n    except Exception:\n        return 0.0\n\n\ndef decode_audio_to_stereo_f32(path: str) -> np.ndarray:\n    cmd = [\n        \"ffmpeg\",\n        \"-y\",\n        \"-hide_banner\",\n        \"-loglevel\",\n        \"error\",\n        \"-i\",\n        path,\n        \"-ac\",\n        \"2\",\n        \"-ar\",\n        str(SAMPLE_RATE),\n        \"-f\",\n        \"f32le\",\n        \"pipe:1\",\n    ]\n    raw = subprocess.check_output(cmd)\n    if not raw:\n        return np.zeros((0, 2), dtype=np.float32)\n    arr = np.frombuffer(raw, dtype=np.float32)\n    frames = len(arr) // 2\n    return arr[: frames * 2].reshape(frames, 2).copy()\n\n\ndef trim_silence_exact(audio: np.ndarray, threshold: float = 0.014, pad_sec: float = 0.02) -> np.ndarray:\n    if len(audio) == 0:\n        return audio\n    env = np.max(np.abs(audio), axis=1)\n    idx = np.where(env > threshold)[0]\n    if len(idx) == 0:\n        return audio\n    pad = int(pad_sec * SAMPLE_RATE)\n    start = max(0, int(idx[0]) - pad)\n    end = min(len(audio), int(idx[-1]) + pad)\n    return audio[start:end]\n\n\ndef compute_lip_sync_envelope(audio: np.ndarray, total_frames: int) -> np.ndarray:\n    if len(audio) == 0 or total_frames <= 0:\n        return np.zeros(max(1, total_frames), dtype=np.float32)\n    mono = np.mean(np.abs(audio), axis=1)\n    samples_per_frame = max(1, len(mono) // total_frames)\n    env = np.zeros(total_frames, dtype=np.float32)\n    for f in range(total_frames):\n        s0 = f * samples_per_frame\n        s1 = min(len(mono), s0 + samples_per_frame)\n        if s1 > s0:\n            env[f] = float(np.sqrt(np.mean(mono[s0:s1] ** 2)))\n    peak = float(np.percentile(env, 95)) if len(env) else 0.0\n    if peak > 0.005:\n        env = np.clip(env / (peak * 0.92), 0.0, 1.0)\n    else:\n        env[:] = 0.0\n    if total_frames >= 3:\n        env = np.convolve(env, np.array([0.22, 0.56, 0.22], dtype=np.float32), mode=\"same\")\n    return env\n\n\ndef save_wav_stereo(path: str, audio: np.ndarray) -> None:\n    peak = float(np.max(np.abs(audio))) if len(audio) else 0.0\n    if peak > 0.96:\n        audio = audio * (0.94 / peak)\n    pcm = np.clip(audio * 32767.0, -32768.0, 32767.0).astype(np.int16)\n    with wave.open(path, \"wb\") as wf:\n        wf.setnchannels(2)\n        wf.setsampwidth(2)\n        wf.setframerate(SAMPLE_RATE)\n        wf.writeframes(pcm.tobytes())\n\n\nasync def _edge_tts_save(text: str, voice: str, rate: str, out_mp3: str) -> None:\n    import edge_tts\n\n    comm = edge_tts.Communicate(text=text, voice=voice, rate=rate)\n    await comm.save(out_mp3)\n\n\ndef clean_narration_text(raw_text: str) -> str:\n    txt = str(raw_text or \"\").strip()\n    txt = re.sub(r\"\\[[^\\]]*\\]\", \" \", txt)\n    txt = re.sub(r\"\\([^)]*\\)\", \" \", txt)\n    txt = re.sub(r\"^(?:narrator|stickman|host|speaker|voiceover|doctor|quizmaster)\\s*:\\s*\", \"\", txt, flags=re.IGNORECASE)\n    txt = re.sub(r\"^read in a calm[^:]*:\\s*\", \"\", txt, flags=re.IGNORECASE)\n    txt = re.sub(r\"\\s+\", \" \", txt).strip()\n    return txt\n\n\ndef synthesize_scene_voiceover(\n    scene: dict,\n    scene_idx: int,\n    voice: str,\n    is_short: bool,\n    work_dir: Path,\n) -> tuple[np.ndarray, float]:\n    \"\"\"Synthesize engaging quiz host voiceover + preserve exact countdown think-time when requested.\"\"\"\n    provided_wav = scene.get(\"audio_wav\")\n    quiz_phase = str(scene.get(\"quiz_phase\") or \"\").strip().lower()\n    countdown_sec = float(scene.get(\"countdown_seconds\") or (5.0 if quiz_phase == \"countdown\" else 0.0))\n    target_dur = float(scene.get(\"duration_seconds\") or (5.2 if countdown_sec > 0 else (3.6 if is_short else 5.8)))\n    text = clean_narration_text(scene.get(\"narration\") or \"\")\n    word_count = max(1, len(text.split()))\n    max_reasonable_dur = max(7.5, word_count * 0.72 + 3.0)\n\n    audio = np.zeros((0, 2), dtype=np.float32)\n\n    if provided_wav and os.path.exists(provided_wav) and os.path.getsize(provided_wav) > 2000:\n        try:\n            decoded = decode_audio_to_stereo_f32(provided_wav)\n            if 0.35 <= (len(decoded) / SAMPLE_RATE) <= max_reasonable_dur:\n                audio = decoded\n        except Exception:\n            audio = np.zeros((0, 2), dtype=np.float32)\n\n    if len(audio) < SAMPLE_RATE // 4 and text:\n        mp3_path = str(work_dir / f\"tts_{scene_idx:03d}.mp3\")\n        rate = \"+5%\" if is_short else \"+2%\"\n        for attempt in range(3):\n            try:\n                asyncio.run(_edge_tts_save(text, voice, rate, mp3_path))\n                if os.path.exists(mp3_path) and os.path.getsize(mp3_path) > 1000:\n                    audio = decode_audio_to_stereo_f32(mp3_path)\n                    break\n            except Exception as err:\n                if attempt == 2:\n                    print(f\"[TTS] Scene {scene_idx} fallback ({err})\", file=sys.stderr)\n\n    if len(audio) > 0:\n        audio = trim_silence_exact(audio, threshold=0.014, pad_sec=0.025 if is_short else 0.06)\n        dur = len(audio) / SAMPLE_RATE\n        min_dur = max(countdown_sec + 0.2, 2.3 if is_short else 4.2)\n        if countdown_sec > 0 and dur < countdown_sec + 0.35:\n            # Pad clean thinking pause at end of countdown so viewer hears all 5 ticks!\n            min_dur = max(min_dur, countdown_sec + 0.35)\n        if dur < min_dur:\n            pad_n = int((min_dur - dur) * SAMPLE_RATE)\n            audio = np.vstack([audio, np.zeros((pad_n, 2), dtype=np.float32)])\n            dur = len(audio) / SAMPLE_RATE\n        return audio, dur\n\n    dur = max(countdown_sec + 0.2, target_dur, 2.5 if is_short else 4.6)\n    return np.zeros((int(dur * SAMPLE_RATE), 2), dtype=np.float32), dur\n\n\ndef synthesize_sfx_cue(cue_text: str, duration: float, rng: np.random.Generator, countdown_sec: float = 0.0) -> np.ndarray:\n    \"\"\"Synthesize crisp 48kHz stereo Interactive Quiz SFX (5-sec countdown ticks, reveal chimes, buzzers, pops).\"\"\"\n    cue = (cue_text or \"\").lower()\n    n = max(int(duration * SAMPLE_RATE), SAMPLE_RATE // 2)\n    out = np.zeros((n, 2), dtype=np.float32)\n\n    if countdown_sec > 0 or any(k in cue for k in (\"tick\", \"clock\", \"timer\", \"countdown\")):\n        # Crisp TV-game-show ticking pulse every 0.5s with rising pitch on the final 2 seconds!\n        steps = max(2, int(round(duration * 2.0)))\n        for s_idx in range(steps):\n            tick_t = 0.05 + s_idx * 0.50\n            if tick_t >= duration - 0.12:\n                break\n            st = int(tick_t * SAMPLE_RATE)\n            ln = min(int(0.065 * SAMPLE_RATE), n - st)\n            if ln > 80 and st >= 0:\n                lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n                is_major = (s_idx % 2 == 0)\n                base_f = 1280.0 if is_major else 880.0\n                if tick_t > duration - 1.6:\n                    base_f *= 1.25\n                click = (\n                    np.sin(2.0 * np.pi * base_f * lt) * 0.24\n                    + np.sin(2.0 * np.pi * base_f * 2.0 * lt) * 0.09\n                ) * np.exp(-lt * 65.0)\n                out[st : st + ln, 0] += click\n                out[st : st + ln, 1] += click\n    elif any(k in cue for k in (\"reveal\", \"ding\", \"idea\", \"lightbulb\", \"chime\", \"success\", \"trophy\", \"correct\")):\n        # Bright 2-note ascending game-show reveal chord!\n        for offset_s, freq, amp in ((0.0, 880.0, 0.22), (0.09, 1318.51, 0.24), (0.18, 1760.0, 0.18)):\n            st = int(offset_s * SAMPLE_RATE)\n            ln = min(int(0.55 * SAMPLE_RATE), n - st)\n            if ln > 80 and st >= 0:\n                lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n                tone = np.sin(2.0 * np.pi * freq * lt) * np.exp(-lt * 5.2) * amp\n                out[st : st + ln, 0] += tone\n                out[st : st + ln, 1] += tone * 0.96\n    elif any(k in cue for k in (\"pop\", \"bubble\", \"click\", \"check\", \"snap\")):\n        ln = min(int(0.14 * SAMPLE_RATE), n)\n        lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n        f_sweep = 380.0 + 960.0 * np.exp(-lt * 22.0)\n        pop = np.sin(2.0 * np.pi * f_sweep * lt) * np.exp(-lt * 32.0) * 0.28\n        out[:ln, 0] += pop\n        out[:ln, 1] += pop\n    elif any(k in cue for k in (\"buzzer\", \"wrong\", \"error\", \"alert\", \"warning\", \"crash\", \"trap\")):\n        ln = min(int(0.45 * SAMPLE_RATE), n)\n        lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n        buzz = (\n            np.sin(2.0 * np.pi * 155.0 * lt) * 0.18\n            + np.sin(2.0 * np.pi * 232.0 * lt) * 0.12\n        ) * np.exp(-lt * 5.0)\n        out[:ln, 0] += buzz\n        out[:ln, 1] += buzz\n    elif any(k in cue for k in (\"impact\", \"boom\", \"shock\", \"sub-bass\", \"drop\", \"mindblown\")):\n        ln = min(int(0.65 * SAMPLE_RATE), n)\n        lt = np.linspace(0.0, ln / SAMPLE_RATE, ln, dtype=np.float32)\n        drop = np.sin(2.0 * np.pi * (95.0 * np.exp(-lt * 3.0) + 38.0) * lt) * np.exp(-lt * 4.6) * 0.30\n        out[:ln, 0] += drop\n        out[:ln, 1] += drop\n    else:\n        ln = min(int(0.30 * SAMPLE_RATE), n)\n        noise = rng.normal(0.0, 0.13, ln).astype(np.float32)\n        b, a = signal.butter(3, [260 / (SAMPLE_RATE / 2), 2800 / (SAMPLE_RATE / 2)], btype=\"band\")\n        whoosh = signal.lfilter(b, a, noise).astype(np.float32)\n        env = np.sin(np.linspace(0.0, np.pi, ln, dtype=np.float32)) ** 1.5\n        whoosh *= env * 0.28\n        out[:ln, 0] += whoosh * 0.94\n        out[:ln, 1] += whoosh\n\n    fade_n = min(int(0.04 * SAMPLE_RATE), n // 4)\n    if fade_n > 10:\n        fade = np.linspace(1.0, 0.0, fade_n, dtype=np.float32)[:, None]\n        out[-fade_n:] *= fade\n    return out\n\n\ndef synthesize_explainer_bed(total_samples: int, ambient_db: float = -27.5) -> np.ndarray:\n    \"\"\"Synthesize a crisp, tense mystery-quiz pulsing lo-fi background bed under narration.\"\"\"\n    t = np.linspace(0.0, total_samples / SAMPLE_RATE, total_samples, endpoint=False, dtype=np.float32)\n    bar_idx = (np.floor(t / 2.0).astype(np.int32)) % 4\n    roots = np.array([110.00, 130.81, 98.00, 123.47], dtype=np.float32)[bar_idx]\n    fifths = np.array([164.81, 196.00, 146.83, 185.00], dtype=np.float32)[bar_idx]\n    pulse = 0.58 + 0.42 * np.sin(2.0 * np.pi * 2.0 * t)\n    pr = np.cumsum(2.0 * np.pi * roots / SAMPLE_RATE)\n    p5 = np.cumsum(2.0 * np.pi * fifths / SAMPLE_RATE)\n    left = (0.36 * np.sin(pr) + 0.22 * np.sin(p5)) * pulse\n    right = (0.36 * np.sin(pr + 0.15) + 0.22 * np.sin(p5 + 0.28)) * pulse\n    stereo = np.stack([left, right], axis=1).astype(np.float32)\n    gain = 10.0 ** (ambient_db / 20.0)\n    return stereo * gain\n\n\n# ======================================================================================\n# 30FPS INTERACTIVE VISUAL QUIZ & STICKMAN STUDIO ENGINE (CRASH-PROOF GEOMETRY)\n# ======================================================================================\n\nTHEMES = {\n    \"dark_chalkboard\": {\n        \"bg_center\": (22, 30, 48),\n        \"bg_edge\": (9, 13, 22),\n        \"grid\": (38, 50, 76),\n        \"ink\": (248, 250, 252),\n        \"head_fill\": (18, 25, 40),\n        \"shadow\": (5, 8, 14),\n        \"accent\": (250, 204, 21),      # Gold #FACC15\n        \"accent2\": (56, 189, 248),     # Sky #38BDF8\n        \"positive\": (34, 197, 94),     # Emerald #22C55E\n        \"danger\": (244, 63, 94),       # Rose #F43F5E\n        \"purple\": (168, 85, 247),      # Violet #A855F7\n        \"muted\": (148, 163, 184),\n        \"ground\": (71, 85, 105),\n        \"card_bg\": (18, 25, 42),\n        \"card_border\": (56, 74, 108),\n    },\n    \"warm_whiteboard\": {\n        \"bg_center\": (252, 250, 244),\n        \"bg_edge\": (235, 230, 218),\n        \"grid\": (214, 208, 196),\n        \"ink\": (20, 22, 28),\n        \"head_fill\": (255, 254, 250),\n        \"shadow\": (185, 178, 165),\n        \"accent\": (234, 88, 12),\n        \"accent2\": (37, 99, 235),\n        \"positive\": (22, 163, 74),\n        \"danger\": (220, 38, 38),\n        \"purple\": (126, 34, 206),\n        \"muted\": (100, 116, 139),\n        \"ground\": (120, 113, 108),\n        \"card_bg\": (255, 255, 255),\n        \"card_border\": (203, 198, 188),\n    },\n    \"cream_sketch\": {\n        \"bg_center\": (248, 241, 227),\n        \"bg_edge\": (228, 217, 198),\n        \"grid\": (209, 197, 176),\n        \"ink\": (28, 38, 56),\n        \"head_fill\": (253, 249, 240),\n        \"shadow\": (178, 166, 146),\n        \"accent\": (217, 119, 6),\n        \"accent2\": (14, 116, 144),\n        \"positive\": (21, 128, 61),\n        \"danger\": (185, 28, 28),\n        \"purple\": (126, 34, 206),\n        \"muted\": (100, 116, 139),\n        \"ground\": (120, 113, 108),\n        \"card_bg\": (255, 252, 245),\n        \"card_border\": (196, 184, 164),\n    },\n}\n\nBG_CACHE: dict[tuple[str, int, int], Image.Image] = {}\n\n\ndef get_theme_dict(name: str) -> dict:\n    key = str(name or \"dark_chalkboard\").strip().lower()\n    return THEMES.get(key, THEMES[\"dark_chalkboard\"])\n\n\ndef _safe_rounded_rect(\n    draw: ImageDraw.ImageDraw,\n    box: tuple[float, float, float, float],\n    radius: int = 8,\n    fill=None,\n    outline=None,\n    width: int = 1,\n) -> None:\n    \"\"\"Crash-proof rounded rectangle: guarantees x1 >= x0, y1 >= y0, and valid corner radius on every frame.\"\"\"\n    x0, y0, x1, y1 = box\n    xa, xb = (x0, x1) if x0 <= x1 else (x1, x0)\n    ya, yb = (y0, y1) if y0 <= y1 else (y1, y0)\n    bw = xb - xa\n    bh = yb - ya\n    if bw < 2.0 or bh < 2.0:\n        return\n    r = max(0, min(int(radius), int(bw * 0.45), int(bh * 0.45)))\n    draw.rounded_rectangle((xa, ya, xb, yb), radius=r, fill=fill, outline=outline, width=max(1, int(width)))\n\n\ndef _safe_ellipse(\n    draw: ImageDraw.ImageDraw,\n    box: tuple[float, float, float, float],\n    fill=None,\n    outline=None,\n    width: int = 1,\n) -> None:\n    x0, y0, x1, y1 = box\n    xa, xb = (x0, x1) if x0 <= x1 else (x1, x0)\n    ya, yb = (y0, y1) if y0 <= y1 else (y1, y0)\n    if (xb - xa) < 1.0 or (yb - ya) < 1.0:\n        return\n    draw.ellipse((xa, ya, xb, yb), fill=fill, outline=outline, width=max(1, int(width)))\n\n\ndef _thick_line(draw: ImageDraw.ImageDraw, p0: tuple[float, float], p1: tuple[float, float], color: tuple[int, int, int], width: int) -> None:\n    x0, y0 = p0\n    x1, y1 = p1\n    w = max(1, int(width))\n    draw.line((x0, y0, x1, y1), fill=color, width=w)\n    r = max(1, w // 2)\n    _safe_ellipse(draw, (x0 - r, y0 - r, x0 + r, y0 + r), fill=color)\n    _safe_ellipse(draw, (x1 - r, y1 - r, x1 + r, y1 + r), fill=color)\n\n\ndef _draw_centered_text(\n    draw: ImageDraw.ImageDraw,\n    text: str,\n    cx: float,\n    cy: float,\n    font: ImageFont.FreeTypeFont,\n    fill,\n    shadow_fill=None,\n) -> tuple[int, int]:\n    bbox = draw.textbbox((0, 0), text, font=font)\n    tw = bbox[2] - bbox[0]\n    th = bbox[3] - bbox[1]\n    tx = cx - tw * 0.5\n    ty = cy - th * 0.5\n    if shadow_fill is not None:\n        draw.text((tx + 2, ty + 3), text, font=font, fill=shadow_fill)\n    draw.text((tx, ty), text, font=font, fill=fill)\n    return tw, th\n\n\ndef _draw_fitted_headline(\n    draw: ImageDraw.ImageDraw,\n    text: str,\n    x_left: float,\n    y_top: float,\n    max_width: float,\n    max_lines: int,\n    start_size: int,\n    fill,\n    shadow_fill=(6, 9, 15),\n    centered: bool = False,\n) -> float:\n    \"\"\"Wrap & auto-scale headline so ZERO characters ever clip off the edge (fixes thumbnail text cutoff!).\"\"\"\n    words = [w for w in str(text or \"\").strip().upper().split() if w]\n    if not words:\n        return y_top\n\n    chosen_font = load_font(start_size)\n    chosen_lines: list[str] = []\n\n    for sz in range(start_size, 22, -4):\n        fnt = load_font(sz)\n        lines: list[str] = []\n        cur = \"\"\n        for w in words:\n            cand = f\"{cur} {w}\".strip()\n            bb = draw.textbbox((0, 0), cand, font=fnt)\n            if (bb[2] - bb[0]) <= max_width or not cur:\n                cur = cand\n            else:\n                lines.append(cur)\n                cur = w\n        if cur:\n            lines.append(cur)\n        widest = max((draw.textbbox((0, 0), ln, font=fnt)[2] - draw.textbbox((0, 0), ln, font=fnt)[0]) for ln in lines)\n        if len(lines) <= max_lines and widest <= max_width:\n            chosen_font = fnt\n            chosen_lines = lines\n            break\n    else:\n        chosen_font = load_font(24)\n        chosen_lines = [\" \".join(words)[:28]]\n\n    y_cur = y_top\n    for ln in chosen_lines[:max_lines]:\n        bb = draw.textbbox((0, 0), ln, font=chosen_font)\n        lw = bb[2] - bb[0]\n        lh = bb[3] - bb[1]\n        tx = (x_left + (max_width - lw) * 0.5) if centered else x_left\n        if shadow_fill is not None:\n            draw.text((tx + 3, y_cur + 4), ln, font=chosen_font, fill=shadow_fill)\n        draw.text((tx, y_cur), ln, font=chosen_font, fill=fill)\n        y_cur += lh + 12\n    return y_cur\n\n\ndef build_stage_background(theme_name: str, w: int, h: int) -> Image.Image:\n    key = (theme_name, w, h)\n    if key in BG_CACHE:\n        return BG_CACHE[key]\n    th = get_theme_dict(theme_name)\n    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)\n    nx = (xx - w * 0.5) / max(1.0, w * 0.55)\n    ny = (yy - h * 0.42) / max(1.0, h * 0.55)\n    rad = np.clip(np.sqrt(nx * nx + ny * ny), 0.0, 1.35)\n    t = np.clip(rad / 1.25, 0.0, 1.0) ** 1.35\n\n    bg = np.zeros((h, w, 3), dtype=np.float32)\n    for c in range(3):\n        bg[:, :, c] = th[\"bg_center\"][c] * (1.0 - t) + th[\"bg_edge\"][c] * t\n\n    img = Image.fromarray(np.clip(bg, 0, 255).astype(np.uint8), mode=\"RGB\")\n    draw = ImageDraw.Draw(img)\n\n    step = 44 if w >= 700 else 36\n    dot_col = th[\"grid\"]\n    for gy in range(step, h, step):\n        for gx in range(step, w, step):\n            _safe_ellipse(draw, (gx - 1, gy - 1, gx + 1, gy + 1), fill=dot_col)\n\n    pad = 20\n    _safe_rounded_rect(draw, (pad, pad, w - pad, h - pad), radius=24, outline=th[\"card_border\"], width=2)\n    BG_CACHE[key] = img\n    return img\n\n\ndef _ease_out_back(u: float) -> float:\n    u = max(0.0, min(1.0, u))\n    c1 = 1.70158\n    c3 = c1 + 1.0\n    return 1.0 + c3 * ((u - 1.0) ** 3) + c1 * ((u - 1.0) ** 2)\n\n\ndef draw_stickman(\n    draw: ImageDraw.ImageDraw,\n    cx: float,\n    ground_y: float,\n    scale: float,\n    pose: str,\n    emotion: str,\n    t_sec: float,\n    mouth_open: float,\n    th: dict,\n    facing: float = 1.0,\n    tint_color: tuple[int, int, int] | None = None,\n) -> None:\n    \"\"\"Draw expressive 30fps Stickman Quiz Host / Suspect with audio-reactive lip-sync and blinking.\"\"\"\n    ink = tint_color or th[\"ink\"]\n    sw = max(4, int(round(8.5 * scale)))\n    head_r = 44.0 * scale\n    torso_len = 104.0 * scale\n    upper_leg = 54.0 * scale\n    lower_leg = 52.0 * scale\n\n    pose_key = str(pose or \"explaining\").strip().lower()\n    emo_key = str(emotion or \"neutral\").strip().lower()\n\n    breath = math.sin(t_sec * 3.1) * 3.2 * scale\n    bob_y = 0.0\n    stride = 0.0\n    lean_x = 0.0\n\n    if pose_key == \"walking\":\n        stride = math.sin(t_sec * 6.4)\n        bob_y = -abs(math.cos(t_sec * 6.4)) * 8.0 * scale\n        lean_x = 7.0 * facing * scale\n    elif pose_key == \"running\":\n        stride = math.sin(t_sec * 11.0)\n        bob_y = -abs(math.cos(t_sec * 11.0)) * 14.0 * scale\n        lean_x = 18.0 * facing * scale\n    elif pose_key == \"celebrating\":\n        bob_y = -abs(math.sin(t_sec * 7.2)) * 20.0 * scale\n    elif pose_key in (\"stressed\", \"shocked\"):\n        lean_x = math.sin(t_sec * 22.0) * 2.4 * scale\n        bob_y = -2.5 * scale\n    elif pose_key == \"sitting_phone\":\n        lean_x = 10.0 * facing * scale\n        bob_y = 20.0 * scale\n\n    sh_rx = 44.0 * scale\n    sh_ry = 8.0 * scale\n    _safe_ellipse(draw, (cx - sh_rx, ground_y - sh_ry, cx + sh_rx, ground_y + sh_ry), fill=th[\"shadow\"])\n\n    hip_x = cx + lean_x * 0.25\n    hip_y = ground_y - (upper_leg + lower_leg) * 0.92 + bob_y\n    shoulder_x = hip_x + lean_x\n    shoulder_y = hip_y - torso_len + breath\n    head_cx = shoulder_x + lean_x * 0.18 + math.sin(t_sec * 2.4) * 2.0 * scale\n    head_cy = shoulder_y - head_r - 11.0 * scale + math.sin(t_sec * 4.2) * (1.8 * mouth_open * scale)\n\n    # Legs\n    if pose_key in (\"walking\", \"running\"):\n        amp = 34.0 if pose_key == \"running\" else 22.0\n        l_foot = (hip_x + stride * amp * scale, ground_y - max(0.0, stride) * 12.0 * scale)\n        r_foot = (hip_x - stride * amp * scale, ground_y - max(0.0, -stride) * 12.0 * scale)\n        l_knee = ((hip_x + l_foot[0]) * 0.5 + 9.0 * facing * scale, (hip_y + l_foot[1]) * 0.5 - 5.0 * scale)\n        r_knee = ((hip_x + r_foot[0]) * 0.5 + 9.0 * facing * scale, (hip_y + r_foot[1]) * 0.5 - 5.0 * scale)\n    elif pose_key == \"celebrating\":\n        spread = (24.0 + 9.0 * abs(math.sin(t_sec * 7.2))) * scale\n        l_foot = (hip_x - spread, ground_y + bob_y * 0.5)\n        r_foot = (hip_x + spread, ground_y + bob_y * 0.5)\n        l_knee = (hip_x - spread * 0.72, (hip_y + l_foot[1]) * 0.5)\n        r_knee = (hip_x + spread * 0.72, (hip_y + r_foot[1]) * 0.5)\n    else:\n        stance = 22.0 * scale\n        l_foot = (hip_x - stance, ground_y)\n        r_foot = (hip_x + stance, ground_y)\n        l_knee = (hip_x - stance * 0.75, (hip_y + ground_y) * 0.5)\n        r_knee = (hip_x + stance * 0.75, (hip_y + ground_y) * 0.5)\n\n    _thick_line(draw, (hip_x, hip_y), l_knee, ink, sw)\n    _thick_line(draw, l_knee, l_foot, ink, sw)\n    _thick_line(draw, (hip_x, hip_y), r_knee, ink, sw)\n    _thick_line(draw, r_knee, r_foot, ink, sw)\n    _thick_line(draw, (hip_x, hip_y), (shoulder_x, shoulder_y), ink, sw + 1)\n\n    wave = math.sin(t_sec * 4.5)\n    wave2 = math.cos(t_sec * 3.8)\n    if pose_key == \"pointing\":\n        l_elb = (shoulder_x - 34 * facing * scale, shoulder_y + 34 * scale)\n        l_hand = (shoulder_x - 22 * facing * scale, shoulder_y + 64 * scale)\n        r_elb = (shoulder_x + 42 * facing * scale, shoulder_y - 6 * scale + wave * 5 * scale)\n        r_hand = (shoulder_x + 88 * facing * scale, shoulder_y - 42 * scale + wave * 8 * scale)\n    elif pose_key == \"thinking\":\n        l_elb = (shoulder_x - 40 * scale, shoulder_y + 30 * scale)\n        l_hand = (hip_x - 14 * scale, hip_y - 8 * scale)\n        r_elb = (shoulder_x + 36 * facing * scale, shoulder_y + 22 * scale)\n        r_hand = (head_cx + 12 * facing * scale, head_cy + head_r * 0.85 + wave * 3 * scale)\n    elif pose_key == \"celebrating\":\n        l_elb = (shoulder_x - 42 * scale, shoulder_y - 22 * scale + wave * 7 * scale)\n        l_hand = (shoulder_x - 62 * scale, shoulder_y - 74 * scale + wave * 11 * scale)\n        r_elb = (shoulder_x + 42 * scale, shoulder_y - 22 * scale - wave * 7 * scale)\n        r_hand = (shoulder_x + 62 * scale, shoulder_y - 74 * scale - wave * 11 * scale)\n    elif pose_key in (\"stressed\", \"shocked\"):\n        l_elb = (shoulder_x - 52 * scale, shoulder_y - 6 * scale)\n        l_hand = (head_cx - head_r * 0.94, head_cy + 4 * scale + wave * 3 * scale)\n        r_elb = (shoulder_x + 52 * scale, shoulder_y - 6 * scale)\n        r_hand = (head_cx + head_r * 0.94, head_cy + 4 * scale - wave * 3 * scale)\n    elif pose_key == \"facepalm\":\n        l_elb = (shoulder_x - 30 * scale, shoulder_y + 36 * scale)\n        l_hand = (shoulder_x - 38 * scale, shoulder_y + 72 * scale)\n        r_elb = (shoulder_x + 38 * facing * scale, shoulder_y + 10 * scale)\n        r_hand = (head_cx + 4 * facing * scale, head_cy + 2 * scale)\n    elif pose_key == \"crossed_arms\":\n        l_elb = (shoulder_x - 32 * scale, shoulder_y + 30 * scale)\n        l_hand = (shoulder_x + 18 * scale, shoulder_y + 32 * scale)\n        r_elb = (shoulder_x + 32 * scale, shoulder_y + 30 * scale)\n        r_hand = (shoulder_x - 18 * scale, shoulder_y + 36 * scale)\n    else:\n        g_amp = (0.35 + 0.65 * mouth_open) * scale\n        l_elb = (shoulder_x - 38 * scale, shoulder_y + 24 * scale + wave2 * 6 * g_amp)\n        l_hand = (shoulder_x - 68 * scale, shoulder_y + 6 * scale + wave * 16 * g_amp)\n        r_elb = (shoulder_x + 40 * scale, shoulder_y + 18 * scale - wave * 6 * g_amp)\n        r_hand = (shoulder_x + 76 * scale, shoulder_y - 10 * scale - wave2 * 16 * g_amp)\n\n    _thick_line(draw, (shoulder_x, shoulder_y + 6 * scale), l_elb, ink, sw)\n    _thick_line(draw, l_elb, l_hand, ink, sw)\n    _thick_line(draw, (shoulder_x, shoulder_y + 6 * scale), r_elb, ink, sw)\n    _thick_line(draw, r_elb, r_hand, ink, sw)\n\n    hr = max(3, int(7.0 * scale))\n    _safe_ellipse(draw, (l_hand[0] - hr, l_hand[1] - hr, l_hand[0] + hr, l_hand[1] + hr), fill=th[\"head_fill\"], outline=ink, width=max(2, sw // 2))\n    _safe_ellipse(draw, (r_hand[0] - hr, r_hand[1] - hr, r_hand[0] + hr, r_hand[1] + hr), fill=th[\"head_fill\"], outline=ink, width=max(2, sw // 2))\n\n    # Head\n    _safe_ellipse(draw, (head_cx - head_r, head_cy - head_r, head_cx + head_r, head_cy + head_r), fill=th[\"head_fill\"], outline=ink, width=sw)\n\n    # Face (Blinking Eyes, Expressive Eyebrows, Audio-Reactive Lip-Sync Mouth)\n    eye_dx = 14.5 * scale\n    eye_y = head_cy - 6.0 * scale\n    blink_cycle = t_sec % 3.4\n    is_blinking = 3.18 < blink_cycle < 3.32\n    eye_r = (6.4 if emo_key in (\"shocked\", \"mindblown\") else 5.0) * scale\n    eye_shift = (math.sin(t_sec * 5.0) * 4.5 * scale) if emo_key == \"nervous\" else (2.5 * facing * scale)\n\n    for side in (-1, 1):\n        ex = head_cx + side * eye_dx + eye_shift\n        if is_blinking:\n            draw.line((ex - eye_r, eye_y, ex + eye_r, eye_y), fill=ink, width=max(2, int(3.8 * scale)))\n        elif emo_key in (\"happy\", \"celebrating\"):\n            draw.arc((ex - eye_r * 1.4, eye_y - eye_r, ex + eye_r * 1.4, eye_y + eye_r * 1.4), 200, 340, fill=ink, width=max(2, int(4.2 * scale)))\n        else:\n            _safe_ellipse(draw, (ex - eye_r, eye_y - eye_r, ex + eye_r, eye_y + eye_r), fill=ink)\n            sp = max(1.3, 1.8 * scale)\n            _safe_ellipse(draw, (ex - eye_r * 0.32 - sp, eye_y - eye_r * 0.32 - sp, ex - eye_r * 0.32 + sp, eye_y - eye_r * 0.32 + sp), fill=th[\"head_fill\"])\n\n        by = eye_y - 12.0 * scale\n        bw = max(2, int(4.0 * scale))\n        if emo_key == \"angry\":\n            draw.line((ex - 8 * scale, by - side * 5 * scale, ex + 8 * scale, by + side * 4 * scale), fill=ink, width=bw)\n        elif emo_key in (\"stressed\", \"sad\", \"nervous\"):\n            draw.line((ex - 8 * scale, by + side * 4 * scale, ex + 8 * scale, by - side * 4 * scale), fill=ink, width=bw)\n        elif emo_key in (\"curious\", \"smug\"):\n            lift = -5.0 * scale if side == 1 else 2.0 * scale\n            draw.line((ex - 8 * scale, by + lift, ex + 8 * scale, by + lift - 3 * scale), fill=ink, width=bw)\n        elif emo_key in (\"shocked\", \"mindblown\"):\n            draw.arc((ex - 9 * scale, by - 8 * scale, ex + 9 * scale, by + 5 * scale), 200, 340, fill=ink, width=bw)\n\n    my = head_cy + 16.0 * scale\n    mx = head_cx + 2.0 * facing * scale\n    mw = 12.5 * scale\n    if mouth_open > 0.14:\n        mh = (4.2 + 10.5 * mouth_open) * scale\n        _safe_ellipse(draw, (mx - mw * 0.85, my - mh * 0.55, mx + mw * 0.85, my + mh * 0.75), fill=th[\"danger\"], outline=ink, width=max(2, int(3.2 * scale)))\n    else:\n        if emo_key in (\"happy\", \"celebrating\", \"smug\"):\n            draw.arc((mx - mw, my - 8 * scale, mx + mw, my + 8 * scale), 15, 165, fill=ink, width=max(2, int(4.2 * scale)))\n        elif emo_key in (\"shocked\", \"mindblown\"):\n            r_o = 7.0 * scale\n            _safe_ellipse(draw, (mx - r_o, my - r_o, mx + r_o, my + r_o), fill=th[\"danger\"], outline=ink, width=max(2, int(3.2 * scale)))\n        elif emo_key in (\"angry\", \"stressed\", \"sad\", \"nervous\"):\n            draw.arc((mx - mw, my - 2 * scale, mx + mw, my + 13 * scale), 195, 345, fill=ink, width=max(2, int(4.2 * scale)))\n        else:\n            draw.line((mx - mw * 0.75, my + 2 * scale, mx + mw * 0.75, my + 2 * scale), fill=ink, width=max(2, int(3.8 * scale)))\n\n    if emo_key in (\"stressed\", \"shocked\", \"nervous\"):\n        drop_y = head_cy - head_r * 0.45 + ((t_sec * 42.0) % 22.0) * scale\n        drop_x = head_cx + head_r * 1.15\n        draw.polygon(\n            [(drop_x, drop_y - 9 * scale), (drop_x - 5.5 * scale, drop_y + 4 * scale), (drop_x + 5.5 * scale, drop_y + 4 * scale)],\n            fill=th[\"accent2\"],\n        )\n        _safe_ellipse(draw, (drop_x - 5.5 * scale, drop_y, drop_x + 5.5 * scale, drop_y + 9 * scale), fill=th[\"accent2\"])\n    elif emo_key == \"mindblown\":\n        for k in range(6):\n            ang = -math.pi * 0.85 + k * (math.pi * 0.7 / 5.0) + math.sin(t_sec * 6.0) * 0.08\n            r0 = head_r * 1.24\n            r1 = head_r * (1.56 + 0.14 * math.sin(t_sec * 9.0 + k))\n            _thick_line(\n                draw,\n                (head_cx + math.cos(ang) * r0, head_cy + math.sin(ang) * r0),\n                (head_cx + math.cos(ang) * r1, head_cy + math.sin(ang) * r1),\n                th[\"accent\"],\n                max(2, int(4.2 * scale)),\n            )\n\n\ndef draw_countdown_bar(\n    draw: ImageDraw.ImageDraw,\n    x0: float,\n    y0: float,\n    width: float,\n    t_sec: float,\n    countdown_sec: float,\n    th: dict,\n) -> None:\n    \"\"\"Draw a high-tension animated 5-4-3-2-1 neon countdown progress bar that keeps viewers locked on screen!\"\"\"\n    rem = max(0.0, countdown_sec - t_sec)\n    frac = max(0.0, min(1.0, rem / max(0.1, countdown_sec)))\n    bar_h = 26.0\n    col = th[\"danger\"] if frac < 0.34 else (th[\"accent\"] if frac < 0.67 else th[\"accent2\"])\n\n    _safe_rounded_rect(draw, (x0, y0, x0 + width, y0 + bar_h), radius=13, fill=th[\"shadow\"], outline=th[\"card_border\"], width=2)\n    fill_w = max(8.0, (width - 8.0) * frac)\n    _safe_rounded_rect(draw, (x0 + 4.0, y0 + 4.0, x0 + 4.0 + fill_w, y0 + bar_h - 4.0), radius=9, fill=col)\n\n    sec_num = max(1, int(math.ceil(rem))) if rem > 0.05 else 0\n    badge_r = 24.0\n    bx = x0 + width - 10.0\n    by = y0 + bar_h * 0.5\n    pulse = 1.0 + 0.10 * abs(math.sin(t_sec * math.pi * 2.0))\n    _safe_ellipse(draw, (bx - badge_r * pulse, by - badge_r * pulse, bx + badge_r * pulse, by + badge_r * pulse), fill=col, outline=th[\"ink\"], width=3)\n    f_num = load_font(26)\n    _draw_centered_text(draw, str(sec_num) if sec_num > 0 else \"!\", bx, by - 2, f_num, (12, 16, 24))\n\n\ndef draw_visual_quiz_board(\n    draw: ImageDraw.ImageDraw,\n    quiz_type: str,\n    cx: float,\n    cy: float,\n    board_w: float,\n    board_h: float,\n    t_sec: float,\n    pop_scale: float,\n    quiz_phase: str,\n    correct_option: str,\n    options: list[str],\n    stat_badge: str,\n    th: dict,\n) -> None:\n    \"\"\"\n    Draw 12 distinct, high-retention Interactive Psychology & Visual Quiz Boards!\n    Every visual adapts dynamically between 'hook', 'countdown', and 'reveal' phases.\n    \"\"\"\n    sc = max(0.32, min(1.06, pop_scale))\n    bw = board_w * sc\n    bh = board_h * sc\n    x0, y0 = cx - bw * 0.5, cy - bh * 0.5\n    x1, y1 = cx + bw * 0.5, cy + bh * 0.5\n    qtype = str(quiz_type or \"choose_door\").strip().lower()\n    phase = str(quiz_phase or \"countdown\").strip().lower()\n    is_reveal = phase == \"reveal\"\n    ans = str(correct_option or \"B\").strip().upper()[:1]\n    if ans not in (\"A\", \"B\", \"C\", \"D\"):\n        ans = \"B\"\n    opts = [str(o).strip() for o in (options or []) if str(o).strip()]\n    ink = th[\"ink\"]\n\n    # Crisp elevated quiz stage card\n    border_col = th[\"positive\"] if is_reveal else th[\"card_border\"]\n    _safe_rounded_rect(draw, (x0, y0, x1, y1), radius=24, fill=th[\"card_bg\"], outline=border_col, width=4 if is_reveal else 3)\n\n    if qtype == \"choose_door\":\n        # 3 Glowing Psychological Doors (A, B, C)\n        labels = [\"A\", \"B\", \"C\"]\n        colors = [th[\"accent2\"], th[\"accent\"], th[\"purple\"]]\n        symbols = [\"EYE\", \"KEY\", \"CROWN\"]\n        gap = bw * 0.045\n        dw = (bw - gap * 4.0) / 3.0\n        dh = bh * 0.68\n        dy0 = cy - dh * 0.48\n        for idx, lbl in enumerate(labels):\n            dx0 = x0 + gap + idx * (dw + gap)\n            dx1 = dx0 + dw\n            dy1 = dy0 + dh\n            is_win = is_reveal and lbl == ans\n            is_dim = is_reveal and lbl != ans\n            pulse = (1.0 + 0.04 * math.sin(t_sec * 5.0 + idx * 1.4))\n            d_col = th[\"positive\"] if is_win else (th[\"muted\"] if is_dim else colors[idx])\n            _safe_rounded_rect(draw, (dx0, dy0, dx1, dy1), radius=16, fill=th[\"bg_center\"], outline=d_col, width=6 if is_win else 4)\n            # Inner door arch\n            _safe_rounded_rect(draw, (dx0 + 12, dy0 + 14, dx1 - 12, dy1 - 24), radius=12, fill=th[\"shadow\"], outline=d_col, width=2)\n            # Door knob\n            _safe_ellipse(draw, (dx1 - 26, (dy0 + dy1) * 0.52 - 6, dx1 - 14, (dy0 + dy1) * 0.52 + 6), fill=d_col)\n            # Glowing letter badge at top\n            f_let = load_font(int(34 * pulse))\n            _draw_centered_text(draw, lbl, (dx0 + dx1) * 0.5, dy0 + dh * 0.30, f_let, d_col)\n            # Sub-label\n            sub = opts[idx][:12].upper() if idx < len(opts) else symbols[idx]\n            f_sub = load_font(17)\n            _draw_centered_text(draw, sub, (dx0 + dx1) * 0.5, dy1 + 22, f_sub, th[\"positive\"] if is_win else ink)\n            if is_win:\n                _draw_centered_text(draw, \"MATCH!\", (dx0 + dx1) * 0.5, dy0 + dh * 0.68, load_font(20), th[\"positive\"])\n\n    elif qtype == \"spot_liar\":\n        # 3 Expressive Stickman Suspects (A, B, C) — The liar sweats & darts eyes!\n        labels = [\"A\", \"B\", \"C\"]\n        slot_w = bw / 3.0\n        g_y = y1 - bh * 0.18\n        for idx, lbl in enumerate(labels):\n            sx = x0 + slot_w * (idx + 0.5)\n            is_liar = lbl == ans\n            if is_liar:\n                pose, emo = \"stressed\", \"nervous\"\n            elif idx == 0:\n                pose, emo = \"crossed_arms\", \"neutral\"\n            else:\n                pose, emo = \"explaining\", \"happy\"\n            tint = th[\"danger\"] if (is_reveal and is_liar) else (th[\"muted\"] if (is_reveal and not is_liar) else None)\n            if is_reveal and is_liar:\n                _safe_rounded_rect(draw, (sx - slot_w * 0.44, y0 + 16, sx + slot_w * 0.44, y1 - 14), radius=16, fill=(45, 14, 24), outline=th[\"danger\"], width=5)\n            draw_stickman(draw, sx, g_y, min(0.76, bh / 350.0), pose, emo, t_sec + idx * 0.4, 0.25 if not is_liar else 0.75, th, facing=1.0, tint_color=tint)\n            # Suspect badge A/B/C\n            b_col = th[\"danger\"] if (is_reveal and is_liar) else th[\"accent\"]\n            _safe_rounded_rect(draw, (sx - 28, y0 + 22, sx + 28, y0 + 58), radius=10, fill=b_col)\n            _draw_centered_text(draw, lbl, sx, y0 + 38, load_font(26), (12, 16, 24))\n            if is_reveal and is_liar:\n                _draw_centered_text(draw, \"LIAR!\", sx, y1 - 30, load_font(24), th[\"danger\"])\n\n    elif qtype == \"spot_odd\":\n        # 4x3 Grid of Faces where ONE tile has a hidden flipped expression — magnifier reveals it!\n        cols, rows = 4, 3\n        pad_x, pad_y = bw * 0.08, bh * 0.12\n        cell_w = (bw - pad_x * 2) / cols\n        cell_h = (bh - pad_y * 2) / rows\n        odd_r, odd_c = 1, 2\n        if ans == \"A\":\n            odd_r, odd_c = 0, 1\n        elif ans == \"C\":\n            odd_r, odd_c = 2, 3\n        for r in range(rows):\n            for c in range(cols):\n                tx = x0 + pad_x + (c + 0.5) * cell_w\n                ty = y0 + pad_y + (r + 0.5) * cell_h\n                rad = min(cell_w, cell_h) * 0.34\n                is_odd = (r == odd_r and c == odd_c)\n                if is_reveal and is_odd:\n                    pulse = 1.0 + 0.12 * math.sin(t_sec * 8.0)\n                    _safe_ellipse(draw, (tx - rad * 1.45 * pulse, ty - rad * 1.45 * pulse, tx + rad * 1.45 * pulse, ty + rad * 1.45 * pulse), outline=th[\"positive\"], width=6)\n                face_col = th[\"accent\"] if (not is_reveal or is_odd) else th[\"muted\"]\n                _safe_ellipse(draw, (tx - rad, ty - rad, tx + rad, ty + rad), fill=th[\"bg_center\"], outline=face_col, width=4)\n                # Eyes\n                er = max(2.5, rad * 0.14)\n                _safe_ellipse(draw, (tx - rad * 0.34 - er, ty - rad * 0.22 - er, tx - rad * 0.34 + er, ty - rad * 0.22 + er), fill=face_col)\n                _safe_ellipse(draw, (tx + rad * 0.34 - er, ty - rad * 0.22 - er, tx + rad * 0.34 + er, ty - rad * 0.22 + er), fill=face_col)\n                # Mouth: normal smiles, ONE odd tile has a subtle frown/smirk!\n                if is_odd:\n                    draw.arc((tx - rad * 0.36, ty + rad * 0.12, tx + rad * 0.36, ty + rad * 0.55), 195, 345, fill=th[\"danger\"] if is_reveal else face_col, width=4)\n                else:\n                    draw.arc((tx - rad * 0.36, ty - rad * 0.05, tx + rad * 0.36, ty + rad * 0.42), 15, 165, fill=face_col, width=4)\n\n    elif qtype == \"optical_illusion\":\n        # Classic Muller-Lyer Line Length Illusion — animated ruler proves BOTH lines are 100% EQUAL!\n        line_len = bw * 0.44\n        lx0, lx1 = cx - line_len * 0.5, cx + line_len * 0.5\n        ya, yb = cy - bh * 0.20, cy + bh * 0.16\n        wing = bh * 0.13\n        # Line A: inward arrows (looks shorter)\n        _thick_line(draw, (lx0, ya), (lx1, ya), th[\"accent2\"], 7)\n        for sx, d in ((lx0, 1), (lx1, -1)):\n            _thick_line(draw, (sx, ya), (sx + d * wing, ya - wing * 0.75), th[\"ink\"], 5)\n            _thick_line(draw, (sx, ya), (sx + d * wing, ya + wing * 0.75), th[\"ink\"], 5)\n        _draw_centered_text(draw, \"A\", lx0 - 38, ya, load_font(28), th[\"accent2\"])\n        # Line B: outward arrows (looks longer)\n        _thick_line(draw, (lx0, yb), (lx1, yb), th[\"accent\"], 7)\n        for sx, d in ((lx0, -1), (lx1, 1)):\n            _thick_line(draw, (sx, yb), (sx + d * wing, yb - wing * 0.75), th[\"ink\"], 5)\n            _thick_line(draw, (sx, yb), (sx + d * wing, yb + wing * 0.75), th[\"ink\"], 5)\n        _draw_centered_text(draw, \"B\", lx0 - 38, yb, load_font(28), th[\"accent\"])\n        if is_reveal:\n            # Animated vertical proof bars connecting exact endpoints!\n            drop = min(1.0, t_sec / 0.6)\n            bar_y1 = ya - 24 + ((yb + 24) - (ya - 24)) * drop\n            _thick_line(draw, (lx0, ya - 24), (lx0, bar_y1), th[\"positive\"], 5)\n            _thick_line(draw, (lx1, ya - 24), (lx1, bar_y1), th[\"positive\"], 5)\n            _draw_centered_text(draw, \"100% EQUAL LENGTH!\", cx, y1 - 36, load_font(26), th[\"positive\"])\n        else:\n            _draw_centered_text(draw, \"WHICH LINE IS LONGER: A OR B?\", cx, y1 - 36, load_font(22), th[\"muted\"])\n\n    elif qtype == \"choice_ab\":\n        # High-CTR Split-Screen RED vs BLUE Psychological Dilemma + Animated Poll Bars!\n        gap = bw * 0.06\n        cw = (bw - gap * 3.0) * 0.5\n        ch = bh * 0.74\n        cy0 = cy - ch * 0.5\n        ax0 = x0 + gap\n        bx0 = ax0 + cw + gap\n        opt_a = opts[0][:18].upper() if len(opts) > 0 else \"RED: $1M (1% RISK)\"\n        opt_b = opts[1][:18].upper() if len(opts) > 1 else \"BLUE: $50K SAFE\"\n\n        _safe_rounded_rect(draw, (ax0, cy0, ax0 + cw, cy0 + ch), radius=18, fill=(58, 16, 28), outline=th[\"danger\"], width=5)\n        _safe_rounded_rect(draw, (bx0, cy0, bx0 + cw, cy0 + ch), radius=18, fill=(14, 38, 66), outline=th[\"accent2\"], width=5)\n        _draw_centered_text(draw, \"OPTION A\", ax0 + cw * 0.5, cy0 + ch * 0.24, load_font(24), th[\"danger\"])\n        _draw_fitted_headline(draw, opt_a, ax0 + 14, cy0 + ch * 0.42, cw - 28, 2, 24, (255, 255, 255), centered=True)\n        _draw_centered_text(draw, \"OPTION B\", bx0 + cw * 0.5, cy0 + ch * 0.24, load_font(24), th[\"accent2\"])\n        _draw_fitted_headline(draw, opt_b, bx0 + 14, cy0 + ch * 0.42, cw - 28, 2, 24, (255, 255, 255), centered=True)\n\n        # Center VS badge\n        _safe_ellipse(draw, (cx - 28, cy - 28, cx + 28, cy + 28), fill=th[\"accent\"], outline=ink, width=3)\n        _draw_centered_text(draw, \"VS\", cx, cy - 2, load_font(24), (12, 16, 24))\n\n        if is_reveal:\n            grow = min(1.0, t_sec / 0.7)\n            pct_a = int(round(78 * grow))\n            pct_b = int(round(22 * grow))\n            _draw_centered_text(draw, f\"{pct_a}% PICKED A\", ax0 + cw * 0.5, cy0 + ch - 28, load_font(22), th[\"accent\"])\n            _draw_centered_text(draw, f\"{pct_b}% PICKED B\", bx0 + cw * 0.5, cy0 + ch - 28, load_font(22), th[\"positive\"])\n\n    elif qtype == \"memory_flash\":\n        # 4 Colorful Numbered Memory Cards -> Flip to '?' during countdown -> Flip back on reveal!\n        card_cols = [th[\"danger\"], th[\"accent2\"], th[\"positive\"], th[\"accent\"]]\n        card_names = [\"RED\", \"BLUE\", \"GREEN\", \"GOLD\"]\n        gap = bw * 0.04\n        cw = (bw - gap * 5.0) / 4.0\n        ch = bh * 0.58\n        cy0 = cy - ch * 0.48\n        hide_cards = (phase == \"countdown\" and t_sec > 1.35)\n        target_idx = 2 if ans == \"C\" else (1 if ans == \"B\" else 0)\n        for idx in range(4):\n            cx0 = x0 + gap + idx * (cw + gap)\n            is_target = (idx == target_idx)\n            if hide_cards:\n                _safe_rounded_rect(draw, (cx0, cy0, cx0 + cw, cy0 + ch), radius=14, fill=th[\"bg_center\"], outline=th[\"accent\"] if is_target else th[\"card_border\"], width=4 if is_target else 3)\n                _draw_centered_text(draw, \"?\", cx0 + cw * 0.5, cy0 + ch * 0.5, load_font(44), th[\"accent\"] if is_target else th[\"muted\"])\n            else:\n                _safe_rounded_rect(draw, (cx0, cy0, cx0 + cw, cy0 + ch), radius=14, fill=card_cols[idx], outline=ink if (is_reveal and is_target) else th[\"shadow\"], width=6 if (is_reveal and is_target) else 3)\n                _draw_centered_text(draw, str(idx + 1), cx0 + cw * 0.5, cy0 + ch * 0.36, load_font(38), (12, 16, 24))\n                _draw_centered_text(draw, card_names[idx], cx0 + cw * 0.5, cy0 + ch * 0.72, load_font(18), (12, 16, 24))\n        prompt_txt = f\"CARD #{target_idx + 1} WAS {card_names[target_idx]}!\" if is_reveal else (f\"WHAT COLOR WAS CARD #{target_idx + 1}?\" if hide_cards else \"MEMORIZE THESE 4 COLORS!\")\n        _draw_centered_text(draw, prompt_txt, cx, y1 - 36, load_font(22), th[\"positive\"] if is_reveal else th[\"accent\"])\n\n    elif qtype == \"brain_age\":\n        # Stroop Color-Word Conflict Quiz (Read the INK COLOR, not the word!)\n        words = [(\"RED\", th[\"accent2\"]), (\"GREEN\", th[\"danger\"]), (\"BLUE\", th[\"accent\"])]\n        for idx, (w_txt, ink_col) in enumerate(words):\n            wy = y0 + bh * (0.26 + idx * 0.24)\n            _safe_rounded_rect(draw, (x0 + bw * 0.14, wy - 28, x1 - bw * 0.14, wy + 28), radius=14, fill=th[\"bg_center\"], outline=th[\"card_border\"], width=2)\n            _draw_centered_text(draw, w_txt, cx, wy - 2, load_font(36), ink_col)\n        msg = \"ANSWER: BLUE - RED - GOLD!\" if is_reveal else \"SAY THE INK COLOR — NOT THE WORD!\"\n        _draw_centered_text(draw, msg, cx, y1 - 28, load_font(20), th[\"positive\"] if is_reveal else th[\"muted\"])\n\n    elif qtype == \"pipe_logic\":\n        # Iconic Viral \"Which Tank Fills First?\" Visual Water Puzzle (A, B, C)\n        top_w, top_h = bw * 0.28, bh * 0.22\n        tx0, ty0 = cx - top_w * 0.5, y0 + bh * 0.12\n        # Main top tank filling with animated blue water\n        _safe_rounded_rect(draw, (tx0, ty0, tx0 + top_w, ty0 + top_h), radius=10, fill=th[\"bg_center\"], outline=ink, width=4)\n        fill_f = 0.35 + 0.55 * min(1.0, t_sec / 2.5)\n        water_y = ty0 + top_h * (1.0 - fill_f)\n        _safe_rounded_rect(draw, (tx0 + 4, water_y, tx0 + top_w - 4, ty0 + top_h - 4), radius=6, fill=th[\"accent2\"])\n        # Branching pipes to 3 lower tanks A, B, C\n        tank_xs = [x0 + bw * 0.20, cx, x0 + bw * 0.80]\n        tank_lbls = [\"A\", \"B\", \"C\"]\n        tank_y = y1 - bh * 0.36\n        tw_sm, th_sm = bw * 0.20, bh * 0.24\n        for idx, (lx, lbl) in enumerate(zip(tank_xs, tank_lbls)):\n            is_blocked = (lbl != ans and idx == 0)\n            pipe_col = th[\"positive\"] if (is_reveal and lbl == ans) else th[\"accent2\"]\n            _thick_line(draw, (cx, ty0 + top_h), (lx, tank_y - 16), pipe_col, 7)\n            _thick_line(draw, (lx, tank_y - 16), (lx, tank_y), pipe_col, 7)\n            if is_blocked:\n                # Subtle red plug inside Pipe A!\n                mx_p, my_p = (cx + lx) * 0.5, (ty0 + top_h + tank_y - 16) * 0.5\n                _safe_rounded_rect(draw, (mx_p - 12, my_p - 8, mx_p + 12, my_p + 8), radius=3, fill=th[\"danger\"])\n            is_win = is_reveal and lbl == ans\n            _safe_rounded_rect(draw, (lx - tw_sm * 0.5, tank_y, lx + tw_sm * 0.5, tank_y + th_sm), radius=10, fill=th[\"bg_center\"], outline=th[\"positive\"] if is_win else ink, width=5 if is_win else 3)\n            if is_win:\n                _safe_rounded_rect(draw, (lx - tw_sm * 0.5 + 4, tank_y + th_sm * 0.22, lx + tw_sm * 0.5 - 4, tank_y + th_sm - 4), radius=6, fill=th[\"positive\"])\n            _draw_centered_text(draw, lbl, lx, tank_y + th_sm * 0.5, load_font(28), (12, 16, 24) if is_win else ink)\n        _draw_centered_text(draw, f\"TANK {ans} FILLS FIRST!\" if is_reveal else \"WHICH TANK FILLS FIRST?\", cx, y1 - 24, load_font(22), th[\"positive\"] if is_reveal else th[\"accent\"])\n\n    elif qtype == \"body_language\":\n        # Two Stickman Social Cues Side-by-Side (A vs B)\n        lx, rx = x0 + bw * 0.28, x0 + bw * 0.72\n        g_y = y1 - bh * 0.16\n        sc_m = min(0.78, bh / 340.0)\n        _thick_line(draw, (cx, y0 + 24), (cx, y1 - 24), th[\"card_border\"], 3)\n        draw_stickman(draw, lx, g_y, sc_m, \"crossed_arms\", \"nervous\", t_sec, 0.3, th, 1.0, tint_color=th[\"danger\"] if (is_reveal and ans == \"A\") else None)\n        draw_stickman(draw, rx, g_y, sc_m, \"explaining\", \"happy\", t_sec, 0.6, th, -1.0, tint_color=th[\"positive\"] if (is_reveal and ans == \"B\") else None)\n        _safe_rounded_rect(draw, (lx - 32, y0 + 20, lx + 32, y0 + 54), radius=10, fill=th[\"danger\"] if (is_reveal and ans == \"A\") else th[\"accent2\"])\n        _draw_centered_text(draw, \"A\", lx, y0 + 36, load_font(26), (12, 16, 24))\n        _safe_rounded_rect(draw, (rx - 32, y0 + 20, rx + 32, y0 + 54), radius=10, fill=th[\"positive\"] if (is_reveal and ans == \"B\") else th[\"accent\"])\n        _draw_centered_text(draw, \"B\", rx, y0 + 36, load_font(26), (12, 16, 24))\n\n    elif qtype == \"scale_balance\":\n        # Cognitive Bias / Logic Balance Scale\n        tilt = math.sin(t_sec * 2.4) * (0.04 if is_reveal else 0.18)\n        arm = bw * 0.34\n        piv_y = cy - bh * 0.08\n        _thick_line(draw, (cx, y1 - bh * 0.18), (cx, piv_y), th[\"muted\"], 8)\n        _safe_rounded_rect(draw, (cx - 48, y1 - bh * 0.18, cx + 48, y1 - bh * 0.10), radius=6, fill=th[\"muted\"])\n        lx, ly = cx - math.cos(tilt) * arm, piv_y - math.sin(tilt) * arm\n        rx, ry = cx + math.cos(tilt) * arm, piv_y + math.sin(tilt) * arm\n        _thick_line(draw, (lx, ly), (rx, ry), th[\"accent\"], 7)\n        for px, py, lbl, col in ((lx, ly, \"A\", th[\"accent2\"]), (rx, ry, \"B\", th[\"positive\"] if is_reveal else th[\"danger\"])):\n            _thick_line(draw, (px, py), (px, py + 44), th[\"muted\"], 3)\n            _safe_rounded_rect(draw, (px - 44, py + 44, px + 44, py + 94), radius=12, fill=th[\"bg_center\"], outline=col, width=4)\n            _draw_centered_text(draw, lbl, px, py + 68, load_font(28), col)\n\n    elif qtype == \"shadow_match\":\n        # Top Reference Shape + 3 Shadow Options (A, B, C)\n        top_y = y0 + bh * 0.26\n        r_ref = min(bw, bh) * 0.14\n        # Reference crown/star polygon\n        pts_top = [(cx, top_y - r_ref), (cx + r_ref * 0.9, top_y + r_ref * 0.7), (cx, top_y + r_ref * 0.3), (cx - r_ref * 0.9, top_y + r_ref * 0.7)]\n        draw.polygon(pts_top, fill=th[\"accent\"], outline=ink)\n        labels = [\"A\", \"B\", \"C\"]\n        for idx, lbl in enumerate(labels):\n            sx = x0 + bw * (0.20 + idx * 0.30)\n            sy = y1 - bh * 0.28\n            is_win = is_reveal and lbl == ans\n            col = th[\"positive\"] if is_win else th[\"shadow\"]\n            if lbl == ans:\n                pts = [(sx, sy - r_ref * 0.8), (sx + r_ref * 0.72, sy + r_ref * 0.56), (sx, sy + r_ref * 0.24), (sx - r_ref * 0.72, sy + r_ref * 0.56)]\n                draw.polygon(pts, fill=col, outline=th[\"positive\"] if is_win else ink)\n            elif idx == 0:\n                _safe_ellipse(draw, (sx - r_ref * 0.65, sy - r_ref * 0.65, sx + r_ref * 0.65, sy + r_ref * 0.65), fill=col, outline=ink, width=3)\n            else:\n                _safe_rounded_rect(draw, (sx - r_ref * 0.65, sy - r_ref * 0.55, sx + r_ref * 0.65, sy + r_ref * 0.55), radius=8, fill=col, outline=ink, width=3)\n            _draw_centered_text(draw, lbl, sx, y1 - 24, load_font(24), th[\"positive\"] if is_win else th[\"accent\"])\n\n    else:\n        # 'personality_meter' — Animated High-IQ / EQ Trait Reveal Meter!\n        prog = min(1.0, t_sec / 0.85)\n        score = int(round(94 * prog))\n        bar_w = bw * 0.78\n        bar_x0 = cx - bar_w * 0.5\n        bar_y0 = cy - 16\n        _draw_centered_text(draw, f\"BRAIN SCORE: {score}%\", cx, cy - 64, load_font(34), th[\"accent\"])\n        _safe_rounded_rect(draw, (bar_x0, bar_y0, bar_x0 + bar_w, bar_y0 + 38), radius=19, fill=th[\"bg_center\"], outline=th[\"card_border\"], width=3)\n        _safe_rounded_rect(draw, (bar_x0 + 5, bar_y0 + 5, bar_x0 + 5 + max(12.0, (bar_w - 10.0) * 0.94 * prog), bar_y0 + 33), radius=14, fill=th[\"positive\"])\n        badge_txt = (stat_badge or \"TOP 3% OBSERVER\").upper()[:24]\n        _draw_centered_text(draw, badge_txt, cx, cy + 68, load_font(26), th[\"accent2\"])\n\n    # Viral Reveal Stat Pill at top of card\n    if is_reveal and stat_badge:\n        pill_txt = str(stat_badge).strip().upper()[:26]\n        f_p = load_font(20)\n        bb = draw.textbbox((0, 0), pill_txt, font=f_p)\n        pw = min(bw - 30, (bb[2] - bb[0]) + 34)\n        _safe_rounded_rect(draw, (cx - pw * 0.5, y0 - 18, cx + pw * 0.5, y0 + 18), radius=18, fill=th[\"positive\"], outline=ink, width=2)\n        _draw_centered_text(draw, pill_txt, cx, y0 - 1, f_p, (10, 14, 22))\n\n\ndef draw_callout_header(\n    draw: ImageDraw.ImageDraw,\n    text: str,\n    cx: float,\n    y: float,\n    max_width: float,\n    pop_scale: float,\n    th: dict,\n    is_short: bool,\n) -> None:\n    clean = str(text or \"\").strip().upper()[:32]\n    if not clean:\n        return\n    start_sz = 42 if is_short else 34\n    end_y = _draw_fitted_headline(draw, clean, cx - max_width * 0.5, y, max_width, 2, start_sz, th[\"ink\"], shadow_fill=th[\"shadow\"], centered=True)\n    ul_w = min(max_width * 0.65, 280.0) * min(1.0, max(0.2, pop_scale))\n    _thick_line(draw, (cx - ul_w * 0.5, end_y + 2), (cx + ul_w * 0.5, end_y + 2), th[\"accent\"], 5)\n\n\ndef render_stickman_scene_clip(\n    scene: dict,\n    scene_idx: int,\n    duration: float,\n    width: int,\n    height: int,\n    lip_env: np.ndarray,\n    overlay_png: str,\n    is_short: bool,\n    work_dir: Path,\n) -> str:\n    work_w = 720 if is_short else 960\n    work_h = 1280 if is_short else 540\n    total_frames = max(30, int(round(duration * FPS)))\n\n    theme_name = str(scene.get(\"theme\") or \"dark_chalkboard\").strip().lower()\n    th = get_theme_dict(theme_name)\n    base_bg = build_stage_background(theme_name, work_w, work_h)\n\n    pose = str(scene.get(\"pose\") or \"pointing\").strip().lower()\n    emotion = str(scene.get(\"emotion\") or \"curious\").strip().lower()\n    quiz_type = str(scene.get(\"quiz_type\") or scene.get(\"prop\") or \"choose_door\").strip().lower()\n    quiz_phase = str(scene.get(\"quiz_phase\") or (\"reveal\" if scene_idx % 2 == 1 else \"countdown\")).strip().lower()\n    countdown_sec = float(scene.get(\"countdown_seconds\") or (5.0 if quiz_phase == \"countdown\" else 0.0))\n    correct_option = str(scene.get(\"correct_option\") or \"B\").strip().upper()[:1]\n    options = scene.get(\"options\") or []\n    stat_badge = str(scene.get(\"stat_badge\") or \"ONLY 4% GOT THIS RIGHT!\").strip()\n    callout = str(scene.get(\"callout_text\") or scene.get(\"on_screen_label\") or \"\").strip()\n\n    raw_mp4 = str(work_dir / f\"stick_raw_{scene_idx:03d}.mp4\")\n    out_clip = str(work_dir / f\"scene_{scene_idx:03d}.mp4\")\n\n    ff_pipe = subprocess.Popen(\n        [\n            \"ffmpeg\",\n            \"-y\",\n            \"-hide_banner\",\n            \"-loglevel\",\n            \"error\",\n            \"-f\",\n            \"rawvideo\",\n            \"-vcodec\",\n            \"rawvideo\",\n            \"-pix_fmt\",\n            \"rgb24\",\n            \"-s\",\n            f\"{work_w}x{work_h}\",\n            \"-r\",\n            str(FPS),\n            \"-i\",\n            \"-\",\n            \"-an\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"ultrafast\",\n            \"-crf\",\n            \"18\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            raw_mp4,\n        ],\n        stdin=subprocess.PIPE,\n        stdout=subprocess.DEVNULL,\n        stderr=subprocess.PIPE,\n    )\n\n    try:\n        assert ff_pipe.stdin is not None\n        for f in range(total_frames):\n            t_sec = f / float(FPS)\n            pop_u = _ease_out_back(min(1.0, t_sec / 0.25))\n            mouth_open = float(lip_env[min(f, len(lip_env) - 1)]) if len(lip_env) else 0.0\n\n            frame = base_bg.copy()\n            draw = ImageDraw.Draw(frame)\n\n            if is_short:\n                # 9:16 INTERACTIVE VISUAL QUIZ STAGE (720x1280)\n                if callout:\n                    draw_callout_header(draw, callout, work_w * 0.5, 92.0, work_w - 96.0, pop_u, th, is_short=True)\n\n                # Big High-Impact Interactive Visual Quiz Board in Upper-Middle Safe Zone!\n                draw_visual_quiz_board(\n                    draw=draw,\n                    quiz_type=quiz_type,\n                    cx=work_w * 0.5,\n                    cy=465.0,\n                    board_w=work_w - 84.0,\n                    board_h=440.0,\n                    t_sec=t_sec,\n                    pop_scale=pop_u,\n                    quiz_phase=quiz_phase,\n                    correct_option=correct_option,\n                    options=options,\n                    stat_badge=stat_badge,\n                    th=th,\n                )\n\n                # Live 5-Second Countdown Bar right underneath the quiz board!\n                if countdown_sec > 0:\n                    draw_countdown_bar(draw, 72.0, 706.0, work_w - 144.0, t_sec, countdown_sec, th)\n\n                # Expressive Stickman Quiz Host standing cleanly on lower stage (never covered by board!)\n                ground_y = 975.0\n                _thick_line(draw, (64, ground_y + 4), (work_w - 64, ground_y + 4), th[\"ground\"], 4)\n                draw_stickman(draw, work_w * 0.50, ground_y, 0.72, pose, emotion, t_sec, mouth_open, th, facing=1.0)\n            else:\n                # 16:9 WIDESCREEN INTERACTIVE QUIZ STAGE (960x540)\n                ground_y = 468.0\n                _thick_line(draw, (44, ground_y + 4), (work_w - 44, ground_y + 4), th[\"ground\"], 4)\n                draw_stickman(draw, 165.0, ground_y, 0.86, pose, emotion, t_sec, mouth_open, th, facing=1.0)\n                if callout:\n                    draw_callout_header(draw, callout, 610.0, 34.0, 580.0, pop_u, th, is_short=False)\n                draw_visual_quiz_board(\n                    draw=draw,\n                    quiz_type=quiz_type,\n                    cx=610.0,\n                    cy=268.0,\n                    board_w=585.0,\n                    board_h=305.0,\n                    t_sec=t_sec,\n                    pop_scale=pop_u,\n                    quiz_phase=quiz_phase,\n                    correct_option=correct_option,\n                    options=options,\n                    stat_badge=stat_badge,\n                    th=th,\n                )\n                if countdown_sec > 0:\n                    draw_countdown_bar(draw, 330.0, 442.0, 560.0, t_sec, countdown_sec, th)\n\n            ff_pipe.stdin.write(frame.tobytes())\n\n        ff_pipe.stdin.close()\n        stderr_out = ff_pipe.stderr.read().decode(\"utf-8\", errors=\"ignore\") if ff_pipe.stderr else \"\"\n        ret = ff_pipe.wait()\n        if ret != 0:\n            raise RuntimeError(f\"Stickman Quiz FFmpeg pipe failed ({ret}): {stderr_out[-400:]}\")\n    finally:\n        if ff_pipe.stdin and not ff_pipe.stdin.closed:\n            ff_pipe.stdin.close()\n\n    filter_complex = (\n        f\"[0:v]scale={width}:{height}:flags=lanczos,fps={FPS},format=yuv420p[bg];\"\n        f\"[bg][1:v]overlay=0:0:format=auto,format=yuv420p[v]\"\n    )\n    run_ffmpeg(\n        [\n            \"-i\",\n            raw_mp4,\n            \"-loop\",\n            \"1\",\n            \"-i\",\n            overlay_png,\n            \"-filter_complex\",\n            filter_complex,\n            \"-map\",\n            \"[v]\",\n            \"-t\",\n            f\"{duration:.3f}\",\n            \"-an\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"veryfast\",\n            \"-crf\",\n            \"19\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            out_clip,\n        ]\n    )\n    return out_clip\n\n\ndef _draw_centered_outlined_text(\n    draw: ImageDraw.ImageDraw,\n    text: str,\n    y: int,\n    width: int,\n    font: ImageFont.FreeTypeFont,\n    fill: tuple[int, int, int, int],\n    stroke_fill: tuple[int, int, int, int] = (6, 8, 14, 245),\n    stroke_width: int = 6,\n) -> int:\n    bbox = draw.textbbox((0, 0), text, font=font, stroke_width=stroke_width)\n    tw = bbox[2] - bbox[0]\n    th = bbox[3] - bbox[1]\n    x = max(24, (width - tw) // 2)\n    draw.text((x, y + 5), text, font=font, fill=(0, 0, 0, 175), stroke_width=stroke_width + 2, stroke_fill=(0, 0, 0, 175))\n    draw.text((x, y), text, font=font, fill=fill, stroke_width=stroke_width, stroke_fill=stroke_fill)\n    return th\n\n\ndef create_overlay_png(\n    out_path: str,\n    width: int,\n    height: int,\n    is_short: bool,\n    chapter_title: str = \"\",\n    chapter_num: int = 0,\n    hook_kicker: str = \"\",\n    hook_highlight: str = \"\",\n) -> str:\n    overlay = Image.new(\"RGBA\", (width, height), (0, 0, 0, 0))\n    draw = ImageDraw.Draw(overlay)\n\n    if is_short:\n        draw.rectangle((42, 0, 46, 110), fill=(250, 204, 21, 210))\n        brand_font = load_font(22)\n        draw.text((58, 84), \"QUIZ\", font=brand_font, fill=(250, 204, 21, 230))\n\n        kicker_txt = str(hook_kicker or \"\").strip().upper()[:28]\n        highlight_txt = str(hook_highlight or \"\").strip().upper()[:20]\n        if kicker_txt or highlight_txt:\n            scrim_h = int(height * 0.25)\n            grad = np.linspace(0.0, 1.0, scrim_h, dtype=np.float32) ** 1.5\n            alpha_band = np.clip(grad * 185.0, 0, 185).astype(np.uint8)\n            scrim_arr = np.zeros((scrim_h, width, 4), dtype=np.uint8)\n            scrim_arr[:, :, 0] = 8\n            scrim_arr[:, :, 1] = 10\n            scrim_arr[:, :, 2] = 16\n            scrim_arr[:, :, 3] = alpha_band[:, None]\n            overlay.paste(Image.fromarray(scrim_arr, mode=\"RGBA\"), (0, height - scrim_h))\n            draw = ImageDraw.Draw(overlay)\n\n            base_y = height - 415\n            if kicker_txt:\n                k_font = load_font(46 if len(kicker_txt) <= 20 else 38)\n                kh = _draw_centered_outlined_text(\n                    draw, kicker_txt, y=base_y, width=width, font=k_font, fill=(255, 255, 255, 255), stroke_width=5\n                )\n                base_y += kh + 14\n            if highlight_txt:\n                h_font = load_font(74 if len(highlight_txt) <= 13 else 58)\n                _draw_centered_outlined_text(\n                    draw, highlight_txt, y=base_y, width=width, font=h_font, fill=(255, 212, 59, 255), stroke_width=7\n                )\n    else:\n        if chapter_title:\n            ch_font_sm = load_font(22)\n            ch_font_lg = load_font(36)\n            kicker = f\"ROUND {chapter_num:02d}\" if chapter_num > 0 else \"QUIZ ROUND\"\n            title_clean = str(chapter_title).strip()[:48]\n            bx0, by0, bx1, by1 = 54, height - 156, min(width - 54, 1020), height - 46\n            _safe_rounded_rect(draw, (bx0, by0, bx1, by1), radius=18, fill=(10, 14, 24, 224), outline=(250, 204, 21, 220), width=2)\n            _safe_rounded_rect(draw, (bx0 + 16, by0 + 16, bx0 + 24, by1 - 16), radius=4, fill=(250, 204, 21, 255))\n            draw.text((bx0 + 44, by0 + 16), kicker, font=ch_font_sm, fill=(250, 204, 21, 255))\n            draw.text((bx0 + 44, by0 + 48), title_clean, font=ch_font_lg, fill=(255, 255, 255, 255))\n\n    overlay.save(out_path)\n    return out_path\n\n\ndef build_shorts_ass_subtitles(scenes_with_timing: list[tuple[dict, float, float]], ass_path: str) -> str:\n    \"\"\"Crisp bold mobile Quiz captions positioned cleanly in lower-third safe zone (never overlapping board).\"\"\"\n    header = \"\"\"[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\nWrapStyle: 2\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: StickCap,DejaVu Sans,54,&H00FFFFFF,&H0015CCFA,&H00080A10,&H80000000,-1,0,0,0,100,100,0,0,1,5,2,2,88,88,285,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n\"\"\"\n\n    def fmt_ts(sec: float) -> str:\n        cs = int(round(max(0.0, sec) * 100))\n        h = cs // 360000\n        m = (cs % 360000) // 6000\n        s = (cs % 6000) // 100\n        c = cs % 100\n        return f\"{h}:{m:02d}:{s:02d}.{c:02d}\"\n\n    lines = [header]\n    for s_idx, (scene, t_start, t_end) in enumerate(scenes_with_timing):\n        if s_idx == 0 and (scene.get(\"hook_kicker\") or scene.get(\"hook_highlight\")):\n            continue\n        words = clean_narration_text(scene.get(\"narration\") or \"\").split()\n        if not words:\n            continue\n        chunks = []\n        i = 0\n        while i < len(words):\n            rem = len(words) - i\n            chunk_len = 4 if rem >= 6 else (3 if rem >= 4 else rem)\n            chunks.append(\" \".join(words[i : i + chunk_len]))\n            i += chunk_len\n        seg_dur = max(0.32, (t_end - t_start) / max(1, len(chunks)))\n        for idx, chunk in enumerate(chunks):\n            cs = t_start + idx * seg_dur\n            ce = min(t_end, cs + seg_dur)\n            safe_txt = chunk.replace(\"{\", \"\").replace(\"}\", \"\").replace(\"\\\\\", \"\")\n            lines.append(f\"Dialogue: 0,{fmt_ts(cs)},{fmt_ts(ce)},StickCap,,0,0,0,,{safe_txt}\\n\")\n\n    with open(ass_path, \"w\", encoding=\"utf-8\") as fh:\n        fh.writelines(lines)\n    return ass_path\n\n\ndef trim_and_fit_video_clip(\n    media_video: str,\n    overlay_png: str,\n    out_clip: str,\n    duration: float,\n    width: int,\n    height: int,\n    scene: dict,\n) -> bool:\n    clip_dur = probe_duration(media_video)\n    provider = str(scene.get(\"video_provider\") or \"\").lower()\n    is_flow = (\"flow\" in provider) or (\"omni\" in provider)\n    req_start = max(0.0, float(scene.get(\"media_start_sec\") or 0.0))\n\n    seek_sec = 0.0\n    pts_filter = \"\"\n    use_stream_loop = False\n\n    if clip_dur > duration + 0.25:\n        max_start = max(0.0, clip_dur - duration - 0.10)\n        if is_flow:\n            seek_sec = min(req_start, max_start) if req_start > 0.05 else min(0.08, max_start)\n        else:\n            default_offset = min(max_start, clip_dur * 0.15) if clip_dur > duration + 2.0 else 0.0\n            seek_sec = (req_start if req_start > 0.0 else default_offset) % max(0.15, max_start)\n    elif 0.5 < clip_dur < duration:\n        ratio = duration / clip_dur\n        if ratio <= 1.22:\n            pts_filter = f\"setpts={ratio:.4f}*PTS,\"\n        else:\n            use_stream_loop = True\n    else:\n        use_stream_loop = True\n\n    filter_complex = (\n        f\"[0:v]{pts_filter}scale={width}:{height}:force_original_aspect_ratio=increase:flags=lanczos,\"\n        f\"crop={width}:{height},fps={FPS},format=yuv420p[bg];\"\n        f\"[bg][1:v]overlay=0:0:format=auto,format=yuv420p[v]\"\n    )\n\n    video_cmd: list[str] = []\n    if use_stream_loop:\n        video_cmd.extend([\"-stream_loop\", \"-1\"])\n    if seek_sec > 0.05:\n        video_cmd.extend([\"-ss\", f\"{seek_sec:.3f}\"])\n\n    video_cmd.extend(\n        [\n            \"-i\",\n            media_video,\n            \"-loop\",\n            \"1\",\n            \"-i\",\n            overlay_png,\n            \"-filter_complex\",\n            filter_complex,\n            \"-map\",\n            \"[v]\",\n            \"-t\",\n            f\"{duration:.3f}\",\n            \"-an\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"veryfast\",\n            \"-crf\",\n            \"19\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            out_clip,\n        ]\n    )\n    run_ffmpeg(video_cmd)\n    return bool(os.path.exists(out_clip) and os.path.getsize(out_clip) > 15000)\n\n\ndef render_scene_clip(\n    scene: dict,\n    scene_idx: int,\n    duration: float,\n    width: int,\n    height: int,\n    lip_env: np.ndarray,\n    is_short: bool,\n    work_dir: Path,\n) -> tuple[str, str]:\n    out_clip = str(work_dir / f\"scene_{scene_idx:03d}.mp4\")\n    overlay_png = create_overlay_png(\n        str(work_dir / f\"ov_{scene_idx:03d}.png\"),\n        width=width,\n        height=height,\n        is_short=is_short,\n        chapter_title=str(scene.get(\"chapter_title\") or \"\"),\n        chapter_num=int(scene.get(\"chapter_number\") or 0),\n        hook_kicker=str(scene.get(\"hook_kicker\") or \"\") if scene_idx == 0 else \"\",\n        hook_highlight=str(scene.get(\"hook_highlight\") or \"\") if scene_idx == 0 else \"\",\n    )\n\n    media_video = scene.get(\"media_video\")\n    if media_video and os.path.exists(media_video) and os.path.getsize(media_video) > 25000:\n        try:\n            if trim_and_fit_video_clip(media_video, overlay_png, out_clip, duration, width, height, scene):\n                return out_clip, \"google-flow\"\n        except Exception as err:\n            print(f\"[FlowTrim] Scene {scene_idx + 1} fell back to 30fps Visual Quiz ({err})\", file=sys.stderr)\n\n    clip_path = render_stickman_scene_clip(\n        scene=scene,\n        scene_idx=scene_idx,\n        duration=duration,\n        width=width,\n        height=height,\n        lip_env=lip_env,\n        overlay_png=overlay_png,\n        is_short=is_short,\n        work_dir=work_dir,\n    )\n    return clip_path, \"visual-quiz-30fps\"\n\n\ndef xfade_chunk(clips: list[str], durations: list[float], out_path: str, fade_dur: float = 0.12) -> float:\n    if len(clips) == 1:\n        run_ffmpeg([\"-i\", clips[0], \"-c\", \"copy\", out_path])\n        return durations[0]\n\n    inputs: list[str] = []\n    for c in clips:\n        inputs.extend([\"-i\", c])\n\n    filters: list[str] = []\n    running_dur = durations[0]\n    prev_label = \"[0:v]\"\n    for i in range(1, len(clips)):\n        offset = max(0.08, running_dur - fade_dur)\n        next_label = f\"[v{i}]\" if i < len(clips) - 1 else \"[vout]\"\n        filters.append(f\"{prev_label}[{i}:v]xfade=transition=fade:duration={fade_dur:.2f}:offset={offset:.3f}{next_label}\")\n        running_dur = offset + durations[i]\n        prev_label = next_label\n\n    run_ffmpeg(\n        inputs\n        + [\n            \"-filter_complex\",\n            \";\".join(filters),\n            \"-map\",\n            \"[vout]\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"veryfast\",\n            \"-crf\",\n            \"19\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            out_path,\n        ]\n    )\n    return running_dur\n\n\ndef generate_stickman_thumbnail(plan: dict, thumb_out: str) -> None:\n    \"\"\"\n    Generate a ZERO-CLIPPING, Per-Episode Unique 1280x720 High-CTR Visual Quiz Thumbnail!\n    Fixes both defects from live @StickMindLab0 audit:\n      1) Auto-fits headline inside left safe column (never clips off the right edge!)\n      2) Draws the ACTUAL episode's unique interactive puzzle board (doors / suspects / pipes / illusions / A vs B)\n    \"\"\"\n    w, h = 1280, 720\n    th = get_theme_dict(\"dark_chalkboard\")\n    img = build_stage_background(\"dark_chalkboard\", w, h).copy()\n    draw = ImageDraw.Draw(img)\n\n    first_scene = (plan.get(\"scenes\") or [{}])[0]\n    quiz_type = str(plan.get(\"quiz_type\") or first_scene.get(\"quiz_type\") or first_scene.get(\"prop\") or \"choose_door\")\n    thumb_hook = str(plan.get(\"thumbnail_hook\") or first_scene.get(\"hook_highlight\") or plan.get(\"title\") or \"ONLY 1% PASS\").upper()\n    thumb_badge = str(plan.get(\"thumbnail_badge\") or \"5 SEC BRAIN TEST\").upper()[:20]\n\n    # Top-left glowing danger/gold challenge badge\n    _safe_rounded_rect(draw, (52, 48, 442, 108), radius=14, fill=th[\"danger\"], outline=th[\"ink\"], width=3)\n    _draw_centered_text(draw, thumb_badge, 247, 76, load_font(30), (255, 255, 255))\n\n    # Auto-fitted bold headline strictly inside left column (x=52..540 -> ZERO right-edge clipping!)\n    _draw_fitted_headline(draw, thumb_hook, x_left=52, y_top=138, max_width=490, max_lines=3, start_size=76, fill=th[\"accent\"], shadow_fill=(4, 6, 12), centered=False)\n\n    # Expressive Stickman Host peeking bottom-left pointing at the visual puzzle!\n    draw_stickman(draw, 225.0, 675.0, 1.18, \"pointing\", \"mindblown\", 0.35, 0.72, th, facing=1.0)\n\n    # Right half: Episode's UNIQUE Visual Quiz Puzzle Board (countdown state so viewer MUST click!)\n    draw_visual_quiz_board(\n        draw=draw,\n        quiz_type=quiz_type,\n        cx=905.0,\n        cy=375.0,\n        board_w=640.0,\n        board_h=540.0,\n        t_sec=0.8,\n        pop_scale=1.0,\n        quiz_phase=\"countdown\",\n        correct_option=str(first_scene.get(\"correct_option\") or \"B\"),\n        options=first_scene.get(\"options\") or [],\n        stat_badge=\"\",\n        th=th,\n    )\n\n    # Giant floating '?' curiosity circle over puzzle corner\n    _safe_ellipse(draw, (1135, 55, 1245, 165), fill=th[\"accent\"], outline=th[\"ink\"], width=5)\n    _draw_centered_text(draw, \"?\", 1190, 106, load_font(66), (12, 16, 24))\n\n    img.save(thumb_out, quality=95)\n\n\ndef render_viral_short(plan: dict, out_mp4: str, thumb_out: str | None, work_dir: Path) -> tuple[int, int]:\n    scenes = plan.get(\"scenes\") or []\n    voice = str(plan.get(\"voice\") or \"en-US-AndrewMultilingualNeural\")\n    seed = int(plan.get(\"seed\") or 101)\n    rng = np.random.default_rng(seed)\n\n    fade_dur = 0.10\n    clip_paths: list[str] = []\n    clip_durs: list[float] = []\n    audio_segments: list[np.ndarray] = []\n    scenes_with_timing: list[tuple[dict, float, float]] = []\n    cursor = 0.0\n    animated_count = 0\n\n    for idx, scene in enumerate(scenes):\n        quiz_phase = str(scene.get(\"quiz_phase\") or \"\").strip().lower()\n        countdown_sec = float(scene.get(\"countdown_seconds\") or (5.0 if quiz_phase == \"countdown\" else 0.0))\n        vo_audio, dur = synthesize_scene_voiceover(scene, idx, voice, is_short=True, work_dir=work_dir)\n        sfx_audio = synthesize_sfx_cue(str(scene.get(\"sfx_cue\") or (\"tick\" if countdown_sec > 0 else \"pop\")), dur, rng, countdown_sec=countdown_sec)\n        min_len = min(len(vo_audio), len(sfx_audio))\n        sfx_gain = 0.42 if countdown_sec > 0 else 0.28\n        mixed = vo_audio[:min_len] + sfx_audio[:min_len] * sfx_gain\n        audio_segments.append(mixed)\n\n        seg_dur = min_len / SAMPLE_RATE\n        clip_target_dur = seg_dur + (fade_dur if idx < len(scenes) - 1 else 0.0)\n        lip_env = compute_lip_sync_envelope(vo_audio[:min_len], max(30, int(round(clip_target_dur * FPS))))\n\n        clip, mode = render_scene_clip(\n            scene=scene,\n            scene_idx=idx,\n            duration=clip_target_dur,\n            width=1080,\n            height=1920,\n            lip_env=lip_env,\n            is_short=True,\n            work_dir=work_dir,\n        )\n        animated_count += 1\n        print(f\"[Visual Quiz Short] Scene {idx + 1}/{len(scenes)} ({seg_dur:.2f}s | {mode} | board={scene.get('quiz_type') or scene.get('prop')} phase={quiz_phase})\")\n        clip_paths.append(clip)\n        clip_durs.append(clip_target_dur)\n        scenes_with_timing.append((scene, cursor, cursor + seg_dur))\n        cursor += seg_dur\n\n    full_audio = np.vstack(audio_segments) if audio_segments else np.zeros((SAMPLE_RATE * 5, 2), dtype=np.float32)\n    bed = synthesize_explainer_bed(len(full_audio), ambient_db=-29.5)\n    master_audio = trim_silence_exact(full_audio + bed, threshold=0.012, pad_sec=0.008)\n    audio_wav = str(work_dir / \"short_master.wav\")\n    save_wav_stereo(audio_wav, master_audio)\n\n    chunk_size = 8\n    chunk_files: list[str] = []\n    for start in range(0, len(clip_paths), chunk_size):\n        sub_clips = clip_paths[start : start + chunk_size]\n        sub_durs = clip_durs[start : start + chunk_size]\n        c_out = str(work_dir / f\"short_chunk_{start:03d}.mp4\")\n        xfade_chunk(sub_clips, sub_durs, c_out, fade_dur=fade_dur)\n        chunk_files.append(c_out)\n\n    raw_video = str(work_dir / \"short_raw.mp4\")\n    if len(chunk_files) == 1:\n        raw_video = chunk_files[0]\n    else:\n        concat_txt = str(work_dir / \"short_concat.txt\")\n        with open(concat_txt, \"w\", encoding=\"utf-8\") as fh:\n            for cf in chunk_files:\n                fh.write(f\"file '{os.path.abspath(cf)}'\\n\")\n        run_ffmpeg([\"-f\", \"concat\", \"-safe\", \"0\", \"-i\", concat_txt, \"-c\", \"copy\", raw_video])\n\n    ass_path = build_shorts_ass_subtitles(scenes_with_timing, str(work_dir / \"short_caps.ass\"))\n    escaped_ass = ass_path.replace(\"\\\\\", \"/\").replace(\":\", \"\\\\:\")\n\n    run_ffmpeg(\n        [\n            \"-i\",\n            raw_video,\n            \"-i\",\n            audio_wav,\n            \"-vf\",\n            f\"ass='{escaped_ass}'\",\n            \"-map\",\n            \"0:v\",\n            \"-map\",\n            \"1:a\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"medium\",\n            \"-crf\",\n            \"19\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            \"-c:a\",\n            \"aac\",\n            \"-b:a\",\n            \"192k\",\n            \"-shortest\",\n            \"-movflags\",\n            \"+faststart\",\n            out_mp4,\n        ]\n    )\n    if thumb_out:\n        generate_stickman_thumbnail(plan, thumb_out)\n    return animated_count, len(scenes)\n\n\ndef render_long_documentary(plan: dict, out_mp4: str, thumb_out: str | None, work_dir: Path) -> tuple[int, int]:\n    scenes = plan.get(\"scenes\") or []\n    voice = str(plan.get(\"voice\") or \"en-GB-RyanNeural\")\n    ambient_db = float(plan.get(\"ambientDb\") if plan.get(\"ambientDb\") is not None else -27.5)\n    seed = int(plan.get(\"seed\") or 505)\n    rng = np.random.default_rng(seed)\n\n    fade_dur = 0.24\n    clip_paths: list[str] = []\n    clip_durs: list[float] = []\n    audio_segments: list[np.ndarray] = []\n    animated_count = 0\n\n    for idx, scene in enumerate(scenes):\n        quiz_phase = str(scene.get(\"quiz_phase\") or \"\").strip().lower()\n        countdown_sec = float(scene.get(\"countdown_seconds\") or (5.0 if quiz_phase == \"countdown\" else 0.0))\n        vo_audio, dur = synthesize_scene_voiceover(scene, idx, voice, is_short=False, work_dir=work_dir)\n        sfx_audio = synthesize_sfx_cue(str(scene.get(\"sfx_cue\") or (\"tick\" if countdown_sec > 0 else \"reveal\")), dur, rng, countdown_sec=countdown_sec)\n        min_len = min(len(vo_audio), len(sfx_audio))\n        mixed = vo_audio[:min_len] + sfx_audio[:min_len] * (0.38 if countdown_sec > 0 else 0.24)\n        audio_segments.append(mixed)\n\n        seg_dur = min_len / SAMPLE_RATE\n        target_clip_dur = seg_dur + (fade_dur if idx < len(scenes) - 1 else 0.0)\n        lip_env = compute_lip_sync_envelope(vo_audio[:min_len], max(30, int(round(target_clip_dur * FPS))))\n\n        clip, mode = render_scene_clip(\n            scene=scene,\n            scene_idx=idx,\n            duration=target_clip_dur,\n            width=1920,\n            height=1080,\n            lip_env=lip_env,\n            is_short=False,\n            work_dir=work_dir,\n        )\n        animated_count += 1\n        clip_paths.append(clip)\n        clip_durs.append(target_clip_dur)\n\n    chunk_size = 10\n    chunk_files: list[str] = []\n    for start in range(0, len(clip_paths), chunk_size):\n        sub_clips = clip_paths[start : start + chunk_size]\n        sub_durs = clip_durs[start : start + chunk_size]\n        c_out = str(work_dir / f\"chunk_{start:03d}.mp4\")\n        xfade_chunk(sub_clips, sub_durs, c_out, fade_dur=fade_dur)\n        chunk_files.append(c_out)\n\n    raw_video = str(work_dir / \"long_raw.mp4\")\n    if len(chunk_files) == 1:\n        raw_video = chunk_files[0]\n    else:\n        concat_txt = str(work_dir / \"long_concat.txt\")\n        with open(concat_txt, \"w\", encoding=\"utf-8\") as fh:\n            for cf in chunk_files:\n                fh.write(f\"file '{os.path.abspath(cf)}'\\n\")\n        run_ffmpeg([\"-f\", \"concat\", \"-safe\", \"0\", \"-i\", concat_txt, \"-c\", \"copy\", raw_video])\n\n    full_audio = np.vstack(audio_segments) if audio_segments else np.zeros((SAMPLE_RATE * 10, 2), dtype=np.float32)\n    bed = synthesize_explainer_bed(len(full_audio), ambient_db=ambient_db)\n    master_audio = full_audio + bed\n    audio_wav = str(work_dir / \"long_master.wav\")\n    save_wav_stereo(audio_wav, master_audio)\n\n    run_ffmpeg(\n        [\n            \"-i\",\n            raw_video,\n            \"-i\",\n            audio_wav,\n            \"-map\",\n            \"0:v\",\n            \"-map\",\n            \"1:a\",\n            \"-c:v\",\n            \"libx264\",\n            \"-preset\",\n            \"veryfast\",\n            \"-crf\",\n            \"20\",\n            \"-pix_fmt\",\n            \"yuv420p\",\n            \"-c:a\",\n            \"aac\",\n            \"-b:a\",\n            \"192k\",\n            \"-shortest\",\n            \"-movflags\",\n            \"+faststart\",\n            out_mp4,\n        ]\n    )\n\n    if thumb_out:\n        generate_stickman_thumbnail(plan, thumb_out)\n    return animated_count, len(scenes)\n\n\ndef main() -> None:\n    parser = argparse.ArgumentParser(description=\"StickMind Quiz Lab 30FPS Visual Quiz Renderer v12.0\")\n    parser.add_argument(\"--plan\", required=True)\n    parser.add_argument(\"--out\", required=True)\n    parser.add_argument(\"--thumb\", default=\"\")\n    args = parser.parse_args()\n\n    with open(args.plan, \"r\", encoding=\"utf-8\") as fh:\n        plan = json.load(fh)\n\n    work_dir = Path(\"_stick_work\")\n    work_dir.mkdir(exist_ok=True)\n    fmt = str(plan.get(\"format\") or \"short\").lower()\n\n    if fmt == \"long\":\n        done, total = render_long_documentary(plan, args.out, args.thumb or None, work_dir)\n    else:\n        done, total = render_viral_short(plan, args.out, args.thumb or None, work_dir)\n\n    dur = probe_duration(args.out)\n    print(f\"[StickMind Quiz Engine v12.0] Render complete -> {args.out} ({dur:.2f}s | {done}/{total} 30FPS INTERACTIVE VISUAL QUIZ CLIPS)\")\n\n\nif __name__ == \"__main__\":\n    main()\n";

const STYLE_TAG_16X9 = "Widescreen 16:9, hyper-realistic 3D scientific macro animation, Unreal Engine 5 render, dramatic rim lighting, cinematic documentary style, no embedded text.";
const STYLE_TAG_9X16 = "Vertical 9:16, hyper-realistic 3D scientific macro animation, Unreal Engine 5 render, dramatic rim lighting, shallow depth of field, no embedded text.";
const SERIES_EPISODES = [{"id":"s1-e01","season":1,"episode":1,"seasonName":"Psychology Mind Tests","badge":"S1·E01 · SPOT THE LIAR","subject":"Body Language Lie Detection Quiz (5-Second Visual Test)","organMotion":"neural_pulse","defaultPose":"pointing","defaultProp":"spot_liar","defaultTheme":"dark_chalkboard","correctOption":"B","thumbnailHook":"SPOT THE LIAR","thumbnailBadge":"ONLY 4% PASS","domain":"human-biology","short3Domain":"human-biology","hub":"Spot the Liar in 5 Seconds: 7 Body Language Psychology Tests","short1Title":"Spot the Liar in 5 Seconds (96% Fail This)","short1HookKicker":"ONLY 4% SPOT","short1HookHighlight":"THE REAL LIAR","short2Title":"Which Smile Is Fake? 5-Second Psychology Quiz","short2HookKicker":"5-SECOND TEST","short2HookHighlight":"FAKE SMILE?","short3Title":"Pick 1 Door: What Your Brain Secretly Fears","short3HookKicker":"CHOOSE 1 DOOR","short3HookHighlight":"SUBCONSCIOUS TEST","viralShort":"Pick 1 Door in 3 Seconds: What Your Subconscious Mind Is Hiding Right Now","stockQueries":["spot the liar","body language quiz","psychology test","micro expression"],"anatomyVisualFocus":"Three animated stickman suspects A, B, and C side by side on a dark slate quiz stage with a glowing 5-second countdown timer and micro-expression tells"},{"id":"s1-e02","season":1,"episode":2,"seasonName":"Psychology Mind Tests","badge":"S1·E02 · PICK 1 DOOR","subject":"Subconscious Personality Door Quiz (3 Hidden Archetypes)","organMotion":"neural_pulse","defaultPose":"thinking","defaultProp":"choose_door","defaultTheme":"dark_chalkboard","correctOption":"B","thumbnailHook":"PICK 1 DOOR","thumbnailBadge":"PSYCHOLOGY TEST","domain":"human-biology","short3Domain":"human-biology","hub":"Choose 1 Door: 5 Subconscious Psychology Tests About You","short1Title":"Pick 1 Door — What Your Subconscious Is Hiding","short1HookKicker":"CHOOSE FAST","short1HookHighlight":"DOOR A, B OR C?","short2Title":"Are You an Overthinker? 3-Second Brain Test","short2HookKicker":"3-SECOND QUIZ","short2HookHighlight":"OVERTHINKER?","short3Title":"Red Button vs Blue Button: Psychology Dilemma","short3HookKicker":"WOULD YOU PRESS","short3HookHighlight":"RED OR BLUE?","viralShort":"Red Button ($1M, 1% Risk) vs Blue Button ($50K Safe): What Your Choice Reveals","stockQueries":["choose a door","personality test","subconscious mind","psychology quiz"],"anatomyVisualFocus":"Three tall glowing neon doors labeled A (Eye), B (Key), and C (Crown) on a sleek dark quiz studio board with live timer"},{"id":"s1-e03","season":1,"episode":3,"seasonName":"Psychology Mind Tests","badge":"S1·E03 · MANIPULATION TEST","subject":"Would You Fall for This Dark Psychology Trick?","organMotion":"neural_pulse","defaultPose":"explaining","defaultProp":"choice_ab","defaultTheme":"dark_chalkboard","correctOption":"A","thumbnailHook":"WOULD YOU FALL?","thumbnailBadge":"92% GET TRICKED","domain":"human-biology","short3Domain":"human-biology","hub":"Can You Beat These 6 Dark Psychology Manipulation Traps?","short1Title":"Would You Fall for This Manipulation Trick?","short1HookKicker":"92% FALL FOR","short1HookHighlight":"THIS MIND TRAP","short2Title":"The Silent Pause Trick: How Would You React?","short2HookKicker":"TEST YOURSELF","short2HookHighlight":"SILENT PAUSE","short3Title":"Spot the Fake Friend in 5 Seconds (Quiz)","short3HookKicker":"5-SECOND QUIZ","short3HookHighlight":"FAKE FRIEND?","viralShort":"Spot the Fake Friend in 5 Seconds Using This Real Psychology Signal","stockQueries":["manipulation quiz","dark psychology","choice dilemma","mental trap"],"anatomyVisualFocus":"High-contrast Red vs Blue split-screen dilemma cards with animated VS badge and percentage vote bars"},{"id":"s1-e04","season":1,"episode":4,"seasonName":"Psychology Mind Tests","badge":"S1·E04 · MEMORY FLASH","subject":"3-Second Visual Memory Test (Only 2% Score 100%)","organMotion":"neural_pulse","defaultPose":"shocked","defaultProp":"memory_flash","defaultTheme":"dark_chalkboard","correctOption":"C","thumbnailHook":"ONLY 2% PASS","thumbnailBadge":"MEMORY QUIZ","domain":"human-biology","short3Domain":"human-biology","hub":"Test Your Photographic Memory: 7 Rapid Visual Flash Tests","short1Title":"Only 2% Pass This 3-Second Visual Memory Test","short1HookKicker":"DON’T BLINK","short1HookHighlight":"3-SEC MEMORY","short2Title":"Which Color Was Card #3? Brain Focus Check","short2HookKicker":"EYES LOCKED","short2HookHighlight":"CARD #3 COLOR?","short3Title":"Can Your Brain Beat the Stroop Color Trap?","short3HookKicker":"94% FAIL THIS","short3HookHighlight":"STROOP TRAP","viralShort":"Say the Ink Color Not the Word: Why 94% of Adults Fail in 5 Seconds","stockQueries":["memory test","visual flash quiz","focus test","brain age"],"anatomyVisualFocus":"Four bright numbered color cards flipping over into mystery question-mark tiles during a 5-second countdown"},{"id":"s1-e05","season":1,"episode":5,"seasonName":"Psychology Mind Tests","badge":"S1·E05 · STROOP TRAP","subject":"The Stroop Effect: Brain Age & Focus Speed Quiz","organMotion":"neural_pulse","defaultPose":"pointing","defaultProp":"brain_age","defaultTheme":"dark_chalkboard","correctOption":"B","thumbnailHook":"94% FAIL THIS","thumbnailBadge":"BRAIN AGE TEST","domain":"human-biology","short3Domain":"human-biology","hub":"How Old Is Your Brain? 6 Fast Stroop & Reaction Tests","short1Title":"94% Fail This 5-Second Stroop Brain Test","short1HookKicker":"SAY THE COLOR","short1HookHighlight":"NOT THE WORD!","short2Title":"What Is Your Real Brain Age? 10-Second Quiz","short2HookKicker":"BRAIN AGE","short2HookHighlight":"SPEED TEST","short3Title":"Spot the Odd Face Before Time Runs Out","short3HookKicker":"5 SECONDS LEFT","short3HookHighlight":"SPOT THE ODD","viralShort":"Find the One Different Face in 5 Seconds: Only Sharp Eyes Spot It","stockQueries":["stroop test","brain age quiz","reaction speed","focus challenge"],"anatomyVisualFocus":"Bold color-word conflict cards (RED in blue ink, GREEN in red ink) pulsing above an animated countdown bar"},{"id":"s1-e06","season":1,"episode":6,"seasonName":"Psychology Mind Tests","badge":"S1·E06 · BODY LANGUAGE","subject":"Who Is Secretly Faking Confidence? (Visual Quiz)","organMotion":"neural_pulse","defaultPose":"explaining","defaultProp":"body_language","defaultTheme":"dark_chalkboard","correctOption":"A","thumbnailHook":"WHO IS FAKING?","thumbnailBadge":"BODY LANGUAGE","domain":"human-biology","short3Domain":"human-biology","hub":"Read Anyone in 5 Seconds: 7 Body Language Visual Quizzes","short1Title":"Who Is Secretly Faking Confidence? A or B?","short1HookKicker":"SPOT THE TELL","short1HookHighlight":"PERSON A OR B?","short2Title":"Does This Person Secretly Dislike You? (Quiz)","short2HookKicker":"PSYCHOLOGY CUE","short2HookHighlight":"CHECK THE FEET","short3Title":"Which Tank Fills First? 91% Get Tricked","short3HookKicker":"IQ PIPE PUZZLE","short3HookHighlight":"TANK A, B OR C?","viralShort":"Which Tank Fills First? Look Closely at Pipe A Before You Guess","stockQueries":["body language test","social psychology","confidence cues","visual quiz"],"anatomyVisualFocus":"Split-stage body language comparison showing Stickman A with defensive crossed posture vs Stickman B with open calm posture"},{"id":"s1-e07","season":1,"episode":7,"seasonName":"Psychology Mind Tests","badge":"S1·E07 · MILLION DILEMMA","subject":"The $1M vs Safe Money Cognitive Bias Dilemma","organMotion":"heartbeat","defaultPose":"thinking","defaultProp":"choice_ab","defaultTheme":"dark_chalkboard","correctOption":"B","thumbnailHook":"$1M OR $50K?","thumbnailBadge":"87% PICK WRONG","domain":"human-biology","short3Domain":"human-biology","hub":"5 Money Psychology Dilemmas That Expose Your Brain Bias","short1Title":"$1 Million (1% Risk) vs $50K Safe: Which Wins?","short1HookKicker":"HARD CHOICE","short1HookHighlight":"$1M OR $50K?","short2Title":"Doubling Penny vs $1 Million: Quick Math Trap","short2HookKicker":"5-SECOND TRAP","short2HookHighlight":"PENNY OR $1M?","short3Title":"Can You Spot the Equal Lines Optical Illusion?","short3HookKicker":"YOUR EYES LIE","short3HookHighlight":"A OR B LONGER?","viralShort":"Which Line Is Longer: A or B? Why 97% of Human Brains Get Fooled","stockQueries":["money dilemma","risk bias","psychology choice","decision quiz"],"anatomyVisualFocus":"Red vs Blue high-stakes choice panels with live ticking timer and animated crowd poll reveal"},{"id":"s1-e08","season":1,"episode":8,"seasonName":"Psychology Mind Tests","badge":"S1·E08 · OPTICAL TRAP","subject":"97% Fall for This Line Length Optical Illusion","organMotion":"neural_pulse","defaultPose":"shocked","defaultProp":"optical_illusion","defaultTheme":"dark_chalkboard","correctOption":"B","thumbnailHook":"YOUR EYES LIE","thumbnailBadge":"97% FOOLED","domain":"physics","short3Domain":"physics","hub":"7 Optical Illusions That Break Your Brain in 5 Seconds","short1Title":"Which Line Is Longer? 97% Fail This Illusion","short1HookKicker":"97% GET TRICKED","short1HookHighlight":"LINE A OR B?","short2Title":"Why Your Brain Literally Invents Fake Sizes","short2HookKicker":"OPTICAL QUIZ","short2HookHighlight":"BRAIN GLITCH","short3Title":"Match the Real Shadow in 5 Seconds (Visual IQ)","short3HookKicker":"5-SEC VISUAL IQ","short3HookHighlight":"REAL SHADOW?","viralShort":"Only 5% Spot the Real Shadow on Their First Try — Can You Beat It?","stockQueries":["optical illusion quiz","muller lyer","brain glitch","eye test"],"anatomyVisualFocus":"Crisp animated Muller-Lyer optical illusion with vertical neon green proof bars sliding down on reveal"},{"id":"s1-e09","season":1,"episode":9,"seasonName":"Psychology Mind Tests","badge":"S1·E09 · SPOT THE ODD","subject":"Find the Hidden Odd Face in 5 Seconds (Observer IQ)","organMotion":"neural_pulse","defaultPose":"pointing","defaultProp":"spot_odd","defaultTheme":"dark_chalkboard","correctOption":"B","thumbnailHook":"FIND THE ODD","thumbnailBadge":"5 SEC EYE TEST","domain":"human-biology","short3Domain":"human-biology","hub":"Spot the Odd One Out: 8 Visual Eye & Focus Challenges","short1Title":"Find the Hidden Odd Face in 5 Seconds (IQ)","short1HookKicker":"SHARP EYES ONLY","short1HookHighlight":"SPOT THE ODD!","short2Title":"Only Top 3% Observers Catch This Tiny Detail","short2HookKicker":"DON’T BLINK","short2HookHighlight":"TINY DETAIL","short3Title":"Which Side Is Heavier? 5-Second Logic Scale","short3HookKicker":"LOGIC SCALE","short3HookHighlight":"SIDE A OR B?","viralShort":"Which Side Tips Down First? 89% of Smart Adults Answer Too Fast","stockQueries":["spot the difference","odd one out","eye test","observation quiz"],"anatomyVisualFocus":"4x3 neon emoji/face grid where a single subtle frown hides among smiles until a pulsing green ring locks onto it"},{"id":"s1-e10","season":1,"episode":10,"seasonName":"Psychology Mind Tests","badge":"S1·E10 · PIPE PUZZLE","subject":"Which Tank Fills First? Classic Visual Logic Riddle","organMotion":"cellular_flow","defaultPose":"thinking","defaultProp":"pipe_logic","defaultTheme":"dark_chalkboard","correctOption":"B","thumbnailHook":"WHICH FILLS 1ST?","thumbnailBadge":"91% GET TRICKED","domain":"physics","short3Domain":"physics","hub":"Which Tank Fills First? 6 Viral Visual Logic Puzzles","short1Title":"Which Tank Fills First? 91% Miss Pipe A!","short1HookKicker":"91% GET FOOLED","short1HookHighlight":"TANK A, B OR C?","short2Title":"Look Twice at the Pipes: 5-Second Logic Check","short2HookKicker":"LOOK CLOSER","short2HookHighlight":"HIDDEN BLOCK!","short3Title":"What Is Your Real Emotional IQ? 3-Sec Test","short3HookKicker":"EQ SCORE TEST","short3HookHighlight":"TOP 3% MIND?","viralShort":"Check Your Emotional Intelligence Score in 30 Seconds (Interactive Quiz)","stockQueries":["which tank fills first","pipe puzzle","visual riddle","iq test"],"anatomyVisualFocus":"Animated top blue water tank pouring down branching pipes toward tanks A, B, and C with a hidden red plug blocking pipe A"},{"id":"s1-e11","season":1,"episode":11,"seasonName":"Psychology Mind Tests","badge":"S1·E11 · DARK TRAIT QUIZ","subject":"Spot the Hidden Psychopath Trait in 3 Choices","organMotion":"heartbeat","defaultPose":"shocked","defaultProp":"choose_door","defaultTheme":"dark_chalkboard","correctOption":"C","thumbnailHook":"SPOT THE TRAIT","thumbnailBadge":"DARK PSYCHOLOGY","domain":"human-biology","short3Domain":"human-biology","hub":"Dark Psychology Quiz: Can You Spot All 6 Hidden Traits?","short1Title":"Spot the Hidden Manipulation Trait in 5 Secs","short1HookKicker":"DARK PSYCHOLOGY","short1HookHighlight":"A, B OR C?","short2Title":"The Classic Moral Riddle: What Would You Do?","short2HookKicker":"MORAL TEST","short2HookHighlight":"YOUR ANSWER?","short3Title":"Spot the Lying Suspect Before Time Runs Out","short3HookKicker":"CATCH THE LIE","short3HookHighlight":"SUSPECT A, B, C","viralShort":"One of These 3 Suspects Is Lying — Look at Their Eyes for 5 Seconds","stockQueries":["dark psychology test","moral dilemma","personality riddle","spot the liar"],"anatomyVisualFocus":"Three glowing psychological choice doors with intense ticking timer and bold archetype reveal"},{"id":"s1-e12","season":1,"episode":12,"seasonName":"Psychology Mind Tests","badge":"S1·E12 · EQ SCORE TEST","subject":"Your Real Emotional Intelligence Score (5-Round Quiz)","organMotion":"breathing","defaultPose":"celebrating","defaultProp":"personality_meter","defaultTheme":"dark_chalkboard","correctOption":"B","thumbnailHook":"CHECK YOUR EQ","thumbnailBadge":"5-ROUND TEST","domain":"human-biology","short3Domain":"human-biology","hub":"What Is Your Real Emotional Intelligence? 5-Question Test","short1Title":"Check Your Real Emotional IQ in 30 Seconds","short1HookKicker":"RATE YOUR MIND","short1HookHighlight":"EQ SCORE QUIZ","short2Title":"Are You a Rare Strategist? 5-Second Choice","short2HookKicker":"MIND TYPE","short2HookHighlight":"TOP 3% RARITY?","short3Title":"3-Second Color Memory Flash: Did You Pass?","short3HookKicker":"MEMORY CHECK","short3HookHighlight":"DID YOU PASS?","viralShort":"Memorize These 4 Cards in 3 Seconds — Most People Forget Card #2","stockQueries":["emotional intelligence quiz","personality score","brain meter","psychology test"],"anatomyVisualFocus":"Glowing neon Brain Score progress meter filling dynamically up to 94% with TOP 3% OBSERVER badge"},{"id":"s2-e01","season":2,"episode":13,"seasonName":"Visual Brain Riddles","badge":"S2·E13 · SHADOW MATCH","subject":"Match the Exact Shadow in 5 Seconds (Spatial IQ)","organMotion":"neural_pulse","defaultPose":"pointing","defaultProp":"shadow_match","defaultTheme":"dark_chalkboard","correctOption":"B","thumbnailHook":"REAL SHADOW?","thumbnailBadge":"ONLY 5% PASS","domain":"physics","short3Domain":"physics","hub":"Match the True Shadow: 7 Spatial IQ Visual Brain Teasers","short1Title":"Which Shadow Is Real? Only 5% Spot It Fast","short1HookKicker":"SPATIAL IQ","short1HookHighlight":"SHADOW A, B, C?","short2Title":"Your Brain Flips Shapes Automatically (Test)","short2HookKicker":"BRAIN TRICK","short2HookHighlight":"LOOK TWICE!","short3Title":"Spot the Fake Alibi in 5 Seconds (Riddle)","short3HookKicker":"DETECTIVE QUIZ","short3HookHighlight":"WHO LIED?","viralShort":"Detective Riddle: Which Suspect Gave the Impossible Alibi in 5 Seconds?","stockQueries":["shadow match","spatial iq","visual puzzle","brain teaser"],"anatomyVisualFocus":"Glowing golden reference shape above three silhouette options A, B, and C with live countdown bar"},{"id":"s2-e02","season":2,"episode":14,"seasonName":"Visual Brain Riddles","badge":"S2·E14 · LOGIC SCALE","subject":"Cognitive Reflection Trap: Intuition vs Logic Scale","organMotion":"neural_pulse","defaultPose":"thinking","defaultProp":"scale_balance","defaultTheme":"dark_chalkboard","correctOption":"B","thumbnailHook":"89% GET FOOLED","thumbnailBadge":"IQ LOGIC TRAP","domain":"physics","short3Domain":"physics","hub":"The 3-Question IQ Test That Tricks 89% of College Grads","short1Title":"89% Fail This 1-Line Logic Riddle — Try It","short1HookKicker":"LOGIC TRAP","short1HookHighlight":"DON’T RUSH!","short2Title":"Intuition vs Logic: Why Fast Brains Miss This","short2HookKicker":"BRAIN BIAS","short2HookHighlight":"SIDE A OR B?","short3Title":"Which Tank Fills First? Hard Mode Pipe Test","short3HookKicker":"HARD MODE","short3HookHighlight":"PIPE PUZZLE","viralShort":"Hard Mode Pipe Riddle: Spot the Blocked Valve Before the 5-Sec Timer Hits Zero","stockQueries":["logic scale","cognitive reflection test","brain bias","iq riddle"],"anatomyVisualFocus":"Animated tipping golden balance scale comparing Option A intuitive guess vs Option B logical truth"},{"id":"s2-e03","season":2,"episode":15,"seasonName":"Visual Brain Riddles","badge":"S2·E15 · EAGLE EYE","subject":"Eagle-Eye Detail Challenge (Spot the Glitch in 5s)","organMotion":"neural_pulse","defaultPose":"shocked","defaultProp":"spot_odd","defaultTheme":"dark_chalkboard","correctOption":"C","thumbnailHook":"EAGLE EYE TEST","thumbnailBadge":"TOP 1% VISION","domain":"human-biology","short3Domain":"human-biology","hub":"Eagle-Eye Visual Challenge: 8 Hard Spot-the-Odd Tests","short1Title":"Eagle-Eye Test: Find the Hidden Glitch in 5s","short1HookKicker":"TOP 1% EYES","short1HookHighlight":"FIND THE GLITCH","short2Title":"Why Most People Scan Grids the Wrong Way","short2HookKicker":"EYE HACK","short2HookHighlight":"SCAN FASTER","short3Title":"Pick 1 Door: Which Instinct Rules Your Life?","short3HookKicker":"CHOOSE FAST","short3HookHighlight":"3 DOORS TEST","viralShort":"Pick 1 of These 3 Doors Instantly — It Reveals How You Handle Pressure","stockQueries":["eagle eye test","spot the odd","focus grid","visual challenge"],"anatomyVisualFocus":"High-contrast 12-tile visual face grid with a single subtle anomaly revealed by a pulsing emerald ring"},{"id":"s2-e04","season":2,"episode":16,"seasonName":"Visual Brain Riddles","badge":"S2·E16 · WATER LOGIC","subject":"Gravity & Water Flow Logic Quiz (Tricky Valve Edition)","organMotion":"cellular_flow","defaultPose":"explaining","defaultProp":"pipe_logic","defaultTheme":"dark_chalkboard","correctOption":"C","thumbnailHook":"PIPE TRAP QUIZ","thumbnailBadge":"ONLY 9% RIGHT","domain":"physics","short3Domain":"physics","hub":"Only 9% Solve All 5 Water & Gravity Visual Logic Traps","short1Title":"Only 9% Pick the Right Tank in 5 Seconds","short1HookKicker":"91% MISS THIS","short1HookHighlight":"TANK A, B OR C?","short2Title":"Spot the Blocked Pipe Before Time Runs Out","short2HookKicker":"5-SECOND CHECK","short2HookHighlight":"CHECK PIPE A!","short3Title":"Body Language Test: Who Is Actually Nervous?","short3HookKicker":"SPOT THE NERVE","short3HookHighlight":"PERSON A OR B?","viralShort":"Who Is Secretly Nervous? Spot the Psychology Tell in 5 Seconds","stockQueries":["water pipe riddle","gravity quiz","logic puzzle","visual brain teaser"],"anatomyVisualFocus":"Animated blue water flowing down 3 branching pipes into labeled tanks A, B, and C with hidden valve plug"},{"id":"s2-e05","season":2,"episode":17,"seasonName":"Visual Brain Riddles","badge":"S2·E17 · BLIND SPOT","subject":"Optical Blind Spot Test: How Easily Are You Fooled?","organMotion":"neural_pulse","defaultPose":"shocked","defaultProp":"optical_illusion","defaultTheme":"dark_chalkboard","correctOption":"A","thumbnailHook":"BRAIN GLITCH?","thumbnailBadge":"OPTICAL QUIZ","domain":"physics","short3Domain":"physics","hub":"6 Visual Illusions That Expose Your Brain’s Hidden Blind Spot","short1Title":"Can Your Eyes Beat This 5-Second Illusion?","short1HookKicker":"OPTICAL TRAP","short1HookHighlight":"BEAT THE TRICK","short2Title":"Why Arrows Trick Your Brain’s Distance Radar","short2HookKicker":"MIND ILLUSION","short2HookHighlight":"100% EQUAL!","short3Title":"Stroop Speed Run: Beat 95% of Adults Today","short3HookKicker":"SPEED RUN","short3HookHighlight":"SAY THE INK!","viralShort":"Stroop Color Speed Test: Read All 3 Ink Colors Before the Bar Hits Zero","stockQueries":["blind spot test","optical illusion","visual trick","brain quiz"],"anatomyVisualFocus":"Bold glowing illusion lines with animated green measurement proof lines dropping into place on reveal"},{"id":"s2-e06","season":2,"episode":18,"seasonName":"Visual Brain Riddles","badge":"S2·E18 · FLASH RECALL","subject":"Short-Term Recall Limit: The 4-Card Memory Test","organMotion":"neural_pulse","defaultPose":"thinking","defaultProp":"memory_flash","defaultTheme":"dark_chalkboard","correctOption":"A","thumbnailHook":"FLASH MEMORY","thumbnailBadge":"3-SEC CHALLENGE","domain":"human-biology","short3Domain":"human-biology","hub":"How Sharp Is Your Short-Term Memory? 6 Visual Flash Tests","short1Title":"Memorize All 4 Cards in 3 Seconds — Ready?","short1HookKicker":"FLASH TEST","short1HookHighlight":"CARD #1 COLOR?","short2Title":"Why Your Brain Drops Details After 2 Seconds","short2HookKicker":"MEMORY QUIZ","short2HookHighlight":"TEST RECALL","short3Title":"Would You Take Guaranteed Cash or 10x Risk?","short3HookKicker":"RISK DILEMMA","short3HookHighlight":"OPTION A OR B?","viralShort":"Guaranteed $100K vs 50% Chance at $1 Million: What Psychology Predicts","stockQueries":["memory flash test","working memory","recall quiz","focus challenge"],"anatomyVisualFocus":"Four bright color-coded memory cards flipping to mystery question marks while the 5-second timer counts down"},{"id":"s2-e07","season":2,"episode":19,"seasonName":"Visual Brain Riddles","badge":"S2·E19 · RISK DILEMMA","subject":"Risk vs Reward: The Choice That Splits 80% of People","organMotion":"heartbeat","defaultPose":"explaining","defaultProp":"choice_ab","defaultTheme":"dark_chalkboard","correctOption":"A","thumbnailHook":"80% PICK WRONG","thumbnailBadge":"CHOICE QUIZ","domain":"human-biology","short3Domain":"human-biology","hub":"5 Impossible Psychological Dilemmas (See Where You Rank)","short1Title":"Option A vs B: The Choice That Splits 80%","short1HookKicker":"CHOOSE NOW","short1HookHighlight":"80% PICK THIS","short2Title":"Why Humans Hate Losing 2x More Than Winning","short2HookKicker":"LOSS AVERSION","short2HookHighlight":"BRAIN BIAS","short3Title":"Spot the Liar in 5 Seconds (Hard Edition)","short3HookKicker":"HARD EDITION","short3HookHighlight":"SPOT THE LIAR","viralShort":"Hard Edition Lie Test: Which of These 3 Stickmen Is Hiding the Truth?","stockQueries":["choice dilemma","loss aversion","psychology quiz","poll test"],"anatomyVisualFocus":"Bold Red vs Blue decision panels with ticking countdown and animated 78% vs 22% audience split"},{"id":"s2-e08","season":2,"episode":20,"seasonName":"Visual Brain Riddles","badge":"S2·E20 · MASTER QUIZ","subject":"Final Master Mind Challenge: Lie + Logic + Illusion","organMotion":"neural_pulse","defaultPose":"celebrating","defaultProp":"personality_meter","defaultTheme":"dark_chalkboard","correctOption":"B","thumbnailHook":"TOP 1% MIND?","thumbnailBadge":"FINAL BOSS QUIZ","domain":"human-biology","short3Domain":"human-biology","hub":"The Ultimate 5-Round Psychology & Visual IQ Master Test","short1Title":"Pass All 3 Visual Traps = Top 1% Mind Score","short1HookKicker":"FINAL BOSS","short1HookHighlight":"TOP 1% SCORE?","short2Title":"Comment Your Score: How Many Did You Beat?","short2HookKicker":"SCORE CHECK","short2HookHighlight":"3 OUT OF 3?","short3Title":"Match the Shadow in 5 Seconds (Bonus Round)","short3HookKicker":"BONUS ROUND","short3HookHighlight":"MATCH SHADOW","viralShort":"Bonus Visual IQ Round: Match the True Shadow Before the Timer Hits Zero","stockQueries":["master mind test","iq score quiz","final challenge","psychology trivia"],"anatomyVisualFocus":"Neon Brain Score reveal gauge + multi-round visual quiz badges with golden celebratory highlights"}];

const VOICE_LONG = (process.env.SCIENCE_VOICE_LONG || 'en-GB-RyanNeural').trim();
const VOICE_SHORT = (process.env.SCIENCE_VOICE_SHORT || 'en-US-AndrewMultilingualNeural').trim();
const AMBIENT_BED_DB = Number(process.env.AMBIENT_BED_DB || '-27.5');
const AI_DISCLOSURE = (process.env.AI_DISCLOSURE || 'true').trim().toLowerCase() !== 'false';
const AUTO_THUMBNAIL = (process.env.AUTO_THUMBNAIL || 'true').trim().toLowerCase() !== 'false';
const VISIBILITY = (process.env.UPLOAD_VISIBILITY || 'public').trim();
const PUBLISH_MODE = (process.env.PUBLISH_MODE || 'artifact_only').trim().toLowerCase();

// Current active 2026 Gemini models only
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
  'crossed_arms',
  'versus_split',
];

const VALID_EMOTIONS = [
  'neutral',
  'happy',
  'curious',
  'shocked',
  'stressed',
  'nervous',
  'angry',
  'smug',
  'mindblown',
];

const VALID_QUIZ_TYPES = [
  'choose_door',
  'spot_liar',
  'spot_odd',
  'optical_illusion',
  'choice_ab',
  'memory_flash',
  'body_language',
  'brain_age',
  'pipe_logic',
  'scale_balance',
  'shadow_match',
  'personality_meter',
];

const VALID_PHASES = ['hook', 'countdown', 'reveal', 'outro'];
const VALID_THEMES = ['dark_chalkboard', 'warm_whiteboard', 'cream_sketch'];

const QUIZ_DIRECTOR_INSTRUCTION = `You are a viral Interactive Psychology & Visual Quiz Director for YouTube Shorts and Long-Form Mind Tests (targeting high-retention USA/UK audiences).

Your job is to output STRICT JSON interactive quiz scripts that force viewers to STOP scrolling in the first 1.5 seconds, think during a 5-second visual countdown, react to the reveal, and COMMENT their answer/score below.

CRITICAL RULES:
1. SHORTS STRUCTURE (6 to 7 crisp interactive scenes = 28-38 seconds total — high replay & 100%+ retention!):
   - Scene 1 (quiz_phase: "hook", countdown_seconds: 0): Instant 1.5-sec challenge hook! NEVER start with "Most people don't know" or greetings. Jump straight into the test (e.g., "Only four percent of people spot the real liar in five seconds—look closely at A, B, or C!").
   - Scene 2 (quiz_phase: "countdown", countdown_seconds: 5, sfx_cue: "tick"): State the exact visual clue to look for while the 5-second timer counts down.
   - Scene 3 (quiz_phase: "reveal", countdown_seconds: 0, sfx_cue: "reveal"): Announce the exact winning option (A, B, or C) and the fascinating psychology reason behind it!
   - Scene 4 (quiz_phase: "countdown", countdown_seconds: 5, sfx_cue: "tick"): Round 2 quick-fire visual twist test with a second 5-second timer!
   - Scene 5 (quiz_phase: "reveal", countdown_seconds: 0, sfx_cue: "reveal"): Round 2 answer + surprising psychological insight!
   - Scene 6 (quiz_phase: "outro", countdown_seconds: 0, sfx_cue: "pop"): Strong comment trigger ("Did you score zero, one, or two out of two? Comment your score right now!").
2. VISUAL QUIZ ENUMS:
   - quiz_type: one of [choose_door, spot_liar, spot_odd, optical_illusion, choice_ab, memory_flash, body_language, brain_age, pipe_logic, scale_balance, shadow_match, personality_meter]
   - quiz_phase: one of [hook, countdown, reveal, outro]
   - correct_option: one of ["A", "B", "C"]
   - pose: one of [explaining, pointing, thinking, walking, running, shocked, stressed, celebrating, facepalm, sitting_phone, crossed_arms, versus_split]
   - emotion: one of [neutral, happy, curious, shocked, stressed, nervous, angry, smug, mindblown]
   - callout_text: 2 to 4 bold UPPERCASE words (e.g., "SPOT THE LIAR!", "5 SECONDS LEFT", "ANSWER: B!", "COMMENT SCORE!").
   - stat_badge: short viral reveal badge (e.g., "ONLY 4% GOT THIS!", "96% FOOLED!").
3. CLEAN TITLES: Keep every title strictly under 62 characters so it NEVER gets truncated mid-word.
4. Output valid JSON ONLY.`;

function getEstDateString() {
  const now = new Date(Date.now() - 5 * 3600 * 1000);
  return now.toISOString().slice(0, 10);
}

function trimTitleClean(raw, maxLen = 62) {
  const clean = String(raw || '5-Second Psychology Quiz').replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const cut = clean.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 24 ? cut.slice(0, lastSpace) : cut).replace(/[:\-–—,|]+$/, '').trim();
}

function cleanNarrationLine(text) {
  return String(text || '')
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/^(?:narrator|stickman|host|speaker|voiceover|doctor|quizmaster)\s*:\s*/i, '')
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
    const qPhase = normalizeChoice(sc.quiz_phase, VALID_PHASES, i === 0 ? 'hook' : i % 2 === 1 ? 'countdown' : 'reveal');
    const qType = normalizeChoice(sc.quiz_type || sc.prop, VALID_QUIZ_TYPES, defaults?.quiz_type || VALID_QUIZ_TYPES[i % VALID_QUIZ_TYPES.length]);
    const cdSec = qPhase === 'countdown' ? Math.max(4, Math.min(6, Number(sc.countdown_seconds || 5))) : 0;
    const ansRaw = String(sc.correct_option || defaults?.correct_option || 'B').trim().toUpperCase().slice(0, 1);
    const correct_option = ['A', 'B', 'C'].includes(ansRaw) ? ansRaw : 'B';

    out.push({
      ...sc,
      scene_id: out.length + 1,
      narration: cleanNarr,
      quiz_type: qType,
      prop: qType,
      quiz_phase: qPhase,
      countdown_seconds: cdSec,
      correct_option,
      options: Array.isArray(sc.options) ? sc.options.map((x) => String(x).trim()).filter(Boolean).slice(0, 3) : [],
      stat_badge: String(sc.stat_badge || 'ONLY 4% GOT THIS!').trim().slice(0, 26),
      pose: normalizeChoice(sc.pose, VALID_POSES, defaults?.pose || 'pointing'),
      emotion: normalizeChoice(sc.emotion, VALID_EMOTIONS, qPhase === 'reveal' ? 'mindblown' : 'curious'),
      theme: normalizeChoice(sc.theme, VALID_THEMES, defaults?.theme || 'dark_chalkboard'),
      callout_text: String(sc.callout_text || sc.on_screen_label || '').trim().toUpperCase().slice(0, 28),
      sfx_cue: qPhase === 'countdown' ? 'tick' : (qPhase === 'reveal' ? 'reveal' : String(sc.sfx_cue || 'pop').trim()),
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
      parsed.pack_version === 12 &&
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
    if (ev === (process.env.LONG_CRON || '').trim()) return 'long';
    if (ev === (process.env.SHORT1_CRON || '').trim()) return 'short_1';
  }
  return 'short_1';
}

function buildFallbackDailyPack(todayDate, ep) {
  const baseTheme = ep.defaultTheme || 'dark_chalkboard';
  const mainQuiz = ep.defaultProp || 'spot_liar';
  const altQuiz = mainQuiz === 'choose_door' ? 'optical_illusion' : (mainQuiz === 'spot_liar' ? 'spot_odd' : 'choose_door');
  const ans = ep.correctOption || 'B';

  const makeQuizShort = (title, kicker, highlight, qType1, qType2, ans1) => {
    const rows = [
      {
        narration: `Stop scrolling! Only four percent of people pass this five second ${ep.subject.toLowerCase()} challenge.`,
        quiz_type: qType1,
        quiz_phase: 'hook',
        countdown_seconds: 0,
        correct_option: ans1,
        options: ['OPTION A', 'OPTION B', 'OPTION C'],
        stat_badge: 'ONLY 4% PASS!',
        pose: 'shocked',
        emotion: 'shocked',
        theme: baseTheme,
        callout_text: kicker.slice(0, 22),
        sfx_cue: 'impact',
      },
      {
        narration: 'Look closely at the visual clues on screen right now and lock in your answer before the timer hits zero!',
        quiz_type: qType1,
        quiz_phase: 'countdown',
        countdown_seconds: 5,
        correct_option: ans1,
        options: ['OPTION A', 'OPTION B', 'OPTION C'],
        stat_badge: '5 SECONDS!',
        pose: 'pointing',
        emotion: 'curious',
        theme: baseTheme,
        callout_text: 'ROUND 1: 5 SECONDS!',
        sfx_cue: 'tick',
      },
      {
        narration: `Time is up! The correct answer is ${ans1} — your brain normally ignores this subtle psychological cue when rushing.`,
        quiz_type: qType1,
        quiz_phase: 'reveal',
        countdown_seconds: 0,
        correct_option: ans1,
        options: ['OPTION A', 'OPTION B', 'OPTION C'],
        stat_badge: `ANSWER: ${ans1} (ONLY 4%!)`,
        pose: 'celebrating',
        emotion: 'mindblown',
        theme: baseTheme,
        callout_text: `ANSWER IS ${ans1}!`,
        sfx_cue: 'reveal',
      },
      {
        narration: 'Ready for Round Two? Ninety percent of smart adults get tricked on this second visual test—watch closely!',
        quiz_type: qType2,
        quiz_phase: 'countdown',
        countdown_seconds: 5,
        correct_option: 'B',
        options: ['CHOICE A', 'CHOICE B', 'CHOICE C'],
        stat_badge: '90% FAIL ROUND 2',
        pose: 'thinking',
        emotion: 'curious',
        theme: baseTheme,
        callout_text: 'ROUND 2: HARD MODE',
        sfx_cue: 'tick',
      },
      {
        narration: 'The answer is B! Most people react on impulse instead of checking the hidden detail right in front of them.',
        quiz_type: qType2,
        quiz_phase: 'reveal',
        countdown_seconds: 0,
        correct_option: 'B',
        options: ['CHOICE A', 'CHOICE B', 'CHOICE C'],
        stat_badge: 'TOP 10% OBSERVER!',
        pose: 'explaining',
        emotion: 'smug',
        theme: baseTheme,
        callout_text: 'ROUND 2 ANSWER: B',
        sfx_cue: 'reveal',
      },
      {
        narration: 'Be honest—did you score zero, one, or two out of two? Drop your score in the comments right now!',
        quiz_type: 'personality_meter',
        quiz_phase: 'outro',
        countdown_seconds: 0,
        correct_option: 'B',
        options: [],
        stat_badge: 'COMMENT YOUR SCORE!',
        pose: 'pointing',
        emotion: 'happy',
        theme: baseTheme,
        callout_text: 'COMMENT YOUR SCORE!',
        sfx_cue: 'pop',
      },
    ];
    return rows.map((r, idx) => ({ scene_id: idx + 1, duration_seconds: r.countdown_seconds ? 5.3 : 3.8, ...r }));
  };

  return {
    pack_version: 12,
    daily_date: todayDate,
    series_id: ep.id,
    series_season: ep.season,
    series_episode: ep.episode,
    series_badge: ep.badge,
    default_pose: ep.defaultPose || 'pointing',
    default_prop: mainQuiz,
    default_theme: baseTheme,
    correct_option: ans,
    thumbnail_hook: ep.thumbnailHook || 'ONLY 1% PASS',
    thumbnail_badge: ep.thumbnailBadge || '5 SEC MIND TEST',
    main_hub_topic: ep.hub,
    independent_viral_topic: ep.viralShort,
    monetization_checklist: {
      scientific_accuracy_verified: true,
      requires_ai_disclosure_checkbox: true,
      unique_educational_angle: `${ep.badge} — Interactive 30fps Visual Psychology Quiz with live 5-second countdowns and psychological explanations.`,
    },
    long_video_outline_16x9: {
      title: trimTitleClean(ep.hub, 62),
      estimated_duration_minutes: 6.5,
      chapters: [
        { chapter_number: 1, chapter_title: `Round 1: Warm-Up (${ep.thumbnailHook})`, key_points: ['First visual psychology clue', '5-second live countdown', 'Why 80% fall for the decoy'], open_loop_transition: 'That was just the warm-up—Round 2 drops the pass rate below twenty percent.' },
        { chapter_number: 2, chapter_title: 'Round 2: The Subconscious Door Test', key_points: ['Choose Door A, B, or C instantly', 'What each instinct reveals', 'Hidden personality archetype'], open_loop_transition: 'Keep track of your score because Round 3 exposes an optical glitch in your vision.' },
        { chapter_number: 3, chapter_title: 'Round 3: Optical Brain-Blindness Trap', key_points: ['Line length illusion challenge', '5-second visual check', 'Live ruler proof reveal'], open_loop_transition: 'If you passed Round 3, try surviving the 3-second flash memory challenge next.' },
        { chapter_number: 4, chapter_title: 'Round 4: 3-Second Flash Memory Check', key_points: ['Memorize 4 color-coded cards', 'Recall target card under pressure', 'Why working memory drops details'], open_loop_transition: 'Only the top five percent survive our final visual boss puzzle.' },
        { chapter_number: 5, chapter_title: 'Round 5: Final Boss Visual IQ & Score', key_points: ['Hardest logic riddle of the episode', 'Full psychology breakdown', 'Comment your total score out of 5'], open_loop_transition: 'Comment your exact score out of 5 below and subscribe for the next mind test!' },
      ],
    },
    shorts_9x16: [
      {
        short_number: 1,
        type: 'interactive_quiz_short',
        title: trimTitleClean(ep.short1Title, 56),
        hook_kicker: ep.short1HookKicker,
        hook_highlight: ep.short1HookHighlight,
        scenes: makeQuizShort(ep.short1Title, ep.short1HookKicker, ep.short1HookHighlight, mainQuiz, altQuiz, ans),
      },
      {
        short_number: 2,
        type: 'interactive_quiz_short',
        title: trimTitleClean(ep.short2Title, 56),
        hook_kicker: ep.short2HookKicker,
        hook_highlight: ep.short2HookHighlight,
        scenes: makeQuizShort(ep.short2Title, ep.short2HookKicker, ep.short2HookHighlight, altQuiz, 'body_language', 'A'),
      },
      {
        short_number: 3,
        type: 'interactive_quiz_short',
        title: trimTitleClean(ep.short3Title, 56),
        hook_kicker: ep.short3HookKicker,
        hook_highlight: ep.short3HookHighlight,
        scenes: makeQuizShort(ep.short3Title, ep.short3HookKicker, ep.short3HookHighlight, 'pipe_logic', 'spot_odd', 'C'),
      },
    ],
  };
}

async function generateDailyMasterPackWithGemini(ai, todayDate, ep) {
  const fallback = buildFallbackDailyPack(todayDate, ep);
  if (!ai) {
    console.warn('[Step 1] GEMINI_API_KEY missing -> using interactive visual quiz v12 fallback pack.');
    return fallback;
  }

  const userPrompt = `Direct today's Interactive Psychology & Visual Quiz Pack (${todayDate}):
- Series Episode: ${ep.badge} (Season ${ep.season}: ${ep.seasonName} — Subject: ${ep.subject})
- Primary Visual Quiz Board: ${ep.defaultProp} (Correct Answer: ${ep.correctOption})
- Main 16:9 Multi-Round Quiz Title (keep <=60 chars): "${ep.hub}"
- Short #1 Quiz Title (<=54 chars): "${ep.short1Title}" (Kicker: "${ep.short1HookKicker}", Highlight: "${ep.short1HookHighlight}")
- Short #2 Quiz Title (<=54 chars): "${ep.short2Title}" (Kicker: "${ep.short2HookKicker}", Highlight: "${ep.short2HookHighlight}")
- Short #3 Quiz Title (<=54 chars): "${ep.short3Title}" (Kicker: "${ep.short3HookKicker}", Highlight: "${ep.short3HookHighlight}")

Each Short MUST have 6 interactive scenes: hook -> 5-sec countdown -> reveal -> Round 2 5-sec countdown -> Round 2 reveal -> comment-your-score outro!`;

  for (const model of GEMINI_TEXT_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: userPrompt,
        config: {
          systemInstruction: QUIZ_DIRECTOR_INSTRUCTION,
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
                          quiz_type: { type: Type.STRING },
                          quiz_phase: { type: Type.STRING },
                          countdown_seconds: { type: Type.NUMBER },
                          correct_option: { type: Type.STRING },
                          options: { type: Type.ARRAY, items: { type: Type.STRING } },
                          stat_badge: { type: Type.STRING },
                          pose: { type: Type.STRING },
                          emotion: { type: Type.STRING },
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
        if (Array.isArray(parsed.shorts_9x16) && parsed.shorts_9x16.length >= 3 && parsed.long_video_outline_16x9?.chapters?.length >= 4) {
          parsed.pack_version = 12;
          parsed.daily_date = todayDate;
          parsed.series_id = ep.id;
          parsed.series_season = ep.season;
          parsed.series_episode = ep.episode;
          parsed.series_badge = ep.badge;
          parsed.default_pose = ep.defaultPose || 'pointing';
          parsed.default_prop = ep.defaultProp || 'choose_door';
          parsed.default_theme = ep.defaultTheme || 'dark_chalkboard';
          parsed.correct_option = ep.correctOption || 'B';
          parsed.thumbnail_hook = ep.thumbnailHook || 'ONLY 1% PASS';
          parsed.thumbnail_badge = ep.thumbnailBadge || '5 SEC MIND TEST';
          parsed.long_video_outline_16x9.title = trimTitleClean(parsed.long_video_outline_16x9.title || ep.hub, 62);
          console.log(`[Step 1] Gemini (${model}) directed Visual Quiz Pack (${ep.badge}): "${parsed.long_video_outline_16x9.title}"`);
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
  const roundBoards = ['spot_liar', 'choose_door', 'optical_illusion', 'memory_flash', 'pipe_logic', 'spot_odd'];
  const qBoard = chapter.chapter_number === 1 ? (dailyPack.default_prop || 'spot_liar') : roundBoards[(chapter.chapter_number - 1) % roundBoards.length];
  const ans = ['A', 'B', 'C'][(chapter.chapter_number) % 3];

  const makeFallbackRound = () => [
    {
      scene_id: 1,
      duration_seconds: 4.5,
      narration: `Welcome to Round ${chapter.chapter_number}: ${chapter.chapter_title}. Study every detail on the screen right now.`,
      quiz_type: qBoard,
      quiz_phase: 'hook',
      countdown_seconds: 0,
      correct_option: ans,
      options: ['OPTION A', 'OPTION B', 'OPTION C'],
      stat_badge: `ROUND ${chapter.chapter_number}`,
      pose: 'pointing',
      emotion: 'curious',
      theme: 'dark_chalkboard',
      callout_text: `ROUND ${chapter.chapter_number} CHALLENGE`,
      sfx_cue: 'impact',
    },
    {
      scene_id: 2,
      duration_seconds: 5.5,
      narration: 'You have five full seconds to pick your answer before the timer hits zero—do not let your brain rush!',
      quiz_type: qBoard,
      quiz_phase: 'countdown',
      countdown_seconds: 5,
      correct_option: ans,
      options: ['OPTION A', 'OPTION B', 'OPTION C'],
      stat_badge: '5 SECONDS LEFT!',
      pose: 'thinking',
      emotion: 'curious',
      theme: 'dark_chalkboard',
      callout_text: 'LOCK IN YOUR GUESS!',
      sfx_cue: 'tick',
    },
    {
      scene_id: 3,
      duration_seconds: 5.5,
      narration: `Time is up! The right answer is ${ans}. Over eighty-five percent of people miss this subtle visual detail on their first try.`,
      quiz_type: qBoard,
      quiz_phase: 'reveal',
      countdown_seconds: 0,
      correct_option: ans,
      options: ['OPTION A', 'OPTION B', 'OPTION C'],
      stat_badge: `ANSWER: ${ans}!`,
      pose: 'celebrating',
      emotion: 'mindblown',
      theme: 'dark_chalkboard',
      callout_text: `CORRECT ANSWER: ${ans}`,
      sfx_cue: 'reveal',
    },
    {
      scene_id: 4,
      duration_seconds: 5.5,
      narration: `Here is the real psychology behind why your mind jumped to the wrong choice: ${(chapter.key_points?.[0] || 'cognitive shortcuts trade accuracy for speed').toLowerCase()}.`,
      quiz_type: qBoard,
      quiz_phase: 'reveal',
      countdown_seconds: 0,
      correct_option: ans,
      options: ['OPTION A', 'OPTION B', 'OPTION C'],
      stat_badge: 'PSYCHOLOGY FACT',
      pose: 'explaining',
      emotion: 'smug',
      theme: 'dark_chalkboard',
      callout_text: 'WHY YOUR BRAIN FELL',
      sfx_cue: 'pop',
    },
    {
      scene_id: 5,
      duration_seconds: 4.5,
      narration: chapter.open_loop_transition || 'Add one point if you nailed it, and get ready for the next tougher visual trap!',
      quiz_type: 'personality_meter',
      quiz_phase: 'outro',
      countdown_seconds: 0,
      correct_option: ans,
      options: [],
      stat_badge: 'KEEP YOUR SCORE!',
      pose: 'pointing',
      emotion: 'happy',
      theme: 'dark_chalkboard',
      callout_text: 'SCORE CHECK!',
      sfx_cue: 'whoosh',
    },
  ];

  if (!ai) return makeFallbackRound();

  const prompt = `Expand Round ${chapter.chapter_number} ("${chapter.chapter_title}") of the 16:9 Interactive Psychology Quiz "${dailyPack.long_video_outline_16x9.title}" into 6 engaging scenes using quiz_type "${qBoard}" and correct_option "${ans}":
1. Hook setup (quiz_phase: "hook")
2. 5-second visual countdown (quiz_phase: "countdown", countdown_seconds: 5, sfx_cue: "tick")
3. Answer reveal (quiz_phase: "reveal", sfx_cue: "reveal")
4. Psychology breakdown of why people get tricked (quiz_phase: "reveal")
5. Real-life example & score check transition: "${chapter.open_loop_transition}" (quiz_phase: "outro")`;

  for (const model of GEMINI_TEXT_MODELS) {
    try {
      const response = await ai.models.generateContent({
        model,
        contents: prompt,
        config: {
          systemInstruction: QUIZ_DIRECTOR_INSTRUCTION,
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
                    quiz_type: { type: Type.STRING },
                    quiz_phase: { type: Type.STRING },
                    countdown_seconds: { type: Type.NUMBER },
                    correct_option: { type: Type.STRING },
                    options: { type: Type.ARRAY, items: { type: Type.STRING } },
                    stat_badge: { type: Type.STRING },
                    pose: { type: Type.STRING },
                    emotion: { type: Type.STRING },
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
        if (Array.isArray(parsed.scenes) && parsed.scenes.length >= 4) {
          console.log(`[Step 2] Round ${chapter.chapter_number} expanded via ${model} (${parsed.scenes.length} quiz beats)`);
          return parsed.scenes;
        }
      }
    } catch (err) {
      console.warn(`[Step 2] Round ${chapter.chapter_number} ${model} skipped:`, String(err?.message || err).slice(0, 100));
    }
  }
  return makeFallbackRound();
}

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
  console.log(`[Google Flow Bridge v12.0] Loaded ${clips.length} Google Flow clips from ${flowDrop.folder}/ across ${total} quiz beats!`);
}

function saveManualUploadArtifact(videoPath, thumbPath, meta, ep) {
  fs.mkdirSync(EXPORT_DIR, { recursive: true });
  const slug = `${ep.id}_${meta.isShort ? 'short_9x16' : 'long_16x9'}`;
  const destVideo = path.join(EXPORT_DIR, `${slug}.mp4`);
  fs.copyFileSync(videoPath, destVideo);
  if (thumbPath && fs.existsSync(thumbPath)) {
    fs.copyFileSync(thumbPath, path.join(EXPORT_DIR, `${slug}_thumbnail.jpg`));
  }
  const copyPasteTxt = [
    '============================================================',
    'STICKMIND QUIZ LAB (@StickMindLab0) — 14-DAY RECOVERY PACK',
    'Upload this MP4 manually in YouTube Studio (Mobile or Web)',
    'to bypass the YouTube Data API 0-View Spam Filter!',
    '============================================================',
    '',
    '1. TITLE (Clean — Zero Cutoff):',
    meta.title,
    '',
    '2. DESCRIPTION:',
    meta.description,
    '',
    '3. TAGS:',
    meta.tags.join(', '),
    '',
    '4. PINNED COMMENT (Post immediately after uploading to boost algorithm!):',
    `Be honest — did you get Round 1 & Round 2 right? Drop your score (0/2, 1/2, or 2/2) below! 👇`,
    '',
    '5. CATEGORY: Education | Altered/Synthetic Content: Checked',
  ].join('\n');
  fs.writeFileSync(path.join(EXPORT_DIR, 'UPLOAD_COPY_PASTE.txt'), copyPasteTxt, 'utf8');
  console.log(`[14-Day Recovery Mode] Saved ready-to-upload MP4 + Thumbnail + UPLOAD_COPY_PASTE.txt in ${EXPORT_DIR}/`);
  console.log('[14-Day Recovery Mode] Download the GitHub Artifact ZIP from this workflow run and upload via YouTube Studio!');
}

async function uploadToYouTube(videoPath, thumbPath, meta) {
  const oauth2 = new google.auth.OAuth2(
    process.env.YOUTUBE_CLIENT_ID,
    process.env.YOUTUBE_CLIENT_SECRET
  );
  oauth2.setCredentials({ refresh_token: process.env.YOUTUBE_REFRESH_TOKEN });
  const youtube = google.youtube({ version: 'v3', auth: oauth2 });

  const cleanTitle = trimTitleClean(meta.title, meta.isShort ? 72 : 64);
  const baseBody = {
    snippet: {
      title: cleanTitle,
      description: meta.description,
      tags: meta.tags,
      categoryId: '27', // Education (High USA/UK RPM for Interactive Psychology & Brain Quizzes!)
      defaultLanguage: 'en',
      defaultAudioLanguage: 'en',
    },
    status: {
      privacyStatus: VISIBILITY,
      selfDeclaredMadeForKids: false,
      ...(AI_DISCLOSURE ? { containsSyntheticMedia: true } : {}),
    },
  };

  console.log(`[YouTube API] Uploading ${meta.isShort ? '9:16 Visual Quiz Short' : '16:9 Interactive Quiz'}: "${cleanTitle}"...`);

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
      console.log('[YouTube] Uploaded unique zero-clipping 1280x720 Visual Quiz HD thumbnail!');
    } catch (thumbErr) {
      console.warn('[YouTube] Custom thumbnail skipped:', thumbErr?.message || thumbErr);
    }
  }

  return videoId;
}

async function run() {
  if (PUBLISH_MODE === 'auto_youtube') {
    if (!process.env.YOUTUBE_REFRESH_TOKEN) throw new Error('Missing YOUTUBE_REFRESH_TOKEN secret.');
    if (!process.env.YOUTUBE_CLIENT_ID || !process.env.YOUTUBE_CLIENT_SECRET) {
      throw new Error('Missing YOUTUBE_CLIENT_ID or YOUTUBE_CLIENT_SECRET.');
    }
  }

  cleanupTempFiles();
  try {
    if (fs.existsSync('.flow_consumed.json')) fs.unlinkSync('.flow_consumed.json');
  } catch {}

  const history = loadHistory();
  const slot = resolveSlot(history);
  const todayDate = getEstDateString();

  const episodeIdx = (history.runCount || 0) % SERIES_EPISODES.length;
  const activeEpisode = SERIES_EPISODES[episodeIdx];

  console.log(`=== StickMind Quiz Lab v12.0 (@StickMindLab0) | ${activeEpisode.badge} | Mode: ${PUBLISH_MODE.toUpperCase()} | Slot: ${slot.toUpperCase()} ===`);

  // Human-like anti-spam jitter when running scheduled auto_youtube uploads
  if (PUBLISH_MODE === 'auto_youtube' && process.env.GITHUB_EVENT_NAME === 'schedule') {
    const jitterSec = 90 + Math.floor(Math.random() * 420);
    console.log(`[Anti-Spam Jitter] Waiting ${jitterSec}s so upload timestamp looks human and organic...`);
    await new Promise((r) => setTimeout(r, jitterSec * 1000));
  }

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
      console.log(`[Step 1] Loaded existing Visual Quiz Pack (${dailyPack.series_badge || activeEpisode.badge})`);
    }

    const isLong = slot === 'long';
    const seed = 120000 + history.runCount * 157;
    const defaults = {
      pose: activeEpisode.defaultPose || 'pointing',
      quiz_type: activeEpisode.defaultProp || 'spot_liar',
      theme: activeEpisode.defaultTheme || 'dark_chalkboard',
      correct_option: activeEpisode.correctOption || 'B',
    };

    const uniqueTags = [
      'psychology quiz',
      'visual riddle',
      'brain test',
      'mind tricks',
      'personality test',
      'iq challenge',
      'spot the liar',
      '5 second test',
      ...(activeEpisode.stockQueries || []),
    ].slice(0, 14);

    let renderPlan;
    let uploadMeta;

    if (isLong) {
      let cleanAllScenes;
      let longTitle = trimTitleClean(dailyPack.long_video_outline_16x9.title || activeEpisode.hub, 62);
      let seriesBadge = dailyPack.series_badge || activeEpisode.badge;
      let chBlock = '';

      if (flowDrop?.scriptData?.scenes?.length) {
        cleanAllScenes = dedupeAndCleanScenes(flowDrop.scriptData.scenes.map((sc) => ({ ...sc })), defaults);
        longTitle = trimTitleClean(flowDrop.scriptData.title || longTitle, 62);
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
            estCursorSec += Number(sc.duration_seconds || 5.2);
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
        quiz_type: activeEpisode.defaultProp || 'spot_liar',
        thumbnail_hook: activeEpisode.thumbnailHook || 'ONLY 1% PASS',
        thumbnail_badge: activeEpisode.thumbnailBadge || '5 SEC MIND TEST',
        voice: VOICE_LONG,
        ambientDb: AMBIENT_BED_DB,
        seed,
        scenes: cleanAllScenes,
      };

      uploadMeta = {
        isShort: false,
        title: longTitle,
        tags: uniqueTags,
        description: `🧠 ${seriesBadge} | Can you beat all 5 interactive psychology & visual rounds?\n\n👇 Comment your exact score out of 5 below!\n\n⏱️ Quiz Rounds:\n${chBlock}\n\n✏️ Subscribe to StickMind Lab (@StickMindLab0) for interactive visual mind tests, lie-detection quizzes & brain riddles!\n\n#psychologyquiz #visualriddle #braintest #mindtricks #iqtest`,
      };
    } else {
      const shortIdx = slot === 'short_1' ? 0 : slot === 'short_2' ? 1 : 2;
      const shortData = dailyPack.shorts_9x16[shortIdx] || dailyPack.shorts_9x16[0];
      const useFlowScript = Boolean(flowDrop?.scriptData?.scenes?.length);
      const rawScenes = useFlowScript ? flowDrop.scriptData.scenes : shortData.scenes || [];
      const scenes = dedupeAndCleanScenes(rawScenes.map((sc) => ({ ...sc })), defaults);
      const shortTitle = trimTitleClean((useFlowScript ? flowDrop.scriptData.title : shortData.title) || activeEpisode.short1Title, 58);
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
        quiz_type: activeEpisode.defaultProp || 'spot_liar',
        thumbnail_hook: activeEpisode.thumbnailHook || 'SPOT THE LIAR',
        thumbnail_badge: activeEpisode.thumbnailBadge || '5 SEC QUIZ',
        voice: VOICE_SHORT,
        ambientDb: -29.5,
        seed,
        scenes,
      };

      uploadMeta = {
        isShort: true,
        title: `${shortTitle} #Shorts`,
        tags: uniqueTags,
        description: `🧠 ${seriesBadge} | Did you get Round 1 & Round 2 right before the 5-second timer hit zero?\n\n👇 Drop your score (0/2, 1/2, or 2/2) in the comments!\n\n#Shorts #psychologyquiz #visualriddle #braintest #mindtest`,
      };
    }

    fs.writeFileSync(RENDERER_FILE, STICKMAN_RENDER_PY, 'utf8');
    fs.writeFileSync('render-plan.json', JSON.stringify(renderPlan, null, 2), 'utf8');

    const pyArgs = [RENDERER_FILE, '--plan', 'render-plan.json', '--out', 'output_stickman.mp4', '--thumb', 'thumbnail.jpg'];
    execFileSync('python3', pyArgs, { stdio: 'inherit' });

    if (!fs.existsSync('output_stickman.mp4')) {
      throw new Error('Visual Quiz renderer did not produce output_stickman.mp4.');
    }

    // ALWAYS save ready-to-upload artifact pack (MP4 + Thumbnail + Copy-Paste Title/Description/Pinned Comment)
    saveManualUploadArtifact('output_stickman.mp4', 'thumbnail.jpg', uploadMeta, activeEpisode);

    let uploadedId = null;
    if (PUBLISH_MODE === 'auto_youtube') {
      uploadedId = await uploadToYouTube('output_stickman.mp4', 'thumbnail.jpg', uploadMeta);
      if (isLong && uploadedId) {
        dailyPack.longVideoId = uploadedId;
        saveDailyPack(dailyPack);
      }
    } else {
      console.log('[14-Day Recovery] Skipped YouTube Data API upload on purpose to break 0-view API spam filter.');
    }

    if (flowDrop?.consumedRepoPaths?.length) {
      fs.writeFileSync('.flow_consumed.json', JSON.stringify(flowDrop.consumedRepoPaths, null, 2));
    }

    history.runCount = (history.runCount || 0) + 1;
    history.uploadedKeys.push(`quiz-${todayDate}-${slot}-${uploadedId || 'artifact'}`);
    history.recentTopics = [...(history.recentTopics || []), uploadMeta.title].slice(-30);
    saveHistory(history);
    console.log(`[Complete] ${activeEpisode.badge} | Mode: ${PUBLISH_MODE.toUpperCase()} | Episode #${history.runCount} ready!`);
  } finally {
    cleanupTempFiles();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
