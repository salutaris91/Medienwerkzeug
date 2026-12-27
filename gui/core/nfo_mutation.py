"""Safe, field-scoped mutations for existing Kodi-compatible NFO files."""

from __future__ import annotations

import hashlib
import os
import re
import shutil
import stat
import tempfile
import time
import xml.etree.ElementTree as ET
from xml.sax.saxutils import escape


SUPPORTED_ROOTS = {"movie", "tvshow", "season", "episodedetails"}
COLLECTION_ALLOWED_ROOTS = {"movie", "tvshow"}
TAG_ALLOWED_ROOTS = {"movie", "tvshow"}
MAX_NFO_BACKUPS = 3
SINGLE_VALUE_TAGS = {
    "title": "title",
    "year": "year",
    "plot": "plot",
    "fsk": "mpaa",
}
_TMDB_COLLECTION_ID_RE = re.compile(r"^\d{1,12}$")
_CONTROL_CHARS_RE = re.compile(r"[\x00-\x1f\x7f]")
_XML_ESCAPE_ENTITIES = {'"': "&quot;", "'": "&apos;"}


class NfoConflictError(RuntimeError):
    """Raised when an NFO changed after its preview was created."""


def make_nfo_fingerprint(nfo_path: str) -> dict | None:
    """Return a content fingerprint, or ``None`` when the file is absent."""
    if not os.path.exists(nfo_path):
        return None
    stat_result = os.stat(nfo_path)
    with open(nfo_path, "rb") as nfo_file:
        digest = hashlib.sha256(nfo_file.read()).hexdigest()
    return {
        "path": os.path.realpath(nfo_path),
        "mtime_ns": str(stat_result.st_mtime_ns),
        "size": stat_result.st_size,
        "hash": digest,
    }


def assert_nfo_fingerprint(nfo_path: str, expected: dict | None) -> None:
    """Reject creation or mutation when the preview snapshot is stale."""
    current = make_nfo_fingerprint(nfo_path)
    if expected is None:
        if current is not None:
            raise NfoConflictError(
                f"{os.path.basename(nfo_path)} wurde seit der Vorschau neu angelegt."
            )
        return
    if current is None:
        raise NfoConflictError(
            f"{os.path.basename(nfo_path)} fehlt seit der Vorschau."
        )
    if (
        current["path"] != os.path.realpath(expected.get("path", ""))
        or current["size"] != expected.get("size")
        or current["hash"] != expected.get("hash")
    ):
        raise NfoConflictError(
            f"{os.path.basename(nfo_path)} wurde seit der Vorschau verändert."
        )


def normalize_fsk(value) -> str:
    """Normalize a supported German age rating to Kodi's ``FSK N`` value."""
    text = str(value or "").strip()
    match = re.fullmatch(r"(?:FSK\s*)?(0|6|12|16|18)\+?", text, re.IGNORECASE)
    return f"FSK {match.group(1)}" if match else ""


def _detect_xml_encoding(content: bytes) -> str:
    """Return the declared byte encoding without rewriting the XML declaration."""
    if content.startswith((b"\xff\xfe", b"\xfe\xff", b"\xff\xfe\x00\x00", b"\x00\x00\xfe\xff")):
        raise ValueError("UTF-16/UTF-32-NFOs können nicht bytegenau ergänzt werden.")
    declaration = re.match(
        rb"(?:\xef\xbb\xbf)?\s*<\?xml\s+[^>]*encoding=[\"'](?P<encoding>[^\"']+)[\"']",
        content,
        re.IGNORECASE,
    )
    return declaration.group("encoding").decode("ascii") if declaration else "utf-8"


def _encode_xml_text(value: str, encoding: str) -> bytes:
    try:
        return escape(str(value)).encode(encoding)
    except (LookupError, UnicodeEncodeError) as error:
        raise ValueError(
            f"Wert kann nicht in der vorhandenen XML-Kodierung {encoding} gespeichert werden."
        ) from error


def _encode_xml_strict(value: str, encoding: str) -> bytes:
    """Escape XML text and quotes (&, <, >, ", ') for safe <set> text/attribute serialization."""
    try:
        return escape(str(value), _XML_ESCAPE_ENTITIES).encode(encoding)
    except (LookupError, UnicodeEncodeError) as error:
        raise ValueError(
            f"Wert kann nicht in der vorhandenen XML-Kodierung {encoding} gespeichert werden."
        ) from error


