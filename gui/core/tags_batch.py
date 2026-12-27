"""Dry-run preview and idempotent Emby bulk tagging & targeted removal (ROADMAP #126–#128)."""
from __future__ import annotations
import os, re, xml.etree.ElementTree as ET
from gui.core.collections import CollectionNotFoundError, CollectionValidationError, get_collection, validate_collection_id
from gui.core.emby_client import EmbyError, EmbyNotFoundError
from gui.core.emby_connector import (
    EmbyConnector, _extract_emby_tag_items, _extract_nfo_match_hints, _norm_slash,
    _resolve_primary_nas_root, get_media_server_connector, sanitize_emby_error_safe,
)
from gui.core.helpers import is_path_allowed, log_message
from gui.core.nfo_mutation import NfoConflictError, make_nfo_fingerprint, patch_nfo_fields
from gui.core.persistence import load_settings, normalize_quick_tags, normalize_tag_profiles

MAX_BATCH_ITEMS = 200
VALID_SCOPES = ("collection", "category", "folder", "profile_gap", "all_categories")
VALID_PRESENCE_FILTERS = ("all", "missing", "present")
NFO_ASYMMETRY_NOTE = "Bestehende fremde Tags bleiben unberührt. Filme speichert Emby selbst in movie.nfo; bei Serien aktualisiert Medienwerkzeug die tvshow.nfo mit (mit .bak-Sicherungskopie, ohne Staffel-/Episoden-NFOs)."
SERIES_NFO_FSK_HINT, _CTRL_RE = "FSK aus lokaler tvshow.nfo gelesen — in Emby ggf. prüfen.", re.compile(r"[\x00-\x1f\x7f]")
_FSK_RE, _FSK_PRE, _FSK_OK = re.compile(r"(?:(?:DE|GER|FSK)\s*[-:]?\s*)?(0|6|12|16|18)\+?", re.I), re.compile(r"(?:DE|FSK)\s*[-:]?\s*(0|6|12|16|18)\b", re.I), frozenset({0, 6, 12, 16, 18})


class TagsBatchValidationError(ValueError): pass
class TagsBatchForbiddenError(PermissionError): pass
class TagsBatchNotFoundError(KeyError): pass

def parse_fsk_number(raw) -> int | None:
    if raw is None or isinstance(raw, bool): return None
    if isinstance(raw, int): return raw if raw in _FSK_OK else None
    m = (_FSK_RE.fullmatch(t) or _FSK_PRE.search(t)) if (t := str(raw).strip()) else None
    return int(m.group(1)) if m and int(m.group(1)) in _FSK_OK else None

def _under(root: str, target: str) -> bool:
    try: return os.path.commonpath([root, target]) == root
    except ValueError: return False

def _cat_sub(cat: dict, tid: str) -> str:
    tgt = cat.get("targets") if isinstance(cat.get("targets"), dict) else {}
    return str(tgt.get(tid) or tgt.get("nas") or cat.get("nas_sub") or "").strip().lstrip("/")

def _has_symlink(raw: str, nr: str, nreal: str) -> bool:
    if not (exp := os.path.expanduser(str(raw or ""))): return False
    ap = os.path.abspath(exp)
    if os.path.islink(ap): return True
    for base in (os.path.abspath(os.path.expanduser(nr)), nreal):
        if not _under(base, ap): continue
        cur, rel = base, os.path.relpath(ap, base)
        for p in ([] if rel in (".", "") else rel.split(os.sep)):
            if p and p != "." and os.path.islink(cur := os.path.join(cur, p)): return True
    return False


def _resolve_tags(params: dict, cfg: dict) -> tuple[list[str], list[dict]]:
    if not isinstance(params, dict): raise TagsBatchValidationError("JSON-Objekt erwartet.")
    merged, profs = [], normalize_tag_profiles(cfg.get("tag_profiles") or [], strict=False)
    by_id = {p["id"].casefold(): p for p in profs}
    try:
        if params.get("tags") is not None: merged.extend(normalize_quick_tags(params["tags"], strict=True))
        if (pids := params.get("profile_ids")) is not None:
            if not isinstance(pids, list): raise ValueError("'profile_ids' muss Liste sein.")
            for pid in pids:
                if not isinstance(pid, str) or (k := pid.strip().casefold()) not in by_id: raise ValueError(f"Unbekanntes Profil: '{pid}'.")
                merged.append(by_id[k]["tag"])
        tags = normalize_quick_tags(merged, strict=True)
    except ValueError as e: raise TagsBatchValidationError(str(e)) from e
    if not tags: raise TagsBatchValidationError("Mindestens ein Tag oder Profil wählen.")
    cf = {t.casefold() for t in tags}
    return tags, [p for p in profs if p["tag"].casefold() in cf]


def _nas_root(cfg: dict) -> tuple[str, str, str]:
    nr, tid = _resolve_primary_nas_root(cfg)
    if not nr or os.path.islink(nr) or not os.path.isdir(nr): raise TagsBatchValidationError("NAS-Root ungültig.")
    return nr, tid, os.path.realpath(nr)


