// Fills public/samples/large/ (git-ignored) with the large catalogue samples, verified by SHA-256.
// Source: a local testbed checkout (KHR_TESTBED_DIR, Git LFS files present) or the pinned public URL.
// Usage: npm run fetch-samples            (pubchar, pubchar_arkit from the pinned URL)
//        KHR_TESTBED_DIR=<testbed> npm run fetch-samples   (also the goblin, local only)
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const viewerRoot = fileURLToPath(new URL('..', import.meta.url));

/** Where one catalogue entry comes from, given the environment. */
export function planSampleSource(entry, env) {
  if (entry.availability !== 'fetched' && entry.availability !== 'local-only') return { kind: 'skip', reason: `${entry.availability} in the repository` };
  if (env.KHR_TESTBED_DIR) return { kind: 'copy', from: path.join(env.KHR_TESTBED_DIR, entry.source.path) };
  if (entry.remoteUrl) return { kind: 'download', from: entry.remoteUrl };
  return { kind: 'skip', reason: 'local only: set KHR_TESTBED_DIR' };
}

/** Fetched samples are served from public/; local-only ones stay in samples-local/, which builds never include. */
export function sampleDestination(entry, root = viewerRoot) {
  return entry.availability === 'local-only' ? path.join(root, 'samples-local', entry.file) : path.join(root, 'public', 'samples', 'large', entry.file);
}

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');

async function download(url, total) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const chunks = [];
  let loaded = 0, shown = -1;
  for await (const chunk of response.body) {
    chunks.push(chunk); loaded += chunk.length;
    const percent = Math.floor((100 * loaded) / total);
    if (percent !== shown && percent % 10 === 0) { process.stdout.write(` ${percent}%`); shown = percent; }
  }
  process.stdout.write('\n');
  return Buffer.concat(chunks);
}

function attribution(entries) {
  const rows = entries.map((e) => `- \`${e.file}\`: ${e.credit}. Licence: ${e.spdx} (${e.licenseUrl}).` +
    ` Source: ${e.source.repo}, commit ${e.source.commit.slice(0, 8)}, \`${e.source.path}\`.` +
    e.motionCredits.map((m) => `\n  - Embedded clips ${m.clips.join(', ')}: ${m.credit}`).join(''));
  return ['# Attribution for the fetched samples', '',
    'These files are not covered by the repository licence. Each keeps the licence below; "modified" means',
    'the files were converted and extended for KHR_character testing.', '', ...rows, ''].join('\n');
}

const LICENCE_NOTICE = [
  'The .glb files in this folder that are marked CC BY-SA 4.0 in ATTRIBUTION.md are licensed under the',
  'Creative Commons Attribution-ShareAlike 4.0 International licence:',
  'https://creativecommons.org/licenses/by-sa/4.0/legalcode', '',
].join('\n');

async function main() {
  const catalog = JSON.parse(fs.readFileSync(path.join(viewerRoot, 'src/samples/catalog.json'), 'utf8'));
  const written = [];
  let failed = false;
  for (const entry of catalog) {
    const plan = planSampleSource(entry, process.env);
    if (entry.availability !== 'fetched' && entry.availability !== 'local-only') continue;
    const dest = sampleDestination(entry);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    const stale = path.join(viewerRoot, 'public/samples/large', entry.file);
    if (entry.availability === 'local-only' && fs.existsSync(stale)) { fs.rmSync(stale); console.log(`${entry.id}: removed an old copy from public/ (it would ship in a build)`); }
    if (fs.existsSync(dest) && sha256(fs.readFileSync(dest)) === entry.sha256) { console.log(`${entry.id}: present, SHA-256 ok`); written.push(entry); continue; }
    if (plan.kind === 'skip') { console.log(`${entry.id}: skipped (${plan.reason})`); continue; }
    process.stdout.write(`${entry.id}: ${plan.kind === 'copy' ? 'copying from KHR_TESTBED_DIR' : 'downloading the pinned URL'}`);
    try {
      const bytes = plan.kind === 'copy' ? fs.readFileSync(plan.from) : await download(plan.from, entry.bytes);
      if (plan.kind === 'copy') process.stdout.write('\n');
      const digest = sha256(bytes);
      if (bytes.length !== entry.bytes || digest !== entry.sha256) {
        throw new Error(`SHA-256 or size mismatch (${bytes.length} B, ${digest.slice(0, 8)}…); is the Git LFS file checked out?`);
      }
      fs.writeFileSync(dest, bytes);
      written.push(entry);
      console.log(`${entry.id}: ${entry.file} written, SHA-256 ok`);
    } catch (error) {
      failed = true;
      console.error(`${entry.id}: ${error.message}`);
    }
  }
  for (const dir of new Set(written.map((entry) => path.dirname(sampleDestination(entry))))) {
    const here = written.filter((entry) => path.dirname(sampleDestination(entry)) === dir);
    fs.writeFileSync(path.join(dir, 'ATTRIBUTION.md'), attribution(here));
    fs.writeFileSync(path.join(dir, 'LICENSE-CC-BY-SA-4.0.txt'), LICENCE_NOTICE);
  }
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