def normalize_nfo_collections(raw_collections) -> list[dict]:
    """Normalize and deduplicate collection entries (case-insensitive, order-preserving)."""
    if raw_collections is None:
        return []
    if isinstance(raw_collections, (str, dict)):
        items = [raw_collections]
    elif isinstance(raw_collections, (list, tuple)):
        items = list(raw_collections)
    else:
        raise ValueError("Sammlungen müssen als Liste übergeben werden.")

    normalized: list[dict] = []
    seen_index: dict[str, int] = {}
    for entry in items:
        if entry is None:
            continue
        raw_name = ""
        raw_tmdb_id = None
        if isinstance(entry, str):
            raw_name = entry
        elif isinstance(entry, dict):
            raw_name = entry.get("name", "")
            raw_tmdb_id = (
                entry.get("tmdb_collection_id")
                if entry.get("tmdb_collection_id") is not None
                else entry.get("tmdbcolid")
            )
        else:
            raise ValueError("Ungültiger Sammlungs-Eintrag.")

        clean_name = _CONTROL_CHARS_RE.sub("", str(raw_name or "")).strip()
        if not clean_name:
            continue

        clean_tmdb_id = None
        if raw_tmdb_id is not None and not isinstance(raw_tmdb_id, bool):
            candidate = str(raw_tmdb_id).strip()
            if _TMDB_COLLECTION_ID_RE.fullmatch(candidate):
                clean_tmdb_id = candidate

        key = clean_name.casefold()
        if key in seen_index:
            existing = normalized[seen_index[key]]
            if existing["tmdb_collection_id"] is None and clean_tmdb_id is not None:
                existing["tmdb_collection_id"] = clean_tmdb_id
            continue

        seen_index[key] = len(normalized)
        normalized.append({"name": clean_name, "tmdb_collection_id": clean_tmdb_id})

    return normalized


def extract_nfo_collections(source, *, strict: bool = False) -> list[dict]:
    """Extract normalized ``<set>`` collection entries from a movie/tvshow NFO.

    When ``strict=True``, read/parse/root-tag errors raise ``OSError``, ``ET.ParseError``,
    or ``ValueError`` instead of returning ``[]`` so callers can distinguish
    "no collections present" from "file unreadable or malformed".
    """
    if source is None:
        if strict:
            raise ValueError("Keine NFO-Quelle angegeben.")
        return []

    root = None
    if isinstance(source, ET.Element):
        root = source
    elif isinstance(source, (bytes, bytearray)):
        try:
            root = ET.fromstring(bytes(source))
        except ET.ParseError:
            if strict:
                raise
            return []
    elif isinstance(source, (str, os.PathLike)):
        if isinstance(source, str) and source.lstrip().startswith("<"):
            try:
                root = ET.fromstring(source)
            except ET.ParseError:
                if strict:
                    raise
                return []
        else:
            path_str = os.fspath(source)
            if not path_str or not os.path.isfile(path_str):
                if strict:
                    raise FileNotFoundError(f"NFO-Datei nicht gefunden: {path_str}")
                return []
            try:
                with open(path_str, "rb") as nfo_file:
                    root = ET.fromstring(nfo_file.read())
            except (OSError, ET.ParseError):
                if strict:
                    raise
                return []
    else:
        if strict:
            raise TypeError(f"Nicht unterstützte NFO-Quelle: {type(source).__name__}")
        return []

    root_tag = root.tag.split("}")[-1].lower()
    if root_tag not in COLLECTION_ALLOWED_ROOTS:
        if strict:
            raise ValueError(
                f"Ungültiges NFO Root-Tag für Sammlungen (<set>): <{root.tag}>."
            )
        return []

    raw_entries: list[dict] = []
    for child in root:
        child_tag = child.tag.split("}")[-1].lower()
        if child_tag != "set":
            continue

        tmdb_col_id = None
        for attr_key, attr_val in child.attrib.items():
            if attr_key.split("}")[-1].lower() == "tmdbcolid":
                candidate = str(attr_val or "").strip()
                if _TMDB_COLLECTION_ID_RE.fullmatch(candidate):
                    tmdb_col_id = candidate
                break

        name_child = None
        for sub in child:
            if sub.tag.split("}")[-1].lower() == "name":
                name_child = sub
                break

        if name_child is not None:
            raw_name = "".join(name_child.itertext()).strip()
        else:
            raw_name = (child.text or "").strip()

        if not raw_name:
            continue
        raw_entries.append({"name": raw_name, "tmdb_collection_id": tmdb_col_id})

    return normalize_nfo_collections(raw_entries)


