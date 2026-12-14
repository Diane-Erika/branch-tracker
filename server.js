#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, getAllStatus, setStatus, readTasks, writeTasks, progressOf, STATUSES, FINISHED, HOME } from './lib/store.js';
import { scanRepo, branchCommits } from './lib/git.js';
import { getPullRequests } from './lib/bitbucket.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const cfg = loadConfig();
if (!cfg) {
  fs.mkdirSync(HOME, { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'config.example.json'), path.join(HOME, 'config.json'));
  console.log(`Created ${path.join(HOME, 'config.json')} — add your repos there, then run again.`);
  process.exit(0);
}

const ignore = cfg.ignoreBranches || ['main', 'master', 'develop'];
const staleMs = (cfg.staleDays ?? 14) * 864e5;

async function buildRepo(repo, fetch, statusAll) {
  try {
    if (!fs.existsSync(repo.path)) throw new Error(`Folder not found: ${repo.path}`);
    const [scan, prs] = await Promise.all([
      scanRepo(repo, { baseBranch: cfg.baseBranch || 'develop', ignore, fetch }),
      getPullRequests(repo, cfg.bitbucket).catch((e) => ({ __error: e.message })),
    ]);
    const prError = prs?.__error;
    // trackFrom (YYYY-MM-DD, local time): hide branches whose last commit is older.
    const trackFrom = repo.trackFrom ?? cfg.trackFrom;
    const since = trackFrom ? new Date(`${trackFrom}T00:00:00`) : null;
    const branches = scan.branches.filter((b) => !since || new Date(b.lastCommit.date) >= since).map((b) => {
      const st = statusAll[repo.name]?.[b.name] || {};
      const tasks = readTasks(repo.name, b.name);
      const pr = prError ? null : prs?.[b.name] || null;
      const merged = b.merged || pr?.state === 'MERGED';
      // Git/PR merge wins over earlier statuses, but not over "deployed" (which comes after merging).
      // Saved statuses that no longer exist (new, blocked, in_review) fall back to the default.
      const saved = STATUSES.includes(st.status) ? st.status : null;
      // Detected state (merge, staging merge, staging tag) moves the branch forward, never back from a later status.
      const detected = b.stagingTag ? 'deployed_staging' : b.stagingMerged ? 'merged_staging' : merged ? 'merged' : null;
      const fallback = saved || (b.noCommits ? 'todo' : 'in_progress');
      const status = detected && STATUSES.indexOf(saved) < STATUSES.indexOf(detected) ? detected : fallback;
      return {
        ...b,
        merged,
        mergedVia: b.merged ? 'git' : merged ? 'pr' : null,
        stale: !merged && !FINISHED.includes(status) && Date.now() - new Date(b.lastCommit.date) > staleMs,
        status,
        statusSet: !!st.status,
        note: st.note || '',
        updated: st.updated || null,
        tasks,
        progress: progressOf(tasks),
        pr,
      };
    }).sort((a, b) => new Date(b.lastCommit.date) - new Date(a.lastCommit.date));
    return { name: repo.name, path: repo.path, base: scan.base, current: scan.current, prError, branches };
  } catch (e) {
    return { name: repo.name, path: repo.path, error: e.stderr?.trim() || e.message, branches: [] };
  }
}

const send = (res, code, body, type = 'application/json') => {
  res.writeHead(code, { 'Content-Type': type });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
};

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  try {
    if (req.method === 'GET' && url.pathname === '/') {
      return send(res, 200, fs.readFileSync(path.join(__dirname, 'public/index.html')), 'text/html');
    }
    if (req.method === 'GET' && url.pathname === '/api/data') {
      const statusAll = getAllStatus();
      const repos = await Promise.all(cfg.repos.map((r) => buildRepo(r, url.searchParams.has('fetch'), statusAll)));
      return send(res, 200, { repos, statuses: STATUSES, generatedAt: new Date().toISOString() });
    }
    if (req.method === 'GET' && url.pathname === '/api/commits') {
      const repo = cfg.repos.find((r) => r.name === url.searchParams.get('repo'));
      const branch = url.searchParams.get('branch') || '';
      if (!repo || !branch || branch.startsWith('-')) return send(res, 400, { error: 'bad repo or branch' });
      return send(res, 200, await branchCommits(repo, { baseBranch: cfg.baseBranch || 'develop', branch }));
    }
    if (req.method === 'POST' && url.pathname === '/api/task') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const { action, repo, branch, index, text, done } = JSON.parse(body);
      if (!cfg.repos.some((r) => r.name === repo) || !branch) return send(res, 400, { error: 'bad repo or branch' });
      const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
      const tasks = readTasks(repo, branch);
      if (action === 'add') {
        if (!clean) return send(res, 400, { error: 'Task text is empty' });
        tasks.push({ done: false, text: clean });
      } else if (action === 'toggle' || action === 'remove') {
        // The CLI may have changed the list since the page loaded; never touch the wrong task.
        if (tasks[index]?.text !== text) return send(res, 409, { error: 'The task list changed. Please try again.', tasks, progress: progressOf(tasks) });
        if (action === 'toggle') tasks[index].done = !!done;
        else tasks.splice(index, 1);
      } else return send(res, 400, { error: 'bad action' });
      writeTasks(repo, branch, tasks);
      return send(res, 200, { tasks, progress: progressOf(tasks) });
    }
    if (req.method === 'POST' && url.pathname === '/api/status') {
      let body = '';
      for await (const chunk of req) body += chunk;
      const { repo, branch, status, note } = JSON.parse(body);
      if (status && !STATUSES.includes(status)) return send(res, 400, { error: 'bad status' });
      const patch = {};
      if (status) patch.status = status;
      if (note !== undefined) patch.note = note;
      return send(res, 200, setStatus(repo, branch, patch));
    }
    send(res, 404, { error: 'not found' });
  } catch (e) {
    send(res, 500, { error: e.message });
  }
}).listen(cfg.port || 4321, '127.0.0.1', () => {
  console.log(`Branch tracker → http://localhost:${cfg.port || 4321}`);
});
