"""Deterministic 4-tier collection matching, cold-start rules & showcase prefixes (ROADMAP #114)."""

from __future__ import annotations

from collections import Counter
import os, re, stat, unicodedata
import xml.etree.ElementTree as ET

from gui.core.collections import TMDB_COLLECTION_ID_RE, _collections_lock, get_collection, list_collections, validate_collection_id
from gui.core.helpers import is_path_allowed, log_message

MAX_ITEM_INSPECT_NFOS, MAX_NFO_INSPECT_BYTES = 15, 2 * 1024 * 1024
_HYPHEN_RE, _WS_RE = re.compile(r"[\u2010-\u2015\u2212]"), re.compile(r"\s+")
_GENRE_HYPHEN_RE = re.compile(r"[\u2010-\u2015\u2212-]+")
_SECRET_RE = re.compile(
    r"(?i)(?:((?:api_key|x-emby-token|token)\s*[:=]\s*)[^&\s\"'<>]+|(bearer\s+)[^\s,;\"'&]+)"
)
_MULTI_OR_SEP_RE = re.compile(r"[\s&/+,;:]")
_WORD_TERM_RE = re.compile(r"[^\W\d_]{4,}", re.U)
_WORD_STOPWORDS = frozenset({
    "und", "oder", "aber", "denn", "weil", "dass", "doch", "auch", "noch", "schon",
    "völlig", "sehr", "ganz", "mehr", "alle", "alles", "allem", "allen", "aller",
    "wie", "für", "mit", "von", "aus", "nach", "über", "unter", "ohne", "durch",
    "beim", "zum", "zur", "einer", "eine", "eines", "einem", "einen", "der", "die",
    "das", "den", "dem", "des", "diese", "dieser", "dieses", "diesem", "diesen",
    "welche", "welcher", "welches", "wenn", "dann", "sind", "wird", "werden", "waren",
    "haben", "hatte", "seine", "seiner", "seines", "seinem", "seinen", "ihre", "ihrer",
    "ihres", "ihrem", "ihren", "filme", "filmen", "film", "serien", "serie", "dokus",
    "doku", "sammlung", "sammlungen", "titel", "the", "and", "for", "with", "from",
    "into", "like", "about", "that", "this", "these", "those", "have", "been", "were",
    "movies", "movie", "series", "show", "shows", "collection", "collections",
})
_TYPE_PREFIX_RE = re.compile(r"^\s*(dokus?|dokumentationen?|filme?|spielfilme?|serien?|tv-serien?)\s*(?:[-–—:/]\s*)+(.+?)\s*$", re.I)
_SHOWCASE_RE = re.compile(r"^(?P<prefix>.+?)(?:\s+[-–—]\s+|:\s+)(?P<rest>.+)$")
_YEAR_RE = re.compile(r"^\(?(?:19|20)\d{2}\)?$")
_EP_RE = re.compile(r"(?i)(?:\bs\d{1,2}e\d{1,2}\b|\b(?:staffel|season|folge|episode)\s*\d+\b)")

KNOWN_SHOWCASE_PREFIXES = ("Sonntagsmärchen", "Sechs auf einen Streich", "Märchenperlen", "Terra X", "Checker Tobi", "Löwenzahn")
TAG_TYPO_ALIASES = {"metereologist": "meteorologist", "meterologist": "meteorologist", "christams": "christmas", "fairytail": "fairy tale", "fairytale": "fairy tale", "post apocalyptic": "post-apocalyptic", "time-travel": "time travel", "ww2": "world war ii", "martial-arts": "martial arts", "kung-fu": "kung fu", "mma": "mixed martial arts"}

