"""Dry-run preview and idempotent add-only Emby bulk tagging (ROADMAP #126 E3)."""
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

MAX_BATCH_ITEMS, VALID_SCOPES = 200, ("collection", "category", "folder")
NFO_ASYMMETRY_NOTE = "Additiv: Filme speichert Emby selbst in movie.nfo; Serien spiegelt Medienwerkzeug additiv in tvshow.nfo (ohne Staffel-/Episoden-NFOs)."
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
    mpaa = ""
    try:
        with open(p, "rb") as f: mpaa = next(("".join(c.itertext()).strip() for c in ET.fromstring(f.read()) if c.tag.split("}")[-1].lower() == "mpaa"), "")
    except (OSError, ET.ParseError): pass
    return {"nfo_path": p, "dir_path": _norm_slash(os.path.dirname(p)), "stem": os.path.splitext(os.path.basename(p))[0].casefold(), "media_type": "tvshow" if rt == "tvshow" else "movie", "title": h.get("title") or os.path.basename(os.path.dirname(p)), "year": h.get("year") or "", "provider_ids": h.get("provider_ids") or {}, "raw_rating": mpaa or None, "fsk": parse_fsk_number(mpaa)}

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


def _item(title, mtype, tags, profs, *, emby=None, nfo=None, ns=None, nreal="", err=None) -> dict:
    em = emby if isinstance(emby, dict) else {}
    eid, erat = str(em.get("Id") or "").strip(), str(em.get("OfficialRating") or "").strip()
    cur = _extract_emby_tag_items(em, include_tags_fallback=True) if em else []
    add = [t for t in tags if t.casefold() not in {x.casefold() for x in cur}]
    fsk = ef if (ef := parse_fsk_number(erat)) is not None else (ns or {}).get("fsk")
    st = "error" if err else ("not_in_emby" if not eid else ("already_present" if not add else "will_add"))
    mt = "tvshow" if mtype == "tvshow" else "movie"
    hints = ["Ohne FSK blockt Emby diesen Titel trotz Tag."] if fsk is None else [f"Vorgemerkt ({p['name']}): FSK {fsk} > FSK {p['max_fsk']} — erst ab FSK {fsk} sichtbar." for p in profs if p.get("max_fsk") is not None and fsk > p["max_fsk"]]
    pre = fsk is not None and bool(hints)
    if mt == "tvshow": hints.append("Serie: Tag auf Serienebene (tvshow); Episoden-FSK gilt weiter.")
    return {"title": title or str(em.get("Name") or "").strip() or "Unbenannt", "media_type": mt, "emby_id": eid or None, "nfo_path": nfo, "relative_path": os.path.relpath(nfo, nreal) if (nfo and nreal and _under(nreal, nfo)) else (nfo or ""), "current_tags": cur, "target_tags": list(tags), "tags_to_add": add if st == "will_add" else [], "status": st, "fsk": fsk, "raw_rating": erat or (ns or {}).get("raw_rating"), "missing_fsk": fsk is None, "prebooked": pre, "hints": hints, "error": err}


def _resolve_scope(scope: str, params: dict, cfg: dict, conn, tags: list[str], profs: list[dict]) -> dict:
    if scope not in VALID_SCOPES: raise TagsBatchValidationError(f"Ungültiger Bereich: '{scope}'.")
    is_emby = isinstance(conn, EmbyConnector)
    avail, err = is_emby, (None if is_emby else str(getattr(conn, "reason", "Emby deaktiviert.")))
    label, nreal, items = "", "", []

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
    else:
        sreal, nreal, cat = _category_dir(params, cfg) if scope == "category" else _confined_dir(params.get("path"), cfg)
        label = f"Kategorie: {cat.get('name') or os.path.basename(sreal)}" if scope == "category" else f"Ordner: {os.path.relpath(sreal, nreal)}"
        cached, by_id = _lib() if is_emby else ([], {})
        seen_e = _emit(_scan_nfos(sreal, nreal), cached, by_id)
        for it in (cached if avail else []):
            eid, ep = str(it.get("Id") or "").strip(), str(it.get("Path") or "").strip()
            if eid and eid not in seen_e and ep and (mp := conn.map_emby_to_local_path(ep)) and _under(sreal, os.path.realpath(mp)):
                mt = "tvshow" if it.get("Type") == "Series" else "movie"
                items.append(_item(str(it.get("Name") or os.path.basename(mp)).strip(), mt, tags, profs, emby=it, nfo=_tvshow_nfo(it, conn, nreal) if mt == "tvshow" else None, nreal=nreal))

    items.sort(key=lambda i: (i["title"].casefold(), i["media_type"], i["relative_path"], i["emby_id"] or ""))
    tot, trunc = len(items), len(items) > MAX_BATCH_ITEMS
    return {"scope": scope, "scope_label": label, "nas_real": nreal, "emby_available": avail, "emby_error": err, "target_tags": tags, "items": items[:MAX_BATCH_ITEMS], "total_found": tot, "truncated": trunc, "limit_warning": f"{tot} Titel (Limit: {MAX_BATCH_ITEMS})." if trunc else None}


def _env(res: dict, ok: bool, summary: dict, items: list[dict], extra=None) -> dict:
    return {"ok": ok, "scope": res["scope"], "scope_label": res["scope_label"], "target_tags": res["target_tags"], "emby_available": res["emby_available"], "emby_error": res["emby_error"], "limit_warning": res["limit_warning"], "nfo_asymmetry_note": NFO_ASYMMETRY_NOTE, "summary": {"total": len(items), "total_found": res["total_found"], "truncated": res["truncated"], "max_batch_items": MAX_BATCH_ITEMS, **summary}, "items": items, **(extra or {})}


