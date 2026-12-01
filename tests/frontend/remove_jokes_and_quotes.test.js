import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '../..');
const indexHtml = fs.readFileSync(path.join(rootDir, 'gui/static/index.html'), 'utf8');
const appJs = fs.readFileSync(path.join(rootDir, 'gui/static/app.js'), 'utf8');
const filmWizardJs = fs.readFileSync(path.join(rootDir, 'gui/static/js/film_wizard.js'), 'utf8');

test('AK4: index.html and app.js remove joke/quote settings, modals, triggers and queue tracking while preserving prevQueueHadActiveJobs', () => {
    for (const removedId of ['settings-show-jokes', 'settings-show-quote']) {
        assert.equal(indexHtml.includes(removedId), false, `index.html must not contain ${removedId}`);
    }

    const removedSymbols = [
        'showJokeModal',
        'showQuoteModal',
        'triggerLaunchJoke',
        'triggerLaunchQuote',
        'knownFinishedJobs',
        'isFirstQueuePoll',
        '/api/joke',
        '/api/quote',
    ];
    for (const sym of removedSymbols) {
        assert.equal(appJs.includes(sym), false, `app.js must not contain ${sym}`);
    }

    assert.equal(appJs.includes('prevQueueHadActiveJobs'), true, 'app.js must preserve prevQueueHadActiveJobs');
});