# 38 curated DE<->EN themes: key;names;tags;terms[;prefixes[;media_types]]
_THEME_SPEC = """
christmas;weihnachten|xmas|advent;christmas|santa claus|christmas eve|holiday;weihnacht*|heiligabend|nikolaus|advent*
new_year;silvester|neujahr|jahreswechsel;new year's eve|new year|fireworks;silvester|neujahr*|jahreswechsel
halloween;halloween|grusel|spuk;halloween|haunted house|ghost|vampire;halloween|spuk*|vampir*
easter;ostern|osterfilme;easter|easter bunny;ostern|osterhase
fairy_tale;märchen|sonntagsmärchen|sechs auf einen streich|märchenperlen;fairy tale|princess|brothers grimm|magic;märchen*|prinzessin*|königreich;Sonntagsmärchen|Sechs auf einen Streich|Märchenperlen
discovery;terra x|checker tobi|löwenzahn|wissen;science|discovery|exploration;forschung*|expedition*|wissenschaft*;Terra X|Checker Tobi|Löwenzahn;doku
africa;afrika|africa|safari|serengeti;africa|safari|savanna|serengeti|wildlife;afrika*|safari|savanne|serengeti
space;weltall|weltraum|raumfahrt|kosmos;space|outer space|astronaut|spaceship|alien;weltall|weltraum*|raumschiff*|astronaut*
disaster;katastrophe|katastrophenfilme;disaster|disaster movie|natural disaster|earthquake|tsunami|volcano;katastroph*|erdbeben|tsunami|vulkan*
dystopia;dystopie;dystopia|surveillance state|totalitarianism|police state;dystop*|überwachungsstaat*
apocalypse;apokalypse|endzeit|weltuntergang;apocalypse|post-apocalyptic|post-apocalyptic future|end of the world|doomsday;apokalyps*|endzeit*|weltuntergang*
ww2_history;zweiter weltkrieg|weltkrieg|historie|geschichte;world war ii|nazi|d-day|normandy|historical;weltkrieg*|normandie|historisch*|d-day
true_story;wahre begebenheit|wahre begebenheiten|biografie|biopic;based on true story|true story|biography|biopic;wahre begebenheit*|wahren begebenheit*|biograf*
time_travel;zeitreise|zeitreisen|zeitschleife;time travel|time loop|time machine;zeitreis*|zeitschleife*|zeitmaschine*
train;zug|züge|eisenbahn|lokomotive;train|railroad|railway|locomotive|runaway train;zug|züge|eisenbahn*|lokomotive*
crime_mafia;krimi|mafia|gangster|unterwelt;mafia|mobster|organized crime|gangster|detective;mafia*|gangster*|kartell*|kommissar*
heist;heist|raub|bankraub|taschendieb;heist|robbery|bank robbery|thief|pickpocket;bankraub*|raubzug*|einbruch*|taschendieb*
parody;parodie|satire|slapstick;parody|spoof|satire|slapstick;parodie*|satir*|slapstick
nature;natur|tiere|tierwelt|natur & tiere;nature|wildlife|animal|forest;tierwelt|wildtiere*|natur*|regenwald*
ocean;tiefsee|ozean|meer|unterwasser;ocean|sea|deep sea|underwater|submarine;tiefsee*|ozean*|unterwasser*|u-boot*
survival;überleben|survival|gestrandet;survival|stranded|wilderness|shipwrecked;überleben*|gestrandet*|schiffbruch*
superhero;superhelden|superheld|comic;superhero|based on comic|comic book|mutant;superheld*|superkräft*|mutant*
ai_cyber;künstliche intelligenz|cyberpunk|roboter;artificial intelligence (a.i.)|artificial intelligence|cyberpunk|robot;künstliche intelligenz|cyberpunk|roboter*
spy;spionage|agenten|geheimdienst;spy|espionage|secret agent|cold war;spion*|geheimagent*|geheimdienst*
courtroom;gericht|justiz|anwalt;courtroom|trial|lawyer|judge;gericht*|anwalt*|justiz*
martial_arts;kampfkunst|kampfsport|martial arts|martial-arts|kung fu|kung-fu|karate|samurai|ninja;martial arts|kung fu|karate|samurai|ninja|swordplay|mixed martial arts|kickboxing|muay thai|shaolin|wuxia|hand to hand combat|fighting tournament|boxing|boxer;kampfkunst*|kampfsport*|martial arts|martial-arts|kung fu|kung-fu|karate*|samurai*|ninja*|shaolin*|schwertkampf*|kickbox*|boxer*|boxkampf*
sports;sport|sportfilme|fußball|boxen;sports|football|boxing|olympics;sport*|boxer*|fußball*|olympia*
music;musik|musikfilme|konzert|musical;music|musician|singer|concert;musik*|konzert*|sänger*
western;western|cowboy|wilder westen;western|cowboy|outlaw|sheriff;western|cowboy*|sheriff*
pirates;piraten|pirat|freibeuter;pirate|pirates|treasure hunt|caribbean;pirat*|freibeuter*|karibik
dinosaurs;dinosaurier|dinos|urzeit;dinosaur|prehistoric|jurassic|ice age;dinosaurier*|urzeit*|eiszeit*
zombies;zombies|zombie|untote;zombie|zombie apocalypse|undead;zombie*|untot*|infiziert*
fantasy;fantasy|magie|zauberei|drachen;magic|wizard|dragon|fantasy world;magie|magisch*|zauber*|drache*
mountains;berge|alpen|bergsteigen;mountain|alps|mountaineering|climbing;alpen*|bergsteig*|gipfel*
cooking;kochen|kulinarik|restaurant;cooking|chef|restaurant;kochen|koch*|restaurant*
family;familie|familienfilme|kinder;family|children|friendship;familie*|kinder*|freundschaft*
adventure;abenteuer|schatzsuche|archäologie;adventure|treasure hunt|expedition|archaeologist;abenteuer*|schatzsuch*|archäolog*
weather;wetter|sturm|meteorologie;meteorologist|weather|storm|weather forecast;meteorolog*|wetter*|sturm*
"""

