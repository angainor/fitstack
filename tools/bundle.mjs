#!/usr/bin/env node
// Dependency-free bundler for this app's controlled ES-module syntax.
// Inlines JS and CSS into a single overlay.html that works from file://.

import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ENTRY = path.join(ROOT, 'js', 'main.js');
const HTML = path.join(ROOT, 'index.html');
const CSS = path.join(ROOT, 'css', 'styles.css');
const WORKOUTS_CSS = path.join(ROOT, 'css', 'workouts.css');
const OUT = path.join(ROOT, 'overlay.html');

const IMPORT_RE = /^import\s*\{([^}]*)\}\s*from\s*['"]([^'"]+)['"];?\s*$/gm;
const SIDE_EFFECT_IMPORT_RE = /^import\s*['"]([^'"]+)['"];?\s*$/gm;
const EXPORT_RE = /^export\s+(async\s+function|function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm;

const modules = new Map();
const order = [];
const visiting = new Set();
const visited = new Set();

function resolveImport(specifier, fromFile) {
  if (!specifier.startsWith('.')) {
    throw new Error(`Only relative imports are supported (${specifier})`);
  }
  return path.resolve(path.dirname(fromFile), specifier);
}

function parseBindings(source) {
  return source.split(',').map((part) => part.trim()).filter(Boolean).map((part) => {
    const alias = part.split(/\s+as\s+/);
    return alias.length === 2
      ? `${alias[0].trim()}: ${alias[1].trim()}`
      : alias[0].trim();
  });
}

async function load(file) {
  if (visited.has(file)) return;
  if (visiting.has(file)) throw new Error(`Circular import involving ${file}`);
  visiting.add(file);

  let code = await readFile(file, 'utf8');
  const imports = [];
  const dependencies = [];

  code = code.replace(IMPORT_RE, (_, names, specifier) => {
    const dependency = resolveImport(specifier, file);
    dependencies.push(dependency);
    imports.push({ dependency, bindings: parseBindings(names) });
    return '';
  });

  code = code.replace(SIDE_EFFECT_IMPORT_RE, (_, specifier) => {
    const dependency = resolveImport(specifier, file);
    dependencies.push(dependency);
    imports.push({ dependency, bindings: [] });
    return '';
  });

  const exports = [];
  code = code.replace(EXPORT_RE, (match, _kind, name) => {
    exports.push(name);
    return match.replace(/^export\s+/, '');
  });

  if (/^\s*(import|export)\s/m.test(code)) {
    throw new Error(`Unhandled import/export syntax remains in ${path.relative(ROOT, file)}`);
  }

  for (const dependency of dependencies) await load(dependency);

  visiting.delete(file);
  visited.add(file);
  modules.set(file, { code, imports, exports });
  order.push(file);
}

function variableFor(file) {
  return `__mod_${path.relative(ROOT, file).replace(/[^A-Za-z0-9_$]/g, '_')}`;
}

await load(ENTRY);

let bundle = "(() => {\n'use strict';\n";
for (const file of order) {
  const module = modules.get(file);
  bundle += `const ${variableFor(file)} = (() => {\n`;
  for (const imp of module.imports) {
    if (imp.bindings.length) {
      bundle += `const { ${imp.bindings.join(', ')} } = ${variableFor(imp.dependency)};\n`;
    } else {
      bundle += `${variableFor(imp.dependency)};\n`;
    }
  }
  bundle += `${module.code}\n`;
  bundle += `return { ${module.exports.join(', ')} };\n`;
  bundle += '})();\n';
}
bundle += '})();\n';

// Compile-only syntax check; DOM APIs are touched only at runtime.
new Function(bundle);

const [html, css, workoutsCss] = await Promise.all([
  readFile(HTML, 'utf8'),
  readFile(CSS, 'utf8'),
  readFile(WORKOUTS_CSS, 'utf8'),
]);

const styleTag = '<link rel="stylesheet" href="css/styles.css">';
const workoutsStyleTag = '<link rel="stylesheet" href="css/workouts.css">';
const scriptTag = '<script type="module" src="js/main.js"></script>';
if (!html.includes(styleTag)) throw new Error(`Could not find ${styleTag} in index.html`);
if (!html.includes(workoutsStyleTag)) throw new Error(`Could not find ${workoutsStyleTag} in index.html`);
if (!html.includes(scriptTag)) throw new Error(`Could not find ${scriptTag} in index.html`);

const inlineScript = bundle.replace(/<\/script/gi, '<\\/script');
const output = html
  .replace(styleTag, `<style>\n${css}\n</style>`)
  .replace(workoutsStyleTag, `<style>\n${workoutsCss}\n</style>`)
  .replace(scriptTag, `<script>\n${inlineScript}\n</script>`);

await writeFile(OUT, output, 'utf8');

const kb = (Buffer.byteLength(output, 'utf8') / 1024).toFixed(1);
console.log(`Wrote overlay.html (${kb} KB, ${order.length} modules)`);
