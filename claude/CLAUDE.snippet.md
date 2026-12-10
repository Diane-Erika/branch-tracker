## Branch tracker

I track feature branches with the `bt` CLI (it works on the current repo and branch). Keep it up to date:

- When starting work on a feature branch, run `bt`. If it has no tasks, break the feature into 3–10 concrete tasks and add each one with `bt task add "<task>"`.
- When you finish a task, tick it with `bt task done <n>`.
- When I'm waiting on the backend (e.g. you write an API request/contract .md for them), run `bt status waiting_backend "<what we're waiting for>"`.
- If work is blocked on something else, run `bt status blocked "<reason>"`.
- When the branch is pushed and ready for a PR, run `bt status in_review`.
- When work resumes after waiting or being blocked, run `bt status in_progress`.