THEME_CATALOG: tuple[dict, ...] = tuple(
    {"key": p[0], "names": tuple(filter(None, p[1].split("|"))), "tags": tuple(filter(None, p[2].split("|"))),
     "terms": tuple(filter(None, p[3].split("|"))), "showcase_prefixes": tuple(filter(None, p[4].split("|"))),
     "default_media_types": tuple(filter(None, p[5].split("|")))}
    for p in ((ln.split(";") + ["", ""])[:6] for ln in _THEME_SPEC.strip().splitlines())
)
TAG_DE_HINTS: dict[str, str] = dict(s.split("=", 1) for s in (
    "christmas=Weihnachten|new year's eve=Silvester|halloween=Halloween|fairy tale=Märchen|africa=Afrika|"
    "safari=Safari|wildlife=Tierwelt|space=Weltall|disaster=Katastrophe|disaster movie=Katastrophenfilm|"
    "dystopia=Dystopie|surveillance state=Überwachungsstaat|apocalypse=Apokalypse|post-apocalyptic=Postapokalypse|"
    "post-apocalyptic future=Postapokalyptische Zukunft|end of the world=Weltuntergang|pandemic=Pandemie|"
    "campy=Überzeichnet / Camp|world war ii=Zweiter Weltkrieg|"
    "d-day=D-Day|based on true story=Wahre Begebenheit|time travel=Zeitreise|train=Zug|railway=Eisenbahn|"
    "locomotive=Lokomotive|runaway train=Entfesselter Zug|mafia=Mafia|heist=Raubzug|pickpocket=Taschendieb|"
    "nature=Natur|deep sea=Tiefsee|survival=Überleben|superhero=Superheld|artificial intelligence (a.i.)=Künstliche Intelligenz|"
    "spy=Spionage|meteorologist=Meteorologe|weather=Wetter|weather forecast=Wettervorhersage|"
    "martial arts=Kampfkunst|kung fu=Kung-Fu|karate=Karate|samurai=Samurai|ninja=Ninja|swordplay=Schwertkampf|"
    "mixed martial arts=MMA / Kampfsport|kickboxing=Kickboxen|muay thai=Muay Thai|shaolin=Shaolin|wuxia=Wuxia|"
    "hand to hand combat=Nahkampf|fighting tournament=Kampfturnier|boxing=Boxen|boxer=Boxer|"
    "high-stakes mission=Riskante Mission|new york city=New York|independent film=Independent-Film|duringcreditsstinger=Szene im Abspann"
).split("|"))

