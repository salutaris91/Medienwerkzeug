import sys
import json
import urllib.request
from gui.core import artwork_validators
from gui.core.utils import load_settings
from gui.core.persistence import load_env_keys
from gui.core.helpers import log_message

def _download_with_retry(url, path, timeout=10, attempts=3, context="", backoff_base=1.0, jitter=0.0):
    import http.client
    import random
    import urllib.error
    import urllib.request

    last_error = None
    for attempt in range(1, attempts + 1):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=timeout) as r:
                try:
                    data = r.read()
                except http.client.IncompleteRead as inc_exc:
                    partial_bytes = len(inc_exc.partial or b"")
                    expected_total = (
                        partial_bytes + inc_exc.expected
                        if isinstance(inc_exc.expected, int) and inc_exc.expected >= 0
                        else "unbekannt"
                    )
                    raise OSError(
                        f"Unvollständiger Download: {partial_bytes} von {expected_total} Bytes empfangen"
                    ) from inc_exc
                if not data:
                    raise OSError("Download lieferte 0 Bytes")
                headers = getattr(r, "headers", None)
                content_length_raw = None
                if headers is not None and hasattr(headers, "get"):
                    content_length_raw = headers.get("Content-Length")
                    if content_length_raw is None:
                        content_length_raw = headers.get("content-length")
                if content_length_raw is not None:
                    try:
                        expected_bytes = int(str(content_length_raw).strip())
                    except (ValueError, TypeError):
                        expected_bytes = -1
                    if expected_bytes >= 0 and len(data) != expected_bytes:
                        raise OSError(f"Unvollständiger Download: {len(data)} von {expected_bytes} Bytes empfangen")
            try:
                with open(path, "wb") as f:
                    f.write(data)
            except Exception:
                try:
                    if os.path.exists(path):
                        os.remove(path)
                except OSError:
                    pass
                raise
            return len(data)
        except urllib.error.HTTPError as e:
            print(f"Warning: Download failed: {e}")
            raise
        except (TimeoutError, ConnectionError, urllib.error.URLError, http.client.IncompleteRead, OSError) as exc:
            last_error = exc
            log_message(f"⚠️ [Download] Versuch {attempt}/{attempts} fehlgeschlagen ({context or url}): {exc}")
            if attempt < attempts:
                if backoff_base == 1.0 and jitter == 0.0:
                    time.sleep(attempt)
                else:
                    wait_seconds = attempt * backoff_base + (random.uniform(0, jitter) if jitter > 0 else 0.0)
                    time.sleep(wait_seconds)
    print(f"Warning: Download failed: {last_error}")
    raise last_error


def _download_with_timeout(url, path, timeout=10):
    return _download_with_retry(url, path, timeout=timeout)

def get_ext_from_url(url, fallback=".jpg"):
    try:
        parsed = urllib.parse.urlparse(url)
        _, ext = os.path.splitext(parsed.path)
        if ext:
            ext_lower = ext.lower()
            if ext_lower in (".jpg", ".jpeg", ".png", ".webp"):
                if ext_lower == ".jpeg":
                    return ".jpg"
                return ext_lower
    except Exception:
        pass
    return fallback

import urllib.parse
import re
import os
import time
import threading
from collections import OrderedDict
import xml.sax.saxutils

def escape_xml(s):
    if s is None:
        return ""
    # Standard XML escaping for &, <, >
    # Also escape double/single quotes to be safe in attributes/text
    return xml.sax.saxutils.escape(str(s), {'"': '&quot;', "'": '&apos;'})

# --- .env Datei parsen (Hausregel #1: Keine Secrets im Code) ---
env_keys = load_env_keys()
os.environ.pop("TVDB_API_KEY", None)
os.environ.pop("TMDB_API_KEY", None)
for k, v in env_keys.items():
    os.environ[k] = v

TVDB_API_KEY = os.environ.get("TVDB_API_KEY", "")
TMDB_API_KEY = os.environ.get("TMDB_API_KEY", "")
tvdb_token = None
tvdb_token_time = 0

def reload_metadata_keys():
    global TVDB_API_KEY, TMDB_API_KEY, tvdb_token, tvdb_token_time
    env_keys = load_env_keys()
    os.environ.pop("TVDB_API_KEY", None)
    os.environ.pop("TMDB_API_KEY", None)
    for k, v in env_keys.items():
        os.environ[k] = v
    TVDB_API_KEY = os.environ.get("TVDB_API_KEY", "")
    TMDB_API_KEY = os.environ.get("TMDB_API_KEY", "")
    tvdb_token = None
    tvdb_token_time = 0


class MetadataProviderUnavailable(Exception):
    def __init__(self, message, status_code=503):
        super().__init__(message)
        self.status_code = status_code


class MetadataKeyMissing(MetadataProviderUnavailable):
    def __init__(self, message="TMDB_API_KEY ist nicht konfiguriert.", status_code=503):
        super().__init__(message, status_code=status_code)

def check_tmdb_auth_method():
    """
    Checks the format of TMDB_API_KEY and returns ('v3', key) or ('v4', token)
    or raises MetadataProviderUnavailable if invalid.
    """
    key = TMDB_API_KEY.strip()
    if not key:
        raise MetadataProviderUnavailable("TMDb API-Key ist nicht konfiguriert.", status_code=502)

    import re
    if len(key) == 32 and re.match(r'^[0-9a-fA-F]{32}$', key):
        return 'v3', key

    if len(key) > 50 and '.' in key:
        return 'v4', key
    raise MetadataProviderUnavailable(
        "Ungueltiges Format fuer den TMDb API-Key. Erwartet wird ein 32-stelliger v3 API-Key oder ein v4 Read Access Token (JWT).",
        status_code=502
    )

def make_tmdb_request(url, headers=None):
    import urllib.request
    import urllib.parse

    if headers is None:
        headers = {'User-Agent': 'Mozilla/5.0', 'Accept-Encoding': 'gzip'}
    else:
        headers = headers.copy()
        lower_keys = {str(k).lower() for k in headers}
        if 'user-agent' not in lower_keys:
            headers['User-Agent'] = 'Mozilla/5.0'
        if 'accept-encoding' not in lower_keys:
            headers['Accept-Encoding'] = 'gzip'

    method, key = check_tmdb_auth_method()

    if method == 'v4':
        parsed = urllib.parse.urlparse(url)
        params = urllib.parse.parse_qsl(parsed.query)
        new_params = [(k, v) for k, v in params if k != 'api_key']
        new_query = urllib.parse.urlencode(new_params)
        parsed = parsed._replace(query=new_query)
        url = urllib.parse.urlunparse(parsed)

        headers['Authorization'] = f'Bearer {key}'

    return urllib.request.Request(url, headers=headers)


MAX_HTML_RESPONSE_BYTES = 1_572_864  # 1.5 MiB
MAX_JSON_RESPONSE_BYTES = 5_242_880  # 5 MiB
MEDIATHEK_URL_DOMAINS = (
    "ardmediathek.de", "daserste.de", "zdf.de", "3sat.de", "arte.tv", "phoenix.de",
    "kika.de", "br.de", "ndr.de", "wdr.de", "swr.de", "mdr.de",
    "hr-fernsehen.de", "rbb-online.de", "sr-mediathek.de", "orf.at", "srf.ch", "mediathekviewweb.de",
)
MEDIATHEK_IMAGE_DOMAINS = MEDIATHEK_URL_DOMAINS + ("ard.de", "srgssr.ch", "apa.at")
MAX_REMOTE_IMAGE_BYTES = 8 * 1024 * 1024  # 8 MiB
MAX_ARTWORK_URL_LENGTH = 2048
MIN_ARTWORK_WIDTH = 320
MIN_ARTWORK_HEIGHT = 180
MAX_ARTWORK_PIXELS = 36_000_000  # 36 MP


def _decompress_response_if_gzip(raw, response, max_bytes=None):
    """Decompress gzip HTTP payloads with a strict upper bound on decompressed size."""
    import gzip
    import io

    headers = getattr(response, "headers", None)
    raw_enc = None
    if headers is not None and hasattr(headers, "get"):
        raw_enc = headers.get("Content-Encoding")
        if not isinstance(raw_enc, str) and isinstance(headers, dict):
            for k, v in headers.items():
                if str(k).lower() == "content-encoding" and isinstance(v, str):
                    raw_enc = v
                    break
    if not isinstance(raw_enc, str):
        return raw

    encodings = [part.strip().lower() for part in raw_enc.split(",") if part.strip()]
    if not encodings or encodings[-1] not in ("gzip", "x-gzip"):
        return raw

    if max_bytes is not None and max_bytes > 0:
        with gzip.GzipFile(fileobj=io.BytesIO(raw)) as gz:
            decompressed = gz.read(max_bytes + 1)
        if len(decompressed) > max_bytes:
            raise ValueError(
                f"Entpackte Antwort überschreitet Größenlimit ({len(decompressed)} > {max_bytes} Bytes)"
            )
        return decompressed
    return gzip.decompress(raw)


def _open_with_retry(build_request, timeout=15, attempts=3, context="", opener=None, backoff_base=1.0, jitter=0.0, max_bytes=None):
    """Read a metadata endpoint as bytes, retrying transient stalls.

    Read timeouts on a busy NAS are usually transient, so network-level
    failures are retried with a short backoff and logged visibly. HTTP
    errors (4xx/5xx) are real answers and are never retried. build_request
    is a callable so every attempt works on a fresh Request object.
    """
    import http.client
    import random
    import urllib.error
    import zlib

    last_error = None
    for attempt in range(1, attempts + 1):
        try:
            request = build_request()
            open_call = opener.open if opener is not None else urllib.request.urlopen
            with open_call(request, timeout=timeout) as response:
                if max_bytes is not None and max_bytes > 0:
                    try:
                        raw = response.read(max_bytes + 1)
                    except TypeError:
                        raw = response.read()
                    if len(raw) > max_bytes:
                        raise ValueError(f"Antwort überschreitet Größenlimit ({len(raw)} > {max_bytes} Bytes)")
                    return _decompress_response_if_gzip(raw, response, max_bytes=max_bytes)
                raw = response.read()
                return _decompress_response_if_gzip(raw, response, max_bytes=None)
        except urllib.error.HTTPError:
            raise
        except (TimeoutError, ConnectionError, urllib.error.URLError, http.client.IncompleteRead, OSError, EOFError, zlib.error) as exc:
            last_error = exc
            from gui.core.collection_matcher import sanitize_secret_text
            log_message(f"⚠️ [Metadaten] Versuch {attempt}/{attempts} fehlgeschlagen ({context}): {sanitize_secret_text(str(exc))}")
            if attempt < attempts:
                if backoff_base == 1.0 and jitter == 0.0:
                    time.sleep(attempt)
                else:
                    wait_seconds = attempt * backoff_base + (random.uniform(0, jitter) if jitter > 0 else 0.0)
                    time.sleep(wait_seconds)
    raise last_error


def fetch_json_with_retry(build_request, timeout=15, attempts=3, context="", backoff_base=1.0, jitter=0.0, max_bytes=MAX_JSON_RESPONSE_BYTES):
    """JSON variant of _open_with_retry (TMDB/TVDB APIs)."""
    return json.loads(
        _open_with_retry(
            build_request,
            timeout=timeout,
            attempts=attempts,
            context=context,
            backoff_base=backoff_base,
            jitter=jitter,
            max_bytes=max_bytes,
        ).decode()
    )


def fetch_html_with_retry(build_request, timeout=15, attempts=3, context="", opener=None, backoff_base=1.0, jitter=0.0, max_bytes=MAX_HTML_RESPONSE_BYTES):
    """HTML variant of _open_with_retry (scraped sources like OFDb)."""
    return _open_with_retry(
        build_request,
        timeout=timeout,
        attempts=attempts,
        context=context,
        opener=opener,
        backoff_base=backoff_base,
        jitter=jitter,
        max_bytes=max_bytes,
    ).decode('utf-8', errors='ignore')

def _handle_metadata_error(e, context=""):
    import urllib.error
    import socket
    import json

    if isinstance(e, json.JSONDecodeError):
        raise MetadataProviderUnavailable(f"Ungueltige Provider-Antwort (JSON): {e}", status_code=503)

    if isinstance(e, urllib.error.HTTPError):
        if e.code in (401, 403):
            raise MetadataProviderUnavailable(f"API-Key ungueltig oder fehlend (HTTP {e.code})", status_code=502)
        elif e.code == 429 or e.code >= 500:
            raise MetadataProviderUnavailable(f"Provider temporaer nicht erreichbar (HTTP {e.code})", status_code=503)

    if isinstance(e, (urllib.error.URLError, socket.timeout)):
        raise MetadataProviderUnavailable(f"Netzwerk- oder Timeout-Fehler: {e}", status_code=503)

def get_tvdb_token():
    global tvdb_token, tvdb_token_time
    now = time.time()
    if tvdb_token and (now - tvdb_token_time < 12 * 3600):
        return tvdb_token
    try:
        url = "https://api4.thetvdb.com/v4/login"
        data = json.dumps({"apikey": TVDB_API_KEY}).encode('utf-8')
        res = fetch_json_with_retry(
            lambda: urllib.request.Request(url, data=data, headers={'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0'}),
            timeout=10,
            context="TVDB Login",
        )
        tvdb_token = res.get('data', {}).get('token')
        tvdb_token_time = time.time()
        return tvdb_token
    except urllib.error.HTTPError as e:
        _handle_metadata_error(e)
        # fallback down to exception handling if not raised
    except urllib.error.URLError as e:
        _handle_metadata_error(e)
        # fallback

        print(f"[TVDB Login Error] Netzwerk/Timeout Fehler: {e}", file=sys.stderr)
        return None
    except json.JSONDecodeError as e:
        print(f"[TVDB Login Error] Ungültige JSON Antwort: {e}", file=sys.stderr)
        return None
    except Exception as e:
        print(f"[TVDB Login Error] Unerwarteter Fehler: {e}", file=sys.stderr)
        return None

def normalize_title(t):
    if not t:
        return ""
    t = t.lower()
    t = t.replace("&", "und")
    return re.sub(r'[^a-z0-9]', '', t)

def search_tvdb(query, lang="deu"):
    token = get_tvdb_token()
    if not token: return []
    url = f"https://api4.thetvdb.com/v4/search?query={urllib.parse.quote(query)}&type=series&language={lang}"
    try:
        data = fetch_json_with_retry(
            lambda: urllib.request.Request(url, headers={'Authorization': f'Bearer {token}', 'User-Agent': 'Mozilla/5.0'}),
            timeout=10,
            context=f"TVDB Suche '{query}'",
        )
        results = []
        for item in data.get('data', [])[:25]:
            year = item.get('year', '????')
            title = item.get('name', '')
            trans = item.get('translations', {})
            if isinstance(trans, dict) and 'deu' in trans:
                title = trans['deu']
            country = item.get('country', 'Unbekannt')
            results.append({
                'id': str(item.get('tvdb_id')),
                'name': f"{title} ({year}) [{country}]",
                'provider': 'tvdb'
            })
        return results
    except urllib.error.HTTPError as e:
        _handle_metadata_error(e)
        # fallback down to exception handling if not raised
    except urllib.error.URLError as e:
        _handle_metadata_error(e)
        # fallback

        print(f"[TVDB Search Error] Netzwerk/Timeout Fehler bei '{query}': {e}", file=sys.stderr)
        return []
    except json.JSONDecodeError as e:
        _handle_metadata_error(e, context="[TVDB Search Error]")
        raise MetadataProviderUnavailable(f"Ungueltiges JSON: {e}", status_code=503)
    except Exception as e:
        _handle_metadata_error(e, context="[TVDB Search Error]")
        print(f"[TVDB Search Error] Unerwarteter Fehler: {e}", file=sys.stderr)
        return []

def fetch_tvdb(show_id, season, lang="deu"):
    token = get_tvdb_token()
    if not token: return {}
    result = {}
    page = 0
    is_all = (str(season).lower() == "all")
    while True:
        url = f"https://api4.thetvdb.com/v4/series/{show_id}/episodes/default/{lang}?page={page}"
        try:
            data = fetch_json_with_retry(
                lambda: urllib.request.Request(url, headers={'Authorization': f'Bearer {token}', 'User-Agent': 'Mozilla/5.0'}),
                timeout=10,
                context=f"TVDB Episoden {show_id} S{season} p{page}",
            )
            episodes = data.get('data', {}).get('episodes', [])
            if not episodes:
                break
            for ep in episodes:
                ep_season = ep.get('seasonNumber')
                if ep_season is None or int(ep_season) <= 0:
                    continue

                if is_all or str(ep_season) == str(season):
                    ep_num = str(ep.get('number'))
                    title = ep.get('name', '').replace('/', '-').replace(':', '').strip()
                    date_str = ep.get('aired', '')

                    abs_val = ep.get('absoluteNumber')
                    if is_all:
                        s_str = str(ep_season)
                        if len(s_str) < 2:
                            s_str = s_str.zfill(2)
                        e_str = str(ep_num)
                        if len(e_str) < 2:
                            e_str = e_str.zfill(2)
                        key = f"S{s_str}E{e_str}"
                        result[key] = {"title": title, "date": date_str, "absolute_number": abs_val}
                    else:
                        result[ep_num] = {"title": title, "date": date_str, "absolute_number": abs_val}
            links = data.get('links', {})
            if links.get('next') and links['next'] != links.get('self'):
                page += 1
            else:
                break
        except urllib.error.HTTPError as e:
            _handle_metadata_error(e)
            # fallback down to exception handling if not raised
        except urllib.error.URLError as e:
            _handle_metadata_error(e)
            # fallback

            print(f"[TVDB Fetch Error] Netzwerk/Timeout bei Staffel {season}: {e}", file=sys.stderr)
            break
        except json.JSONDecodeError as e:
            print(f"[TVDB Fetch Error] Ungültige JSON Antwort: {e}", file=sys.stderr)
            break
        except Exception as e:
            print(f"[TVDB Fetch Error] Unerwarteter Fehler: {e}", file=sys.stderr)
            break
    # EN-Fallback für Episoden ohne deutschen Titel
    if lang == "deu":
        missing = [k for k, v in result.items() if not v.get("title")]
        if missing:
            en_result = fetch_tvdb(show_id, season, lang="eng")
            for ep_num in missing:
                if ep_num in en_result and en_result[ep_num].get("title"):
                    result[ep_num]["title"] = en_result[ep_num]["title"]
    return result

def search_all_db(query):
    import re
    # Clean query using the new robust clean_search_query
    clean_query = clean_search_query(query)
    if not clean_query:
        clean_query = query.strip()

    errors = []

    def _do_search(q_str):
        results = []
        # 1. TMDb DE
        try:
            for r in search_tmdb_tv(q_str, "de-DE"):
                r['provider'] = 'tmdb_tv'
                results.append(r)
        except MetadataProviderUnavailable as e:
            errors.append(e)
        except Exception as e:
            errors.append(MetadataProviderUnavailable(f"TMDb DE Fehler: {e}"))

        # 2. TVDb DE
        try:
            results.extend(search_tvdb(q_str, "deu"))
        except MetadataProviderUnavailable as e:
            errors.append(e)
        except Exception as e:
            errors.append(MetadataProviderUnavailable(f"TVDb DE Fehler: {e}"))

        # 3. TVmaze
        try:
            for r in search_tvmaze(q_str):
                r['provider'] = 'tvmaze'
                results.append(r)
        except MetadataProviderUnavailable as e:
            errors.append(e)
        except Exception as e:
            errors.append(MetadataProviderUnavailable(f"TVmaze Fehler: {e}"))

        # 4. TMDb EN (Fallback)
        try:
            for r in search_tmdb_tv(q_str, "en-US"):
                r['provider'] = 'tmdb_tv_en'
                results.append(r)
        except MetadataProviderUnavailable as e:
            if not any(isinstance(err, MetadataProviderUnavailable) and str(err) == str(e) for err in errors):
                errors.append(e)
        except Exception as e:
            errors.append(MetadataProviderUnavailable(f"TMDb EN Fehler: {e}"))

        return results

    results = _do_search(clean_query)

    # Fallback für deutsche Umlaute (ae -> ä, oe -> ö, ue -> ü) da TMDB/TVDB sehr strikt suchen
    umlaut_query = clean_query
    umlaut_query = re.sub(r'ae', 'ä', umlaut_query, flags=re.IGNORECASE)
    umlaut_query = re.sub(r'oe', 'ö', umlaut_query, flags=re.IGNORECASE)
    umlaut_query = re.sub(r'ue', 'ü', umlaut_query, flags=re.IGNORECASE)
    if umlaut_query != clean_query:
        extra_results = _do_search(umlaut_query)
        seen_sigs = {f"{r['name'].split('[')[0].strip().lower()}_{r['provider']}" for r in results}
        for r in extra_results:
            sig = f"{r['name'].split('[')[0].strip().lower()}_{r['provider']}"
            if sig not in seen_sigs:
                results.append(r)

    final_results = []
    seen = set()
    for r in results:
        # Signatur für Deduplizierung: Titel + Jahr + PROVIDER
        sig = f"{r['name'].split('[')[0].strip().lower()}_{r['provider']}"
        if sig not in seen:
            seen.add(sig)
            # Anbieter im Anzeigenamen markieren
            r['name'] = f"{r['name']} [{r['provider'].upper()}]"
            final_results.append(r)

    # Sort results by match score with original query
    final_results.sort(key=lambda r: calculate_match_score(query, r['name']), reverse=True)

    if not final_results and errors:
        first_error = None
        for err in errors:
            if isinstance(err, MetadataProviderUnavailable):
                first_error = err
                break
        if not first_error:
            first_error = errors[0]
        raise first_error

    return final_results[:20]


def get_all_season_numbers(provider, show_id):
    seasons = []
    try:
        if provider in ["tmdb_tv", "tmdb_tv_en"]:
            url = f"https://api.themoviedb.org/3/tv/{show_id}?api_key={TMDB_API_KEY}"
            data = fetch_json_with_retry(
                lambda: make_tmdb_request(url),
                timeout=10,
                context=f"TMDb TV Staffeln {show_id}",
            )
            seasons = [s['season_number'] for s in data.get('seasons', []) if s.get('season_number', 0) > 0]
        elif provider == "tvdb":
            token = get_tvdb_token()
            url = f"https://api4.thetvdb.com/v4/series/{show_id}/extended"
            data = fetch_json_with_retry(
                lambda: urllib.request.Request(url, headers={'Authorization': f'Bearer {token}', 'User-Agent': 'Mozilla/5.0'}),
                timeout=10,
                context=f"TVDB Staffeln {show_id}",
            ).get('data', {})
            seasons = [s['number'] for s in data.get('seasons', []) if s.get('type', {}).get('id') == 1 and s.get('number', 0) > 0]
        elif provider == "tvmaze":
            url = f"https://api.tvmaze.com/shows/{show_id}/seasons"
            data = fetch_json_with_retry(
                lambda: urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}),
                timeout=10,
                context=f"TVmaze Staffeln {show_id}",
            )
            seasons = [s['number'] for s in data if s.get('number', 0) > 0]
    except Exception as e:
        print(f"[get_all_season_numbers Error] {e}", file=sys.stderr)
    return sorted(list(set(seasons)))

def get_show_info(provider, show_id):
    try:
        seasons = get_all_season_numbers(provider, show_id)
        if seasons:
            seasons_str = [str(s) for s in seasons]
            info_str = f"Staffeln vorhanden: {', '.join(seasons_str)}"
            if len(seasons) > 20:
                info_str = f"Staffeln vorhanden: {seasons[0]} bis {seasons[-1]}"
            return info_str
    except Exception as e:
        print(f"[Show Info Error] Staffelstruktur für '{show_id}' ({provider}) nicht abrufbar: {e}", file=sys.stderr)
    return "Keine Info zur Staffelstruktur gefunden."

def search_tvmaze(query):
    # Automatische Fallbacks für eine tolerantere Suche
    queries_to_try = [query]

    # 1. Fallback: Entferne Länderkürzel (USA, UK)
    clean_query = re.sub(r'\b(USA|UK|AU|NZ)\b', '', query, flags=re.IGNORECASE).strip()
    if clean_query != query and clean_query:
        queries_to_try.append(clean_query)

    # 2. Fallback: Leerzeichen entfernen (z.B. "Master Chef" -> "MasterChef")
    no_space_query = clean_query.replace(' ', '')
    if no_space_query != clean_query and len(no_space_query) > 3:
        queries_to_try.append(no_space_query)

    # 3. Fallback: Nur die ersten zwei Wörter nehmen
    words = clean_query.split()
    if len(words) > 2:
        queries_to_try.append(f"{words[0]} {words[1]}")

    all_results = {}
    for q in queries_to_try:
        search_url = f"https://api.tvmaze.com/search/shows?q={urllib.parse.quote(q)}"
        try:
            data = fetch_json_with_retry(
                lambda: urllib.request.Request(search_url, headers={'User-Agent': 'Mozilla/5.0'}),
                timeout=10,
                context=f"TVmaze Suche '{q}'",
            )
            for item in data:
                show = item['show']
                if show['id'] not in all_results:
                    year = show.get('premiered', '')[:4] if show.get('premiered') else '?'

                    # Land ermitteln (aus Network oder WebChannel)
                    network = show.get('network') or show.get('webChannel') or {}
                    country = network.get('country') or {}
                    country_name = country.get('name') or 'Unbekannt'

                    all_results[show['id']] = {
                        'id': show['id'],
                        'name': f"{show['name']} ({year}) [{country_name}]"
                    }
        except Exception as e:
            print(f"[TVMaze Search Error] Suchvariante '{q}' fehlgeschlagen: {e}", file=sys.stderr)
            continue

    return list(all_results.values())[:8]

def fetch_tvmaze(show_id, season):
    is_all = (str(season).lower() == "all")
    episodes_url = f"https://api.tvmaze.com/shows/{show_id}/episodes"
    try:
        episodes_data = fetch_json_with_retry(
            lambda: urllib.request.Request(episodes_url, headers={'User-Agent': 'Mozilla/5.0'}),
            timeout=10,
            context=f"TVmaze Episoden {show_id}",
        )

        result = {}
        for ep in episodes_data:
            ep_season = ep.get('season')
            if ep_season is None or int(ep_season) <= 0:
                continue

            if is_all or str(ep_season) == str(season):
                ep_num = str(ep.get('number'))
                if ep_num and ep_num != 'None':
                    title = ep.get('name', '').replace('/', '-').replace(':', '')
                    date_str = ep.get('airdate', '')
                    if is_all:
                        s_str = str(ep_season).zfill(2)
                        e_str = str(ep_num).zfill(2)
                        key = f"S{s_str}E{e_str}"
                        result[key] = {"title": title, "date": date_str}
                    else:
                        result[ep_num] = {"title": title, "date": date_str}
        return result
    except Exception as e:
        print(f"[TVMaze Fetch Error] Episoden für Show {show_id}, Staffel {season} nicht abrufbar: {e}", file=sys.stderr)
        return {}

FERNSEHSERIEN_ALLOWED_HOSTS = frozenset(("fernsehserien.de", "www.fernsehserien.de"))
_FS_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]{0,120}$")

def parse_direct_tv_url(url):
    raw = str(url or "").strip()
    if not raw or any(ord(c) < 32 or ord(c) == 127 for c in raw): return None
    try: p = urllib.parse.urlparse(raw)
    except Exception: return None
    host = (p.hostname or "").lower().rstrip(".")
    path = p.path or ""
    if p.scheme.lower() not in ("http", "https") or p.username is not None or p.password is not None or "@" in (p.netloc or "") or ".." in path or "\\" in path: return None
    if host in FERNSEHSERIEN_ALLOWED_HOSTS:
        segs = [s for s in path.split("/") if s]
        slug = segs[0].strip().lower() if segs else ""
        return {"id": slug, "name": f"{slug.replace('-', ' ').title()} (fernsehserien.de URL)", "provider": "fernsehserien", "media_type": "tv"} if _FS_SLUG_RE.fullmatch(slug) else None
    if host in ("themoviedb.org", "www.themoviedb.org"):
        m = re.match(r"^/(?:[a-z]{2}(?:-[a-z]{2})?/)?tv/(\d+)(?:-([^/]+))?(?:/|$)", path, re.I)
        if not m: return None
        lbl = urllib.parse.unquote(m.group(2)).replace("-", " ").title() if m.group(2) else f"TMDb TV #{m.group(1)}"
        return {"id": m.group(1), "name": f"{lbl} (TMDb TV URL)", "provider": "tmdb_tv", "media_type": "tv"}
    if host in ("thetvdb.com", "www.thetvdb.com"):
        m = re.match(r"^/(?:[a-z]{2}(?:-[a-z]{2})?/)?series/([a-z0-9][a-z0-9-]{0,120})(?:/|$)", path, re.I)
        if not m: return None
        ref = m.group(1).lower()
        lbl = f"TheTVDB #{ref}" if ref.isdigit() else ref.replace("-", " ").title()
        return {"id": ref, "name": f"{lbl} (TheTVDB URL)", "provider": "tvdb", "media_type": "tv"}
    return None

def get_fernsehserien_episodes(series_name_or_url, season):
    raw = str(series_name_or_url or "").strip()
    if not raw: raise ValueError("Leere Serienangabe.")
    if "://" in raw or raw.lower().startswith(("http:", "https:", "ftp:", "file:", "//")):
        parsed = parse_direct_tv_url(raw)
        slug = parsed["id"] if parsed and parsed["provider"] == "fernsehserien" else None
    else:
        if any(c in raw for c in "/\\?#@") or ".." in raw: raise ValueError(f"Ungültiger Slug: {raw}")
        slug = re.sub(r"-{2,}", "-", raw.lower().replace(" ", "-").replace(".", "").replace(":", "")).strip("-")
    if not slug or not _FS_SLUG_RE.fullmatch(slug): raise ValueError(f"Ungültige fernsehserien.de-Angabe: {raw}")
    s_str = str(season if season is not None else "1").strip()
    if s_str.lower() == "all": return {}
    if not re.fullmatch(r"\d{1,4}", s_str): raise ValueError(f"Ungültige Staffel: {s_str}")
    url = f"https://www.fernsehserien.de/{slug}/episodenguide/staffel-{s_str}"
    raw_html = b""
    for attempt in range(1, 4):
        try:
            raw_html, _ = _fetch_pinned_bytes(url, FERNSEHSERIEN_ALLOWED_HOSTS, ("https",), max_bytes=MAX_HTML_RESPONSE_BYTES, max_redirects=2, total_timeout=8.0, accept_header="text/html,*/*;q=0.8", context=f"fernsehserien.de {slug} S{s_str}")
            break
        except ValueError: raise
        except urllib.error.HTTPError as e:
            print(f"[Fernsehserien Error] '{slug}' S{s_str}: {e}", file=sys.stderr); return {}
        except Exception as e:
            if attempt >= 3:
                print(f"[Fernsehserien Error] '{slug}' S{s_str}: {e}", file=sys.stderr); return {}
            log_message(f"⚠️ [Retry] fernsehserien.de {slug} S{s_str} Versuch {attempt}/3 fehlgeschlagen ({e})")
            time.sleep(attempt)
    return {m.group(1).strip(): m.group(2).strip().replace('/', '-').replace(':', '') for m in re.finditer(r'<td class="episodenliste-episodennummer">.*?(\d+).*?</td>.*?<span itemprop="name">(.*?)</span>', raw_html.decode("utf-8", errors="replace"), re.I | re.S)}



def search_tmdb_movie(query):
    query = query.strip()
    # Direkte ID-Suche (IMDB oder TMDB)
    if query.startswith("tt"):
        url = f"https://api.themoviedb.org/3/find/{query}?api_key={TMDB_API_KEY}&external_source=imdb_id&language=de-DE"
        try:
            data = fetch_json_with_retry(lambda: make_tmdb_request(url), context="TMDb Film IMDB-ID-Suche")
            results = []
            for item in data.get('movie_results', []):
                year = item.get('release_date', '')[:4] if item.get('release_date') else '????'
                title = item.get('title', '')
                results.append({'id': item['id'], 'name': f"{title} ({year})", 'genre_ids': item.get('genre_ids', [])})
            if results: return results
        except urllib.error.HTTPError as e:
            _handle_metadata_error(e)
            # fallback down to exception handling if not raised
        except urllib.error.URLError as e:
            _handle_metadata_error(e)
            # fallback

            print(f"[TMDb Movie Error] Netzwerk/Timeout bei ID-Suche: {e}", file=sys.stderr)
        except Exception as e:
            print(f"[TMDb Movie Error] Unerwarteter Fehler bei ID-Suche: {e}", file=sys.stderr)
    elif query.isdigit() or query.startswith("tmdb:"):
        tmdb_id = query.replace("tmdb:", "")
        url = f"https://api.themoviedb.org/3/movie/{tmdb_id}?api_key={TMDB_API_KEY}&language=de-DE"
        try:
            item = fetch_json_with_retry(lambda: make_tmdb_request(url), context="TMDb Film TMDB-ID-Suche")
            year = item.get('release_date', '')[:4] if item.get('release_date') else '????'
            title = item.get('title', '')
            gids = [g.get('id') for g in item.get('genres', [])] if 'genres' in item else item.get('genre_ids', [])
            return [{'id': item['id'], 'name': f"{title} ({year})", 'genre_ids': gids}]
        except urllib.error.HTTPError as e:
            _handle_metadata_error(e)
            # fallback down to exception handling if not raised
        except urllib.error.URLError as e:
            _handle_metadata_error(e)
            # fallback

            print(f"[TMDb Movie Error] Netzwerk/Timeout bei TMDB-ID-Suche: {e}", file=sys.stderr)
        except Exception as e:
            print(f"[TMDb Movie Error] Unerwarteter Fehler bei TMDB-ID-Suche: {e}", file=sys.stderr)

    # Normale Textsuche
    clean_query = clean_search_query(query)
    executed_queries = set()

    def _do_tmdb_search(q_str, year=None):
        if not q_str or not q_str.strip():
            return []
        key = (q_str.strip().lower(), str(year or ""))
        if key in executed_queries:
            return []
        executed_queries.add(key)
        url = f"https://api.themoviedb.org/3/search/movie?api_key={TMDB_API_KEY}&query={urllib.parse.quote(q_str.strip())}&language=de-DE"
        if year:
            url += f"&year={urllib.parse.quote(str(year))}"
        try:
            data = fetch_json_with_retry(lambda: make_tmdb_request(url), context="TMDb Film Textsuche")
            results = []
            for item in data.get('results', [])[:8]:
                item_year = item.get('release_date', '')[:4] if item.get('release_date') else '????'
                title = item.get('title', '')
                results.append({
                    'id': item['id'],
                    'name': f"{title} ({item_year})",
                    'genre_ids': item.get('genre_ids', [])
                })
            return results
        except Exception as e:
            _handle_metadata_error(e, context="[TMDb Movie Error]")
            raise MetadataProviderUnavailable(f"Unerwarteter Provider-Fehler: {e}", status_code=503)

    results = _do_tmdb_search(clean_query)

    # Fallback für deutsche Umlaute (ae -> ä, oe -> ö, ue -> ü) da TMDB sehr strikt sucht
    umlaut_query = clean_query
    umlaut_query = re.sub(r'ae', 'ä', umlaut_query, flags=re.IGNORECASE)
    umlaut_query = re.sub(r'oe', 'ö', umlaut_query, flags=re.IGNORECASE)
    umlaut_query = re.sub(r'ue', 'ü', umlaut_query, flags=re.IGNORECASE)
    if umlaut_query != clean_query:
        extra_results = _do_tmdb_search(umlaut_query)
        seen_ids = {r['id'] for r in results}
        for r in extra_results:
            if r['id'] not in seen_ids:
                results.append(r)

    if not results and not re.match(r"^(?:tt\d+|tmdb:\d+|\d+)$", query, re.IGNORECASE):
        year_hint = None
        if len(re.findall(r"[A-Za-zÄÖÜäöüß]", query)) >= 2:
            m_year = re.search(r"(?<!\d)(19\d{2}|20\d{2})(?!\d)", query)
            if m_year:
                year_hint = m_year.group(1)

        fallback_source = re.sub(r"(?<!\d)(19\d{2}|20\d{2})(?!\d)", " ", umlaut_query)
        fallback_source = re.sub(r"['’`´]", "", fallback_source)
        tokens = re.findall(r"[0-9A-Za-zÄÖÜäöüß]+", fallback_source)

        STOPWORDS = {
            "ist", "is", "sind", "war", "waren", "bin", "bist", "seid", "hat", "hast", "haben", "hatte",
            "wird", "werden", "wurde", "der", "die", "das", "den", "dem", "des", "ein", "eine", "einer",
            "einem", "einen", "eines", "und", "oder", "aber", "doch", "mal", "halt", "eben", "im", "in",
            "am", "an", "auf", "aus", "bei", "beim", "mit", "von", "vom", "zu", "zum", "zur", "ins",
            "ans", "aufs", "für", "fuer", "über", "ueber", "the", "a", "an", "and", "or", "of", "to",
            "for", "with", "are", "was", "it", "its", "dont", "don", "cant", "can", "wont", "won",
            "im", "youre", "hes", "shes", "thats", "whats", "wheres",
        }
        QUESTION_WORDS = {"wo", "was", "wer", "wie", "wann", "warum", "wieso", "weshalb"}

        content_tokens = [t for t in tokens if len(t) >= 2 and t.lower() not in STOPWORDS]
        without_q = [t for t in content_tokens if t.lower() not in QUESTION_WORDS]
        if len(without_q) >= 2 or any(len(t) >= 4 for t in without_q):
            content_tokens = without_q

        cand1 = " ".join(content_tokens).strip()
        cand2 = ""
        if len(content_tokens) >= 3:
            long_indexed = [(idx, t) for idx, t in enumerate(content_tokens) if len(t) >= 3]
            if len(long_indexed) >= 2:
                top2 = sorted(long_indexed, key=lambda pair: (len(pair[1]), pair[0]), reverse=True)[:2]
                top2_ordered = [t for _, t in sorted(top2, key=lambda pair: pair[0])]
                cand2_str = " ".join(top2_ordered).strip()
                if cand2_str.lower() != cand1.lower():
                    cand2 = cand2_str

        fallback_calls = []
        for c in [cand1, cand2]:
            if not c:
                continue
            if year_hint:
                if (c.lower(), "") not in executed_queries and (c.lower(), year_hint) not in executed_queries:
                    fallback_calls.append((c, year_hint))
            else:
                if (c.lower(), "") not in executed_queries:
                    fallback_calls.append((c, None))
        if year_hint:
            for c in [cand1, cand2]:
                if not c:
                    continue
                if (c.lower(), "") not in executed_queries:
                    fallback_calls.append((c, None))

        extra_calls = 0
        for fb_q, fb_year in fallback_calls:
            if extra_calls >= 2:
                break
            key = (fb_q.strip().lower(), str(fb_year or ""))
            if key in executed_queries:
                continue
            # Wurde exakt derselbe Query ohne Jahr bereits erfolglos geprüft, bringt &year= nie mehr Treffer
            if fb_year and (fb_q.strip().lower(), "") in executed_queries:
                continue
            extra_calls += 1
            extra_results = _do_tmdb_search(fb_q, year=fb_year)
            if extra_results:
                seen_ids = {r['id'] for r in results}
                for r in extra_results:
                    if r['id'] not in seen_ids:
                        results.append(r)
                        seen_ids.add(r['id'])
                break

    return results