def _confined_dir(raw: str, cfg: dict) -> tuple[str, str, dict]:
    if not isinstance(raw, str) or not raw.strip() or "\x00" in raw: raise TagsBatchValidationError("Gültigen NAS-Pfad angeben.")
    nr, tid, nreal = _nas_root(cfg); exp = os.path.expanduser(raw.strip()); rp = os.path.realpath(os.path.abspath(exp))
    if _has_symlink(exp, nr, nreal): raise TagsBatchForbiddenError("Symlink-Pfade blockiert.")
    if not is_path_allowed(exp) or not is_path_allowed(rp) or not _under(nreal, rp): raise TagsBatchForbiddenError("Pfad außerhalb erlaubter NAS-Roots.")
    if rp == nreal: raise TagsBatchValidationError("NAS-Hauptroot nicht direkt erlaubt.")
    cats = [(len(cr), c) for c in (cfg.get("sync_categories") or []) if isinstance(c, dict) and (sub := _cat_sub(c, tid)) and not _has_symlink(os.path.join(nr, sub), nr, nreal) and _under(nreal, (cr := os.path.realpath(os.path.join(nr, sub)))) and cr != nreal and is_path_allowed(cr) and _under(cr, rp)]
    if not cats: raise TagsBatchForbiddenError("Pfad außerhalb konfigurierter Kategorien.")
    if not os.path.isdir(rp): raise TagsBatchValidationError("Zielordner existiert nicht.")
    return rp, nreal, max(cats, key=lambda x: x[0])[1]


def _category_dir(params: dict, cfg: dict) -> tuple[str, str, dict]:
    nr, tid, _ = _nas_root(cfg)
    if cid := str(params.get("category_id") or "").strip():
        cat = next((c for c in (cfg.get("sync_categories") or []) if isinstance(c, dict) and str(c.get("id") or "").strip() == cid), None)
        if cat is None or not (sub := _cat_sub(cat, tid)): raise TagsBatchValidationError(f"Ungültige Kategorie: '{cid}'.")
        return _confined_dir(os.path.join(nr, sub), cfg)
    if raw_p := str(params.get("path") or "").strip():
        rp, nreal, cat = _confined_dir(raw_p, cfg)
        if rp != os.path.realpath(os.path.join(nr, _cat_sub(cat, tid))): raise TagsBatchValidationError("'category' erfordert Kategorieordner.")
        return rp, nreal, cat
    raise TagsBatchValidationError("'category_id' oder 'path' erforderlich.")


def _read_nfo(p: str) -> dict | None:
    h = _extract_nfo_match_hints(p); rt = h.get("root_tag") or ""
    if rt not in ("movie", "tvshow") or (os.path.basename(p).lower() == "tvshow.nfo") != (rt == "tvshow"): return None
    mpaa, rg = "", []
    try:
        with open(p, "rb") as f:
            for c in ET.fromstring(f.read()):
                t = c.tag.split("}")[-1].lower()
                if t == "mpaa" and not mpaa: mpaa = "".join(c.itertext()).strip()
                elif t == "genre" and (gt := "".join(c.itertext()).strip()): rg.append(gt)
    except (OSError, ET.ParseError): pass
    return {"nfo_path": p, "dir_path": _norm_slash(os.path.dirname(p)), "stem": os.path.splitext(os.path.basename(p))[0].casefold(), "media_type": "tvshow" if rt == "tvshow" else "movie", "title": h.get("title") or os.path.basename(os.path.dirname(p)), "year": h.get("year") or "", "provider_ids": h.get("provider_ids") or {}, "raw_rating": mpaa or None, "fsk": parse_fsk_number(mpaa), "genres": _norm_genres(rg)}

def _scan_nfos(sreal: str, nreal: str) -> list[dict]:
    out, seen = [], set()
    for wr, dirs, files in os.walk(sreal, followlinks=False):
        dirs[:] = sorted(d for d in dirs if not d.startswith(".") and not os.path.islink(os.path.join(wr, d)))
        if any(f.lower() == "tvshow.nfo" and not os.path.islink(os.path.join(wr, f)) for f in files): dirs[:] = []
        for fn in sorted(files):
            low = fn.lower()
            if not low.endswith(".nfo") or fn.startswith(".") or low == "season.nfo" or os.path.islink(raw := os.path.join(wr, fn)): continue
            fp = os.path.realpath(raw)
            if fp not in seen and _under(sreal, fp) and _under(nreal, fp) and os.path.isfile(fp) and is_path_allowed(fp) and (s := _read_nfo(fp)): seen.add(fp); out.append(s)
    return out

def _confined_nfo(p: str | None, nreal: str, *, tv: bool = False) -> bool:
    if not p or not isinstance(p, str) or (tv and os.path.basename(p).lower() != "tvshow.nfo") or os.path.islink(p) or (nreal and _has_symlink(p, nreal, nreal)): return False
    rp = os.path.realpath(p)
    return (not nreal or _under(nreal, rp)) and is_path_allowed(rp) and os.path.isfile(rp)

