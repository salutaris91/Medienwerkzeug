import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import * as nfoMod from '../../gui/static/js/nfo_editor.js';
import { importStaticModule } from './_cache_version.js';

const colMod = await importStaticModule('js/collections_ui.js');
const tagModalMod = await importStaticModule('js/tags_modal_ui.js');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const readRepo = (relPath) => fs.readFileSync(path.join(REPO_ROOT, relPath), 'utf8');
const countLines = (relPath) => {
    const content = readRepo(relPath);
    return content.length === 0 ? 0 : content.replace(/\n$/, '').split('\n').length;
};

const COLLECTION_EXPORTS = [
    'normalizeCollectionsSelection',
    'collectionsListsEqual',
    'fuzzyFilterCollections',
    'getCachedCollections',
    'setCachedCollections',
    'upsertCollectionInCache',
    'removeCollectionFromCache',
    'resetCollectionsCache',
    'ensureCollectionsLoaded',
    'renderCollectionsPicker',
    'openCollectionsNewDialog',
    'openCollectionsManageDialog',
    'openCollectionsKeywordsDialog',
];

const NFO_EXPORTS = [
    'renderNfoEditor',
    'getNfoEditorValues',
    'buildMovieNfoOverrides',
    'buildWizardMovieOverrides',
    'normalizeFskValue',
    'normalizeFsk',
    'parseFskLookupSubject',
    'buildFskLookupUrl',
    'syncFskLookupAnchor',
    'parseGenresInput',
    'parseGenres',
    'formatGenresValue',
    'formatProviderLabel',
];

const TAG_MODAL_EXPORTS = [
    'normalizeTagsList',
    'evaluateTagProfilesForFsk',
    'renderTagsInlineBar',
    'openTagsModal',
    'formatTagsSummary',
    'isTagsModalOpen',
];