def search_tmdb_tv(query, lang="de-DE"):
    query = query.strip()
    # Direkte ID-Suche (IMDB oder TMDB)
    if query.startswith("tt"):
        url = f"https://api.themoviedb.org/3/find/{query}?api_key={TMDB_API_KEY}&external_source=imdb_id&language={lang}"
        try:
            data = fetch_json_with_retry(lambda: make_tmdb_request(url), context="TMDb TV IMDB-ID-Suche")
            results = []
            for item in data.get('tv_results', []):
                year = item.get('first_air_date', '')[:4] if item.get('first_air_date') else '????'
                title = item.get('name', '')
                country = item.get('origin_country', [''])[0] if item.get('origin_country') else 'Unbekannt'
                results.append({'id': item['id'], 'name': f"{title} ({year}) [{country}]", 'genre_ids': item.get('genre_ids', [])})
            if results: return results
        except urllib.error.HTTPError as e:
            _handle_metadata_error(e)
            # fallback down to exception handling if not raised
        except urllib.error.URLError as e:
            _handle_metadata_error(e)
            # fallback

            print(f"[TMDb TV Error] Netzwerk/Timeout bei ID-Suche: {e}", file=sys.stderr)
        except Exception as e:
            print(f"[TMDb TV Error] Unerwarteter Fehler bei ID-Suche: {e}", file=sys.stderr)
    elif query.isdigit() or query.startswith("tmdb:"):
        tmdb_id = query.replace("tmdb:", "")
        url = f"https://api.themoviedb.org/3/tv/{tmdb_id}?api_key={TMDB_API_KEY}&language={lang}"
        try:
            item = fetch_json_with_retry(lambda: make_tmdb_request(url), context="TMDb TV TMDB-ID-Suche")
            year = item.get('first_air_date', '')[:4] if item.get('first_air_date') else '????'
            title = item.get('name', '')
            country = item.get('origin_country', [''])[0] if item.get('origin_country') else 'Unbekannt'
            gids = [g.get('id') for g in item.get('genres', [])] if 'genres' in item else item.get('genre_ids', [])
            return [{'id': item['id'], 'name': f"{title} ({year}) [{country}]", 'genre_ids': gids}]
        except urllib.error.HTTPError as e:
            _handle_metadata_error(e)
            # fallback down to exception handling if not raised
        except urllib.error.URLError as e:
            _handle_metadata_error(e)
            # fallback

            print(f"[TMDb TV Error] Netzwerk/Timeout bei TMDB-ID-Suche: {e}", file=sys.stderr)
        except Exception as e:
            print(f"[TMDb TV Error] Unerwarteter Fehler bei TMDB-ID-Suche: {e}", file=sys.stderr)

    # Normale Textsuche
    url = f"https://api.themoviedb.org/3/search/tv?api_key={TMDB_API_KEY}&query={urllib.parse.quote(query)}&language={lang}"
    try:
        data = fetch_json_with_retry(lambda: make_tmdb_request(url), context="TMDb TV Textsuche")
        results = []
        for item in data.get('results', [])[:8]:
            year = item.get('first_air_date', '')[:4] if item.get('first_air_date') else '????'
            title = item.get('name', '')
            country = item.get('origin_country', [''])[0] if item.get('origin_country') else 'Unbekannt'
            results.append({
                'id': item['id'],
                'name': f"{title} ({year}) [{country}]",
                'genre_ids': item.get('genre_ids', [])
            })
        return results
    except urllib.error.HTTPError as e:
        _handle_metadata_error(e)
        # fallback down to exception handling if not raised
    except urllib.error.URLError as e:
        _handle_metadata_error(e)
        # fallback

        print(f"[TMDb TV Error] Netzwerk/Timeout bei Textsuche '{query}': {e}", file=sys.stderr)
        return []
    except json.JSONDecodeError as e:
        print(f"[TMDb TV Error] Ungültige JSON Antwort: {e}", file=sys.stderr)
        return []
    except Exception as e:
        print(f"[TMDb TV Error] Unerwarteter Fehler bei Textsuche: {e}", file=sys.stderr)
        return []

def fetch_tmdb_tv(show_id, season, lang="de-DE"):
    is_all = (str(season).lower() == "all")
    if is_all:
        result = {}
        provider = "tmdb_tv_en" if lang == "en-US" else "tmdb_tv"
        seasons = get_all_season_numbers(provider, show_id)
        for s_num in seasons:
            s_eps = fetch_tmdb_tv(show_id, s_num, lang)
            for ep_num, ep_data in s_eps.items():
                s_str = str(s_num).zfill(2)
                e_str = str(ep_num).zfill(2)
                key = f"S{s_str}E{e_str}"
                result[key] = ep_data
        return result

    url = f"https://api.themoviedb.org/3/tv/{show_id}/season/{season}?api_key={TMDB_API_KEY}&language={lang}"
    try:
        data = fetch_json_with_retry(
            lambda: make_tmdb_request(url),
            timeout=10,
            context=f"TMDb TV Episoden {show_id} S{season}",
        )
        result = {}
        for ep in data.get('episodes', []):
            ep_num = str(ep['episode_number'])
            title = ep.get('name', '').replace('/', '-').replace(':', '')
            date_str = ep.get('air_date', '')
            result[ep_num] = {"title": title, "date": date_str}
        return result
    except Exception as e:
        print(f"[TMDB TV Fetch Error] Episoden für Show {show_id}, Staffel {season} nicht abrufbar: {e}", file=sys.stderr)
        return {}

def match_episode(filename, json_str):
    try:
        episodes = json.loads(json_str)
        best_match = ""
        best_score = 0.0

        import re
        def get_words(text):
            # Filtere Füllwörter aus
            text = text.lower()
            text = text.replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
            words = set(re.findall(r'\w+', text))
            return {w for w in words if w not in ['der', 'die', 'das', 'in', 'im', 'teil', 'part', 'von', 'und']}

        file_words = get_words(filename)

        for ep_num, ep_data in episodes.items():
            if isinstance(ep_data, dict):
                title = ep_data.get('title', '')
                date_str = ep_data.get('date', '')
            else:
                title = str(ep_data)
                date_str = ""

            if date_str:
                parts = date_str.split('-')
                if len(parts) == 3:
                    y, m, d = parts
                    # Prüfe gängige Datumsformate im Dateinamen
                    if f"{d}.{m}.{y}" in filename or f"{d}{m}{y}" in filename or f"{y}-{m}-{d}" in filename or f"{y}{m}{d}" in filename:
                        return ep_num

            title_words = get_words(title)
            if not title_words: continue

            overlap = len(title_words.intersection(file_words))
            score = overlap / len(title_words)

            if score > best_score:
                best_score = score
                best_match = ep_num

        if best_score >= 0.5:
            return best_match
    except Exception as e:
        print(f"[Episode Match Error] Episoden-Matching für '{filename}' fehlgeschlagen: {e}", file=sys.stderr)
    return ""


def search_ofdb(query):
    clean_query = clean_search_query(query)

    def _do_ofdb_search(q_str):
        url = "https://www.ofdb.de/suchergebnis/"
        data = urllib.parse.urlencode({'QSinput': q_str}).encode('utf-8')
        try:
            html = fetch_html_with_retry(
                lambda: urllib.request.Request(url, data=data, headers={'User-Agent': 'Mozilla/5.0'}),
                timeout=10,
                context=f"OFDb Suche '{q_str}'",
            )
        except Exception as e:
            print(f"[OFDb Search Error] Suche nach '{q_str}' fehlgeschlagen: {e}", file=sys.stderr)
            return []

        results = []
        matches = re.finditer(r'<a[^>]*href=\"https://www.ofdb.de/film/(\d+),([^\"]*)\"[^>]*>.*?<span class=\"tooltipster\"[^>]*>(.*?)</span></a>.*?</td>\s*<td>(\d{4})</td>', html, re.DOTALL | re.IGNORECASE)
        for m in matches:
            ofdb_id = m.group(1)
            url_part = m.group(2)
            title_raw = m.group(3)
            title = re.sub(r'^">', '', title_raw).strip()
            year = m.group(4)
            results.append({
                "id": f"ofdb_{ofdb_id}_{url_part}",
                "title": title,
                "year": year
            })
        return results

    results = _do_ofdb_search(clean_query)

    # Fallback für deutsche Umlaute (ae -> ä, oe -> ö, ue -> ü)
    umlaut_query = clean_query
    umlaut_query = re.sub(r'ae', 'ä', umlaut_query, flags=re.IGNORECASE)
    umlaut_query = re.sub(r'oe', 'ö', umlaut_query, flags=re.IGNORECASE)
    umlaut_query = re.sub(r'ue', 'ü', umlaut_query, flags=re.IGNORECASE)
    if umlaut_query != clean_query:
        extra_results = _do_ofdb_search(umlaut_query)
        seen_ids = {r['id'] for r in results}
        for r in extra_results:
            if r['id'] not in seen_ids:
                results.append(r)

    return results

def _ofdb_film_url(ofdb_full_id):
    """Turn an internal 'ofdb_<id>_<urlpart>' or 'ofdb_<id>' id into the film page URL."""
    parts = str(ofdb_full_id).split('_', 2)
    if len(parts) == 2 and parts[0] == "ofdb" and parts[1].isdigit():
        return f"https://www.ofdb.de/film/{parts[1]},/"
    if len(parts) != 3 or parts[0] != "ofdb" or not parts[1].isdigit():
        return None
    slug = urllib.parse.quote(urllib.parse.unquote(parts[2].rstrip('/')), safe='-_.~')
    return f"https://www.ofdb.de/film/{parts[1]},{slug}/"


def _parse_ofdb_film_page(html, fallback_title=""):
    """Extract movie fields from an OFDb film page (shared by NFO write and detail fetch)."""
    from gui.core.nfo_mutation import normalize_fsk

    title_m = re.search(r'<title>OFDb - (.*?) \(\d{4}\)</title>', html)
    title = title_m.group(1) if title_m else fallback_title

    year_m = re.search(r'Erscheinungsjahr:.*?<a[^>]*>(\d{4})</a>', html, re.DOTALL)
    year = year_m.group(1) if year_m else ""

    plot_m = re.search(r'<div class=\"plot\">(.*?)</div>', html, re.DOTALL)
    if not plot_m:
        plot_m = re.search(r'<span[^>]*itemprop=[\"\']description[\"\'][^>]*>(.*?)</span>', html, re.DOTALL)
    plot = plot_m.group(1).strip() if plot_m else ""
    plot = re.sub(r'<[^>]+>', '', plot)

    actors = []
    for m in re.finditer(r'<a[^>]*href=\"https://www.ofdb.de/person/[^>]*>(.*?)</a>', html):
        actor_name = re.sub(r'<[^>]+>', '', m.group(1)).strip()
        if actor_name and actor_name not in actors:
            actors.append(actor_name)

    # "Freigabe: FSK 16" — the German certification TMDB often lacks.
    fsk = ""
    fsk_m = re.search(r'Freigabe:\s*([^<\n]{1,40})', html)
    if fsk_m:
        fsk = normalize_fsk(fsk_m.group(1).strip())

    genres = []
    for m in re.finditer(r'\"genre\">([^<]+)<', html):
        genre_name = m.group(1).strip()
        if genre_name and genre_name not in genres:
            genres.append(genre_name)

    return {"title": title, "year": year, "plot": plot, "actors": actors, "fsk": fsk, "genres": genres}


def _render_nfo_collections_xml(nfo_overrides):
    if not isinstance(nfo_overrides, dict):
        return ""
    raw_collections = nfo_overrides.get("collections")
    if not raw_collections:
        return ""
    from gui.core.nfo_mutation import render_nfo_set_xml
    return render_nfo_set_xml(raw_collections)


def generate_ofdb_nfo(ofdb_full_id, target_folder, filename_base, fallback_json=None, nfo_overrides=None):
    url = _ofdb_film_url(ofdb_full_id)
    if not url:
        log_message(f"[OFDb NFO] Ungültige OFDb-ID: {ofdb_full_id}")
        return {"nfo": False, "error": f"Ungültige OFDb-ID: {ofdb_full_id}"}

    try:
        html = fetch_html_with_retry(
            lambda: urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}),
            context="OFDb Filmseite",
        )
    except Exception as e:
        log_message(f"[OFDb NFO] Filmseite für OFDb-ID {ofdb_full_id} nicht abrufbar: {e}")
        return {"nfo": False, "error": f"OFDb-Filmseite für {ofdb_full_id} nicht abrufbar: {e}"}

    film = _parse_ofdb_film_page(html, fallback_title=filename_base)

    xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<movie>\n  <lockdata>true</lockdata>\n'
    xml += f"  <title>{escape_xml(film['title'])}</title>\n"
    xml += f"  <plot>{escape_xml(film['plot'])}</plot>\n"
    xml += f"  <year>{escape_xml(film['year'])}</year>\n"
    if film["fsk"]:
        xml += f"  <mpaa>{escape_xml(film['fsk'])}</mpaa>\n"
    for genre_name in film["genres"]:
        xml += f"  <genre>{escape_xml(genre_name)}</genre>\n"

    for a in film["actors"][:15]:
        xml += "  <actor>\n"
        xml += f"    <name>{escape_xml(a)}</name>\n"
        xml += "  </actor>\n"
    xml += _render_nfo_collections_xml(nfo_overrides)
    xml += "</movie>\n"

    nfo_path = os.path.join(target_folder, f"{filename_base}.nfo")
    try:
        with open(nfo_path, 'w', encoding='utf-8') as f:
            f.write(xml)
            log_message(f"[NFO] {nfo_path}: created (provider='ofdb')")
    except OSError as e:
        log_message(f"[OFDb NFO] Schreibfehler für {nfo_path}: {e}")
        return {"nfo": False, "error": f"OFDb-NFO Schreibfehler: {e}"}

    return {"nfo": True, "poster": False, "fanart": False, "msg": "OFDb NFO erstellt"}

def fetch_tmdb_images(media_type, tmdb_id):
    """
    media_type: 'movie' or 'tv'
    tmdb_id: the ID of the movie or show
    returns: dict containing 'poster', 'backdrop', 'logo' (all German preferred, fallback to neutral/English)
    """
    if not TMDB_API_KEY:
        return {}
    url = f"https://api.themoviedb.org/3/{media_type}/{tmdb_id}/images?api_key={TMDB_API_KEY}&include_image_language=de,en,null"
    try:
        data = fetch_json_with_retry(
            lambda: make_tmdb_request(url),
            timeout=10,
            context=f"TMDb {media_type} Bilder {tmdb_id}",
        )

        def find_best_image(items):
            if not items:
                return None
            for item in items:
                if item.get('iso_639_1') == 'de':
                    return item.get('file_path')
            for item in items:
                if not item.get('iso_639_1'):
                    return item.get('file_path')
            for item in items:
                if item.get('iso_639_1') == 'en':
                    return item.get('file_path')
            return items[0].get('file_path')

        poster_path = find_best_image(data.get('posters', []))
        backdrop_path = find_best_image(data.get('backdrops', []))
        logo_path = find_best_image(data.get('logos', []))

        res = {}
        if poster_path:
            res['poster'] = f"https://image.tmdb.org/t/p/original{poster_path}"
        if backdrop_path:
            res['backdrop'] = f"https://image.tmdb.org/t/p/original{backdrop_path}"
        if logo_path:
            res['logo'] = f"https://image.tmdb.org/t/p/original{logo_path}"
        return res
    except Exception as e:
        print(f"[TMDB Images Error] Failed to fetch images for {media_type}/{tmdb_id}: {e}")
        return {}


def fetch_tmdb_image_candidates(media_type, tmdb_id, limit_per_role=24):
    """
    Fetch candidate lists per role ('posters', 'backdrops', 'logos') from TMDb (ROADMAP #51, E5-AK1).
    Sorted by language priority (de -> neutral -> en -> other) so index 0 matches fetch_tmdb_images().
    """
    if not TMDB_API_KEY or not str(TMDB_API_KEY).strip():
        raise MetadataKeyMissing("TMDB_API_KEY ist nicht konfiguriert.")

    clean_id = str(tmdb_id or "").strip()
    if clean_id.lower().startswith("tmdb:"):
        clean_id = clean_id[5:].strip()
    if not clean_id:
        return {
            "tmdb_id": "",
            "posters": [],
            "backdrops": [],
            "logos": [],
        }

    url = (
        f"https://api.themoviedb.org/3/{media_type}/{clean_id}/images"
        f"?api_key={TMDB_API_KEY}&include_image_language=de,en,null"
    )
    try:
        data = fetch_json_with_retry(
            lambda: make_tmdb_request(url),
            timeout=10,
            context=f"TMDb {media_type} Bildkandidaten {clean_id}",
        )
    except MetadataProviderUnavailable:
        raise
    except Exception as e:
        log_message(f"⚠️ [Artwork] TMDb-Bildkandidaten für {media_type}/{clean_id} nicht abrufbar: {e}")
        _handle_metadata_error(e, context="[TMDb Artwork Error]")
        raise MetadataProviderUnavailable(
            f"TMDb-Bildkandidaten konnten nicht geladen werden: {e}",
            status_code=503,
        ) from e

    def _lang_priority(item):
        lang = item.get("iso_639_1")
        if lang == "de":
            return 0
        if not lang:
            return 1
        if lang == "en":
            return 2
        return 3

    max_items = max(0, int(limit_per_role or 24))

    def _build_role_list(raw_items, thumb_size):
        if not isinstance(raw_items, list):
            return []
        valid_items = [
            it for it in raw_items
            if isinstance(it, dict) and str(it.get("file_path") or "").strip().startswith("/")
        ]
        sorted_items = sorted(valid_items, key=_lang_priority)[:max_items]
        out = []
        for item in sorted_items:
            file_path = str(item.get("file_path")).strip()
            out.append({
                "url": f"https://image.tmdb.org/t/p/original{file_path}",
                "thumb_url": f"https://image.tmdb.org/t/p/{thumb_size}{file_path}",
                "lang": str(item.get("iso_639_1") or ""),
                "width": int(item.get("width") or 0),
                "height": int(item.get("height") or 0),
            })
        return out

    return {
        "tmdb_id": clean_id,
        "posters": _build_role_list(data.get("posters", []), "w185"),
        "backdrops": _build_role_list(data.get("backdrops", []), "w300"),
        "logos": _build_role_list(data.get("logos", []), "w185"),
    }


def resolve_movie_artwork_candidates(tmdb_id="", query="", year="", limit_per_role=24):
    """
    Resolve TMDb image candidates either directly by numeric tmdb_id or via TMDb title search (Option 2A).
    """
    if not TMDB_API_KEY or not str(TMDB_API_KEY).strip():
        raise MetadataKeyMissing("TMDB_API_KEY ist nicht konfiguriert.")

    clean_id = str(tmdb_id or "").strip()
    if clean_id.lower().startswith("tmdb:"):
        clean_id = clean_id[5:].strip()

    if clean_id.isdigit():
        cand = fetch_tmdb_image_candidates("movie", clean_id, limit_per_role=limit_per_role)
        return {
            "tmdb_id": clean_id,
            "matched_title": "",
            "matches": [],
            "posters": cand.get("posters", []),
            "backdrops": cand.get("backdrops", []),
            "logos": cand.get("logos", []),
        }

    clean_query = str(query or "").strip()
    clean_year = str(year or "").strip()
    if not clean_year:
        ym = re.search(r"\((\d{4})\)\s*$", clean_query)
        if ym:
            clean_year = ym.group(1)

    if not clean_query:
        return {
            "tmdb_id": "",
            "matched_title": "",
            "matches": [],
            "posters": [],
            "backdrops": [],
            "logos": [],
        }

    results = search_tmdb_movie(clean_query)
    if not results:
        return {
            "tmdb_id": "",
            "matched_title": "",
            "matches": [],
            "posters": [],
            "backdrops": [],
            "logos": [],
        }

    chosen = results[0]
    if clean_year and re.match(r"^\d{4}$", clean_year):
        for r in results:
            if f"({clean_year})" in str(r.get("name", "")) or str(r.get("year", "")) == clean_year:
                chosen = r
                break

    chosen_id = str(chosen.get("id", "")).strip()
    matches = [
        {"id": str(r.get("id", "")), "name": str(r.get("name", ""))}
        for r in results
        if r.get("id") is not None
    ]
    cand = fetch_tmdb_image_candidates("movie", chosen_id, limit_per_role=limit_per_role) if chosen_id else {}
    return {
        "tmdb_id": chosen_id,
        "matched_title": str(chosen.get("name", "")),
        "matches": matches,
        "posters": cand.get("posters", []),
        "backdrops": cand.get("backdrops", []),
        "logos": cand.get("logos", []),
    }


def validate_tmdb_image_url(url):
    """
    Strict SSRF guard for TMDb artwork downloads: only https://image.tmdb.org/t/p/<size>/<file>.(jpg|jpeg|png|webp).
    Returns normalized file extension ('.jpg', '.png', '.webp').
    """
    raw = str(url or "").strip()
    if not raw:
        raise ValueError("Leere TMDb-Bild-URL.")
    parsed = urllib.parse.urlparse(raw)
    if parsed.scheme != "https" or parsed.netloc != "image.tmdb.org" or parsed.username or parsed.password:
        raise ValueError(f"Nicht erlaubte Bild-URL (nur https://image.tmdb.org ist zulässig): {raw}")
    if ".." in parsed.path or "\\" in parsed.path or not parsed.path.startswith("/t/p/"):
        raise ValueError(f"Ungültiger TMDb-Bildpfad: {raw}")
    parts = [p for p in parsed.path.split("/") if p]
    if len(parts) != 4 or parts[0] != "t" or parts[1] != "p":
        raise ValueError(f"Ungültige TMDb-Pfadstruktur: {raw}")
    size_seg, filename_seg = parts[2], parts[3]
    if not re.match(r"^[A-Za-z0-9_]+$", size_seg):
        raise ValueError(f"Ungültige TMDb-Bildgröße: {size_seg}")
    _, ext = os.path.splitext(filename_seg)
    ext_lower = ext.lower()
    if ext_lower not in (".jpg", ".jpeg", ".png", ".webp"):
        raise ValueError(f"Nicht unterstützte Bild-Endung: {ext}")
    return ".jpg" if ext_lower == ".jpeg" else ext_lower


def decode_and_validate_uploaded_image(data_url, max_bytes=15 * 1024 * 1024):
    """
    Decode a Base64 data URL and verify byte size (<= 15 MB) and genuine JPEG/PNG/WebP magic bytes (Option 1A).
    Returns (raw_bytes, ext).
    """
    import base64

    raw_str = str(data_url or "").strip()
    if not raw_str:
        raise ValueError("Leere Bild-Data-URL.")
    max_str_len = int(max_bytes * 1.38) + 128
    if len(raw_str) > max_str_len:
        raise ValueError("Bilddatei überschreitet das Größenlimit von 15 MB.")
    m = re.match(r"^data:image/(?:jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=\s]+)$", raw_str, re.IGNORECASE)
    if not m:
        raise ValueError("Ungültige Data-URL: Erwartet wird data:image/(jpeg|png|webp);base64,...")
    b64_payload = re.sub(r"\s+", "", m.group(1))
    try:
        raw = base64.b64decode(b64_payload, validate=True)
    except Exception as exc:
        raise ValueError(f"Ungültige Base64-Bilddaten: {exc}") from exc
    if not raw:
        raise ValueError("Hochgeladenes Bild ist leer (0 Bytes).")
    if len(raw) > max_bytes:
        raise ValueError("Bilddatei überschreitet das Größenlimit von 15 MB.")

    if raw.startswith(b"\xff\xd8\xff"):
        return raw, ".jpg"
    if raw.startswith(b"\x89PNG\r\n\x1a\n"):
        return raw, ".png"
    if len(raw) >= 12 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP":
        return raw, ".webp"
    raise ValueError("Ungültiges Bildformat: Nur echte JPEG-, PNG- oder WebP-Dateien sind erlaubt.")


MAX_MULTI_BACKDROPS = 10
_NUMBERED_BACKDROP_RE = re.compile(r"^(fanart|backdrop)-(\d+)\.(?:jpg|jpeg|png|webp)$", re.IGNORECASE)


def _parse_artwork_override_spec(spec, role=None, _allow_multi=True):
    if spec is None or spec == "" or spec == "auto":
        return "auto", ""
    if spec == "none":
        return "none", ""
    if isinstance(spec, str):
        s = spec.strip()
        if s.lower() == "auto" or not s:
            return "auto", ""
        if s.lower() == "none":
            return "none", ""
        if s.lower().startswith("data:"):
            return "upload", s
        return "url", s
    if isinstance(spec, dict):
        mode = str(spec.get("mode") or "").strip().lower()
        if mode in ("", "auto"):
            return "auto", ""
        if mode == "none":
            return "none", ""
        if mode == "url":
            return "url", str(spec.get("url") or "").strip()
        if mode == "upload":
            return "upload", str(spec.get("data_url") or spec.get("dataUrl") or "").strip()
        if mode == "staged":
            staged_id = str(
                spec.get("id")
                or spec.get("artifact_id")
                or spec.get("candidate_id")
                or ""
            ).strip()
            if not _STAGED_ID_RE.fullmatch(staged_id):
                raise ValueError(f"Ungültige Staged-Artwork-ID: {staged_id or '(leer)'}")
            return "staged", staged_id
        if mode == "multi":
            if not _allow_multi:
                raise ValueError("Verschachtelte 'multi'-Spezifikation ist nicht erlaubt.")
            if role is not None and role != "backdrop":
                raise ValueError("Mehrfachauswahl wird nur für Hintergrundbilder (backdrop) unterstützt.")
            raw_items = spec.get("items")
            if raw_items is None:
                raw_items = []
            if not isinstance(raw_items, list):
                raise ValueError("Ungültige Artwork-Spezifikation: 'items' muss eine Liste sein.")
            if len(raw_items) == 0:
                return "none", ""
            if len(raw_items) > MAX_MULTI_BACKDROPS:
                raise ValueError(f"Maximal {MAX_MULTI_BACKDROPS} Hintergrundbilder erlaubt.")
            parsed_items = []
            for item_spec in raw_items:
                item_mode, item_payload = _parse_artwork_override_spec(item_spec, role="backdrop", _allow_multi=False)
                if item_mode not in ("url", "upload", "staged") or not item_payload:
                    raise ValueError("Jeder Eintrag in 'items' muss eine gültige 'url'-, 'upload'- oder 'staged'-Spezifikation sein.")
                parsed_items.append((item_mode, item_payload))
            return "multi", parsed_items
        raise ValueError(f"Unbekannter Artwork-Modus: {mode}")
    raise ValueError(f"Ungültige Artwork-Spezifikation: {spec}")


def _get_explicit_artwork_modes(artwork_overrides):
    if not isinstance(artwork_overrides, dict):
        return {}
    modes = {}
    role_sources = {
        "poster": artwork_overrides.get("poster"),
        "backdrop": artwork_overrides.get("backdrop") if "backdrop" in artwork_overrides else artwork_overrides.get("fanart"),
        "logo": artwork_overrides.get("logo"),
    }
    for role, raw_spec in role_sources.items():
        if raw_spec is None:
            continue
        try:
            mode, _ = _parse_artwork_override_spec(raw_spec, role=role)
        except ValueError:
            mode = "invalid"
        if mode in ("none", "url", "upload", "staged", "multi", "invalid"):
            modes[role] = mode
    return modes


def _save_single_artwork_item(item_mode, item_payload, folder_path, target_base, role, filename_base):
    tmp_part_path = None
    try:
        if item_mode == "url":
            ext = validate_tmdb_image_url(item_payload)
            target_path = os.path.join(folder_path, f"{target_base}{ext}")
            tmp_part_path = f"{target_path}.part"
            _download_with_retry(
                item_payload,
                tmp_part_path,
                timeout=15,
                attempts=3,
                context=f"Artwork {role} ({target_base}) {filename_base}",
            )
        elif item_mode == "upload":
            raw_bytes, ext = decode_and_validate_uploaded_image(item_payload)
            target_path = os.path.join(folder_path, f"{target_base}{ext}")
            tmp_part_path = f"{target_path}.part"
            with open(tmp_part_path, "wb") as f:
                f.write(raw_bytes)
        elif item_mode == "staged":
            entry = get_staged_artwork_entry(item_payload)
            if not entry:
                raise ValueError(f"Staged-Artwork nicht gefunden oder abgelaufen: {item_payload}")
            ext = entry["ext"]
            target_path = os.path.join(folder_path, f"{target_base}{ext}")
            tmp_part_path = f"{target_path}.part"
            _shutil.copyfile(entry["path"], tmp_part_path)
        else:
            raise ValueError(f"Unbekannter Artwork-Modus: {item_mode}")

        for alt_ext in (".jpg", ".jpeg", ".png", ".webp"):
            alt_path = os.path.join(folder_path, f"{target_base}{alt_ext}")
            if alt_path != target_path and os.path.exists(alt_path):
                try:
                    os.remove(alt_path)
                except OSError:
                    pass

        os.replace(tmp_part_path, target_path)
        return target_path
    except Exception:
        if tmp_part_path and os.path.exists(tmp_part_path):
            try:
                os.remove(tmp_part_path)
            except OSError:
                pass
        raise


def _cleanup_extra_numbered_backdrops(folder_path, max_extra_index, preferred_base=None):
    pref_lower = preferred_base.lower() if preferred_base else None
    try:
        entries = os.listdir(folder_path)
    except OSError:
        return
    for entry in entries:
        m = _NUMBERED_BACKDROP_RE.match(entry)
        if not m:
            continue
        prefix_lower = m.group(1).lower()
        idx_num = int(m.group(2))
        if idx_num <= 0 or idx_num > max_extra_index or (pref_lower and prefix_lower != pref_lower):
            try:
                os.remove(os.path.join(folder_path, entry))
            except OSError:
                pass


def apply_movie_artwork_overrides(folder_path, filename_base, artwork_overrides, settings=None):
    """
    Apply user-selected artwork overrides (TMDb URL, local Base64 upload, ordered backdrop multi-select,
    or explicit 'none' deselection) for 'poster', 'backdrop'/'fanart', and 'logo'
    (ROADMAP #51, E5-AK2, Option 1A, Option 3A, E5b).
    """
    if not isinstance(artwork_overrides, dict) or not artwork_overrides:
        return {}

    cfg = settings if isinstance(settings, dict) else load_settings()
    server_type = cfg.get("media_server", "emby")
    validator = artwork_validators.get_validator(server_type)
    pref_backdrop = validator.get_preferred_movie_backdrop_name(f"{filename_base}.mkv")
    backdrop_base, _ = os.path.splitext(pref_backdrop)

    role_bases = {
        "poster": "poster",
        "backdrop": backdrop_base or "fanart",
        "logo": "logo",
    }
    role_specs = {
        "poster": artwork_overrides.get("poster"),
        "backdrop": artwork_overrides.get("backdrop") if "backdrop" in artwork_overrides else artwork_overrides.get("fanart"),
        "logo": artwork_overrides.get("logo"),
    }

    results = {}
    for role in ("poster", "backdrop", "logo"):
        raw_spec = role_specs.get(role)
        if raw_spec is None:
            continue
        try:
            mode, payload = _parse_artwork_override_spec(raw_spec, role=role)
            if mode == "auto":
                continue
            if mode == "none":
                if role == "backdrop":
                    _cleanup_extra_numbered_backdrops(folder_path, 0)
                results[role] = {"ok": True, "mode": "none", "path": None, "error": None}
                continue

            role_base = role_bases[role]
            if mode == "multi":
                saved_paths = []
                errors = []
                for idx, (item_mode, item_payload) in enumerate(payload):
                    save_idx = len(saved_paths)
                    target_base = role_base if save_idx == 0 else f"{role_base}-{save_idx}"
                    try:
                        saved_path = _save_single_artwork_item(
                            item_mode,
                            item_payload,
                            folder_path,
                            target_base,
                            role,
                            filename_base,
                        )
                        saved_paths.append(saved_path)
                    except Exception as item_exc:
                        log_message(f"⚠️ [Artwork] {role} #{idx + 1} ({target_base}) konnte nicht gespeichert werden: {item_exc}")
                        errors.append(str(item_exc))

                if saved_paths:
                    _cleanup_extra_numbered_backdrops(folder_path, len(saved_paths) - 1, preferred_base=role_base)
                results[role] = {
                    "ok": len(saved_paths) > 0 and len(errors) == 0,
                    "mode": "multi",
                    "path": saved_paths[0] if saved_paths else None,
                    "paths": saved_paths,
                    "error": "; ".join(errors) if errors else None,
                }
                continue

            target_path = _save_single_artwork_item(mode, payload, folder_path, role_base, role, filename_base)
            if role == "backdrop":
                _cleanup_extra_numbered_backdrops(folder_path, 0, preferred_base=role_base)
            results[role] = {"ok": True, "mode": mode, "path": target_path, "error": None}
        except Exception as exc:
            log_message(f"⚠️ [Artwork] {role} konnte nicht gespeichert werden: {exc}")
            results[role] = {"ok": False, "mode": "error", "path": None, "error": str(exc)}

    return results


SERIES_ARTWORK_ALLOWED_HOSTS = frozenset(("image.tmdb.org", "artworks.thetvdb.com"))
_IMG_EXTS = (".jpg", ".jpeg", ".png", ".webp")

def _normalize_tvdb_image_url(u):
    s = str(u or "").strip()
    return f"https://artworks.thetvdb.com{s}" if s.startswith("/banners/") else (f"https://artworks.thetvdb.com/{s}" if s.startswith("banners/") else s)

def validate_series_artwork_image_url(url):
    raw = _normalize_tvdb_image_url(url)
    p = urllib.parse.urlparse(raw)
    if not raw or p.scheme != "https" or p.username or p.password or p.port is not None: raise ValueError(f"Ungültige URL: {raw}")
    if p.netloc == "image.tmdb.org": return validate_tmdb_image_url(raw)
    ps = [s for s in p.path.split("/") if s]
    ext = os.path.splitext(ps[-1])[1].lower() if len(ps) >= 2 else ""
    if p.netloc != "artworks.thetvdb.com" or ".." in p.path or "\\" in p.path or not p.path.startswith("/") or ext not in _IMG_EXTS or any(s in (".", "..") for s in ps): raise ValueError(f"Ungültige URL: {raw}")
    return ".jpg" if ext == ".jpeg" else ext

def _validate_series_image_bytes(raw, role="", max_bytes=MAX_REMOTE_IMAGE_BYTES):
    if not isinstance(raw, (bytes, bytearray)) or not raw or len(raw) > max_bytes: raise ValueError("Bildgröße ungültig.")
    ext = _detect_image_magic(raw)
    dims = _parse_image_dimensions(raw) if ext else None
    if not ext or not dims: raise ValueError("Bildformat ungültig.")
    w, h = dims
    if max(w, h) < MIN_ARTWORK_WIDTH or min(w, h) < (60 if role == "logo" else MIN_ARTWORK_HEIGHT) or w * h > MAX_ARTWORK_PIXELS: raise ValueError(f"Abmessungen ungültig ({w}x{h}).")
    return ext, w, h

def decode_and_validate_series_uploaded_image(data_url, role="", max_bytes=15 * 1024 * 1024):
    raw, _ = decode_and_validate_uploaded_image(data_url, max_bytes=max_bytes)
    return raw, _validate_series_image_bytes(raw, role=role, max_bytes=max_bytes)[0]

def _parse_series_artwork_override_spec(spec, role=None, _allow_multi=True):
    if (isinstance(spec, str) and spec.strip().lower() == "keep") or (isinstance(spec, dict) and str(spec.get("mode") or "").strip().lower() == "keep"): return "keep", ""
    return _parse_artwork_override_spec(spec, role=role, _allow_multi=_allow_multi)

def _get_explicit_series_artwork_modes(ovr):
    out = {}
    if not isinstance(ovr, dict): return out
    for r, raw in (("poster", ovr.get("poster")), ("backdrop", ovr.get("backdrop") if "backdrop" in ovr else ovr.get("fanart")), ("logo", ovr.get("logo"))):
        if raw is None: continue
        try: m, _ = _parse_series_artwork_override_spec(raw, role=r)
        except ValueError: m = "invalid"
        if m != "auto": out[r] = m
    return out


def _get_explicit_season_poster_modes(ovr):
    out = {}
    if not isinstance(ovr, dict):
        return out
    raw_sp = ovr.get("season_posters")
    if not isinstance(raw_sp, dict):
        return out
    for raw_k, raw_spec in raw_sp.items():
        ks = str(raw_k).strip()
        if not ks.isdigit():
            continue
        s_num = int(ks)
        if raw_spec is None:
            continue
        try:
            mode, _ = _parse_series_artwork_override_spec(raw_spec, role="season_poster", _allow_multi=False)
        except ValueError:
            mode = "invalid"
        out[s_num] = mode
    return out

def _save_series_artwork_item(mode, payload, folder, base, role, label=""):
    tmp = None
    try:
        if mode == "url":
            nu = _normalize_tvdb_image_url(payload); validate_series_artwork_image_url(nu)
            raw, hdrs = _fetch_pinned_bytes(nu, SERIES_ARTWORK_ALLOWED_HOSTS, ("https",), max_bytes=MAX_REMOTE_IMAGE_BYTES, max_redirects=2, total_timeout=10.0, accept_header="image/jpeg,image/png,image/webp;q=0.9,*/*;q=0.1", context=f"Art {role} {label}")
            ct = str((hdrs.get("Content-Type") or hdrs.get("content-type") or "") if hasattr(hdrs, "get") else "").split(";")[0].strip().lower()
            if ct in ("image/svg+xml", "text/html", "application/xhtml+xml", "image/gif"): raise ValueError(f"Content-Type: {ct}")
            ext = _validate_series_image_bytes(raw, role=role)[0]
        elif mode == "upload": raw, ext = decode_and_validate_series_uploaded_image(payload, role=role)
        elif mode == "staged":
            ent = get_staged_artwork_entry(payload)
            if not ent: raise ValueError(f"Staged fehlt: {payload}")
            with open(ent["path"], "rb") as fh: raw = fh.read(MAX_REMOTE_IMAGE_BYTES + 1)
            ext = _validate_series_image_bytes(raw, role=role)[0]
        else: raise ValueError(f"Modus: {mode}")
        dst = os.path.join(folder, f"{base}{ext}"); tmp = f"{dst}.part"
        with open(tmp, "wb") as fh: fh.write(raw)
        for ae in _IMG_EXTS:
            ap = os.path.join(folder, f"{base}{ae}")
            if ap != dst and os.path.exists(ap):
                try: os.remove(ap)
                except OSError: pass
        os.replace(tmp, dst); return dst
    except Exception:
        if tmp and os.path.exists(tmp):
            try: os.remove(tmp)
            except OSError: pass
        raise

