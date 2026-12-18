"""Hardened LAN/Tailscale-only Emby HTTP client with DNS-rebinding IP pinning (ROADMAP #113)."""

from __future__ import annotations

import http.client
import ipaddress
import json
import re
import socket
import ssl
import threading
from urllib.parse import urlencode, urlsplit

DEFAULT_CONNECT_TIMEOUT = 4.0
DEFAULT_READ_TIMEOUT = 12.0
DEFAULT_DNS_TIMEOUT = 2.5
DEFAULT_MAX_RESPONSE_BYTES = 20 * 1024 * 1024  # 20 MiB

# Private LAN + Tailscale CGNAT whitelist (FP2-F2: 169.254.0.0/16 explicitly excluded)
_ALLOWED_V4_NETS = tuple(
    ipaddress.ip_network(cidr)
    for cidr in ("127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10")
)
_ALLOWED_V6_NETS = tuple(ipaddress.ip_network(cidr) for cidr in ("::1/128", "fc00::/7", "fe80::/10"))

_CTRL_WS_RE = re.compile(r"[\x00-\x1f\x7f\s]")
_KEY_BAD_RE = re.compile(r"[\x00-\x1f\x7f\"']")
_NUM_LABEL_RE = re.compile(r"^(?:0[xX][0-9a-fA-F]+|[0-9]+)$")
_OCTET_RE = re.compile(r"^(?:0|[1-9][0-9]{0,2})$")
_HOST_LABEL_RE = re.compile(r"^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$")
_SECRET_RE = re.compile(r"(?i)(api_key|x-emby-token|token)(\s*[:=]\s*)([^\s&;,\"'<>]+)")


class EmbyError(Exception):
    """Base error for Emby client and connector operations."""


class EmbyValidationError(EmbyError, ValueError):
    """Raised when Emby URL, IP, port, or API key fails security validation (HTTP 400)."""


class EmbyAuthError(EmbyError):
    """Raised when Emby rejects credentials or permissions (HTTP 401/403)."""


class EmbyNotFoundError(EmbyError):
    """Raised when an Emby item or endpoint returns HTTP 404."""


class EmbyConflictError(EmbyError):
    """Raised on permanent semantic conflicts (e.g. non-BoxSet target)."""


class EmbyHttpError(EmbyError):
    """Raised on unexpected Emby HTTP 4xx/5xx responses."""

    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = int(status_code)


class EmbyConnectionError(EmbyError):
    """Raised on transient network, DNS, TLS, timeout, or redirect failures."""


class EmbyRedirectError(EmbyConnectionError):
    """Raised when Emby responds with a 3xx redirect (never followed with token)."""


def sanitize_emby_text(text: str, token: str | None = None) -> str:
    """Remove any API token occurrences and token query/header patterns from text."""
    cleaned = str(text or "")
    if token:
        cleaned = cleaned.replace(token, "[REDACTED]")
    return _SECRET_RE.sub(r"\1\2[REDACTED]", cleaned)


def validate_emby_api_key(raw_key: str, *, allow_empty: bool = False) -> str:
    """Validate Emby API key characters to prevent .env / header injection."""
    if raw_key is None:
        raw_key = ""
    if not isinstance(raw_key, str):
        raise EmbyValidationError("Emby-API-Key muss eine Zeichenkette sein.")
    if _KEY_BAD_RE.search(raw_key):
        raise EmbyValidationError("Ungültiger Emby-API-Key: Anführungszeichen oder Steuerzeichen nicht erlaubt.")
    stripped = raw_key.strip()
    if not stripped:
        if allow_empty:
            return ""
        raise EmbyValidationError("Emby-API-Key darf nicht leer sein.")
    if stripped.startswith("****") or "****" in stripped:
        raise EmbyValidationError("Maskierter Emby-API-Key erkannt. Bitte den Key neu eingeben.")
    if len(stripped) > 256:
        raise EmbyValidationError("Emby-API-Key ist zu lang (max. 256 Zeichen).")
    return stripped


