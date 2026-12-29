#!/usr/bin/env bash
#
# validate-pipeline.sh — Validiert die Einrichtung der Agenten-Pipeline im Projekt.
#
# Aufruf:
#   scripts/validate-pipeline.sh [projekt_pfad]
#

set -euo pipefail

ROOT="${1:-}"
if [ -z "$ROOT" ]; then
  ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
fi

echo "=== Pipeline-Validierung für: $ROOT ==="
echo

ERRORS=0
IS_KIT=0
if [ "$(basename "$ROOT")" = "ai-coding-starter-kit" ]; then
  IS_KIT=1
  echo "  (Führe Validierung im Starter-Kit-Modus aus)"
fi

status_ok() {
  echo -e "  [\033[0;32mOK\033[0m] $1"
}

status_warn() {
  echo -e "  [\033[0;33mWARN\033[0m] $1"
}

status_err() {
  echo -e "  [\033[0;31mFAIL\033[0m] $1"
  ERRORS=$((ERRORS + 1))
}

# 1. Check project rules and files
echo "1. Dateipflichtprüfungen:"
declare -a required_files
if [ "$IS_KIT" -eq 1 ]; then
  required_files=(CLAUDE.md AGENTS.md)
else
  required_files=(CLAUDE.md AGENTS.md STAND.md VERLAUF.md)
fi

for f in "${required_files[@]}"; do
  if [ -f "$ROOT/$f" ]; then
    status_ok "$f existiert."
  else
    status_err "$f fehlt."
  fi
done

if [ -e "$ROOT/.agents/AGENTS.md" ] || [ -L "$ROOT/.agents/AGENTS.md" ]; then
  status_warn "Verwaiste .agents/AGENTS.md vorhanden (führt zu Doppelladung; Abhilfe: git rm .agents/AGENTS.md)."
fi

if [ "$IS_KIT" -eq 0 ]; then
  if [ -f "$ROOT/FEATURE_BRIEFING.md" ] || [ -f "$ROOT/docs/alexandria/FEATURE_BRIEFING.md" ]; then
    status_ok "FEATURE_BRIEFING.md existiert."
  else
    status_warn "FEATURE_BRIEFING.md oder docs/alexandria/FEATURE_BRIEFING.md fehlt."
  fi
fi

# 2. Check .gitignore
echo
echo "2. Gitignore-Sicherheitsprüfungen:"
if [ "$IS_KIT" -eq 1 ]; then
  status_ok "Starter-Kit benötigt keine .gitignore-Validierung für Secrets."
else
  if [ -e "$ROOT/.git" ]; then
    for entry in "STAND.md" ".env" ".env.local" ".mcp.json"; do
      if (cd "$ROOT" && git check-ignore -q "$entry" 2>/dev/null); then
        status_ok "'$entry' wird korrekt ignoriert."
      else
        status_err "'$entry' wird NICHT ignoriert!"
      fi
    done
  else
    GI="$ROOT/.gitignore"
    if [ -f "$GI" ]; then
      for entry in "STAND.md" ".env" ".env.local" ".mcp.json"; do
        if grep -q "$entry" "$GI"; then
          status_ok ".gitignore enthält Muster für '$entry'."
        else
          status_err ".gitignore fehlt Eintrag für '$entry'!"
        fi
      done
    else
      status_err ".gitignore fehlt völlig!"
    fi
  fi
fi

# 3. Check Secrets / .env
echo
echo "3. Secrets & Tokens Prüfungen:"
if [ "$IS_KIT" -eq 1 ]; then
  status_ok "Starter-Kit benötigt keine .env Secrets."