def _tvshow_nfo(it: dict, conn: EmbyConnector, nreal: str) -> str | None:
    ld = conn.map_emby_to_local_path(str(it.get("Path") or "").strip()) if (it.get("Path") and nreal) else ""
    cand = os.path.join(ld, "tvshow.nfo") if ld else ""
    return os.path.realpath(cand) if _confined_nfo(cand, nreal, tv=True) else None


def _norm_genres(raw) -> list[str]:
    out, seen = [], set()
    for v in (raw if isinstance(raw, (list, tuple, set)) else ()):
        if isinstance(v, str) and (c := _CTRL_RE.sub("", v).strip()) and (cf := c.casefold()) not in seen: seen.add(cf); out.append(c)
    return out

def _avail_genres(its: list[dict]) -> list[str]:
    s = {g.casefold(): g for it in its for g in (it.get("genres") or []) if isinstance(g, str)}
    return sorted(s.values(), key=str.casefold)

def _parse_offset(p: dict) -> int:
    if (r := p.get("offset")) is None: return 0
    if isinstance(r, bool) or not isinstance(r, int) or r < 0: raise TagsBatchValidationError("'offset' >= 0 (int) erwartet.")
    return r

def _parse_presence_filter(p: dict) -> str:
    raw_om = p.get("only_missing")
    if raw_om is not None and not isinstance(raw_om, bool):
        raise TagsBatchValidationError("'only_missing' muss ein Wahrheitswert (bool) sein.")
    raw_pf = p.get("presence_filter")
    if raw_pf is None:
        return "missing" if raw_om is True else "all"
    if not isinstance(raw_pf, str) or (pf := raw_pf.strip().lower()) not in VALID_PRESENCE_FILTERS:
        raise TagsBatchValidationError("'presence_filter' ungültig ('all', 'missing' oder 'present' erwartet).")
    if (raw_om is True and pf != "missing") or (raw_om is False and pf == "missing"):
        raise TagsBatchValidationError("Widersprüchliche Kombination aus 'presence_filter' und 'only_missing'.")
    return pf

def _validate_id_list(raw, field: str, *, allow_empty: bool = False) -> list[str]:
    if not isinstance(raw, list) or len(raw) > MAX_BATCH_ITEMS * 4 or (not raw and not allow_empty):
        raise TagsBatchValidationError(f"'{field}' ungültig (1–{MAX_BATCH_ITEMS}).")
    out, seen = [], set()
    for x in raw:
        if not isinstance(x, str) or not (c := x.strip()):
            raise TagsBatchValidationError(f"'{field}' erfordert nicht-leere Strings.")
        if c not in seen: seen.add(c); out.append(c)
    if len(out) > MAX_BATCH_ITEMS: raise TagsBatchValidationError(f"'{field}' Limit ({MAX_BATCH_ITEMS}) überschritten.")
    return out

def _validate_apply_ids(p: dict, scope: str, tags: list[str]) -> tuple[list[str] | None, list[str] | None]:
    raw_add, raw_rem = p.get("emby_ids"), p.get("remove_emby_ids")
    if raw_rem is None:
        return (_validate_id_list(raw_add, "emby_ids") if raw_add is not None else None), None
    if scope == "profile_gap":
        raise TagsBatchValidationError("Entfernen ist im Familien-Check nicht erlaubt.")
    if len(tags) != 1:
        raise TagsBatchValidationError("Gezieltes Entfernen ist nur bei genau einem gewählten Tag erlaubt.")
    rem_ids = _validate_id_list(raw_rem, "remove_emby_ids")
    add_ids = [] if raw_add is None else _validate_id_list(raw_add, "emby_ids", allow_empty=True)
    if set(add_ids) & set(rem_ids):
        raise TagsBatchValidationError("'emby_ids' und 'remove_emby_ids' dürfen sich nicht überschneiden.")
    if len(add_ids) + len(rem_ids) > MAX_BATCH_ITEMS:
        raise TagsBatchValidationError(f"Gesamtlimit ({MAX_BATCH_ITEMS}) für 'emby_ids' + 'remove_emby_ids' überschritten.")
    return add_ids, rem_ids

def _resolve_gap(p: dict, cfg: dict) -> tuple[list[str], list[dict], dict]:
    if not isinstance(p, dict): raise TagsBatchValidationError("JSON-Objekt erwartet.")
    if not isinstance(rp := p.get("profile_id"), str) or not (pid := rp.strip()): raise TagsBatchValidationError("Kinder-Profil ('profile_id') wählen.")
    prof = next((x for x in normalize_tag_profiles(cfg.get("tag_profiles") or [], strict=False) if x["id"].casefold() == pid.casefold()), None)
    if not prof: raise TagsBatchValidationError(f"Unbekanntes Profil: '{pid}'.")
    if prof.get("max_fsk") not in _FSK_OK: raise TagsBatchValidationError(f"Profil ‚{prof['name']}‘ benötigt eine FSK-Grenze (0/6/12/16/18).")
    if (pids := p.get("profile_ids")) is not None and (not isinstance(pids, list) or len(pids) != 1 or not isinstance(pids[0], str) or pids[0].strip().casefold() != prof["id"].casefold()): raise TagsBatchValidationError("Nur ein Profil über 'profile_id' erlaubt.")
    if p.get("tags") is not None:
        try: nt = normalize_quick_tags(p["tags"], strict=True)
        except ValueError as e: raise TagsBatchValidationError(str(e)) from e
        if len(nt) != 1 or nt[0].casefold() != prof["tag"].casefold(): raise TagsBatchValidationError("Abweichende/zusätzliche Tags nicht erlaubt.")
    return [prof["tag"]], [prof], prof