def is_allowed_emby_ip(ip_str: str) -> bool:
    """Return True iff ``ip_str`` is an allowed private LAN/Tailscale IP (no 169.254/16, no zones)."""
    if not isinstance(ip_str, str) or not ip_str or "%" in ip_str:
        return False
    try:
        addr = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    if addr.is_unspecified:
        return False
    if isinstance(addr, ipaddress.IPv6Address):
        if addr.ipv4_mapped is not None:
            mapped = addr.ipv4_mapped
            return (not mapped.is_unspecified) and any(mapped in net for net in _ALLOWED_V4_NETS)
        return any(addr in net for net in _ALLOWED_V6_NETS)
    return any(addr in net for net in _ALLOWED_V4_NETS)


def _extract_raw_host_and_port(netloc: str, scheme: str) -> tuple[str, int, bool]:
    if not netloc:
        raise EmbyValidationError("Emby-URL muss einen Hostnamen oder eine IP-Adresse enthalten.")
    if "@" in netloc:
        raise EmbyValidationError("Benutzerdaten (user:pass@) sind in der Emby-URL nicht erlaubt.")
    if "%" in netloc:
        raise EmbyValidationError("IPv6-Zone-IDs oder Prozent-Kodierungen sind im Emby-Host nicht erlaubt.")

    default_port = 443 if scheme == "https" else 80
    if netloc.startswith("["):
        end_idx = netloc.find("]")
        if end_idx == -1:
            raise EmbyValidationError("Ungültige IPv6-Hostsyntax in der Emby-URL.")
        host_raw, rest, is_v6 = netloc[1:end_idx], netloc[end_idx + 1 :], True
        if rest and not rest.startswith(":"):
            raise EmbyValidationError("Ungültige Host-/Port-Angabe nach IPv6-Literal.")
        port_str = rest[1:] if rest.startswith(":") else ""
        has_colon = rest.startswith(":")
    else:
        if netloc.count(":") > 1:
            raise EmbyValidationError("IPv6-Adressen müssen in eckigen Klammern [...] stehen.")
        has_colon, is_v6 = (":" in netloc), False
        host_raw, port_str = netloc.rsplit(":", 1) if has_colon else (netloc, "")

    if not host_raw:
        raise EmbyValidationError("Emby-URL enthält keinen Hostnamen.")
    if has_colon:
        if not port_str.isdigit():
            raise EmbyValidationError("Ungültiger Port in der Emby-URL (1–65535 erwartet).")
        port = int(port_str)
        if not (1 <= port <= 65535):
            raise EmbyValidationError("Ungültiger Port in der Emby-URL (1–65535 erwartet).")
    else:
        port = default_port
    return host_raw, port, is_v6