else
  ENV_FILE="$ROOT/.env"
  ENV_EX="$ROOT/.env.example"

  if [ -f "$ENV_EX" ]; then
    status_ok ".env.example existiert."
    if [ -f "$ENV_FILE" ]; then
      status_ok ".env existiert."
      pending_optional=0
      re_blank='^[[:space:]]*$'
      re_comment='^[[:space:]]*#'
      re_commented_assign='^[[:space:]]*#[[:space:]]*[A-Za-z_][A-Za-z0-9_]*='
      re_dquoted='^"([^"]*)"[[:space:]]*(#.*)?$'
      re_squoted="^'([^']*)'[[:space:]]*(#.*)?$"
      re_inline_only='^#'
      re_strip_dq='^"(.*)"$'
      re_strip_sq="^'(.*)'$"
      while IFS= read -r line || [ -n "$line" ]; do
        line="${line%$'\r'}"
        if [[ "$line" =~ $re_blank ]]; then
          pending_optional=0
          continue
        fi
        if [[ "$line" =~ $re_comment ]]; then
          if [[ "$line" =~ $re_commented_assign ]]; then
            # Auskommentierte Zuweisung verbraucht vorangehendes '# optional' (kein Bleed auf Pflicht-Keys).
            pending_optional=0
          elif printf '%s' "$line" | grep -qi 'optional'; then
            pending_optional=1
          fi
          continue
        fi
        if [[ "$line" != *=* ]]; then
          pending_optional=0
          continue
        fi

        key="$(printf '%s' "${line%%=*}" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
        if [ -z "$key" ]; then
          pending_optional=0
          continue
        fi
        raw_val="${line#*=}"
        trimmed_raw="$(printf '%s' "$raw_val" | sed 's/^[[:space:]]*//')"
        inline_comment=""
        example_val_part="$trimmed_raw"
        if [[ "$trimmed_raw" =~ $re_dquoted ]]; then
          example_val_part="${BASH_REMATCH[1]}"
          inline_comment="${BASH_REMATCH[2]:-}"
        elif [[ "$trimmed_raw" =~ $re_squoted ]]; then
          example_val_part="${BASH_REMATCH[1]}"
          inline_comment="${BASH_REMATCH[2]:-}"
        elif [[ "$trimmed_raw" =~ $re_inline_only ]]; then
          example_val_part=""
          inline_comment="$trimmed_raw"
        else
          example_val_part="$(printf '%s' "$trimmed_raw" | sed 's/[[:space:]]\{1,\}#.*$//')"
          inline_comment="${trimmed_raw#"$example_val_part"}"
        fi
        clean_example_val="$(printf '%s' "$example_val_part" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
        inline_optional=0
        if [ -n "$inline_comment" ] && printf '%s' "$inline_comment" | grep -qi 'optional'; then
          inline_optional=1
        fi
        is_optional=0
        if [ "$pending_optional" -eq 1 ] || [ "$inline_optional" -eq 1 ] || [ -z "$clean_example_val" ]; then
          is_optional=1
        fi
        pending_optional=0

        if grep -q "^${key}=" "$ENV_FILE"; then
          val="$(grep -m1 "^${key}=" "$ENV_FILE" | cut -d'=' -f2-)"
          val="${val%$'\r'}"
          clean_val="$(printf '%s' "$val" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
          if [[ "$clean_val" =~ $re_strip_dq ]] || [[ "$clean_val" =~ $re_strip_sq ]]; then
            clean_val="$(printf '%s' "${BASH_REMATCH[1]}" | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')"
          fi
          lower_val="$(printf '%s' "$clean_val" | tr '[:upper:]' '[:lower:]')"
          if [ -z "$clean_val" ] || [[ "$lower_val" == *"here"* ]] || [[ "$lower_val" == *"hier"* ]]; then
            status_warn "Key '$key' in .env ist leer oder enthält Platzhalter."
          else
            status_ok "Key '$key' in .env ist konfiguriert."
          fi
        else
          if [ "$is_optional" -eq 1 ]; then
            status_warn "Optionaler Key '$key' aus .env.example ist in .env nicht gesetzt (bei Bedarf in .env ergänzen)."
          else
            status_err "Pflicht-Key '$key' ist in .env.example deklariert, fehlt aber in .env! (Abhilfe: Key lokal in .env ergänzen; nur falls die App laut Code wirklich ohne ihn läuft, in .env.example mit '# optional' kennzeichnen)."
          fi
        fi
      done < "$ENV_EX"
    else
      status_warn ".env fehlt! (In CI-Umgebungen normal, sonst bitte aus .env.example kopieren)."
    fi
  else
    status_warn ".env.example fehlt."
  fi