def preview_tags_batch(params: dict, *, settings: dict | None = None, connector=None) -> dict:
    cfg, pl = (settings if isinstance(settings, dict) else load_settings()), (params or {})
    tags, profs = _resolve_tags(pl, cfg)
    res = _resolve_scope(str(pl.get("scope") or "").strip().lower(), pl, cfg, connector if connector is not None else get_media_server_connector(cfg), tags, profs)
    its = res["items"]
    return _env(res, True, {k: sum(1 for i in its if i["status"] == k) for k in ("will_add", "already_present", "not_in_emby", "error")}, its)


def _mirror_tvshow_nfo(p: str | None, to_add: list[str], *, nreal: str) -> dict:
    r = lambda ok, st, msg=None, err=None: {"nfo_ok": ok, "nfo_status": st, "nfo_message": msg, "nfo_error": err}
    if not _confined_nfo(p, nreal, tv=True): return r(False, "missing", err="Emby OK, tvshow.nfo fehlt.")
    for a in range(2):
        try:
            if (fp := make_nfo_fingerprint(p)) is None: return r(False, "missing", err="Emby OK, tvshow.nfo fehlt.")
            ok_p, m = patch_nfo_fields(p, {"tags_add": to_add}, expected_fingerprint=fp, create_backup=True, allow_clear=False)
            return r(ok_p, "synced" if ok_p else "error", m if ok_p else None, None if ok_p else f"Emby OK, tvshow.nfo: {m}")
        except NfoConflictError as e:
            if a == 0: continue
            return r(False, "error", err=f"Emby OK, tvshow.nfo-Konflikt: {e}")
        except OSError as e: return r(False, "error", err=f"Emby OK, tvshow.nfo: {e}")
    return r(False, "error", err="Emby OK, tvshow.nfo fehlgeschlagen.")


def apply_tags_batch(params: dict, *, settings: dict | None = None, connector=None) -> dict:
    cfg, pl = (settings if isinstance(settings, dict) else load_settings()), (params or {})
    tags, profs = _resolve_tags(pl, cfg)
    eids = None
    if pl.get("emby_ids") is not None:
        if not isinstance(pl["emby_ids"], list) or len(pl["emby_ids"]) > MAX_BATCH_ITEMS: raise TagsBatchValidationError(f"'emby_ids' ungültig (max. {MAX_BATCH_ITEMS}).")
        eids = {str(e).strip() for e in pl["emby_ids"] if str(e or "").strip()}
    conn = connector if connector is not None else get_media_server_connector(cfg)
    res = _resolve_scope(str(pl.get("scope") or "").strip().lower(), pl, cfg, conn, tags, profs)
    key, out = getattr(conn, "api_key", None), []
    for it in [x for x in res["items"] if eids is None or (x.get("emby_id") or "") in eids]:
        row = {k: it[k] for k in ("title", "media_type", "emby_id", "nfo_path", "relative_path")} | {"target_tags": list(tags), "added_tags": [], "hints": list(it["hints"]), "emby_ok": False, "nfo_ok": None, "nfo_status": "skipped", "nfo_message": None, "nfo_error": None, "error": None}
        if (st := it["status"]) != "will_add":
            row["status"] = st
            if st == "error": row["error"] = it["error"] or res["emby_error"] or "Emby offline."
            elif st == "not_in_emby": row["error"] = "Nicht in Emby."
            else: row.update(emby_ok=True, nfo_message="Bereits vorhanden.")
            out.append(row); continue
        to_add = list(it["tags_to_add"])
        try: api = conn.add_item_tags(it["emby_id"], to_add)
        except Exception as e: out.append({**row, "status": "error", "error": sanitize_emby_error_safe(e, key)}); continue
        if not isinstance(api, dict) or not api.get("ok") or not api.get("verified"):
            out.append({**row, "status": "error", "error": sanitize_emby_error_safe((api or {}).get("error") or (api or {}).get("reason") or "Read-back fehlgeschlagen.", key)}); continue
        if it["media_type"] == "tvshow":
            nr = _mirror_tvshow_nfo(it["nfo_path"], to_add, nreal=res["nas_real"])
            out.append({**row, **nr, "status": "applied" if nr["nfo_ok"] else "applied_nfo_warning", "emby_ok": True, "added_tags": to_add, "error": nr["nfo_error"]})
        else:
            out.append({**row, "status": "applied", "emby_ok": True, "added_tags": to_add, "nfo_ok": True, "nfo_status": "emby_managed", "nfo_message": "movie.nfo speichert Emby."})
    cnt = {k: sum(1 for r in out if r["status"] == k) for k in ("applied", "applied_nfo_warning", "already_present", "not_in_emby", "error")}
    log_message(f"🏷️ [Tags-Batch] {res['scope_label']}: {cnt['applied']} ok, {cnt['applied_nfo_warning']} NFO, {cnt['already_present']} vorh., {cnt['error']} Err.")
    return _env(res, bool(res["emby_available"] and cnt["error"] == 0), {**cnt, "emby_succeeded": cnt["applied"] + cnt["applied_nfo_warning"], "nfo_synced": sum(1 for r in out if r["nfo_status"] == "synced"), "nfo_failed": sum(1 for r in out if r["nfo_status"] in ("missing", "error"))}, out, {"partial": bool(cnt["error"] or cnt["applied_nfo_warning"]), "failed_items": [r for r in out if r["status"] in ("error", "applied_nfo_warning")]})