def sanitize_secret_text(text: str) -> str:
    return _SECRET_RE.sub(lambda m: f"{m.group(1) or m.group(2)}***", str(text)) if text else ""
normalize_display_tag = lambda raw: _WS_RE.sub(" ", _HYPHEN_RE.sub("-", unicodedata.normalize("NFKC", raw))).strip() if isinstance(raw, str) else ""
canonicalize_tag = lambda raw: TAG_TYPO_ALIASES.get(f, f) if (f := normalize_display_tag(raw).casefold()) else ""
get_de_hint_for_tag = lambda raw_tag: TAG_DE_HINTS.get(canonicalize_tag(raw_tag), "")


def _fold_genre_key(raw: str) -> str:
    """Fold Unicode/ASCII hyphens and whitespace to a casefolded comparison key for genres."""
    if raw is None:
        return ""
    norm = unicodedata.normalize("NFKC", str(raw))
    return _WS_RE.sub(" ", _GENRE_HYPHEN_RE.sub(" ", norm)).strip().casefold()


def strip_collection_prefix(raw_name: str) -> tuple[str, list[str]]:
    cleaned = normalize_display_tag(raw_name)
    m = _TYPE_PREFIX_RE.match(cleaned) if cleaned else None
    if not m or len(rem := m.group(2).strip(" -–—:/")) < 2:
        return cleaned, []
    pw = m.group(1).casefold()
    return (rem, ["doku"]) if pw.startswith("doku") else ((rem, ["tvshow"]) if pw.startswith(("serie", "tv-serie")) else (rem, ["movie"]))


def split_showcase_prefix(raw_text: str, *, local_collection_names=None) -> tuple[str | None, str]:
    text = str(raw_text or "").strip()
    m = _SHOWCASE_RE.match(text) if (text and not _EP_RE.search(text)) else None
    if not m:
        return None, text
    pref, rest = m.group("prefix").strip(), m.group("rest").strip()
    if not pref or len(rest) < 2 or _YEAR_RE.fullmatch(rest) or _EP_RE.search(rest):
        return None, text
    pc = normalize_display_tag(pref).casefold()
    pool = {normalize_display_tag(k).casefold(): k for k in KNOWN_SHOWCASE_PREFIXES}
    for c in (local_collection_names or ()):
        if nc := normalize_display_tag(str(c or "")): pool.setdefault(nc.casefold(), nc)
    return (pool[pc], rest) if pc in pool else (None, text)


def split_showcase_for_project(folder_base: str, video_base: str, *, is_context_split: bool, local_names=None) -> tuple[str | None, str, str]:
    if is_context_split:
        return None, folder_base, video_base
    if local_names is None:
        try:
            local_names = [n for c in list_collections() if isinstance(c, dict) and (n := str(c.get("name") or "").strip())]
        except Exception:
            local_names = []
    pref, sf = split_showcase_prefix(folder_base, local_collection_names=local_names)
    if pref:
        sv = split_showcase_prefix(video_base, local_collection_names=local_names)[1] if video_base else video_base
        return pref, sf, sv or video_base
    if video_base and video_base != folder_base:
        vp, sv = split_showcase_prefix(video_base, local_collection_names=local_names)
        if vp:
            return vp, folder_base, sv
    return None, folder_base, video_base


def _find_literal(term: str, text: str, *, plural: bool = False) -> str | None:
    nt = normalize_display_tag(term)
    if not nt or not text:
        return None
    star = nt.endswith("*")
    if not (stem := (nt[:-1].strip() if star else nt)):
        return None
    src = _HYPHEN_RE.sub("-", unicodedata.normalize("NFKC", str(text)))
    folded = src.casefold()
    esc = re.escape(stem.casefold()).replace(r"\ ", r"\s+")
    suf = r"[^\W_]*" if (star and len(stem) >= 5) else (r"(?:s|es)?(?![^\W_])" if (plural and not star and len(stem) >= 4) else r"(?![^\W_])")
    hit = re.search(rf"(?<![^\W_]){esc}{suf}", folded, re.U)
    if not hit:
        return None
    start, end = hit.span()
    if len(folded) == len(src):
        return src[start:end]
    idx_map = [pos for pos, ch in enumerate(src) for _ in ch.casefold()]
    return src[idx_map[start] : idx_map[end - 1] + 1]