def apply_series_artwork_overrides(folder_path, artwork_overrides, settings=None):
    if not isinstance(artwork_overrides, dict) or not artwork_overrides: return {}
    v = artwork_validators.get_validator((settings if isinstance(settings, dict) else load_settings()).get("media_server", "emby"))
    bs = {"poster": os.path.splitext(v.get_preferred_series_poster_name())[0] or "poster", "backdrop": os.path.splitext(v.get_preferred_series_backdrop_name())[0] or "fanart", "logo": os.path.splitext(v.get_preferred_series_logo_name())[0] or "logo"}
    sp = {"poster": artwork_overrides.get("poster"), "backdrop": artwork_overrides.get("backdrop") if "backdrop" in artwork_overrides else artwork_overrides.get("fanart"), "logo": artwork_overrides.get("logo")}
    res = {}
    for r in ("poster", "backdrop", "logo"):
        if sp[r] is None: continue
        try:
            m, pl = _parse_series_artwork_override_spec(sp[r], role=r)
            if m == "auto": continue
            if m in ("none", "keep"): res[r] = {"ok": True, "mode": m, "path": None, "error": None}; continue
            rb = bs[r]
            if m == "multi":
                sv, er = [], []
                for im, ip in pl:
                    try: sv.append(_save_series_artwork_item(im, ip, folder_path, rb if not sv else f"{rb}-{len(sv)}", r))
                    except Exception as ex: er.append(str(ex))
                if sv: _cleanup_extra_numbered_backdrops(folder_path, len(sv) - 1, preferred_base=rb)
                res[r] = {"ok": bool(sv) and not er, "mode": "multi", "path": sv[0] if sv else None, "paths": sv, "error": "; ".join(er) or None}
            else:
                tp = _save_series_artwork_item(m, pl, folder_path, rb, r)
                if r == "backdrop": _cleanup_extra_numbered_backdrops(folder_path, 0, preferred_base=rb)
                res[r] = {"ok": True, "mode": m, "path": tp, "error": None}
        except Exception as exc:
            log_message(f"⚠️ [Art] {r}: {exc}"); res[r] = {"ok": False, "mode": "error", "path": None, "error": str(exc)}
    return res


def _has_existing_series_artwork_role(check_dir, role, val):
    if not check_dir or os.path.islink(check_dir) or not os.path.isdir(check_dir):
        return False
    if role == "poster":
        return bool(val.find_existing_artwork_relpath(check_dir, val.get_series_poster_names()))
    if role == "backdrop":
        if val.find_existing_artwork_relpath(check_dir, val.get_series_backdrop_names()):
            return True
        try:
            for entry in sorted(os.listdir(check_dir)):
                ep = os.path.join(check_dir, entry)
                if not os.path.islink(ep) and os.path.isfile(ep) and _NUMBERED_BACKDROP_RE.match(entry):
                    return True
        except OSError:
            pass
    return False


def _is_excluded_series_sidecar_name(filename):
    stem, ext = os.path.splitext(str(filename or "").lower())
    if not stem or ext not in _IMG_EXTS or filename.startswith("."):
        return True
    if stem in ("logo", "clearlogo", "banner"):
        return True
    if stem.startswith("season"):
        return True
    if stem.endswith(("-thumb", "-logo", "-clearlogo", "-banner")):
        return True
    return False


def apply_series_auto_artwork_fallback(
    show_folder_path,
    artwork_overrides=None,
    provider="",
    fallback_video_path=None,
    sidecar_search_dirs=None,
    existing_check_dir=None,
    settings=None,
):
    """Fill missing series poster/backdrop in 'auto' mode from local sidecars, attached_pic, or video scene."""
    if not show_folder_path:
        return {}

    eff_settings = settings if isinstance(settings, dict) else load_settings()
    val = artwork_validators.get_validator(eff_settings.get("media_server", "emby") or "emby")
    ovr = artwork_overrides if isinstance(artwork_overrides, dict) else {}
    role_specs = {
        "poster": ovr.get("poster"),
        "backdrop": ovr.get("backdrop") if "backdrop" in ovr else ovr.get("fanart"),
    }

    results = {}
    missing_roles = []
    for role in ("poster", "backdrop"):
        raw_spec = role_specs.get(role)
        if raw_spec is None:
            mode = "auto"
        else:
            try:
                mode, _ = _parse_series_artwork_override_spec(raw_spec, role=role)
            except ValueError as exc:
                log_message(f"⚠️ [Serien-Artwork-Fallback] Ungültiger Override für {role}: {exc}")
                results[role] = {"ok": False, "mode": "error", "path": None, "error": str(exc)}
                continue
        if mode != "auto":
            results[role] = {"ok": True, "mode": mode, "path": None, "error": None}
            continue
        if _has_existing_series_artwork_role(show_folder_path, role, val) or (
            existing_check_dir and _has_existing_series_artwork_role(existing_check_dir, role, val)
        ):
            results[role] = {"ok": True, "mode": "keep", "path": None, "error": None}
            continue
        missing_roles.append(role)

    if not missing_roles:
        return results

    need_poster = "poster" in missing_roles
    need_backdrop = "backdrop" in missing_roles

    import tempfile as _tempfile
    from gui.core import media as _media

    def _write_validated_role(src_path, role, target_base):
        with open(src_path, "rb") as fh:
            raw_img = fh.read(MAX_REMOTE_IMAGE_BYTES + 1)
        ext = _validate_series_image_bytes(raw_img, role=role)[0]
        os.makedirs(show_folder_path, exist_ok=True)
        dst = os.path.join(show_folder_path, f"{target_base}{ext}")
        tmp = f"{dst}.part"
        try:
            with open(tmp, "wb") as out_fh:
                out_fh.write(raw_img)
            os.replace(tmp, dst)
        except Exception:
            if os.path.exists(tmp):
                try:
                    os.remove(tmp)
                except OSError:
                    pass
            raise
        return dst

    with _tempfile.TemporaryDirectory(prefix="mw_series_art_fb_") as work_dir:
        local_poster_path = None
        local_backdrop_path = None
        video_scene_path = None

        def _classify_and_store_local(jpg_path):
            nonlocal local_poster_path, local_backdrop_path
            dims = _read_image_file_dimensions(jpg_path)
            if dims is None or not _meets_min_artwork_dimensions(dims[0], dims[1]):
                return
            kind = _classify_artwork_dimensions(dims[0], dims[1])
            if kind == "poster_2x3" and not local_poster_path:
                local_poster_path = jpg_path
            elif kind == "backdrop_16x9" and not local_backdrop_path:
                local_backdrop_path = jpg_path

        # 1. Local sidecar image files from sidecar_search_dirs
        seen_dirs = set()
        preferred_stems = ("cover", "poster", "folder", "fanart", "backdrop")
        sc_counter = 0
        for raw_dir in (sidecar_search_dirs or []):
            if not raw_dir or os.path.islink(raw_dir) or not os.path.isdir(raw_dir):
                continue
            real_dir = os.path.realpath(raw_dir)
            if real_dir in seen_dirs:
                continue
            seen_dirs.add(real_dir)
            try:
                entries = os.listdir(real_dir)
            except OSError:
                continue
            prioritized = []
            for entry in entries:
                if _is_excluded_series_sidecar_name(entry):
                    continue
                ep = os.path.join(real_dir, entry)
                if os.path.islink(ep) or not os.path.isfile(ep):
                    continue
                stem_l = os.path.splitext(entry.lower())[0]
                prio = preferred_stems.index(stem_l) if stem_l in preferred_stems else len(preferred_stems)
                prioritized.append((prio, entry.lower(), ep))
            prioritized.sort(key=lambda item: (item[0], item[1]))

            for _, _, sc_path in prioritized:
                if (not need_poster or local_poster_path) and (not need_backdrop or local_backdrop_path):
                    break
                try:
                    st_size = os.path.getsize(sc_path)
                    if st_size <= 0 or st_size > _media.MAX_LOCAL_SIDECAR_BYTES:
                        continue
                    with open(sc_path, "rb") as fh:
                        raw_sc = fh.read(_media.MAX_LOCAL_SIDECAR_BYTES + 1)
                    _validate_image_bytes_for_reencode(raw_sc, max_bytes=_media.MAX_LOCAL_SIDECAR_BYTES)
                    sc_counter += 1
                    out_jpg = os.path.join(work_dir, f"sidecar_{sc_counter}.jpg")
                    if _media.reencode_artwork_to_jpeg(sc_path, out_jpg):
                        _classify_and_store_local(out_jpg)
                except Exception as exc:
                    log_message(f"ℹ️ [Serien-Artwork-Fallback] Sidecar übersprungen ({os.path.basename(sc_path)}): {exc}")

        # 2 & 3. Embedded attached_pic & video scene frame from fallback_video_path
        has_valid_video = bool(
            fallback_video_path
            and not os.path.islink(fallback_video_path)
            and os.path.isfile(fallback_video_path)
        )
        still_need_video_probe = (
            (need_poster and not local_poster_path)
            or (need_backdrop and not local_backdrop_path)
        )
        if has_valid_video and still_need_video_probe:
            abs_video = os.path.abspath(fallback_video_path)
            try:
                probe = _media.probe_video_streams_for_artwork(abs_video)
            except Exception as exc:
                log_message(f"⚠️ [Serien-Artwork-Fallback] Video-Probe fehlgeschlagen: {exc}")
                probe = None

            if isinstance(probe, dict):
                if probe.get("attached_pic_index") is not None:
                    apic_out = os.path.join(work_dir, "attached_pic.jpg")
                    try:
                        if _media.extract_attached_pic_to_jpeg(abs_video, probe["attached_pic_index"], apic_out):
                            _classify_and_store_local(apic_out)
                    except Exception as exc:
                        log_message(f"ℹ️ [Serien-Artwork-Fallback] attached_pic übersprungen: {exc}")

                need_scene = (need_backdrop and not local_backdrop_path) or (
                    need_poster and not local_poster_path and not local_backdrop_path
                )
                if need_scene and probe.get("video_stream_index") is not None:
                    try:
                        frames = _media.extract_video_scene_frames(
                            abs_video,
                            probe["video_stream_index"],
                            probe.get("duration"),
                            work_dir,
                            scene_offset=0,
                            is_bt2020=bool(probe.get("is_bt2020")),
                            video_width=probe.get("width", 0),
                            video_height=probe.get("height", 0),
                        )
                        if frames and os.path.isfile(frames[0].get("path", "")):
                            video_scene_path = frames[0]["path"]
                    except Exception as exc:
                        log_message(f"⚠️ [Serien-Artwork-Fallback] Video-Szene fehlgeschlagen: {exc}")

        if need_backdrop:
            try:
                bd_src = local_backdrop_path or video_scene_path
                bd_mode = "auto_local" if local_backdrop_path else "auto_video"
                if bd_src:
                    bd_base = os.path.splitext(val.get_preferred_series_backdrop_name())[0] or "fanart"
                    dst = _write_validated_role(bd_src, "backdrop", bd_base)
                    results["backdrop"] = {"ok": True, "mode": bd_mode, "path": dst, "error": None}
                else:
                    results["backdrop"] = {"ok": False, "mode": "auto", "path": None, "error": None}
            except Exception as exc:
                log_message(f"⚠️ [Serien-Artwork-Fallback] backdrop konnte nicht gespeichert werden: {exc}")
                results["backdrop"] = {"ok": False, "mode": "error", "path": None, "error": str(exc)}

        if need_poster:
            try:
                poster_base = os.path.splitext(val.get_preferred_series_poster_name())[0] or "poster"
                if local_poster_path:
                    dst = _write_validated_role(local_poster_path, "poster", poster_base)
                    results["poster"] = {"ok": True, "mode": "auto_local", "path": dst, "error": None}
                else:
                    src_16x9 = local_backdrop_path or video_scene_path
                    src_mode = "auto_local" if local_backdrop_path else "auto_video"
                    if src_16x9:
                        card_p = os.path.join(work_dir, "series_poster_card.jpg")
                        crop_p = os.path.join(work_dir, "series_poster_crop.jpg")
                        card_ok, crop_ok = _media.generate_dual_2x3_posters(src_16x9, card_p, crop_p)
                        chosen = (
                            card_p
                            if (card_ok and os.path.isfile(card_p))
                            else (crop_p if (crop_ok and os.path.isfile(crop_p)) else None)
                        )
                        if chosen:
                            dst = _write_validated_role(chosen, "poster", poster_base)
                            results["poster"] = {"ok": True, "mode": src_mode, "path": dst, "error": None}
                        else:
                            results["poster"] = {"ok": False, "mode": "auto", "path": None, "error": None}
                    else:
                        results["poster"] = {"ok": False, "mode": "auto", "path": None, "error": None}
            except Exception as exc:
                log_message(f"⚠️ [Serien-Artwork-Fallback] poster konnte nicht gespeichert werden: {exc}")
                results["poster"] = {"ok": False, "mode": "error", "path": None, "error": str(exc)}

    return results

def fetch_tmdb_season_poster_candidates(tmdb_id, season_num, limit=24):
    """Fetch season-specific 2:3 poster candidates from TMDb (/3/tv/{id}/season/{s}/images)."""
    if not TMDB_API_KEY or not str(TMDB_API_KEY).strip():
        return []
    clean_id = str(tmdb_id or "").strip()
    if clean_id.lower().startswith("tmdb:"):
        clean_id = clean_id[5:].strip()
    if not clean_id.isdigit():
        return []
    try:
        s_num = int(season_num)
    except (ValueError, TypeError):
        return []
    if s_num < 0:
        return []
    url = (
        f"https://api.themoviedb.org/3/tv/{clean_id}/season/{s_num}/images"
        f"?api_key={TMDB_API_KEY}&include_image_language=de,null,en"
    )
    try:
        data = fetch_json_with_retry(
            lambda: make_tmdb_request(url),
            timeout=10,
            context=f"TMDb Season Poster {clean_id} S{s_num}",
        )
    except Exception as exc:
        log_message(f"⚠️ [Artwork] TMDb-Staffelposter für tv/{clean_id}/season/{s_num} nicht abrufbar: {exc}")
        return []

    def _lang_prio(item):
        lang = item.get("iso_639_1")
        if lang == "de":
            return 0
        if not lang:
            return 1
        if lang == "en":
            return 2
        return 3

    max_items = max(0, int(limit or 24))
    raw_posters = data.get("posters") if isinstance(data, dict) else []
    if not isinstance(raw_posters, list):
        return []
    valid = [
        it for it in raw_posters
        if isinstance(it, dict) and str(it.get("file_path") or "").strip().startswith("/")
    ]
    out, seen = [], set()
    for item in sorted(valid, key=_lang_prio):
        if len(out) >= max_items:
            break
        fp = str(item.get("file_path")).strip()
        full_url = f"https://image.tmdb.org/t/p/original{fp}"
        try:
            validate_series_artwork_image_url(full_url)
        except ValueError:
            continue
        if full_url in seen:
            continue
        seen.add(full_url)
        out.append({
            "url": full_url,
            "thumb_url": f"https://image.tmdb.org/t/p/w185{fp}",
            "lang": str(item.get("iso_639_1") or ""),
            "width": int(item.get("width") or 0),
            "height": int(item.get("height") or 0),
            "source": "tmdb",
            "season": s_num,
        })
    return out


def fetch_tvdb_image_candidates(show_id, limit_per_role=24, season_num=None):
    cid = str(show_id or "").strip()
    if not cid:
        return {"tvdb_id": "", "posters": [], "backdrops": [], "logos": [], "season_posters": []}
    tok = get_tvdb_token()
    try:
        data_obj = fetch_json_with_retry(
            lambda: urllib.request.Request(
                f"https://api4.thetvdb.com/v4/series/{cid}/extended",
                headers={"Authorization": f"Bearer {tok}", "User-Agent": "Mozilla/5.0"},
            ),
            timeout=10,
            context=f"TVDB Art {cid}",
        ).get("data") or {}
        arts = data_obj.get("artworks") or []
        seasons_meta = data_obj.get("seasons") or []
    except MetadataProviderUnavailable:
        raise
    except Exception as exc:
        _handle_metadata_error(exc, context="[TVDB Art]")
        raise MetadataProviderUnavailable(f"TVDB-Art: {exc}", status_code=503) from exc
    lim, rk = max(0, int(limit_per_role or 24)), lambda a: ({"deu": 0, "": 1, "eng": 2}.get(str(a.get("language") or "").lower(), 3), -float(a.get("score") or 0))

    def _bld(tp, extra_filter=None, season_tag=None):
        out, seen = [], set()
        for it in sorted(
            (a for a in arts if isinstance(a, dict) and a.get("type") == tp and a.get("image") and (extra_filter is None or extra_filter(a))),
            key=rk,
        ):
            if len(out) >= lim:
                break
            fu = _normalize_tvdb_image_url(it.get("image"))
            try:
                validate_series_artwork_image_url(fu)
            except ValueError:
                continue
            if fu in seen:
                continue
            seen.add(fu)
            tu = _normalize_tvdb_image_url(it.get("thumbnail") or fu)
            try:
                validate_series_artwork_image_url(tu)
            except ValueError:
                tu = fu
            entry = {
                "url": fu,
                "thumb_url": tu,
                "lang": str(it.get("language") or ""),
                "width": int(it.get("width") or 0),
                "height": int(it.get("height") or 0),
                "source": "tvdb",
            }
            if season_tag is not None:
                entry["season"] = season_tag
            out.append(entry)
        return out

    sp_list = []
    if season_num is not None:
        try:
            target_s = int(season_num)
        except (ValueError, TypeError):
            target_s = None
        if target_s is not None and target_s >= 0:
            target_season_ids = set()
            for s_obj in seasons_meta:
                if not isinstance(s_obj, dict):
                    continue
                s_id = s_obj.get("id")
                s_no = s_obj.get("number")
                if s_id is not None and s_no is not None and str(s_no).isdigit() and int(s_no) == target_s:
                    target_season_ids.add(str(s_id))

            def _matches_season(art):
                a_sid = art.get("seasonId")
                if a_sid is not None and str(a_sid) in target_season_ids:
                    return True
                a_snum = art.get("seasonNumber")
                if a_snum is not None and str(a_snum).isdigit() and int(a_snum) == target_s:
                    return True
                return False

            sp_list = _bld(7, extra_filter=_matches_season, season_tag=target_s)

    return {"tvdb_id": cid, "posters": _bld(2), "backdrops": _bld(3), "logos": _bld(23), "season_posters": sp_list}


def _cleanup_competing_season_posters(show_folder_path, season_num, keep_path, validator):
    """Remove competing season poster files for the exact same season_num without touching other seasons."""
    if not show_folder_path or not os.path.isdir(show_folder_path):
        return
    keep_real = os.path.realpath(keep_path) if keep_path else ""
    checked_dirs = {}
    for expected in validator.get_season_poster_names(int(season_num)):
        if "/" in expected:
            sub_dir, sub_name = expected.split("/", 1)
            target_dir = os.path.join(show_folder_path, sub_dir)
        else:
            sub_name = expected
            target_dir = show_folder_path
        if not os.path.isdir(target_dir) or os.path.islink(target_dir):
            continue
        if target_dir not in checked_dirs:
            try:
                checked_dirs[target_dir] = sorted(os.listdir(target_dir))
            except OSError:
                checked_dirs[target_dir] = []
        for entry in checked_dirs[target_dir]:
            cand = os.path.join(target_dir, entry)
            if os.path.islink(cand) or not os.path.isfile(cand):
                continue
            if validator.matches_artwork_name(entry, sub_name):
                if keep_real and os.path.realpath(cand) == keep_real:
                    continue
                try:
                    os.remove(cand)
                except OSError:
                    pass


def apply_season_poster_overrides(
    show_folder_path,
    artwork_overrides=None,
    mapped_seasons=None,
    provider="",
    show_id="",
    fallback_videos_by_season=None,
    existing_check_dir=None,
    settings=None,
):
    """Write or protect media-server-specific season posters (Emby, Jellyfin, Plex; skipped for 'none')."""
    eff_settings = settings if isinstance(settings, dict) else load_settings()
    val = artwork_validators.get_validator(eff_settings.get("media_server", "emby") or "emby")
    if not val.supports_season_posters:
        return {}
    if not show_folder_path:
        return {}
    os.makedirs(show_folder_path, exist_ok=True)

    raw_sp_map = (
        artwork_overrides.get("season_posters")
        if isinstance(artwork_overrides, dict) and isinstance(artwork_overrides.get("season_posters"), dict)
        else {}
    )
    seasons_set = set()
    for s in (mapped_seasons or []):
        if str(s).strip().isdigit():
            seasons_set.add(int(str(s).strip()))
    for k in raw_sp_map.keys():
        if str(k).strip().isdigit():
            seasons_set.add(int(str(k).strip()))
    if not seasons_set:
        return {}

    fb_map = fallback_videos_by_season if isinstance(fallback_videos_by_season, dict) else {}
    pv = str(provider or "").strip().lower()
    sid = str(show_id or "").strip()
    results = {}

    for s_num in sorted(seasons_set):
        s_key = str(s_num)
        raw_spec = raw_sp_map.get(s_key) if s_key in raw_sp_map else raw_sp_map.get(s_num)
        try:
            mode, payload = _parse_series_artwork_override_spec(raw_spec, role="season_poster", _allow_multi=False)
        except ValueError as exc:
            log_message(f"⚠️ [Staffel-Poster] Ungültiger Override S{s_num:02d}: {exc}")
            results[s_key] = {"ok": False, "mode": "error", "path": None, "error": str(exc)}
            continue

        if mode in ("keep", "none"):
            results[s_key] = {"ok": True, "mode": mode, "path": None, "error": None}
            continue

        relpath = val.resolve_season_poster_relpath(show_folder_path, s_num)
        rel_dir, pref_file = os.path.split(relpath)
        base_stem = os.path.splitext(pref_file)[0]
        target_dir = os.path.join(show_folder_path, rel_dir) if rel_dir else show_folder_path

        try:
            if mode in ("url", "staged", "upload"):
                os.makedirs(target_dir, exist_ok=True)
                saved = _save_series_artwork_item(mode, payload, target_dir, base_stem, role="poster", label=f"S{s_num:02d}")
                _cleanup_competing_season_posters(show_folder_path, s_num, saved, val)
                results[s_key] = {
                    "ok": True,
                    "mode": mode,
                    "path": saved,
                    "relpath": os.path.relpath(saved, show_folder_path).replace("\\", "/"),
                    "error": None,
                }
                continue

            # mode == "auto": never overwrite an existing season poster in outbox or NAS
            exp_names = val.get_season_poster_names(s_num)
            if val.find_existing_artwork_relpath(show_folder_path, exp_names):
                results[s_key] = {"ok": True, "mode": "keep", "path": None, "error": None}
                continue
            if existing_check_dir and val.find_existing_artwork_relpath(existing_check_dir, exp_names):
                results[s_key] = {"ok": True, "mode": "keep", "path": None, "error": None}
                continue

            online_url = None
            if pv in ("tmdb_tv", "tmdb_tv_en") and sid.isdigit():
                cands = fetch_tmdb_season_poster_candidates(sid, s_num, limit=1)
                if cands:
                    online_url = cands[0].get("url")
            elif pv == "tvdb" and sid:
                try:
                    tvdb_c = fetch_tvdb_image_candidates(sid, limit_per_role=1, season_num=s_num)
                    sp_cands = tvdb_c.get("season_posters") or []
                    if sp_cands:
                        online_url = sp_cands[0].get("url")
                except Exception as exc:
                    log_message(f"⚠️ [Staffel-Poster] TVDB-Abruf S{s_num:02d} fehlgeschlagen: {exc}")

            if online_url:
                os.makedirs(target_dir, exist_ok=True)
                saved = _save_series_artwork_item("url", online_url, target_dir, base_stem, role="poster", label=f"S{s_num:02d}")
                _cleanup_competing_season_posters(show_folder_path, s_num, saved, val)
                results[s_key] = {
                    "ok": True,
                    "mode": "auto_online",
                    "path": saved,
                    "relpath": os.path.relpath(saved, show_folder_path).replace("\\", "/"),
                    "error": None,
                }
                continue

            video_src = fb_map.get(s_num) or fb_map.get(s_key)
            if video_src and os.path.isfile(video_src) and not os.path.islink(video_src):
                import tempfile as _tempfile
                from gui.core import media as _media
                pr = _media.probe_video_streams_for_artwork(video_src)
                if pr and pr.get("video_stream_index") is not None:
                    with _tempfile.TemporaryDirectory(prefix="mw_sp_auto_") as wd:
                        frames = _media.extract_video_scene_frames(
                            video_src,
                            pr["video_stream_index"],
                            pr.get("duration"),
                            wd,
                            scene_offset=0,
                            is_bt2020=bool(pr.get("is_bt2020")),
                            video_width=pr.get("width", 0),
                            video_height=pr.get("height", 0),
                        )
                        if frames:
                            card_p = os.path.join(wd, "sp_card.jpg")
                            crop_p = os.path.join(wd, "sp_crop.jpg")
                            card_ok, crop_ok = _media.generate_dual_2x3_posters(frames[0]["path"], card_p, crop_p)
                            chosen = card_p if card_ok and os.path.isfile(card_p) else (crop_p if crop_ok and os.path.isfile(crop_p) else None)
                            if chosen:
                                with open(chosen, "rb") as fh:
                                    raw_img = fh.read(MAX_REMOTE_IMAGE_BYTES + 1)
                                ext = _validate_series_image_bytes(raw_img, role="poster")[0]
                                os.makedirs(target_dir, exist_ok=True)
                                dst = os.path.join(target_dir, f"{base_stem}{ext}")
                                tmp = f"{dst}.part"
                                try:
                                    with open(tmp, "wb") as out_fh:
                                        out_fh.write(raw_img)
                                    os.replace(tmp, dst)
                                except Exception:
                                    if os.path.exists(tmp):
                                        try:
                                            os.remove(tmp)
                                        except OSError:
                                            pass
                                    raise
                                _cleanup_competing_season_posters(show_folder_path, s_num, dst, val)
                                results[s_key] = {
                                    "ok": True,
                                    "mode": "auto_video",
                                    "path": dst,
                                    "relpath": os.path.relpath(dst, show_folder_path).replace("\\", "/"),
                                    "error": None,
                                }
                                continue

            results[s_key] = {"ok": False, "mode": "auto", "path": None, "error": None}
        except Exception as exc:
            log_message(f"⚠️ [Staffel-Poster] S{s_num:02d}: {exc}")
            results[s_key] = {"ok": False, "mode": "error", "path": None, "error": str(exc)}

    return results


def resolve_series_artwork_candidates(provider="", show_id="", tmdb_id="", tvdb_id="", query="", year="", project="", files=None, source_mode="", scene_offset=0, limit_per_role=24, season=None, settings=None):
    from gui.core.helpers import validate_group_files
    eff_settings = settings if isinstance(settings, dict) else load_settings()
    val = artwork_validators.get_validator(eff_settings.get("media_server", "emby") or "emby")
    supports_sp = bool(val.supports_season_posters)
    season_int = None
    if season is not None and str(season).strip() != "":
        try:
            season_int = int(season)
        except (ValueError, TypeError) as exc:
            raise ValueError("Ungültiger season-Parameter.") from exc
        if season_int < 0:
            raise ValueError("Ungültiger season-Parameter.")

    pv, sid, ct = str(provider or "").strip().lower(), str(show_id or "").strip(), str(tmdb_id or "").strip()
    if ct.lower().startswith("tmdb:"): ct = ct[5:].strip()
    if not ct and pv in ("tmdb_tv", "tmdb_tv_en") and sid.isdigit(): ct = sid
    cv = str(tvdb_id or "").strip() or (sid if pv == "tvdb" and sid else "")
    res = {
        "tmdb_id": ct,
        "tvdb_id": cv,
        "matched_title": "",
        "matches": [],
        "media_server": val.server_name,
        "supports_season_posters": supports_sp,
        "posters": [],
        "backdrops": [],
        "logos": [],
        "season_posters": [],
    }
    seen = {"posters": set(), "backdrops": set(), "logos": set(), "season_posters": set()}

    def _mg(src):
        for k in seen:
            for it in (src.get(k) or []):
                u = it.get("url") or it.get("staged_id") or ""
                if u and u not in seen[k]:
                    seen[k].add(u)
                    res[k].append(it)

    if ct.isdigit():
        _mg(fetch_tmdb_image_candidates("tv", ct, limit_per_role=limit_per_role))
        if supports_sp and season_int is not None:
            _mg({"season_posters": fetch_tmdb_season_poster_candidates(ct, season_int, limit=limit_per_role)})
    if cv:
        _mg(fetch_tvdb_image_candidates(cv, limit_per_role=limit_per_role, season_num=(season_int if supports_sp else None)))
    ep = str(project or "").strip()
    if not ep and files is not None:
        vf = validate_group_files(str(eff_settings.get("inbox_dir") or "").strip(), files)
        if vf: ep = vf[0]
    if (source_mode in ("doku", "local") or pv in ("mediathek", "manual", "tvmaze", "fernsehserien", "local_info") or (not res["posters"] and not res["backdrops"] and ep)) and (ep or sid.startswith(("mediathek_item:", "url_mediathek:"))):
        dr = resolve_doku_artwork_candidates(movie_id=sid if sid.startswith(("mediathek_item:", "url_mediathek:")) else "", project=ep, provider=pv, query=query, year=year, scene_offset=scene_offset, settings=eff_settings)
        _mg(dr)
        if supports_sp and not res["season_posters"] and dr.get("posters"):
            fb_sp = [
                {**it, **({"season": season_int} if season_int is not None else {})}
                for it in (dr.get("posters") or [])
                if isinstance(it, dict)
            ]
            _mg({"season_posters": fb_sp})
        res.update({k: dr[k] for k in ("source_mode", "source_label", "has_video_scenes", "scene_offset", "recommended_backdrop_count") if k in dr})
    return res

def fetch_episode_online_stills(provider, show_id, seasons=None):
    pv, sid, st = str(provider or "").strip().lower(), str(show_id or "").strip(), {}
    if not sid or pv not in ("tmdb_tv", "tmdb_tv_en", "tvdb"): return st
    if pv in ("tmdb_tv", "tmdb_tv_en") and sid.isdigit():
        lg = "en-US" if pv == "tmdb_tv_en" else "de-DE"
        for sn in sorted({int(s) for s in (seasons or []) if str(s).isdigit()}):
            try: d = fetch_json_with_retry(lambda s=sn: make_tmdb_request(f"https://api.themoviedb.org/3/tv/{sid}/season/{s}?api_key={TMDB_API_KEY}&language={lg}"), timeout=10, context=f"TMDb Stills {sid} S{sn}")
            except Exception: continue
            for ep in (d.get("episodes") or []):
                sp = str(ep.get("still_path") or "").strip()
                if ep.get("episode_number") is not None and sp.startswith("/"):
                    fu = f"https://image.tmdb.org/t/p/original{sp}"
                    try: validate_series_artwork_image_url(fu); st[(sn, int(ep["episode_number"]))] = {"url": fu, "thumb_url": f"https://image.tmdb.org/t/p/w300{sp}"}
                    except (ValueError, TypeError): pass
    elif pv == "tvdb":
        try:
            tok, pg = get_tvdb_token(), 0
            while pg < 10:
                d = fetch_json_with_retry(lambda p=pg: urllib.request.Request(f"https://api4.thetvdb.com/v4/series/{sid}/episodes/default/deu?page={p}", headers={"Authorization": f"Bearer {tok}", "User-Agent": "Mozilla/5.0"}), timeout=10, context=f"TVDB Stills {sid} p{pg}")
                bs = (d.get("data") or {}).get("episodes") or []
                if not bs: break
                for ep in bs:
                    img = _normalize_tvdb_image_url(ep.get("image") or "")
                    if ep.get("seasonNumber") is not None and ep.get("number") is not None and img:
                        try: validate_series_artwork_image_url(img); st[(int(ep["seasonNumber"]), int(ep["number"]))] = {"url": img, "thumb_url": img}
                        except (ValueError, TypeError): pass
                lnk = d.get("links") or {}
                if lnk.get("next") and lnk["next"] != lnk.get("self"): pg += 1
                else: break
        except Exception: pass
    return st