def validate_emby_url(raw_url: str) -> dict:
    """Validate an Emby server base URL strictly for private LAN / Tailscale access."""
    if not isinstance(raw_url, str):
        raise EmbyValidationError("Emby-URL muss eine Zeichenkette sein.")
    candidate = raw_url.strip()
    if not candidate or len(candidate) > 512 or _CTRL_WS_RE.search(candidate):
        raise EmbyValidationError("Emby-URL ist leer, zu lang oder enthält unzulässige Zeichen.")

    try:
        parsed = urlsplit(candidate)
    except ValueError as exc:
        raise EmbyValidationError("Ungültige Emby-URL (Host-/IPv6-Syntax fehlerhaft).") from exc
    scheme = (parsed.scheme or "").lower()
    if scheme not in ("http", "https"):
        raise EmbyValidationError("Emby-URL muss mit http:// oder https:// beginnen.")
    if parsed.username is not None or parsed.password is not None:
        raise EmbyValidationError("Benutzerdaten (user:pass@) sind in der Emby-URL nicht erlaubt.")
    if parsed.query or parsed.fragment:
        raise EmbyValidationError("Query-Parameter oder Fragmente sind in der Emby-Basis-URL nicht erlaubt.")

    host_raw, port, is_v6 = _extract_raw_host_and_port(parsed.netloc, scheme)
    host_lower = host_raw.lower()
    is_ip_literal = False

    if is_v6:
        try:
            v6_addr = ipaddress.IPv6Address(host_raw)
        except ValueError as exc:
            raise EmbyValidationError("Ungültige IPv6-Adresse in der Emby-URL.") from exc
        if not is_allowed_emby_ip(str(v6_addr)):
            raise EmbyValidationError("Ziel-IP liegt außerhalb des privaten LAN-/Tailscale-Bereichs.")
        canonical_host, is_ip_literal = str(v6_addr), True
    else:
        labels = host_lower.split(".")
        if any(not lbl for lbl in labels):
            raise EmbyValidationError("Ungültiger Hostname in der Emby-URL.")
        if all(_NUM_LABEL_RE.fullmatch(lbl) for lbl in labels):
            if len(labels) != 4 or not all(_OCTET_RE.fullmatch(lbl) for lbl in labels):
                raise EmbyValidationError("Nicht-kanonische IP-Notation (Dezimal/Oktal/Hex/Kurzform) verboten.")
            try:
                v4_addr = ipaddress.IPv4Address(host_lower)
            except ValueError as exc:
                raise EmbyValidationError("Ungültige IPv4-Adresse in der Emby-URL.") from exc
            if str(v4_addr) != host_lower or not is_allowed_emby_ip(host_lower):
                raise EmbyValidationError("Ziel-IP liegt außerhalb des privaten LAN-/Tailscale-Bereichs.")
            canonical_host, is_ip_literal = host_lower, True
        else:
            if len(host_lower) > 253 or not all(_HOST_LABEL_RE.fullmatch(lbl) for lbl in labels):
                raise EmbyValidationError("Ungültiger Hostname in der Emby-URL.")
            if _NUM_LABEL_RE.fullmatch(labels[-1]):
                raise EmbyValidationError("Ungültiger Hostname in der Emby-URL.")
            canonical_host = host_lower

    raw_path = (parsed.path or "").rstrip("/")
    base_path = raw_path[:-5].rstrip("/") if raw_path.lower().endswith("/emby") else raw_path
    host_part = f"[{canonical_host}]" if is_v6 else canonical_host
    default_port = 443 if scheme == "https" else 80
    netloc_norm = host_part if port == default_port else f"{host_part}:{port}"

    return {
        "scheme": scheme,
        "host": canonical_host,
        "port": port,
        "base_path": base_path,
        "host_header": netloc_norm,
        "normalized_url": f"{scheme}://{netloc_norm}{base_path}",
        "is_ip_literal": is_ip_literal,
    }


def resolve_and_validate_ips(
    host: str,
    port: int,
    *,
    is_ip_literal: bool = False,
    dns_timeout: float = DEFAULT_DNS_TIMEOUT,
) -> list[str]:
    """Resolve ``host`` once via ``getaddrinfo`` (bounded by ``dns_timeout``) and keep only private/Tailscale IPs."""
    if is_ip_literal:
        if not is_allowed_emby_ip(host):
            raise EmbyValidationError("Ziel-IP liegt außerhalb des privaten LAN-/Tailscale-Bereichs.")
        return [str(ipaddress.ip_address(host))]

    timeout_s = max(0.0, float(dns_timeout))
    lookup_result: dict[str, object] = {}

    def _dns_worker() -> None:
        try:
            lookup_result["infos"] = socket.getaddrinfo(host, port, 0, socket.SOCK_STREAM)
        except BaseException as exc:
            lookup_result["exc"] = exc

    worker = threading.Thread(target=_dns_worker, name="emby-dns-lookup", daemon=True)
    worker.start()
    worker.join(timeout_s)
    if worker.is_alive():
        raise EmbyConnectionError(f"Zeitüberschreitung bei der Namensauflösung für '{host}' ({timeout_s:g}s).")

    if "exc" in lookup_result:
        exc = lookup_result["exc"]
        if isinstance(exc, OSError):
            raise EmbyConnectionError(f"Host '{host}' konnte nicht aufgelöst werden: {exc}") from exc
        raise exc
    infos = lookup_result.get("infos") or []

    allowed: list[str] = []
    seen: set[str] = set()
    for _fam, _st, _pr, _cn, sockaddr in infos:
        ip_str = sockaddr[0]
        if is_allowed_emby_ip(ip_str):
            canonical = str(ipaddress.ip_address(ip_str))
            if canonical not in seen:
                seen.add(canonical)
                allowed.append(canonical)
    if not allowed:
        raise EmbyValidationError(f"Ziel-Host '{host}' löst auf keine erlaubte private/Tailscale-IP auf.")
    return allowed