def _match_themes(raw_name: str) -> tuple[str, list[str], list[dict]]:
    cleaned, mtypes = strip_collection_prefix(raw_name)
    if not cleaned:
        return "", mtypes, []
    f = cleaned.casefold()
    matched = [th for th in THEME_CATALOG if any(
        (na := normalize_display_tag(a)).casefold() == f or (len(na) >= 3 and _find_literal(a, cleaned))
        for a in (*th["names"], *th["showcase_prefixes"])
    )] or [th for th in THEME_CATALOG if any(t.endswith("*") and len(t[:-1]) >= 5 and _find_literal(t, cleaned) for t in th["terms"])]
    return cleaned, (mtypes or next((list(th["default_media_types"]) for th in matched if th["default_media_types"]), [])), matched


def _passes_guardrails(profile: dict, mtype: str, genres_f: set[str]) -> bool:
    allowed = {str(m).strip().lower() for m in (profile.get("media_types") or []) if str(m).strip()}
    excl = {k for g in (profile.get("exclude_genres") or []) if (k := _fold_genre_key(g))}
    folded_genres = {k for g in (genres_f or ()) if (k := _fold_genre_key(g))}
    return (not allowed or not mtype or mtype in allowed) and not (excl & folded_genres)


def evaluate_collection_matches(
    *, title: str = "", plot: str = "", keywords=None, genres=None, media_type: str = "",
    title_en: str = "", plot_en: str = "", filename: str = "", showcase_prefix: str = "", collections=None,
) -> dict:
    """Deterministic 4-tier uncensored collection matching engine (E1-AK3)."""
    mt = str(media_type or "").strip().lower()
    norm_mt = "tvshow" if mt in ("tv", "tvshow", "series") else (mt if mt in ("movie", "doku") else "")
    genres_f = {k for g in (genres or []) if (k := _fold_genre_key(g))}
    norm_kws = list({c: (d, c) for raw in (keywords or []) if (d := normalize_display_tag(str(raw or ""))) and (c := canonicalize_tag(d))}.values())
    profiles = list(collections) if collections is not None else list_collections()
    sc, sc_f = (s := normalize_display_tag(str(showcase_prefix or ""))), s.casefold()
    t1, t2, t1_ids, matched_canons, cache = [], [], set(), set(), {}

    for prof in profiles:
        if not _passes_guardrails(prof, norm_mt, genres_f): continue
        pid, pname, cfg = str(prof.get("id") or ""), str(prof.get("name") or ""), bool(prof.get("rules_configured", False))
        cname, _, themes = cache[pid] = _match_themes(pname)
        eff = {c for t in (prof.get("match_tags") or []) if (c := canonicalize_tag(t))}
        if not cfg: eff.update(canonicalize_tag(t) for th in themes for t in th["tags"])
        hits = [d for d, c in norm_kws if c in eff]
        matched_canons.update(c for _, c in norm_kws if c in eff)
        via, val = ("tag", hits[0]) if hits else (None, None)
        if not via and sc_f:
            pt = {normalize_display_tag(pname).casefold()} | ({cname.casefold()} if cname else set())
            if not cfg: pt.update(normalize_display_tag(sp).casefold() for th in themes for sp in th["showcase_prefixes"])
            if sc_f in pt: via, val = "prefix", sc
        if via:
            t1_ids.add(pid)
            t1.append({"collection_id": pid, "name": pname, "tmdb_collection_id": prof.get("tmdb_collection_id"), "matched_via": via, "matched_value": val, "matched_values": hits if via == "tag" else [val]})

    sfields = tuple(str(x or "") for x in (title, plot, filename))
    for prof in profiles:
        if (pid := str(prof.get("id") or "")) in t1_ids or not _passes_guardrails(prof, norm_mt, genres_f): continue
        pname, cfg = str(prof.get("name") or ""), bool(prof.get("rules_configured", False))
        cname, _, themes = cache[pid]
        terms = list(prof.get("match_terms") or []) + ([] if cfg else (([cname] if len(cname) >= 4 else []) + [t for th in themes for t in th["terms"]]))
        if hit := next((w for term in terms if term for txt in sfields if txt and (w := _find_literal(term, txt))), None):
            t2.append({"collection_id": pid, "name": pname, "tmdb_collection_id": prof.get("tmdb_collection_id"), "matched_via": "text", "matched_value": hit})

    t3, t4 = [], []
    all_txt, de_txt = tuple(filter(None, (plot_en, title_en, plot, title))), tuple(filter(None, (plot, title)))
    for d, c in norm_kws:
        if c in matched_canons: continue
        hint, probes = get_de_hint_for_tag(c), ((c, d) if d.casefold() != c else (c,))
        core = any(_find_literal(p, txt, plural=True) for p in probes for txt in all_txt) or (bool(hint) and any(_find_literal(hint, txt) for txt in de_txt))
        (t3 if core else t4).append({"tag": d, "de_hint": hint})
    return {"tier1_tag_matches": t1, "tier2_text_matches": t2, "tier3_core_tags": t3, "tier4_other_tags": t4, "total_keywords": len(norm_kws)}