def generate_movie_nfo(
    tmdb_id,
    folder_path,
    filename_base,
    fallback_json=None,
    nfo_overrides=None,
    overwrite=False,
    artwork_overrides=None,
    provider=None,
):

    import os
    nfo_path = os.path.join(folder_path, f"{filename_base}.nfo")

    settings = load_settings()
    server_type = settings.get("media_server", "emby")
    validator = artwork_validators.get_validator(server_type)

    poster_filename = validator.get_preferred_movie_poster_name(f"{filename_base}.mkv")
    fanart_filename = validator.get_preferred_movie_backdrop_name(f"{filename_base}.mkv")
    logo_filename = validator.get_preferred_movie_logo_name(f"{filename_base}.mkv")
    banner_filename = validator.get_preferred_movie_banner_name(f"{filename_base}.mkv")

    poster_path = os.path.join(folder_path, poster_filename)
    fanart_path = os.path.join(folder_path, fanart_filename)
    logo_path = os.path.join(folder_path, logo_filename)
    banner_path = os.path.join(folder_path, banner_filename)

    def has_movie_poster():
        for ext in (".jpg", ".png", ".webp"):
            if os.path.exists(os.path.join(folder_path, f"poster{ext}")): return True
            if os.path.exists(os.path.join(folder_path, f"folder{ext}")): return True
            if os.path.exists(os.path.join(folder_path, f"cover{ext}")): return True
            if os.path.exists(os.path.join(folder_path, f"{filename_base}-poster{ext}")): return True
        return False

    def has_movie_fanart():
        for ext in (".jpg", ".png", ".webp"):
            if os.path.exists(os.path.join(folder_path, f"fanart{ext}")): return True
            if os.path.exists(os.path.join(folder_path, f"backdrop{ext}")): return True
            if os.path.exists(os.path.join(folder_path, f"background{ext}")): return True
            if os.path.exists(os.path.join(folder_path, f"{filename_base}-fanart{ext}")): return True
            if os.path.exists(os.path.join(folder_path, f"{filename_base}-backdrop{ext}")): return True
        return False

    explicit_art_modes = _get_explicit_artwork_modes(artwork_overrides)
    needs_nfo = overwrite or not os.path.exists(nfo_path)
    if not needs_nfo and not overwrite:
        log_message(f"[NFO] {nfo_path}: skipped (already exists)")
    needs_poster = (not has_movie_poster()) and ("poster" not in explicit_art_modes)
    needs_fanart = (not has_movie_fanart()) and ("backdrop" not in explicit_art_modes)
    needs_logo = (
        validator.supports_logos
        and ("logo" not in explicit_art_modes)
        and not any(
            os.path.exists(os.path.join(folder_path, f"logo{ext}"))
            or os.path.exists(os.path.join(folder_path, f"clearlogo{ext}"))
            or os.path.exists(os.path.join(folder_path, f"{filename_base}-logo{ext}"))
            for ext in (".jpg", ".png", ".webp")
        )
    )
    needs_banner = validator.supports_banners and not any(os.path.exists(os.path.join(folder_path, f"banner{ext}")) or os.path.exists(os.path.join(folder_path, f"{filename_base}-banner{ext}")) for ext in (".jpg", ".png", ".webp"))

    def _write_local_movie_nfo(provider_label, base_fields, unique_id_type=None, unique_id_val="", msg=""):
        if needs_nfo:
            from gui.core.nfo_mutation import normalize_fsk
            title = str(base_fields.get("title") or filename_base).strip()
            plot = str(base_fields.get("plot") or "").strip()
            year = str(base_fields.get("year") or "").strip()
            premiered = str(base_fields.get("release_date") or "").strip()
            studio = str(base_fields.get("studio") or base_fields.get("channel") or "").strip()
            raw_g = base_fields.get("genres")
            genres = [str(g).strip() for g in raw_g if str(g).strip()] if isinstance(raw_g, (list, tuple)) else []
            fsk = normalize_fsk(base_fields.get("fsk") or "") if base_fields.get("fsk") else ""

            if isinstance(nfo_overrides, dict):
                if "title" in nfo_overrides: title = str(nfo_overrides.get("title") or "").strip()
                if "plot" in nfo_overrides: plot = str(nfo_overrides.get("plot") or "").strip()
                if "year" in nfo_overrides: year = str(nfo_overrides.get("year") or "").strip()
                if "fsk" in nfo_overrides: fsk = normalize_fsk(nfo_overrides.get("fsk") or "")
                if "studio" in nfo_overrides: studio = str(nfo_overrides.get("studio") or "").strip()
                if "genres" in nfo_overrides:
                    ov_g = nfo_overrides.get("genres")
                    if isinstance(ov_g, (list, tuple)):
                        genres = [str(g).strip() for g in ov_g if str(g).strip()]
                    elif isinstance(ov_g, str):
                        genres = [g.strip() for g in ov_g.split(",") if g.strip()]
                    else:
                        genres = []

            lines = [
                '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
                '<movie>',
                '  <lockdata>true</lockdata>',
                f'  <title>{escape_xml(title)}</title>',
            ]
            if plot: lines.append(f'  <plot>{escape_xml(plot)}</plot>')
            if year: lines.append(f'  <year>{escape_xml(year)}</year>')
            if premiered: lines.append(f'  <premiered>{escape_xml(premiered)}</premiered>')
            if fsk: lines.append(f'  <mpaa>{escape_xml(fsk)}</mpaa>')
            if studio: lines.append(f'  <studio>{escape_xml(studio)}</studio>')
            for genre_name in genres:
                lines.append(f'  <genre>{escape_xml(genre_name)}</genre>')
            if unique_id_type and unique_id_val:
                lines.append(f'  <uniqueid type="{escape_xml(unique_id_type)}" default="true">{escape_xml(unique_id_val)}</uniqueid>')
            lines.append(f'  <mw_provider>{escape_xml(provider_label)}</mw_provider>')
            collections_xml = _render_nfo_collections_xml(nfo_overrides)
            if collections_xml:
                lines.append(collections_xml.rstrip('\n'))
            lines.append('</movie>')
            with open(nfo_path, 'w', encoding='utf-8') as f:
                f.write('\n'.join(lines) + '\n')
                log_message(f"[NFO] {nfo_path}: created (provider='{provider_label}')")
        art_res = apply_movie_artwork_overrides(folder_path, filename_base, artwork_overrides, settings=settings) if artwork_overrides else {}
        return {
            "nfo": needs_nfo,
            "poster": bool(art_res.get("poster", {}).get("path")),
            "fanart": bool(art_res.get("backdrop", {}).get("path")),
            "logo": bool(art_res.get("logo", {}).get("path")),
            "msg": msg,
        }

    is_mediathek_movie = provider == "mediathek" or (
        isinstance(tmdb_id, str) and (tmdb_id.startswith("mediathek_item:") or tmdb_id.startswith("url_mediathek:"))
    )
    if is_mediathek_movie:
        base = {"title": filename_base, "genres": ["Dokumentarfilm"]}
        if needs_nfo:
            if isinstance(tmdb_id, str) and tmdb_id.startswith("mediathek_item:"):
                resolved_item, _ = _resolve_mediathek_item(tmdb_id)
                if resolved_item:
                    base.update(resolved_item)
                    if not base.get("genres"):
                        base["genres"] = ["Dokumentarfilm"]
                else:
                    fb = _fallback_info_from_mediathek_id(tmdb_id)
                    base.update({k: v for k, v in fb.items() if v})
                    if fb.get("release_date"):
                        base["year"] = fb["release_date"][:4]
            elif isinstance(tmdb_id, str) and tmdb_id.startswith("url_mediathek:"):
                base["title"] = tmdb_id.split("url_mediathek:", 1)[1].strip() or filename_base
            elif tmdb_id:
                base["title"] = str(tmdb_id).strip() or filename_base
        return _write_local_movie_nfo(
            "mediathek", base, unique_id_type="mediathek", unique_id_val=str(tmdb_id or "").strip(), msg="Mediathek Film NFO erstellt"
        )

    if provider in ("manual", "local_info") or tmdb_id in ("manual", "local_info") or (isinstance(tmdb_id, str) and tmdb_id.startswith("{")):
        eff_manual_provider = "local_info" if (provider == "local_info" or tmdb_id == "local_info") else "manual"
        meta = {"title": filename_base, "year": "", "plot": ""}
        if isinstance(tmdb_id, dict):
            meta = tmdb_id
        elif isinstance(tmdb_id, str) and tmdb_id.startswith("{"):
            try:
                meta = json.loads(tmdb_id)
            except Exception as e:
                print(f"[Movie NFO Error] Manuelle Metadaten unlesbar, nutze Fallback '{filename_base}': {e}", file=sys.stderr)
        return _write_local_movie_nfo(eff_manual_provider, meta, msg="Manuelle Film NFO erstellt")

    if (
        provider in ("ytdlp", "youtube", "ytdlp_movie")
        or tmdb_id in ("ytdlp", "youtube", "ytdlp_movie")
        or (isinstance(tmdb_id, str) and (tmdb_id.startswith("http://") or tmdb_id.startswith("https://")))
    ):
        eff_provider = (
            provider
            if provider in ("ytdlp", "youtube", "ytdlp_movie")
            else (tmdb_id if tmdb_id in ("ytdlp", "youtube", "ytdlp_movie") else "ytdlp")
        )
        if needs_nfo:
            title = filename_base
            plot = ""
            year = ""
            if nfo_overrides:
                if nfo_overrides.get("title"): title = nfo_overrides["title"]
                if nfo_overrides.get("plot"): plot = nfo_overrides["plot"]
                if nfo_overrides.get("year"): year = nfo_overrides["year"]

            xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            xml += '<movie>\n  <lockdata>true</lockdata>\n'
            xml += f"  <title>{escape_xml(title)}</title>\n"
            if plot:
                xml += f"  <plot>{escape_xml(plot)}</plot>\n"
            if year:
                xml += f"  <year>{escape_xml(year)}</year>\n"
            xml += f"  <mw_provider>{escape_xml(eff_provider)}</mw_provider>\n"
            xml += _render_nfo_collections_xml(nfo_overrides)
            xml += '</movie>\n'
            with open(nfo_path, 'w', encoding='utf-8') as f:
                f.write(xml)
                log_message(f"[NFO] {nfo_path}: created (provider='{eff_provider}')")

        art_res = apply_movie_artwork_overrides(folder_path, filename_base, artwork_overrides, settings=settings) if artwork_overrides else {}
        return {
            "nfo": needs_nfo,
            "poster": bool(art_res.get("poster", {}).get("path")),
            "fanart": bool(art_res.get("backdrop", {}).get("path")),
            "logo": bool(art_res.get("logo", {}).get("path")),
            "msg": "Lokale Film NFO erstellt",
        }

    if not (needs_nfo or needs_poster or needs_fanart) and not explicit_art_modes:
        return {"nfo": False, "poster": False, "fanart": False, "logo": False, "msg": "existiert"}

    data = {}
    if needs_nfo or needs_poster or needs_fanart:
        url = f"https://api.themoviedb.org/3/movie/{tmdb_id}?api_key={TMDB_API_KEY}&language=de-DE&append_to_response=credits,release_dates"
        try:
            data = fetch_json_with_retry(
                lambda: make_tmdb_request(url),
                timeout=10,
                context=f"TMDb Film NFO {tmdb_id}",
            )
        except Exception as e:
            return {"error": str(e)}

    if needs_nfo:
        yt_data = {}
        if fallback_json and os.path.exists(fallback_json):
            try:
                with open(fallback_json, 'r', encoding='utf-8') as f:
                    yt_data = json.load(f)
            except Exception as e: print(f"Warning: Ignored exception {e}")

        fsk = ""
        for r in data.get('release_dates', {}).get('results', []):
            if r.get('iso_3166_1') == 'DE':
                for rd in r.get('release_dates', []):
                    if rd.get('certification'):
                        fsk = rd.get('certification')
                        break
                break

        year = data.get('release_date', '')[:4] if data.get('release_date') else ''
        if not year and yt_data.get('upload_date'):
            year = yt_data.get('upload_date')[:4]

        plot = data.get('overview', '')

        studio = yt_data.get('uploader', '')
        title = data.get('title', '')

        if nfo_overrides:
            if nfo_overrides.get("title"): title = nfo_overrides["title"]
            if nfo_overrides.get("plot"): plot = nfo_overrides["plot"]
            if nfo_overrides.get("year"): year = nfo_overrides["year"]

        xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        xml += '<movie>\n  <lockdata>true</lockdata>\n'
        xml += f"  <title>{escape_xml(title)}</title>\n"
        xml += f"  <originaltitle>{escape_xml(data.get('original_title', ''))}</originaltitle>\n"
        xml += f"  <plot>{escape_xml(plot)}</plot>\n"
        if fsk:
            xml += f"  <mpaa>FSK {fsk}</mpaa>\n"
        for pc in data.get('production_companies', []):
            if pc.get('name'):
                xml += f"  <studio>{escape_xml(pc.get('name'))}</studio>\n"
        xml += f"  <year>{escape_xml(year)}</year>\n"
        if data.get('release_date'):
            xml += f"  <premiered>{escape_xml(data.get('release_date', ''))}</premiered>\n"
        xml += f"  <rating>{data.get('vote_average', 0)}</rating>\n"
        if studio:
            xml += f"  <studio>{escape_xml(studio)}</studio>\n"
        xml += f"  <tmdbid>{tmdb_id}</tmdbid>\n"

        for g in data.get('genres', []):
            xml += f"  <genre>{escape_xml(g.get('name', ''))}</genre>\n"

        for c in data.get('credits', {}).get('cast', [])[:15]:
            xml += "  <actor>\n"
            xml += f"    <name>{escape_xml(c.get('name', ''))}</name>\n"
            xml += f"    <role>{escape_xml(c.get('character', ''))}</role>\n"
            if c.get('profile_path'):
                xml += f"    <thumb>https://image.tmdb.org/t/p/w500{c.get('profile_path')}</thumb>\n"
            xml += "  </actor>\n"

        xml += _render_nfo_collections_xml(nfo_overrides)
        xml += '</movie>\n'

        with open(nfo_path, 'w', encoding='utf-8') as f:
            f.write(xml)
            log_message(f"[NFO] {nfo_path}: created (provider='tmdb')")

    # Download images using TMDB Images API for German-localized/higher-quality art
    if (needs_poster or needs_fanart or needs_logo) and str(tmdb_id).isdigit():
        images = fetch_tmdb_images("movie", tmdb_id)

        if needs_poster and images.get('poster'):
            try:
                ext = get_ext_from_url(images['poster'], ".jpg")
                p_path = os.path.join(folder_path, f"poster{ext}")
                _download_with_timeout(images['poster'], p_path)
                needs_poster = False
            except Exception:
                pass

        if needs_fanart and images.get('backdrop'):
            try:
                ext = get_ext_from_url(images['backdrop'], ".jpg")
                pref_name = validator.get_preferred_movie_backdrop_name(f"{filename_base}.mkv")
                pref_base, _ = os.path.splitext(pref_name)
                f_path = os.path.join(folder_path, f"{pref_base}{ext}")
                _download_with_timeout(images['backdrop'], f_path)
                needs_fanart = False
            except Exception:
                pass

        if needs_logo and images.get('logo'):
            try:
                ext = get_ext_from_url(images['logo'], ".png")
                l_path = os.path.join(folder_path, f"logo{ext}")
                _download_with_timeout(images['logo'], l_path)
                needs_logo = False
            except Exception:
                pass

    # Fallback to main API response if images endpoint didn't provide URLs or for missing items
    if needs_poster and data.get('poster_path'):
        try:
            p_url = f"https://image.tmdb.org/t/p/original{data['poster_path']}"
            ext = get_ext_from_url(p_url, ".jpg")
            p_path = os.path.join(folder_path, f"poster{ext}")
            _download_with_timeout(p_url, p_path)
            needs_poster = False
        except Exception as e:
            print(f"[Artwork Error] Fallback-Poster-Download für Film '{filename_base}' fehlgeschlagen: {e}", file=sys.stderr)

    if needs_fanart and data.get('backdrop_path'):
        try:
            b_url = f"https://image.tmdb.org/t/p/original{data['backdrop_path']}"
            ext = get_ext_from_url(b_url, ".jpg")
            pref_name = validator.get_preferred_movie_backdrop_name(f"{filename_base}.mkv")
            pref_base, _ = os.path.splitext(pref_name)
            f_path = os.path.join(folder_path, f"{pref_base}{ext}")
            _download_with_timeout(b_url, f_path)
            needs_fanart = False
        except Exception as e:
            print(f"[Artwork Error] Fallback-Fanart-Download für Film '{filename_base}' fehlgeschlagen: {e}", file=sys.stderr)

    art_res = (
        apply_movie_artwork_overrides(folder_path, filename_base, artwork_overrides, settings=settings)
        if artwork_overrides
        else {}
    )
    poster_done = (
        bool(art_res.get("poster", {}).get("path"))
        if "poster" in explicit_art_modes
        else (not needs_poster)
    )
    fanart_done = (
        bool(art_res.get("backdrop", {}).get("path"))
        if "backdrop" in explicit_art_modes
        else (not needs_fanart)
    )
    logo_done = (
        bool(art_res.get("logo", {}).get("path"))
        if "logo" in explicit_art_modes
        else (not needs_logo)
    )

    return {"nfo": needs_nfo, "poster": poster_done, "fanart": fanart_done, "logo": logo_done, "banner": not needs_banner}

def _dedup_kw(items):
    out, seen = [], set()
    for it in (items if isinstance(items, (list, tuple)) else ()):
        if (v := str((it.get("name") if isinstance(it, dict) else (it if isinstance(it, str) else "")) or "").strip()) and v.casefold() not in seen:
            seen.add(v.casefold()); out.append(v)
    return out


def _tmdb_extra_fields(data, *, is_tv=False, fallback_en=False):
    if not isinstance(data, dict):
        return {"keywords": [], "plot_en": "", "title_en": ""}
    raw_kw = data.get("keywords")
    p, f = ("results", "keywords") if is_tv else ("keywords", "results")
    kws = _dedup_kw(raw_kw.get(p) if isinstance(raw_kw.get(p), list) else raw_kw.get(f)) if isinstance(raw_kw, dict) else _dedup_kw(raw_kw)
    tk, orig = ("name", str(data.get("original_name") or "").strip()) if is_tv else ("title", str(data.get("original_title") or "").strip())
    t_en = p_en = ""
    entries = (data.get("translations") or {}).get("translations") if isinstance(data.get("translations"), dict) else None
    for e in sorted((x for x in (entries if isinstance(entries, list) else ()) if isinstance(x, dict) and str(x.get("iso_639_1") or "").lower() == "en"), key=lambda x: str(x.get("iso_3166_1") or "").upper() != "US"):
        td = e.get("data") if isinstance(e.get("data"), dict) else {}
        p_en, t_en = p_en or str(td.get("overview") or "").strip(), t_en or str(td.get(tk) or "").strip()
    t_en = orig if (str(data.get("original_language") or "").lower() == "en" and orig) else (t_en or orig)
    if fallback_en:
        t_en, p_en = t_en or str(data.get(tk) or ""), p_en or str(data.get("overview") or "")
    return {"keywords": kws, "plot_en": p_en, "title_en": t_en}


def _ensure_kw(fn):
    import functools
    @functools.wraps(fn)
    def _w(*args, **kwargs):
        res = fn(*args, **kwargs)
        if isinstance(res, dict): res.setdefault("keywords", [])
        return res
    return _w


def fetch_tmdb_item_keywords(tmdb_id, media_type="movie"):
    if not re.fullmatch(r"\d{1,12}", cid := str(tmdb_id or "").strip()):
        raise ValueError("Ungültige TMDb-ID (1–12 Ziffern erwartet).")
    if not TMDB_API_KEY:
        raise MetadataKeyMissing("TMDb API-Key nicht konfiguriert.")
    is_tv = str(media_type or "").strip().lower() in ("tv", "tvshow")
    url = f"https://api.themoviedb.org/3/{'tv' if is_tv else 'movie'}/{cid}/keywords?api_key={TMDB_API_KEY}"
    return _tmdb_extra_fields({"keywords": fetch_json_with_retry(lambda: make_tmdb_request(url), context="TMDb Schlagwörter")}, is_tv=is_tv)["keywords"]


def search_tmdb_keywords(query, limit=15):
    from gui.core.collection_matcher import bridge_keyword_query_to_en, sanitize_secret_text
    if not (cq := str(query or "").strip()):
        return []
    cap, (cat_tags, probes) = max(1, min(int(limit or 15), 30)), bridge_keyword_query_to_en(cq)
    out = _dedup_kw(cat_tags)
    if TMDB_API_KEY:
        for pr in probes[:2]:
            if len(out) >= cap: break
            try:
                u = f"https://api.themoviedb.org/3/search/keyword?api_key={TMDB_API_KEY}&query={urllib.parse.quote(pr)}"
                d = fetch_json_with_retry(lambda url=u: make_tmdb_request(url), context="TMDb Keyword-Suche")
                out = _dedup_kw(out + (d.get("results") or [] if isinstance(d, dict) else []))
            except Exception as exc:
                log_message(f"⚠️ [Sammlungen] TMDb-Keyword-Suche fehlgeschlagen ('{pr}'): {sanitize_secret_text(str(exc))}")
    return out[:cap]


KEYWORD_PREVIEW_CACHE_MAX = 128
KEYWORD_PREVIEW_CACHE_TTL_S = 3600.0
_keyword_preview_cache: OrderedDict[str, tuple[float, dict]] = OrderedDict()
_keyword_preview_cache_lock = threading.Lock()


def _clear_keyword_preview_cache() -> None:
    """Clear the process-local TTL cache for TMDb keyword preview movies."""
    with _keyword_preview_cache_lock:
        _keyword_preview_cache.clear()


def _keyword_preview_cache_get(canon: str):
    now = time.monotonic()
    with _keyword_preview_cache_lock:
        entry = _keyword_preview_cache.get(canon)
        if entry is None:
            return None
        ts, payload = entry
        if now - ts > KEYWORD_PREVIEW_CACHE_TTL_S:
            _keyword_preview_cache.pop(canon, None)
            return None
        _keyword_preview_cache.move_to_end(canon)
        return payload


def _keyword_preview_cache_put(canon: str, payload: dict) -> None:
    now = time.monotonic()
    with _keyword_preview_cache_lock:
        _keyword_preview_cache[canon] = (now, payload)
        _keyword_preview_cache.move_to_end(canon)
        while len(_keyword_preview_cache) > KEYWORD_PREVIEW_CACHE_MAX:
            _keyword_preview_cache.popitem(last=False)


def _slice_keyword_preview_payload(payload: dict, cap: int, display_tag: str) -> dict:
    movies = [dict(m) for m in (payload.get("movies") or [])[:cap]]
    return {
        "tag": display_tag or payload.get("tag", ""),
        "keyword_id": payload.get("keyword_id"),
        "found": bool(movies) if payload.get("keyword_id") is not None else False,
        "reason": payload.get("reason", "no_movies"),
        "movies": movies,
    }


def fetch_tmdb_keyword_preview_movies(tag: str, limit: int = 6) -> dict:
    """Resolve an exact TMDb keyword by casefold match and fetch up to 8 popular DE movies (ROADMAP #119 E1-AK3)."""
    from gui.core.collection_matcher import canonicalize_tag, normalize_display_tag
    from gui.core.collections import _NAME_CONTROL_RE

    cleaned_tag = normalize_display_tag(tag)
    canon = canonicalize_tag(cleaned_tag)
    try:
        cap = 6 if (limit is None or limit == "") else max(1, min(int(limit), 8))
    except (ValueError, TypeError):
        cap = 6
    if not canon:
        return {"tag": "", "keyword_id": None, "found": False, "reason": "empty", "movies": []}

    cached = _keyword_preview_cache_get(canon)
    if cached is not None:
        return _slice_keyword_preview_payload(cached, cap, cleaned_tag)

    if not TMDB_API_KEY:
        raise MetadataKeyMissing("TMDb API-Key nicht konfiguriert.")

    search_url = f"https://api.themoviedb.org/3/search/keyword?api_key={TMDB_API_KEY}&query={urllib.parse.quote(cleaned_tag)}"
    search_data = fetch_json_with_retry(lambda: make_tmdb_request(search_url), context="TMDb Keyword-Lookup")
    search_results = search_data.get("results") if isinstance(search_data, dict) else None
    if not isinstance(search_results, list):
        raise MetadataProviderUnavailable("Ungültige TMDb-Antwort beim Keyword-Lookup (results-Liste erwartet).")

    exact_ids = []
    for cand in search_results:
        if not isinstance(cand, dict):
            continue
        raw_id = cand.get("id")
        if isinstance(raw_id, bool) or not isinstance(raw_id, int) or raw_id <= 0:
            continue
        cand_name = cand.get("name")
        if isinstance(cand_name, str) and canonicalize_tag(cand_name) == canon:
            exact_ids.append(raw_id)

    if not exact_ids:
        payload = {"tag": cleaned_tag, "keyword_id": None, "found": False, "reason": "no_exact_match", "movies": []}
        _keyword_preview_cache_put(canon, payload)
        return _slice_keyword_preview_payload(payload, cap, cleaned_tag)

    exact_id = min(exact_ids)
    discover_url = (
        f"https://api.themoviedb.org/3/discover/movie?api_key={TMDB_API_KEY}"
        f"&with_keywords={exact_id}&sort_by=popularity.desc&include_adult=false&language=de-DE"
    )
    discover_data = fetch_json_with_retry(lambda: make_tmdb_request(discover_url), context="TMDb Keyword-Beispiel-Filme")
    discover_results = discover_data.get("results") if isinstance(discover_data, dict) else None
    if not isinstance(discover_results, list):
        raise MetadataProviderUnavailable("Ungültige TMDb-Antwort beim Beispiel-Film-Abruf (results-Liste erwartet).")

    movies = []
    seen_movie_ids = set()
    for item in discover_results:
        if len(movies) >= 8:
            break
        if not isinstance(item, dict):
            continue
        mid = item.get("id")
        if isinstance(mid, bool) or not isinstance(mid, int) or mid <= 0 or mid in seen_movie_ids:
            continue
        raw_title = item.get("title")
        raw_orig = item.get("original_title")
        title = (
            raw_title.strip()
            if isinstance(raw_title, str) and raw_title.strip()
            else (raw_orig.strip() if isinstance(raw_orig, str) else "")
        )
        if not title or _NAME_CONTROL_RE.search(title):
            continue
        rd = str(item.get("release_date") or "").strip()
        year = rd[:4] if re.match(r"^\d{4}", rd) else ""
        seen_movie_ids.add(mid)
        movies.append({"id": mid, "title": title, "year": year})

    payload = {
        "tag": cleaned_tag,
        "keyword_id": exact_id,
        "found": bool(movies),
        "reason": "ok" if movies else "no_movies",
        "movies": movies,
    }
    _keyword_preview_cache_put(canon, payload)
    return _slice_keyword_preview_payload(payload, cap, cleaned_tag)


@_ensure_kw
def fetch_show_nfo_data(provider, show_id):
    from gui.core.nfo_mutation import normalize_fsk

    if provider == "manual":
        try:
            meta = json.loads(show_id) if isinstance(show_id, str) else show_id
        except Exception as e:
            print(f"[Show NFO Error] Manuelle Serien-Metadaten unlesbar, nutze Fallback: {e}", file=sys.stderr)
            meta = {"title": show_id or "Manuelle Serie", "plot": "", "year": ""}
        return {
            "title": meta.get("title", "Manuelle Serie"),
            "plot": meta.get("plot", ""),
            "year": meta.get("year", ""),
            "fsk": normalize_fsk(meta.get("fsk", "")).replace("FSK ", ""),
            "genres": meta.get("genres", []),
        }
    elif provider == "mediathek":
        return {
            "title": show_id or "",
            "plot": "",
            "year": "",
            "fsk": "",
            "genres": [],
        }
    elif provider in ("ytdlp", "youtube", "ytdlp_movie"):
        if isinstance(show_id, str) and show_id.strip().startswith("{"):
            try:
                meta = json.loads(show_id)
                return {
                    "title": meta.get("title", ""),
                    "plot": meta.get("plot", ""),
                    "year": meta.get("year", ""),
                    "fsk": normalize_fsk(meta.get("fsk", "")).replace("FSK ", ""),
                    "genres": meta.get("genres", []),
                }
            except Exception:
                pass
        return {"title": "", "plot": "", "year": "", "fsk": "", "genres": []}
    elif provider == "tvdb":
        try:
            token = get_tvdb_token()
            url = f"https://api4.thetvdb.com/v4/series/{show_id}/extended?meta=translations"
            data = fetch_json_with_retry(
                lambda: urllib.request.Request(url, headers={'Authorization': f'Bearer {token}', 'User-Agent': 'Mozilla/5.0'}),
                context="TVDB Serien-Details",
            ).get('data', {})
            title = data.get('name', '')
            plot = data.get('overview', '')
            trans = data.get('translations', {})
            if isinstance(trans, dict):
                for t in trans.get('nameTranslations', []):
                    if t.get('language') == 'deu':
                        title = t.get('name', title)
                        break
                for t in trans.get('overviewTranslations', []):
                    if t.get('language') == 'deu':
                        plot = t.get('overview', plot)
                        break
            year = data.get('firstAired', '')[:4] if data.get('firstAired') else ''
            fsk = ""
            for rating in data.get("contentRatings", []):
                if rating.get("country") == "deu":
                    fsk = normalize_fsk(rating.get("name", "")).replace("FSK ", "")
                    break
            genres = [genre.get("name", "") for genre in (data.get("genres") or []) if genre.get("name")]
            tr = trans if isinstance(trans, dict) else {}
            is_eng = str(data.get("originalLanguage") or "").lower() == "eng"
            t_en = str(data.get("name") or "") if is_eng else next((str(t["name"]) for t in (tr.get("nameTranslations") or []) if isinstance(t, dict) and t.get("language") == "eng" and t.get("name")), "")
            p_en = str(data.get("overview") or "") if is_eng else next((str(t["overview"]) for t in (tr.get("overviewTranslations") or []) if isinstance(t, dict) and t.get("language") == "eng" and t.get("overview")), "")
            return {"title": title, "plot": plot, "year": year, "fsk": fsk, "genres": genres, "keywords": _dedup_kw(data.get("tags")), "plot_en": p_en, "title_en": t_en}
        except Exception as e:
            log_message(f"⚠️ [NFO Agent] TVDB-Serien-Details für '{show_id}' nicht abrufbar: {e}")
            return {
                "title": "", "plot": "", "year": "", "fsk": "", "genres": [],
                "error": f"TVDB-Metadaten konnten nicht geladen werden: {e}",
            }
    elif provider in ["tmdb_tv", "tmdb_tv_en"]:
        try:
            lang = "en-US" if provider == "tmdb_tv_en" else "de-DE"
            url = f"https://api.themoviedb.org/3/tv/{show_id}?api_key={TMDB_API_KEY}&language={lang}&append_to_response=content_ratings,keywords,translations"
            data = fetch_json_with_retry(lambda: make_tmdb_request(url), context="TMDb Serien-Details")
            title = data.get('name', '')
            plot = data.get('overview', '')
            year = data.get('first_air_date', '')[:4] if data.get('first_air_date') else ''
            fsk = ""
            for rating in ((data.get("content_ratings") or {}).get("results") or []):
                if rating.get("iso_3166_1") == "DE":
                    fsk = normalize_fsk(rating.get("rating", "")).replace("FSK ", "")
                    break
            genres = [genre.get("name", "") for genre in (data.get("genres") or []) if genre.get("name")]
            return {"title": title, "plot": plot, "year": year, "fsk": fsk, "genres": genres, **_tmdb_extra_fields(data, is_tv=True, fallback_en=(provider == "tmdb_tv_en"))}
        except Exception as e:
            log_message(f"⚠️ [NFO Agent] TMDb-Serien-Details für '{show_id}' nicht abrufbar: {e}")
            return {
                "title": "", "plot": "", "year": "", "fsk": "", "genres": [],
                "error": f"TMDB-Serienmetadaten konnten nicht geladen werden: {e}",
            }
    elif provider == "tvmaze":
        try:
            d = fetch_json_with_retry(lambda: urllib.request.Request(f"https://api.tvmaze.com/shows/{show_id}", headers={"User-Agent": "Mozilla/5.0"}), timeout=10, context=f"TVmaze Show {show_id}")
            return {"title": str(d.get("name") or "").strip(), "plot": _html.unescape(re.sub(r"<[^>]+>", "", str(d.get("summary") or ""))).strip(), "year": str(d.get("premiered") or "")[:4], "fsk": "", "genres": [str(g).strip() for g in (d.get("genres") or []) if str(g).strip()]}
        except Exception as e:
            return {"title": "", "plot": "", "year": "", "fsk": "", "genres": [], "error": f"TVmaze nicht ladbar: {e}"}
    elif provider == "fernsehserien":
        rs = str(show_id or "").strip()
        pr = parse_direct_tv_url(rs) if "://" in rs else None
        sl = pr["id"] if pr and pr["provider"] == "fernsehserien" else rs.strip("/").lower()
        return {"title": sl.replace("-", " ").title() if sl else rs, "plot": "", "year": "", "fsk": "", "genres": []}
    return {"title": "", "plot": "", "year": "", "fsk": "", "genres": []}

@_ensure_kw
def fetch_movie_nfo_data(provider, movie_id):
    from gui.core.nfo_mutation import normalize_fsk

    if (
        provider in ("manual", "local_info")
        or movie_id in ("manual", "local_info")
        or (isinstance(movie_id, str) and movie_id.startswith("{"))
    ):
        if isinstance(movie_id, dict):
            meta = movie_id
        elif isinstance(movie_id, str) and movie_id.startswith("{"):
            try:
                meta = json.loads(movie_id)
            except Exception as e:
                print(f"[Movie NFO Error] Manuelle Film-Metadaten unlesbar, nutze Fallback: {e}", file=sys.stderr)
                meta = {"title": "Manueller Film", "year": "", "plot": ""}
        else:
            meta = {"title": "", "year": "", "plot": ""}
        return {
            "title": meta.get("title", ""),
            "plot": meta.get("plot", ""),
            "year": meta.get("year", ""),
            "fsk": normalize_fsk(meta.get("fsk", "")).replace("FSK ", ""),
            "genres": meta.get("genres", []),
        }
    elif (
        provider == "mediathek"
        or (
            isinstance(movie_id, str)
            and (movie_id.startswith("mediathek_item:") or movie_id.startswith("url_mediathek:"))
        )
    ):
        if isinstance(movie_id, str) and movie_id.startswith("mediathek_item:"):
            item, err_msg = _resolve_mediathek_item(movie_id)
            if not item:
                return {
                    "title": "",
                    "plot": "",
                    "year": "",
                    "fsk": "",
                    "genres": [],
                    "channel": "",
                    "duration_seconds": None,
                    "error": err_msg or f"Mediathek-Eintrag konnte nicht geladen werden: {movie_id}",
                }
            genres = list(item.get("genres") or ["Dokumentarfilm"])
            return {
                "title": item.get("title", ""),
                "plot": item.get("plot", ""),
                "year": item.get("year", ""),
                "release_date": item.get("release_date", ""),
                "fsk": "",
                "genres": genres,
                "channel": item.get("channel", ""),
                "duration_seconds": item.get("duration_seconds"),
                **({"showcase_prefix": str(item["showcase_prefix"]).strip()} if item.get("showcase_prefix") else {}),
            }

        topic = str(movie_id or "")
        if topic.startswith("url_mediathek:"):
            topic = topic.split("url_mediathek:", 1)[1].strip()
        if topic:
            matches = search_mediathek_items(topic)
            if matches:
                first_id = matches[0]["id"]
                resolved_item, _ = _resolve_mediathek_item(first_id)
                if resolved_item:
                    return {
                        "title": resolved_item.get("title", topic),
                        "plot": resolved_item.get("plot", ""),
                        "year": resolved_item.get("year", ""),
                        "release_date": resolved_item.get("release_date", ""),
                        "fsk": "",
                        "genres": list(resolved_item.get("genres") or ["Dokumentarfilm"]),
                        "channel": resolved_item.get("channel", ""),
                        "duration_seconds": resolved_item.get("duration_seconds"),
                        **({"showcase_prefix": str(resolved_item["showcase_prefix"]).strip()} if resolved_item.get("showcase_prefix") else {}),
                    }
        return {
            "title": topic,
            "plot": "",
            "year": "",
            "fsk": "",
            "genres": ["Dokumentarfilm"],
            "channel": "",
            "duration_seconds": None,
        }
    elif provider in ("ytdlp", "youtube", "ytdlp_movie") or (
        isinstance(movie_id, str) and (movie_id.startswith("http://") or movie_id.startswith("https://"))
    ):
        return {"title": "", "plot": "", "year": "", "fsk": "", "genres": []}
    elif provider == "ofdb" or (isinstance(movie_id, str) and movie_id.startswith("ofdb_")):
        url = _ofdb_film_url(movie_id)
        if not url:
            return {
                "title": "", "plot": "", "year": "", "fsk": "", "genres": [],
                "error": f"Ungültige OFDb-ID: {movie_id}",
            }
        try:
            html = fetch_html_with_retry(
                lambda: urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}),
                context="OFDb Film-Details",
            )
            film = _parse_ofdb_film_page(html)
            return {
                "title": film["title"],
                "plot": film["plot"],
                "year": film["year"],
                "fsk": film["fsk"].replace("FSK ", ""),
                "genres": film["genres"],
            }
        except Exception as e:
            log_message(f"⚠️ [NFO Agent] OFDb-Film-Details für '{movie_id}' nicht abrufbar: {e}")
            return {
                "title": "", "plot": "", "year": "", "fsk": "", "genres": [],
                "error": f"OFDb-Filmmetadaten konnten nicht geladen werden: {e}",
            }
    else: # TMDB
        try:
            url = f"https://api.themoviedb.org/3/movie/{movie_id}?api_key={TMDB_API_KEY}&language=de-DE&append_to_response=release_dates,keywords,translations"
            data = fetch_json_with_retry(lambda: make_tmdb_request(url), context="TMDb Film-Details")
            title = data.get('title', '')
            plot = data.get('overview', '')
            year = data.get('release_date', '')[:4] if data.get('release_date') else ''
            fsk = ""
            for country in ((data.get("release_dates") or {}).get("results") or []):
                if country.get("iso_3166_1") == "DE":
                    for release in country.get("release_dates", []):
                        fsk = normalize_fsk(release.get("certification", "")).replace("FSK ", "")
                        if fsk:
                            break
                if fsk:
                    break
            genres = [genre.get("name", "") for genre in (data.get("genres") or []) if genre.get("name")]
            result = {"title": title, "plot": plot, "year": year, "fsk": fsk, "genres": genres, **_tmdb_extra_fields(data, is_tv=False)}
            btc = data.get("belongs_to_collection")
            if isinstance(btc, dict):
                col_id = btc.get("id")
                col_name = str(btc.get("name") or "").strip()
                if col_id is not None and not isinstance(col_id, bool) and str(col_id).strip().isdigit() and col_name:
                    result["tmdb_collection"] = {"id": str(col_id).strip(), "name": col_name}
            return result
        except Exception as e:
            log_message(f"⚠️ [NFO Agent] TMDb-Film-Details für '{movie_id}' nicht abrufbar: {e}")
            return {
                "title": "", "plot": "", "year": "", "fsk": "", "genres": [],
                "error": f"TMDB-Filmmetadaten konnten nicht geladen werden: {e}",
            }


def fetch_movie_comparison_data(providers_spec):
    """Fetch unmerged movie metadata per provider in parallel (ROADMAP #55, E4-AK1/E4-AK2)."""
    from concurrent.futures import ThreadPoolExecutor

    if isinstance(providers_spec, str):
        try:
            providers_spec = json.loads(providers_spec)
        except Exception:
            providers_spec = []

    normalized_specs = []
    seen_providers = set()

    def _add_spec(raw_prov, raw_movie_id):
        prov = str(raw_prov or "").strip().lower()
        if prov == "tmdb_movie":
            prov = "tmdb"
        movie_id = str(raw_movie_id if raw_movie_id is not None else "").strip()
        if not prov or not movie_id or prov in seen_providers:
            return
        seen_providers.add(prov)
        normalized_specs.append((prov, movie_id))

    if isinstance(providers_spec, dict):
        if "provider" in providers_spec and ("movie_id" in providers_spec or "id" in providers_spec):
            _add_spec(
                providers_spec.get("provider"),
                providers_spec.get("movie_id") if providers_spec.get("movie_id") is not None else providers_spec.get("id"),
            )
        else:
            for k, v in providers_spec.items():
                if isinstance(v, dict):
                    _add_spec(k, v.get("movie_id") if v.get("movie_id") is not None else v.get("id"))
                else:
                    _add_spec(k, v)
    elif isinstance(providers_spec, (list, tuple)):
        for item in providers_spec:
            if isinstance(item, dict):
                _add_spec(
                    item.get("provider"),
                    item.get("movie_id") if item.get("movie_id") is not None else item.get("id"),
                )

    def _empty_fields():
        return {"title": "", "year": "", "plot": "", "fsk": "", "genres": []}

    def _fetch_one(prov_and_id):
        prov, movie_id = prov_and_id
        try:
            data = fetch_movie_nfo_data(prov, movie_id)
            if not isinstance(data, dict):
                return prov, {
                    "provider": prov,
                    "movie_id": movie_id,
                    "status": "error",
                    "error": f"Unerwartete Antwort von {prov}",
                    "fields": _empty_fields(),
                }
            if data.get("error"):
                return prov, {
                    "provider": prov,
                    "movie_id": movie_id,
                    "status": "error",
                    "error": str(data.get("error")),
                    "fields": _empty_fields(),
                }
            raw_genres = data.get("genres")
            genres_list = [str(g).strip() for g in raw_genres if str(g).strip()] if isinstance(raw_genres, (list, tuple)) else []
            entry = {
                "provider": prov,
                "movie_id": movie_id,
                "status": "ok",
                "error": None,
                "fields": {
                    "title": str(data.get("title") or "").strip(),
                    "year": str(data.get("year") or "").strip(),
                    "plot": str(data.get("plot") or "").strip(),
                    "fsk": str(data.get("fsk") or "").strip(),
                    "genres": genres_list,
                },
            }
            if data.get("channel"):
                entry["channel"] = str(data.get("channel")).strip()
            if data.get("release_date"):
                entry["release_date"] = str(data.get("release_date")).strip()
            if data.get("duration_seconds") is not None:
                entry["duration_seconds"] = data.get("duration_seconds")
            tmdb_col = data.get("tmdb_collection")
            if isinstance(tmdb_col, dict) and tmdb_col.get("id") and tmdb_col.get("name"):
                entry["tmdb_collection"] = {
                    "id": str(tmdb_col["id"]).strip(),
                    "name": str(tmdb_col["name"]).strip(),
                }
            entry.update({"keywords": _dedup_kw(data.get("keywords")), "plot_en": str(data.get("plot_en") or "").strip(), "title_en": str(data.get("title_en") or "").strip()})
            if data.get("showcase_prefix"):
                entry["showcase_prefix"] = str(data.get("showcase_prefix")).strip()
            return prov, entry
        except Exception as exc:
            log_message(f"⚠️ [Provider-Vergleich] Abruf für {prov} ({movie_id}) fehlgeschlagen: {exc}")
            return prov, {
                "provider": prov,
                "movie_id": movie_id,
                "status": "error",
                "error": str(exc),
                "fields": _empty_fields(),
            }

    providers_result = {}
    provider_order = [prov for prov, _ in normalized_specs]
    if normalized_specs:
        max_workers = max(1, min(4, len(normalized_specs)))
        with ThreadPoolExecutor(max_workers=max_workers) as executor:
            for prov, entry in executor.map(_fetch_one, normalized_specs):
                providers_result[prov] = entry

    return {
        "providers": providers_result,
        "provider_order": provider_order,
    }


def fetch_tv_comparison_data(providers_spec):
    from concurrent.futures import ThreadPoolExecutor
    if isinstance(providers_spec, str):
        try: providers_spec = json.loads(providers_spec)
        except Exception: providers_spec = []
    specs, seen = [], set()
    def _add(rp, rid):
        p = "tmdb_tv" if str(rp or "").strip().lower() == "tmdb" else str(rp or "").strip().lower()
        sid = str(rid if rid is not None else "").strip()
        if p and sid and p not in seen: seen.add(p); specs.append((p, sid))
    if isinstance(providers_spec, dict):
        if "provider" in providers_spec and ("show_id" in providers_spec or "id" in providers_spec): _add(providers_spec.get("provider"), providers_spec.get("show_id") if providers_spec.get("show_id") is not None else providers_spec.get("id"))
        else:
            for k, v in providers_spec.items(): _add(k, (v.get("show_id") if v.get("show_id") is not None else v.get("id")) if isinstance(v, dict) else v)
    elif isinstance(providers_spec, (list, tuple)):
        for it in providers_spec:
            if isinstance(it, dict): _add(it.get("provider"), it.get("show_id") if it.get("show_id") is not None else it.get("id"))
    def _one(pair):
        prov, sid = pair; empty = {"title": "", "year": "", "plot": "", "fsk": "", "genres": []}
        try:
            d = fetch_show_nfo_data(prov, sid)
            if not isinstance(d, dict) or d.get("error"): return prov, {"provider": prov, "show_id": sid, "status": "error", "error": str((d or {}).get("error") or prov), "fields": empty}
            return prov, {"provider": prov, "show_id": sid, "status": "ok", "error": None, "fields": {k: (str(d.get(k) or "").strip() if k != "genres" else [str(g).strip() for g in (d.get("genres") or []) if str(g).strip()]) for k in empty}, "keywords": _dedup_kw(d.get("keywords")), "plot_en": str(d.get("plot_en") or "").strip(), "title_en": str(d.get("title_en") or "").strip()}
        except Exception as exc: return prov, {"provider": prov, "show_id": sid, "status": "error", "error": str(exc), "fields": empty}
    res = {}
    if specs:
        with ThreadPoolExecutor(max_workers=max(1, min(4, len(specs)))) as ex:
            for p, e in ex.map(_one, specs): res[p] = e
    return {"providers": res, "provider_order": [p for p, _ in specs]}