def normalize_nfo_tags(raw_tags) -> list[str]:
    """Normalize and deduplicate NFO ``<tag>`` values (case-insensitive, order-preserving)."""
    if raw_tags is None:
        return []
    items = [raw_tags] if isinstance(raw_tags, str) else (list(raw_tags) if isinstance(raw_tags, (list, tuple)) else None)
    if items is None:
        raise ValueError("Tags müssen als Liste übergeben werden.")
    out, seen = [], set()
    for entry in items:
        if entry is None:
            continue
        if not isinstance(entry, str):
            raise ValueError("Ungültiger Tag-Eintrag.")
        clean = _CONTROL_CHARS_RE.sub("", entry).strip()
        if clean and clean.casefold() not in seen:
            seen.add(clean.casefold())
            out.append(clean)
    return out


def extract_nfo_tags(source, *, strict: bool = False) -> list[str]:
    """Extract normalized direct-child ``<tag>`` values from a movie/tvshow NFO."""
    if source is None:
        if strict:
            raise ValueError("Keine NFO-Quelle angegeben.")
        return []
    try:
        if isinstance(source, ET.Element):
            root = source
        elif isinstance(source, (bytes, bytearray)):
            root = ET.fromstring(bytes(source))
        elif isinstance(source, str) and source.lstrip().startswith("<"):
            root = ET.fromstring(source)
        elif isinstance(source, (str, os.PathLike)):
            nfo_path = os.fspath(source)
            if not nfo_path or not os.path.isfile(nfo_path):
                if strict:
                    raise FileNotFoundError(f"NFO-Datei nicht gefunden: {nfo_path}")
                return []
            with open(nfo_path, "rb") as nfo_file:
                root = ET.fromstring(nfo_file.read())
        else:
            if strict:
                raise TypeError(f"Nicht unterstützte NFO-Quelle: {type(source).__name__}")
            return []
    except (OSError, ET.ParseError):
        if strict:
            raise
        return []
    if root.tag.split("}")[-1].lower() not in TAG_ALLOWED_ROOTS:
        if strict:
            raise ValueError(f"Ungültiges NFO Root-Tag für Tags (<tag>): <{root.tag}>.")
        return []
    return normalize_nfo_tags(["".join(child.itertext()).strip() for child in root if child.tag.split("}")[-1].lower() == "tag"])


def render_nfo_set_xml(collections) -> str:
    """Render Emby-4.8/4.9-compliant ``<set>`` XML blocks without ``<overview>``."""
    normalized = normalize_nfo_collections(collections)
    parts: list[str] = []
    for item in normalized:
        escaped_name = escape(item["name"], _XML_ESCAPE_ENTITIES)
        tmdb_col_id = item.get("tmdb_collection_id")
        if tmdb_col_id:
            escaped_id = escape(tmdb_col_id, _XML_ESCAPE_ENTITIES)
            parts.append(f'  <set tmdbcolid="{escaped_id}">\n    <name>{escaped_name}</name>\n  </set>\n')
        else:
            parts.append(f"  <set>\n    <name>{escaped_name}</name>\n  </set>\n")
    return "".join(parts)


def _replace_or_insert_single(
    content: bytes,
    root_tag: str,
    tag: str,
    value: str,
    encoding: str,
) -> bytes:
    pattern = re.compile(
        rb"(?P<open><" + tag.encode("ascii") + rb"(?:\s[^>]*)?>)"
        rb"(?P<value>.*?)"
        rb"(?P<close></" + tag.encode("ascii") + rb"\s*>)",
        re.DOTALL | re.IGNORECASE,
    )
    matches = list(pattern.finditer(content))
    if len(matches) > 1:
        raise ValueError(f"Mehrere <{tag}>-Tags gefunden. Bitte manuell bereinigen.")

    escaped_value = _encode_xml_text(value, encoding)
    if matches:
        return pattern.sub(
            lambda match: match.group("open") + escaped_value + match.group("close"),
            content,
            count=1,
        )

    closing_tag = f"</{root_tag}>".encode("utf-8")
    insertion_index = content.rfind(closing_tag)
    if insertion_index == -1:
        raise ValueError(f"NFO-Datei ist unvollständig (End-Tag </{root_tag}> fehlt).")
    new_tag = b"  <" + tag.encode("ascii") + b">" + escaped_value
    new_tag += b"</" + tag.encode("ascii") + b">\n"
    return content[:insertion_index] + new_tag + content[insertion_index:]


