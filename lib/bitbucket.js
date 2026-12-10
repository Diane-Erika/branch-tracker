// Optional: pull request state per branch from Bitbucket Cloud.
// Auth = Atlassian account email + API token (scope: read:pullrequest:bitbucket).
export async function getPullRequests(repo, bb) {
  if (!repo.bitbucket || !bb?.email) return null;
  const token = process.env[bb.tokenEnv || 'BITBUCKET_TOKEN'];
  if (!token) return null;

  const { workspace, slug } = repo.bitbucket;
  const auth = 'Basic ' + Buffer.from(`${bb.email}:${token}`).toString('base64');
  let url = `https://api.bitbucket.org/2.0/repositories/${workspace}/${slug}/pullrequests` +
    '?state=OPEN&state=MERGED&state=DECLINED&pagelen=50&sort=-updated_on';

  const byBranch = {};
  for (let page = 0; url && page < 4; page++) {
    const res = await fetch(url, { headers: { Authorization: auth, Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Bitbucket ${res.status} for ${workspace}/${slug}`);
    const json = await res.json();
    for (const pr of json.values || []) {
      const branch = pr.source?.branch?.name;
      if (branch && !byBranch[branch]) {
        byBranch[branch] = { id: pr.id, state: pr.state, title: pr.title, url: pr.links?.html?.href, dest: pr.destination?.branch?.name };
      }
    }
    url = json.next;
  }
  return byBranch;
}
