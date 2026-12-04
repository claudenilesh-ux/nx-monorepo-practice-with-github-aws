// Unit 08: the Nx projects that Quality checks must verify for a pull request.
// Fails toward FULL: a changed file that is neither inert nor owned by an Nx project
// (root configuration, lockfile, CI scripts), a disagreement with Nx or any error.
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

// Files no Nx project build, lint, typecheck or unit test reads. Controller code has its own workflow.
export const INERT = /^(docs\/.+|[^/]+\.md|tools\/(ai-controller|ai-review)\/.+|\.claude\/.+|\.github\/workflows\/ai-[a-z-]+\.yml)$/;

export function select({changed, roots, affected}) {
  const all = Object.keys(roots).sort();
  if (!changed.length) return {full: true, projects: all, reasons: ['no changed files reported: cannot confirm an empty scope']};
  const owners = f => all.filter(n => roots[n] !== '.' && roots[n] !== '' && f.startsWith(roots[n] + '/'));
  const unowned = changed.filter(f => !INERT.test(f) && owners(f).length === 0);
  if (unowned.length) return {full: true, projects: all, reasons: unowned.map(f => `${f}: outside every Nx project`)};
  const owned = [...new Set(changed.flatMap(owners))];
  const missing = owned.filter(n => !affected.includes(n));
  if (missing.length) return {full: true, projects: all, reasons: [`Nx affected omitted owners: ${missing.join(', ')}`]};
  const projects = affected.filter(n => all.includes(n)).sort();
  return {full: false, projects, reasons: [`${changed.length} changed files; ${owned.length} owning projects; ${projects.length} affected including dependents`]};
}

function main([base, head = 'HEAD']) {
  if (!/^[0-9a-f]{40}$/.test(base ?? '') || !/^([0-9a-f]{40}|HEAD)$/.test(head)) throw new Error('Usage: select-projects.mjs <base sha> [head sha]');
  const run = (cmd, args) => execFileSync(cmd, args, {encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit']});
  const changed = run('git', ['diff', '--name-only', '--no-renames', base, head]).split('\n').filter(Boolean);
  const file = join(mkdtempSync(join(tmpdir(), 'nx-graph-')), 'graph.json');
  run('npx', ['--no-install', 'nx', 'graph', `--file=${file}`]);
  const roots = Object.fromEntries(Object.entries(JSON.parse(readFileSync(file, 'utf8')).graph.nodes).map(([n, v]) => [n, v.data.root]));
  const affected = JSON.parse(run('npx', ['--no-install', 'nx', 'show', 'projects', '--affected', `--base=${base}`, `--head=${head}`, '--json']));
  console.log(JSON.stringify(select({changed, roots, affected})));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main(process.argv.slice(2));