def _remove_single_tag(content: bytes, tag: str) -> bytes:
    tag_bytes = tag.encode("ascii")
    multi_pattern = re.compile(
        rb"<" + tag_bytes + rb"(?:\s[^>]*)?>.*?</" + tag_bytes + rb"\s*>",
        re.DOTALL | re.IGNORECASE,
    )
    matches = list(multi_pattern.finditer(content))
    if len(matches) > 1:
        raise ValueError(f"Mehrere <{tag}>-Tags gefunden. Bitte manuell bereinigen.")
    if not matches:
        return content
    line_pattern = re.compile(
        rb"[ \t]*<" + tag_bytes + rb"(?:\s[^>]*)?>.*?</" + tag_bytes + rb"\s*>\r?\n?",
        re.DOTALL | re.IGNORECASE,
    )
    return line_pattern.sub(b"", content, count=1)


def _replace_or_insert_genres(
    content: bytes,
    root_tag: str,
    genres,
    encoding: str,
    *,
    allow_clear: bool = False,
) -> bytes:
    if isinstance(genres, str):
        values = [part.strip() for part in re.split(r"[,;]", genres) if part.strip()]
    else:
        values = [str(part).strip() for part in (genres or []) if str(part).strip()]

    pattern = re.compile(rb"[ \t]*<genre(?:\s[^>]*)?>.*?</genre\s*>\r?\n?", re.DOTALL | re.IGNORECASE)
    if not values:
        if allow_clear:
            return pattern.sub(b"", content)
        return content

    matches = list(pattern.finditer(content))
    replacement = b"".join(
        b"  <genre>" + _encode_xml_text(value, encoding) + b"</genre>\n"
        for value in values
    )
    if matches:
        start = matches[0].start()
        end = matches[-1].end()
        return content[:start] + replacement + content[end:]

    closing_tag = f"</{root_tag}>".encode("utf-8")
    insertion_index = content.rfind(closing_tag)
    if insertion_index == -1:
        raise ValueError(f"NFO-Datei ist unvollständig (End-Tag </{root_tag}> fehlt).")
    return content[:insertion_index] + replacement + content[insertion_index:]


def _scan_root_direct_sets(
    content: bytes,
    root_tag: str,
    target_tag: bytes = b"set",
) -> tuple[list[tuple[int, int, bool]], int | None]:
    """Locate direct-child ``<target_tag>`` byte spans and the root closing tag offset.

    Skips XML comments, CDATA sections, processing instructions, DOCTYPE
    declarations, and nested elements inside other child nodes.
    """
    length = len(content)
    pos = 0
    depth = 0
    root_tag_lower = root_tag.encode("ascii").lower()
    target_lower = target_tag.lower()
    spans: list[tuple[int, int, bool]] = []
    active_set_start: int | None = None
    root_close_start: int | None = None

    while pos < length:
        lt = content.find(b"<", pos)
        if lt == -1:
            break

        if content.startswith(b"<!--", lt):
            end = content.find(b"-->", lt + 4)
            if end == -1:
                break
            pos = end + 3
            continue

        if content.startswith(b"<![CDATA[", lt):
            end = content.find(b"]]>", lt + 9)
            if end == -1:
                break
            pos = end + 3
            continue

        if content.startswith(b"<?", lt):
            end = content.find(b"?>", lt + 2)
            if end == -1:
                break
            pos = end + 2
            continue

        if content.startswith(b"<!", lt):
            idx = lt + 2
            in_quote = None
            bracket_depth = 0
            while idx < length:
                ch = content[idx]
                if in_quote is not None:
                    if ch == in_quote:
                        in_quote = None
                else:
                    if ch in (0x22, 0x27):
                        in_quote = ch
                    elif ch == 0x5B:
                        bracket_depth += 1
                    elif ch == 0x5D and bracket_depth > 0:
                        bracket_depth -= 1
                    elif ch == 0x3E and bracket_depth == 0:
                        idx += 1
                        break
                idx += 1
            pos = idx
            continue

        if content.startswith(b"</", lt):
            gt = content.find(b">", lt + 2)
            if gt == -1:
                break
            tag_name = content[lt + 2:gt].strip().lower()
            if depth == 2 and active_set_start is not None and tag_name == target_lower:
                spans.append((active_set_start, gt + 1, False))
                active_set_start = None
            if depth == 1 and tag_name == root_tag_lower and root_close_start is None:
                root_close_start = lt
            if depth > 0:
                depth -= 1
            pos = gt + 1
            continue

        idx = lt + 1
        while idx < length and content[idx] not in (0x20, 0x09, 0x0A, 0x0D, 0x2F, 0x3E):
            idx += 1
        tag_name = content[lt + 1:idx].lower()
        in_quote = None
        while idx < length:
            ch = content[idx]
            if in_quote is not None:
                if ch == in_quote:
                    in_quote = None
            else:
                if ch in (0x22, 0x27):
                    in_quote = ch
                elif ch == 0x3E:
                    break
            idx += 1
        if idx >= length:
            break
        gt = idx
        is_self_closing = gt > lt + 1 and content[gt - 1] == 0x2F

        if depth == 0:
            if not is_self_closing:
                depth = 1
        elif depth == 1:
            if tag_name == target_lower:
                if is_self_closing:
                    spans.append((lt, gt + 1, True))
                else:
                    active_set_start = lt
                    depth = 2
            else:
                if not is_self_closing:
                    depth = 2
        else:
            if not is_self_closing:
                depth += 1

        pos = gt + 1

    return spans, root_close_start


