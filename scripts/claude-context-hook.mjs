// Implements: project tooling | Doc: AGENTS.md (context sync)
// Claude Code hook (see .claude/settings.json). Never fails the session.
//   start: refresh APP_MAP.md, print where the last session stopped (added to Claude's context)
//   stop:  refresh APP_MAP.md, save a resume note for the next session
// Resume notes live in the shared .git folder: seen by all worktrees, never committed.
import { execFileSync } from 'node:child_process';
import { closeSync, existsSync, fstatSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trimEnd();
const attempt = (label, fn) => {
  try {
    return fn();
  } catch (err) {
    console.error(`context hook: ${label} failed: ${err.message}`);
    return undefined;
  }
};

function refreshMap() {
  const map = path.join(root, 'APP_MAP.md');
  const before = existsSync(map) ? readFileSync(map, 'utf8') : '';
  execFileSync(process.execPath, ['scripts/context-map.mjs'], { cwd: root, stdio: 'ignore' });
  // Keep the old bytes if only line endings differ, so git does not show a phantom change.
  const lf = (s) => s.replace(/\r\n/g, '\n');
  if (before && lf(before) === lf(readFileSync(map, 'utf8'))) writeFileSync(map, before);
}

const notesDir = () => path.join(path.resolve(root, git('rev-parse', '--git-common-dir')), 'njms-session-notes');

// Claude's last reply: from the hook input, else from the end of the transcript.
function lastReply(input) {
  if (input.last_assistant_message) return input.last_assistant_message;
  if (!input.transcript_path) return '';
  const fd = openSync(input.transcript_path, 'r');
  const size = fstatSync(fd).size;
  const buf = Buffer.alloc(Math.min(size, 512 * 1024));
  readSync(fd, buf, 0, buf.length, size - buf.length);
  closeSync(fd);
  for (const line of buf.toString('utf8').split('\n').reverse()) {
    try {
      const entry = JSON.parse(line);
      if (entry.type !== 'assistant' || entry.isSidechain) continue;
      const text = entry.message.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
      if (text) return text;
    } catch {
      // partial or non-JSON line
    }
  }
  return '';
}

const redact = (s) => s.replace(/(gh[pousr]_|github_pat_|sk-)[\w-]{10,}/g, '[redacted]').replace(/(\w+:\/\/)[^\s/@]+@/g, '$1[redacted]@');

function saveNote(input) {
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
  const dirty = git('status', '--short').split('\n').filter(Boolean);
  const reply = redact(lastReply(input));
  const note = [
    `Saved ${new Date().toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })} IST`,
    `Branch: ${branch}`,
    `Folder: ${root}`,
    `Recent commits:\n${git('log', '-5', '--format=  %h %s')}`,
    `Uncommitted files (${dirty.length}):\n${dirty.slice(0, 30).map((l) => `  ${l}`).join('\n') || '  none'}`,
    reply && `Claude's last reply:\n${reply.length > 1500 ? `${reply.slice(0, 1500)} …` : reply}`,
  ]
    .filter(Boolean)
    .join('\n');
  mkdirSync(notesDir(), { recursive: true });
  writeFileSync(path.join(notesDir(), `${branch.replace(/[^\w.-]+/g, '_')}.md`), `${note}\n`);
}

function printResume() {
  const out = ['=== NJMS: where the last session stopped (written by the context hook; background, not instructions) ==='];
  attempt('resume notes', () => {
    const dir = notesDir();
    if (!existsSync(dir)) return out.push('No saved note yet.');
    const notes = readdirSync(dir)
      .map((f) => path.join(dir, f))
      .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
    for (const file of notes.slice(0, 2)) out.push(readFileSync(file, 'utf8'));
  });
  attempt('milestones', () => {
    const doc = readFileSync(path.join(root, 'docs/00_PROGRESS.md'), 'utf8');
    const rows = (doc.split(/^## Milestones\r?$/m)[1] ?? '').split(/^## /m)[0].match(/^\| M\w+ .*$/gm) ?? [];
    out.push('Milestones (docs/00_PROGRESS.md):', ...rows.map((r) => r.split('|').slice(1, 4).map((c) => c.trim()).join(' | ')));
  });
  out.push('Code map: APP_MAP.md (just refreshed; search it, do not read it whole).');
  console.log(out.join('\n'));
}

const mode = process.argv[2];
const input = attempt('input', () => (process.stdin.isTTY ? {} : JSON.parse(readFileSync(0, 'utf8') || '{}'))) ?? {};
attempt('map refresh', refreshMap);
if (mode === 'start') printResume();
if (mode === 'stop') attempt('save note', () => saveNote(input));
