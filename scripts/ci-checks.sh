#!/usr/bin/env bash
#
# ci-checks.sh — Zentrale CI-Checks für lokales Ausführen, GitHub Actions und andere Worker.
#

set -euo pipefail

echo "=== 1. Syntax Check ==="
for script in scripts/*.sh; do
  if [ -f "$script" ]; then
    bash -n "$script"
  fi
done
echo "[OK] Syntax Check"
echo ""

echo "=== 2. Whitespace Check ==="
# Prüfe gestagte Änderungen auf Whitespace-Fehler
if ! git diff --cached --check; then
  echo "::error::Whitespace-Fehler in gestagten Änderungen gefunden!"
  exit 1
fi

# Vor dem allerersten Commit (pre-commit in frischem Repo) gibt es noch kein
# HEAD — dann deckt der --cached-Check oben alles ab, der Bereichs-Check entfällt.
if git rev-parse --verify HEAD >/dev/null 2>&1; then
  DIFF_BASE="${CI_BASE_REF:-HEAD~1}"
  if ! git rev-parse --verify "$DIFF_BASE" >/dev/null 2>&1; then
    echo "Basis $DIFF_BASE existiert nicht (erstes Commit?), falle auf empty-tree zurück."
    DIFF_BASE="4b825dc642cb6eb9a060e54bf8d69288fbee4904"
  fi
  echo "Prüfe gegen Basis: $DIFF_BASE"
  git diff --check "$DIFF_BASE" HEAD
else
  echo "Noch kein HEAD (erster Commit) — nur gestagte Änderungen geprüft."
fi
echo "[OK] Keine Trailing Whitespaces"
echo ""

echo "=== 3. Secrets Check ==="
if forbidden="$(git ls-files | grep -iE '(^|/)\.env($|\.)|\.key$|\.pem$|id_rsa|id_ed25519' | grep -v '\.env\.example$')"; then
  if [ -n "$forbidden" ]; then
    echo "::error::Verbotene Dateien (Secrets/Keys) gefunden!"
    echo "$forbidden"
    exit 1
  fi
fi
echo "[OK] Keine verbotenen Secrets eingecheckt"
echo ""

echo "=== 4. Pipeline Validation ==="
./scripts/validate-pipeline.sh "$PWD"
echo "[OK] validate-pipeline.sh erfolgreich"
echo ""

echo "=== 5. Drift Check (Generierte Artefakte) ==="
DRIFT_TARGETS=""
if [ -f "./scripts/build-agents-md.sh" ]; then
  ./scripts/build-agents-md.sh .
  DRIFT_TARGETS="$DRIFT_TARGETS AGENTS.md"
fi
if [ -f "./scripts/build-skills.sh" ]; then
  ./scripts/build-skills.sh
  DRIFT_TARGETS="$DRIFT_TARGETS .agents/skills/ .claude/skills/"
fi
if [ -d "./rules" ] && [ -f "./scripts/gate-a2/build-worker-rules.sh" ]; then
  ./scripts/gate-a2/build-worker-rules.sh
  DRIFT_TARGETS="$DRIFT_TARGETS scripts/gate-a2/worker-rules.generated.md"
fi

if [ -n "$DRIFT_TARGETS" ]; then
  git diff --exit-code $DRIFT_TARGETS || {
    echo "::error::Drift gefunden! Bitte die Build-Skripte lokal ausführen und die generierten Artefakte mitcommitten."
    exit 1
  }
  echo "[OK] Kein Artefakt-Drift"
fi
echo ""

echo "=== 6. Kit Preflight ==="
if [ -f "./scripts/kit-preflight.py" ] && [ -f "./config/opencode-agents.json" ]; then
  ./scripts/kit-preflight.py
  echo "[OK] kit-preflight.py erfolgreich"
else
  echo "[OK] Kein Kit oder keine SoT vorhanden, überspringe Kit-Preflight."
fi
echo ""

echo "=== 7. Python Testsuiten ==="
TEST_PATHS=()
CANDIDATE_PATHS=(
  "scripts/gate-a2/tests"
  "scripts/opencode-bridge/tests"
  "scripts/kit-assistant-bridge/tests"
  "scripts/tests"
)

for dir in "${CANDIDATE_PATHS[@]}"; do
  if [ -d "$dir" ]; then
    TEST_PATHS+=("$dir")
    echo "[OK] $dir → vorhanden (wird ausgeführt)"
  else
    echo "[SKIP] $dir → nicht vorhanden"
  fi
done

if [ ${#TEST_PATHS[@]} -gt 0 ]; then
  if ! command -v pytest >/dev/null 2>&1 && ! python3 -m pytest --version >/dev/null 2>&1; then
    echo "::error::pytest ist nicht installiert oder nicht im PATH!"
    exit 1
  fi
  env -u GIT_DIR -u GIT_INDEX_FILE -u GIT_WORK_TREE -u GIT_PREFIX \
    python3 -m pytest "${TEST_PATHS[@]}" -q
  echo "[OK] Python Testsuiten erfolgreich"
  echo ""
else
  echo "[OK] Keine Python-Testsuiten vorhanden, überspringe Testausführung."
  echo ""
fi

echo "=== 8. Shell-Testskripte ==="
SHELL_TEST_DIR="scripts/tests"
if [ -d "$SHELL_TEST_DIR" ]; then
  echo "[OK] $SHELL_TEST_DIR → vorhanden (wird ausgeführt)"
  # Execute every *.sh test script found in the directory
  FOUND_SHELL_TESTS=0
  for sh_test in "$SHELL_TEST_DIR"/*.sh; do
    if [ -f "$sh_test" ]; then
      FOUND_SHELL_TESTS=1
      bash "$sh_test" || {
        echo "::error::$sh_test fehlgeschlagen mit Exit-Code $?!"
        exit 1
      }
    fi
  done
  if [ "$FOUND_SHELL_TESTS" -eq 1 ]; then
    echo "[OK] Shell-Testskripte erfolgreich"
  else
    echo "[SKIP] $SHELL_TEST_DIR → keine *.sh-Dateien vorhanden"
  fi
  echo ""
else
  echo "[SKIP] $SHELL_TEST_DIR → nicht vorhanden"
  echo ""
fi

echo "=== 9. Globaler Rollout (nur lokal, nur Warnung) ==="
# Warnt, wenn ~/.claude usw. hinter rules/, skills-src/ oder agents/ zurückliegen.
# Läuft nie in CI und kippt den Exit-Code von ci-checks.sh nie.
if [ -n "${CI:-}" ]; then
  echo "[SKIP] CI erkannt → globaler Rollout wird nicht geprüft"
elif [ -f "./scripts/build-global.sh" ]; then
  if ROLLOUT_OUT="$(bash ./scripts/build-global.sh --check 2>&1)"; then
    echo "[OK] Globaler Rollout aktuell"
  else
    echo "$ROLLOUT_OUT" | grep "VERALTET" || true
    echo "[WARN] Globaler Rollout veraltet gegenüber diesem Stand — nach dem Merge scripts/build-global.sh ausführen (eigenes Go)."
  fi
else
  echo "[SKIP] scripts/build-global.sh nicht vorhanden"
fi
echo ""

echo "=== ALLE CHECKS BESTANDEN ==="