def fetch_episode_nfo_data(provider, show_id, season, episode):
    if provider == "manual":
        ep_title = f"Folge {episode}"
        ep_plot = ""
        if isinstance(episode, dict):
            ep_title = episode.get("title", "")
            ep_plot = episode.get("plot", "")
        return {"title": ep_title, "plot": ep_plot, "aired": ""}
    elif provider == "mediathek":
        try:
            eps = fetch_mediathek_episodes(show_id)
            ep_data = eps.get(str(episode), {})
            return {
                "title": ep_data.get("title", f"Folge {episode}"),
                "plot": ep_data.get("plot", ""),
                "aired": ""
            }
        except Exception as e:
            print(f"[Episode NFO Error] Mediathek-Episode S{season}E{episode} für '{show_id}' nicht abrufbar: {e}", file=sys.stderr)
            return {"title": f"Folge {episode}", "plot": "", "aired": ""}
    elif provider in ("ytdlp", "youtube", "ytdlp_movie"):
        ep_title = f"Folge {episode}"
        ep_plot = ""
        if isinstance(episode, dict):
            ep_title = episode.get("title", "") or ep_title
            ep_plot = episode.get("plot", "")
        return {"title": ep_title, "plot": ep_plot, "aired": ""}
    elif provider == "tvdb":
        try:
            token = get_tvdb_token()
            import tempfile
            cache_file = os.path.join(tempfile.gettempdir(), f"tvdb_{show_id}_deu.json")

            def _tvdb_load_episodes(sid, lang_code, cache_path):
                eps = []
                if os.path.exists(cache_path):
                    try:
                        with open(cache_path, 'r', encoding='utf-8') as f:
                            eps = json.load(f)
                    except Exception as e: print(f"Warning: Ignored exception {e}")
                if not eps:
                    pg = 0
                    while True:
                        url = f"https://api4.thetvdb.com/v4/series/{sid}/episodes/default/{lang_code}?page={pg}"
                        try:
                            d = fetch_json_with_retry(
                                lambda: urllib.request.Request(url, headers={'Authorization': f'Bearer {token}', 'User-Agent': 'Mozilla/5.0'}),
                                timeout=10,
                                context=f"TVDB Episoden {sid} ({lang_code}) p{pg}",
                            )
                            batch = d.get('data', {}).get('episodes', [])
                            if not batch: break
                            eps.extend(batch)
                            lnk = d.get('links', {})
                            if lnk.get('next') and lnk['next'] != lnk.get('self'):
                                pg += 1
                            else:
                                break
                        except Exception as e:
                            print(f"[TVDB Fetch Error] Episodenliste ({lang_code}) für Serie {sid}, Seite {pg} abgebrochen: {e}", file=sys.stderr)
                            break
                    if eps:
                        try:
                            with open(cache_path, 'w', encoding='utf-8') as f:
                                json.dump(eps, f)
                        except Exception as e: print(f"Warning: Ignored exception {e}")
                return eps

            all_episodes = _tvdb_load_episodes(show_id, "deu", cache_file)
            ep_data = {}
            for ep in all_episodes:
                if str(ep.get('seasonNumber')) == str(season) and str(ep.get('number')) == str(episode):
                    ep_data = ep
                    break

            ep_title = ep_data.get('name', '').strip() if ep_data else ""
            ep_plot  = ep_data.get('overview', '').strip() if ep_data else ""
            aired = ep_data.get('aired', '') if ep_data else ""

            if not ep_title or not ep_plot:
                cache_file_en = os.path.join(tempfile.gettempdir(), f"tvdb_{show_id}_eng.json")
                all_episodes_en = _tvdb_load_episodes(show_id, "eng", cache_file_en)
                for ep_en in all_episodes_en:
                    if str(ep_en.get('seasonNumber')) == str(season) and str(ep_en.get('number')) == str(episode):
                        if not ep_title:
                            ep_title = ep_en.get('name', '').strip()
                        if not ep_plot:
                            ep_plot = ep_en.get('overview', '').strip()
                        if not aired:
                            aired = ep_en.get('aired', '')
                        break

            return {
                "title": ep_title or f"Folge {episode}",
                "plot": ep_plot,
                "aired": aired
            }
        except Exception as e:
            return {"title": f"Folge {episode}", "plot": f"Fehler: {e}", "aired": ""}
    elif provider in ["tmdb_tv", "tmdb_tv_en"]:
        try:
            lang = "en-US" if provider == "tmdb_tv_en" else "de-DE"
            url = f"https://api.themoviedb.org/3/tv/{show_id}/season/{season}/episode/{episode}?api_key={TMDB_API_KEY}&language={lang}"
            data = fetch_json_with_retry(lambda: make_tmdb_request(url), context="TMDb Episoden-Details")
            return {
                "title": data.get('name', f"Folge {episode}"),
                "plot": data.get('overview', ''),
                "aired": data.get('air_date', '')
            }
        except Exception as e:
            log_message(f"⚠️ [NFO Agent] TMDb-Episoden-Details S{season}E{episode} für '{show_id}' nicht abrufbar: {e}")
            return {"title": f"Folge {episode}", "plot": f"Fehler: {e}", "aired": ""}
    elif provider in ("tvmaze", "fernsehserien"):
        try:
            ep = (fetch_tvmaze(show_id, season) if provider == "tvmaze" else get_fernsehserien_episodes(show_id, season)).get(str(episode), {})
            return {"title": (ep.get("title") if isinstance(ep, dict) else str(ep or "")) or f"Folge {episode}", "plot": "", "aired": ep.get("date", "") if isinstance(ep, dict) else ""}
        except Exception as e:
            return {"title": f"Folge {episode}", "plot": f"Fehler: {e}", "aired": ""}
    return {"title": f"Folge {episode}", "plot": "", "aired": ""}

def generate_tvshow_nfo(provider, show_id, target_folder, nfo_overrides=None, source_url=None, resolved_topic=None, overwrite=False, artwork_overrides=None):
    res = _generate_tvshow_nfo_core(provider, show_id, target_folder, nfo_overrides=nfo_overrides, source_url=source_url, resolved_topic=resolved_topic, overwrite=overwrite, artwork_overrides=artwork_overrides)
    if isinstance(res, dict) and res.get("nfo"):
        nfo_path, patch = os.path.join(target_folder, "tvshow.nfo"), {}
        if provider in ("manual", "ytdlp", "youtube", "ytdlp_movie") and show_id:
            try:
                m = json.loads(show_id) if isinstance(show_id, str) else show_id
                if isinstance(m, dict):
                    for k in ("fsk", "genres"):
                        if m.get(k): patch[k] = m[k]
            except Exception: pass
        if isinstance(nfo_overrides, dict):
            for k in ("title", "plot", "year", "fsk", "genres"):
                if k in nfo_overrides and nfo_overrides[k] is not None: patch[k] = nfo_overrides[k]
        if patch and os.path.isfile(nfo_path):
            from gui.core.nfo_mutation import patch_nfo_fields
            patch_nfo_fields(nfo_path, patch, create_backup=False, allow_clear=True)
    if isinstance(res, dict) and isinstance(artwork_overrides, dict) and artwork_overrides:
        ar = apply_series_artwork_overrides(target_folder, artwork_overrides)
        res["artwork_overrides"] = ar
        for rk, fk in (("poster", "poster"), ("backdrop", "fanart"), ("logo", "logo")):
            if ar.get(rk, {}).get("ok") and ar.get(rk, {}).get("path"): res[fk] = True
    return res


def _generate_tvshow_nfo_core(provider, show_id, target_folder, nfo_overrides=None, source_url=None, resolved_topic=None, overwrite=False, artwork_overrides=None):
    import os

    def build_mw_data_xml(provider, show_id, title=None, source_url=None, resolved_topic=None):
        import time
        from xml.sax.saxutils import escape
        
        if provider == "manual":
            has_url = source_url and source_url.strip() and not source_url.strip().startswith("{")
            has_topic = resolved_topic and resolved_topic.strip()
            is_id_json = show_id and (show_id.strip().startswith("{") or show_id.strip().startswith("["))
            if not has_url and not has_topic and (not show_id or is_id_json):
                return ""

        final_source_url = source_url
        final_resolved_topic = resolved_topic
        final_show_id = show_id

        if not final_source_url:
            if provider in ("ytdlp", "youtube", "ytdlp_movie") and show_id and str(show_id).startswith("http"):
                final_source_url = str(show_id)
            elif provider == "mediathek" and show_id and show_id.startswith("http"):
                final_source_url = show_id
                
        if not final_resolved_topic:
            if provider == "mediathek" and show_id:
                if show_id.startswith("url_mediathek:"):
                    final_resolved_topic = show_id.split("url_mediathek:", 1)[1]
                else:
                    final_resolved_topic = show_id
            elif provider in ("ytdlp", "youtube", "ytdlp_movie"):
                final_resolved_topic = title or "Manuelle Serie"

        if provider == "manual" and final_show_id:
            if final_show_id.strip().startswith("{") or final_show_id.strip().startswith("["):
                final_show_id = None

        mw_xml = "  <mw_data>\n"
        mw_xml += f"    <provider>{escape(provider)}</provider>\n"
        if final_show_id:
            mw_xml += f"    <show_id>{escape(str(final_show_id))}</show_id>\n"
        if final_source_url:
            mw_xml += f"    <source_url>{escape(final_source_url)}</source_url>\n"
        if final_resolved_topic:
            mw_xml += f"    <resolved_topic>{escape(final_resolved_topic)}</resolved_topic>\n"
        mw_xml += f"    <last_sync>{time.strftime('%Y-%m-%dT%H:%M:%S')}</last_sync>\n"
        mw_xml += "  </mw_data>\n"
        return mw_xml

    if provider == "manual":
        try:
            meta = json.loads(show_id) if isinstance(show_id, str) else show_id
        except Exception as e:
            print(f"[Show NFO Error] Manuelle Serien-Metadaten unlesbar, nutze Fallback: {e}", file=sys.stderr)
            meta = {"title": show_id or "Manuelle Serie", "plot": "", "year": ""}

        nfo_path = os.path.join(target_folder, "tvshow.nfo")
        if not overwrite and os.path.exists(nfo_path):
            return {"nfo": False, "poster": False, "fanart": False, "msg": "tvshow.nfo existiert bereits"}
        title = meta.get("title", "Manuelle Serie")
        plot = meta.get("plot", "")
        year = meta.get("year", "")
        if nfo_overrides:
            if nfo_overrides.get("title"): title = nfo_overrides["title"]
            if nfo_overrides.get("plot"): plot = nfo_overrides["plot"]
            if nfo_overrides.get("year"): year = nfo_overrides["year"]

        xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        xml += '<tvshow>\n  <lockdata>true</lockdata>\n'
        xml += f"  <title>{escape_xml(title)}</title>\n"
        if plot:
            xml += f"  <plot>{escape_xml(plot)}</plot>\n"
        if year:
            xml += f"  <year>{escape_xml(year)}</year>\n"
        xml += "  <mw_provider>manual</mw_provider>\n"
        xml += build_mw_data_xml("manual", show_id, title=title, source_url=source_url, resolved_topic=resolved_topic)
        xml += _render_nfo_collections_xml(nfo_overrides)
        xml += '</tvshow>\n'
        with open(nfo_path, 'w', encoding='utf-8') as f:
            f.write(xml)
            log_message(f"[NFO] {nfo_path}: created (provider={provider})")
        return {"nfo": True, "poster": False, "fanart": False, "msg": "Manuelle tvshow.nfo erstellt"}

    if provider == "mediathek":
        nfo_path = os.path.join(target_folder, "tvshow.nfo")
        if not overwrite and os.path.exists(nfo_path):
            return {"nfo": False, "poster": False, "fanart": False, "msg": "tvshow.nfo existiert bereits"}
        title = show_id
        plot = ""
        year = ""
        if nfo_overrides:
            if nfo_overrides.get("title"): title = nfo_overrides["title"]
            if nfo_overrides.get("plot"): plot = nfo_overrides["plot"]
            if nfo_overrides.get("year"): year = nfo_overrides["year"]

        xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        xml += '<tvshow>\n  <lockdata>true</lockdata>\n'
        xml += f"  <title>{escape_xml(title)}</title>\n"
        if plot:
            xml += f"  <plot>{escape_xml(plot)}</plot>\n"
        if year:
            xml += f"  <year>{escape_xml(year)}</year>\n"
        xml += f"  <mw_provider>mediathek</mw_provider>\n"
        xml += f"  <mw_showid>{escape_xml(show_id)}</mw_showid>\n"
        xml += build_mw_data_xml("mediathek", show_id, title=title, source_url=source_url, resolved_topic=resolved_topic)
        xml += _render_nfo_collections_xml(nfo_overrides)
        xml += '</tvshow>\n'
        with open(nfo_path, 'w', encoding='utf-8') as f:
            f.write(xml)
            log_message(f"[NFO] {nfo_path}: created (provider={provider})")
        return {"nfo": True, "poster": False, "fanart": False, "msg": "Mediathek tvshow.nfo erstellt"}

    if provider in ("ytdlp", "youtube", "ytdlp_movie"):
        nfo_path = os.path.join(target_folder, "tvshow.nfo")
        if not overwrite and os.path.exists(nfo_path):
            return {"nfo": False, "poster": False, "fanart": False, "msg": "tvshow.nfo existiert bereits"}
        title = os.path.basename(os.path.normpath(target_folder)) or "Manuelle Serie"
        plot = ""
        year = ""
        if isinstance(show_id, str) and show_id.strip().startswith("{"):
            try:
                meta = json.loads(show_id)
                title = meta.get("title", title)
                plot = meta.get("plot", "")
                year = meta.get("year", "")
            except Exception:
                pass
        if nfo_overrides:
            if nfo_overrides.get("title"): title = nfo_overrides["title"]
            if nfo_overrides.get("plot"): plot = nfo_overrides["plot"]
            if nfo_overrides.get("year"): year = nfo_overrides["year"]

        xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        xml += '<tvshow>\n  <lockdata>true</lockdata>\n'
        xml += f"  <title>{escape_xml(title)}</title>\n"
        if plot:
            xml += f"  <plot>{escape_xml(plot)}</plot>\n"
        if year:
            xml += f"  <year>{escape_xml(year)}</year>\n"
        xml += f"  <mw_provider>{escape_xml(provider)}</mw_provider>\n"
        if show_id:
            xml += f"  <mw_showid>{escape_xml(str(show_id))}</mw_showid>\n"
        xml += build_mw_data_xml(provider, show_id, title=title, source_url=source_url, resolved_topic=resolved_topic)
        xml += _render_nfo_collections_xml(nfo_overrides)
        xml += '</tvshow>\n'
        with open(nfo_path, 'w', encoding='utf-8') as f:
            f.write(xml)
            log_message(f"[NFO] {nfo_path}: created (provider={provider})")
        return {"nfo": True, "poster": False, "fanart": False, "msg": f"Lokale {provider} tvshow.nfo erstellt"}

    if provider in ("tvmaze", "fernsehserien"):
        nfo_path = os.path.join(target_folder, "tvshow.nfo")
        collections_xml = _render_nfo_collections_xml(nfo_overrides)
        if (collections_xml or nfo_overrides is not None or artwork_overrides) and (overwrite or not os.path.exists(nfo_path)):
            fm = fetch_show_nfo_data(provider, show_id) or {}
            title = (str(nfo_overrides.get("title") or "").strip() if isinstance(nfo_overrides, dict) else "") or fm.get("title") or os.path.basename(os.path.normpath(target_folder)) or str(show_id or "Serie")
            plot = (str(nfo_overrides.get("plot") or "").strip() if isinstance(nfo_overrides, dict) else "") or fm.get("plot", "")
            year = (str(nfo_overrides.get("year") or "").strip() if isinstance(nfo_overrides, dict) else "") or fm.get("year", "")
            xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            xml += '<tvshow>\n  <lockdata>true</lockdata>\n'
            xml += f"  <title>{escape_xml(title)}</title>\n"
            if plot:
                xml += f"  <plot>{escape_xml(plot)}</plot>\n"
            if year:
                xml += f"  <year>{escape_xml(year)}</year>\n"
            xml += f"  <mw_provider>{escape_xml(provider)}</mw_provider>\n"
            if show_id:
                xml += f"  <mw_showid>{escape_xml(str(show_id))}</mw_showid>\n"
            xml += build_mw_data_xml(provider, show_id, title=title, source_url=source_url, resolved_topic=resolved_topic)
            for gn in (fm.get("genres") or []):
                xml += f"  <genre>{escape_xml(gn)}</genre>\n"
            xml += collections_xml
            xml += '</tvshow>\n'
            with open(nfo_path, 'w', encoding='utf-8') as f:
                f.write(xml)
                log_message(f"[NFO] {nfo_path}: created (provider={provider})")
            return {"nfo": True, "poster": False, "fanart": False, "msg": f"Minimale {provider} tvshow.nfo erstellt"}
        return {"nfo": False, "poster": False, "fanart": False, "msg": f"Skipped for {provider}"}

    if provider not in ["tmdb_tv", "tmdb_tv_en", "tvdb"]:
        return {"nfo": False, "poster": False, "fanart": False, "msg": f"Skipped for {provider}"}

    nfo_path = os.path.join(target_folder, "tvshow.nfo")

    settings = load_settings()
    server_type = settings.get("media_server", "emby")
    validator = artwork_validators.get_validator(server_type)

    poster_filename = validator.get_preferred_series_poster_name()
    fanart_filename = validator.get_preferred_series_backdrop_name()
    logo_filename = validator.get_preferred_series_logo_name()
    banner_filename = validator.get_preferred_series_banner_name()

    poster_path = os.path.join(target_folder, poster_filename)
    fanart_path = os.path.join(target_folder, fanart_filename)
    logo_path = os.path.join(target_folder, logo_filename)
    banner_path = os.path.join(target_folder, banner_filename)

    needs_nfo = overwrite or not os.path.exists(nfo_path)
    if not needs_nfo and not overwrite:
        log_message(f"[NFO] {nfo_path}: skipped (already exists)")
    _exp_art = _get_explicit_series_artwork_modes(artwork_overrides)
    needs_poster = ("poster" not in _exp_art) and not validator.has_artwork_file(target_folder, validator.get_series_poster_names())
    needs_fanart = ("backdrop" not in _exp_art) and not validator.has_artwork_file(target_folder, validator.get_series_backdrop_names())
    needs_logo = ("logo" not in _exp_art) and validator.supports_logos and not validator.has_artwork_file(target_folder, validator.get_series_logo_names())
    needs_banner = validator.supports_banners and not validator.has_artwork_file(target_folder, validator.get_series_banner_names())

    if not (needs_nfo or needs_poster or needs_fanart or needs_logo or needs_banner):
        return {"nfo": False, "poster": False, "fanart": False, "logo": False, "banner": False, "msg": "existiert"}

    if provider == "tvdb":
        token = get_tvdb_token()
        url = f"https://api4.thetvdb.com/v4/series/{show_id}/extended?meta=translations"
        try:
            data = fetch_json_with_retry(
                lambda: urllib.request.Request(url, headers={'Authorization': f'Bearer {token}', 'User-Agent': 'Mozilla/5.0'}),
                timeout=10,
                context=f"TVDB Serie NFO {show_id}",
            ).get('data', {})
        except Exception as e:
            return {"error": str(e)}

        if needs_nfo:
            title = data.get('name', '')
            original_title = title
            plot = data.get('overview', '')
            trans = data.get('translations', {})
            if isinstance(trans, dict):
                for t in trans.get('nameTranslations', []):
                    if t.get('language') == 'deu':
                        title = t.get('name', title)
                        break
                for t in trans.get('overviewTranslations', []):
                    if t.get('language') == 'deu':
                        plot = t.get('overview', plot)
                        break

            fsk = ""
            for cr in data.get('contentRatings', []):
                if cr.get('country') == 'deu':
                    fsk = cr.get('name', '').replace('+', '')
                    break

            year = data.get('firstAired', '')[:4] if data.get('firstAired') else ''

            if nfo_overrides:
                if nfo_overrides.get("title"): title = nfo_overrides["title"]
                if nfo_overrides.get("plot"): plot = nfo_overrides["plot"]
                if nfo_overrides.get("year"): year = nfo_overrides["year"]

            xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            xml += '<tvshow>\n  <lockdata>true</lockdata>\n'
            xml += f"  <title>{escape_xml(title)}</title>\n"
            xml += f"  <originaltitle>{escape_xml(original_title)}</originaltitle>\n"
            xml += f"  <plot>{escape_xml(plot)}</plot>\n"
            xml += f"  <year>{escape_xml(year)}</year>\n"
            xml += f"  <premiered>{escape_xml(data.get('firstAired', ''))}</premiered>\n"
            xml += f"  <rating>{data.get('score', 0)}</rating>\n"
            status = data.get('status', {}).get('name') if isinstance(data.get('status'), dict) else ''
            if status:
                xml += f"  <status>{escape_xml(status)}</status>\n"
            if fsk:
                xml += f"  <mpaa>FSK {fsk}</mpaa>\n"
            for comp in data.get('companies', []):
                if comp.get('name'):
                    xml += f"  <studio>{escape_xml(comp.get('name'))}</studio>\n"
            xml += f"  <tvdbid>{escape_xml(str(show_id))}</tvdbid>\n"
            xml += f"  <mw_provider>{provider}</mw_provider>\n"
            xml += f"  <mw_showid>{escape_xml(str(show_id))}</mw_showid>\n"
            xml += build_mw_data_xml(provider, show_id, title=title, source_url=source_url, resolved_topic=resolved_topic)
            for g in data.get('genres', []):
                xml += f"  <genre>{escape_xml(g.get('name', ''))}</genre>\n"
            for c in data.get('characters', [])[:15]:
                xml += "  <actor>\n"
                xml += f"    <name>{escape_xml(c.get('personName', ''))}</name>\n"
                xml += f"    <role>{escape_xml(c.get('name', ''))}</role>\n"
                if c.get('image'):
                    xml += f"    <thumb>{c.get('image')}</thumb>\n"
                xml += "  </actor>\n"
            xml += _render_nfo_collections_xml(nfo_overrides)
            xml += '</tvshow>\n'
            with open(nfo_path, 'w', encoding='utf-8') as f:
                f.write(xml)
                log_message(f"[NFO] {nfo_path}: created (provider={provider})")

        if needs_poster or needs_fanart or needs_logo or needs_banner:
            artworks = data.get('artworks', [])

            def find_best_tvdb_art(art_type):
                candidates = [a for a in artworks if a.get('type') == art_type]
                if not candidates:
                    return None
                for a in candidates:
                    if a.get('language') == 'deu':
                        return a.get('image')
                for a in candidates:
                    if not a.get('language'):
                        return a.get('image')
                for a in candidates:
                    if a.get('language') == 'eng':
                        return a.get('image')
                return candidates[0].get('image')

            if needs_poster:
                p_url = find_best_tvdb_art(2)
                if p_url:
                    try:
                        _download_with_timeout(p_url, poster_path)
                        needs_poster = False
                    except Exception as e:
                        print(f"Warning: TVDB poster download failed: {e}")

            if needs_fanart:
                f_url = find_best_tvdb_art(3)
                if f_url:
                    try:
                        _download_with_timeout(f_url, fanart_path)
                        needs_fanart = False
                    except Exception as e:
                        print(f"Warning: TVDB fanart download failed: {e}")

            if needs_logo:
                l_url = find_best_tvdb_art(23)
                if l_url:
                    try:
                        _download_with_timeout(l_url, logo_path)
                        needs_logo = False
                    except Exception as e:
                        print(f"Warning: TVDB logo download failed: {e}")

            if needs_banner:
                b_url = find_best_tvdb_art(1)
                if b_url:
                    try:
                        _download_with_timeout(b_url, banner_path)
                        needs_banner = False
                    except Exception as e:
                        print(f"Warning: TVDB banner download failed: {e}")

        return {"nfo": needs_nfo, "poster": not needs_poster, "fanart": not needs_fanart, "logo": not needs_logo, "banner": not needs_banner}

    lang = "en-US" if provider == "tmdb_tv_en" else "de-DE"
    url = f"https://api.themoviedb.org/3/tv/{show_id}?api_key={TMDB_API_KEY}&language={lang}&append_to_response=credits,content_ratings"
    try:
        data = fetch_json_with_retry(
            lambda: make_tmdb_request(url),
            timeout=10,
            context=f"TMDb TV Serie NFO {show_id}",
        )
    except Exception as e:
        return {"error": str(e)}

    if needs_nfo:
        fsk = ""
        for r in data.get('content_ratings', {}).get('results', []):
            if r.get('iso_3166_1') == 'DE':
                fsk = r.get('rating')
                break

        year = data.get('first_air_date', '')[:4] if data.get('first_air_date') else ''
        plot = data.get('overview', '')

        if nfo_overrides:
            if nfo_overrides.get("title"): data['name'] = nfo_overrides["title"]
            if nfo_overrides.get("plot"): plot = nfo_overrides["plot"]
            if nfo_overrides.get("year"): year = nfo_overrides["year"]

        xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        xml += '<tvshow>\n  <lockdata>true</lockdata>\n'
        xml += f"  <title>{escape_xml(data.get('name', ''))}</title>\n"
        xml += f"  <originaltitle>{escape_xml(data.get('original_name', ''))}</originaltitle>\n"
        xml += f"  <plot>{escape_xml(plot)}</plot>\n"
        xml += f"  <year>{escape_xml(year)}</year>\n"
        xml += f"  <premiered>{escape_xml(data.get('first_air_date', ''))}</premiered>\n"
        xml += f"  <rating>{data.get('vote_average', 0)}</rating>\n"
        if data.get('status'):
            xml += f"  <status>{escape_xml(data.get('status'))}</status>\n"
        if fsk:
            xml += f"  <mpaa>FSK {fsk}</mpaa>\n"
        for net in data.get('networks', []):
            if net.get('name'):
                xml += f"  <studio>{escape_xml(net.get('name'))}</studio>\n"
        xml += f"  <tmdbid>{escape_xml(str(show_id))}</tmdbid>\n"
        xml += f"  <mw_provider>{provider}</mw_provider>\n"
        xml += f"  <mw_showid>{escape_xml(str(show_id))}</mw_showid>\n"
        xml += build_mw_data_xml(provider, show_id, title=data.get('name', ''), source_url=source_url, resolved_topic=resolved_topic)
        for g in data.get('genres', []):
            xml += f"  <genre>{escape_xml(g.get('name', ''))}</genre>\n"
        for c in data.get('credits', {}).get('cast', [])[:15]:
            xml += "  <actor>\n"
            xml += f"    <name>{escape_xml(c.get('name', ''))}</name>\n"
            xml += f"    <role>{escape_xml(c.get('character', ''))}</role>\n"
            if c.get('profile_path'):
                xml += f"    <thumb>https://image.tmdb.org/t/p/w500{c.get('profile_path')}</thumb>\n"
            xml += "  </actor>\n"
        xml += _render_nfo_collections_xml(nfo_overrides)
        xml += '</tvshow>\n'
        with open(nfo_path, 'w', encoding='utf-8') as f:
            f.write(xml)
            log_message(f"[NFO] {nfo_path}: created (provider={provider})")

    if (needs_poster or needs_fanart or needs_logo or needs_banner) and str(show_id).isdigit():
        images = fetch_tmdb_images("tv", show_id)

        if needs_poster and images.get('poster'):
            try:
                _download_with_timeout(images['poster'], poster_path)
                needs_poster = False
            except Exception as e:
                print(f"[Artwork Error] Poster-Download für Serie {show_id} fehlgeschlagen: {e}", file=sys.stderr)

        if needs_fanart and images.get('backdrop'):
            try:
                _download_with_timeout(images['backdrop'], fanart_path)
                needs_fanart = False
            except Exception as e:
                print(f"[Artwork Error] Fanart-Download für Serie {show_id} fehlgeschlagen: {e}", file=sys.stderr)

        if needs_logo and images.get('logo'):
            try:
                _download_with_timeout(images['logo'], logo_path)
                needs_logo = False
            except Exception as e:
                print(f"[Artwork Error] Logo-Download für Serie {show_id} fehlgeschlagen: {e}", file=sys.stderr)

    if needs_poster and data.get('poster_path'):
        try:
            p_url = f"https://image.tmdb.org/t/p/original{data['poster_path']}"
            _download_with_timeout(p_url, poster_path)
            needs_poster = False
        except Exception as e:
            print(f"[Artwork Error] Fallback-Poster-Download für Serie {show_id} fehlgeschlagen: {e}", file=sys.stderr)
    if needs_fanart and data.get('backdrop_path'):
        try:
            b_url = f"https://image.tmdb.org/t/p/original{data['backdrop_path']}"
            _download_with_timeout(b_url, fanart_path)
            needs_fanart = False
        except Exception as e:
            print(f"[Artwork Error] Fallback-Fanart-Download für Serie {show_id} fehlgeschlagen: {e}", file=sys.stderr)

    return {"nfo": needs_nfo, "poster": not needs_poster, "fanart": not needs_fanart, "logo": not needs_logo, "banner": not needs_banner}

def generate_episode_nfo(provider, show_id, season, episode, target_folder, filename_base, force_season=None, force_episode=None, nfo_overrides=None, overwrite=False):
    import os
    nfo_path = os.path.join(target_folder, f"{filename_base}.nfo")
    thumb_path = os.path.join(target_folder, f"{filename_base}-thumb.jpg")

    needs_nfo = overwrite or not os.path.exists(nfo_path)
    if not needs_nfo and not overwrite:
        log_message(f"[NFO] {nfo_path}: skipped (already exists)")
    needs_thumb = not os.path.exists(thumb_path)

    nfo_season = force_season if force_season is not None else season
    nfo_episode = force_episode if force_episode is not None else episode

    if provider == "manual":
        ep_title = ""
        ep_num = episode
        ep_plot = ""
        ep_aired = ""
        if isinstance(episode, dict):
            ep_title = episode.get("title", "")
            ep_num = episode.get("episode", 1)
            ep_plot = episode.get("plot", "")

        if force_episode is not None:
            ep_num = force_episode

        if nfo_overrides:
            if nfo_overrides.get("title"): ep_title = nfo_overrides["title"]
            if nfo_overrides.get("plot"): ep_plot = nfo_overrides["plot"]
            if nfo_overrides.get("aired"): ep_aired = nfo_overrides["aired"]

        if needs_nfo:
            xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            xml += '<episodedetails>\n  <lockdata>true</lockdata>\n'
            xml += f"  <title>{escape_xml(ep_title)}</title>\n"
            xml += f"  <season>{nfo_season}</season>\n"
            xml += f"  <episode>{ep_num}</episode>\n"
            if ep_plot:
                xml += f"  <plot>{escape_xml(ep_plot)}</plot>\n"
            if ep_aired:
                xml += f"  <aired>{ep_aired}</aired>\n"
            xml += '</episodedetails>\n'
            with open(nfo_path, 'w', encoding='utf-8') as f:
                f.write(xml)
                log_message(f"[NFO] {nfo_path}: created (provider={provider})")
        return {"nfo": needs_nfo, "thumb": False}

    if provider == "mediathek":
        if needs_nfo:
            eps = fetch_mediathek_episodes(show_id)
            ep_data = eps.get(str(episode), {})
            ep_title = ep_data.get("title", f"Folge {episode}")
            ep_plot = ep_data.get("plot", "")
            ep_aired = ""
            if nfo_overrides:
                if nfo_overrides.get("title"): ep_title = nfo_overrides["title"]
                if nfo_overrides.get("plot"): ep_plot = nfo_overrides["plot"]
                if nfo_overrides.get("aired"): ep_aired = nfo_overrides["aired"]

            xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            xml += '<episodedetails>\n  <lockdata>true</lockdata>\n'
            xml += f"  <title>{escape_xml(ep_title)}</title>\n"
            xml += f"  <season>{nfo_season}</season>\n"
            xml += f"  <episode>{nfo_episode}</episode>\n"
            if ep_plot:
                xml += f"  <plot>{escape_xml(ep_plot)}</plot>\n"
            if ep_aired:
                xml += f"  <aired>{ep_aired}</aired>\n"
            xml += '</episodedetails>\n'
            with open(nfo_path, 'w', encoding='utf-8') as f:
                f.write(xml)
                log_message(f"[NFO] {nfo_path}: created (provider={provider})")
        return {"nfo": needs_nfo, "thumb": False}

    if provider in ("ytdlp", "youtube", "ytdlp_movie"):
        ep_title = f"Folge {nfo_episode}"
        ep_num = nfo_episode
        ep_plot = ""
        ep_aired = ""
        if isinstance(episode, dict):
            ep_title = episode.get("title", "") or ep_title
            ep_num = episode.get("episode", 1)
            ep_plot = episode.get("plot", "")

        if force_episode is not None:
            ep_num = force_episode

        if nfo_overrides:
            if nfo_overrides.get("title"): ep_title = nfo_overrides["title"]
            if nfo_overrides.get("plot"): ep_plot = nfo_overrides["plot"]
            if nfo_overrides.get("aired"): ep_aired = nfo_overrides["aired"]

        if needs_nfo:
            xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            xml += '<episodedetails>\n  <lockdata>true</lockdata>\n'
            xml += f"  <title>{escape_xml(ep_title)}</title>\n"
            xml += f"  <season>{nfo_season}</season>\n"
            xml += f"  <episode>{ep_num}</episode>\n"
            if ep_plot:
                xml += f"  <plot>{escape_xml(ep_plot)}</plot>\n"
            if ep_aired:
                xml += f"  <aired>{ep_aired}</aired>\n"
            xml += '</episodedetails>\n'
            with open(nfo_path, 'w', encoding='utf-8') as f:
                f.write(xml)
                log_message(f"[NFO] {nfo_path}: created (provider={provider})")
        return {"nfo": needs_nfo, "thumb": False}

    if provider in ("tvmaze", "fernsehserien"):
        if needs_nfo:
            ed = fetch_episode_nfo_data(provider, show_id, season, episode) or {}
            et, ep, ea = ed.get("title") or f"Folge {nfo_episode}", "" if str(ed.get("plot") or "").startswith("Fehler:") else (ed.get("plot") or ""), ed.get("aired") or ""
            if isinstance(nfo_overrides, dict):
                if "title" in nfo_overrides and nfo_overrides["title"] is not None: et = str(nfo_overrides["title"])
                if "plot" in nfo_overrides and nfo_overrides["plot"] is not None: ep = str(nfo_overrides["plot"])
                if "aired" in nfo_overrides and nfo_overrides["aired"] is not None: ea = str(nfo_overrides["aired"])
            xml = f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<episodedetails>\n  <lockdata>true</lockdata>\n  <title>{escape_xml(et)}</title>\n  <season>{nfo_season}</season>\n  <episode>{nfo_episode}</episode>\n'
            if ep: xml += f"  <plot>{escape_xml(ep)}</plot>\n"
            if ea: xml += f"  <aired>{escape_xml(ea)}</aired>\n"
            with open(nfo_path, 'w', encoding='utf-8') as f: f.write(xml + '</episodedetails>\n'); log_message(f"[NFO] {nfo_path}: created (provider={provider})")
        return {"nfo": needs_nfo, "thumb": False}

    if not (needs_nfo or needs_thumb):
        return {"nfo": False, "thumb": False, "msg": "existiert"}
    thumb_written = False

    if provider == "tvdb":
        token = get_tvdb_token()
        ep_data = {}

        # Caching logic
        import tempfile
        cache_file = os.path.join(tempfile.gettempdir(), f"tvdb_{show_id}_deu.json")
        all_episodes = []

        if os.path.exists(cache_file):
            try:
                with open(cache_file, 'r', encoding='utf-8') as f:
                    all_episodes = json.load(f)
            except Exception as e: print(f"Warning: Ignored exception {e}")

        def _tvdb_load_episodes(sid, lang_code, cache_path):
            eps = []
            if os.path.exists(cache_path):
                try:
                    with open(cache_path, 'r', encoding='utf-8') as f:
                        eps = json.load(f)
                except Exception as e: print(f"Warning: Ignored exception {e}")
            if not eps:
                pg = 0
                while True:
                    url = f"https://api4.thetvdb.com/v4/series/{sid}/episodes/default/{lang_code}?page={pg}"
                    try:
                        d = fetch_json_with_retry(
                            lambda: urllib.request.Request(url, headers={'Authorization': f'Bearer {token}', 'User-Agent': 'Mozilla/5.0'}),
                            timeout=10,
                            context=f"TVDB Episoden {sid} ({lang_code}) p{pg}",
                        )
                        batch = d.get('data', {}).get('episodes', [])
                        if not batch: break
                        eps.extend(batch)
                        lnk = d.get('links', {})
                        if lnk.get('next') and lnk['next'] != lnk.get('self'):
                            pg += 1
                        else:
                            break
                    except Exception as e:
                        print(f"[TVDB Fetch Error] Episodenliste ({lang_code}) für Serie {sid}, Seite {pg} abgebrochen: {e}", file=sys.stderr)
                        break
                if eps:
                    try:
                        with open(cache_path, 'w', encoding='utf-8') as f:
                            json.dump(eps, f)
                    except Exception as e: print(f"Warning: Ignored exception {e}")
            return eps

        all_episodes = _tvdb_load_episodes(show_id, "deu", cache_file)

        for ep in all_episodes:
            if str(ep.get('seasonNumber')) == str(season) and str(ep.get('number')) == str(episode):
                ep_data = ep
                break

        if not ep_data:
            if needs_nfo:
                try:
                    ep_title = f"Folge {nfo_episode}"
                    ep_plot = "Automatischer Fallback: Episode online bei TVDB nicht gefunden."
                    ep_aired = ""
                    if nfo_overrides:
                        if nfo_overrides.get("title"): ep_title = nfo_overrides["title"]
                        if nfo_overrides.get("plot"): ep_plot = nfo_overrides["plot"]
                        if nfo_overrides.get("aired"): ep_aired = nfo_overrides["aired"]

                    xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
                    xml += '<episodedetails>\n  <lockdata>true</lockdata>\n'
                    xml += f"  <title>{escape_xml(ep_title)}</title>\n"
                    xml += f"  <season>{nfo_season}</season>\n"
                    xml += f"  <episode>{nfo_episode}</episode>\n"
                    xml += f"  <plot>{escape_xml(ep_plot)}</plot>\n"
                    if ep_aired:
                        xml += f"  <aired>{ep_aired}</aired>\n"
                    xml += '</episodedetails>\n'
                    with open(nfo_path, 'w', encoding='utf-8') as f:
                        f.write(xml)
                        log_message(f"[NFO] {nfo_path}: created (provider={provider})")
                    return {"nfo": True, "thumb": False, "msg": "Episode online bei TVDB nicht gefunden (lokaler Fallback generiert)"}
                except Exception as write_err:
                    return {"nfo": False, "thumb": False, "msg": f"Episode online bei TVDB nicht gefunden, Schreibfehler: {write_err}"}
            return {"nfo": False, "thumb": False, "msg": "Episode nicht gefunden"}

        ep_title = ep_data.get('name', '').strip()
        ep_plot  = ep_data.get('overview', '').strip()
        ep_aired = ep_data.get('aired', '')

        # EN-Fallback wenn Titel oder Plot fehlt
        if not ep_title or not ep_plot:
            cache_file_en = os.path.join(tempfile.gettempdir(), f"tvdb_{show_id}_eng.json")
            all_episodes_en = _tvdb_load_episodes(show_id, "eng", cache_file_en)
            for ep_en in all_episodes_en:
                if str(ep_en.get('seasonNumber')) == str(season) and str(ep_en.get('number')) == str(episode):
                    if not ep_title:
                        ep_title = ep_en.get('name', '').strip()
                    if not ep_plot:
                        ep_plot = ep_en.get('overview', '').strip()
                    if not ep_aired:
                        ep_aired = ep_en.get('aired', '')
                    break

        if nfo_overrides:
            if nfo_overrides.get("title"): ep_title = nfo_overrides["title"]
            if nfo_overrides.get("plot"): ep_plot = nfo_overrides["plot"]
            if nfo_overrides.get("aired"): ep_aired = nfo_overrides["aired"]

        if needs_nfo:
            xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            xml += '<episodedetails>\n  <lockdata>true</lockdata>\n'
            xml += f"  <title>{escape_xml(ep_title)}</title>\n"
            xml += f"  <season>{nfo_season}</season>\n"
            xml += f"  <episode>{nfo_episode}</episode>\n"
            xml += f"  <plot>{escape_xml(ep_plot)}</plot>\n"
            if ep_aired:
                xml += f"  <aired>{ep_aired}</aired>\n"
            xml += f"  <rating>{ep_data.get('score', 0)}</rating>\n"
            xml += '</episodedetails>\n'
            with open(nfo_path, 'w', encoding='utf-8') as f:
                f.write(xml)
                log_message(f"[NFO] {nfo_path}: created (provider={provider})")

        if needs_thumb and ep_data.get('image'):
            try:
                t_url = _normalize_tvdb_image_url(ep_data.get('image'))
                validate_series_artwork_image_url(t_url)
                _download_with_timeout(t_url, thumb_path)
                thumb_written = os.path.isfile(thumb_path) and os.path.getsize(thumb_path) > 0
            except Exception as e: print(f"Warning: Ignored exception {e}")

        return {"nfo": needs_nfo, "thumb": thumb_written}
    if provider not in ("tmdb_tv", "tmdb_tv_en"):
        return {"nfo": False, "thumb": False, "msg": f"Skipped for {provider}"}

    lang = "en-US" if provider == "tmdb_tv_en" else "de-DE"
    url = f"https://api.themoviedb.org/3/tv/{show_id}/season/{season}/episode/{episode}?api_key={TMDB_API_KEY}&language={lang}"
    try:
        data = fetch_json_with_retry(
            lambda: make_tmdb_request(url),
            timeout=10,
            context=f"TMDb TV Episode S{season}E{episode} ({show_id})",
        )
    except Exception as e:
        if needs_nfo:
            try:
                ep_title = f"Folge {nfo_episode}"
                ep_plot = f"Automatischer Fallback: Details konnten nicht geladen werden ({str(e)})."
                ep_aired = ""
                if nfo_overrides:
                    if nfo_overrides.get("title"): ep_title = nfo_overrides["title"]
                    if nfo_overrides.get("plot"): ep_plot = nfo_overrides["plot"]
                    if nfo_overrides.get("aired"): ep_aired = nfo_overrides["aired"]

                xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
                xml += '<episodedetails>\n  <lockdata>true</lockdata>\n'
                xml += f"  <title>{escape_xml(ep_title)}</title>\n"
                xml += f"  <season>{nfo_season}</season>\n"
                xml += f"  <episode>{nfo_episode}</episode>\n"
                xml += f"  <plot>{escape_xml(ep_plot)}</plot>\n"
                if ep_aired:
                    xml += f"  <aired>{ep_aired}</aired>\n"
                xml += '</episodedetails>\n'
                with open(nfo_path, 'w', encoding='utf-8') as f:
                    f.write(xml)
                    log_message(f"[NFO] {nfo_path}: created (provider={provider})")
                return {"nfo": True, "thumb": False, "msg": f"Online-Fehler ({str(e)}), lokaler Fallback generiert"}
            except Exception as write_err:
                return {"error": f"Original: {str(e)}, Schreibfehler Fallback: {str(write_err)}"}
        return {"error": str(e)}

    if needs_nfo:
        ep_title = data.get('name', '')
        ep_plot = data.get('overview', '')
        ep_aired = data.get('air_date', '')
        if nfo_overrides:
            if nfo_overrides.get("title"): ep_title = nfo_overrides["title"]
            if nfo_overrides.get("plot"): ep_plot = nfo_overrides["plot"]
            if nfo_overrides.get("aired"): ep_aired = nfo_overrides["aired"]

        xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
        xml += '<episodedetails>\n  <lockdata>true</lockdata>\n'
        xml += f"  <title>{escape_xml(ep_title)}</title>\n"
        xml += f"  <season>{nfo_season}</season>\n"
        xml += f"  <episode>{nfo_episode}</episode>\n"
        xml += f"  <plot>{escape_xml(ep_plot)}</plot>\n"
        if ep_aired:
            xml += f"  <aired>{ep_aired}</aired>\n"
        xml += f"  <rating>{data.get('vote_average', 0)}</rating>\n"
        xml += '</episodedetails>\n'
        with open(nfo_path, 'w', encoding='utf-8') as f:
            f.write(xml)
            log_message(f"[NFO] {nfo_path}: created (provider={provider})")

    if needs_thumb and data.get('still_path'):
        try:
            t_url = f"https://image.tmdb.org/t/p/original{data['still_path']}"
            validate_series_artwork_image_url(t_url)
            _download_with_timeout(t_url, thumb_path)
            thumb_written = os.path.isfile(thumb_path) and os.path.getsize(thumb_path) > 0
        except Exception as e:
            print(f"[Artwork Error] Episoden-Thumbnail S{season}E{episode} nicht ladbar: {e}", file=sys.stderr)

    return {"nfo": needs_nfo, "thumb": thumb_written}