def _expand_set_span(content: bytes, start: int, end: int) -> tuple[int, int]:
    """Expand a direct-child ``<set>`` span to its full line(s) when it owns them."""
    line_start = start
    while line_start > 0 and content[line_start - 1] in (0x20, 0x09):
        line_start -= 1
    at_line_start = line_start == 0 or content[line_start - 1] in (0x0A, 0x0D)

    trail_end = end
    length = len(content)
    while trail_end < length and content[trail_end] in (0x20, 0x09):
        trail_end += 1

    has_eol = False
    eol_end = trail_end
    if trail_end < length and content[trail_end:trail_end + 2] == b"\r\n":
        has_eol = True
        eol_end = trail_end + 2
    elif trail_end < length and content[trail_end:trail_end + 1] in (b"\n", b"\r"):
        has_eol = True
        eol_end = trail_end + 1

    if at_line_start and has_eol:
        return line_start, eol_end
    return start, end


def _replace_or_insert_sets(
    content: bytes,
    root_tag: str,
    collections,
    encoding: str,
    *,
    allow_clear: bool = False,
) -> bytes:
    """Replace, insert, or clear 0..n Emby-compliant direct-child ``<set>`` blocks."""
    if root_tag not in COLLECTION_ALLOWED_ROOTS:
        raise ValueError(
            f"Sammlungen (<set>) sind nur für movie/tvshow-NFOs erlaubt, nicht für <{root_tag}>."
        )

    normalized = normalize_nfo_collections(collections)
    raw_spans, root_close_start = _scan_root_direct_sets(content, root_tag)
    expanded_spans = [
        (*_expand_set_span(content, start, end), is_self_closing)
        for start, end, is_self_closing in raw_spans
    ]

    if not normalized:
        if allow_clear and expanded_spans:
            parts: list[bytes] = []
            last_pos = 0
            for start, end, _ in expanded_spans:
                parts.append(content[last_pos:start])
                last_pos = end
            parts.append(content[last_pos:])
            return b"".join(parts)
        return content

    replacement_parts: list[bytes] = []
    for item in normalized:
        escaped_name = _encode_xml_strict(item["name"], encoding)
        tmdb_col_id = item.get("tmdb_collection_id")
        if tmdb_col_id:
            escaped_id = _encode_xml_strict(tmdb_col_id, encoding)
            replacement_parts.append(
                b'  <set tmdbcolid="' + escaped_id + b'">\n    <name>' + escaped_name + b"</name>\n  </set>\n"
            )
        else:
            replacement_parts.append(
                b"  <set>\n    <name>" + escaped_name + b"</name>\n  </set>\n"
            )
    replacement = b"".join(replacement_parts)

    if expanded_spans:
        anchor_idx = 0
        for idx, (_, _, is_self_closing) in enumerate(expanded_spans):
            if not is_self_closing:
                anchor_idx = idx
                break
        parts = []
        last_pos = 0
        for idx, (start, end, _) in enumerate(expanded_spans):
            parts.append(content[last_pos:start])
            if idx == anchor_idx:
                parts.append(replacement)
            last_pos = end
        parts.append(content[last_pos:])
        return b"".join(parts)

    if root_close_start is None:
        raise ValueError(f"NFO-Datei ist unvollständig (End-Tag </{root_tag}> fehlt).")
    prefix = content[:root_close_start]
    if prefix and not prefix.endswith((b"\n", b"\r")):
        replacement = b"\n" + replacement
    return prefix + replacement + content[root_close_start:]