def _emby_confined(mp: str, sr: str, nr: str, nreal: str) -> str | None:
    if not mp or "\x00" in mp or _has_symlink(mp, nr, nreal): return None
    rp = os.path.realpath(os.path.abspath(os.path.expanduser(mp)))
    return rp if (_under(sr, rp) and _under(nreal, rp) and is_path_allowed(rp)) else None

def _emby_only(it: dict, conn: EmbyConnector, mp: str, tags: list[str], profs: list[dict], nreal: str, nr: str) -> dict:
    mt = "tvshow" if it.get("Type") == "Series" else "movie"
    tv = _tvshow_nfo(it, conn, nreal) if (mt == "tvshow" and not _has_symlink(mp, nr, nreal)) else None
    dn, st = os.path.dirname(os.path.realpath(os.path.abspath(os.path.expanduser(mp)))), os.path.splitext(os.path.basename(mp))[0]
    mn = next((os.path.realpath(c) for n in (f"{st}.nfo", "movie.nfo") if mt == "movie" and n.lower() not in (".nfo", "tvshow.nfo", "season.nfo") and _confined_nfo(c := os.path.join(dn, n), nreal)), None)
    return _item(str(it.get("Name") or os.path.basename(mp)).strip(), mt, tags, profs, emby=it, nfo=tv, ns=_read_nfo(tv or mn) if (tv or mn) else None, nreal=nreal)

def _all_category_dirs(cfg: dict) -> tuple[list[tuple[str, dict]], str, str]:
    nr, tid, nreal = _nas_root(cfg)
    out, seen, blk = [], set(), 0
    for c in (cfg.get("sync_categories") or []):
        if not isinstance(c, dict) or c.get("enabled") is False or not (sub := _cat_sub(c, tid)): continue
        if _has_symlink(rcp := os.path.join(nr, sub), nr, nreal) or not _under(nreal, (cr := os.path.realpath(rcp))) or cr == nreal or not is_path_allowed(cr): blk += 1; continue
        if os.path.isdir(cr) and cr not in seen: seen.add(cr); out.append((cr, c))
    if not out: raise (TagsBatchForbiddenError("Kategorien blockiert.") if blk else TagsBatchValidationError("Keine NAS-Kategorien."))
    return out, nr, nreal

def _gap_dirs(p: dict, cfg: dict) -> tuple[list[tuple[str, dict]], str, str, str]:
    if p.get("path") not in (None, ""): raise TagsBatchValidationError("'path' im Familien-Check nicht zulässig.")
    if (rc := p.get("category_id")) not in (None, ""):
        if not isinstance(rc, str) or not rc.strip(): raise TagsBatchValidationError("'category_id' ungültig.")
        nr, _, _ = _nas_root(cfg)
        sr, nreal, cat = _category_dir({"category_id": rc.strip()}, cfg)
        return [(sr, cat)], nr, nreal, f" · {cat.get('name') or os.path.basename(sr)}"
    out, nr, nreal = _all_category_dirs(cfg)
    return out, nr, nreal, ""

def _item(title, mtype, tags, profs, *, emby=None, nfo=None, ns=None, nreal="", err=None) -> dict:
    em = emby if isinstance(emby, dict) else {}
    eid, erat = str(em.get("Id") or "").strip(), str(em.get("OfficialRating") or "").strip()
    cur = _extract_emby_tag_items(em, include_tags_fallback=True) if em else []
    cur_map = {x.casefold(): x for x in cur}
    add = [t for t in tags if t.casefold() not in cur_map]
    rem = [cur_map[t.casefold()] for t in tags if t.casefold() in cur_map] if (eid and not err) else []
    ef, nf = parse_fsk_number(erat), (ns or {}).get("fsk")
    fsk, genres = (ef if ef is not None else nf), (_norm_genres(em.get("Genres")) or _norm_genres((ns or {}).get("genres")))
    st = "error" if err else ("not_in_emby" if not eid else ("already_present" if not add else "will_add"))
    mt = "tvshow" if mtype == "tvshow" else "movie"
    hints = ["Ohne FSK blockt Emby diesen Titel trotz Tag."] if fsk is None else [f"Vorgemerkt ({p['name']}): FSK {fsk} > FSK {p['max_fsk']} — erst ab FSK {fsk} sichtbar." for p in profs if p.get("max_fsk") is not None and fsk > p["max_fsk"]]
    pre = fsk is not None and bool(hints)
    if mt == "tvshow" and ef is None and nf is not None: hints.append(SERIES_NFO_FSK_HINT)
    if mt == "tvshow": hints.append("Serie: Tag gilt für die ganze Serie; Altersfreigaben einzelner Folgen bleiben unverändert.")
    return {"title": title or str(em.get("Name") or "").strip() or "Unbenannt", "media_type": mt, "emby_id": eid or None, "nfo_path": nfo, "relative_path": os.path.relpath(nfo, nreal) if (nfo and nreal and _under(nreal, nfo)) else (nfo or ""), "current_tags": cur, "target_tags": list(tags), "tags_to_add": add if st == "will_add" else [], "tags_to_remove": rem, "status": st, "fsk": fsk, "raw_rating": erat or (ns or {}).get("raw_rating"), "missing_fsk": fsk is None, "prebooked": pre, "genres": genres, "hints": hints, "error": err}


