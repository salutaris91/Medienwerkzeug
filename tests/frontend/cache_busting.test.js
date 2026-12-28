import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  REPO_ROOT,
  STATIC_DIR,
  INDEX_HTML_PATH,
  parseIndexHtmlVersions,
  getStaticAssetVersion,
} from './_cache_version.js';

function walkStaticFiles(dir = STATIC_DIR) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkStaticFiles(fullPath));
    } else if (/\.(html|js|css)$/i.test(entry.name)) {
      results.push(fullPath);
    }
  }
  return results.sort();
}

function toRepoRel(absPath) {
  return path.relative(REPO_ROOT, absPath).split(path.sep).join('/');
}

/**
 * Extracts all static relative ES module specifiers from import / export-from declarations.
 */
function extractRelativeModuleSpecifiers(jsSource) {
  const specifiers = [];
  const patterns = [
    /(?:^|\n)\s*import\s+(?:type\s+)?(?:[^;'"]+?from\s+)?['"](\.\.?\/[^'"]+)['"]/g,
    /(?:^|\n)\s*export\s+(?:\*(?:\s+as\s+[\w$]+)?|\{[^}]*\})\s+from\s+['"](\.\.?\/[^'"]+)['"]/g,
  ];
  for (const re of patterns) {
    let match;
    while ((match = re.exec(jsSource)) !== null) {
      specifiers.push(match[1]);
    }
  }
  return specifiers;
}

/**
 * Pure validator for ROADMAP #61: enforces a strict ?v= bump whenever frontend assets
 * under gui/static/ changed relative to the base branch.
 */
export function evaluateCacheBumpRequirement({
  changedFiles,
  baseAppVersion,
  headAppVersion,
  baseUtilitiesVersion,
  headUtilitiesVersion,
}) {
  const staticChanges = [...new Set((changedFiles || []).map((f) => String(f).replace(/\\/g, '/')))]
    .filter((f) => f.startsWith('gui/static/') && /\.(js|css)$/i.test(f));

  if (staticChanges.length === 0) {
    return { ok: true, reason: 'Keine geänderten JS-/CSS-Dateien unter gui/static/.' };
  }

  const utilitiesChanged = staticChanges.includes('gui/static/utilities.css');
  const mainAssetChanges = staticChanges.filter((f) => f !== 'gui/static/utilities.css');
  const errors = [];

  if (mainAssetChanges.length > 0) {
    const baseNum = Number(baseAppVersion);
    const headNum = Number(headAppVersion);
    const nextNum = Number.isInteger(baseNum) && baseNum >= 0 ? baseNum + 1 : 1;
    if (!Number.isInteger(baseNum) || !Number.isInteger(headNum) || headNum <= baseNum) {
      errors.push(
        `Cache-Busting nicht erhöht (ROADMAP #61): Geänderte Frontend-Dateien [${mainAssetChanges.join(', ')}], ` +
        `aber gui/static/index.html nutzt weiterhin ?v=${headAppVersion} (Basis: ?v=${baseAppVersion}). ` +
        `Selbstreparatur: Erhöhe ?v=${baseAppVersion} auf ?v=${nextNum} in gui/static/index.html ` +
        `(style.css & app.js) sowie in allen relativen ES-Modul-Importen/-Re-Exports unter gui/static/.`,
      );
    }
  }

  if (utilitiesChanged) {
    const baseUtilNum = Number(baseUtilitiesVersion);
    const headUtilNum = Number(headUtilitiesVersion);
    const nextUtilNum = Number.isInteger(baseUtilNum) && baseUtilNum >= 0 ? baseUtilNum + 1 : 2;
    if (!Number.isInteger(baseUtilNum) || !Number.isInteger(headUtilNum) || headUtilNum <= baseUtilNum) {
      errors.push(
        `Cache-Busting für utilities.css nicht erhöht (ROADMAP #61): gui/static/utilities.css wurde geändert, ` +
        `aber gui/static/index.html nutzt weiterhin utilities.css?v=${headUtilitiesVersion} (Basis: ?v=${baseUtilitiesVersion}). ` +
        `Selbstreparatur: Erhöhe utilities.css?v=${baseUtilitiesVersion} auf utilities.css?v=${nextUtilNum} in gui/static/index.html.`,
      );
    }
  }

  if (errors.length > 0) {
    return { ok: false, message: errors.join('\n') };
  }
  return { ok: true, reason: `Cache-Busting sauber erhöht (${baseAppVersion} -> ${headAppVersion}).` };
}

/**
 * Resolves base ref & merge-base safely. Returns { available: false, reason } in isolated
 * environments (e.g. Gate-A2 containers without origin remote or shallow clones without base history).
 */