def guess_season(provider, show_id, filenames_json_or_list):
    if isinstance(filenames_json_or_list, str):
        try:
            filenames = json.loads(filenames_json_or_list)
        except Exception as e:
            print(f"[Season Guess Error] Dateinamen-Liste unlesbar: {e}", file=sys.stderr)
            return None
    else:
        filenames = filenames_json_or_list
    if not filenames:
        return None

    seasons = []
    try:
        if provider in ["tmdb_tv", "tmdb_tv_en", "tmdb"]:
            url = f"https://api.themoviedb.org/3/tv/{show_id}?api_key={TMDB_API_KEY}"
            data = fetch_json_with_retry(
                lambda: make_tmdb_request(url),
                timeout=10,
                context=f"TMDb TV Staffeln {show_id}",
            )
            seasons = [str(s['season_number']) for s in data.get('seasons', []) if s.get('season_number', 0) > 0]
        elif provider == "tvdb":
            token = get_tvdb_token()
            url = f"https://api4.thetvdb.com/v4/series/{show_id}/extended"
            data = fetch_json_with_retry(
                lambda: urllib.request.Request(url, headers={'Authorization': f'Bearer {token}', 'User-Agent': 'Mozilla/5.0'}),
                timeout=10,
                context=f"TVDB Staffeln {show_id}",
            ).get('data', {})
            seasons = [str(s['number']) for s in data.get('seasons', []) if s.get('type', {}).get('id') == 1 and s.get('number', 0) > 0]
        elif provider == "tvmaze":
            url = f"https://api.tvmaze.com/shows/{show_id}/seasons"
            data = fetch_json_with_retry(
                lambda: urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'}),
                timeout=10,
                context=f"TVmaze Staffeln {show_id}",
            )
            seasons = [str(s['number']) for s in data if s.get('number', 0) > 0]
    except Exception as e:
        print(f"[Season Guess Error] Staffelliste für '{show_id}' ({provider}) nicht abrufbar: {e}", file=sys.stderr)

    if not seasons: return None

    best_season = ""
    best_season_score = 0.0

    import re
    def get_words(text):
        words = set(re.findall(r'\w+', text.lower()))
        return {w for w in words if w not in ['der', 'die', 'das', 'in', 'im', 'teil', 'part', 'von', 'und', 'folge', 'episode']}

    file_word_sets = [get_words(f) for f in filenames]

    for season in reversed(seasons):
        if provider in ["tmdb_tv", "tmdb_tv_en", "tmdb"]:
            episodes = fetch_tmdb_tv(show_id, season, lang="de-DE")
        elif provider == "tvdb":
            episodes = fetch_tvdb(show_id, season, lang="deu")
        elif provider == "tvmaze":
            episodes = fetch_tvmaze(show_id, season)
        else:
            episodes = {}

        season_score = 0.0
        matches = 0

        for file_words in file_word_sets:
            best_ep_score = 0.0
            for ep_num, ep_data in episodes.items():
                title = ep_data.get('title', '') if isinstance(ep_data, dict) else str(ep_data)
                title_words = get_words(title)
                if not title_words: continue
                overlap = len(title_words.intersection(file_words))
                score = overlap / len(title_words)
                if score > best_ep_score:
                    best_ep_score = score
            if best_ep_score > 0.4:
                season_score += best_ep_score
                matches += 1

        if matches > 0 and season_score > best_season_score:
            best_season_score = season_score
            best_season = season

        # Fast exit if we found matches for almost all files (at least half)
        if matches >= max(1, len(filenames) * 0.5):
            break

    if best_season:
        return best_season
    return None

def clean_search_query(query):
    if not query:
        return ""
    q = query.strip()
    # If it is a direct ID (IMDB ID or TMDB ID) or digits, don't clean it
    if q.startswith("tt") or q.startswith("tmdb:") or q.isdigit():
        return q

    # Remove video file extensions first
    q = re.sub(r"\.(mkv|mp4|avi|webm|mov|m4v|3gp|flv)$", "", q, flags=re.IGNORECASE)

    # Clean prefix duplication: e.g. "Tom-Taxi.Taxi..." or "Tom-Taxi_Taxi..."
    temp_q = q.replace("_", ".").replace(" ", ".")
    if "." in temp_q:
        parts = [p.strip() for p in temp_q.split(".") if p.strip()]
        if len(parts) > 1:
            first_part = parts[0]
            second_part = parts[1]
            if len(first_part) > len(second_part) and first_part.lower().endswith(second_part.lower()):
                prefix_len = len(first_part) - len(second_part)
                if prefix_len <= 10 or any(c in first_part for c in ('-', '_', ' ')):
                    pattern = r"^" + re.escape(first_part) + r"[\._\s-]+"
                    q = re.sub(pattern, "", q, flags=re.IGNORECASE)

    # Check if the query looks like a raw release name containing common noise patterns.
    # We do this to distinguish release names from clean hyphenated titles like "He-Man".
    has_release_noise = bool(re.search(
        r"\b(19\d{2}|20\d{2}|1080p|720p|2160p|4k|uhd|x264|x265|h264|h265|hevc|bluray|web-dl|webdl|webrip|web|hdtv|german|deutsch|dl|multi|S\d+(E\d+)?)\b",
        q,
        re.IGNORECASE
    ))

    # Remove release tags at the end like "-GRP" or "-TvR" BEFORE replacing dashes,
    # but only if the query has release noise or the hyphen is preceded by a space, dot, underscore, or digit.
    if has_release_noise:
        q = re.sub(r"[\s\._-]\s*(?!\d{4}$)[a-zA-Z0-9]+$", "", q)
    elif re.search(r"[\s\._\d]-\s*[a-zA-Z0-9]+$", q):
        q = re.sub(r"-\s*[a-zA-Z0-9]+$", "", q)

    # Remove lowercase short prefixes followed by a hyphen (e.g., "sh-") at the start,
    # but avoid stripping capitalized names like "He-Man" or "X-Men".
    q = re.sub(r"^[a-z]{2,3}-(?=[A-Z0-9])", "", q)

    # Replace dots, underscores, dashes with spaces
    q = re.sub(r"[\._-]", " ", q)

    # Extract and remove 4-digit years (e.g. 2011) to avoid confusing search APIs
    year_match = re.search(r"\b(19\d{2}|20\d{2})\b", q)
    if year_match:
        year = year_match.group(1)
        q = q.replace(year, " ")

    # Noise terms commonly found in release filenames (resolutions, codecs, language, audio, groups)
    noise_patterns = [
        r"\bS\d+(E\d+)?\b",  # S01, S01E01
        r"\bSeason\s+\d+\b",
        r"\bStaffel\s+\d+\b",
        r"\b(1080p|720p|2160p|4k|576p|480p|1080i|720i|3d|uhd)\b",
        r"\b(x264|x265|h264|h265|hevc|avc|mpeg2|mpeg4|hvc1|av1|av01|vp9|vc1|divx|xvid)\b",
        r"\b(bluray|blu-ray|web-dl|webdl|webrip|web|hdtv|dvd|dvdrip|bdrip|brrip|remux|complete|uncut|unrated|retail|proper|repack)\b",
        r"\b(dd5\.?1|dd2\.?0|dts|dts-hd|truehd|atmos|ac3|aac)\b",
        r"\b(german|deutsch|english|englisch|dl|multi|subbed|dubbed|dub|sub)\b",
        r"\b(directors?\s*cut|extended\s*cut|theatrical\s*cut|final\s*cut)\b",
        r"\b(extended|directors?|theatrical|remastered|limited|special|edition|imax|hdr(10)?(\+)?|sdr|dv|dovi|dolby\s*vision|10\s*bit|8\s*bit|10bit|8bit)\b",
    ]

    for pat in noise_patterns:
        q = re.sub(pat, " ", q, flags=re.IGNORECASE)

    # Clean up double/multiple spaces and brackets
    q = re.sub(r"\(\s*\)", " ", q)
    q = re.sub(r"\[\s*\]", " ", q)
    q = re.sub(r"\s+", " ", q).strip()
    return q

def calculate_match_score(query, result_name):
    if not query or not result_name:
        return 0.0

    # Extract year from query
    q_year_match = re.search(r"\b(19\d{2}|20\d{2})\b", query)
    q_year = q_year_match.group(1) if q_year_match else None

    # Clean query (remove year for title matching)
    clean_q = query
    if q_year:
        clean_q = clean_q.replace(q_year, "")
    clean_q = clean_search_query(clean_q)

    # Extract year from result_name
    res_year_match = re.search(r"\((\d{4})\)", result_name)
    res_year = res_year_match.group(1) if res_year_match else None

    # Clean result name (remove year in parentheses and provider brackets)
    clean_res = re.sub(r"\[.*\]", "", result_name)
    clean_res = re.sub(r"\(\d{4}\)", "", clean_res)
    clean_res = clean_search_query(clean_res)

    # Normalize German umlauts to make comparison robust
    def normalize_umlauts(s):
        if not s: return ""
        s = s.lower()
        s = s.replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss")
        return s

    clean_q_norm = normalize_umlauts(clean_q)
    clean_res_norm = normalize_umlauts(clean_res)

    # Compute words
    q_words = set(re.findall(r"\w+", clean_q_norm))
    res_words = set(re.findall(r"\w+", clean_res_norm))

    if not q_words or not res_words:
        score = 0.0
    else:
        # Jaccard similarity index
        intersection = q_words.intersection(res_words)
        union = q_words.union(res_words)
        score = len(intersection) / len(union)

        # Word set exact matching bonus
        q_sorted = " ".join(sorted(q_words))
        res_sorted = " ".join(sorted(res_words))
        if q_sorted == res_sorted:
            score += 0.5
        elif clean_q_norm in clean_res_norm or clean_res_norm in clean_q_norm:
            score += 0.2

    # Year compatibility score
    if q_year and res_year:
        if q_year == res_year:
            score += 0.3
        else:
            score -= 1.5  # Heavy penalty for mismatch

    return max(0.0, score)


# --- Mediathek Integration ---

import base64 as _base64
import collections as _collections
import datetime as _datetime
import html as _html
import ipaddress as _ipaddress
import socket as _socket
import threading as _threading

_BLOCKED_IPV4_NETS = tuple(_ipaddress.ip_network(cidr) for cidr in (
    "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8",
    "169.254.0.0/16", "172.16.0.0/12", "192.168.0.0/16", "224.0.0.0/4", "240.0.0.0/4",
))
_BLOCKED_IPV6_NETS = tuple(_ipaddress.ip_network(cidr) for cidr in (
    "::/128", "::1/128", "64:ff9b::/96", "64:ff9b:1::/48", "fc00::/7", "fe80::/10", "ff00::/8",
))
_MEDIATHEK_DOMAIN_CHANNEL_MAP = {
    "ardmediathek.de": "ARD", "daserste.de": "Das Erste", "zdf.de": "ZDF", "3sat.de": "3sat",
    "arte.tv": "ARTE", "phoenix.de": "PHOENIX", "kika.de": "KiKA", "br.de": "BR",
    "ndr.de": "NDR", "wdr.de": "WDR", "swr.de": "SWR", "mdr.de": "MDR",
    "hr-fernsehen.de": "hr", "rbb-online.de": "rbb", "sr-mediathek.de": "SR",
    "orf.at": "ORF", "srf.ch": "SRF", "mediathekviewweb.de": "Mediathek",
}
_MEDIATHEK_ITEM_CACHE_MAX = 300
_MEDIATHEK_ITEM_CACHE_TTL = 1800
_MEDIATHEK_ITEM_CACHE = _collections.OrderedDict()
_MEDIATHEK_ITEM_CACHE_LOCK = _threading.Lock()


def _is_supported_mediathek_url(url):
    if not isinstance(url, str):
        return False
    try:
        parsed = urllib.parse.urlparse(url.strip())
    except Exception:
        return False
    hostname = (parsed.hostname or "").lower().rstrip(".")
    return parsed.scheme.lower() in ("http", "https") and bool(hostname) and any(
        hostname == d or hostname.endswith("." + d) for d in MEDIATHEK_URL_DOMAINS
    )


def _is_public_global_ip(ip_str):
    if not isinstance(ip_str, str):
        return False
    cleaned = ip_str.strip()
    if not cleaned or "%" in cleaned:
        return False
    try:
        ip = _ipaddress.ip_address(cleaned)
    except ValueError:
        return False
    if isinstance(ip, _ipaddress.IPv6Address):
        if ip.ipv4_mapped is not None or ip.sixtofour is not None or ip.teredo is not None:
            return False
        if any(ip in net for net in _BLOCKED_IPV6_NETS):
            return False
    elif any(ip in net for net in _BLOCKED_IPV4_NETS):
        return False
    return bool(
        ip.is_global and not (
            ip.is_loopback or ip.is_private or ip.is_link_local
            or ip.is_multicast or ip.is_unspecified or ip.is_reserved
        )
    )


def _validate_mediathek_url_target(url):
    """Validate http/https scheme, Mediathek domain whitelist, and all DNS-resolved IPs."""
    if not isinstance(url, str) or not url.strip():
        raise ValueError("Leere oder ungültige URL.")
    val = url.strip()
    parsed = urllib.parse.urlparse(val)
    scheme = parsed.scheme.lower()
    if scheme not in ("http", "https"):
        raise ValueError(f"Ungültiges URL-Schema für Mediathek-Abruf: {scheme or '(leer)'}")
    hostname = (parsed.hostname or "").lower().rstrip(".")
    if not hostname or not _is_supported_mediathek_url(val):
        raise ValueError(f"Domain nicht auf der Mediathek-Whitelist: {hostname or val}")
    port = parsed.port or (443 if scheme == "https" else 80)
    try:
        addrinfo = _socket.getaddrinfo(hostname, port)
    except OSError as exc:
        raise ValueError(f"DNS-Auflösung für '{hostname}' fehlgeschlagen: {exc}") from exc
    if not addrinfo:
        raise ValueError(f"Keine Ziel-IPs für '{hostname}' gefunden.")
    for entry in addrinfo:
        ip_str = entry[4][0] if len(entry) > 4 and entry[4] else ""
        if not _is_public_global_ip(ip_str):
            raise ValueError(f"Nicht-öffentliche Ziel-IP blockiert ({hostname} -> {ip_str}).")
    return val


class SmartRedirectHandler(urllib.request.HTTPRedirectHandler):
    def http_error_308(self, req, fp, code, msg, headers):
        newurl = headers.get('location') or headers.get('Location')
        if not newurl:
            raise urllib.error.HTTPError(req.full_url, code, msg, headers, fp)
        newurl = urllib.parse.urljoin(req.full_url, newurl)
        new_req = self.redirect_request(req, fp, 307, msg, headers, newurl)
        return self.parent.open(new_req)


class SafeMediathekRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Redirect handler enforcing http/https, domain whitelist, public IP check, and hop limit on every hop."""

    def __init__(self, max_redirects=3):
        super().__init__()
        self.max_redirects = max_redirects
        self.max_redirections = max_redirects

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        resolved_url = urllib.parse.urljoin(req.full_url, newurl)
        hop_count = getattr(req, "_mw_redirect_count", 0) + 1
        if hop_count > self.max_redirects:
            raise ValueError(f"Zu viele Weiterleitungen (max. {self.max_redirects}): {resolved_url}")
        _validate_mediathek_url_target(resolved_url)
        new_req = super().redirect_request(req, fp, 307 if code == 308 else code, msg, headers, resolved_url)
        if new_req is not None:
            new_req._mw_redirect_count = hop_count
        return new_req

    def http_error_302(self, req, fp, code, msg, headers):
        newurl = None
        if headers is not None and hasattr(headers, "get"):
            for k in ("location", "Location", "LOCATION", "uri", "URI"):
                if headers.get(k):
                    newurl = headers.get(k)
                    break
        if not newurl:
            raise urllib.error.HTTPError(req.full_url, code, msg, headers, fp)
        new_req = self.redirect_request(req, fp, code, msg, headers, urllib.parse.urljoin(req.full_url, newurl))
        if new_req is None:
            return None
        if fp is not None:
            try:
                fp.close()
            except Exception:
                pass
        req_timeout = getattr(req, "timeout", None)
        return self.parent.open(new_req, timeout=req_timeout) if req_timeout is not None else self.parent.open(new_req)

    http_error_301 = http_error_303 = http_error_307 = http_error_308 = http_error_302


def _fetch_mediathek_html_safe(url, max_bytes=MAX_HTML_RESPONSE_BYTES, max_redirects=3, timeout=5):
    """Fetch HTML from a whitelisted Mediathek URL with strict SSRF, redirect, and size bounds."""
    validated_url = _validate_mediathek_url_target(url)
    opener = urllib.request.build_opener(SafeMediathekRedirectHandler(max_redirects=max_redirects))
    return fetch_html_with_retry(
        lambda: urllib.request.Request(
            validated_url,
            headers={"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36"},
        ),
        timeout=timeout,
        context=f"Mediathek URL-Auflösung {validated_url}",
        opener=opener,
        max_bytes=max_bytes,
    )


def _infer_mediathek_channel_from_url(url):
    try:
        hostname = (urllib.parse.urlparse(url).hostname or "").lower().rstrip(".")
    except Exception:
        return ""
    for domain, label in _MEDIATHEK_DOMAIN_CHANNEL_MAP.items():
        if hostname == domain or hostname.endswith("." + domain):
            return label
    return ""


_MEDIATHEK_TRAILING_SUFFIX_RE = re.compile(
    r"(?:\s*(?:[-–—|•:])\s*|\s*\(\s*)"
    r"(?:ARD\s+Mediathek|Das\s+Erste|ARD|ZDFmediathek|ZDF\s+Mediathek|ZDF|ARTE\s+Mediathek|ARTE|"
    r"3sat[\s-]+Mediathek|3sat|Phoenix|KiKA|BR\s+Mediathek|BR|NDR|WDR|SWR|MDR|hr-fernsehen|rbb|"
    r"SR\s+Mediathek|ORF\s+ON|ORF-TVthek|ORF|Play\s+SRF|SRF|MediathekViewWeb|"
    r"Sendung\s+verpasst\??|hier\s+anschauen|ganze\s+Folge|ganze\s+Doku|Die\s+ganze\s+Doku|"
    r"Jetzt\s+streamen!?|im\s+Livestream|Livestream|Stream|Video)\s*\)?\s*$",
    re.IGNORECASE,
)


def _clean_mediathek_single_title(raw_title):
    """Strip broadcaster/platform suffixes while preserving genuine subtitles (ROADMAP #47)."""
    if not raw_title:
        return ""
    title = re.sub(r"^Vorschau:\s*", "", re.sub(r"\s+", " ", _html.unescape(str(raw_title))).strip(), flags=re.IGNORECASE).strip()
    for _ in range(5):
        updated = _MEDIATHEK_TRAILING_SUFFIX_RE.sub("", title).strip()
        if not updated or updated == title:
            break
        title = updated
    return title.strip(" -–—|•")


def _parse_iso8601_duration(value):
    if value is None:
        return None
    if isinstance(value, (int, float)):
        return int(value) if value > 0 else None
    text = str(value).strip().upper()
    if text.isdigit():
        return int(text) if int(text) > 0 else None
    match = re.match(r"^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$", text)
    if not match:
        return None
    total = int(round(
        int(match.group(1) or 0) * 86400 + int(match.group(2) or 0) * 3600
        + int(match.group(3) or 0) * 60 + float(match.group(4) or 0.0)
    ))
    return total if total > 0 else None


def _extract_iso_date(raw_date):
    if not raw_date:
        return "", ""
    text = str(raw_date).strip()
    iso_m = re.search(r"(?<!\d)((?:19|20)\d{2})-(\d{2})-(\d{2})(?!\d)", text)
    if iso_m:
        return f"{iso_m.group(1)}-{iso_m.group(2)}-{iso_m.group(3)}", iso_m.group(1)
    de_m = re.search(r"(?<!\d)(\d{2})\.(\d{2})\.((?:19|20)\d{2})(?!\d)", text)
    if de_m:
        return f"{de_m.group(3)}-{de_m.group(2)}-{de_m.group(1)}", de_m.group(3)
    yr_m = re.search(r"(?<!\d)((?:19|20)\d{2})(?!\d)", text)
    return ("", yr_m.group(1)) if yr_m else ("", "")


def _extract_meta_tag_content(html_text, attr_names):
    wanted = {n.lower() for n in attr_names}
    for tag_m in re.finditer(r"<meta\b[^>]*>", html_text or "", re.IGNORECASE | re.DOTALL):
        tag = tag_m.group(0)
        key_m = re.search(r"""\b(?:property|name)\s*=\s*(?:"([^"]*)"|'([^']*)')""", tag, re.IGNORECASE)
        if not key_m:
            continue
        key_val = (key_m.group(1) if key_m.group(1) is not None else key_m.group(2) or "").strip().lower()
        if key_val not in wanted:
            continue
        cnt_m = re.search(r"""\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')""", tag, re.IGNORECASE | re.DOTALL)
        if cnt_m:
            raw_val = cnt_m.group(1) if cnt_m.group(1) is not None else cnt_m.group(2)
            cleaned = re.sub(r"\s+", " ", _html.unescape(raw_val or "")).strip()
            if cleaned:
                return cleaned
    return ""


def _extract_jsonld_video_info(html_text, max_depth=6):
    """Fault-tolerantly parse application/ld+json blocks for VideoObject/Movie/TVEpisode (depth <= 6)."""
    target_types = {"videoobject", "movie", "tvepisode"}
    found = {}

    def _matches_type(raw_type):
        if isinstance(raw_type, str):
            return raw_type.strip().lower() in target_types
        return isinstance(raw_type, list) and any(isinstance(t, str) and t.strip().lower() in target_types for t in raw_type)

    def _extract_name(val):
        if isinstance(val, str):
            return val.strip()
        if isinstance(val, dict):
            return str(val.get("name") or "").strip()
        if isinstance(val, list):
            return next((n for n in (_extract_name(e) for e in val) if n), "")
        return ""

    def _walk(node, depth):
        if depth > max_depth or node is None:
            return
        if isinstance(node, list):
            for item in node:
                _walk(item, depth + 1)
            return
        if not isinstance(node, dict):
            return
        if _matches_type(node.get("@type")):
            if not found.get("title") and isinstance(node.get("name") or node.get("headline"), str):
                found["title"] = (node.get("name") or node.get("headline")).strip()
            if not found.get("plot") and isinstance(node.get("description"), str) and node["description"].strip():
                found["plot"] = re.sub(r"\s+", " ", _html.unescape(node["description"])).strip()
            if not found.get("release_date") and not found.get("year"):
                for dk in ("uploadDate", "datePublished", "dateCreated", "releaseDate"):
                    rel_d, yr = _extract_iso_date(node.get(dk))
                    if rel_d or yr:
                        found["release_date"], found["year"] = rel_d, yr
                        break
            if found.get("duration_seconds") is None and node.get("duration") is not None:
                dur = _parse_iso8601_duration(node.get("duration"))
                if dur is not None:
                    found["duration_seconds"] = dur
            if not found.get("channel"):
                for pk in ("publisher", "provider", "author"):
                    pub = _extract_name(node.get(pk))
                    if pub:
                        found["channel"] = pub
                        break
            if not found.get("genres") and node.get("genre"):
                rg = node["genre"]
                genres = [rg.strip()] if isinstance(rg, str) and rg.strip() else (
                    [str(g).strip() for g in rg if isinstance(g, str) and g.strip()] if isinstance(rg, list) else []
                )
                if genres:
                    found["genres"] = genres
        if "@graph" in node:
            _walk(node["@graph"], depth + 1)
        for k, v in node.items():
            if k != "@graph" and isinstance(v, (dict, list)):
                _walk(v, depth + 1)

    for match in re.finditer(r"""<script\b[^>]*type\s*=\s*(?:"application/ld\+json"|'application/ld\+json')[^>]*>(.*?)</script>""", html_text or "", re.IGNORECASE | re.DOTALL):
        try:
            _walk(json.loads((match.group(1) or "").strip()), 0)
        except Exception:
            continue
    return found


def _mediathek_url_path_heuristic(val):
    try:
        parsed = urllib.parse.urlparse(val)
        path_parts = [p for p in parsed.path.split('/') if p]
        if path_parts:
            if "ardmediathek.de" in parsed.netloc and "sendung" in path_parts:
                idx = path_parts.index("sendung")
                if idx + 1 < len(path_parts):
                    return path_parts[idx + 1].replace("-", " ").title()
            last_part = path_parts[-1]
            if len(path_parts) > 1 and (last_part.isdigit() or len(last_part) > 30):
                last_part = path_parts[-2]
            return re.sub(r'-\d+$', '', last_part).replace("-", " ").title()
    except Exception as e:
        print(f"[resolve_mediathek_url_topic] Heuristics failed for {val}: {e}", file=sys.stderr)
    return None


def resolve_mediathek_url_metadata(url):
    """Resolve rich metadata (subtitle-preserving title, plot, date, channel, duration) from a Mediathek URL."""
    if not isinstance(url, str) or not _is_supported_mediathek_url(url):
        return None
    val = url.strip()
    try:
        html_text = _fetch_mediathek_html_safe(val, max_bytes=MAX_HTML_RESPONSE_BYTES, max_redirects=3, timeout=5)
    except ValueError as exc:
        log_message(f"⚠️ [Mediathek URL] Abruf blockiert ({val}): {exc}")
        return None
    except Exception as exc:
        log_message(f"⚠️ [Mediathek URL] Abruf fehlgeschlagen ({val}): {exc}")
        fb = _mediathek_url_path_heuristic(val)
        return {
            "url": val, "title": fb, "plot": "", "year": "", "release_date": "",
            "channel": _infer_mediathek_channel_from_url(val), "duration_seconds": None, "genres": ["Dokumentarfilm"],
            "image_urls": [],
        } if fb else None

    jsonld = _extract_jsonld_video_info(html_text, max_depth=6)
    og_title = _clean_mediathek_single_title(_extract_meta_tag_content(html_text, ("og:title", "twitter:title")))
    jsonld_title = _clean_mediathek_single_title(jsonld.get("title", ""))
    t_match = re.search(r"<title[^>]*>(.*?)</title>", html_text, re.IGNORECASE | re.DOTALL)
    html_title = _clean_mediathek_single_title(t_match.group(1)) if t_match else ""
    title = og_title or jsonld_title or html_title or _mediathek_url_path_heuristic(val) or ""
    if not title:
        return None
    from gui.core.collection_matcher import split_showcase_prefix
    showcase_prefix, title = split_showcase_prefix(title)

    og_desc = _extract_meta_tag_content(html_text, ("og:description", "twitter:description"))
    jsonld_plot = str(jsonld.get("plot") or "").strip()
    plot = jsonld_plot if (jsonld_plot and len(jsonld_plot) >= len(og_desc)) else (
        og_desc or jsonld_plot or _extract_meta_tag_content(html_text, ("description",))
    )
    channel = (
        str(jsonld.get("channel") or "").strip()
        or _extract_meta_tag_content(html_text, ("og:site_name",))
        or _infer_mediathek_channel_from_url(val)
    )
    if channel.lower() in ("zdfmediathek", "ard mediathek", "arte mediathek", "3sat-mediathek"):
        channel = _infer_mediathek_channel_from_url(val) or channel
    release_date = str(jsonld.get("release_date") or "").strip()
    year = str(jsonld.get("year") or "").strip() or (release_date[:4] if len(release_date) >= 4 else "")
    image_urls = _extract_mediathek_image_urls_from_html(html_text, base_url=val)
    return {
        "url": val, "title": title, "plot": plot, "year": year, "release_date": release_date,
        "channel": channel, "duration_seconds": jsonld.get("duration_seconds"),
        "genres": list(jsonld.get("genres") or ["Dokumentarfilm"]),
        "image_urls": image_urls,
        **({"showcase_prefix": showcase_prefix} if showcase_prefix else {}),
    }


def _cache_put_mediathek_item(item_id, item_data):
    if not item_id or not isinstance(item_data, dict):
        return
    now = time.monotonic()
    with _MEDIATHEK_ITEM_CACHE_LOCK:
        _MEDIATHEK_ITEM_CACHE[item_id] = (now, dict(item_data))
        _MEDIATHEK_ITEM_CACHE.move_to_end(item_id)
        while len(_MEDIATHEK_ITEM_CACHE) > _MEDIATHEK_ITEM_CACHE_MAX:
            _MEDIATHEK_ITEM_CACHE.popitem(last=False)


def _cache_get_mediathek_item(item_id):
    if not item_id:
        return None
    now = time.monotonic()
    with _MEDIATHEK_ITEM_CACHE_LOCK:
        entry = _MEDIATHEK_ITEM_CACHE.get(item_id)
        if entry is None:
            return None
        ts, data = entry
        if (now - ts) > _MEDIATHEK_ITEM_CACHE_TTL:
            _MEDIATHEK_ITEM_CACHE.pop(item_id, None)
            return None
        _MEDIATHEK_ITEM_CACHE.move_to_end(item_id)
        return dict(data)


def _b64url_encode(raw_bytes):
    return _base64.urlsafe_b64encode(raw_bytes).decode("ascii").rstrip("=")


def _b64url_decode(token):
    return _base64.urlsafe_b64decode((token + "=" * (-len(token) % 4)).encode("ascii"))


def _encode_mediathek_url_id(url):
    return f"mediathek_item:url:{_b64url_encode(url.strip().encode('utf-8'))}"


def _decode_mediathek_url_id(item_id):
    if not isinstance(item_id, str) or not item_id.startswith("mediathek_item:url:"):
        return None
    token = item_id[len("mediathek_item:url:"):]
    try:
        return _b64url_decode(token).decode("utf-8") if token else None
    except Exception:
        return None


def _encode_mediathek_api_id(channel, topic, title, release_date=""):
    payload = [
        str(channel or "").strip(),
        str(topic or "").strip(),
        str(title or "").strip(),
        str(release_date or "").strip(),
    ]
    return f"mediathek_item:api:{_b64url_encode(json.dumps(payload, ensure_ascii=False, separators=(',', ':')).encode('utf-8'))}"


def _decode_mediathek_api_id(item_id):
    if not isinstance(item_id, str) or not item_id.startswith("mediathek_item:api:"):
        return None
    token = item_id[len("mediathek_item:api:"):]
    try:
        data = json.loads(_b64url_decode(token).decode("utf-8")) if token else None
        if isinstance(data, list) and len(data) >= 3:
            return {"channel": str(data[0] or "").strip(), "topic": str(data[1] or "").strip(), "title": str(data[2] or "").strip(), "release_date": str(data[3] or "").strip() if len(data) > 3 else ""}
        if isinstance(data, dict):
            return {"channel": str(data.get("channel") or data.get("c") or "").strip(), "topic": str(data.get("topic") or data.get("t") or "").strip(), "title": str(data.get("title") or data.get("n") or "").strip(), "release_date": str(data.get("release_date") or data.get("d") or "").strip()}
    except Exception:
        return None
    return None


def register_mediathek_url_item(url, metadata):
    item_id = _encode_mediathek_url_id(url)
    item = dict(metadata or {})
    item.update({"id": item_id, "url": url.strip()})
    item.setdefault("genres", ["Dokumentarfilm"])
    _cache_put_mediathek_item(item_id, item)
    return item_id


def _fallback_info_from_mediathek_id(item_id):
    decoded = _decode_mediathek_api_id(item_id) if isinstance(item_id, str) else None
    if not decoded:
        return {}
    topic, raw_title = decoded.get("topic", ""), decoded.get("title", "")
    title = f"{topic} – {raw_title}" if (topic and raw_title and topic.lower() != raw_title.lower()) else (raw_title or topic)
    return {"title": title, "channel": decoded.get("channel", ""), "release_date": decoded.get("release_date", "")}


def _normalize_mediathek_dedup_key(text):
    return re.sub(r"\s+", " ", str(text or "").strip().lower())


def _query_mediathekviewweb(queries, size=50, context=""):
    payload = {"queries": queries, "sortBy": "timestamp", "sortOrder": "desc", "future": True, "offset": 0, "size": size}
    return fetch_json_with_retry(
        lambda: urllib.request.Request(
            "https://mediathekviewweb.de/api/query",
            data=json.dumps(payload).encode("utf-8"),
            headers={"Content-Type": "application/json", "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"},
            method="POST",
        ),
        timeout=10,
        context=context,
    )


def _build_mediathek_item_record(raw_item):
    channel = str(raw_item.get("channel") or "Mediathek").strip()
    topic = str(raw_item.get("topic") or "").strip()
    raw_title = str(raw_item.get("title") or topic).strip()
    if not raw_title:
        return None
    release_date, year = "", ""
    if raw_item.get("timestamp") is not None:
        try:
            release_date = _datetime.datetime.fromtimestamp(int(raw_item["timestamp"]), tz=_datetime.timezone.utc).strftime("%Y-%m-%d")
            year = release_date[:4]
        except Exception:
            pass
    duration_seconds = None
    if raw_item.get("duration") is not None:
        try:
            dur_val = int(round(float(raw_item["duration"])))
            duration_seconds = dur_val if dur_val > 0 else None
        except (ValueError, TypeError):
            pass
    full_title = f"{topic} – {raw_title}" if (topic and topic.lower() != raw_title.lower()) else raw_title
    item_id = _encode_mediathek_api_id(channel, topic, raw_title, release_date)
    from gui.core.collection_matcher import KNOWN_SHOWCASE_PREFIXES
    showcase_prefix = next((k for k in KNOWN_SHOWCASE_PREFIXES if topic and k.casefold() == topic.casefold()), None)
    return {
        "id": item_id, "name": f"{full_title} [{channel}]", "title": full_title,
        "topic": topic, "raw_title": raw_title, "plot": str(raw_item.get("description") or "").strip(),
        "channel": channel, "release_date": release_date, "year": year,
        "duration_seconds": duration_seconds, "url_website": str(raw_item.get("url_website") or "").strip(),
        "genres": ["Dokumentarfilm"],
        **({"showcase_prefix": showcase_prefix} if showcase_prefix else {}),
    }


def search_mediathek_items(query):
    """Search MediathekViewWeb on individual broadcast item level (for Dokus/Movies)."""
    query_clean = str(query or "").strip()
    if not query_clean:
        return []
    try:
        res_data = _query_mediathekviewweb([{"fields": ["title", "topic"], "query": query_clean}], size=50, context=f"Mediathek Einzelsendungen '{query_clean}'")
    except Exception as exc:
        log_message(f"⚠️ [Mediathek Einzelsendungen] Suche fehlgeschlagen ('{query_clean}'): {exc}")
        return []

    results, dedup_map = [], {}
    for raw_item in res_data.get("result", {}).get("results", []):
        rec = _build_mediathek_item_record(raw_item)
        if not rec:
            continue
        key = (rec["channel"].lower(), _normalize_mediathek_dedup_key(rec["topic"]), _normalize_mediathek_dedup_key(rec["raw_title"]), rec["release_date"])
        if key in dedup_map:
            existing = dedup_map[key]
            changed = False
            if len(rec["plot"]) > len(existing["plot"]):
                existing["plot"] = rec["plot"]
                changed = True
            if existing["duration_seconds"] is None and rec["duration_seconds"] is not None:
                existing["duration_seconds"] = rec["duration_seconds"]
                changed = True
            if changed:
                _cache_put_mediathek_item(existing["id"], existing)
            continue
        dedup_map[key] = rec
        _cache_put_mediathek_item(rec["id"], rec)
        results.append({
            "id": rec["id"], "name": rec["name"], "provider": "mediathek",
            "channel": rec["channel"], "release_date": rec["release_date"],
            "year": rec["year"], "duration_seconds": rec["duration_seconds"],
        })
    return results


def _resolve_mediathek_item(item_id):
    """Resolve a mediathek_item:url:... or mediathek_item:api:... ID via cache or deterministic re-lookup."""
    cached = _cache_get_mediathek_item(item_id)
    if cached is not None:
        return cached, None
    if isinstance(item_id, str) and item_id.startswith("mediathek_item:url:"):
        url = _decode_mediathek_url_id(item_id)
        if not url or not _is_supported_mediathek_url(url):
            return None, f"Ungültige oder nicht erlaubte Mediathek-URL-ID: {item_id}"
        resolved = resolve_mediathek_url_metadata(url)
        if not resolved:
            return None, f"Mediathek-URL konnte nicht erneut aufgelöst werden: {url}"
        resolved["id"] = item_id
        _cache_put_mediathek_item(item_id, resolved)
        return resolved, None
    if isinstance(item_id, str) and item_id.startswith("mediathek_item:api:"):
        decoded = _decode_mediathek_api_id(item_id)
        if not decoded or not (decoded.get("title") or decoded.get("topic")):
            return None, f"Ungültige Mediathek-Item-ID: {item_id}"
        ch, tp, ti, rd = decoded["channel"], decoded["topic"], decoded["title"], decoded["release_date"]
        queries = []
        if ti: queries.append({"fields": ["title"], "query": ti})
        if tp and tp.lower() != ti.lower(): queries.append({"fields": ["topic"], "query": tp})
        if ch: queries.append({"fields": ["channel"], "query": ch})
        try:
            res_data = _query_mediathekviewweb(queries, size=25, context=f"Mediathek Re-Lookup '{ti or tp}'")
        except Exception as exc:
            log_message(f"⚠️ [Mediathek Re-Lookup] Abruf fehlgeschlagen ({item_id}): {exc}")
            return None, f"Mediathek-API nicht erreichbar: {exc}"
        matched_rec = None
        n_ch = ch.lower()
        n_tp = _normalize_mediathek_dedup_key(tp)
        n_ti = _normalize_mediathek_dedup_key(ti)
        for cand in res_data.get("result", {}).get("results", []):
            rec = _build_mediathek_item_record(cand)
            if not rec:
                continue
            if (
                (n_ch and rec["channel"].lower() != n_ch)
                or _normalize_mediathek_dedup_key(rec["topic"]) != n_tp
                or _normalize_mediathek_dedup_key(rec["raw_title"]) != n_ti
                or rec["release_date"] != rd
            ):
                continue
            if matched_rec is None:
                matched_rec = rec
            else:
                if len(rec["plot"]) > len(matched_rec["plot"]):
                    matched_rec["plot"] = rec["plot"]
                if matched_rec["duration_seconds"] is None and rec["duration_seconds"] is not None:
                    matched_rec["duration_seconds"] = rec["duration_seconds"]
        if matched_rec is None:
            return None, f"Mediathek-Sendung nicht mehr gefunden ({ti or tp})"
        matched_rec["id"] = item_id
        _cache_put_mediathek_item(item_id, matched_rec)
        return matched_rec, None
    return None, f"Unbekanntes Mediathek-ID-Format: {item_id}"


def resolve_mediathek_url_topic(url_or_topic):
    if not isinstance(url_or_topic, str):
        return url_or_topic

    val = url_or_topic.strip()
    if not (val.startswith("http://") or val.startswith("https://")):
        return val

    # 1. Try Scraping using strict SSRF-/redirect-/size-bounded helper (only for whitelisted domains & public IPs)
    try:
        html = _fetch_mediathek_html_safe(
            val,
            max_bytes=MAX_HTML_RESPONSE_BYTES,
            max_redirects=3,
            timeout=5,
        )

        title_match = re.search(r"<title[^>]*>(.*?)</title>", html, re.IGNORECASE | re.DOTALL)
        if title_match:
            raw_title = re.sub(r"\s+", " ", _html.unescape(title_match.group(1))).strip()

            # Apply title cleanup logic
            # Remove "Vorschau:" prefix
            title = re.sub(r"^Vorschau:\s*", "", raw_title, flags=re.IGNORECASE)

            # Remove explicit sender suffixes
            for suffix in [" - ZDFmediathek", " - ARD Mediathek", " - ZDF", " - ARD", " | ARD Mediathek", " | ZDFmediathek"]:
                if title.endswith(suffix):
                    title = title[:-len(suffix)].strip()

            # Split only on separators with spaces
            for sep in [" - ", " | ", " • "]:
                if sep in title:
                    title = title.split(sep)[0].strip()

            if title:
                return title
    except Exception as e:
        print(f"[resolve_mediathek_url_topic] Scraping failed for {val}: {e}", file=sys.stderr)

    # 2. Heuristics fallback (URL path parsing)
    heuristic_title = _mediathek_url_path_heuristic(val)
    if heuristic_title:
        return heuristic_title

    if val.startswith("http://") or val.startswith("https://"):
        return None
    return val


def search_mediathek(query):
    url = "https://mediathekviewweb.de/api/query"
    payload = {
        "queries": [
            {
                "fields": ["title", "topic"],
                "query": query
            }
        ],
        "sortBy": "timestamp",
        "sortOrder": "desc",
        "future": True,
        "offset": 0,
        "size": 50
    }

    try:
        res_data = fetch_json_with_retry(
            lambda: urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"
                },
                method="POST"
            ),
            timeout=10,
            context=f"Mediathek Suche '{query}'",
        )
        results = []
        seen_topics = set()
        for item in res_data.get("result", {}).get("results", []):
            topic = item.get("topic") or item.get("title")
            if not topic: continue
            topic_clean = topic.strip()
            if topic_clean not in seen_topics:
                seen_topics.add(topic_clean)
                channel = item.get("channel", "Mediathek")
                results.append({
                    "id": topic_clean,
                    "name": f"{topic_clean} [{channel}]",
                    "provider": "mediathek"
                })
        return results
    except Exception as e:
        print(f"[search_mediathek] Error: {e}", file=sys.stderr)
        return []