def _resolve_scope(scope: str, params: dict, cfg: dict, conn, tags: list[str], profs: list[dict], *, offset: int = 0, gap_prof: dict | None = None, presence_filter: str = "all") -> dict:
    if scope not in VALID_SCOPES: raise TagsBatchValidationError(f"Ungültiger Bereich: '{scope}'.")
    is_emby = isinstance(conn, EmbyConnector)
    avail, err = is_emby, (None if is_emby else str(getattr(conn, "reason", "Emby deaktiviert.")))
    label, nreal, items, extra_sum = "", "", [], {}

    def _lib():
        nonlocal avail, err
        try:
            lib = [x for x in conn.fetch_library_items_with_tags() if x.get("Type") in ("Movie", "Series")]
            return lib, {str(x["Id"]): x for x in lib if x.get("Id")}
        except EmbyError as exc: avail, err = False, sanitize_emby_error_safe(exc, conn.api_key); return [], {}

    def _emit(loc_list, cached, by_id, skip=()):
        seen_e = set()
        for l in loc_list:
            p = str(l.get("nfo_path") or "").strip(); rp = os.path.realpath(p) if _confined_nfo(p, nreal) else None
            if rp and rp in skip: continue
            mt, ns = ("tvshow" if l.get("media_type") == "tvshow" else "movie"), (l if "fsk" in l else (_read_nfo(rp) if rp else None))
            title = str(l.get("title") or (ns or {}).get("title") or "").strip()
            eid = conn.resolve_item(rp or p, media_type=mt, title=title, cached_items=cached) if (avail and cached) else None
            hit = by_id.get(str(eid)) if eid else None
            if hit: seen_e.add(str(eid))
            items.append(_item(title, mt, tags, profs, emby=hit, nfo=rp, ns=ns, nreal=nreal, err=err if not avail else None))
        return seen_e

    if scope == "collection":
        try: prof = get_collection(validate_collection_id(str(params.get("collection_id") or "").strip()))
        except CollectionValidationError as e: raise TagsBatchValidationError(str(e)) from e
        except CollectionNotFoundError as e: raise TagsBatchNotFoundError(str(e)) from e
        label = f"Sammlung: {prof.get('name') or prof['id']}"
        nr, _ = _resolve_primary_nas_root(cfg)
        nreal = os.path.realpath(nr) if (nr and not os.path.islink(nr) and os.path.isdir(nr)) else ""
        locs = [x for x in (prof.get("items") or []) if isinstance(x, dict) and str(x.get("media_type") or "movie") in ("movie", "doku", "tvshow")]
        bs_m = []
        if is_emby and prof.get("emby_id"):
            try: bs_m = [m for m in conn.fetch_boxset_members_with_tags(str(prof["emby_id"])) if m.get("Type") in ("Movie", "Series")]
            except EmbyNotFoundError: pass
            except EmbyError as exc: avail, err = False, sanitize_emby_error_safe(exc, conn.api_key)
        if bs_m:
            loc_idx = [s for l in locs if (p := str(l.get("nfo_path") or "").strip()) and _confined_nfo(p, nreal) and (s := _read_nfo(os.path.realpath(p)))] or (conn._build_local_nfo_index() if nreal else [])
            seen_p = set()
            for m in bs_m:
                mt = "tvshow" if m.get("Type") == "Series" else "movie"
                lh = conn._match_emby_member_to_local(m, loc_idx) if loc_idx else None
                np = lh["nfo_path"] if lh else (_tvshow_nfo(m, conn, nreal) if mt == "tvshow" else None)
                if np: seen_p.add(os.path.realpath(np))
                items.append(_item(str(m.get("Name") or (lh or {}).get("title") or "").strip(), mt, tags, profs, emby=m, nfo=np, ns=_read_nfo(np) if (np and os.path.isfile(np)) else None, nreal=nreal))
            _emit(locs, [], {}, skip=seen_p)
        else:
            _emit(locs, *(_lib() if (is_emby and avail and locs) else ([], {})))
    elif scope == "profile_gap":
        sdirs, nr, nreal, suf = _gap_dirs(params, cfg)
        mf, label, extra_sum = gap_prof["max_fsk"], f"Familien-Check: {gap_prof['name']} (FSK ≤ {gap_prof['max_fsk']}){suf}", {"gap_excluded_missing_fsk": 0, "gap_excluded_above_fsk": 0, "gap_already_tagged": 0}
        cached, by_id = _lib() if is_emby else ([], {})
        if avail:
            seen_e, cands = set(), []
            for sr, _ in sdirs:
                for l in _scan_nfos(sr, nreal):
                    p = str(l.get("nfo_path") or "").strip(); rp = os.path.realpath(p) if _confined_nfo(p, nreal) else None
                    mt, title = ("tvshow" if l.get("media_type") == "tvshow" else "movie"), str(l.get("title") or "").strip()
                    if cached and (eid := conn.resolve_item(rp or p, media_type=mt, title=title, cached_items=cached)) and (hit := by_id.get(str(eid))) and str(eid) not in seen_e:
                        seen_e.add(str(eid)); cands.append(_item(title, mt, tags, profs, emby=hit, nfo=rp, ns=l, nreal=nreal))
            for it in cached:
                eid, ep = str(it.get("Id") or "").strip(), str(it.get("Path") or "").strip()
                if eid and eid not in seen_e and ep and any(_emby_confined(mp := conn.map_emby_to_local_path(ep), sr, nr, nreal) for sr, _ in sdirs):
                    seen_e.add(eid); cands.append(_emby_only(it, conn, mp, tags, profs, nreal, nr))
            for c in cands:
                if c["status"] == "already_present": extra_sum["gap_already_tagged"] += 1
                elif c["fsk"] is None: extra_sum["gap_excluded_missing_fsk"] += 1
                elif c["fsk"] > mf: extra_sum["gap_excluded_above_fsk"] += 1
                elif c["emby_id"] and c["status"] == "will_add": items.append(c)
    elif scope == "all_categories":
        if params.get("path") not in (None, ""): raise TagsBatchValidationError("'path' bei 'all_categories' nicht zulässig.")
        if params.get("category_id") not in (None, ""): raise TagsBatchValidationError("'category_id' bei 'all_categories' nicht zulässig.")
        sdirs, nr, nreal = _all_category_dirs(cfg)
        label = "Alle Kategorien (Bibliothek)"
        cached, by_id = _lib() if is_emby else ([], {})
        seen_p, seen_e = set(), set()
        for sr, _ in sdirs:
            for l in _scan_nfos(sr, nreal):
                p = str(l.get("nfo_path") or "").strip(); rp = os.path.realpath(p) if _confined_nfo(p, nreal) else None
                if rp and rp in seen_p: continue
                if rp: seen_p.add(rp)
                mt, title = ("tvshow" if l.get("media_type") == "tvshow" else "movie"), str(l.get("title") or "").strip()
                eid = conn.resolve_item(rp or p, media_type=mt, title=title, cached_items=cached) if (avail and cached) else None
                hit = by_id.get(str(eid)) if eid else None
                if hit:
                    if str(eid) in seen_e: continue
                    seen_e.add(str(eid))
                items.append(_item(title, mt, tags, profs, emby=hit, nfo=rp, ns=l, nreal=nreal, err=err if not avail else None))
        for it in (cached if avail else []):
            eid, ep = str(it.get("Id") or "").strip(), str(it.get("Path") or "").strip()
            if eid and eid not in seen_e and ep:
                mp = conn.map_emby_to_local_path(ep)
                if any(_emby_confined(mp, sr, nr, nreal) for sr, _ in sdirs):
                    seen_e.add(eid); items.append(_emby_only(it, conn, mp, tags, profs, nreal, nr))
    else:
        nr, _, _ = _nas_root(cfg)
        sreal, nreal, cat = _category_dir(params, cfg) if scope == "category" else _confined_dir(params.get("path"), cfg)
        label = f"Kategorie: {cat.get('name') or os.path.basename(sreal)}" if scope == "category" else f"Ordner: {os.path.relpath(sreal, nreal)}"
        cached, by_id = _lib() if is_emby else ([], {})
        seen_e = _emit(_scan_nfos(sreal, nreal), cached, by_id)
        for it in (cached if avail else []):
            eid, ep = str(it.get("Id") or "").strip(), str(it.get("Path") or "").strip()
            if eid and eid not in seen_e and ep and _emby_confined(mp := conn.map_emby_to_local_path(ep), sreal, nr, nreal):
                seen_e.add(eid); items.append(_emby_only(it, conn, mp, tags, profs, nreal, nr))

    hidden_already_present = hidden_missing = 0
    if scope != "profile_gap":
        if presence_filter == "missing":
            hidden_already_present = sum(1 for i in items if i["status"] == "already_present")
            items = [i for i in items if i["status"] != "already_present"]
        elif presence_filter == "present":
            hidden_missing = sum(1 for i in items if not (i["tags_to_remove"] or i["status"] == "error"))
            items = [i for i in items if i["tags_to_remove"] or i["status"] == "error"]
    items.sort(key=lambda i: (i["title"].casefold(), i["media_type"], i["relative_path"], i["emby_id"] or ""))
    tot, page = len(items), items[offset : offset + MAX_BATCH_ITEMS]
    hm, trunc = (offset + len(page)) < tot, (tot > MAX_BATCH_ITEMS or offset > 0)
    lw = (f"Zeige {offset + 1}–{offset + len(page)} von {tot} Titeln (Limit: {MAX_BATCH_ITEMS} pro Block)." if page else f"Zeige 0 von {tot} Titeln (Limit: {MAX_BATCH_ITEMS} pro Block).") if trunc else None
    return {"scope": scope, "scope_label": label, "nas_real": nreal, "emby_available": avail, "emby_error": err, "target_tags": tags, "items": page, "all_items": items, "total_found": tot, "truncated": trunc, "limit_warning": lw, "page_meta": {"offset": offset, "has_more": hm, "presence_filter": presence_filter, "hidden_already_present": hidden_already_present, "hidden_missing": hidden_missing, **extra_sum}}