test('E3-AK1: collections_ui.js extraction preserves named + default export parity, shared cache, <= 1200 lines & ?v=154 sync', () => {
    // 1. Named & default export parity between collections_ui.js, tags_modal_ui.js and nfo_editor.js
    const allExpected = [...NFO_EXPORTS, ...COLLECTION_EXPORTS, ...TAG_MODAL_EXPORTS].sort();
    const namedActual = Object.keys(nfoMod).filter((k) => k !== 'default').sort();
    const defaultActual = Object.keys(nfoMod.default || {}).sort();
    assert.deepEqual(namedActual, allExpected, 'nfo_editor.js named exports must match baseline');
    assert.deepEqual(defaultActual, allExpected, 'nfo_editor.js default export keys must match baseline');

    for (const key of allExpected) {
        assert.strictEqual(typeof nfoMod[key], 'function', `nfo_editor.js.${key} must be a function`);
        assert.strictEqual(nfoMod[key], nfoMod.default[key], `nfo_editor.js default.${key} must match named export`);
    }
    for (const key of COLLECTION_EXPORTS) {
        assert.strictEqual(nfoMod[key], colMod[key], `nfo_editor.js.${key} must re-export collections_ui.js.${key}`);
        assert.strictEqual(nfoMod.default[key], colMod[key], `nfo_editor.js default.${key} must reference collections_ui.js.${key}`);
    }
    for (const key of TAG_MODAL_EXPORTS) {
        assert.strictEqual(nfoMod[key], tagModalMod[key], `nfo_editor.js.${key} must re-export tags_modal_ui.js.${key}`);
        assert.strictEqual(nfoMod.default[key], tagModalMod[key], `nfo_editor.js default.${key} must reference tags_modal_ui.js.${key}`);
    }

    // Shared singleton cache state between direct module import and nfo_editor.js re-export
    nfoMod.resetCollectionsCache();
    try {
        colMod.setCachedCollections([{ id: 'e3-1', name: 'Sci-Fi Klassiker', items: [] }]);
        assert.equal(nfoMod.getCachedCollections().length, 1);
        assert.equal(nfoMod.default.getCachedCollections()[0].name, 'Sci-Fi Klassiker');
    } finally {
        nfoMod.resetCollectionsCache();
    }

    // 2. Line ceiling for nfo_editor.js & acyclic dependency
    const nfoLines = countLines('gui/static/js/nfo_editor.js');
    assert.ok(nfoLines <= 1200, `Expected nfo_editor.js <= 1200 lines, got ${nfoLines}`);
    const colSrc = readRepo('gui/static/js/collections_ui.js');
    assert.ok(!/from\s+['"]\.\/nfo_editor\.js/.test(colSrc), 'collections_ui.js must not circularly import nfo_editor.js');

    // 3. Synchronous cache-busting >= ?v=154 and preserved 12/3 import counts
    const html = readRepo('gui/static/index.html');
    const appJs = readRepo('gui/static/app.js');
    const wizJs = readRepo('gui/static/js/film_wizard.js');
    const nfoJs = readRepo('gui/static/js/nfo_editor.js');

    const styleV = html.match(/href="style\.css\?v=(\d+)"/)?.[1];
    const appV = html.match(/src="app\.js\?v=(\d+)"/)?.[1];
    assert.ok(Number(appV) >= 154, `Expected app.js?v>=154, got ${appV}`);
    assert.equal(styleV, appV, 'style.css?v= must match app.js?v=');
    assert.match(html, /href="utilities\.css\?v=1"/);

    const appImports = [...appJs.matchAll(/from\s+['"]\.\/js\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
    assert.equal(appImports.length, 12, 'app.js must keep exactly 12 relative ?v= imports');
    assert.ok(appImports.every((v) => v === appV), 'All app.js imports must match index.html ?v=');
    assert.ok(!appJs.includes('collections_ui.js'), 'app.js must import collections exclusively via nfo_editor.js');

    const wizImports = [...wizJs.matchAll(/from\s+['"]\.\/[^'"]+\?v=(\d+)['"]/g)].map((m) => m[1]);
    assert.equal(wizImports.length, 3, 'film_wizard.js must keep exactly 3 relative ?v= imports');
    assert.ok(wizImports.every((v) => v === appV), 'All film_wizard.js imports must match index.html ?v=');
    assert.ok(!wizJs.includes('collections_ui.js'), 'film_wizard.js must import collections exclusively via nfo_editor.js');

    const nfoColImport = nfoJs.match(/from\s+['"]\.\/collections_ui\.js\?v=(\d+)['"]/);
    assert.ok(nfoColImport && nfoColImport[1] === appV, `nfo_editor.js must import ./collections_ui.js?v=${appV}`);
});

test('E3-AK2: net production line reduction >= 550 lines (<= 7105) & ROADMAP #117/#118/#120 updated', () => {
    const prodFiles = [
        'gui/core/collections.py',
        'gui/core/emby_connector.py',
        'gui/core/emby_pending.py',
        'gui/core/collection_artwork.py',
        'gui/core/collection_matcher.py',
        'gui/static/js/nfo_editor.js',
        'gui/static/js/collections_ui.js',
    ];
    const totalLines = prodFiles.reduce((sum, f) => sum + countLines(f), 0);
    assert.ok(
        totalLines <= 7105,
        `Expected total collection production code <= 7105 lines (>= 550 below 7655), got ${totalLines}`
    );

    const rm = readRepo('ROADMAP.md');
    const r117 = rm.indexOf('## 117.');
    const r118 = rm.indexOf('## 118.');
    const r119 = rm.indexOf('## 119.');
    const r120 = rm.indexOf('## 120.');
    const r121 = rm.indexOf('## 121.');
    assert.ok(r117 > 0 && r118 > r117 && r119 > r118 && r120 > r119 && r121 > r120);

    assert.match(rm.slice(r117, r118), /- \[x\] \*\*Status:\*\* erledigt \(2026-12-19 —/);
    assert.match(rm.slice(r118, r119), /- \[x\] \*\*Status:\*\* erledigt \(2026-12-19 —/);
    const sec120 = rm.slice(r120, r121);
    assert.match(sec120, /- \[x\] \*\*Status:\*\* erledigt \(2026-12-20/);
    assert.match(sec120, /\[x\] erledigt[\s\S]*tests\/test_roadmap_113_e1_emby_connector\.py[\s\S]*os\.path\.realpath/);
});
