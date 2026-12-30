#!/usr/bin/env node
// Fail a pull request when a recipe whose Covers: paths changed has no passing result in the PR body.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const featuresDir = join(root, '.cursor/skills/verify-telloffice/features');

export function parseFeature(text) {
  const recipe = /^Recipe:\s*(\S+)/m.exec(text);
  const covers = /^Covers:\s*(.+)$/m.exec(text);
  if (!recipe || !covers) return null;
  return {
    id: recipe[1],
    covers: covers[1].split(',').map(s => s.trim()).filter(Boolean),
  };
}

export function loadRecipes(dir = featuresDir) {
  const recipes = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith('.md') || name === 'README.md') continue;
    const parsed = parseFeature(readFileSync(join(dir, name), 'utf8'));
    if (!parsed) throw new Error(`${name} needs Recipe: and Covers:`);
    recipes.push(parsed);
  }
  if (!recipes.length) throw new Error('The feature map lists zero recipes');
  return recipes;
}

export function parseResults(body) {
  const results = new Map();
  for (const line of String(body ?? '').split(/\r?\n/)) {
    const m = /^- ([a-z0-9-]+): (pass|fail)\s*$/.exec(line.trim());
    if (m) results.set(m[1], m[2]);
  }
  return results;
}

export function touchedRecipes(recipes, files) {
  const changed = new Set(files);
  return recipes.filter(r => r.covers.some(path => changed.has(path))).map(r => r.id);
}

export function missingPasses(touched, results) {
  return touched.filter(id => results.get(id) !== 'pass');
}

function eventPayload() {
  const path = process.env.GITHUB_EVENT_PATH;
  if (!path || !existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8'));
}

function changedFiles(base, head) {
  const out = execFileSync('git', ['diff', '--name-only', base, head], { cwd: root, encoding: 'utf8' });
  return out.split('\n').map(s => s.trim()).filter(Boolean);
}

function selfCheck() {
  const recipes = [
    { id: 'docs', covers: ['apps/web/src/DocEditor.tsx'] },
    { id: 'sheets', covers: ['apps/web/src/sheet/Grid.tsx'] },
  ];
  const touched = touchedRecipes(recipes, ['apps/web/src/DocEditor.tsx', 'README.md']);
  if (touched.join() !== 'docs') throw new Error(`self-check touch map failed: ${touched}`);
  const missing = missingPasses(touched, parseResults('- docs: fail\n- sheets: pass\n'));
  if (missing.join() !== 'docs') throw new Error('self-check did not catch a missing pass');
  const ok = missingPasses(touched, parseResults('- docs: pass\n'));
  if (ok.length) throw new Error('self-check rejected a passing touched recipe');
  console.log('touched_recipes self-check passed');
}

function main() {
  if (process.argv.includes('--self-check')) {
    selfCheck();
    return;
  }
  const eventName = process.env.GITHUB_EVENT_NAME ?? process.env.FACTORY_EVENT_NAME ?? '';
  if (eventName !== 'pull_request') {
    console.log('touched-recipe check passes outside a pull request');
    return;
  }
  const event = eventPayload();
  const body = process.env.FACTORY_PR_BODY ?? event?.pull_request?.body ?? '';
  const base = process.env.FACTORY_BASE_SHA ?? event?.pull_request?.base?.sha;
  const head = process.env.FACTORY_HEAD_SHA ?? event?.pull_request?.head?.sha ?? 'HEAD';
  if (!base) throw new Error('The pull request base SHA is missing');
  if (!String(body).trim()) throw new Error('The pull request body is empty, so touched recipes cannot be checked');
  const recipes = loadRecipes();
  const files = changedFiles(base, head);
  const touched = touchedRecipes(recipes, files);
  const results = parseResults(body);
  const missing = missingPasses(touched, results);
  console.log(`Changed files: ${files.length}. Touched recipes: ${touched.join(', ') || '(none)'}`);
  if (missing.length) {
    throw new Error(`Touched recipes lack a passing result in the PR body: ${missing.join(', ')}. Use lines like "- docs: pass".`);
  }
  console.log('touched-recipe check passed');
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  try { main(); } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}