def _insert_tags_additive(
    content: bytes,
    root_tag: str,
    tags_add,
    encoding: str,
) -> bytes:
    """Insert missing direct-child ``<tag>`` elements byte-accurately (strictly add-only)."""
    if root_tag not in TAG_ALLOWED_ROOTS:
        raise ValueError(f"Tags (<tag>) sind nur für movie/tvshow-NFOs erlaubt, nicht für <{root_tag}>.")
    candidates = normalize_nfo_tags(tags_add)
    if not candidates:
        return content
    existing_cf = {tag.casefold() for tag in extract_nfo_tags(content, strict=True)}
    to_add = [tag for tag in candidates if tag.casefold() not in existing_cf]
    if not to_add:
        return content

    eol = b"\r\n" if b"\r\n" in content else b"\n"
    addition = b"".join(b"  <tag>" + _encode_xml_text(tag, encoding) + b"</tag>" + eol for tag in to_add)
    spans, root_close_start = _scan_root_direct_sets(content, root_tag, target_tag=b"tag")
    if spans:
        insert_pos = spans[-1][1]
        while insert_pos < len(content) and content[insert_pos] in (0x20, 0x09):
            insert_pos += 1
        if content[insert_pos:insert_pos + 2] == b"\r\n":
            insert_pos += 2
        elif content[insert_pos:insert_pos + 1] in (b"\n", b"\r"):
            insert_pos += 1
        else:
            addition = eol + addition
        return content[:insert_pos] + addition + content[insert_pos:]

    if root_close_start is None:
        raise ValueError(f"NFO-Datei ist unvollständig (End-Tag </{root_tag}> fehlt).")
    prefix = content[:root_close_start]
    if prefix and not prefix.endswith((b"\n", b"\r")):
        addition = eol + addition
    return prefix + addition + content[root_close_start:]


def _remove_tags_targeted(
    content: bytes,
    root_tag: str,
    tags_remove,
    encoding: str,
) -> bytes:
    """Remove matching direct-child ``<tag>`` elements byte-accurately while preserving unrelated bytes."""
    if root_tag not in TAG_ALLOWED_ROOTS:
        raise ValueError(f"Tags (<tag>) sind nur für movie/tvshow-NFOs erlaubt, nicht für <{root_tag}>.")
    targets = normalize_nfo_tags(tags_remove)
    if not targets:
        return content
    target_cf = {tag.casefold() for tag in targets}
    raw_spans, _ = _scan_root_direct_sets(content, root_tag, target_tag=b"tag")
    if not raw_spans:
        return content

    remove_spans: list[tuple[int, int]] = []
    for start, end, is_self_closing in raw_spans:
        if is_self_closing:
            continue
        raw_elem = content[start:end]
        try:
            elem = ET.fromstring(raw_elem.decode(encoding))
        except (LookupError, UnicodeDecodeError, ET.ParseError) as error:
            raise ValueError(f"<tag>-Element konnte nicht dekodiert werden: {error}") from error
        tag_text = _CONTROL_CHARS_RE.sub("", "".join(elem.itertext())).strip()
        if tag_text and tag_text.casefold() in target_cf:
            remove_spans.append(_expand_set_span(content, start, end))

    if not remove_spans:
        return content

    parts: list[bytes] = []
    last_pos = 0
    for start, end in remove_spans:
        if start < last_pos:
            start = last_pos
        parts.append(content[last_pos:start])
        last_pos = max(last_pos, end)
    parts.append(content[last_pos:])
    return b"".join(parts)


