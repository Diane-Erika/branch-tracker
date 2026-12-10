#!/usr/bin/env node
// bt — branch tracker CLI. Run inside any repo; works on the current branch.
import { repoKeyFor, currentBranch, getStatus, setStatus, readTasks, writeTasks, progressOf, taskFile, STATUSES } from './lib/store.js';

const [cmd = 'show', ...args] = process.argv.slice(2);
const cwd = process.cwd();
let repo, branch;
try { repo = repoKeyFor(cwd); branch = currentBranch(cwd); }
catch { console.error('bt: not inside a git repo'); process.exit(1); }

const printTasks = () => {
  const tasks = readTasks(repo, branch);
  if (!tasks.length) return console.log('  (no tasks — add with: bt task add "…")');
  tasks.forEach((t, i) => console.log(`  ${i + 1}. [${t.done ? 'x' : ' '}] ${t.text}`));
};

const show = () => {
  const st = getStatus(repo, branch) || {};
  const p = progressOf(readTasks(repo, branch));
  console.log(`${repo} · ${branch}`);
  console.log(`  status: ${st.status || '(not set)'}${st.note ? ` — ${st.note}` : ''}`);
  console.log(`  progress: ${p.done}/${p.total}`);
  printTasks();
};

const usage = `bt — branch tracker
  bt                          show status + tasks for current branch
  bt status <status> [note]   set status (${STATUSES.join(', ')})
  bt note <text>              set note
  bt tasks                    list tasks
  bt task add <text>          add a task
  bt task done <n...>         tick task(s)
  bt task undo <n...>         untick task(s)
  bt task rm <n...>           remove task(s)
  bt path                     print the task file path`;

switch (cmd) {
  case 'show': show(); break;
  case 'status': {
    const [status, ...note] = args;
    if (!STATUSES.includes(status)) { console.error(`bt: status must be one of ${STATUSES.join(', ')}`); process.exit(1); }
    setStatus(repo, branch, { status, ...(note.length ? { note: note.join(' ') } : {}) });
    show(); break;
  }
  case 'note': setStatus(repo, branch, { note: args.join(' ') }); show(); break;
  case 'tasks': printTasks(); break;
  case 'task': {
    const [sub, ...rest] = args;
    const tasks = readTasks(repo, branch);
    const idx = rest.map((n) => Number(n) - 1).filter((i) => tasks[i]);
    if (sub === 'add' && rest.length) tasks.push({ done: false, text: rest.join(' ') });
    else if (sub === 'done') idx.forEach((i) => (tasks[i].done = true));
    else if (sub === 'undo') idx.forEach((i) => (tasks[i].done = false));
    else if (sub === 'rm') idx.sort((a, b) => b - a).forEach((i) => tasks.splice(i, 1));
    else { console.log(usage); process.exit(1); }
    writeTasks(repo, branch, tasks);
    if (!getStatus(repo, branch)?.status) setStatus(repo, branch, { status: 'in_progress' });
    else setStatus(repo, branch, {}); // bump "updated"
    printTasks(); break;
  }
  case 'path': console.log(taskFile(repo, branch)); break;
  default: console.log(usage);
}
