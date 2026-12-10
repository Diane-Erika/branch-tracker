#!/usr/bin/env node
// Claude Code PostToolUse hook (matcher: Write|Edit).
// When Claude writes a backend handoff .md, mark the current branch "waiting_backend".
import path from 'node:path';
import { loadConfig, repoKeyFor, currentBranch, setStatus } from '../lib/store.js';

let input = '';
for await (const chunk of process.stdin) input += chunk;

try {
  const { tool_input, cwd } = JSON.parse(input);
  const file = tool_input?.file_path;
  if (!file) process.exit(0);

  const patterns = loadConfig()?.backendHandoffPatterns || ['docs/backend/.*\\.md$', 'backend-request.*\\.md$'];
  const normalized = file.split(path.sep).join('/');
  if (!patterns.some((p) => new RegExp(p).test(normalized))) process.exit(0);

  const dir = cwd || path.dirname(file);
  setStatus(repoKeyFor(dir), currentBranch(dir), {
    status: 'waiting_backend',
    note: `Sent ${path.basename(file)} to backend`,
  });
} catch {
  // never block Claude because of the tracker
}
process.exit(0);
