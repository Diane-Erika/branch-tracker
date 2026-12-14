## Branch tracker

I track feature branches with the `bt` CLI (it works on the current repo and branch). Keep it up to date:

- When starting work on a feature branch, run `bt`. If it has no tasks, break the feature into 3–10 concrete tasks and add each one with `bt task add "<task>"`.
- When you finish a task, tick it with `bt task done <n>`.
- When I'm waiting on the backend (e.g. you write an API request/contract .md for them), run `bt status waiting_backend "<what we're waiting for>"`.
- When the work is committed, run `bt status committed`.
- When all tasks are finished, run `bt status done`.
- When work resumes after waiting, run `bt status in_progress`.