fi

# 4. Check rule synchronization (Global-first Rule Compilation)
echo
echo "4. Regel-Kompilierung (Regelsynchronität):"

AGENTS_FILE="$ROOT/AGENTS.md"
HAS_LOCAL_RULES=0
[ -d "$ROOT/rules" ] && HAS_LOCAL_RULES=1

declare -a check_list
check_list=(
  "VERDICT|Review-Urteilsformat (VERDICT: APPROVE | REVISE)"
  "ADR-Blöcke|Plan-Ausgabeformat (ADR-Blöcke)"
  "Akzeptanzkriterium|Teststrategie (Akzeptanzkriterium)"
  "Eskalationsregel|Multi-Agent-Eskalationsregel"
)

check_rule_keywords() {
  local file="$1" label="$2" level="$3" item kw desc
  status_ok "Prüfe $label..."
  for item in "${check_list[@]}"; do
    kw="${item%%|*}"
    desc="${item#*|}"
    if grep -q "$kw" "$file"; then
      status_ok "Regel-Begriff gefunden: $desc"
    elif [ "$level" = "err" ]; then
      status_err "Regel-Begriff FEHLT in $label: $desc!"
    else
      status_warn "Regel-Begriff fehlt in $label: $desc (globale Regeln neu bauen: scripts/build-global.sh im Kit)."
    fi
  done
}