def _env(res: dict, ok: bool, summary: dict, items: list[dict], extra=None) -> dict:
    return {"ok": ok, "scope": res["scope"], "scope_label": res["scope_label"], "target_tags": res["target_tags"], "emby_available": res["emby_available"], "emby_error": res["emby_error"], "limit_warning": res["limit_warning"], "nfo_asymmetry_note": NFO_ASYMMETRY_NOTE, "summary": {"total": len(items), "total_found": res["total_found"], "truncated": res["truncated"], "max_batch_items": MAX_BATCH_ITEMS, **summary}, "items": items, **(extra or {})}


def preview_tags_batch(params: dict, *, settings: dict | None = None, connector=None) -> dict:
    cfg, pl = (settings if isinstance(settings, dict) else load_settings()), (params or {})
    if not isinstance(pl, dict): raise TagsBatchValidationError("JSON-Objekt erwartet.")
    sc, off, pf = str(pl.get("scope") or "").strip().lower(), _parse_offset(pl), _parse_presence_filter(pl)
    tags, profs, gp = _resolve_gap(pl, cfg) if sc == "profile_gap" else (*_resolve_tags(pl, cfg), None)
    res = _resolve_scope(sc, pl, cfg, connector if connector is not None else get_media_server_connector(cfg), tags, profs, offset=off, gap_prof=gp, presence_filter=pf)
    its = res["items"]
    return _env(res, True, {**res["page_meta"], **{k: sum(1 for i in its if i["status"] == k) for k in ("will_add", "already_present", "not_in_emby", "error")}, "removable": sum(1 for i in its if i.get("tags_to_remove")), "prebooked": sum(1 for i in its if i.get("prebooked")), "missing_fsk": sum(1 for i in its if i.get("missing_fsk")), "available_genres": _avail_genres(its)}, its)


