import os
import re
import json
import stat
import subprocess
import tempfile
import threading
import time
import uuid
from . import utils

def get_video_duration(filepath):
    try:
        cmd = ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", filepath]
        out = subprocess.check_output(cmd, text=True).strip()
        return float(out)
    except Exception as e:
        print(f"Error getting video duration: {e}")
        return None

def get_historical_ratio(quality, codec="hevc_libx265"):
    history = utils.load_konv_history()
    ratios = []
    for entry in history:
        # Legacy entries often had "hevc", treat them as "hevc_libx265" for backwards compatibility
        entry_codec = entry.get("codec")
        if entry_codec == "hevc":
            entry_codec = "hevc_libx265"
            
        if str(entry.get("quality")) == str(quality) and entry_codec == codec:
            try:
                ratios.append(float(entry.get("ratio")))
            except (ValueError, TypeError):
                pass
                
    if ratios:
        ratios.sort()
        n = len(ratios)
        if n % 2 == 1:
            return ratios[n // 2]
        else:
            return (ratios[n // 2 - 1] + ratios[n // 2]) / 2.0
            
    # Default fallbacks based on quality
    try:
        q_val = int(quality)
    except (ValueError, TypeError):
        q_val = 60
        
    # Standard logic: higher quality factor -> less compression -> higher ratio
    # q=50: ~0.4, q=60: ~0.5, q=70: ~0.65, q=80: ~0.8
    if q_val <= 50:
        return 0.40
    elif q_val <= 60:
        return 0.50
    elif q_val <= 70:
        return 0.65
    else:
        return 0.80

def resolve_encoder_and_quality(quality, force_software=False):
    """
    Ermittelt den zu verwendenden Encoder und den konkreten Parameterwert (QP, CRF, q:v).
    """
    import sys
    import glob
    import os
    
    is_docker = utils.get_runtime_capabilities()["runtime"] == "docker"
    use_mac_hw = (sys.platform == "darwin" and not is_docker and not force_software)
    
    vaapi_device = None
    if is_docker and not force_software:
        devices = glob.glob('/dev/dri/renderD*')
        for dev in sorted(devices):
            if os.access(dev, os.R_OK | os.W_OK):
                vaapi_device = dev
                break
                
    try:
        q_val = float(quality)
    except (ValueError, TypeError):
        q_val = 60.0

    if use_mac_hw:
        return {
            "encoder": "hevc_videotoolbox",
            "param_name": "q:v",
            "param_value": int(q_val),
            "vaapi_device": None
        }
    elif vaapi_device:
        if q_val >= 100:
            qp = 18
        elif q_val >= 60:
            qp = 28 - int((q_val - 60) * (10 / 40))
        elif q_val >= 50:
            qp = 30 - int((q_val - 50) * (2 / 10))
        elif q_val >= 30:
            qp = 34 - int((q_val - 30) * (4 / 20))
        else:
            qp = 34 + int((30 - q_val) * (4 / 30))
        return {
            "encoder": "hevc_vaapi",
            "param_name": "QP",
            "param_value": int(qp),
            "vaapi_device": vaapi_device
        }
    else:
        crf = round(38.0 - (q_val * 0.2))
        crf = max(10, min(45, crf))
        return {
            "encoder": "libx265",
            "param_name": "CRF",
            "param_value": int(crf),
            "vaapi_device": None
        }

def get_quality_mapping_info(quality):
    """Gibt Details über den für einen Qualitätswert genutzten Encoder-Parameter zurück."""
    return resolve_encoder_and_quality(quality)

def probe_conversion_streams(filepath):
    """
    Ermittelt Audio-Anzahl, Untertitel-Codecs (in Untertitel-Stream-Reihenfolge)
    und attached_pic-Status einer real existierenden Datei per einzelnem ffprobe-Aufruf.
    Gibt None zurück, falls die Datei nicht existiert oder ffprobe fehlschlägt.
    """
    if not filepath or not isinstance(filepath, str) or not os.path.isfile(filepath):
        return None
    try:
        cmd = [
            "ffprobe", "-v", "quiet",
            "-print_format", "json",
            "-show_streams",
            filepath,
        ]
        out = subprocess.check_output(cmd, text=True, timeout=10)
        data = json.loads(out) or {}
        audio_count = 0
        subtitle_codecs = []
        has_attached_pic = False
        for stream in data.get("streams", []):
            codec_type = (stream.get("codec_type") or "").strip().lower()
            if codec_type == "audio":
                audio_count += 1
            elif codec_type == "subtitle":
                subtitle_codecs.append((stream.get("codec_name") or "").strip().lower())
            elif codec_type == "video":
                if (stream.get("disposition") or {}).get("attached_pic") == 1:
                    has_attached_pic = True
        return {
            "audio_count": audio_count,
            "subtitle_codecs": subtitle_codecs,
            "subtitle_count": len(subtitle_codecs),
            "has_attached_pic": has_attached_pic,
        }
    except Exception as e:
        print(f"Error probing conversion streams for {filepath}: {e}")
        return None


def build_hevc_ffmpeg_cmd(
    input_path,
    output_path,
    quality,
    start_sec=None,
    duration=None,
    force_software=False,
    stream_info=None,
    include_attachments=None,
):
    """
    Erstellt das passende FFmpeg-Kommando zur H.265 (HEVC)-Konvertierung basierend auf der Plattform.

    - Unter macOS Desktop (darwin & kein Docker): caffeinate + hevc_videotoolbox (Hardware-Beschelung)
    - Andere Plattformen (Docker, Linux):
      - Falls Hardware (/dev/dri/renderD*) vorhanden und force_software=False: VAAPI Hardware-Encoding
      - Sonst: libx265 (Software-Encoding) mit Qualitäts-Mapping
    - Verlustfreier Mehrspur-Erhalt in .mkv: exakt 1 echter Videostream (-map 0:V:0 ohne attached_pic),
      alle Audio- (-map 0:a?), Untertitel- (-map 0:s?), Schrift- (-map 0:t?, bei Vollkonvertierung),
      Metadaten- und Kapitelspuren, mit gezielter mov_text -> srt Konvertierung für Matroska-Kompatibilität.
    - Bei Stichproben-Clips (start_sec oder duration gesetzt) werden Attachments (-map 0:t?) per Default
      ausgelassen, damit fixe Font-Dateien die zeitbasierte Größen-Hochrechnung nicht verzerren.
    """
    res = resolve_encoder_and_quality(quality, force_software=force_software)
    encoder = res["encoder"]
    param_value = res["param_value"]
    vaapi_device = res["vaapi_device"]
    use_mac_hw = (encoder == "hevc_videotoolbox")

    if include_attachments is None:
        include_attachments = (start_sec is None and duration is None)

    if stream_info is None and input_path and os.path.isfile(input_path):
        stream_info = probe_conversion_streams(input_path)

    cmd = []
    if use_mac_hw:
        cmd.extend(["caffeinate", "-i", "-s"])

    cmd.append("ffmpeg")
    cmd.append("-nostdin")

    if vaapi_device:
        cmd.extend(["-vaapi_device", vaapi_device])

    if start_sec is not None:
        cmd.extend(["-ss", str(round(start_sec, 2))])

    cmd.extend(["-i", input_path])

    if duration is not None:
        cmd.extend(["-t", str(duration)])

    cmd.extend([
        "-map", "0:V:0",
        "-map", "0:a?",
        "-map", "0:s?",
    ])
    if include_attachments:
        cmd.extend(["-map", "0:t?"])
    cmd.extend([
        "-map_metadata", "0",
        "-map_chapters", "0",
    ])

    if encoder == "hevc_videotoolbox":
        cmd.extend([
            "-c:v", "hevc_videotoolbox",
            "-tag:v", "hvc1",
            "-q:v", str(param_value)
        ])
    elif encoder == "hevc_vaapi":
        cmd.extend([
            "-vf", "format=nv12,hwupload",
            "-c:v", "hevc_vaapi",
            "-qp", str(param_value)
        ])
    else:
        cmd.extend([
            "-c:v", "libx265",
            "-tag:v", "hvc1",
            "-crf", str(param_value)
        ])

    cmd.extend(["-c:a", "copy", "-c:s", "copy"])
    subtitle_codecs = (stream_info or {}).get("subtitle_codecs") or []
    for sub_idx, sub_codec in enumerate(subtitle_codecs):
        if str(sub_codec).strip().lower() == "mov_text":
            cmd.extend([f"-c:s:{sub_idx}", "srt"])

    cmd.append(output_path)
    return cmd


def estimate_conversion_details(filepath, quality, codec=None):
    """
    Schätzt das H.265-Konvertierungsverhältnis über eine 3-Punkt-Stichprobe
    (20 % / 50 % / 80 % je 5 s bei Videos >= 60 s; Einzelprobe bei < 60 s)
    mit VAAPI->libx265-Fallback und transparentem Verlaufs-Fallback.
    """
    if not codec:
        enc_info = resolve_encoder_and_quality(quality)
        enc_name = enc_info["encoder"]
        codec = (
            "hevc_vaapi" if enc_name == "hevc_vaapi"
            else ("hevc_videotoolbox" if enc_name == "hevc_videotoolbox" else "hevc_libx265")
        )

    def _history_fallback(s_info, used_codec):
        raw_ratio = get_historical_ratio(quality, used_codec)
        try:
            ratio_val = float(raw_ratio)
            if not (0.0 < ratio_val < float("inf")):
                raise ValueError("non-finite or non-positive ratio")
        except (TypeError, ValueError):
            ratio_val = 0.50
        return {
            "ratio": round(ratio_val, 4),
            "method": "history_fallback",
            "is_fallback": True,
            "samples_count": 0,
            "audio_tracks": s_info["audio_count"] if s_info else None,
            "subtitle_tracks": s_info["subtitle_count"] if s_info else None,
        }

    if not filepath or not os.path.isfile(filepath):
        return _history_fallback(None, codec)

    stream_info = probe_conversion_streams(filepath)
    duration = get_video_duration(filepath)
    try:
        size_in = os.path.getsize(filepath)
    except OSError:
        size_in = 0

    if not duration or duration <= 0 or size_in <= 0:
        return _history_fallback(stream_info, codec)

    if duration >= 60.0:
        sample_dur = 5.0
        sample_plan = [
            (max(0.0, min(duration - sample_dur, duration * frac - sample_dur / 2.0)), sample_dur)
            for frac in (0.20, 0.50, 0.80)
        ]
    else:
        sample_dur = min(15.0, max(1.0, float(duration)))
        start_sec = max(0.0, (float(duration) - sample_dur) / 2.0)
        sample_plan = [(start_sec, sample_dur)]

    total_budget_sec = 35.0
    deadline = time.monotonic() + total_budget_sec
    force_soft = False
    used_codec = codec
    total_out_bytes = 0
    total_sampled_dur = 0.0
    succeeded = 0

    with tempfile.TemporaryDirectory(prefix="mw_est_") as temp_dir:
        for idx, (start_sec, cur_dur) in enumerate(sample_plan):
            remaining = deadline - time.monotonic()
            if remaining <= 1.0:
                break
            temp_out_path = os.path.join(temp_dir, f"test_encode_{idx}_{uuid.uuid4().hex}.mkv")

            def run_sample(use_soft, timeout_sec):
                cmd = build_hevc_ffmpeg_cmd(
                    filepath,
                    temp_out_path,
                    quality,
                    start_sec=start_sec,
                    duration=cur_dur,
                    force_software=use_soft,
                    stream_info=stream_info,
                )
                res = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout_sec)
                return res, cmd

            try:
                per_timeout = min(15.0, remaining)
                if force_soft:
                    used_codec = "hevc_libx265"
                res, used_cmd = run_sample(force_soft, per_timeout)

                # Fallback if VAAPI failed
                if not force_soft and res.returncode != 0 and "-vaapi_device" in used_cmd:
                    if os.path.exists(temp_out_path):
                        try:
                            os.remove(temp_out_path)
                        except OSError:
                            pass
                    force_soft = True
                    retry_remaining = deadline - time.monotonic()
                    if retry_remaining > 1.0:
                        used_codec = "hevc_libx265"
                        res, used_cmd = run_sample(True, min(15.0, retry_remaining))

                if res.returncode == 0 and os.path.isfile(temp_out_path):
                    out_size = os.path.getsize(temp_out_path)
                    if out_size > 0:
                        total_out_bytes += out_size
                        total_sampled_dur += cur_dur
                        succeeded += 1
            except FileNotFoundError as e:
                print(f"Error during test encode estimation: {e}")
                break
            except Exception as e:
                print(f"Error during test encode estimation (sample {idx}): {e}")
            finally:
                if os.path.exists(temp_out_path):
                    try:
                        os.remove(temp_out_path)
                    except OSError:
                        pass

    if succeeded > 0 and total_sampled_dur > 0:
        estimated_size = (total_out_bytes / total_sampled_dur) * duration
        estimated_ratio = max(0.05, min(1.5, estimated_size / size_in))
        return {
            "ratio": round(estimated_ratio, 4),
            "method": "sample",
            "is_fallback": False,
            "samples_count": succeeded,
            "audio_tracks": stream_info["audio_count"] if stream_info else None,
            "subtitle_tracks": stream_info["subtitle_count"] if stream_info else None,
        }

    return _history_fallback(stream_info, used_codec)


class ConversionEstimateRatio(float):
    """float-kompatibles Konvertierungsverhältnis mit optionalen Detail-Metadaten."""

    def __new__(cls, value, details=None):
        obj = super().__new__(cls, float(value))
        obj.details = dict(details) if isinstance(details, dict) else None
        return obj


def konvertierung_schaetzen(filepath, quality, codec=None):
    details = estimate_conversion_details(filepath, quality, codec=codec)
    return ConversionEstimateRatio(details["ratio"], details=details)

def add_conversion_to_history(quality, codec, ratio, size_in=None, size_out=None, content_type=None, filename=None, resolution=None):
    import time
    history = utils.load_konv_history()
    history.append({
        "quality": int(quality) if str(quality).isdigit() else quality,
        "codec": codec,
        "ratio": round(ratio, 4),
        "size_in": size_in,
        "size_out": size_out,
        "timestamp": time.time(),
        "content_type": content_type,
        "filename": filename,
        "resolution": resolution
    })
    utils.save_konv_history(history)

def get_video_codec(filepath):
    try:
        cmd = [
            "ffprobe", "-v", "quiet",
            "-show_entries", "stream=codec_name",
            "-select_streams", "V:0",
            "-of", "default=noprint_wrappers=1:nokey=1",
            filepath,
        ]
        out = subprocess.check_output(cmd, text=True, timeout=5)
        return next((ln.strip().rstrip(",").lower() for ln in out.splitlines() if ln.strip()), None)
    except Exception as e:
        print(f"Error getting video codec for {filepath}: {e}")
        return None


def get_media_info(filepath):
    """Liefert Codec, Auflösung, Dauer, Größe, Audio-Codec und Bitrate einer Videodatei via einem ffprobe-Aufruf.

    Rückgabe-dict (Felder None, falls nicht ermittelbar):
        {"codec", "width", "height", "duration", "size", "audio_codec", "bit_rate"}
    """
    info = {"codec": None, "width": None, "height": None, "duration": None, "size": None, "audio_codec": None, "bit_rate": None}
    try:
        info["size"] = os.path.getsize(filepath)
    except OSError:
        pass
    try:
        cmd = ["ffprobe", "-v", "quiet", "-print_format", "json",
               "-show_format", "-show_streams", filepath]
        out = subprocess.check_output(cmd, text=True, timeout=15)
        data = json.loads(out)
        for stream in data.get("streams", []):
            if stream.get("codec_type") == "video":
                if (stream.get("disposition") or {}).get("attached_pic") == 1:
                    continue
                if info["codec"] is None:
                    info["codec"] = (stream.get("codec_name") or "").lower() or None
                    info["width"] = stream.get("width")
                    info["height"] = stream.get("height")
            elif stream.get("codec_type") == "audio" and info["audio_codec"] is None:
                info["audio_codec"] = (stream.get("codec_name") or "").lower() or None
        dur = data.get("format", {}).get("duration")
        if dur is not None:
            try:
                info["duration"] = float(dur)
            except (ValueError, TypeError):
                pass
        bit_rate = data.get("format", {}).get("bit_rate")
        if bit_rate is not None:
            try:
                info["bit_rate"] = int(bit_rate)
            except (ValueError, TypeError):
                pass
    except Exception as e:
        print(f"Error getting media info for {filepath}: {e}")
    return info


_MAX_MEDIATHEKVIEW_TXT_BYTES = 65_536  # 64 KiB
_MV_CORE_HEADERS = {"sender", "thema", "titel", "datum"}
_MV_HEADER_RE = re.compile(
    r"^(Sender|Thema|Titel|Datum|Zeit|Dauer|Größe|Groesse|Website|URL|Beschreibung)\s*:\s*(.*)$",
    re.IGNORECASE,
)


def _parse_local_date(raw_date):
    text = str(raw_date or "").strip()
    if not text:
        return "", ""
    iso_m = re.search(r"(?<!\d)((?:19|20)\d{2})-(\d{2})-(\d{2})(?!\d)", text)
    if iso_m:
        return f"{iso_m.group(1)}-{iso_m.group(2)}-{iso_m.group(3)}", iso_m.group(1)
    de_m = re.search(r"(?<!\d)(\d{2})\.(\d{2})\.((?:19|20)\d{2})(?!\d)", text)
    if de_m:
        return f"{de_m.group(3)}-{de_m.group(2)}-{de_m.group(1)}", de_m.group(3)
    yr_m = re.search(r"(?<!\d)((?:19|20)\d{2})(?!\d)", text)
    return ("", yr_m.group(1)) if yr_m else ("", "")


def _parse_hms_duration(raw_duration):
    parts = str(raw_duration or "").strip().split(":")
    try:
        if len(parts) == 3:
            total = int(parts[0]) * 3600 + int(parts[1]) * 60 + int(parts[2])
        elif len(parts) == 2:
            total = int(parts[0]) * 60 + int(parts[1])
        else:
            return None
        return total if total > 0 else None
    except ValueError:
        return None


def _parse_mediathekview_txt(file_path):
    """Parse a MediathekView companion .txt file (<= 64 KiB, >= 2 core headers)."""
    try:
        if os.path.getsize(file_path) > _MAX_MEDIATHEKVIEW_TXT_BYTES:
            return None
        with open(file_path, "r", encoding="utf-8-sig", errors="replace") as fh:
            raw_text = fh.read(_MAX_MEDIATHEKVIEW_TXT_BYTES + 1)
    except OSError:
        return None
    if not raw_text or len(raw_text.encode("utf-8", errors="ignore")) > _MAX_MEDIATHEKVIEW_TXT_BYTES:
        return None

    headers, core_hits, body_lines = {}, set(), []
    in_desc = seen_header = False
    for raw_line in raw_text.splitlines():
        stripped = raw_line.strip()
        hm = _MV_HEADER_RE.match(stripped)
        if hm:
            key, val = hm.group(1).lower(), hm.group(2).strip()
            seen_header = True
            if key in _MV_CORE_HEADERS:
                core_hits.add(key)
            in_desc = key == "beschreibung"
            if in_desc and val:
                body_lines.append(val)
            elif not in_desc and val and key not in headers:
                headers[key] = val
        elif in_desc and stripped:
            body_lines.append(stripped)
        elif seen_header and len(core_hits) >= 2 and stripped and not re.match(r"^https?://", stripped, re.IGNORECASE):
            body_lines.append(stripped)

    if len(core_hits) < 2:
        return None
    channel, topic, raw_title = headers.get("sender", ""), headers.get("thema", ""), headers.get("titel", "")
    title = (
        f"{topic} – {raw_title}"
        if topic and raw_title and topic.lower() != raw_title.lower() and not raw_title.lower().startswith(topic.lower())
        else (raw_title or topic)
    )
    release_date, year = _parse_local_date(headers.get("datum", ""))
    plot = " ".join(body_lines).strip()
    if not any((title, plot, year, release_date, channel)):
        return None
    return {
        "title": title, "plot": plot, "year": year, "release_date": release_date,
        "channel": channel, "duration_seconds": _parse_hms_duration(headers.get("dauer", "")),
    }


def _is_confined_path(candidate_path, root_real, is_path_allowed_fn):
    try:
        real_c = os.path.realpath(candidate_path)
        return is_path_allowed_fn(real_c) and os.path.commonpath([real_c, root_real]) == root_real
    except (OSError, ValueError):
        return False


def extract_local_project_metadata(target_dir, is_single_file=False):
    """Extract duration & embedded container tags via ffprobe plus optional MediathekView .txt metadata."""
    from .helpers import GROUP_VIDEO_EXTENSIONS, find_sample_video_files, is_path_allowed, log_message

    empty = {"local_metadata": None, "file_duration_seconds": None}
    if not target_dir or not os.path.exists(target_dir):
        return empty
    abs_target = os.path.abspath(target_dir)
    real_target = os.path.realpath(abs_target)
    if not is_path_allowed(real_target):
        return empty

    single_mode = bool(is_single_file or os.path.isfile(abs_target))
    primary_video = None
    if single_mode:
        project_root_real = os.path.realpath(os.path.dirname(abs_target))
        if not _is_confined_path(abs_target, project_root_real, is_path_allowed):
            return empty
        if os.path.isfile(real_target) and os.path.splitext(real_target)[1].lower() in GROUP_VIDEO_EXTENSIONS:
            primary_video = real_target
    else:
        if not os.path.isdir(real_target):
            return empty
        project_root_real = real_target
        candidates, rel_to_real = [], {}
        for walk_root, dirs, files in os.walk(project_root_real, followlinks=False):
            dirs[:] = [d for d in dirs if not d.startswith(".") and not os.path.islink(os.path.join(walk_root, d))]
            for fname in files:
                if fname.startswith(".") or os.path.splitext(fname)[1].lower() not in GROUP_VIDEO_EXTENSIONS:
                    continue
                full_p = os.path.join(walk_root, fname)
                if not _is_confined_path(full_p, project_root_real, is_path_allowed):
                    continue
                real_f = os.path.realpath(full_p)
                if not os.path.isfile(real_f):
                    continue
                try:
                    fsize = os.path.getsize(real_f)
                except OSError:
                    fsize = 0
                rel_p = os.path.relpath(full_p, project_root_real).replace("\\", "/")
                candidates.append((rel_p, fsize))
                rel_to_real[rel_p] = (real_f, fsize)
        if not candidates:
            return empty
        samples = find_sample_video_files(candidates)
        pool = [(rp, *rel_to_real[rp]) for rp, _ in candidates if rp not in samples] or [(rp, *rel_to_real[rp]) for rp, _ in candidates]
        pool.sort(key=lambda item: (-item[2], item[0].lower()))
        primary_video = pool[0][1]

    if not primary_video:
        return empty

    file_duration_seconds = None
    p_title = p_plot = p_year = p_date = p_channel = ""
    sources = []
    try:
        out = subprocess.check_output(["ffprobe", "-v", "quiet", "-print_format", "json", "-show_format", primary_video], text=True, timeout=10)
        fmt = (json.loads(out) or {}).get("format") or {}
        if fmt.get("duration") is not None:
            try:
                dur_val = float(fmt["duration"])
                file_duration_seconds = int(round(dur_val)) if dur_val > 0 else None
            except (ValueError, TypeError):
                pass
        raw_tags = fmt.get("tags") or {}
        if isinstance(raw_tags, dict):
            tags = {str(k).strip().lower(): str(v).strip() for k, v in raw_tags.items() if v is not None and str(v).strip()}
            p_title = tags.get("title", "")
            p_plot = tags.get("synopsis") or tags.get("description") or tags.get("comment") or ""
            p_date, p_year = _parse_local_date(tags.get("date") or tags.get("year") or tags.get("creation_time") or "")
            p_channel = tags.get("network") or tags.get("publisher") or tags.get("artist") or ""
            if any((p_title, p_plot, p_year, p_date, p_channel)):
                sources.append("ffprobe")
    except Exception as exc:
        log_message(f"⚠️ [Lokale Metadaten] ffprobe für '{os.path.basename(primary_video)}' fehlgeschlagen: {exc}")

    txt_meta = None
    video_dir = os.path.dirname(primary_video)
    v_base = os.path.basename(primary_video)
    expected_txts = {f"{os.path.splitext(v_base)[0]}.txt".lower(), f"{v_base}.txt".lower()}
    try:
        entries = sorted(os.listdir(video_dir))
    except OSError:
        entries = []
    matched_txts, other_txts = [], []
    for entry in entries:
        if entry.startswith(".") or not entry.lower().endswith(".txt"):
            continue
        cand_txt = os.path.join(video_dir, entry)
        if not _is_confined_path(cand_txt, project_root_real, is_path_allowed):
            continue
        real_txt = os.path.realpath(cand_txt)
        if os.path.isfile(real_txt):
            (matched_txts if entry.lower() in expected_txts else other_txts).append(real_txt)
    for tp in matched_txts:
        txt_meta = _parse_mediathekview_txt(tp)
        if txt_meta:
            break
    can_use_unique_other_txt = not single_mode
    if single_mode and txt_meta is None and other_txts:
        dir_videos = []
        for entry in entries:
            if entry.startswith(".") or os.path.splitext(entry)[1].lower() not in GROUP_VIDEO_EXTENSIONS:
                continue
            cand_v = os.path.join(video_dir, entry)
            if not _is_confined_path(cand_v, project_root_real, is_path_allowed):
                continue
            real_v = os.path.realpath(cand_v)
            if os.path.isfile(real_v):
                try:
                    vsize = os.path.getsize(real_v)
                except OSError:
                    vsize = 0
                dir_videos.append((entry, vsize))
        dir_samples = find_sample_video_files(dir_videos)
        non_sample_dir_videos = [name for name, _ in dir_videos if name not in dir_samples] or [name for name, _ in dir_videos]
        can_use_unique_other_txt = (
            len(non_sample_dir_videos) == 1
            and os.path.realpath(os.path.join(video_dir, non_sample_dir_videos[0])) == primary_video
        )
    if txt_meta is None and can_use_unique_other_txt and other_txts:
        valid_others = [m for m in (_parse_mediathekview_txt(tp) for tp in other_txts) if m]
        if len(valid_others) == 1:
            txt_meta = valid_others[0]
    if txt_meta:
        sources.append("mediathekview_txt")

    title = p_title or (txt_meta.get("title", "") if txt_meta else "")
    txt_plot = txt_meta.get("plot", "") if txt_meta else ""
    plot = txt_plot if len(txt_plot) > len(p_plot) else (p_plot or txt_plot)
    release_date = p_date or (txt_meta.get("release_date", "") if txt_meta else "")
    year = p_year or (txt_meta.get("year", "") if txt_meta else "") or (release_date[:4] if len(release_date) >= 4 else "")
    channel = p_channel or (txt_meta.get("channel", "") if txt_meta else "")
    local_metadata = None
    if any((title, plot, year, release_date, channel)):
        local_metadata = {
            "title": title,
            "plot": plot,
            "year": year,
            "release_date": release_date,
            "channel": channel,
            "sources": sources,
        }
        if txt_meta and txt_meta.get("duration_seconds"):
            local_metadata["duration_seconds"] = txt_meta["duration_seconds"]
    return {"local_metadata": local_metadata, "file_duration_seconds": file_duration_seconds}


def get_conversion_recommendations():
    import statistics
    history = utils.load_konv_history()
    
    # Gruppieren nach content_type
    groups = {}
    total_saved = 0
    total_conv = len(history)
    
    for entry in history:
        ct = entry.get("content_type")
        if not ct:
            filename = entry.get("filename") or ""
            fn_lower = filename.lower()
            if any(k in fn_lower for k in ["doku", "documentary", "dokumentation", "planet", "erde", "natur"]):
                ct = "doku"
            elif any(k in fn_lower for k in ["anime", "manga", "sub", "dub", "ger sub", "eng sub"]):
                ct = "anime"
            elif re.search(r"s\d{1,2}e\d{1,2}", fn_lower) or any(k in fn_lower for k in ["staffel", "season"]):
                ct = "live_action"
            elif re.search(r"\b(19|20)\d{2}\b", fn_lower):
                ct = "movie"
            else:
                ct = "unknown"
        
        if ct not in groups:
            groups[ct] = []
        groups[ct].append(entry)
        
        # Calculate saved bytes
        size_in = entry.get("size_in")
        size_out = entry.get("size_out")
        if size_in and size_out and size_in > size_out:
            total_saved += (size_in - size_out)
            
    recommendations = {}
    
    for ct, entries in groups.items():
        if ct == "unknown" or len(entries) < 3:
            continue
            
        ratios = [e["ratio"] for e in entries if e.get("ratio")]
        qualities = [e["quality"] for e in entries if isinstance(e.get("quality"), int)]
        
        if not ratios or not qualities:
            continue
            
        avg_ratio = statistics.median(ratios)
        # Optimal quality is median quality (oder mode)
        try:
            optimal_quality = statistics.mode(qualities)
        except statistics.StatisticsError:
            optimal_quality = statistics.median(qualities)
            
        recommendations[ct] = {
            "optimal_quality": int(optimal_quality),
            "avg_ratio": round(avg_ratio, 4),
            "sample_count": len(entries),
            "confidence": "high" if len(entries) >= 10 else "medium"
        }
        
    global_avg = 0
    if total_conv > 0:
        all_ratios = [e["ratio"] for e in history if e.get("ratio")]
        if all_ratios:
            global_avg = sum(all_ratios) / len(all_ratios)
            
    return {
        "recommendations": recommendations,
        "global": {
            "avg_ratio": round(global_avg, 4),
            "total_conversions": total_conv,
            "total_saved_bytes": total_saved
        }
    }


def execute_video_conversion(
    target_filepath,
    temp_output,
    final_filepath,
    quality,
    content_type,
    original_filename,
    delete_original,
    progress_callback,
    log_message_fn,
    run_ffmpeg_fn,
    send_to_trash_fn,
    log_queue=None
):
    from gui.core.jobs import (
        JobCancelledError,
        is_job_cancelled,
        resolve_job_id,
        wait_if_paused_or_cancelled,
    )

    job_id = resolve_job_id(progress_callback)
    wait_if_paused_or_cancelled(job_id)

    log_message_fn(f"Konvertiere {os.path.basename(target_filepath)} nach H.265 (Qualität {quality})...")
    ffmpeg_cmd = build_hevc_ffmpeg_cmd(target_filepath, temp_output, quality)
    used_codec = "hevc_vaapi" if "-vaapi_device" in ffmpeg_cmd else ("hevc_videotoolbox" if "-c:v" in ffmpeg_cmd and "hevc_videotoolbox" in ffmpeg_cmd else "hevc_libx265")
    try:
        success = run_ffmpeg_fn(ffmpeg_cmd, target_filepath, task_id=progress_callback, log_queue=log_queue)
        if is_job_cancelled(job_id):
            raise JobCancelledError("Vom Benutzer abgebrochen")

        if not success and "-vaapi_device" in ffmpeg_cmd:
            log_message_fn("⚠️ Hardware-Encoding fehlgeschlagen. Versuche Fallback auf Software-Encoding (libx265)...")
            if os.path.exists(temp_output):
                try: os.remove(temp_output)
                except Exception: pass
            ffmpeg_cmd = build_hevc_ffmpeg_cmd(target_filepath, temp_output, quality, force_software=True)
            used_codec = "hevc_libx265"
            success = run_ffmpeg_fn(ffmpeg_cmd, target_filepath, task_id=progress_callback, log_queue=log_queue)
            if is_job_cancelled(job_id):
                raise JobCancelledError("Vom Benutzer abgebrochen")

        if success and os.path.exists(temp_output) and os.path.getsize(temp_output) > 0:
            log_message_fn("Konvertierung erfolgreich beendet.")
            try:
                size_in = os.path.getsize(target_filepath)
                size_out = os.path.getsize(temp_output)
                if size_in > 0:
                    ratio = size_out / size_in
                    add_conversion_to_history(quality, used_codec, ratio, size_in, size_out, content_type=content_type, filename=original_filename, resolution=None)
                    log_message_fn(f"Konvertierungs-Verhältnis erfasst: {ratio:.4f}")
            except Exception as e:
                log_message_fn(f"Fehler beim Erfassen des Konvertierungs-Verhältnisses: {e}")
            if delete_original:
                send_to_trash_fn(target_filepath)
                log_message_fn("Originaldatei in Quarantäne verschoben.")
            if os.path.exists(final_filepath):
                send_to_trash_fn(final_filepath)
            os.rename(temp_output, final_filepath)
            return True, os.path.basename(final_filepath)
        else:
            log_message_fn(f"❌ Fehler bei der Konvertierung von {os.path.basename(target_filepath)}.")
            if os.path.exists(temp_output):
                os.remove(temp_output)
            return False, None
    except JobCancelledError:
        if os.path.exists(temp_output):
            try:
                os.remove(temp_output)
            except OSError:
                pass
        raise
    except Exception as e:
        log_message_fn(f"Konvertierungsfehler: {e}")
        if os.path.exists(temp_output):
            os.remove(temp_output)
        return False, None


# --- Doku/Lokal-Artwork: Pfad-Confinement, Datei-Cover, Keyframe-Szenen & Dual-Poster (ROADMAP #108) ---

_FFMPEG_ARTWORK_SEMAPHORE = threading.BoundedSemaphore(2)
ARTWORK_FFMPEG_TIMEOUT = 8
MAX_LOCAL_SIDECAR_BYTES = 15 * 1024 * 1024  # 15 MiB
_ARTWORK_INCOMPLETE_SUFFIXES = (".part", ".tmp", ".crdownload")
_ARTWORK_IMAGE_EXTENSIONS = (".jpg", ".jpeg", ".png", ".webp")
_ARTWORK_SIDECAR_STEMS = ("poster", "folder", "cover", "thumb", "fanart")

REENCODE_ARTWORK_VF = "scale='min(2400,iw)':-2,setsar=1"
SCENE_EXTRACT_VF = "yadif=0:-1:1,scale='min(1920,trunc(iw*sar/2)*2)':'trunc(ow/(iw*sar/ih)/2)*2',setsar=1"
SCENE_EXTRACT_HDR_VF = (
    "yadif=0:-1:1,colorspace=all=bt709:iall=bt2020:fast=1,"
    "scale='min(1920,trunc(iw*sar/2)*2)':'trunc(ow/(iw*sar/ih)/2)*2',setsar=1"
)
POSTER_CARD_FILTER_COMPLEX = (
    "[0:v]scale=1000:1500:force_original_aspect_ratio=increase,crop=1000:1500,setsar=1,"
    "gblur=sigma=48,eq=brightness=-0.14:contrast=0.92:saturation=0.82,"
    "drawbox=x=0:y=394:w=1000:h=582:color=black@0.32:t=fill[bg];"
    "[0:v]scale=1000:562:flags=lanczos,setsar=1[fg];"
    "[bg][fg]overlay=0:404,"
    "drawbox=x=0:y=403:w=1000:h=1:color=white@0.12:t=fill,"
    "drawbox=x=0:y=966:w=1000:h=1:color=white@0.12:t=fill,"
    "format=yuvj420p"
)
POSTER_CROP_VF = "scale=1000:1500:force_original_aspect_ratio=increase,crop=1000:1500,setsar=1,format=yuvj420p"


def _run_artwork_subprocess(cmd, timeout=ARTWORK_FFMPEG_TIMEOUT):
    """Run ffprobe/ffmpeg under BoundedSemaphore(2) with shell=False and DEVNULL stdin."""
    from .helpers import log_message

    with _FFMPEG_ARTWORK_SEMAPHORE:
        try:
            return subprocess.run(
                cmd, shell=False, stdin=subprocess.DEVNULL,
                stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout,
            )
        except FileNotFoundError:
            log_message(f"ℹ️ [Artwork] '{cmd[0] if cmd else 'ffmpeg'}' nicht verfügbar — lokale Verarbeitung übersprungen.")
            return None
        except (subprocess.TimeoutExpired, OSError) as exc:
            log_message(f"⚠️ [Artwork] Prozessfehler bei {cmd[0] if cmd else 'ffmpeg'}: {exc}")
            return None


def _run_ffmpeg_to_file(cmd, output_path, timeout=ARTWORK_FFMPEG_TIMEOUT):
    proc = _run_artwork_subprocess(cmd, timeout=timeout)
    return bool(proc is not None and proc.returncode == 0 and os.path.isfile(output_path) and os.path.getsize(output_path) > 0)


def _is_safe_artwork_regular_file(path, root_real, is_path_allowed_fn, max_bytes=None):
    """Verify realpath confinement inside root_real, allowed root, regular non-empty file, and non-temp suffix."""
    base_lower = os.path.basename(path or "").lower()
    if not base_lower or base_lower.startswith(".") or base_lower.endswith(_ARTWORK_INCOMPLETE_SUFFIXES):
        return None
    try:
        real_p = os.path.realpath(path)
        if not os.path.isabs(real_p) or os.path.commonpath([root_real, real_p]) != root_real:
            return None
        if not is_path_allowed_fn(real_p):
            return None
        st = os.stat(real_p)
        if not stat.S_ISREG(st.st_mode) or st.st_size <= 0:
            return None
        if max_bytes is not None and st.st_size > max_bytes:
            return None
        return real_p, st
    except (OSError, ValueError):
        return None


def resolve_inbox_project_media(inbox_dir, project_name):
    """Safely resolve a local inbox project to its primary video and confined sidecar images."""
    from .helpers import GROUP_VIDEO_EXTENSIONS, find_sample_video_files, is_path_allowed

    proj_str = str(project_name or "").strip()
    if not inbox_dir or not proj_str or "\x00" in proj_str or proj_str.startswith(("/", "\\")):
        return None
    if any(part in ("", ".", "..") for part in proj_str.replace("\\", "/").split("/")):
        return None

    try:
        real_inbox = os.path.realpath(os.path.abspath(inbox_dir))
        if not os.path.isdir(real_inbox) or not is_path_allowed(real_inbox):
            return None
        candidate = os.path.join(real_inbox, proj_str)
        real_target = os.path.realpath(candidate)
        if os.path.commonpath([real_inbox, real_target]) != real_inbox or real_target == real_inbox or not is_path_allowed(real_target):
            return None
    except (OSError, ValueError):
        return None

    primary_video, primary_mtime_ns, sidecar_files, is_single_file = None, 0, [], False
    if os.path.isfile(real_target):
        checked = _is_safe_artwork_regular_file(candidate, real_inbox, is_path_allowed)
        if not checked or os.path.splitext(checked[0])[1].lower() not in GROUP_VIDEO_EXTENSIONS:
            return None
        rel_from_inbox = os.path.relpath(checked[0], real_inbox).replace("\\", "/")
        if find_sample_video_files([(rel_from_inbox, checked[1].st_size)], relative_to_project=True):
            return None
        primary_video, st = checked
        primary_mtime_ns, is_single_file = st.st_mtime_ns, True
        vdir, vstem = os.path.dirname(primary_video), os.path.splitext(os.path.basename(primary_video))[0].lower()
        try:
            for entry in sorted(os.listdir(vdir)):
                stem, ext = os.path.splitext(entry)
                if ext.lower() in _ARTWORK_IMAGE_EXTENSIONS and stem.lower() == vstem:
                    sc = _is_safe_artwork_regular_file(os.path.join(vdir, entry), real_inbox, is_path_allowed, MAX_LOCAL_SIDECAR_BYTES)
                    if sc:
                        sidecar_files.append(sc[0])
        except OSError:
            pass
    elif os.path.isdir(real_target):
        candidates, rel_to_info = [], {}
        for walk_root, dirs, files in os.walk(real_target, followlinks=False):
            dirs[:] = [d for d in sorted(dirs) if not d.startswith(".") and not os.path.islink(os.path.join(walk_root, d))]
            for fname in sorted(files):
                if fname.startswith(".") or os.path.splitext(fname)[1].lower() not in GROUP_VIDEO_EXTENSIONS:
                    continue
                full_p = os.path.join(walk_root, fname)
                checked = _is_safe_artwork_regular_file(full_p, real_target, is_path_allowed)
                if not checked or os.path.commonpath([real_inbox, checked[0]]) != real_inbox:
                    continue
                rel_p = os.path.relpath(full_p, real_target).replace("\\", "/")
                candidates.append((rel_p, checked[1].st_size))
                rel_to_info[rel_p] = (checked[0], checked[1].st_size, checked[1].st_mtime_ns)
        if candidates:
            samples = find_sample_video_files(candidates, relative_to_project=True)
            pool = [(rp, *rel_to_info[rp]) for rp, _ in candidates if rp not in samples]
            if pool:
                pool.sort(key=lambda item: (-item[2], item[0].lower()))
                primary_video, primary_mtime_ns = pool[0][1], pool[0][3]
            else:
                try:
                    primary_mtime_ns = os.stat(real_target).st_mtime_ns
                except OSError:
                    primary_mtime_ns = 0
        else:
            try:
                primary_mtime_ns = os.stat(real_target).st_mtime_ns
            except OSError:
                primary_mtime_ns = 0

        vstem = os.path.splitext(os.path.basename(primary_video))[0].lower() if primary_video else ""
        wanted_stems = list(_ARTWORK_SIDECAR_STEMS) + ([vstem] if vstem else [])
        scan_dirs = [real_target] + ([os.path.dirname(primary_video)] if primary_video and os.path.dirname(primary_video) != real_target else [])
        seen_sc, prioritized = set(), []
        for sdir in scan_dirs:
            try:
                entries = sorted(os.listdir(sdir))
            except OSError:
                continue
            for entry in entries:
                stem, ext = os.path.splitext(entry)
                if ext.lower() not in _ARTWORK_IMAGE_EXTENSIONS or stem.lower() not in wanted_stems:
                    continue
                sc = _is_safe_artwork_regular_file(os.path.join(sdir, entry), real_target, is_path_allowed, MAX_LOCAL_SIDECAR_BYTES)
                if sc and os.path.commonpath([real_inbox, sc[0]]) == real_inbox and sc[0] not in seen_sc:
                    seen_sc.add(sc[0])
                    prioritized.append((wanted_stems.index(stem.lower()), entry.lower(), sc[0], sc[1].st_mtime_ns))
                    primary_mtime_ns = max(primary_mtime_ns, sc[1].st_mtime_ns)
        prioritized.sort(key=lambda item: (item[0], item[1]))
        sidecar_files = [item[2] for item in prioritized]
    else:
        return None

    return {
        "project_real": real_target, "mtime_ns": primary_mtime_ns,
        "primary_video": primary_video, "sidecar_files": sidecar_files, "is_single_file": is_single_file,
    }


def probe_video_streams_for_artwork(real_video, timeout=ARTWORK_FFMPEG_TIMEOUT):
    """Inspect container streams via ffprobe, separating attached_pic from real video streams."""
    result = {"duration": None, "video_stream_index": None, "attached_pic_index": None, "width": 0, "height": 0, "is_bt2020": False}
    if not real_video or not os.path.isabs(real_video):
        return result
    proc = _run_artwork_subprocess(
        ["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", real_video],
        timeout=timeout,
    )
    if proc is None or proc.returncode != 0:
        return result
    try:
        payload = json.loads((proc.stdout or b"").decode("utf-8", errors="replace"))
    except Exception:
        return result
    if not isinstance(payload, dict):
        return result

    raw_dur = (payload.get("format") or {}).get("duration")
    if raw_dur is not None:
        try:
            dur_f = float(raw_dur)
            if dur_f > 0:
                result["duration"] = dur_f
        except (ValueError, TypeError):
            pass

    for stream in payload.get("streams") or []:
        if stream.get("codec_type") != "video":
            continue
        try:
            idx_int = int(stream.get("index"))
        except (ValueError, TypeError):
            continue
        if idx_int < 0:
            continue
        if (stream.get("disposition") or {}).get("attached_pic") == 1:
            if result["attached_pic_index"] is None:
                result["attached_pic_index"] = idx_int
            continue
        if result["video_stream_index"] is None:
            result["video_stream_index"] = idx_int
            try:
                result["width"] = int(stream.get("width") or 0)
                result["height"] = int(stream.get("height") or 0)
            except (ValueError, TypeError):
                pass
            prim = str(stream.get("color_primaries") or "").lower()
            csp = str(stream.get("color_space") or "").lower()
            result["is_bt2020"] = ("bt2020" in prim) or ("bt2020" in csp)
            if result["duration"] is None and stream.get("duration") is not None:
                try:
                    sdur = float(stream["duration"])
                    if sdur > 0:
                        result["duration"] = sdur
                except (ValueError, TypeError):
                    pass
    return result


def reencode_artwork_to_jpeg(input_path, output_path, timeout=ARTWORK_FFMPEG_TIMEOUT):
    """Re-encode a validated image to a metadata-stripped standard JPEG via ffmpeg."""
    real_in, real_out = os.path.abspath(input_path), os.path.abspath(output_path)
    if not os.path.isabs(real_in) or not os.path.isabs(real_out):
        return False
    cmd = [
        "ffmpeg", "-nostdin", "-y", "-threads", "2", "-max_pixels", "36000000",
        "-i", real_in, "-map_metadata", "-1", "-frames:v", "1", "-update", "1",
        "-vf", REENCODE_ARTWORK_VF, "-pix_fmt", "yuvj420p", "-q:v", "2", real_out,
    ]
    return _run_ffmpeg_to_file(cmd, real_out, timeout=timeout)


def extract_attached_pic_to_jpeg(real_video, stream_index, output_path, timeout=ARTWORK_FFMPEG_TIMEOUT):
    """Extract an embedded attached_pic cover stream to a metadata-stripped JPEG."""
    try:
        idx = int(stream_index)
    except (ValueError, TypeError):
        return False
    if not real_video or not os.path.isabs(real_video) or idx < 0:
        return False
    real_out = os.path.abspath(output_path)
    cmd = [
        "ffmpeg", "-nostdin", "-y", "-threads", "2", "-max_pixels", "36000000",
        "-i", real_video, "-map", f"0:{idx}", "-map_metadata", "-1",
        "-frames:v", "1", "-update", "1", "-vf", REENCODE_ARTWORK_VF,
        "-pix_fmt", "yuvj420p", "-q:v", "2", real_out,
    ]
    return _run_ffmpeg_to_file(cmd, real_out, timeout=timeout)


def compute_scene_timestamps(duration, scene_offset=0):
    """Compute distributed scene seek timestamps for normal, short (<8s), and unknown-duration videos."""
    offset_mod = int(scene_offset or 0) % 5
    if duration is None or duration <= 0:
        return [round(ts + offset_mod * 15.0, 3) for ts in (10.0, 60.0, 180.0, 300.0)]
    if duration < 8.0:
        return [round(min(1.0, duration * 0.5), 3)]
    shift_pct = offset_mod * 0.07
    return [round(duration * (0.10 + ((bp + shift_pct - 0.10) % 0.76)), 3) for bp in (0.16, 0.36, 0.58, 0.78)]


def extract_video_scene_frames(
    real_video, video_stream_index, duration, output_dir,
    scene_offset=0, is_bt2020=False, video_width=0, video_height=0, timeout=ARTWORK_FFMPEG_TIMEOUT,
):
    """Extract up to 4 fast keyframe-seeked scenes with black-frame fallback and SAR/interlace normalization."""
    if not real_video or not os.path.isabs(real_video) or video_stream_index is None:
        return []
    try:
        v_idx = int(video_stream_index)
    except (ValueError, TypeError):
        return []
    if v_idx < 0:
        return []

    timestamps = compute_scene_timestamps(duration, scene_offset=scene_offset)
    min_frame_bytes = (18 * 1024) if (int(video_height or 0) >= 720 or int(video_width or 0) >= 1280) else (4 * 1024)

    def _extract_single(ts_val, dest_path):
        def _run_vf(vf_str):
            cmd = [
                "ffmpeg", "-nostdin", "-y", "-threads", "2", "-ss", f"{ts_val:.3f}",
                "-i", real_video, "-map", f"0:{v_idx}", "-map_metadata", "-1",
                "-frames:v", "1", "-update", "1", "-vf", vf_str,
                "-pix_fmt", "yuvj420p", "-q:v", "2", dest_path,
            ]
            return _run_ffmpeg_to_file(cmd, dest_path, timeout=timeout)

        if is_bt2020:
            if _run_vf(SCENE_EXTRACT_HDR_VF):
                return True
            if os.path.exists(dest_path):
                try:
                    os.remove(dest_path)
                except OSError:
                    pass
        return _run_vf(SCENE_EXTRACT_VF)

    frames = []
    for idx, ts in enumerate(timestamps):
        out_path = os.path.join(output_dir, f"scene_{idx}.jpg")
        if not _extract_single(ts, out_path):
            continue
        chosen_path, chosen_ts = out_path, ts
        try:
            fsize = os.path.getsize(out_path)
        except OSError:
            continue

        if fsize < min_frame_bytes and (duration is None or duration >= 8.0):
            if duration is not None and duration > 0:
                fb_ts = round(min(max(0.0, duration - 0.5), ts + min(10.0, max(2.0, duration * 0.04))), 3)
            else:
                fb_ts = round(ts + 5.0, 3)
            if fb_ts > ts:
                fb_path = os.path.join(output_dir, f"scene_{idx}_fb.jpg")
                if _extract_single(fb_ts, fb_path):
                    try:
                        fb_size = os.path.getsize(fb_path)
                    except OSError:
                        fb_size = 0
                    if fb_size > fsize:
                        chosen_path, chosen_ts, fsize = fb_path, fb_ts, fb_size
        frames.append({"path": chosen_path, "timestamp_sec": chosen_ts, "size": fsize})
    return frames


def generate_dual_2x3_posters(source_image_path, card_out_path, crop_out_path, timeout=ARTWORK_FFMPEG_TIMEOUT):
    """Generate both the refined 2:3 poster card (y=404) and borderless 2:3 crop from a 16:9 source."""
    real_in, real_card, real_crop = os.path.abspath(source_image_path), os.path.abspath(card_out_path), os.path.abspath(crop_out_path)
    if not os.path.isabs(real_in):
        return False, False
    base = ["ffmpeg", "-nostdin", "-y", "-threads", "2", "-max_pixels", "36000000", "-i", real_in, "-map_metadata", "-1", "-frames:v", "1", "-update", "1"]
    card_ok = _run_ffmpeg_to_file(base + ["-filter_complex", POSTER_CARD_FILTER_COMPLEX, "-q:v", "2", real_card], real_card, timeout=timeout)
    crop_ok = _run_ffmpeg_to_file(base + ["-vf", POSTER_CROP_VF, "-q:v", "2", real_crop], real_crop, timeout=timeout)
    return card_ok, crop_ok
