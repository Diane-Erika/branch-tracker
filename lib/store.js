// Central store shared by the CLI, the Claude Code hook and the dashboard.
// Lives outside the repos so it survives branch switches and works with worktrees.
//   ~/.branch-tracker/config.json
//   ~/.branch-tracker/status.json          { "<repo>": { "<branch>": { status, note, updated } } }
//   ~/.branch-tracker/tasks/<repo>/<branch>.md   markdown checklist -> progress
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';

export const HOME = process.env.BRANCH_TRACKER_HOME || path.join(os.homedir(), '.branch-tracker');
// Ordered: auto-detection only ever moves a branch forward in this list.
export const STATUSES = ['todo', 'in_progress', 'committed', 'waiting_backend', 'merged', 'merged_staging', 'deployed_staging', 'done', 'deployed'];
// Statuses that mean the work is finished; branches with these are hidden from "Active".
export const FINISHED = ['deployed'];

export const expand = (p) => (p.startsWith('~') ? path.join(os.homedir(), p.slice(1)) : p);

export function loadConfig() {
  const file = path.join(HOME, 'config.json');
  if (!fs.existsSync(file)) return null;
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8'));
  cfg.repos = (cfg.repos || []).map((r) => ({ ...r, path: path.resolve(expand(r.path)) }));
  return cfg;
}

function readJSON(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJSON(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

const statusFile = () => path.join(HOME, 'status.json');
const safe = (s) => s.replace(/[\/\\]/g, '__');
export const taskFile = (repo, branch) => path.join(HOME, 'tasks', safe(repo), safe(branch) + '.md');

// Identify a repo by the main worktree's folder (same key from any worktree).
export function repoKeyFor(dir) {
  const common = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], { cwd: dir, encoding: 'utf8' }).trim();
  const root = path.resolve(path.basename(common) === '.git' ? path.dirname(common) : common);
  // git prints C:/... on Windows while config paths resolve to C:\...; compare normalized.
  const norm = (p) => (process.platform === 'win32' ? p.toLowerCase() : p);
  const cfg = loadConfig();
  const match = cfg?.repos.find((r) => norm(r.path) === norm(root));
  return match ? match.name : path.basename(root);
}

export function currentBranch(dir) {
  return execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: dir, encoding: 'utf8' }).trim();
}

export function getAllStatus() { return readJSON(statusFile(), {}); }

export function getStatus(repo, branch) { return getAllStatus()[repo]?.[branch] || null; }

export function setStatus(repo, branch, patch) {
  const all = getAllStatus();
  all[repo] ??= {};
  all[repo][branch] = { ...(all[repo][branch] || {}), ...patch, updated: new Date().toISOString() };
  writeJSON(statusFile(), all);
  return all[repo][branch];
}

export function readTasks(repo, branch) {
  const file = taskFile(repo, branch);
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n')
    .map((l) => l.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/))
    .filter(Boolean)
    .map((m) => ({ done: m[1] !== ' ', text: m[2].trim() }));
}

export function writeTasks(repo, branch, tasks) {
  const file = taskFile(repo, branch);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `# ${branch}\n\n` + tasks.map((t) => `- [${t.done ? 'x' : ' '}] ${t.text}`).join('\n') + '\n');
}

export const progressOf = (tasks) => ({ done: tasks.filter((t) => t.done).length, total: tasks.length });