def _mirror_tvshow_nfo(p: str | None, tag_vals: list[str], *, nreal: str, remove: bool = False) -> dict:
    r = lambda ok, st, msg=None, err=None: {"nfo_ok": ok, "nfo_status": st, "nfo_message": msg, "nfo_error": err}
    verb = "entfernt" if remove else "gespeichert"
    if not _confined_nfo(p, nreal, tv=True): return r(False, "missing", err=f"In Emby {verb}, aber tvshow.nfo fehlt.")
    patch_field = "tags_remove" if remove else "tags_add"
    for a in range(2):
        try:
            if (fp := make_nfo_fingerprint(p)) is None: return r(False, "missing", err=f"In Emby {verb}, aber tvshow.nfo fehlt.")
            ok_p, m = patch_nfo_fields(p, {patch_field: tag_vals}, expected_fingerprint=fp, create_backup=True, allow_clear=False)
            return r(ok_p, "synced" if ok_p else "error", m if ok_p else None, None if ok_p else f"In Emby {verb}, aber tvshow.nfo: {m}")
        except NfoConflictError as e:
            if a == 0: continue
            return r(False, "error", err=f"In Emby {verb}, aber tvshow.nfo-Konflikt: {e}")
        except OSError as e: return r(False, "error", err=f"In Emby {verb}, aber tvshow.nfo: {e}")
    return r(False, "error", err=f"In Emby {verb}, aber tvshow.nfo fehlgeschlagen.")