test('AK5: Cache-Busting is synchronously >= 135 across index.html, all 12 app.js imports and all 3 film_wizard.js imports, with utilities.css?v=1 unchanged', () => {
    const styleMatch = indexHtml.match(/<link\s+[^>]*href=["']style\.css\?v=(\d+)["']/);
    const appMatch = indexHtml.match(/<script\s+[^>]*src=["']app\.js\?v=(\d+)["']/);
    const utilitiesMatch = indexHtml.match(/<link\s+[^>]*href=["']utilities\.css\?v=(\d+)["']/);

    assert.ok(styleMatch, 'index.html must include style.css?v=<num>');
    assert.ok(appMatch, 'index.html must include app.js?v=<num>');
    assert.ok(utilitiesMatch, 'index.html must include utilities.css?v=<num>');

    const version = styleMatch[1];
    assert.ok(Number(version) >= 135, `Expected cache-busting >= 135, got ${version}`);
    assert.equal(appMatch[1], version, 'app.js version must match style.css version');
    assert.equal(utilitiesMatch[1], '1', 'utilities.css?v=1 must remain unchanged');

    const appImports = [...appJs.matchAll(/import\s+(?:\{[^}]*\}|\*\s+as\s+[^'"]+|[\w$]+)\s+from\s+['"](\.\/js\/[^'"]+)['"]/g)].map((m) => m[1]);
    assert.equal(appImports.length, 12, `Expected 12 relative imports in app.js, found ${appImports.length}`);
    for (const imp of appImports) {
        const m = imp.match(/\?v=(\d+)$/);
        assert.ok(m, `app.js import missing ?v=: ${imp}`);
        assert.equal(m[1], version, `app.js import ${imp} must use ?v=${version}`);
    }

    const wizardImports = [...filmWizardJs.matchAll(/import\s+(?:\{[\s\S]*?\}|\*\s+as\s+[^'"]+|[\w$]+)\s+from\s+['"](\.\/[^'"]+)['"]/g)].map((m) => m[1]);
    assert.equal(wizardImports.length, 3, `Expected 3 relative imports in film_wizard.js, found ${wizardImports.length}`);
    for (const imp of wizardImports) {
        const m = imp.match(/\?v=(\d+)$/);
        assert.ok(m, `film_wizard.js import missing ?v=: ${imp}`);
        assert.equal(m[1], version, `film_wizard.js import ${imp} must use ?v=${version}`);
    }
});

function createRenderQueueSandbox() {
    const byId = new Map();
    const makeEl = (tagName = 'div') => {
        const classes = new Set();
        const el = {
            tagName: tagName.toUpperCase(),
            innerHTML: '',
            textContent: '',
            children: [],
            style: {},
            classList: {
                add: (...ns) => ns.forEach((n) => classes.add(n)),
                remove: (...ns) => ns.forEach((n) => classes.delete(n)),
                contains: (n) => classes.has(n),
            },
            appendChild(child) { el.children.push(child); return child; },
            querySelectorAll() { return []; },
            querySelector() { return null; },
            addEventListener() {},
        };
        return el;
    };
    const document = {
        cookie: '',
        hidden: false,
        visibilityState: 'visible',
        documentElement: { style: { setProperty() {}, removeProperty() {} } },
        body: makeEl('body'),
        createElement: (tag) => makeEl(tag),
        getElementById(id) {
            if (!byId.has(id)) byId.set(id, makeEl('div'));
            return byId.get(id);
        },
        querySelectorAll: () => [],
        querySelector: () => null,
        addEventListener() {},
    };
    const noopFetch = async () => ({ ok: true, status: 200, json: async () => ({ jobs: [] }) });
    const sandbox = {
        window: { fetch: noopFetch, location: { reload() {} }, scrollTo() {}, addEventListener() {} },
        document,
        fetch: noopFetch,
        Headers: class Headers {},
        console: { log() {}, warn() {}, error() {} },
        alert() {},
        confirm: () => true,
        setTimeout,
        clearTimeout,
        setInterval: () => 1,
        clearInterval() {},
        localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
        URLSearchParams,
    };
    sandbox.globalThis = sandbox;
    const stripped = appJs.replace(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, '');
    vm.createContext(sandbox);
    vm.runInContext(stripped, sandbox);
    return sandbox;
}

test('AK4 behavior: renderQueue active->finished transition triggers homepage refresh and respects queueCompletionRefreshInFlight', async () => {
    const sandbox = createRenderQueueSandbox();
    let dashboardCalls = 0;
    let summaryCalls = 0;
    let resolvePendingRefresh;

    sandbox.loadDashboard = () => {
        dashboardCalls += 1;
        return new Promise((resolve) => {
            resolvePendingRefresh = resolve;
        });
    };
    sandbox.loadHomeLibrarySummary = async () => {
        summaryCalls += 1;
    };

    // Active job sets prevQueueHadActiveJobs = true without triggering refresh
    sandbox.renderQueue([{ id: 'j1', status: 'running', project_name: 'Film A' }]);
    assert.equal(dashboardCalls, 0);
    assert.equal(summaryCalls, 0);
    assert.equal(vm.runInContext('prevQueueHadActiveJobs', sandbox), true);

    // Transition active -> done starts refresh once and locks queueCompletionRefreshInFlight
    sandbox.renderQueue([{ id: 'j1', status: 'done', project_name: 'Film A' }]);
    assert.equal(vm.runInContext('prevQueueHadActiveJobs', sandbox), false);
    assert.equal(vm.runInContext('queueCompletionRefreshInFlight', sandbox), true);
    await Promise.resolve();
    assert.equal(dashboardCalls, 1);
    assert.equal(summaryCalls, 1);

    // While refresh is still in-flight, another active -> done transition must not overlap
    sandbox.renderQueue([{ id: 'j2', status: 'running', project_name: 'Film B' }]);
    sandbox.renderQueue([{ id: 'j2', status: 'done', project_name: 'Film B' }]);
    await Promise.resolve();
    assert.equal(dashboardCalls, 1);
    assert.equal(summaryCalls, 1);

    // Resolve first refresh and flush microtasks
    resolvePendingRefresh();
    await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(vm.runInContext('queueCompletionRefreshInFlight', sandbox), false);

    // Next active -> done transition triggers refresh again
    sandbox.renderQueue([{ id: 'j3', status: 'queued', project_name: 'Film C' }]);
    sandbox.renderQueue([{ id: 'j3', status: 'done', project_name: 'Film C' }]);
    await Promise.resolve();
    assert.equal(dashboardCalls, 2);
    assert.equal(summaryCalls, 2);
});