def _open_pinned_socket(pinned_ip: str, port: int, connect_timeout: float, read_timeout: float) -> socket.socket:
    """Connect directly to an already-validated IP without triggering another DNS lookup."""
    family = socket.AF_INET6 if ipaddress.ip_address(pinned_ip).version == 6 else socket.AF_INET
    sock = socket.socket(family, socket.SOCK_STREAM)
    try:
        sock.settimeout(connect_timeout)
        sock.connect((pinned_ip, port))
        sock.settimeout(read_timeout)
        return sock
    except Exception:
        try:
            sock.close()
        except OSError:
            pass
        raise


class _PinnedHTTPConnection(http.client.HTTPConnection):
    def __init__(self, original_host: str, port: int, pinned_ip: str, connect_timeout: float, read_timeout: float):
        super().__init__(original_host, port=port, timeout=read_timeout)
        self.original_host, self.pinned_ip = original_host, pinned_ip
        self.connect_timeout, self.read_timeout = connect_timeout, read_timeout

    def connect(self):
        self.sock = _open_pinned_socket(self.pinned_ip, self.port, self.connect_timeout, self.read_timeout)


class _PinnedHTTPSConnection(http.client.HTTPSConnection):
    def __init__(self, original_host: str, port: int, pinned_ip: str, context: ssl.SSLContext, connect_timeout: float, read_timeout: float):
        super().__init__(original_host, port=port, timeout=read_timeout, context=context)
        self.original_host, self.pinned_ip = original_host, pinned_ip
        self.connect_timeout, self.read_timeout = connect_timeout, read_timeout

    def connect(self):
        raw_sock = _open_pinned_socket(self.pinned_ip, self.port, self.connect_timeout, self.read_timeout)
        try:
            self.sock = self._context.wrap_socket(raw_sock, server_hostname=self.original_host)
        except Exception:
            try:
                raw_sock.close()
            except OSError:
                pass
            raise