def fetch_mediathek_episodes(topic):
    is_query_search = False
    if topic.startswith("url_mediathek:"):
        topic = topic.split("url_mediathek:", 1)[1]
        is_query_search = True

    if topic.startswith("http://") or topic.startswith("https://"):
        resolved = resolve_mediathek_url_topic(topic)
        if resolved:
            topic = resolved
            is_query_search = True
        else:
            print(f"[fetch_mediathek_episodes] Skipping episode sync: URL {topic} could not be resolved to a topic", file=sys.stderr)
            return {}

    url = "https://mediathekviewweb.de/api/query"
    payload = {
        "queries": [
            {
                "fields": ["topic"] if not is_query_search else ["title", "topic"],
                "query": topic,
                "exact": not is_query_search
            }
        ],
        "sortBy": "timestamp",
        "sortOrder": "asc",
        "future": True,
        "offset": 0,
        "size": 100
    }

    try:
        res_data = fetch_json_with_retry(
            lambda: urllib.request.Request(
                url,
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Content-Type": "application/json",
                    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"
                },
                method="POST"
            ),
            timeout=10,
            context=f"Mediathek Episoden '{topic}'",
        )
        episodes = {}
        results = res_data.get("result", {}).get("results", [])

        if not results:
            payload["queries"][0]["exact"] = False
            res_data = fetch_json_with_retry(
                lambda: urllib.request.Request(
                    url,
                    data=json.dumps(payload).encode("utf-8"),
                    headers={
                        "Content-Type": "application/json",
                        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"
                    },
                    method="POST"
                ),
                timeout=10,
                context=f"Mediathek Episoden Fallback '{topic}'",
            )
            results = res_data.get("result", {}).get("results", [])

        for idx, item in enumerate(results):
            title = item.get("title") or f"Folge {idx+1}"
            date_str = ""
            ts = item.get("timestamp")
            if ts:
                try:
                    import datetime
                    date_str = datetime.datetime.fromtimestamp(ts).strftime("%Y-%m-%d")
                except Exception:
                    pass

            ep_num = str(idx + 1)
            episodes[ep_num] = {
                "title": title.replace('/', '-').replace(':', '').strip(),
                "date": date_str,
                "plot": item.get("description", "")
            }
        return episodes
    except Exception as e:
        print(f"[fetch_mediathek_episodes] Error: {e}", file=sys.stderr)
        return {}


# --- Ephemeral Artwork Staging Store, IP-Pinned Broadcaster Fetch & Doku Artwork Pipeline (ROADMAP #108) ---

import contextlib as _contextlib
import copy as _copy
import hashlib as _hashlib
import http.client as _http_client
import secrets as _secrets
import shutil as _shutil
import ssl as _ssl
import stat as _stat
import struct as _struct
import tempfile as _tempfile
import urllib.error as _urllib_error

ARTWORK_STAGE_DIR = os.path.join(_tempfile.gettempdir(), "mw_artwork_stage")
MAX_STAGED_FILES = 200
MAX_STAGED_BYTES = 150 * 1024 * 1024  # 150 MiB
STAGED_TTL_SECONDS = 86400  # 24 h
_STAGED_ID_RE = re.compile(r"^[a-f0-9]{32}$")
_STAGED_FILENAME_RE = re.compile(r"^([a-f0-9]{32})(\.jpg|\.png)$")
_STAGED_EXT_TO_MIME = {".jpg": "image/jpeg", ".png": "image/png"}
_STAGED_ARTWORK_LOCK = _threading.Lock()
_STAGED_ARTWORK_REGISTRY = _collections.OrderedDict()
_STAGED_ARTWORK_TOTAL_BYTES = 0
_STAGED_ARTWORK_INITIALIZED_DIR = None
_DOKU_ARTWORK_CACHE = _collections.OrderedDict()
_DOKU_ARTWORK_CACHE_MAX = 64
_DOKU_INFLIGHT_LOCKS = {}


def _ensure_staged_dir_initialized_locked():
    """Ensure the ephemeral staging directory exists (0o700), sweep stale/stray files, and adopt surviving entries."""
    global _STAGED_ARTWORK_INITIALIZED_DIR, _STAGED_ARTWORK_TOTAL_BYTES
    stage_dir = ARTWORK_STAGE_DIR
    os.makedirs(stage_dir, mode=0o700, exist_ok=True)
    try:
        os.chmod(stage_dir, 0o700)
    except OSError:
        pass
    if _STAGED_ARTWORK_INITIALIZED_DIR != stage_dir:
        now_wall = time.time()
        now_mono = time.monotonic()
        adopted = []
        try:
            real_stage = os.path.realpath(stage_dir)
            for fname in os.listdir(stage_dir):
                fpath = os.path.join(stage_dir, fname)
                try:
                    if os.path.islink(fpath):
                        continue
                    st = os.lstat(fpath)
                    if not _stat.S_ISREG(st.st_mode):
                        continue
                    age = now_wall - st.st_mtime
                    match = _STAGED_FILENAME_RE.fullmatch(fname)
                    if age > STAGED_TTL_SECONDS or match is None or st.st_size <= 0 or st.st_size > MAX_STAGED_BYTES:
                        os.remove(fpath)
                        continue
                    real_file = os.path.realpath(fpath)
                    if os.path.commonpath([real_stage, real_file]) != real_stage:
                        continue
                    cid, ext = match.group(1), match.group(2)
                    adopted.append((st.st_mtime, cid, ext, real_file, st.st_size, max(0.0, age)))
                except (OSError, ValueError):
                    pass
        except OSError:
            pass
        adopted.sort(key=lambda item: (item[0], item[1]))
        for _, cid, ext, real_file, fsize, age in adopted:
            if cid in _STAGED_ARTWORK_REGISTRY:
                continue
            _STAGED_ARTWORK_REGISTRY[cid] = {
                "id": cid, "path": real_file, "ext": ext,
                "content_type": _STAGED_EXT_TO_MIME[ext], "size": fsize,
                "width": 0, "height": 0, "created_at": now_mono - age,
            }
            _STAGED_ARTWORK_TOTAL_BYTES += fsize
        while _STAGED_ARTWORK_REGISTRY and (
            len(_STAGED_ARTWORK_REGISTRY) > MAX_STAGED_FILES
            or _STAGED_ARTWORK_TOTAL_BYTES > MAX_STAGED_BYTES
        ):
            _, entry = _STAGED_ARTWORK_REGISTRY.popitem(last=False)
            _STAGED_ARTWORK_TOTAL_BYTES = max(0, _STAGED_ARTWORK_TOTAL_BYTES - entry["size"])
            _unlink_quiet(entry["path"])
        _STAGED_ARTWORK_INITIALIZED_DIR = stage_dir
    return stage_dir


def _unlink_quiet(path):
    try:
        if path and os.path.exists(path):
            os.remove(path)
    except OSError:
        pass


def _sweep_expired_staged_locked(now_mono):
    global _STAGED_ARTWORK_TOTAL_BYTES
    for cid in [k for k, e in _STAGED_ARTWORK_REGISTRY.items() if (now_mono - e["created_at"]) > STAGED_TTL_SECONDS]:
        entry = _STAGED_ARTWORK_REGISTRY.pop(cid, None)
        if entry:
            _STAGED_ARTWORK_TOTAL_BYTES = max(0, _STAGED_ARTWORK_TOTAL_BYTES - entry["size"])
            _unlink_quiet(entry["path"])


def _evict_staged_if_needed_locked(incoming_bytes):
    global _STAGED_ARTWORK_TOTAL_BYTES
    while _STAGED_ARTWORK_REGISTRY and (
        len(_STAGED_ARTWORK_REGISTRY) >= MAX_STAGED_FILES
        or (_STAGED_ARTWORK_TOTAL_BYTES + incoming_bytes) > MAX_STAGED_BYTES
    ):
        _, entry = _STAGED_ARTWORK_REGISTRY.popitem(last=False)
        _STAGED_ARTWORK_TOTAL_BYTES = max(0, _STAGED_ARTWORK_TOTAL_BYTES - entry["size"])
        _unlink_quiet(entry["path"])


def _stage_artwork_commit(write_part_fn, size, ext=".jpg", width=0, height=0):
    global _STAGED_ARTWORK_TOTAL_BYTES
    norm_ext = ".jpg" if str(ext or ".jpg").lower() == ".jpeg" else str(ext or ".jpg").lower()
    if norm_ext not in _STAGED_EXT_TO_MIME:
        raise ValueError(f"Nicht unterstützte Staged-Bildendung: {ext}")
    if size <= 0 or size > MAX_STAGED_BYTES:
        raise ValueError("Ungültige Dateigröße für Staging.")

    candidate_id = _secrets.token_hex(16)
    now_mono = time.monotonic()
    with _STAGED_ARTWORK_LOCK:
        stage_dir = _ensure_staged_dir_initialized_locked()
        _sweep_expired_staged_locked(now_mono)
        _evict_staged_if_needed_locked(size)
        target_path = os.path.join(stage_dir, f"{candidate_id}{norm_ext}")
        part_path = f"{target_path}.part"
        try:
            write_part_fn(part_path)
            os.replace(part_path, target_path)
            try:
                os.chmod(target_path, 0o600)
            except OSError:
                pass
        except Exception:
            _unlink_quiet(part_path)
            raise
        entry = {
            "id": candidate_id, "path": os.path.realpath(target_path), "ext": norm_ext,
            "content_type": _STAGED_EXT_TO_MIME[norm_ext], "size": size,
            "width": int(width or 0), "height": int(height or 0), "created_at": now_mono,
        }
        _STAGED_ARTWORK_REGISTRY[candidate_id] = entry
        _STAGED_ARTWORK_REGISTRY.move_to_end(candidate_id)
        _STAGED_ARTWORK_TOTAL_BYTES += size
        return dict(entry)


def stage_artwork_bytes(raw_bytes, ext=".jpg", width=0, height=0):
    """Store validated image bytes in the ephemeral staging store under an opaque 32-hex ID."""
    if not isinstance(raw_bytes, (bytes, bytearray)) or not raw_bytes:
        raise ValueError("Leere Bilddaten können nicht gestaged werden.")
    def _write(part_path):
        with open(part_path, "wb") as fh:
            fh.write(raw_bytes)
    return _stage_artwork_commit(_write, len(raw_bytes), ext=ext, width=width, height=height)


def stage_artwork_file(source_path, ext=".jpg", width=0, height=0):
    """Copy a validated/re-encoded image file into the ephemeral staging store."""
    if not source_path or not os.path.isfile(source_path):
        raise ValueError("Quellbild für Staging existiert nicht.")
    return _stage_artwork_commit(
        lambda part_path: _shutil.copyfile(source_path, part_path),
        os.path.getsize(source_path), ext=ext, width=width, height=height,
    )


def get_staged_artwork_entry(candidate_id):
    """Look up a staged artwork entry by strict 32-hex ID with realpath confinement."""
    global _STAGED_ARTWORK_TOTAL_BYTES
    if not isinstance(candidate_id, str) or not _STAGED_ID_RE.fullmatch(candidate_id):
        return None
    now_mono = time.monotonic()
    with _STAGED_ARTWORK_LOCK:
        _ensure_staged_dir_initialized_locked()
        _sweep_expired_staged_locked(now_mono)
        entry = _STAGED_ARTWORK_REGISTRY.get(candidate_id)
        if entry is None:
            return None
        try:
            real_stage = os.path.realpath(ARTWORK_STAGE_DIR)
            real_file = os.path.realpath(entry["path"])
            confined = os.path.commonpath([real_stage, real_file]) == real_stage and os.path.isfile(real_file)
        except (OSError, ValueError):
            confined = False
        if not confined:
            removed = _STAGED_ARTWORK_REGISTRY.pop(candidate_id, None)
            if removed:
                _STAGED_ARTWORK_TOTAL_BYTES = max(0, _STAGED_ARTWORK_TOTAL_BYTES - removed["size"])
            return None
        _STAGED_ARTWORK_REGISTRY.move_to_end(candidate_id)
        out = dict(entry)
        out["path"] = real_file
        return out


def _detect_image_magic(raw_bytes):
    """Detect genuine JPEG, PNG, or WebP magic bytes; reject SVG, HTML, GIF, and others."""
    if not isinstance(raw_bytes, (bytes, bytearray)) or len(raw_bytes) < 12:
        return None
    if raw_bytes.startswith(b"\xff\xd8\xff"):
        return ".jpg"
    if raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png"
    if raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP":
        return ".webp"
    return None


def _parse_image_dimensions(raw_bytes):
    """Pure-Python header dimension parser for PNG (IHDR), WebP (VP8/VP8L/VP8X), and JPEG (length-skipping APP0..15)."""
    fmt = _detect_image_magic(raw_bytes)
    if fmt is None:
        return None
    data, length = bytes(raw_bytes), len(raw_bytes)
    if fmt == ".png":
        if length < 24 or _struct.unpack(">I", data[8:12])[0] != 13 or data[12:16] != b"IHDR":
            return None
        w, h = _struct.unpack(">II", data[16:24])
        return (w, h) if (w > 0 and h > 0) else None
    if fmt == ".webp":
        if length < 24:
            return None
        cid = data[12:16]
        if cid == b"VP8X" and length >= 30:
            w, h = 1 + int.from_bytes(data[24:27], "little"), 1 + int.from_bytes(data[27:30], "little")
            return (w, h) if (w > 0 and h > 0) else None
        if cid == b"VP8L" and length >= 25 and data[20] == 0x2F:
            bits = _struct.unpack("<I", data[21:25])[0]
            w, h = (bits & 0x3FFF) + 1, ((bits >> 14) & 0x3FFF) + 1
            return (w, h) if (w > 0 and h > 0) else None
        if cid == b"VP8 " and length >= 30 and data[23:26] == b"\x9d\x01\x2a":
            rw, rh = _struct.unpack("<HH", data[26:30])
            w, h = rw & 0x3FFF, rh & 0x3FFF
            return (w, h) if (w > 0 and h > 0) else None
        return None

    # JPEG segment scanner: jumps APP0..APP15 by declared length to avoid EXIF thumbnail SOF0 spoofing
    sof_markers = {0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF}
    pos = 2
    while pos < length and data[pos] == 0xFF:
        while pos < length and data[pos] == 0xFF:
            pos += 1
        if pos >= length:
            break
        marker = data[pos]
        pos += 1
        if marker in (0x00, 0x01, 0xD8) or (0xD0 <= marker <= 0xD7):
            continue
        if marker in (0xD9, 0xDA) or pos + 2 > length:
            break
        seg_len = _struct.unpack(">H", data[pos:pos + 2])[0]
        if seg_len < 2 or pos + seg_len > length:
            break
        if marker in sof_markers:
            if seg_len < 7:
                return None
            h, w = _struct.unpack(">HH", data[pos + 3:pos + 7])
            return (w, h) if (w > 0 and h > 0) else None
        pos += seg_len
    return None


def _detect_image_format_and_dimensions(raw_bytes):
    """Detect genuine JPEG/PNG/WebP format and dimensions; returns ('jpeg'|'png'|'webp', w, h) or (None, 0, 0)."""
    ext = _detect_image_magic(raw_bytes)
    if ext is None:
        return None, 0, 0
    dims = _parse_image_dimensions(raw_bytes)
    if not dims:
        return None, 0, 0
    fmt = {".jpg": "jpeg", ".png": "png", ".webp": "webp"}.get(ext)
    return fmt, int(dims[0]), int(dims[1])


def _meets_min_artwork_dimensions(width, height):
    """Orientation-aware minimum size check (>= 320 on long edge and >= 180 on short edge, e.g. 300x450 2:3 or 320x180 16:9)."""
    if not width or not height or width <= 0 or height <= 0:
        return False
    return max(width, height) >= MIN_ARTWORK_WIDTH and min(width, height) >= MIN_ARTWORK_HEIGHT


def _validate_image_bytes_for_reencode(raw_bytes, max_bytes=MAX_REMOTE_IMAGE_BYTES):
    """Verify magic bytes, byte bound, orientation-aware minimum dimensions, and pixel-flood cap (<= 36 MP)."""
    if not isinstance(raw_bytes, (bytes, bytearray)) or not raw_bytes:
        raise ValueError("Leere Bilddaten.")
    if len(raw_bytes) > max_bytes:
        raise ValueError(f"Bild überschreitet das Größenlimit ({max_bytes} Bytes).")
    ext = _detect_image_magic(raw_bytes)
    if ext is None:
        raise ValueError("Ungültiges Bildformat: Nur echte JPEG-, PNG- oder WebP-Daten erlaubt.")
    dims = _parse_image_dimensions(raw_bytes)
    if dims is None:
        raise ValueError("Bildabmessungen konnten nicht sicher aus dem Header gelesen werden.")
    width, height = dims
    if not _meets_min_artwork_dimensions(width, height):
        raise ValueError(f"Bild zu klein ({width}x{height}, mindestens {MIN_ARTWORK_WIDTH}x{MIN_ARTWORK_HEIGHT}).")
    if (width * height) > MAX_ARTWORK_PIXELS:
        raise ValueError(f"Bild überschreitet die maximale Pixelzahl ({width}x{height} > {MAX_ARTWORK_PIXELS} px).")
    return ext, width, height


def _is_hostname_in_domains(hostname, allowed_domains):
    host = (hostname or "").lower().rstrip(".")
    if isinstance(allowed_domains, frozenset):
        return bool(host) and host in allowed_domains
    return bool(host) and any(host == d or host.endswith("." + d) for d in allowed_domains)


class _DeadlineGuard:
    """Enforces a hard total wall-clock deadline by closing registered sockets/streams on expiry."""

    def __init__(self, deadline):
        self.deadline = float(deadline)
        self._lock = _threading.Lock()
        self._targets = []
        self._expired = False
        self._cancelled = False
        remaining = max(0.0, self.deadline - time.monotonic())
        self._timer = _threading.Timer(remaining, self._on_expire)
        self._timer.daemon = True
        self._timer.start()

    @property
    def expired(self):
        return self._expired or time.monotonic() >= self.deadline

    def remaining(self):
        rem = self.deadline - time.monotonic()
        if rem <= 0 or self._expired:
            raise TimeoutError("Gesamt-Zeitbudget überschritten.")
        return rem

    def register(self, obj):
        if obj is None:
            return
        should_abort = False
        with self._lock:
            if self._expired:
                should_abort = True
            elif not self._cancelled:
                self._targets.append(obj)
        if should_abort:
            self._abort_target(obj)

    @staticmethod
    def _abort_target(obj):
        try:
            if hasattr(obj, "shutdown"):
                obj.shutdown(_socket.SHUT_RDWR)
        except OSError:
            pass
        try:
            if hasattr(obj, "close"):
                obj.close()
        except Exception:
            pass

    def _on_expire(self):
        with self._lock:
            if self._cancelled:
                return
            self._expired = True
            targets = list(self._targets)
            self._targets.clear()
        for obj in targets:
            self._abort_target(obj)

    def cancel(self):
        with self._lock:
            self._cancelled = True
            self._targets.clear()
        self._timer.cancel()


def _resolve_addrinfo_with_deadline(hostname, port, deadline=None):
    """Resolve DNS bounded by a shared monotonic deadline without blocking past timeout."""
    if deadline is None:
        return _socket.getaddrinfo(hostname, port)
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise TimeoutError(f"DNS-Zeitbudget für '{hostname}' überschritten.")
    result_box, error_box = [], []

    def _worker():
        try:
            result_box.append(_socket.getaddrinfo(hostname, port))
        except Exception as exc:
            error_box.append(exc)

    worker = _threading.Thread(target=_worker, daemon=True)
    worker.start()
    worker.join(timeout=remaining)
    if worker.is_alive():
        raise TimeoutError(f"DNS-Auflösung für '{hostname}' überschreitet das Gesamt-Zeitbudget.")
    if error_box:
        raise error_box[0]
    return result_box[0] if result_box else []


def _validate_pinned_url(url, allowed_domains, allowed_schemes=("https",), deadline=None):
    """Validate URL syntax, allowlist, port, credentials, and all DNS IPs; return pinned IP."""
    if not isinstance(url, str) or len(url) > MAX_ARTWORK_URL_LENGTH or any(ord(c) < 0x20 or ord(c) == 0x7F for c in url):
        raise ValueError("Ungültige URL (Länge oder Steuerzeichen).")
    val = url.strip()
    if not val:
        raise ValueError("Leere URL.")
    parsed = urllib.parse.urlparse(val)
    scheme = parsed.scheme.lower()
    if scheme not in allowed_schemes:
        raise ValueError(f"Nicht erlaubtes URL-Schema: {scheme or '(leer)'}")
    if parsed.username is not None or parsed.password is not None or "@" in (parsed.netloc or ""):
        raise ValueError("URL-Zugangsdaten sind nicht erlaubt.")
    try:
        explicit_port = parsed.port
    except ValueError as exc:
        raise ValueError(f"Ungültiger Port in URL: {exc}") from exc
    expected_port = 443 if scheme == "https" else 80
    if explicit_port not in (None, expected_port):
        raise ValueError(f"Nicht erlaubter Port: {explicit_port}")
    hostname = (parsed.hostname or "").lower().rstrip(".")
    if not _is_hostname_in_domains(hostname, allowed_domains):
        raise ValueError(f"Domain nicht auf der Allowlist: {hostname or val}")
    try:
        addrinfo = _resolve_addrinfo_with_deadline(hostname, expected_port, deadline=deadline)
    except TimeoutError:
        raise
    except OSError as exc:
        raise ValueError(f"DNS-Auflösung für '{hostname}' fehlgeschlagen: {exc}") from exc
    if not addrinfo:
        raise ValueError(f"Keine Ziel-IPs für '{hostname}' gefunden.")
    validated_ips = []
    for entry in addrinfo:
        ip_str = entry[4][0] if len(entry) > 4 and entry[4] else ""
        if not _is_public_global_ip(ip_str):
            raise ValueError(f"Nicht-öffentliche Ziel-IP blockiert ({hostname} -> {ip_str}).")
        validated_ips.append(ip_str)
    return val, scheme, hostname, expected_port, validated_ips[0]


def _remaining_conn_timeout(conn):
    guard = getattr(conn, "_deadline_guard", None)
    deadline = getattr(conn, "_deadline", None)
    if guard is not None:
        rem = guard.remaining()
        return min(conn.timeout, rem) if isinstance(conn.timeout, (int, float)) else rem
    if deadline is not None:
        rem = deadline - time.monotonic()
        if rem <= 0:
            raise TimeoutError("Gesamt-Zeitbudget überschritten.")
        return min(conn.timeout, rem) if isinstance(conn.timeout, (int, float)) else rem
    return conn.timeout


def _conn_deadline_expired(conn):
    guard = getattr(conn, "_deadline_guard", None)
    deadline = getattr(conn, "_deadline", None)
    return bool((guard is not None and guard.expired) or (deadline is not None and time.monotonic() >= deadline))


class _PinnedHTTPConnection(_http_client.HTTPConnection):
    def __init__(self, host, port=None, pinned_ip=None, deadline=None, deadline_guard=None, **kwargs):
        super().__init__(host, port=port, **kwargs)
        self._pinned_ip = pinned_ip
        self._deadline = deadline
        self._deadline_guard = deadline_guard

    def connect(self):
        if not self._pinned_ip:
            raise ValueError("Keine gepinnte Ziel-IP für HTTP-Verbindung gesetzt.")
        tcp_timeout = _remaining_conn_timeout(self)
        self.sock = _socket.create_connection((self._pinned_ip, self.port), tcp_timeout, self.source_address)
        if self._deadline_guard is not None:
            self._deadline_guard.register(self.sock)
        if self._deadline is not None or self._deadline_guard is not None:
            try:
                self.sock.settimeout(_remaining_conn_timeout(self))
            except TimeoutError:
                self.close()
                raise
        if self._tunnel_host:
            self._tunnel()

    def getresponse(self, *args, **kwargs):
        if self.sock is not None and (self._deadline is not None or self._deadline_guard is not None):
            self.sock.settimeout(_remaining_conn_timeout(self))
        try:
            resp = super().getresponse(*args, **kwargs)
        except Exception:
            if _conn_deadline_expired(self):
                raise TimeoutError("Gesamt-Zeitbudget beim Header-Lesen überschritten.")
            raise
        if _conn_deadline_expired(self):
            try:
                resp.close()
            except Exception:
                pass
            raise TimeoutError("Gesamt-Zeitbudget beim Header-Lesen überschritten.")
        return resp


class _PinnedHTTPSConnection(_http_client.HTTPSConnection):
    def __init__(self, host, port=None, pinned_ip=None, server_hostname=None, deadline=None, deadline_guard=None, **kwargs):
        if kwargs.get("context") is None:
            kwargs["context"] = _ssl.create_default_context()
        super().__init__(host, port=port, **kwargs)
        self._pinned_ip = pinned_ip
        self._server_hostname = server_hostname or self.host
        self._deadline = deadline
        self._deadline_guard = deadline_guard

    def connect(self):
        if not self._pinned_ip:
            raise ValueError("Keine gepinnte Ziel-IP für HTTPS-Verbindung gesetzt.")
        tcp_timeout = _remaining_conn_timeout(self)
        raw_sock = _socket.create_connection((self._pinned_ip, self.port), tcp_timeout, self.source_address)
        try:
            if self._deadline_guard is not None:
                self._deadline_guard.register(raw_sock)
            if self._deadline is not None or self._deadline_guard is not None:
                raw_sock.settimeout(_remaining_conn_timeout(self))
            self.sock = self._context.wrap_socket(raw_sock, server_hostname=self._server_hostname)
            if self._deadline_guard is not None:
                self._deadline_guard.register(self.sock)
            if self._deadline is not None or self._deadline_guard is not None:
                self.sock.settimeout(_remaining_conn_timeout(self))
        except Exception:
            try:
                raw_sock.close()
            except OSError:
                pass
            if _conn_deadline_expired(self):
                raise TimeoutError("Gesamt-Zeitbudget beim TLS-Handshake überschritten.")
            raise

    def getresponse(self, *args, **kwargs):
        if self.sock is not None and (self._deadline is not None or self._deadline_guard is not None):
            self.sock.settimeout(_remaining_conn_timeout(self))
        try:
            resp = super().getresponse(*args, **kwargs)
        except Exception:
            if _conn_deadline_expired(self):
                raise TimeoutError("Gesamt-Zeitbudget beim Header-Lesen überschritten.")
            raise
        if _conn_deadline_expired(self):
            try:
                resp.close()
            except Exception:
                pass
            raise TimeoutError("Gesamt-Zeitbudget beim Header-Lesen überschritten.")
        return resp


def _clamp_req_deadline(req):
    deadline = getattr(req, "_mw_deadline", None)
    if deadline is not None:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError("Gesamt-Zeitbudget überschritten.")
        req.timeout = min(req.timeout or remaining, remaining)


class _PinnedHTTPHandler(urllib.request.HTTPHandler):
    def __init__(self, allow_http=False):
        super().__init__()
        self._allow_http = bool(allow_http)

    def http_open(self, req):
        if not self._allow_http:
            raise ValueError("HTTP ist für diesen Abruf nicht erlaubt.")
        pinned_ip = getattr(req, "_mw_pinned_ip", None)
        if not pinned_ip:
            raise ValueError("Keine gepinnte Ziel-IP für HTTP-Request gesetzt.")
        _clamp_req_deadline(req)
        return self.do_open(
            _PinnedHTTPConnection, req, pinned_ip=pinned_ip,
            deadline=getattr(req, "_mw_deadline", None),
            deadline_guard=getattr(req, "_mw_deadline_guard", None),
        )


class _PinnedHTTPSHandler(urllib.request.HTTPSHandler):
    def __init__(self, context=None):
        super().__init__(context=context or _ssl.create_default_context())

    def https_open(self, req):
        pinned_ip = getattr(req, "_mw_pinned_ip", None)
        server_hostname = getattr(req, "_mw_server_hostname", None)
        if not pinned_ip or not server_hostname:
            raise ValueError("Keine gepinnte Ziel-IP für HTTPS-Request gesetzt.")
        _clamp_req_deadline(req)
        return self.do_open(
            _PinnedHTTPSConnection, req, context=self._context,
            pinned_ip=pinned_ip, server_hostname=server_hostname,
            deadline=getattr(req, "_mw_deadline", None),
            deadline_guard=getattr(req, "_mw_deadline_guard", None),
        )


