import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(__dirname, '../..');
export const STATIC_DIR = path.join(REPO_ROOT, 'gui', 'static');
export const INDEX_HTML_PATH = path.join(STATIC_DIR, 'index.html');

/**
 * Extracts app.js, style.css and utilities.css ?v= versions from an index.html string.
 */
export function parseIndexHtmlVersions(indexHtml) {
  const appMatch = String(indexHtml || '').match(/<script\s+[^>]*src=["']app\.js\?v=([^"']+)["']/);
  const styleMatch = String(indexHtml || '').match(/<link\s+[^>]*href=["']style\.css\?v=([^"']+)["']/);
  const utilitiesMatch = String(indexHtml || '').match(/<link\s+[^>]*href=["']utilities\.css\?v=([^"']+)["']/);
  return {
    appVersion: appMatch ? appMatch[1] : null,
    styleVersion: styleMatch ? styleMatch[1] : null,
    utilitiesVersion: utilitiesMatch ? utilitiesMatch[1] : null,
  };
}

/**
 * Reads the active numeric ?v= cache-busting version from gui/static/index.html (e.g. "172").
 */
export function getStaticAssetVersion(indexHtmlPath = INDEX_HTML_PATH) {
  const html = fs.readFileSync(indexHtmlPath, 'utf8');
  const { appVersion } = parseIndexHtmlVersions(html);
  if (!appVersion || !/^\d+$/.test(appVersion)) {
    throw new Error(
      `Konnte numerische app.js?v=<N>-Version in ${indexHtmlPath} nicht lesen (gefunden: ${String(appVersion)}).`,
    );
  }
  return appVersion;
}

/**
 * Dynamically imports a module under gui/static/ with the active ?v=<N> query parameter so
 * Node ESM shares the exact same module instance and singleton caches as production imports.
 */
export function importStaticModule(relPath) {
  const normalized = String(relPath).replace(/^\/+/, '');
  const version = getStaticAssetVersion();
  const absUrl = pathToFileURL(path.join(STATIC_DIR, normalized)).href;
  return import(`${absUrl}?v=${version}`);
}
