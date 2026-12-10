import { execFile } from 'node:child_process';

const git = (cwd, args) => new Promise((resolve, reject) => {
  execFile('git', args, { cwd, maxBuffer: 20e6 }, (err, out, stderr) => {
    if (err) { err.stderr = stderr; return reject(err); }
    resolve(out.trim());
  });
});

const ok = (cwd, args) => git(cwd, args).then(() => true, () => false);

async function resolveBase(cwd, base) {
  for (const ref of [`refs/remotes/origin/${base}`, `refs/heads/${base}`]) {
    if (await ok(cwd, ['rev-parse', '--verify', '--quiet', ref])) return ref.replace(/^refs\/(remotes|heads)\//, '');
  }
  throw new Error(`Base branch "${base}" not found (local or origin)`);
}

export async function scanRepo(repo, { baseBranch, ignore, fetch }) {
  const cwd = repo.path;
  if (fetch) await git(cwd, ['fetch', '--prune', '--quiet']).catch(() => {});
  const baseName = repo.baseBranch || baseBranch;
  const base = await resolveBase(cwd, baseName);

  // Commits on the base's own line; a branch tip here means "no commits yet", not "merged".
  const firstParent = new Set((await git(cwd, ['rev-list', '--first-parent', '--max-count=5000', base])).split('\n'));

  const fmt = '%(refname:short)%09%(objectname)%09%(committerdate:iso-strict)%09%(authorname)%09%(subject)';
  const lines = (await git(cwd, ['for-each-ref', `--format=${fmt}`, 'refs/heads'])).split('\n').filter(Boolean);

  const branches = await Promise.all(lines.map(async (line) => {
    const [name, sha, date, author, ...subj] = line.split('\t');
    if (ignore.includes(name) || name === baseName) return null;
    const [behind, ahead] = (await git(cwd, ['rev-list', '--left-right', '--count', `${base}...${name}`])).split(/\s+/).map(Number);
    const isAncestor = await ok(cwd, ['merge-base', '--is-ancestor', name, base]);
    return {
      name, sha, ahead, behind,
      lastCommit: { date, author, subject: subj.join('\t') },
      merged: isAncestor && !firstParent.has(sha),
      noCommits: isAncestor && firstParent.has(sha),
    };
  }));

  const current = await git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => null);
  return { base, current, branches: branches.filter(Boolean) };
}
