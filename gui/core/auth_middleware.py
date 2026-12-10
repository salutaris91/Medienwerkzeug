import os
import hashlib
from urllib.parse import urlsplit
from flask import request, session, abort, redirect
from gui.core.persistence import load_settings


def _is_cross_site_browser_request() -> bool:
    """Detect cross-site browser requests via Sec-Fetch-Site or mismatched Origin header."""
    sec_fetch_site = (request.headers.get("Sec-Fetch-Site") or "").strip().lower()
    if sec_fetch_site == "cross-site":
        return True
    origin = (request.headers.get("Origin") or "").strip()
    if origin:
        if origin.lower() == "null":
            return True
        origin_netloc = (urlsplit(origin).netloc or "").strip().lower()
        req_host = (request.host or "").strip().lower()
        if not origin_netloc or origin_netloc != req_host:
            return True
    return False


def _is_origin_protected_collection_mutation() -> bool:
    """Protect mutating Emby/collection/artwork routes against cross-site browser calls (FP2-F1-A)."""
    if request.method not in ("POST", "PUT", "DELETE"):
        return False
    path = request.path or ""
    return (
        path.startswith("/api/collections/emby/")
        or (path.startswith("/api/collections/") and "/artwork/" in path)
        or (request.method == "DELETE" and path.startswith("/api/collections/"))
    )


def auth_before_request():
    settings = load_settings()
    onboarded = settings.get("onboarded", False)

    # 1. Allowlist exceptions that bypass onboarding-block completely
    is_allowlist = (
        request.endpoint == 'static' or
        request.path == '/' or
        request.path == '/favicon.ico' or
        request.path.startswith('/api/onboarding/') or
        request.path == '/api/healthz' or
        request.path == '/api/keys' or
        request.path == '/api/system/capabilities' or
        request.path == '/api/check-dependencies' or
        request.path == '/api/auth/login' or
        request.path == '/api/auth/status'
    )

    if not is_allowlist and not onboarded:
        abort(403, "Setup erforderlich")

    # 1b. Hard cross-site origin guard for mutating Emby / collection artwork / delete routes
    # (active even when password_hash is empty, per FP2-F1-A)
    if _is_origin_protected_collection_mutation() and _is_cross_site_browser_request():
        abort(403, "Cross-Site-Anfrage blockiert.")

    # 2. Check if authentication is active (password_hash is set)
    password_hash = settings.get("password_hash", "")

    if password_hash:
        # Bypassed routes for auth when password is active
        if (
            request.endpoint == 'static' or
            request.path in (
                '/',
                '/favicon.ico',
                '/api/healthz',
                '/api/auth/login',
                '/api/onboarding/set-password',
                '/api/auth/status',
                '/api/system/capabilities',
            )
        ):
            return

        # Check session authentication state
        authenticated = session.get('authenticated', False)

        # Calculate current hash fingerprint
        current_version = hashlib.sha256(password_hash.encode('utf-8')).hexdigest()
        session_version = session.get('auth_version')

        if not authenticated or session_version != current_version:
            # Session is invalid or expired.
            # Only clear the session if there was actually data in it,
            # to prevent sending a Set-Cookie deletion header on requests that simply lacked the cookie.
            if session:
                session.clear()
            if request.path.startswith('/api/'):
                abort(401, "Authentication required")
            else:
                return redirect('/')

        # 3. CSRF Token Validation for state-changing requests
        # (POST, PUT, DELETE) when authentication is active
        if request.method in ('POST', 'PUT', 'DELETE'):
            csrf_token = request.headers.get('X-CSRF-Token')
            csrf_hash = session.get('csrf_hash')

            if not csrf_token or not csrf_hash:
                abort(400, "CSRF validation failed: Missing token or session hash")

            # Verify SHA-256 hash match
            computed_hash = hashlib.sha256(csrf_token.encode('utf-8')).hexdigest()
            if computed_hash != csrf_hash:
                abort(400, "CSRF validation failed: Invalid token")
    else:
        # No password set: Allowlist routes bypass everything completely
        if is_allowlist:
            return
