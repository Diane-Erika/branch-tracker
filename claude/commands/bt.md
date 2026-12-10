---
description: Update the branch tracker (status, note, tasks) for the current branch
argument-hint: [status|note|plan] [details]
---

Update the branch tracker for the current branch using the `bt` CLI.

Request: $ARGUMENTS

- If the request is a status (new, in_progress, waiting_backend, blocked, in_review, done), run `bt status <status> "<short note>"`.
- If it says "plan", read the current diff and conversation, then add the remaining work as tasks with `bt task add`.
- If it is empty, run `bt` and summarise where this branch stands in two lines.

Finish by running `bt` and showing the result.