def apply_tags_batch(params: dict, *, settings: dict | None = None, connector=None) -> dict:
    cfg, pl = (settings if isinstance(settings, dict) else load_settings()), (params or {})
    if not isinstance(pl, dict): raise TagsBatchValidationError("JSON-Objekt erwartet.")
    sc = str(pl.get("scope") or "").strip().lower()
    tags, profs, gp = _resolve_gap(pl, cfg) if sc == "profile_gap" else (*_resolve_tags(pl, cfg), None)
    add_list, rem_list = _validate_apply_ids(pl, sc, tags)
    conn = connector if connector is not None else get_media_server_connector(cfg)
    res = _resolve_scope(sc, pl, cfg, conn, tags, profs, offset=0, gap_prof=gp)
    key, out, seen_w, targets = getattr(conn, "api_key", None), [], set(), []
    if rem_list is None:
        eids = set(add_list) if add_list is not None else None
        for x in (res["all_items"] if eids is not None else res["items"]):
            xe = x.get("emby_id") or ""
            if (eids is not None and xe not in eids) or (xe and xe in seen_w): continue
            if xe: seen_w.add(xe)
            targets.append((x, "add"))
            if len(targets) >= MAX_BATCH_ITEMS: break
    else:
        add_set, rem_set = set(add_list or ()), set(rem_list)
        for x in res["all_items"]:
            xe = x.get("emby_id") or ""
            if not xe or xe in seen_w: continue
            if xe in add_set: seen_w.add(xe); targets.append((x, "add"))
            elif xe in rem_set: seen_w.add(xe); targets.append((x, "remove"))
            if len(targets) >= MAX_BATCH_ITEMS: break

    for it, action in targets:
        row = {k: it[k] for k in ("title", "media_type", "emby_id", "nfo_path", "relative_path")} | {"target_tags": list(tags), "added_tags": [], "removed_tags": [], "hints": list(it["hints"]), "emby_ok": False, "nfo_ok": None, "nfo_status": "skipped", "nfo_message": None, "nfo_error": None, "error": None}
        st = it["status"]
        if action == "remove":
            if st == "error":
                out.append({**row, "status": "error", "error": it["error"] or res["emby_error"] or "Emby offline."}); continue
            to_rem = list(it["tags_to_remove"])
            if not to_rem:
                out.append({**row, "status": "not_present", "emby_ok": True, "removed_tags": [], "nfo_message": "Tag nicht vorhanden."}); continue
            try: api = conn.remove_item_tags(it["emby_id"], to_rem)
            except Exception as e: out.append({**row, "status": "error", "error": sanitize_emby_error_safe(e, key)}); continue
            if not isinstance(api, dict) or not api.get("ok") or not api.get("verified"):
                out.append({**row, "status": "error", "error": sanitize_emby_error_safe((api or {}).get("error") or (api or {}).get("reason") or "Änderung konnte in Emby nicht bestätigt werden.", key)}); continue
            if it["media_type"] == "tvshow":
                nr = _mirror_tvshow_nfo(it["nfo_path"], to_rem, nreal=res["nas_real"], remove=True)
                out.append({**row, **nr, "status": "removed" if nr["nfo_ok"] else "removed_nfo_warning", "emby_ok": True, "removed_tags": to_rem, "error": nr["nfo_error"]})
            else:
                out.append({**row, "status": "removed", "emby_ok": True, "removed_tags": to_rem, "nfo_ok": True, "nfo_status": "emby_managed", "nfo_message": "movie.nfo speichert Emby."})
            continue
        if st != "will_add":
            row["status"] = st
            if st == "error": row["error"] = it["error"] or res["emby_error"] or "Emby offline."
            elif st == "not_in_emby": row["error"] = "Nicht in Emby."
            else: row.update(emby_ok=True, nfo_message="Bereits vorhanden.")
            out.append(row); continue
        to_add = list(it["tags_to_add"])
        try: api = conn.add_item_tags(it["emby_id"], to_add)
        except Exception as e: out.append({**row, "status": "error", "error": sanitize_emby_error_safe(e, key)}); continue
        if not isinstance(api, dict) or not api.get("ok") or not api.get("verified"):
            out.append({**row, "status": "error", "error": sanitize_emby_error_safe((api or {}).get("error") or (api or {}).get("reason") or "Änderung konnte in Emby nicht bestätigt werden.", key)}); continue
        if it["media_type"] == "tvshow":
            nr = _mirror_tvshow_nfo(it["nfo_path"], to_add, nreal=res["nas_real"])
            out.append({**row, **nr, "status": "applied" if nr["nfo_ok"] else "applied_nfo_warning", "emby_ok": True, "added_tags": to_add, "error": nr["nfo_error"]})
        else:
            out.append({**row, "status": "applied", "emby_ok": True, "added_tags": to_add, "nfo_ok": True, "nfo_status": "emby_managed", "nfo_message": "movie.nfo speichert Emby."})
    cnt = {k: sum(1 for r in out if r["status"] == k) for k in ("applied", "applied_nfo_warning", "already_present", "removed", "removed_nfo_warning", "not_present", "not_in_emby", "error")}
    log_message(f"🏷️ [Stapel-Tagging] {res['scope_label']}: {cnt['applied'] + cnt['applied_nfo_warning']} ergänzt ({cnt['applied_nfo_warning']} NFO-Hinweis), {cnt['removed'] + cnt['removed_nfo_warning']} entfernt ({cnt['removed_nfo_warning']} NFO-Hinweis), {cnt['already_present']} bereits vorhanden, {cnt['not_present']} nicht vorhanden, {cnt['error']} Fehler.")
    return _env(res, bool(res["emby_available"] and cnt["error"] == 0), {**cnt, "emby_succeeded": cnt["applied"] + cnt["applied_nfo_warning"] + cnt["removed"] + cnt["removed_nfo_warning"], "nfo_synced": sum(1 for r in out if r["nfo_status"] == "synced"), "nfo_failed": sum(1 for r in out if r["nfo_status"] in ("missing", "error"))}, out, {"partial": bool(cnt["error"] or cnt["applied_nfo_warning"] or cnt["removed_nfo_warning"]), "failed_items": [r for r in out if r["status"] in ("error", "applied_nfo_warning", "removed_nfo_warning")]})