def _extract_word_terms(*texts: str, limit: int = 8) -> list[str]:
    out: list[str] = []
    seen: set[str] = set()
    for raw in texts:
        if not raw:
            continue
        norm = unicodedata.normalize("NFKC", str(raw))
        for word in _WORD_TERM_RE.findall(norm):
            folded = word.casefold()
            if folded in _WORD_STOPWORDS or folded in seen:
                continue
            seen.add(folded)
            out.append(word)
            if len(out) >= limit:
                return out
    return out


def suggest_rules_for_collection(
    name: str = "",
    *,
    description: str = "",
    selected_tags=None,
    collection_id: str | None = None,
    include_items: bool = False,
    max_items: int = MAX_ITEM_INSPECT_NFOS,
) -> dict:
    """Return cold-start tag/term suggestions and optional lock-free NFO item-tag extraction (E1-AK4 / #119 E1-AK2)."""
    copied_items, eff_name = [], str(name or "").strip()
    eff_desc = str(description or "").strip()
    if collection_id:
        cid = validate_collection_id(collection_id)
        with _collections_lock:
            prof = get_collection(cid)
            eff_name = eff_name or str(prof.get("name") or "").strip()
            copied_items = [dict(it) for it in (prof.get("items") or []) if isinstance(it, dict)]

    # cleaned_name & suggested_media_types strictly derive from eff_name only (never from description)
    cname, mtypes, name_themes = _match_themes(eff_name)
    name_theme_keys = {th["key"] for th in name_themes}
    sel_canons = {c for t in (selected_tags or []) if (c := canonicalize_tag(str(t or "")))}

    themes = [
        th for th in THEME_CATALOG
        if (
            th["key"] in name_theme_keys
            or (sel_canons and any(canonicalize_tag(t) in sel_canons for t in th["tags"]))
            or (eff_desc and any(_find_literal(probe, eff_desc) for probe in (*th["names"], *th["terms"])))
        )
    ]

    seen_tag_canons: set[str] = set()
    s_tags: list[str] = []
    for th in themes:
        for tg in th["tags"]:
            canon = canonicalize_tag(tg)
            if canon and canon not in sel_canons and canon not in seen_tag_canons:
                seen_tag_canons.add(canon)
                s_tags.append(normalize_display_tag(tg))

    include_cname_term = bool(cname) and len(cname) >= 4 and not _MULTI_OR_SEP_RE.search(cname)
    s_terms = list(dict.fromkeys(
        ([cname] if include_cname_term else [])
        + [normalize_display_tag(tm) for th in themes for tm in th["terms"]]
    ))
    word_terms = _extract_word_terms(eff_name, eff_desc, limit=8)

    item_tags, inspected, warnings = [], 0, []
    if include_items and copied_items:
        from gui import mw_metadata
        cap, targets, seen_tgt, checked = max(1, min(int(max_items or MAX_ITEM_INSPECT_NFOS), MAX_ITEM_INSPECT_NFOS)), [], set(), 0
        for it in copied_items:
            if checked >= cap: break
            np = str(it.get("nfo_path") or "").strip()
            if not np or not np.lower().endswith(".nfo") or os.path.islink(np) or not is_path_allowed(np) or not is_path_allowed(rp := os.path.realpath(np)): continue
            try:
                if not (stat.S_ISREG(os.lstat(np).st_mode) and stat.S_ISREG((st := os.stat(rp)).st_mode)): continue
                if st.st_size > MAX_NFO_INSPECT_BYTES: warnings.append(f"NFO übersprungen (> 2 MiB): {os.path.basename(rp)}"); continue
                checked += 1; root = ET.parse(rp).getroot()
            except (OSError, ET.ParseError, ValueError): continue
            rtag = str(root.tag or "").split("}")[-1].strip().lower()
            tid = (root.findtext("tmdbid") or "").strip() or next((u.text.strip() for u in root.findall("uniqueid") if str(u.attrib.get("type") or "").strip().lower() == "tmdb" and u.text and u.text.strip()), "")
            if not TMDB_COLLECTION_ID_RE.fullmatch(tid): continue
            kind = "tv" if (str(it.get("media_type") or "").lower() == "tvshow" or rtag == "tvshow") else "movie"
            if (kind, tid) not in seen_tgt: seen_tgt.add((kind, tid)); targets.append((kind, tid))

        counts, disp_map = Counter(), {}
        for kind, tid in targets:
            try:
                kws = mw_metadata.fetch_tmdb_item_keywords(tid, media_type=("tvshow" if kind == "tv" else "movie"))
                inspected += 1
                for c, d in {canonicalize_tag(str(x)): normalize_display_tag(str(x)) for x in kws if canonicalize_tag(str(x))}.items():
                    counts[c] += 1; disp_map.setdefault(c, d)
            except Exception as exc:
                safe = sanitize_secret_text(str(exc)); log_message(f"⚠️ [Sammlungen] TMDb-Abruf fehlgeschlagen ({kind}/{tid}): {safe}"); warnings.append(f"TMDb {kind} #{tid}: {safe}")
        item_tags = [{"tag": disp_map[c], "count": cnt, "inspected": inspected, "de_hint": get_de_hint_for_tag(c)} for c, cnt in sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))]

    return {"cleaned_name": cname, "matched_themes": [th["key"] for th in themes], "suggested_tags": s_tags, "suggested_terms": s_terms,
            "suggested_word_terms": word_terms, "suggested_media_types": mtypes,
            "tag_hints": {t: h for t in s_tags if (h := get_de_hint_for_tag(t))},
            "item_tags": item_tags, "inspected_items": inspected, "warnings": [sanitize_secret_text(w) for w in warnings]}


def bridge_keyword_query_to_en(raw_query: str) -> tuple[list[str], list[str]]:
    cleaned = normalize_display_tag(raw_query)
    if not cleaned: return [], []
    f, tags, seen = cleaned.casefold(), [], set()
    def _add(t: str) -> None:
        if (c := canonicalize_tag(t)) and c not in seen: seen.add(c); tags.append(normalize_display_tag(t))
    for en, de in TAG_DE_HINTS.items():
        if f in de.casefold() or f in en.casefold(): _add(en)
    for th in _match_themes(cleaned)[2]:
        for t in th["tags"]: _add(t)
    if len(f) >= 3:
        for th in THEME_CATALOG:
            if any(f in n.casefold() for n in th["names"]) or any(f in tm.rstrip("*").casefold() for tm in th["terms"]):
                for t in th["tags"][:5]: _add(t)
    return tags, [cleaned] + ([tags[0]] if tags and tags[0].casefold() != f else [])
