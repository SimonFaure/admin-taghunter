// "Guides de création": runs the generator of taghunter-help-content/creation-guides and
// writes its output into this app (public/creation-guides + src/creation-guides/_generated,
// both gitignored). Run by predev / prebuild.
//
//   node scripts/guides.mjs [--soft] [--force]
//
// - Nothing is regenerated while the sources are unchanged: PDFs differ on every run, so a
//   blind rebuild would make each deploy upload every file again.
// - Stops when a fiche points at an upload slot the editor doesn't have.
// - --soft (dev server): a problem is a warning, so the rest of the Studio still starts.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const soft = process.argv.includes('--soft');
const force = process.argv.includes('--force');
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const pub = path.join(root, 'public/creation-guides');
const gen = path.join(root, 'src/creation-guides/_generated');
const stampFile = path.join(gen, 'source-hash.txt');

function stop(msg) {
  console.error(`[guides] ${msg}`);
  process.exit(soft ? 0 : 1);
}

const contentDir = [process.env.HELP_CONTENT_DIR, path.join(root, 'taghunter-help-content'), path.join(root, '..', 'taghunter-help-content')]
  .filter(Boolean)
  .find((d) => fs.existsSync(path.join(d, 'creation-guides/scripts/build.mjs')));
if (!contentDir) stop('taghunter-help-content/creation-guides not found next to this app (or set HELP_CONTENT_DIR).');
const src = path.join(contentDir, 'creation-guides');

// ── Slots: every one named by a fiche must exist in the editor ─────────────
const walk = (dir, out = []) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
};
const editorCode = walk(path.join(root, 'src/scenarios')).filter((f) => /\.tsx?$/.test(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const slotExists = (slot) => (slot.includes('*')
  ? new RegExp('`' + slot.split('*').map(escape).join('\\$\\{[^}]+\\}') + '`').test(editorCode)
  : editorCode.includes(`'${slot}'`));
const specDir = path.join(src, 'specs');
for (const file of walk(specDir).filter((f) => f.endsWith('.json') && !f.endsWith('checks.json'))) {
  const spec = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const { ref, slots = [] } of spec.items ?? [spec]) {
    for (const slot of slots) if (!slotExists(slot)) stop(`${ref}: the editor has no upload slot "${slot}" (${path.basename(file)}).`);
  }
}

// ── Languages: the ones every chapter is written in ────────────────────────
// A language is generated when every French chapter (all game types) has its translation;
// build.mjs then stops if a fiche has no text in that language.
const frChapters = walk(path.join(src, 'chapters')).filter((f) => f.endsWith('.fr.md'));
const langs = ['fr', 'en', 'es'].filter((l) => frChapters.every((f) => fs.existsSync(f.replace(/\.fr\.md$/, `.${l}.md`))));

// ── Unchanged sources → keep the files already there ───────────────────────
const hash = createHash('sha256');
const branding = path.join(contentDir, 'assets/branding');
const sources = [...walk(src).filter((f) => !/[\\/](_source|out|node_modules)[\\/]/.test(f)), ...(fs.existsSync(branding) ? walk(branding) : [])].sort();
for (const f of sources) hash.update(path.relative(contentDir, f).replace(/\\/g, '/')).update('\0').update(fs.readFileSync(f)).update('\0');
const stamp = `${hash.digest('hex')} ${langs.join(',')}`;

/** Every file the generated data mentions is really there. */
function complete() {
  if (!fs.existsSync(stampFile) || fs.readFileSync(stampFile, 'utf8') !== stamp) return false;
  return langs.every((l) => {
    const f = path.join(gen, `guides.${l}.json`);
    if (!fs.existsSync(f)) return false;
    const urls = new Set(fs.readFileSync(f, 'utf8').match(/\/creation-guides\/[\w./-]+\.(?:webp|pdf|zip|svg|png)/g));
    return [...urls].every((u) => fs.existsSync(path.join(root, 'public', u)));
  });
}
if (!force && complete()) {
  console.log(`[guides] up to date (${langs.join(', ')})`);
  process.exit(0);
}

// A clean start: no file from an older version is left behind.
fs.rmSync(pub, { recursive: true, force: true });
fs.rmSync(gen, { recursive: true, force: true });
for (const lang of langs) {
  console.log(`[guides] generating ${lang}…`);
  const r = spawnSync(process.execPath, [path.join(src, 'scripts/build.mjs'), '--lang', lang, '--web', root], { stdio: 'inherit' });
  if (r.status !== 0) stop(`generation failed for "${lang}".`);
}
fs.writeFileSync(stampFile, stamp);
if (!complete()) {
  fs.rmSync(stampFile, { force: true });
  stop('some generated files are missing.');
}
console.log(`[guides] ready (${langs.join(', ')})`);