class _PinnedRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Redirect handler re-validating allowlist, scheme, port, and DNS IP pinning on every hop."""

    def __init__(self, allowed_domains, allowed_schemes=("https",), max_redirects=2):
        super().__init__()
        self._allowed_domains = allowed_domains
        self._allowed_schemes = allowed_schemes
        self.max_redirects = self.max_redirections = max_redirects

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        resolved_url = urllib.parse.urljoin(req.full_url, newurl)
        hop_count = getattr(req, "_mw_redirect_count", 0) + 1
        if hop_count > self.max_redirects:
            raise ValueError(f"Zu viele Weiterleitungen (max. {self.max_redirects}): {resolved_url}")
        deadline = getattr(req, "_mw_deadline", None)
        guard = getattr(req, "_mw_deadline_guard", None)
        if (guard is not None and guard.expired) or (deadline is not None and (deadline - time.monotonic()) <= 0):
            raise TimeoutError("Gesamt-Zeitbudget bei Weiterleitung überschritten.")
        val, _, hostname, _, pinned_ip = _validate_pinned_url(
            resolved_url, self._allowed_domains, self._allowed_schemes, deadline=deadline
        )
        if (guard is not None and guard.expired) or (deadline is not None and (deadline - time.monotonic()) <= 0):
            raise TimeoutError("Gesamt-Zeitbudget bei Weiterleitung überschritten.")
        new_req = super().redirect_request(req, fp, 307 if code == 308 else code, msg, headers, val)
        if new_req is not None:
            new_req._mw_redirect_count, new_req._mw_pinned_ip = hop_count, pinned_ip
            new_req._mw_server_hostname, new_req._mw_deadline = hostname, deadline
            new_req._mw_deadline_guard = guard
        return new_req

    def http_error_302(self, req, fp, code, msg, headers):
        newurl = next((headers.get(k) for k in ("location", "Location", "LOCATION", "uri", "URI") if headers and hasattr(headers, "get") and headers.get(k)), None)
        if not newurl:
            raise _urllib_error.HTTPError(req.full_url, code, msg, headers, fp)
        new_req = self.redirect_request(req, fp, code, msg, headers, urllib.parse.urljoin(req.full_url, newurl))
        if new_req is None:
            return None
        if fp is not None:
            try:
                fp.close()
            except Exception:
                pass
        deadline = getattr(new_req, "_mw_deadline", None)
        if deadline is not None:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError("Gesamt-Zeitbudget bei Weiterleitung überschritten.")
            return self.parent.open(new_req, timeout=remaining)
        return self.parent.open(new_req)

    http_error_301 = http_error_303 = http_error_307 = http_error_308 = http_error_302


def _build_pinned_opener(allowed_domains, allowed_schemes=("https",), max_redirects=2):
    opener = urllib.request.OpenerDirector()
    for handler in (
        _PinnedHTTPHandler(allow_http=("http" in allowed_schemes)),
        _PinnedHTTPSHandler(),
        _PinnedRedirectHandler(allowed_domains, allowed_schemes, max_redirects=max_redirects),
        urllib.request.HTTPDefaultErrorHandler(),
        urllib.request.HTTPErrorProcessor(),
        urllib.request.UnknownHandler(),
    ):
        opener.add_handler(handler)
    return opener


def _extract_response_socket(response):
    for candidate in (
        getattr(getattr(getattr(response, "fp", None), "raw", None), "_sock", None),
        getattr(getattr(response, "fp", None), "_sock", None),
        getattr(response, "_sock", None),
    ):
        if candidate is not None and hasattr(candidate, "settimeout"):
            return candidate
    return None


def _read_stream_bounded(response, max_bytes, deadline=None, chunk_size=65536, deadline_guard=None):
    chunks, total = [], 0
    sock = _extract_response_socket(response)
    if deadline_guard is not None:
        deadline_guard.register(sock)
        deadline_guard.register(response)
    read_fn = getattr(response, "read1", None)
    if not callable(read_fn):
        read_fn = response.read

    while True:
        if (deadline_guard is not None and deadline_guard.expired) or (deadline is not None and time.monotonic() >= deadline):
            raise TimeoutError("Gesamt-Zeitbudget beim Lesen überschritten.")
        if sock is not None and deadline is not None:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError("Gesamt-Zeitbudget beim Lesen überschritten.")
            try:
                sock.settimeout(remaining)
            except OSError:
                pass
        try:
            chunk = read_fn(min(chunk_size, (max_bytes - total) + 1))
        except TypeError:
            chunk = response.read()
            if (deadline_guard is not None and deadline_guard.expired) or (deadline is not None and time.monotonic() > deadline):
                raise TimeoutError("Gesamt-Zeitbudget beim Lesen überschritten.")
            if len(chunk or b"") > max_bytes:
                raise ValueError(f"Antwort überschreitet Größenlimit (> {max_bytes} Bytes).")
            return chunk or b""
        except Exception:
            if (deadline_guard is not None and deadline_guard.expired) or (deadline is not None and time.monotonic() >= deadline):
                raise TimeoutError("Gesamt-Zeitbudget beim Lesen überschritten.")
            raise
        if (deadline_guard is not None and deadline_guard.expired) or (deadline is not None and time.monotonic() > deadline):
            raise TimeoutError("Gesamt-Zeitbudget beim Lesen überschritten.")
        if not chunk:
            break
        total += len(chunk)
        if total > max_bytes:
            raise ValueError(f"Antwort überschreitet Größenlimit (> {max_bytes} Bytes).")
        chunks.append(chunk)
    return b"".join(chunks)


def _fetch_pinned_bytes(url, allowed_domains, allowed_schemes=("https",), max_bytes=MAX_REMOTE_IMAGE_BYTES, max_redirects=2, total_timeout=3.0, accept_header="*/*", context=""):
    """Fetch bytes via socket-IP-pinned opener with hard <=3s total budget and retry ONLY on 502/503 (max 1)."""
    deadline = time.monotonic() + float(total_timeout)
    guard = _DeadlineGuard(deadline)
    try:
        val, _, hostname, _, pinned_ip = _validate_pinned_url(url, allowed_domains, allowed_schemes, deadline=deadline)
        opener = _build_pinned_opener(allowed_domains, allowed_schemes, max_redirects=max_redirects)
        for attempt in range(2):
            remaining = deadline - time.monotonic()
            if remaining <= 0 or guard.expired:
                raise TimeoutError(f"Zeitbudget ({total_timeout}s) überschritten ({context or val}).")
            if attempt > 0:
                val, _, hostname, _, pinned_ip = _validate_pinned_url(val, allowed_domains, allowed_schemes, deadline=deadline)
            req = urllib.request.Request(
                val,
                headers={
                    "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/115.0.0.0 Safari/537.36",
                    "Accept": accept_header,
                },
            )
            req._mw_pinned_ip, req._mw_server_hostname = pinned_ip, hostname
            req._mw_deadline, req._mw_deadline_guard, req._mw_redirect_count = deadline, guard, 0
            try:
                with opener.open(req, timeout=remaining) as resp:
                    return (
                        _read_stream_bounded(resp, max_bytes=max_bytes, deadline=deadline, deadline_guard=guard),
                        getattr(resp, "headers", None),
                    )
            except _urllib_error.HTTPError as exc:
                if exc.code in (502, 503) and attempt == 0 and (deadline - time.monotonic()) > 0.25:
                    time.sleep(min(0.15, (deadline - time.monotonic()) / 4.0))
                    continue
                raise
            except (_urllib_error.URLError, _http_client.HTTPException, OSError):
                if guard.expired or time.monotonic() >= deadline:
                    raise TimeoutError(f"Zeitbudget ({total_timeout}s) überschritten ({context or val}).")
                raise
        raise TimeoutError(f"Zeitbudget ({total_timeout}s) überschritten ({context or val}).")
    finally:
        guard.cancel()


def _fetch_mediathek_artwork_page_safe(url, max_bytes=MAX_HTML_RESPONSE_BYTES, max_redirects=2, timeout=3.0):
    """On-demand Step-3 HTML fetch on MEDIATHEK_URL_DOMAINS using IP pinning and strict <=3s budget."""
    raw, _ = _fetch_pinned_bytes(
        url, MEDIATHEK_URL_DOMAINS, ("http", "https"), max_bytes=max_bytes,
        max_redirects=max_redirects, total_timeout=timeout,
        accept_header="text/html,application/xhtml+xml;q=0.9,*/*;q=0.8", context=f"Mediathek Artwork-HTML {url}",
    )
    return raw.decode("utf-8", errors="replace")


def _fetch_mediathek_image_bytes_safe(url, max_bytes=MAX_REMOTE_IMAGE_BYTES, max_redirects=2, timeout=3.0):
    """Fetch a remote broadcaster image over HTTPS:443 with IP pinning, byte cap, magic & dimension validation."""
    raw, headers = _fetch_pinned_bytes(
        url, MEDIATHEK_IMAGE_DOMAINS, ("https",), max_bytes=max_bytes,
        max_redirects=max_redirects, total_timeout=timeout,
        accept_header="image/jpeg,image/png,image/webp;q=0.9,*/*;q=0.1", context=f"Mediathek Senderbild {url}",
    )
    if headers is not None and hasattr(headers, "get"):
        ctype = str(headers.get("Content-Type") or headers.get("content-type") or "").split(";")[0].strip().lower()
        if ctype in ("image/svg+xml", "text/html", "application/xhtml+xml", "image/gif"):
            raise ValueError(f"Nicht erlaubter Bild-Content-Type: {ctype}")
    ext, width, height = _validate_image_bytes_for_reencode(raw, max_bytes=max_bytes)
    return raw, ext, width, height


_INLINE_BROADCASTER_CDN_RE = re.compile(
    r"""https://(?:api-cdn\.arte\.tv/img/v2/image/|api\.ardmediathek\.de/image-service/)[^\s"'<>\\)]+""",
    re.IGNORECASE,
)
_ARTE_IMG_BASE_RE = re.compile(r"^(https://api-cdn\.arte\.tv/img/v2/image/[A-Za-z0-9_-]+)(?:/|$)", re.IGNORECASE)
_ZDF_DIM_SUFFIX_RE = re.compile(r"~(?:\d+x\d+|original)$", re.IGNORECASE)
_SRF_WIDTH_PATH_RE = re.compile(r"/width/\d+", re.IGNORECASE)


def _extract_mediathek_image_urls_from_html(html_text, base_url=""):
    """Extract og:image / twitter:image, JSON-LD image/thumbnailUrl, and known broadcaster CDN URLs."""
    if not html_text or not isinstance(html_text, str):
        return []
    seen, urls = set(), []

    def _add(raw_url):
        if not isinstance(raw_url, str):
            return
        cleaned = _html.unescape(raw_url).replace("\\/", "/").strip().strip("\"'")
        if not cleaned or cleaned.lower().startswith("data:"):
            return
        if "__size__" in cleaned.lower():
            if _ARTE_IMG_BASE_RE.match(cleaned):
                cleaned = re.sub(r"/__SIZE__\b", "/1920x1080", cleaned, flags=re.IGNORECASE)
            else:
                return
        if base_url:
            cleaned = urllib.parse.urljoin(base_url, cleaned)
        parsed = urllib.parse.urlparse(cleaned)
        if parsed.scheme.lower() in ("http", "https") and parsed.netloc and len(cleaned) <= MAX_ARTWORK_URL_LENGTH and cleaned not in seen:
            seen.add(cleaned)
            urls.append(cleaned)

    wanted_meta = {"og:image", "og:image:secure_url", "twitter:image", "twitter:image:src"}
    for tag_m in re.finditer(r"<meta\b[^>]*>", html_text, re.IGNORECASE | re.DOTALL):
        tag = tag_m.group(0)
        km = re.search(r"""\b(?:property|name)\s*=\s*(?:"([^"]*)"|'([^']*)')""", tag, re.IGNORECASE)
        if not km or (km.group(1) if km.group(1) is not None else km.group(2) or "").strip().lower() not in wanted_meta:
            continue
        cm = re.search(r"""\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)')""", tag, re.IGNORECASE | re.DOTALL)
        if cm:
            _add(cm.group(1) if cm.group(1) is not None else cm.group(2))

    def _collect_val(val, depth=0):
        if depth > 4 or val is None:
            return
        if isinstance(val, str):
            _add(val)
        elif isinstance(val, dict):
            for k in ("url", "contentUrl"):
                if isinstance(val.get(k), str):
                    _add(val[k])
        elif isinstance(val, list):
            for item in val:
                _collect_val(item, depth + 1)

    def _walk_ld(node, depth=0):
        if depth > 6 or node is None:
            return
        if isinstance(node, list):
            for item in node:
                _walk_ld(item, depth + 1)
            return
        if not isinstance(node, dict):
            return
        for k in ("thumbnailUrl", "image"):
            if k in node:
                _collect_val(node[k])
        if "@graph" in node:
            _walk_ld(node["@graph"], depth + 1)
        for k, v in node.items():
            if k not in ("@graph", "thumbnailUrl", "image") and isinstance(v, (dict, list)):
                _walk_ld(v, depth + 1)

    for sm in re.finditer(r"""<script\b[^>]*type\s*=\s*(?:"application/ld\+json"|'application/ld\+json')[^>]*>(.*?)</script>""", html_text, re.IGNORECASE | re.DOTALL):
        try:
            _walk_ld(json.loads((sm.group(1) or "").strip()))
        except Exception:
            continue

    primary_arte_bases = {m.group(1).lower() for u in urls for m in (_ARTE_IMG_BASE_RE.match(u),) if m}
    for cdn_m in _INLINE_BROADCASTER_CDN_RE.finditer(html_text):
        inline_cand = _html.unescape(cdn_m.group(0)).replace("\\/", "/").strip().strip("\"'")
        arte_m = _ARTE_IMG_BASE_RE.match(inline_cand)
        if arte_m and primary_arte_bases and arte_m.group(1).lower() not in primary_arte_bases:
            continue
        _add(inline_cand)
    return urls[:24]


def _rewrite_query_param(url, param_name, new_value=None):
    parsed = urllib.parse.urlparse(url)
    pairs = [(k, v) for k, v in urllib.parse.parse_qsl(parsed.query, keep_blank_values=True) if k.lower() != param_name.lower()]
    if new_value is not None:
        pairs.append((param_name, str(new_value)))
    return urllib.parse.urlunparse(parsed._replace(query=urllib.parse.urlencode(pairs)))


def _upgrade_broadcaster_image_urls(raw_urls):
    """Build fault-tolerant high-res 2:3 & 16:9 candidate URL groups with silent fallback to originals."""
    groups, seen = [], set()

    def _push(hint, cands):
        dedup = list(dict.fromkeys(u for u in cands if u))
        key = (hint, tuple(dedup))
        if dedup and key not in seen:
            seen.add(key)
            groups.append({"hint": hint, "urls": dedup})

    def _usable_fallback(cand_u):
        low = str(cand_u or "").lower()
        return bool(low) and "{width}" not in low and "%7bwidth%7d" not in low and "__size__" not in low

    for raw in raw_urls or []:
        url = str(raw or "").strip()
        if not url:
            continue
        parsed = urllib.parse.urlparse(url)
        host = (parsed.hostname or "").lower().rstrip(".")
        if parsed.scheme.lower() != "https" or not _is_hostname_in_domains(host, MEDIATHEK_IMAGE_DOMAINS):
            continue
        orig_url = url

        if (host == "ardmediathek.de" or host.endswith(".ardmediathek.de")) and parsed.path.rstrip("/") == "/img":
            inner_vals = urllib.parse.parse_qs(parsed.query).get("url") or []
            if not inner_vals:
                continue
            inner_url = str(inner_vals[0] or "").strip()
            inner_parsed = urllib.parse.urlparse(inner_url)
            inner_host = (inner_parsed.hostname or "").lower().rstrip(".")
            if (
                inner_parsed.scheme.lower() != "https"
                or len(inner_url) > MAX_ARTWORK_URL_LENGTH
                or not _is_hostname_in_domains(inner_host, MEDIATHEK_IMAGE_DOMAINS)
            ):
                continue
            url, parsed, host = inner_url, inner_parsed, inner_host

        arte_m = _ARTE_IMG_BASE_RE.match(url)
        if arte_m:
            base = arte_m.group(1)
            _push("poster", [f"{base}/500x750?type=TEXT", f"{base}/300x450?type=TEXT", f"{base}/940x1410"])
            _push("poster_clean", [f"{base}/500x750", f"{base}/300x450"])
            clean_orig = _rewrite_query_param(_rewrite_query_param(orig_url, "type", None), "watermark", None)
            _push("backdrop", [
                f"{base}/1920x1080",
                f"{base}/940x530",
                clean_orig if _usable_fallback(clean_orig) else "",
                orig_url if _usable_fallback(orig_url) else "",
            ])
            continue
        if host == "api.ardmediathek.de" and "/image-service/" in parsed.path.lower():
            u_w = re.sub(r"(?:\{width\}|%7bwidth%7d)", "1920", url, flags=re.IGNORECASE)
            fb_orig = orig_url if (orig_url != url or _usable_fallback(orig_url)) else ""
            if any(tok in u_w.lower() for tok in ("2x3", "portrait", "poster")):
                _push("poster", [_rewrite_query_param(u_w, "w", "1200"), u_w, fb_orig])
            else:
                _push("backdrop", [_rewrite_query_param(u_w, "w", "1920"), u_w, fb_orig])
            continue
        if any(host == d or host.endswith("." + d) for d in ("zdf.de", "3sat.de")) and "/assets/" in parsed.path.lower() and _ZDF_DIM_SUFFIX_RE.search(parsed.path):
            _push("backdrop", [
                urllib.parse.urlunparse(parsed._replace(path=_ZDF_DIM_SUFFIX_RE.sub("~2400x1350", parsed.path))),
                urllib.parse.urlunparse(parsed._replace(path=_ZDF_DIM_SUFFIX_RE.sub("~1920x1080", parsed.path))),
                url,
            ])
            continue
        if host == "il.srgssr.ch" or host.endswith(".srgssr.ch"):
            if _SRF_WIDTH_PATH_RE.search(parsed.path):
                _push("backdrop", [urllib.parse.urlunparse(parsed._replace(path=_SRF_WIDTH_PATH_RE.sub("/width/1920", parsed.path))), url])
                continue
            if "width=" in parsed.query.lower():
                _push("backdrop", [_rewrite_query_param(url, "width", "1920"), url])
                continue
        _push("auto", [url])
    return groups


def _resolve_mediathek_artwork_source_urls(movie_id):
    """Resolve raw broadcaster image URLs & channel label for both mediathek_item:api: and mediathek_item:url:."""
    mid = str(movie_id or "").strip()
    if not mid.startswith(("mediathek_item:url:", "mediathek_item:api:")):
        return [], ""
    cached = _cache_get_mediathek_item(mid)
    page_url, channel = "", ""
    if mid.startswith("mediathek_item:url:"):
        if cached:
            channel, page_url = str(cached.get("channel") or "").strip(), str(cached.get("url") or "").strip()
            if isinstance(cached.get("image_urls"), list) and (cached["image_urls"] or cached.get("_artwork_html_fetched")):
                return list(cached["image_urls"]), channel or _infer_mediathek_channel_from_url(page_url)
        page_url = page_url or (_decode_mediathek_url_id(mid) or "")
        channel = channel or _infer_mediathek_channel_from_url(page_url)
    else:
        if cached is None:
            try:
                cached, _ = _resolve_mediathek_item(mid)
            except Exception as exc:
                log_message(f"ℹ️ [Doku-Artwork] Mediathek-Item Re-Lookup fehlgeschlagen ({mid}): {exc}")
                cached = None
        if cached:
            channel, page_url = str(cached.get("channel") or "").strip(), str(cached.get("url_website") or "").strip()
            if isinstance(cached.get("image_urls"), list) and (cached["image_urls"] or cached.get("_artwork_html_fetched")):
                return list(cached["image_urls"]), channel
        channel = channel or str(_fallback_info_from_mediathek_id(mid).get("channel") or "").strip()

    if not page_url or not _is_supported_mediathek_url(page_url):
        return [], channel
    try:
        html_text = _fetch_mediathek_artwork_page_safe(page_url, max_bytes=MAX_HTML_RESPONSE_BYTES, max_redirects=2, timeout=3.0)
        extracted = _extract_mediathek_image_urls_from_html(html_text, base_url=page_url)
        updated = dict(cached or {"id": mid})
        updated.setdefault("url" if mid.startswith("mediathek_item:url:") else "url_website", page_url)
        if channel:
            updated.setdefault("channel", channel)
        updated["image_urls"], updated["_artwork_html_fetched"] = extracted, True
        _cache_put_mediathek_item(mid, updated)
        return extracted, channel or _infer_mediathek_channel_from_url(page_url)
    except Exception as exc:
        log_message(f"ℹ️ [Doku-Artwork] Senderseite nicht abrufbar ({page_url}): {exc}")
        return [], channel


def _classify_artwork_dimensions(width, height):
    if not width or not height or width <= 0 or height <= 0:
        return None
    if height >= 450 and 0.55 <= (width / float(height)) <= 0.80:
        return "poster_2x3"
    return "backdrop_16x9" if width > height else None


def _read_image_file_dimensions(filepath):
    try:
        with open(filepath, "rb") as fh:
            return _parse_image_dimensions(fh.read(131072))
    except OSError:
        return None


def _format_artwork_mmss(timestamp_sec):
    mins, secs = divmod(max(0, int(round(float(timestamp_sec or 0)))), 60)
    return f"{mins:02d}:{secs:02d}"


def _make_staged_artwork_candidate(staged_id, source, badge, width, height, timestamp_sec=None):
    url = f"/api/artwork/staged/{staged_id}"
    return {
        "id": staged_id, "staged_id": staged_id, "override": {"mode": "staged", "id": staged_id},
        "url": url, "thumb_url": url, "preview_url": url, "source": source, "badge": badge,
        "width": int(width or 0), "height": int(height or 0), "timestamp_sec": timestamp_sec,
    }


def _doku_cache_get(cache_key):
    now_mono = time.monotonic()
    with _STAGED_ARTWORK_LOCK:
        entry = _DOKU_ARTWORK_CACHE.get(cache_key)
        if entry is None or (now_mono - entry["created_at"]) > STAGED_TTL_SECONDS:
            _DOKU_ARTWORK_CACHE.pop(cache_key, None)
            return None
        staged_ids, cached_res = list(entry["staged_ids"]), _copy.deepcopy(entry["result"])
        _DOKU_ARTWORK_CACHE.move_to_end(cache_key)
    for sid in staged_ids:
        if get_staged_artwork_entry(sid) is None:
            with _STAGED_ARTWORK_LOCK:
                _DOKU_ARTWORK_CACHE.pop(cache_key, None)
            return None
    return cached_res


def _doku_cache_put(cache_key, result, staged_ids):
    with _STAGED_ARTWORK_LOCK:
        _DOKU_ARTWORK_CACHE[cache_key] = {"created_at": time.monotonic(), "result": _copy.deepcopy(result), "staged_ids": list(staged_ids)}
        _DOKU_ARTWORK_CACHE.move_to_end(cache_key)
        while len(_DOKU_ARTWORK_CACHE) > _DOKU_ARTWORK_CACHE_MAX:
            _DOKU_ARTWORK_CACHE.popitem(last=False)


@_contextlib.contextmanager
def _doku_cache_key_lock(cache_key):
    """Serialize concurrent cache-miss computations per cache_key without holding _STAGED_ARTWORK_LOCK."""
    with _STAGED_ARTWORK_LOCK:
        slot = _DOKU_INFLIGHT_LOCKS.get(cache_key)
        if slot is None:
            slot = {"lock": _threading.Lock(), "waiters": 0}
            _DOKU_INFLIGHT_LOCKS[cache_key] = slot
        slot["waiters"] += 1
        key_lock = slot["lock"]
    key_lock.acquire()
    try:
        yield
    finally:
        key_lock.release()
        with _STAGED_ARTWORK_LOCK:
            cur = _DOKU_INFLIGHT_LOCKS.get(cache_key)
            if cur is slot:
                cur["waiters"] -= 1
                if cur["waiters"] <= 0:
                    _DOKU_INFLIGHT_LOCKS.pop(cache_key, None)


def resolve_doku_artwork_candidates(movie_id="", project="", provider="", query="", year="", scene_offset=0, settings=None):
    """Resolve curated broadcaster images, local covers, video scenes, and dual 2:3 posters without TMDb auto-match."""
    from gui.core import media as _media

    try:
        norm_offset = int(scene_offset or 0) % 5
    except (ValueError, TypeError):
        norm_offset = 0
    mid, proj = str(movie_id or "").strip(), str(project or "").strip()
    inbox_dir = str((settings if isinstance(settings, dict) else load_settings()).get("inbox_dir") or "").strip()
    project_info = _media.resolve_inbox_project_media(inbox_dir, proj) if (inbox_dir and proj) else None
    project_real = project_info["project_real"] if project_info else ""
    mtime_ns = int(project_info["mtime_ns"]) if project_info else 0
    cache_enabled = bool(project_real or mid)
    cache_key = (project_real, mtime_ns, mid, norm_offset)
    if cache_enabled:
        cached = _doku_cache_get(cache_key)
        if cached is not None:
            return cached

    with (_doku_cache_key_lock(cache_key) if cache_enabled else _contextlib.nullcontext()):
        if cache_enabled:
            cached = _doku_cache_get(cache_key)
            if cached is not None:
                return cached

        base_key = ("base", project_real, mtime_ns, mid)
        base_bundle = _doku_cache_get(base_key) if cache_enabled else None
        if base_bundle is None:
            with (_doku_cache_key_lock(base_key) if cache_enabled else _contextlib.nullcontext()):
                base_bundle = _doku_cache_get(base_key) if cache_enabled else None
                if base_bundle is None:
                    bc_poster_primary, bc_poster_clean, bc_backdrops, local_posters, local_backdrops = [], [], [], [], []
                    channel = ""
                    probe = None

                    def _stage_classified(jpg_path, poster_bucket, backdrop_bucket, expected_kind=None, seen_hashes=None):
                        dims = _read_image_file_dimensions(jpg_path)
                        if dims is None or not _meets_min_artwork_dimensions(dims[0], dims[1]):
                            return False
                        kind = _classify_artwork_dimensions(dims[0], dims[1])
                        if kind is None or (expected_kind is not None and kind != expected_kind):
                            return False
                        target_bucket = poster_bucket if kind == "poster_2x3" else backdrop_bucket
                        if target_bucket is None or len(target_bucket) >= 1:
                            return False
                        if seen_hashes is not None:
                            try:
                                with open(jpg_path, "rb") as jfh:
                                    jpg_sha = _hashlib.sha256(jfh.read()).hexdigest()
                            except OSError:
                                return False
                            if jpg_sha in seen_hashes:
                                return False
                            seen_hashes.add(jpg_sha)
                        staged = stage_artwork_file(jpg_path, ext=".jpg", width=dims[0], height=dims[1])
                        target_bucket.append(staged)
                        return True

                    with _tempfile.TemporaryDirectory(prefix="mw_art_base_") as base_work_dir:
                        # Step A: Broadcaster images (IP-pinned HTTPS + mandatory ffmpeg re-encode)
                        if mid.startswith(("mediathek_item:api:", "mediathek_item:url:")):
                            raw_img_urls, channel = _resolve_mediathek_artwork_source_urls(mid)
                            up_groups = _upgrade_broadcaster_image_urls(raw_img_urls)
                            wants_clean_poster = any(g["hint"] == "poster_clean" for g in up_groups)
                            clean_poster_attempted = False
                            seen_bc_raw_hashes, seen_bc_jpg_hashes = set(), set()
                            attempted_groups = 0
                            for g_idx, group in enumerate(up_groups):
                                hint = group["hint"]
                                has_any_poster = bool(bc_poster_primary) or (wants_clean_poster and clean_poster_attempted and bool(bc_poster_clean))
                                posters_done = has_any_poster and (not wants_clean_poster or bool(bc_poster_clean) or clean_poster_attempted)
                                if posters_done and bc_backdrops:
                                    break
                                if hint == "poster" and bc_poster_primary:
                                    continue
                                if hint == "poster_clean" and (bc_poster_clean or clean_poster_attempted):
                                    continue
                                if hint == "backdrop" and bc_backdrops:
                                    continue
                                if attempted_groups >= 6:
                                    break
                                attempted_groups += 1
                                if hint == "poster_clean":
                                    clean_poster_attempted = True
                                exp_kind = "poster_2x3" if hint in ("poster", "poster_clean") else ("backdrop_16x9" if hint == "backdrop" else None)
                                p_bucket = bc_poster_clean if hint == "poster_clean" else bc_poster_primary
                                b_bucket = None if exp_kind == "poster_2x3" else bc_backdrops
                                for u_idx, cand_url in enumerate(group["urls"]):
                                    try:
                                        raw_bytes, ext, _, _ = _fetch_mediathek_image_bytes_safe(cand_url)
                                        raw_sha = _hashlib.sha256(raw_bytes).hexdigest()
                                        if hint == "poster_clean" and raw_sha in seen_bc_raw_hashes:
                                            break
                                        in_f = os.path.join(base_work_dir, f"bc_{g_idx}_{u_idx}{ext}")
                                        out_f = os.path.join(base_work_dir, f"bc_{g_idx}_{u_idx}_out.jpg")
                                        with open(in_f, "wb") as fh:
                                            fh.write(raw_bytes)
                                        if _media.reencode_artwork_to_jpeg(in_f, out_f) and _stage_classified(
                                            out_f, p_bucket, b_bucket, expected_kind=exp_kind, seen_hashes=seen_bc_jpg_hashes
                                        ):
                                            seen_bc_raw_hashes.add(raw_sha)
                                            break
                                    except Exception as exc:
                                        log_message(f"ℹ️ [Doku-Artwork] Senderbild übersprungen ({cand_url}): {exc}")

                        bc_posters = [
                            (bp, "Sender · 2:3") for bp in bc_poster_primary
                        ] + [
                            (bp, "Sender · 2:3 (ohne Text)" if bc_poster_primary else "Sender · 2:3") for bp in bc_poster_clean
                        ]

                        # Step B: Local sidecars, stream probe & embedded attached_pic (offset-independent)
                        if project_info:
                            for sc_idx, sc_path in enumerate(project_info.get("sidecar_files") or []):
                                if local_posters and local_backdrops:
                                    break
                                try:
                                    with open(sc_path, "rb") as fh:
                                        _validate_image_bytes_for_reencode(fh.read(_media.MAX_LOCAL_SIDECAR_BYTES + 1), max_bytes=_media.MAX_LOCAL_SIDECAR_BYTES)
                                    out_f = os.path.join(base_work_dir, f"sidecar_{sc_idx}_out.jpg")
                                    if _media.reencode_artwork_to_jpeg(sc_path, out_f):
                                        _stage_classified(out_f, local_posters, local_backdrops)
                                except Exception as exc:
                                    log_message(f"ℹ️ [Doku-Artwork] Sidecar übersprungen ({os.path.basename(sc_path)}): {exc}")

                            primary_video = project_info.get("primary_video")
                            if primary_video:
                                probe = _media.probe_video_streams_for_artwork(primary_video)
                                if probe.get("attached_pic_index") is not None:
                                    apic_out = os.path.join(base_work_dir, "attached_pic_out.jpg")
                                    if _media.extract_attached_pic_to_jpeg(primary_video, probe["attached_pic_index"], apic_out):
                                        _stage_classified(apic_out, local_posters, local_backdrops)

                        base_posters, base_staged_ids = [], []

                        def _add_base_p(cand):
                            if len(base_posters) < 6:
                                base_posters.append(cand)
                                base_staged_ids.append(cand["staged_id"])

                        for bp, bp_badge in bc_posters:
                            _add_base_p(_make_staged_artwork_candidate(bp["id"], "broadcaster_poster_2x3", bp_badge, bp["width"], bp["height"]))
                        for lp in local_posters:
                            _add_base_p(_make_staged_artwork_candidate(lp["id"], "local_cover_2x3", "Datei-Cover · 2:3", lp["width"], lp["height"]))
                        for idx, (orig, src_st) in enumerate([("broadcaster", b) for b in bc_backdrops] + [("cover", l) for l in local_backdrops]):
                            if len(base_posters) >= 6:
                                break
                            card_p = os.path.join(base_work_dir, f"dual_prim_{idx}_card.jpg")
                            crop_p = os.path.join(base_work_dir, f"dual_prim_{idx}_crop.jpg")
                            c_ok, r_ok = _media.generate_dual_2x3_posters(src_st["path"], card_p, crop_p)
                            if c_ok:
                                cw, ch = _read_image_file_dimensions(card_p) or (1000, 1500)
                                st = stage_artwork_file(card_p, ".jpg", cw, ch)
                                _add_base_p(_make_staged_artwork_candidate(
                                    st["id"], f"poster_card_{orig}",
                                    "Poster-Karte · Sender" if orig == "broadcaster" else "Poster-Karte · Cover",
                                    st["width"], st["height"],
                                ))
                            if r_ok and len(base_posters) < 6:
                                rw, rh = _read_image_file_dimensions(crop_p) or (1000, 1500)
                                st = stage_artwork_file(crop_p, ".jpg", rw, rh)
                                _add_base_p(_make_staged_artwork_candidate(
                                    st["id"], f"poster_crop_{orig}",
                                    "Ausschnitt · Sender" if orig == "broadcaster" else "Ausschnitt · Cover",
                                    st["width"], st["height"],
                                ))

                        cover_backdrops = [
                            _make_staged_artwork_candidate(bb["id"], "broadcaster_backdrop_16x9", f"Sender · {bb['width']}×{bb['height']}", bb["width"], bb["height"])
                            for bb in bc_backdrops
                        ] + [
                            _make_staged_artwork_candidate(lb["id"], "local_cover_16x9", f"Datei-Cover · {lb['width']}×{lb['height']}", lb["width"], lb["height"])
                            for lb in local_backdrops
                        ]
                        for cb in cover_backdrops:
                            base_staged_ids.append(cb["staged_id"])

                    base_bundle = {
                        "channel": channel,
                        "has_bc": bool(bc_posters or bc_backdrops),
                        "has_local": bool(local_posters or local_backdrops),
                        "base_posters": base_posters,
                        "cover_backdrops": cover_backdrops,
                        "probe": probe,
                    }
                    if cache_enabled:
                        _doku_cache_put(base_key, base_bundle, list(dict.fromkeys(base_staged_ids)))

        channel = base_bundle["channel"]
        has_bc = bool(base_bundle["has_bc"])
        has_local = bool(base_bundle["has_local"])
        cover_backdrops = list(base_bundle["cover_backdrops"])
        probe = base_bundle.get("probe")
        posters = list(base_bundle["base_posters"][:6])
        backdrops = []
        all_staged_ids = [c["staged_id"] for c in posters]
        video_scenes = []

        # Step C & D: Offset-specific fast keyframe scenes & scene dual posters
        primary_video = project_info.get("primary_video") if project_info else None
        with _tempfile.TemporaryDirectory(prefix="mw_art_work_") as work_dir:
            if primary_video and probe and probe.get("video_stream_index") is not None:
                raw_scenes = _media.extract_video_scene_frames(
                    primary_video, probe["video_stream_index"], probe.get("duration"), work_dir,
                    scene_offset=norm_offset, is_bt2020=bool(probe.get("is_bt2020")),
                    video_width=probe.get("width", 0), video_height=probe.get("height", 0),
                )
                for sc in raw_scenes[:4]:
                    dims = _read_image_file_dimensions(sc["path"])
                    if dims and dims[0] >= MIN_ARTWORK_WIDTH and dims[1] >= MIN_ARTWORK_HEIGHT:
                        video_scenes.append({"staged": stage_artwork_file(sc["path"], ".jpg", dims[0], dims[1]), "timestamp_sec": sc["timestamp_sec"]})

            def _add_p(cand):
                if len(posters) < 6:
                    posters.append(cand)
                    all_staged_ids.append(cand["staged_id"])

            def _add_b(cand):
                if len(backdrops) < 6:
                    backdrops.append(cand)
                    all_staged_ids.append(cand["staged_id"])

            for idx, sc_item in enumerate(video_scenes[:2]):
                if len(posters) >= 6:
                    break
                mmss = _format_artwork_mmss(sc_item["timestamp_sec"])
                card_p, crop_p = os.path.join(work_dir, f"dual_sc_{idx}_card.jpg"), os.path.join(work_dir, f"dual_sc_{idx}_crop.jpg")
                c_ok, r_ok = _media.generate_dual_2x3_posters(sc_item["staged"]["path"], card_p, crop_p)
                if c_ok:
                    cw, ch = _read_image_file_dimensions(card_p) or (1000, 1500)
                    st = stage_artwork_file(card_p, ".jpg", cw, ch)
                    _add_p(_make_staged_artwork_candidate(st["id"], "poster_card_scene", f"Poster-Karte · {mmss}", st["width"], st["height"], sc_item["timestamp_sec"]))
                if r_ok and len(posters) < 6:
                    rw, rh = _read_image_file_dimensions(crop_p) or (1000, 1500)
                    st = stage_artwork_file(crop_p, ".jpg", rw, rh)
                    _add_p(_make_staged_artwork_candidate(st["id"], "poster_crop_scene", f"Ausschnitt · {mmss}", st["width"], st["height"], sc_item["timestamp_sec"]))

            if cover_backdrops:
                _add_b(cover_backdrops[0])
            for sc_item in video_scenes[:4]:
                st = sc_item["staged"]
                _add_b(_make_staged_artwork_candidate(st["id"], "video_scene", f"Szene · {_format_artwork_mmss(sc_item['timestamp_sec'])}", st["width"], st["height"], sc_item["timestamp_sec"]))
            for extra_cover in cover_backdrops[1:]:
                _add_b(extra_cover)

        has_primary_16x9 = any(b["source"] in ("broadcaster_backdrop_16x9", "local_cover_16x9") for b in backdrops)
        has_video_scenes = len(video_scenes) > 0
        rec_bd = 2 if (has_primary_16x9 and any(b["source"] == "video_scene" for b in backdrops)) else (1 if backdrops else 0)
        bc_label = f"{channel} Mediathek" if channel and "mediathek" not in channel.lower() else (channel or "Mediathek")
        if has_bc and has_video_scenes:
            source_label = f"{bc_label} & Video-Szenen"
        elif has_bc:
            source_label = bc_label
        elif has_local and has_video_scenes:
            source_label = "Datei-Cover & Video-Szenen"
        elif has_local:
            source_label = "Datei-Cover"
        elif has_video_scenes:
            source_label = "Lokale Video-Szenen"
        else:
            source_label = bc_label if channel else "Lokale Medien"

        result = {
            "tmdb_id": "", "matched_title": "", "matches": [], "posters": posters, "backdrops": backdrops, "logos": [],
            "source_mode": "doku", "source_label": source_label, "has_video_scenes": has_video_scenes,
            "scene_offset": norm_offset, "recommended_backdrop_count": rec_bd,
        }
        if cache_enabled:
            _doku_cache_put(cache_key, result, list(dict.fromkeys(all_staged_ids)))
        return result


if __name__ == "__main__":
    if len(sys.argv) < 3:
        print("{}")
        sys.exit(1)

    action = sys.argv[1]

    if action == "search_tvmaze":
        query = sys.argv[2]
        res = search_tvmaze(query)
        print(json.dumps(res))
    elif action == "search_tmdb":
        query = sys.argv[2]
        res = search_tmdb_movie(query)
        print(json.dumps(res))
    elif action == "search_tmdb_tv":
        query = sys.argv[2]
        res = search_tmdb_tv(query, "de-DE")
        print(json.dumps(res))
    elif action == "search_tmdb_tv_en":
        query = sys.argv[2]
        res = search_tmdb_tv(query, "en-US")
        print(json.dumps(res))
    elif action == "fetch_tvmaze":
        show_id = sys.argv[2]
        season = sys.argv[3]
        res = fetch_tvmaze(show_id, season)
        print(json.dumps(res))
    elif action == "fetch_fernsehserien":
        show_name = sys.argv[2]
        season = sys.argv[3]
        res = get_fernsehserien_episodes(show_name, season)
        print(json.dumps(res))
    elif action == "fetch_tmdb_tv":
        show_id = sys.argv[2]
        season = sys.argv[3]
        res = fetch_tmdb_tv(show_id, season, "de-DE")
        print(json.dumps(res))
    elif action == "fetch_tmdb_tv_en":
        show_id = sys.argv[2]
        season = sys.argv[3]
        res = fetch_tmdb_tv(show_id, season, "en-US")
        print(json.dumps(res))
    elif action == "search_all_db":
        query = sys.argv[2]
        res = search_all_db(query)
        print(json.dumps(res))
    elif action == "fetch_tvdb":
        show_id = sys.argv[2]
        season = sys.argv[3]
        res = fetch_tvdb(show_id, season, "deu")
        print(json.dumps(res))
    elif action == "show_info":
        provider = sys.argv[2]
        show_id = sys.argv[3]
        res = get_show_info(provider, show_id)
        print(res)
    elif action == "match_episode":
        filename = sys.argv[2]
        json_str = sys.argv[3]
        res = match_episode(filename, json_str)
        print(res)
    elif action == "generate_movie_nfo":
        tmdb_id = sys.argv[2]
        folder_path = sys.argv[3]
        filename_base = sys.argv[4]
        fallback = sys.argv[5] if len(sys.argv) > 5 else None
        res = generate_movie_nfo(tmdb_id, folder_path, filename_base, fallback)
        print(json.dumps(res))
    elif action == "search_ofdb":
        query = sys.argv[2]
        res = search_ofdb(query)
        print(json.dumps(res))
    elif action == "generate_ofdb_nfo":
        ofdb_full_id = sys.argv[2]
        folder_path = sys.argv[3]
        filename_base = sys.argv[4]
        fallback = sys.argv[5] if len(sys.argv) > 5 else None
        res = generate_ofdb_nfo(ofdb_full_id, folder_path, filename_base, fallback)
        print(json.dumps(res))
    elif action == "generate_tvshow_nfo":
        provider = sys.argv[2]
        show_id = sys.argv[3]
        target_folder = sys.argv[4]
        res = generate_tvshow_nfo(provider, show_id, target_folder)
        print(json.dumps(res))
    elif action == "generate_episode_nfo":
        provider = sys.argv[2]
        show_id = sys.argv[3]
        season = sys.argv[4]
        episode = sys.argv[5]
        target_folder = sys.argv[6]
        filename_base = sys.argv[7]
        res = generate_episode_nfo(provider, show_id, season, episode, target_folder, filename_base)
        print(json.dumps(res))
    elif action == "guess_season":
        provider = sys.argv[2]
        show_id = sys.argv[3]
        filenames_json = sys.argv[4]
        res = guess_season(provider, show_id, filenames_json)
        if res:
            print(res)
    else:
        print("{}")
