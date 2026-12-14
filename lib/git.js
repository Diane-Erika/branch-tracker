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

// Commits on the branch that are not on the base yet (newest first).
export async function branchCommits(repo, { baseBranch, branch, limit = 50 }) {
  const cwd = repo.path;
  const base = await resolveBase(cwd, repo.baseBranch || baseBranch);
  const fmt = '%H%x09%h%x09%cI%x09%an%x09%s';
  const out = await git(cwd, ['log', `--max-count=${limit}`, `--format=${fmt}`, '--end-of-options', `${base}..${branch}`]);
  return {
    base,
    commits: out.split('\n').filter(Boolean).map((l) => {
      const [sha, short, date, author, ...subj] = l.split('\t');
      return { sha, short, date, author, subject: subj.join('\t') };
    }),
  };
}

// Commit the branch pointed at when created (oldest reflog entry); null if the reflog is gone.
const createdAt = (cwd, name) => git(cwd, ['reflog', 'show', '--format=%H', `refs/heads/${name}`])
  .then((out) => out.split('\n').filter(Boolean).pop() || null, () => null);
// True only when the reflog proves the branch moved past where it was created.
const movedSinceCreated = async (cwd, name, sha) => { const c = await createdAt(cwd, name); return !!c && c !== sha; };

// since: optional Date; branches whose last commit is older are skipped before any per-branch git call.
export async function scanRepo(repo, { baseBranch, ignore, fetch, since }) {
  const cwd = repo.path;
  if (fetch) await git(cwd, ['fetch', '--prune', '--tags', '--quiet']).catch(() => {});
  const baseName = repo.baseBranch || baseBranch;
  const base = await resolveBase(cwd, baseName);

  // Commits on the base's own line; a branch tip here means "no commits yet", not "merged".
  const firstParent = new Set((await git(cwd, ['rev-list', '--first-parent', '--max-count=5000', base])).split('\n'));

  const fmt = '%(refname:short)%09%(objectname)%09%(committerdate:iso-strict)%09%(authorname)%09%(subject)';
  const lines = (await git(cwd, ['for-each-ref', `--format=${fmt}`, 'refs/heads'])).split('\n').filter(Boolean);

  const branches = await Promise.all(lines.map(async (line) => {
    const [name, sha, date, author, ...subj] = line.split('\t');
    if (ignore.includes(name) || name === baseName) return null;
    if (since && new Date(date) < since) return null;
    const [behind, ahead] = (await git(cwd, ['rev-list', '--left-right', '--count', `${base}...${name}`])).split(/\s+/).map(Number);
    const isAncestor = await ok(cwd, ['merge-base', '--is-ancestor', name, base]);
    // A tip on the base's own line is either an empty new branch or a fast-forward merge.
    // The reflog tells them apart: if the branch moved since it was created, it has its own commits.
    const onLine = firstParent.has(sha);
    const fastForwarded = onLine && (await movedSinceCreated(cwd, name, sha));
    return {
      name, sha, ahead, behind,
      lastCommit: { date, author, subject: subj.join('\t') },
      merged: isAncestor && (!onLine || fastForwarded),
      noCommits: isAncestor && onLine && !fastForwarded,
    };
  }));

  // Optional per-repo staging check: { "branch": "staging", "tagPattern": "staging-*" }.
  if (repo.staging) {
    const stg = await resolveBase(cwd, repo.staging.branch || 'staging');
    const stgLine = new Set((await git(cwd, ['rev-list', '--first-parent', '--max-count=5000', stg])).split('\n'));
    await Promise.all(branches.filter(Boolean).map(async (b) => {
      // Created from staging with no own commits is not "merged" (same rule as the base branch).
      if (b.noCommits || (stgLine.has(b.sha) && !(await movedSinceCreated(cwd, b.name, b.sha))) || !(await ok(cwd, ['merge-base', '--is-ancestor', b.sha, stg]))) return;
      b.stagingMerged = true;
      // Oldest staging tag that contains the branch tip = the release it shipped in.
      const tags = await git(cwd, ['tag', '--list', repo.staging.tagPattern || '*', '--contains', b.sha, '--merged', stg, '--sort=creatordate']);
      b.stagingTag = tags.split('\n').filter(Boolean)[0] || null;
    }));
  }

  const current = await git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD']).catch(() => null);
  return { base, current, branches: branches.filter(Boolean) };
}
