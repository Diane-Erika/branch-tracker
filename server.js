#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig, getAllStatus, setStatus, readTasks, progressOf, STATUSES, HOME } from './lib/store.js';
import { scanRepo } from './lib/git.js';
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
      return {
        ...b,
        merged,
        mergedVia: b.merged ? 'git' : merged ? 'pr' : null,
        stale: !merged && Date.now() - new Date(b.lastCommit.date) > staleMs,
        status: st.status || (b.noCommits ? 'new' : 'in_progress'),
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