if [ -f "$AGENTS_FILE" ]; then
  status_ok "Prüfe Projekt-AGENTS.md ($AGENTS_FILE)..."
  if grep -q "^## Projektspezifisch" "$AGENTS_FILE"; then
    status_ok "AGENTS.md enthält den Abschnitt '## Projektspezifisch'."
  else
    status_err "AGENTS.md enthält keinen Abschnitt '## Projektspezifisch'!"
  fi
  if [ -f "$ROOT/CLAUDE.md" ] && grep -q "^@rules/" "$ROOT/CLAUDE.md"; then
    status_err "CLAUDE.md enthält ungelöste @rules/-Imports!"
  else
    status_ok "CLAUDE.md ist frei von ungelösten @rules/-Imports."
  fi
  if grep -q "^@rules/" "$AGENTS_FILE"; then
    status_err "AGENTS.md enthält ungelöste @rules/-Imports!"
  else
    status_ok "AGENTS.md ist frei von ungelösten @rules/-Imports."
  fi

  if [ "$HAS_LOCAL_RULES" -eq 1 ]; then
    # Kit / Kit-Worktree: AGENTS.md darf keinen eingebetteten Hausregel-Volltext mehr tragen,
    # und der kompilierte globale AI-CODING-KIT-Block aus rules/*.md wird hart auf Budget + Anker geprüft.
    if grep -q "^## Kommunikation" "$AGENTS_FILE"; then
      status_err "Kit-AGENTS.md bettet noch generische Hausregeln ein (muss rein projektblock-basiert sein)!"
    else
      status_ok "Kit-AGENTS.md enthält nur den Projektblock (keine eingebetteten Hausregeln)."
    fi
    TMP_GLOBAL_BLOCK="$(mktemp)"
    trap 'rm -f "$TMP_GLOBAL_BLOCK"' EXIT
    (
      export LC_ALL=C.UTF-8
      echo "<!-- AI-CODING-KIT:START (generiert - nicht editieren, siehe rules/ im Kit) -->"
      echo "# Globale Hausregeln (generiert aus dem ai-coding-starter-kit)"
      echo
      for rf in "$ROOT/rules"/*.md; do
        cat "$rf"
        echo
      done
      echo "<!-- AI-CODING-KIT:END -->"
    ) > "$TMP_GLOBAL_BLOCK"
    BLOCK_BYTES="$(wc -c < "$TMP_GLOBAL_BLOCK" | tr -d ' ')"
    if [ "$BLOCK_BYTES" -le 20000 ]; then
      status_ok "Kompilierter globaler Regelblock liegt im Budget (${BLOCK_BYTES} <= 20000 Bytes)."
    else
      status_err "Kompilierter globaler Regelblock überschreitet Budget (${BLOCK_BYTES} > 20000 Bytes)!"
    fi
    check_rule_keywords "$TMP_GLOBAL_BLOCK" "kompilierter globaler Regelblock (rules/*.md)" err
  else
    GLOBAL_RULES_FILE=""
    for candidate in "$HOME/.claude/CLAUDE.md" "$HOME/.gemini/GEMINI.md" "$HOME/.codex/AGENTS.md" "$HOME/.config/opencode/AGENTS.md"; do
      if [ -f "$candidate" ] && grep -q "AI-CODING-KIT:START" "$candidate"; then
        GLOBAL_RULES_FILE="$candidate"
        break
      fi
    done
    if [ -n "$GLOBAL_RULES_FILE" ]; then
      check_rule_keywords "$GLOBAL_RULES_FILE" "globale Hausregeln ($GLOBAL_RULES_FILE)" warn
    else
      status_warn "Keine globale Regeldatei in \$HOME gefunden (in CI normal)."
    fi
  fi
else
  status_err "Kompilierte AGENTS.md ($AGENTS_FILE) existiert nicht, Inhalt kann nicht validiert werden."
fi

# 5. Optional: Mermaid syntax & contrast check when docs/ABLAUFPLAN.md is used
run_ablaufplan_mermaid_guard() {
  python3 - "$1" <<'PY'
import re
import sys
from pathlib import Path

BT = "\x60"
FENCE_OPEN_RE = re.compile(r"^ {0,3}(\x60{3,}|~{3,})(.*)$")
HTML_TAG_RE = re.compile(
    r"</?(?:br|hr|b|i|u|s|p|strong|em|sub|sup|small|span|div|ul|ol|li|code|pre|a|img|h[1-6])\b[^>]*>",
    re.IGNORECASE,
)
VALID_DIAGRAM_HEADERS = (
    "flowchart",
    "graph",
    "sequenceDiagram",
    "stateDiagram-v2",
    "stateDiagram",
    "classDiagram",
    "erDiagram",
    "xychart-beta",
)
DIRECTIVE_PREFIXES = ("classDef", "style", "linkStyle", "class", "click", "direction")
LINK_OP_RE = re.compile(
    r"(?:<--+>|<==+>|<-\.+->|[ox]--+[ox>]|--+>|--+[ox]|---+|-+\.+-+>*|==+>|===+|~~~+)"
)
INLINE_LINK_START_RE = re.compile(r"(?:--\s+|-\.\s+|==\s+)")
INLINE_LINK_END_RE = re.compile(r"(?:--+>|---+|\.+-+>*|-\.|==+>|===+)")
NODE_ID_RE = re.compile(r"\w+(?:-\w+)*")
SHAPE_OPENERS = (
    ("(((", (")))",)),
    ("((", ("))",)),
    ("([", ("])",)),
    ("[(", (")]",)),
    ("[[", ("]]",)),
    ("[/", ("/]", "\\]")),
    ("[\\", ("\\]", "/]")),
    ("{{", ("}}",)),
    ("[", ("]",)),
    ("(", (")",)),
    ("{", ("}",)),
    (">", ("]",)),
)


def check_mermaid(path: Path):
    lines = path.read_text(encoding="utf-8").splitlines()
    reports = []

    def emit(level, msg):
        reports.append((level, msg.replace("\t", " ").replace("\n", " ").strip()))

    blocks = []
    in_html_comment = False
    active_fence = None

    for lineno, raw_line in enumerate(lines, start=1):
        if active_fence is not None:
            f_char, f_len, is_mermaid, start_ln, buf = active_fence
            stripped_leading = raw_line.lstrip(" ")
            if len(raw_line) - len(stripped_leading) <= 3:
                if re.match(rf"^{re.escape(f_char)}{{{f_len},}}\s*$", stripped_leading):
                    if is_mermaid:
                        blocks.append((start_ln, buf))
                    active_fence = None
                    continue
                if is_mermaid and (
                    (f_char == BT and re.match(rf"^{BT}{{{f_len},}}\s*\S", stripped_leading))
                    or (
                        f_char == "~"
                        and re.match(
                            rf"^~{{{f_len},}}\s*(?:mermaid|markdown|md|text|bash|sh|py|python|json|yaml)\b",
                            stripped_leading,
                            re.IGNORECASE,
                        )
                    )
                ):
                    emit("ERR", f"Zeile {start_ln}: Ungeschlossener Mermaid-Codeblock vor neuem Fence in Zeile {lineno}.")
                    return reports
            if is_mermaid:
                buf.append((lineno, raw_line))
            continue

        out_segments = []
        pos = 0
        while pos < len(raw_line):
            if in_html_comment:
                end_c = raw_line.find("-->", pos)
                if end_c == -1:
                    pos = len(raw_line)
                else:
                    in_html_comment = False
                    pos = end_c + 3
            else:
                c_idx = raw_line.find("<!--", pos)
                b_idx = raw_line.find(BT, pos)
                if c_idx == -1 and b_idx == -1:
                    out_segments.append(raw_line[pos:])
                    break
                if b_idx != -1 and (c_idx == -1 or b_idx < c_idx):
                    out_segments.append(raw_line[pos:b_idx])
                    k = 0
                    while b_idx + k < len(raw_line) and raw_line[b_idx + k] == BT:
                        k += 1
                    close_bt = re.search(rf"(?<!{BT}){BT}{{{k}}}(?!{BT})", raw_line[b_idx + k:])
                    if close_bt:
                        span_end = b_idx + k + close_bt.end()
                        out_segments.append(raw_line[b_idx:span_end])
                        pos = span_end
                    else:
                        out_segments.append(raw_line[b_idx:b_idx + k])
                        pos = b_idx + k
                else:
                    out_segments.append(raw_line[pos:c_idx])
                    end_c = raw_line.find("-->", c_idx + 4)
                    if end_c == -1:
                        in_html_comment = True
                        break
                    pos = end_c + 3
        effective_line = "".join(out_segments)
        if not effective_line.strip() and in_html_comment:
            continue

        m = FENCE_OPEN_RE.match(effective_line)
        if m:
            fence_seq, info = m.group(1), m.group(2)
            if fence_seq[0] == BT and BT in info:
                continue
            tokens = info.strip().split()
            is_mermaid = bool(tokens) and tokens[0].lower() == "mermaid"
            active_fence = (fence_seq[0], len(fence_seq), is_mermaid, lineno, [])

    if active_fence is not None and active_fence[2]:
        emit("ERR", f"Zeile {active_fence[3]}: Ungeschlossener Mermaid-Codeblock.")
        return reports

    if not blocks:
        emit("WARN", "Keine Mermaid-Diagramme in docs/ABLAUFPLAN.md gefunden.")
        return reports

    for start_ln, block_lines in blocks:
        idx = 0
        while idx < len(block_lines) and not block_lines[idx][1].strip():
            idx += 1
        if idx < len(block_lines) and block_lines[idx][1].strip() == "---":
            idx += 1
            while idx < len(block_lines) and block_lines[idx][1].strip() != "---":
                idx += 1
            if idx < len(block_lines):
                idx += 1

        active = []
        for ln, ltxt in block_lines[idx:]:
            s = ltxt.strip()
            if not s or s.startswith("%%"):
                continue
            active.append((ln, s))

        if not active:
            emit("ERR", f"Zeile {start_ln}: Leerer Mermaid-Codeblock.")
            continue

        hdr_ln, hdr_line = active[0]
        first_tok = hdr_line.split()[0]
        if first_tok not in VALID_DIAGRAM_HEADERS:
            emit("ERR", f"Zeile {hdr_ln}: Ungültiger oder fehlender Mermaid-Diagrammtyp '{first_tok}'.")
            continue

        is_flowchart = first_tok in ("flowchart", "graph")
        unique_nodes = set()

        for ln, s in active[1:]:
            if HTML_TAG_RE.search(s):
                emit("ERR", f"Zeile {ln}: HTML-Tags (wie <br/> oder <b>) sind in GitHub-Mermaid unzulässig.")
                continue
            if not is_flowchart:
                continue

            first_word = s.split()[0].rstrip(";")
            if first_word == "end":
                continue

            if first_word in DIRECTIVE_PREFIXES:
                if first_word in ("classDef", "style"):
                    if re.search(r"stroke-dasharray\s*:[^;]*,", s, re.IGNORECASE):
                        emit("ERR", f"Zeile {ln}: Komma in stroke-dasharray bricht Mermaid (Leerzeichen nutzen, z. B. '5 5').")
                    if re.search(r"(?:^|[\s,;])fill\s*:", s, re.IGNORECASE) and not re.search(
                        r"(?:^|[\s,;])color\s*:", s, re.IGNORECASE
                    ):
                        emit("WARN", f"Zeile {ln}: {first_word} mit fill: ohne explizites color: (Dark-Mode-Lesbarkeit gefährdet).")
                continue

            if first_word == "subgraph":
                rest = s[len("subgraph"):].strip().rstrip(";").strip()
                if not rest:
                    emit("ERR", f"Zeile {ln}: Leerer subgraph-Header.")
                elif rest.startswith('"'):
                    if '\\"' in rest:
                        emit("ERR", f"Zeile {ln}: Backslash-Escape \\\" wird in Mermaid-Labels nicht unterstützt.")
                    elif not (rest.endswith('"') and '"' not in rest[1:-1]):
                        emit("ERR", f"Zeile {ln}: Ungültige oder verschachtelte Anführungszeichen im subgraph-Titel.")
                elif "[" in rest:
                    b_idx = rest.index("[")
                    sg_id, sg_tail = rest[:b_idx].strip(), rest[b_idx + 1:].strip()
                    if not sg_id or not NODE_ID_RE.fullmatch(sg_id) or not sg_tail.endswith("]"):
                        emit("ERR", f"Zeile {ln}: Ungültige subgraph-Syntax (nutze: subgraph id[\"Titel\"]).")
                    else:
                        inner = sg_tail[:-1].strip()
                        if inner.startswith('"'):
                            if '\\"' in inner or not (inner.endswith('"') and '"' not in inner[1:-1]):
                                emit("ERR", f"Zeile {ln}: Verschachtelte Anführungszeichen oder \\\" im subgraph-Titel.")
                        elif any(c in inner for c in '()[]{}"'):
                            emit("ERR", f"Zeile {ln}: Ungequotete Klammern/Anführungszeichen im subgraph-Titel (nutze [\"...\"]).")
                elif any(c in rest for c in '()[]{}"'):
                    emit("ERR", f"Zeile {ln}: Ungequotete Klammern/Anführungszeichen im subgraph-Titel (nutze: subgraph id[\"Titel\"]).")
                continue

            i = 0
            n = len(s)
            while i < n:
                if s[i].isspace() or s[i] in ";&":
                    i += 1
                    continue
                if s.startswith("%%", i):
                    break
                if s.startswith(":::", i):
                    i += 3
                    cm = re.match(r"[\w-]+", s[i:])
                    if cm:
                        i += cm.end()
                    continue

                lm = LINK_OP_RE.match(s, i)
                if lm:
                    i = lm.end()
                    while i < n and s[i].isspace():
                        i += 1
                    if i < n and s[i] == "|":
                        i += 1
                        while i < n and s[i].isspace():
                            i += 1
                        if i < n and s[i] == '"':
                            i += 1
                            escaped = False
                            while i < n and s[i] != '"':
                                if s[i:i + 2] == '\\"':
                                    emit("ERR", f"Zeile {ln}: Backslash-Escape \\\" wird in Mermaid-Kantenlabels nicht unterstützt.")
                                    escaped = True
                                    break
                                i += 1
                            if escaped:
                                break
                            if i >= n:
                                emit("ERR", f"Zeile {ln}: Ungeschlossenes '\"' im Kantenlabel.")
                                break
                            i += 1
                            while i < n and s[i].isspace():
                                i += 1
                            if i >= n or s[i] != "|":
                                emit("ERR", f"Zeile {ln}: Verschachtelte gerade '\"' oder fehlendes '|' im Kantenlabel.")
                                break
                            i += 1
                        else:
                            end_bar = s.find("|", i)
                            if end_bar == -1:
                                emit("ERR", f"Zeile {ln}: Ungeschlossenes Kantenlabel '|...|'.")
                                break
                            if any(c in s[i:end_bar] for c in '()[]{}"'):
                                emit("ERR", f"Zeile {ln}: Ungequotete Klammern oder '\"' im Kantenlabel (nutze |\"...\"|).")
                                break
                            i = end_bar + 1
                    continue

                ilm = INLINE_LINK_START_RE.match(s, i)
                if ilm:
                    i = ilm.end()
                    if i < n and s[i] == '"':
                        i += 1
                        escaped = False
                        while i < n and s[i] != '"':
                            if s[i:i + 2] == '\\"':
                                emit("ERR", f"Zeile {ln}: Backslash-Escape \\\" wird in Mermaid-Kantenlabels nicht unterstützt.")
                                escaped = True
                                break
                            i += 1
                        if escaped:
                            break
                        if i >= n:
                            emit("ERR", f"Zeile {ln}: Ungeschlossenes '\"' im Inline-Kantenlabel.")
                            break
                        i += 1
                        while i < n and s[i].isspace():
                            i += 1
                        end_m = INLINE_LINK_END_RE.match(s, i)
                        if not end_m:
                            emit("ERR", f"Zeile {ln}: Verschachtelte gerade '\"' oder fehlender Pfeilabschluss im Kantenlabel.")
                            break
                        i = end_m.end()
                    else:
                        end_m = INLINE_LINK_END_RE.search(s, i)
                        if not end_m:
                            emit("ERR", f"Zeile {ln}: Ungeschlossene Inline-Kante.")
                            break
                        if any(c in s[i:end_m.start()] for c in '()[]{}"'):
                            emit("ERR", f"Zeile {ln}: Ungequotete Klammern oder '\"' im Kantenlabel.")
                            break
                        i = end_m.end()
                    continue

                nm = NODE_ID_RE.match(s, i)
                if nm:
                    node_id = nm.group(0)
                    i = nm.end()
                    if node_id not in ("subgraph", "end"):
                        unique_nodes.add(node_id)
                    matched_shape = None
                    for opener, closers in SHAPE_OPENERS:
                        if s.startswith(opener, i):
                            matched_shape = (opener, closers)
                            break
                    if matched_shape is not None:
                        opener, closers = matched_shape
                        i += len(opener)
                        while i < n and s[i].isspace():
                            i += 1
                        if i < n and s[i] == '"':
                            i += 1
                            bad = False
                            while i < n and s[i] != '"':
                                if s[i:i + 2] == '\\"':
                                    emit("ERR", f"Zeile {ln}: Backslash-Escape \\\" wird in Mermaid-Knotenlabels nicht unterstützt (nutze '...' oder „...“).")
                                    bad = True
                                    break
                                i += 1
                            if bad:
                                break
                            if i >= n:
                                emit("ERR", f"Zeile {ln}: Ungeschlossenes '\"' im Knotenlabel '{node_id}'.")
                                break
                            i += 1
                            while i < n and s[i].isspace():
                                i += 1
                            closed_by = next((c for c in closers if s.startswith(c, i)), None)
                            if closed_by is None:
                                emit("ERR", f"Zeile {ln}: Verschachtelte gerade '\"' oder fehlender Abschluss '{closers[0]}' in Knoten '{node_id}'.")
                                break
                            i += len(closed_by)
                        else:
                            best_pos = -1
                            best_closer = ""
                            for c in closers:
                                cpos = s.find(c, i)
                                if cpos != -1 and (best_pos == -1 or cpos < best_pos):
                                    best_pos = cpos
                                    best_closer = c
                            if best_pos == -1:
                                emit("ERR", f"Zeile {ln}: Ungeschlossene Knotenform '{opener}' bei Knoten '{node_id}'.")
                                break
                            inner = s[i:best_pos]
                            if any(ch in inner for ch in '()[]{}"'):
                                emit("ERR", f"Zeile {ln}: Ungequotete Klammern oder '\"' in Knoten '{node_id}' — bitte Label in '\"...\"' setzen.")
                                break
                            i = best_pos + len(best_closer)
                            if i < n and s[i] in ')]}"':
                                emit("ERR", f"Zeile {ln}: Überzählige Klammer nach Knoten '{node_id}' — bitte Label in '\"...\"' setzen.")
                                break
                    continue

                if s[i] in '()[]{}"':
                    emit("ERR", f"Zeile {ln}: Unerwartete ungequotete Klammer oder '\"' in Mermaid-Zeile.")
                    break
                i += 1

        if is_flowchart and len(unique_nodes) > 12:
            emit(
                "WARN",
                f"Mermaid-Block (ab Zeile {start_ln}) enthält {len(unique_nodes)} Knoten (> 12) — droht auf GitHub klein zu skalieren; Sonderfälle besser als Entscheidungstabelle darstellen.",
            )

    if not any(lvl == "ERR" for lvl, _ in reports):
        emit("OK", f"docs/ABLAUFPLAN.md: {len(blocks)} Mermaid-Diagramm(e) syntaktisch sauber geprüft.")
    return reports


for lvl, message in check_mermaid(Path(sys.argv[1])):
    print(f"{lvl}|{message}")
PY
}

ABLAUFPLAN_FILE="$ROOT/docs/ABLAUFPLAN.md"
if [ -f "$ABLAUFPLAN_FILE" ]; then
  echo
  echo "5. Ablaufplan-Mermaid-Prüfung (optional):"
  if ! command -v python3 >/dev/null 2>&1; then
    status_warn "python3 nicht im PATH — Mermaid-Prüfung für docs/ABLAUFPLAN.md übersprungen."
  else
    if ! MERMAID_REPORT="$(run_ablaufplan_mermaid_guard "$ABLAUFPLAN_FILE" 2>&1)"; then
      status_err "Mermaid-Prüfung in docs/ABLAUFPLAN.md fehlgeschlagen: $MERMAID_REPORT"
    else
      while IFS= read -r m_line || [ -n "$m_line" ]; do
        [ -z "$m_line" ] && continue
        m_level="${m_line%%|*}"
        m_msg="${m_line#*|}"
        case "$m_level" in
          OK)   status_ok "$m_msg" ;;
          WARN) status_warn "$m_msg" ;;
          ERR)  status_err "$m_msg" ;;
          *)    status_err "Unbekannte Mermaid-Prüfausgabe: $m_line" ;;
        esac
      done <<< "$MERMAID_REPORT"
    fi
  fi
fi

echo
if [ $ERRORS -eq 0 ]; then
  echo -e "\033[0;32mVERDICT: PIPELINE OK\033[0m"
  exit 0
else
  echo -e "\033[0;31mVERDICT: PIPELINE ERRORS ($ERRORS Fehler)\033[0m"
  exit 1
fi