export function resolveGitBaseContext({
  repoRoot = REPO_ROOT,
  env = process.env,
  execGit = (args) => execFileSync('git', args, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }),
} = {}) {
  const candidates = [];
  if (env.GITHUB_BASE_REF) {
    candidates.push(`origin/${env.GITHUB_BASE_REF}`);
  }
  candidates.push('origin/main');

  for (const ref of [...new Set(candidates)]) {
    try {
      execGit(['rev-parse', '--verify', '--quiet', `${ref}^{commit}`]);
      const mergeBase = execGit(['merge-base', ref, 'HEAD']).trim();
      if (!mergeBase) continue;
      const baseIndexHtml = execGit(['show', `${mergeBase}:gui/static/index.html`]);
      const diffOut = execGit(['diff', '--name-only', mergeBase, '--', 'gui/static']);
      const untrackedOut = execGit(['ls-files', '--others', '--exclude-standard', '--', 'gui/static']);
      const changedFiles = [...diffOut.split(/\r?\n/), ...untrackedOut.split(/\r?\n/)]
        .map((line) => line.trim())
        .filter(Boolean);
      return { available: true, baseRef: ref, mergeBase, baseIndexHtml, changedFiles };
    } catch {
      // Try next candidate or fall through to clean skip
    }
  }

  return {
    available: false,
    reason: 'Kein Basis-Ref (z. B. origin/main) oder gemeinsame Git-Historie verfügbar (z. B. isolierter Gate-A2-Container).',
  };
}

test('Cache-Busting: index.html style.css, app.js and utilities.css carry valid synchronous ?v= versions', () => {
  const indexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
  const { appVersion, styleVersion, utilitiesVersion } = parseIndexHtmlVersions(indexHtml);

  assert.ok(
    appVersion && /^\d+$/.test(appVersion),
    `gui/static/index.html muss <script type="module" src="app.js?v=<N>"> mit numerischer Version enthalten (gefunden: ${String(appVersion)}).`,
  );
  assert.ok(
    styleVersion && /^\d+$/.test(styleVersion),
    `gui/static/index.html muss <link rel="stylesheet" href="style.css?v=<N>"> mit numerischer Version enthalten (gefunden: ${String(styleVersion)}).`,
  );
  assert.equal(
    styleVersion,
    appVersion,
    `Version-Mismatch in gui/static/index.html: style.css?v=${styleVersion} != app.js?v=${appVersion}. ` +
    `Selbstreparatur: Setze beide auf ?v=${Math.max(Number(styleVersion), Number(appVersion))}.`,
  );
  assert.ok(
    utilitiesVersion && /^\d+$/.test(utilitiesVersion),
    `gui/static/index.html muss <link rel="stylesheet" href="utilities.css?v=<N>"> mit numerischer Version enthalten (gefunden: ${String(utilitiesVersion)}).`,
  );
});

test('Cache-Busting: all relative ES-module imports/re-exports across every JS file in gui/static/ match index.html ?v=', () => {
  const expectedVersion = getStaticAssetVersion();
  const jsFiles = walkStaticFiles().filter((f) => f.endsWith('.js'));
  const mismatches = [];
  let totalChecked = 0;

  for (const absPath of jsFiles) {
    const relPath = toRepoRel(absPath);
    const src = fs.readFileSync(absPath, 'utf8');
    const specifiers = extractRelativeModuleSpecifiers(src);
    for (const spec of specifiers) {
      totalChecked += 1;
      const m = spec.match(/\?v=(\d+)$/);
      if (!m) {
        mismatches.push(`${relPath}: "${spec}" (fehlendes ?v=${expectedVersion})`);
      } else if (m[1] !== expectedVersion) {
        mismatches.push(`${relPath}: "${spec}" (gefunden ?v=${m[1]}, erwartet ?v=${expectedVersion})`);
      }
    }
  }

  assert.ok(
    totalChecked >= 20,
    `Erwartete mindestens 20 relative ES-Modul-Imports/-Re-Exports unter gui/static/, aber nur ${totalChecked} gefunden.`,
  );
  assert.equal(
    mismatches.length,
    0,
    `Asynchrone Cache-Busting-Imports unter gui/static/ gefunden:\n- ${mismatches.join('\n- ')}\n` +
    `Selbstreparatur: Alle betroffenen Importe/Re-Exports auf ?v=${expectedVersion} angleichen (passend zu gui/static/index.html).`,
  );
});

