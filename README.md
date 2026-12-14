# Branch Tracker

Local dashboard of feature branches across repos, with one tab per repo. It shows status, task progress, ahead/behind `develop`, whether the branch is merged, and the Bitbucket PR. Claude Code keeps status and progress up to date through the `bt` CLI and a hook.

No dependencies. Needs Node 18+ and git 2.31+.

## Setup

```bash
cd branch-tracker
npm link                 # installs the `bt` command globally
npm start                # first run creates ~/.branch-tracker/config.json
```

Edit `~/.branch-tracker/config.json` (see `config.example.json`): add your repos, then run `npm start` again and open http://localhost:4321.

### Bitbucket PRs (optional)
1. Atlassian account settings → Security → **Create API token with scopes** → Bitbucket → `read:pullrequest:bitbucket`.
2. Put your Atlassian **email** in `config.bitbucket.email` and give each repo `bitbucket.workspace` and `bitbucket.slug`.
3. `export BITBUCKET_TOKEN=...` before `npm start`.

A branch counts as merged if git shows it in `develop` **or** its PR is MERGED (this catches squash merges).

Optional staging tracking, per repo in config: `"staging": { "branch": "staging", "tagPattern": "staging-*" }`. A branch whose commits are in `staging` becomes **Merged to staging**; once a matching tag on `staging` contains them it becomes **Deployed in staging**. Auto status only moves forward, never back. Squash merges into staging are not detected (the original commits never land there).

## Claude Code integration

1. **Instructions**: append `claude/CLAUDE.snippet.md` to `~/.claude/CLAUDE.md`.
2. **Slash command**: copy `claude/commands/bt.md` to `~/.claude/commands/` and use `/bt waiting_backend share endpoint`, `/bt plan` or `/bt`.
3. **Auto "waiting for backend" hook**: add this to `~/.claude/settings.json` (use the absolute path to this folder):

```json
{
  "hooks": {
    "PostToolUse": [
      { "matcher": "Write|Edit",
        "hooks": [{ "type": "command", "command": "node /ABSOLUTE/PATH/branch-tracker/hooks/backend-handoff.js" }] }
    ]
  }
}
```

Any file Claude writes that matches `backendHandoffPatterns` (default: `docs/backend/*.md`, `backend-request*.md`) sets the branch to **Waiting for backend**. Change the patterns to match where you put those files.

## CLI

```
bt                          status + tasks for current branch
bt status <status> [note]   todo | in_progress | committed | waiting_backend | merged | merged_staging | deployed_staging | done | deployed
bt note <text>
bt task add <text> / done <n> / undo <n> / rm <n>
bt path                     task file path
```

Data lives in `~/.branch-tracker/` (status.json and tasks/<repo>/<branch>.md), outside your repos, so nothing gets committed and it works across worktrees.