def _backup_sort_key(backup_name: str, prefix: str) -> tuple[str, int]:
    """Parse ``<nfo>.bak.<YYYYMMDD_HHMMSS>[_<n>]`` suffix for deterministic ordering."""
    tail = backup_name[len(prefix):]
    match = re.fullmatch(r"(\d{8}_\d{6})(?:_(\d+))?", tail)
    if match:
        return match.group(1), int(match.group(2) or 0)
    return tail, 0


def _prune_nfo_backups(
    nfo_path: str,
    max_backups: int = MAX_NFO_BACKUPS,
    *,
    keep_path: str | None = None,
) -> None:
    """Keep at most ``max_backups`` newest ``.bak.*`` files for ``nfo_path`` (best-effort)."""
    if max_backups < 1:
        return
    parent_dir = os.path.dirname(nfo_path) or "."
    prefix = f"{os.path.basename(nfo_path)}.bak."
    keep_real = os.path.realpath(keep_path) if keep_path else None
    try:
        entries = os.listdir(parent_dir)
    except OSError:
        return

    candidates: list[tuple[int, str, int, str]] = []
    for entry in entries:
        if not entry.startswith(prefix):
            continue
        full_path = os.path.join(parent_dir, entry)
        try:
            if os.path.islink(full_path) or not os.path.isfile(full_path):
                continue
            mtime_ns = os.stat(full_path).st_mtime_ns
        except OSError:
            continue
        ts_part, suffix_num = _backup_sort_key(entry, prefix)
        candidates.append((mtime_ns, ts_part, suffix_num, full_path))

    if len(candidates) <= max_backups:
        return

    candidates.sort(key=lambda item: (item[0], item[1], item[2]), reverse=True)
    kept: list[str] = []
    if keep_real:
        for _, _, _, path in candidates:
            if os.path.realpath(path) == keep_real:
                kept.append(path)
                break
    for _, _, _, path in candidates:
        if len(kept) >= max_backups:
            break
        if path not in kept:
            kept.append(path)

    kept_set = set(kept)
    for _, _, _, path in candidates:
        if path in kept_set:
            continue
        try:
            os.unlink(path)
        except OSError:
            pass