test('Cache-Busting: zero stale literal ?v=<N> leftovers anywhere under gui/static/', () => {
  const indexHtml = fs.readFileSync(INDEX_HTML_PATH, 'utf8');
  const { appVersion, utilitiesVersion } = parseIndexHtmlVersions(indexHtml);
  const stale = [];

  for (const absPath of walkStaticFiles()) {
    const relPath = toRepoRel(absPath);
    const src = fs.readFileSync(absPath, 'utf8');
    for (const match of src.matchAll(/\?v=(\d+)/g)) {
      const found = match[1];
      if (found === appVersion) continue;
      if (relPath === 'gui/static/index.html' && found === utilitiesVersion) {
        const before = src.slice(Math.max(0, match.index - 24), match.index);
        if (before.endsWith('utilities.css')) continue;
      }
      stale.push(`${relPath}: veraltetes ?v=${found} (erwartet ?v=${appVersion})`);
    }
  }

  assert.equal(
    stale.length,
    0,
    `Veraltete ?v=-Reste in gui/static/ gefunden:\n- ${stale.join('\n- ')}\n` +
    `Selbstreparatur: Alle genannten Stellen auf ?v=${appVersion} aktualisieren.`,
  );
});

test('Cache-Busting (ROADMAP #61): evaluateCacheBumpRequirement enforces bump with actionable next ?v= hint', () => {
  const missingBump = evaluateCacheBumpRequirement({
    changedFiles: ['gui/static/js/film_wizard.js'],
    baseAppVersion: '172',
    headAppVersion: '172',
    baseUtilitiesVersion: '1',
    headUtilitiesVersion: '1',
  });
  assert.equal(missingBump.ok, false);
  assert.match(missingBump.message, /Selbstreparatur: Erhöhe \?v=172 auf \?v=173/);
  assert.match(missingBump.message, /gui\/static\/js\/film_wizard\.js/);

  const bumped = evaluateCacheBumpRequirement({
    changedFiles: ['gui/static/js/film_wizard.js', 'gui/static/index.html'],
    baseAppVersion: '172',
    headAppVersion: '173',
    baseUtilitiesVersion: '1',
    headUtilitiesVersion: '1',
  });
  assert.equal(bumped.ok, true);

  const nonStaticOnly = evaluateCacheBumpRequirement({
    changedFiles: ['gui/core/tags_batch.py', 'tests/frontend/cache_busting.test.js', 'ROADMAP.md'],
    baseAppVersion: '172',
    headAppVersion: '172',
    baseUtilitiesVersion: '1',
    headUtilitiesVersion: '1',
  });
  assert.equal(nonStaticOnly.ok, true);

  const missingUtilitiesBump = evaluateCacheBumpRequirement({
    changedFiles: ['gui/static/utilities.css'],
    baseAppVersion: '172',
    headAppVersion: '172',
    baseUtilitiesVersion: '1',
    headUtilitiesVersion: '1',
  });
  assert.equal(missingUtilitiesBump.ok, false);
  assert.match(missingUtilitiesBump.message, /utilities\.css\?v=1 auf utilities\.css\?v=2/);

  const bumpedUtilities = evaluateCacheBumpRequirement({
    changedFiles: ['gui/static/utilities.css', 'gui/static/index.html'],
    baseAppVersion: '172',
    headAppVersion: '172',
    baseUtilitiesVersion: '1',
    headUtilitiesVersion: '2',
  });
  assert.equal(bumpedUtilities.ok, true);

  const downgraded = evaluateCacheBumpRequirement({
    changedFiles: ['gui/static/style.css'],
    baseAppVersion: '172',
    headAppVersion: '171',
    baseUtilitiesVersion: '1',
    headUtilitiesVersion: '1',
  });
  assert.equal(downgraded.ok, false);
  assert.match(downgraded.message, /auf \?v=173/);
});

test('Cache-Busting (ROADMAP #61): resolveGitBaseContext skips cleanly without origin remote (Gate-A2 container safe)', () => {
  const ctx = resolveGitBaseContext({
    env: {},
    execGit: () => {
      throw new Error('fatal: Needed a single revision');
    },
  });
  assert.equal(ctx.available, false);
  assert.match(ctx.reason, /origin\/main|Gate-A2/);
});

test('Cache-Busting (ROADMAP #61): changed gui/static/ files require strictly higher ?v= than base branch', (t) => {
  const ctx = resolveGitBaseContext();
  if (!ctx.available) {
    t.skip(ctx.reason);
    return;
  }

  const baseVersions = parseIndexHtmlVersions(ctx.baseIndexHtml);
  const headVersions = parseIndexHtmlVersions(fs.readFileSync(INDEX_HTML_PATH, 'utf8'));
  const result = evaluateCacheBumpRequirement({
    changedFiles: ctx.changedFiles,
    baseAppVersion: baseVersions.appVersion,
    headAppVersion: headVersions.appVersion,
    baseUtilitiesVersion: baseVersions.utilitiesVersion,
    headUtilitiesVersion: headVersions.utilitiesVersion,
  });

  assert.equal(result.ok, true, result.message || 'Cache-Busting-Erhöhung fehlt.');
});