class EmbyClient:
    """Hardened HTTP/HTTPS client for Emby REST API calls."""

    def __init__(
        self,
        base_url: str,
        api_key: str,
        *,
        allow_self_signed: bool = False,
        connect_timeout: float = DEFAULT_CONNECT_TIMEOUT,
        read_timeout: float = DEFAULT_READ_TIMEOUT,
    ):
        self.url_info = validate_emby_url(base_url)
        self.api_key = validate_emby_api_key(api_key, allow_empty=False)
        self.allow_self_signed = bool(allow_self_signed)
        self.connect_timeout = float(connect_timeout)
        self.read_timeout = float(read_timeout)

    def _build_ssl_context(self, pinned_ip: str) -> ssl.SSLContext:
        ctx = ssl.create_default_context()
        if self.allow_self_signed and is_allowed_emby_ip(pinned_ip):
            ctx.check_hostname = False
            ctx.verify_mode = ssl.CERT_NONE
        return ctx

    def request(
        self,
        method: str,
        endpoint: str,
        *,
        params: dict | None = None,
        json_body=None,
        raw_body: bytes | None = None,
        content_type: str | None = None,
        accept: str = "application/json",
        max_response_bytes: int = DEFAULT_MAX_RESPONSE_BYTES,
    ) -> tuple[int, dict[str, str], bytes]:
        """Execute one IP-pinned HTTP request without redirect following or blind retries."""
        pinned_ip = resolve_and_validate_ips(
            self.url_info["host"], self.url_info["port"], is_ip_literal=self.url_info["is_ip_literal"]
        )[0]
        target = f"{self.url_info['base_path']}/{str(endpoint or '').lstrip('/')}"
        if params:
            filtered = {k: v for k, v in params.items() if v is not None}
            if filtered:
                target = f"{target}?{urlencode(filtered, doseq=True)}"

        headers = {
            "Host": self.url_info["host_header"],
            "X-Emby-Token": self.api_key,
            "Accept": accept,
            "User-Agent": "Medienwerkzeug/1.0",
        }
        body_bytes: bytes | None = None
        if json_body is not None:
            body_bytes = json.dumps(json_body, ensure_ascii=False).encode("utf-8")
            headers["Content-Type"] = content_type or "application/json"
        elif raw_body is not None:
            body_bytes = bytes(raw_body)
            if content_type:
                headers["Content-Type"] = content_type

        conn = None
        try:
            if self.url_info["scheme"] == "https":
                conn = _PinnedHTTPSConnection(
                    self.url_info["host"], self.url_info["port"], pinned_ip,
                    self._build_ssl_context(pinned_ip), self.connect_timeout, self.read_timeout,
                )
            else:
                conn = _PinnedHTTPConnection(
                    self.url_info["host"], self.url_info["port"], pinned_ip,
                    self.connect_timeout, self.read_timeout,
                )
            conn.request(method.upper(), target, body=body_bytes, headers=headers)
            response = conn.getresponse()
            status = int(response.status)
            resp_headers = {k.lower(): v for k, v in response.getheaders()}
            if 300 <= status < 400:
                raise EmbyRedirectError(f"Emby-Server antwortete mit Weiterleitung (HTTP {status}); blockiert.")
            raw_resp = response.read(max_response_bytes + 1)
            if len(raw_resp) > max_response_bytes:
                raise EmbyConnectionError(f"Emby-Antwort überschreitet das Limit ({max_response_bytes} Bytes).")
        except EmbyError:
            raise
        except (OSError, TimeoutError, ssl.SSLError, http.client.HTTPException) as exc:
            raise EmbyConnectionError(f"Emby nicht erreichbar: {sanitize_emby_text(str(exc), self.api_key)}") from exc
        finally:
            if conn is not None:
                try:
                    conn.close()
                except Exception:
                    pass

        if status in (401, 403):
            raise EmbyAuthError(f"Emby lehnte die Authentifizierung ab (HTTP {status}).")
        if status == 404:
            raise EmbyNotFoundError("Emby-Ressource nicht gefunden (HTTP 404).")
        if status >= 400:
            snippet = sanitize_emby_text(raw_resp[:200].decode("utf-8", errors="replace").strip(), self.api_key)
            raise EmbyHttpError(status, f"Emby antwortete mit HTTP {status}{(': ' + snippet) if snippet else ''}")
        return status, resp_headers, raw_resp

    def request_json(self, method: str, endpoint: str, *, params: dict | None = None, json_body=None):
        """Execute a request and decode JSON response (returns None for empty bodies)."""
        _s, _h, raw_resp = self.request(method, endpoint, params=params, json_body=json_body)
        if not raw_resp or not raw_resp.strip():
            return None
        try:
            return json.loads(raw_resp.decode("utf-8"))
        except ValueError as exc:
            raise EmbyConnectionError("Ungültige JSON-Antwort vom Emby-Server.") from exc