def patch_nfo_fields(
    nfo_path: str,
    fields: dict,
    *,
    expected_fingerprint: dict | None | object = ...,
    create_backup: bool = True,
    allow_clear: bool = False,
) -> tuple[bool, str]:
    """Patch selected fields (and optionally clear explicitly empty ones) while preserving unrelated bytes."""
    if expected_fingerprint is not ...:
        assert_nfo_fingerprint(nfo_path, expected_fingerprint)

    try:
        with open(nfo_path, "rb") as nfo_file:
            original = nfo_file.read()
    except OSError as error:
        return False, f"NFO Lesefehler: {error}"

    try:
        root = ET.fromstring(original)
    except ET.ParseError as error:
        return False, f"Original-XML fehlerhaft: {error}"
    root_tag = root.tag.split("}")[-1]
    if root_tag not in SUPPORTED_ROOTS:
        return False, f"Ungültiges NFO Root-Tag: {root.tag}"
    if any("}" in element.tag for element in root.iter()):
        return False, "XML-Namespaces werden für sichere NFO-Patches nicht unterstützt."
    try:
        xml_encoding = _detect_xml_encoding(original)
    except ValueError as error:
        return False, f"NFO-Patch abgebrochen: {error}"

    fields_dict = fields or {}
    collections_explicit = fields_dict.get("collections_explicit") is True
    selected = {}
    cleared = set()
    for field, value in fields_dict.items():
        if value is None or field == "collections_explicit":
            continue
        if field == "fsk":
            raw_fsk = str(value).strip()
            if not raw_fsk:
                if allow_clear:
                    cleared.add("fsk")
                continue
            value = normalize_fsk(raw_fsk)
            if value:
                selected["fsk"] = value
        elif field == "genres":
            if isinstance(value, str):
                genre_values = [part.strip() for part in re.split(r"[,;]", value) if part.strip()]
            else:
                genre_values = [str(part).strip() for part in (value or []) if str(part).strip()]
            if genre_values:
                selected["genres"] = genre_values
            elif allow_clear:
                cleared.add("genres")
        elif field == "collections":
            try:
                collection_values = normalize_nfo_collections(value)
            except ValueError as error:
                return False, f"NFO-Patch abgebrochen: {error}"
            if root_tag not in COLLECTION_ALLOWED_ROOTS:
                if collection_values:
                    return (
                        False,
                        f"Sammlungen (<set>) sind nur für Film- und Serien-NFOs (movie/tvshow) erlaubt, nicht für <{root_tag}>.",
                    )
                continue
            if collection_values:
                selected["collections"] = collection_values
            elif allow_clear or collections_explicit:
                cleared.add("collections")
        elif field in ("tags_add", "tags_remove"):
            try:
                tag_values = normalize_nfo_tags(value)
            except ValueError as error:
                return False, f"NFO-Patch abgebrochen: {error}"
            if root_tag not in TAG_ALLOWED_ROOTS:
                return (
                    False,
                    f"Tags (<tag>) sind nur für Film- und Serien-NFOs (movie/tvshow) erlaubt, nicht für <{root_tag}>.",
                )
            if tag_values:
                selected[field] = tag_values
        elif field in SINGLE_VALUE_TAGS:
            text_val = str(value).strip()
            if text_val:
                selected[field] = text_val
            elif allow_clear:
                cleared.add(field)
    if "tags_add" in selected and "tags_remove" in selected:
        add_cf = {tag.casefold() for tag in selected["tags_add"]}
        overlap = [tag for tag in selected["tags_remove"] if tag.casefold() in add_cf]
        if overlap:
            return (
                False,
                f"NFO-Patch abgebrochen: Tag(s) können nicht gleichzeitig hinzugefügt und entfernt werden: {', '.join(overlap)}.",
            )
    if not selected and not cleared:
        return True, "Keine ausgewählten Metadaten geändert."

    updated = original
    try:
        for field in ("title", "year", "plot", "fsk"):
            if field in selected:
                updated = _replace_or_insert_single(
                    updated,
                    root_tag,
                    SINGLE_VALUE_TAGS[field],
                    selected[field],
                    xml_encoding,
                )
            elif field in cleared:
                updated = _remove_single_tag(updated, SINGLE_VALUE_TAGS[field])
        if "genres" in selected:
            updated = _replace_or_insert_genres(
                updated, root_tag, selected["genres"], xml_encoding
            )
        elif "genres" in cleared:
            updated = _replace_or_insert_genres(
                updated, root_tag, [], xml_encoding, allow_clear=True
            )
        if "collections" in selected:
            updated = _replace_or_insert_sets(
                updated, root_tag, selected["collections"], xml_encoding
            )
        elif "collections" in cleared:
            updated = _replace_or_insert_sets(
                updated, root_tag, [], xml_encoding, allow_clear=True
            )
        if "tags_remove" in selected:
            updated = _remove_tags_targeted(
                updated, root_tag, selected["tags_remove"], xml_encoding
            )
        if "tags_add" in selected:
            updated = _insert_tags_additive(
                updated, root_tag, selected["tags_add"], xml_encoding
            )
        ET.fromstring(updated)
    except (ValueError, ET.ParseError) as error:
        return False, f"NFO-Patch abgebrochen: {error}"

    if updated == original:
        return True, "NFO war bereits unverändert."

    temp_path = None
    try:
        original_mode = stat.S_IMODE(os.stat(nfo_path).st_mode)
        if create_backup:
            timestamp = time.strftime("%Y%m%d_%H%M%S")
            backup_path = f"{nfo_path}.bak.{timestamp}"
            suffix = 1
            while os.path.exists(backup_path):
                backup_path = f"{nfo_path}.bak.{timestamp}_{suffix}"
                suffix += 1
            shutil.copy2(nfo_path, backup_path)
            _prune_nfo_backups(nfo_path, MAX_NFO_BACKUPS, keep_path=backup_path)

        descriptor, temp_path = tempfile.mkstemp(dir=os.path.dirname(nfo_path), text=False)
        with os.fdopen(descriptor, "wb") as temp_file:
            temp_file.write(updated)
        os.chmod(temp_path, original_mode)
        os.replace(temp_path, nfo_path)
        temp_path = None
        return True, "NFO-Metadaten erfolgreich aktualisiert."
    except OSError as error:
        return False, f"Fehler beim Speichern: {error}"
    finally:
        if temp_path and os.path.exists(temp_path):
            try:
                os.unlink(temp_path)
            except OSError:
                pass
