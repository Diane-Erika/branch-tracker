---
description: Update the branch tracker (status, note, tasks) for the current branch
argument-hint: [status|note|plan] [details]
---

Update the branch tracker for the current branch using the `bt` CLI.

Request: $ARGUMENTS

- If the request is a status (todo, in_progress, committed, waiting_backend, merged, merged_staging, deployed_staging, done, deployed), run `bt status <status> "<short note>"`.
- If it says "plan", read the current diff and conversation, then add the remaining work as tasks with `bt task add`.
- If it is empty, run `bt` and summarise where this branch stands in two lines.

Finish by running `bt` and showing the result.
