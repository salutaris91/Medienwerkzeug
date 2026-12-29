#!/usr/bin/env bash
#
# build-agents-md.sh — erzeugt die projektlokale AGENTS.md aus CLAUDE.md (global-first).
#
# CLAUDE.md ist die kanonische Quelle für den Projektteil (im Kit wie in jedem
# Zielprojekt). Die generischen Hausregeln aus rules/*.md liegen ausschließlich
# GLOBAL (ausgespielt via scripts/build-global.sh nach ~/.claude/CLAUDE.md,
# ~/.codex/AGENTS.md, ~/.gemini/GEMINI.md und ~/.config/opencode/AGENTS.md) und
# werden bewusst NICHT in die lokale AGENTS.md eingebettet (verhindert Drift,
# Doppelladung in Antigravity/OpenCode und Überschreitung des kumulativen
# 32-KiB-Budgets in Codex/ChatGPT).
#
# Es wird nur die Root-AGENTS.md geschrieben (kein redundantes .agents/AGENTS.md).
#
# Aufruf:
#   scripts/build-agents-md.sh            -> baut im Repo-Root (Verzeichnis über diesem Skript)
#   scripts/build-agents-md.sh /ziel/pfad -> baut CLAUDE.md -> AGENTS.md in /ziel/pfad

set -euo pipefail
export LC_ALL=C.UTF-8

if [ "${1:-}" != "" ]; then
  ROOT="$(cd "$1" && pwd)"
else
  ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
fi
SRC="$ROOT/CLAUDE.md"
OUT="$ROOT/AGENTS.md"

if [ ! -f "$SRC" ]; then
  echo "Fehler: $SRC nicht gefunden." >&2
  exit 1
fi

TMP="$(mktemp)"
trap 'rm -f "$TMP"' EXIT

{
  echo "<!-- AUTOMATISCH GENERIERT aus CLAUDE.md durch scripts/build-agents-md.sh."
  echo "     NICHT direkt bearbeiten — Projektblock in CLAUDE.md ändern und neu bauen."
  echo "     Generische Hausregeln liegen global (im Kit gepflegt: rules/, dann build-global.sh) und sind hier nicht eingebettet. -->"
  echo
} > "$TMP"

in_claude_only=0
while IFS= read -r line || [ -n "$line" ]; do
  if [[ "$line" == *"CLAUDE-ONLY-START"* ]]; then
    in_claude_only=1
    continue
  fi
  if [[ "$line" == *"CLAUDE-ONLY-END"* ]]; then
    in_claude_only=0
    continue
  fi
  if [ "$in_claude_only" -eq 1 ]; then
    continue
  fi

  if [[ "$line" =~ ^@ ]]; then
    echo "Fehler: @-Imports werden nicht mehr unterstützt (Regeln kommen global via build-global.sh): $line" >&2
    exit 1
  elif [[ "$line" == "# CLAUDE.md"* ]]; then
    echo "# AGENTS.md${line#\# CLAUDE.md}" >> "$TMP"
  else
    echo "$line" >> "$TMP"
  fi
done < "$SRC"

mv "$TMP" "$OUT"
trap - EXIT
chmod 644 "$OUT"
echo "AGENTS.md neu erzeugt: $OUT"

# Warnung bei verwaister Altdatei .agents/AGENTS.md (wird nicht mehr erzeugt).
if [ -e "$ROOT/.agents/AGENTS.md" ] || [ -L "$ROOT/.agents/AGENTS.md" ]; then
  echo "Warnung: Verwaiste Datei $ROOT/.agents/AGENTS.md gefunden (wird nicht mehr erzeugt und führt zu Doppelladung)." >&2
  echo "         Abhilfe: git -C \"$ROOT\" rm .agents/AGENTS.md" >&2
fi

# Größen-Wächter für den reinen Projektblock
MAX_BYTES="${AGENTS_MAX_BYTES:-12000}"
BYTES="$(wc -c < "$OUT" | tr -d ' ')"
echo "Größe: ${BYTES} Bytes (Warnschwelle ${MAX_BYTES})."
if [ "$BYTES" -gt "$MAX_BYTES" ]; then
  echo "Warnung: Projekt-AGENTS.md überschreitet ${MAX_BYTES} Bytes (${BYTES} Bytes)." >&2
  echo "         Projektblock schlank halten, damit das kumulative Tool-Budget (z. B. Codex 32 KiB) frei bleibt." >&2
fi
