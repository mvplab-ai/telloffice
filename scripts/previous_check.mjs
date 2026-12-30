#!/usr/bin/env node
// On a pull request body edit, reuse a completed GitHub Actions CI suite for this head SHA.
const sha = process.env.FACTORY_HEAD_SHA ?? '';
const repo = process.env.GITHUB_REPOSITORY ?? '';
const token = process.env.GH_TOKEN ?? process.env.GITHUB_TOKEN ?? '';
const currentRun = process.env.GITHUB_RUN_ID ?? '';
if (!sha || !repo || !token) {
  console.error('Head SHA, repository or token is missing, so a previous check cannot be reused.');
  process.exit(1);
}

const headers = {
  Authorization: `Bearer ${token}`,
  Accept: 'application/vnd.github+json',
};

async function api(path) {
  const r = await fetch(`https://api.github.com${path}`, { headers });
  if (!r.ok) throw new Error(`GitHub API ${path} returned ${r.status}`);
  return r.json();
}

async function suiteRuns() {
  const data = await api(`/repos/${repo}/actions/workflows/ci.yml/runs?head_sha=${encodeURIComponent(sha)}&per_page=50`);
  const runs = [];
  for (const run of data.workflow_runs ?? []) {
    if (String(run.id) === currentRun) continue;
    if (run.path !== '.github/workflows/ci.yml') continue;
    const jobs = await api(`/repos/${repo}/actions/runs/${run.id}/jobs?per_page=100`);
    const unit = (jobs.jobs ?? []).find(j => j.name === 'Unit checks');
    if (!unit || unit.conclusion === 'skipped') continue;
    runs.push({ run, unit });
  }
  return runs;
}

for (let i = 0; i < 180; i++) {
  const runs = await suiteRuns();
  const pending = runs.filter(({ run, unit }) => run.status !== 'completed' || unit.status !== 'completed');
  if (pending.length) {
    console.log(`A CI suite for ${sha} is still running.`);
    await new Promise(r => setTimeout(r, 10000));
    continue;
  }
  const latest = runs.sort((a, b) => Date.parse(b.run.created_at) - Date.parse(a.run.created_at))[0];
  if (!latest) {
    console.log(`No completed CI suite exists yet for ${sha}.`);
    await new Promise(r => setTimeout(r, 10000));
    continue;
  }
  const conclusion = latest.run.conclusion;
  console.log(`Previous CI suite ${latest.run.id} on ${sha}: ${conclusion}`);
  if (conclusion === 'success') process.exit(0);
  console.error('A completed CI suite on this SHA did not succeed.');
  process.exit(1);
}
console.error(`No successful CI suite result exists for ${sha}.`);
process.exit(1);
