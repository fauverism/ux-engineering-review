#!/usr/bin/env node
// Flags added lines in a unified diff that may break a ux-engineering-review rule.
// Usage: gh pr diff 123 | node scripts/scan-diff.mjs [--tokens "src/styles/tokens.css,**/theme.ts"]
// Prints JSON: candidates grouped by rule id. A candidate is a lead for the reviewer to judge,
// not a verdict. Lines in token files are exempt from CON-1.

import { readFileSync } from 'node:fs';

const args = process.argv.slice(2);
const tokenGlobs = (args[args.indexOf('--tokens') + 1] || '')
  .split(',')
  .map((s) => s.trim())
  .filter((s) => s && !s.startsWith('--'));

const globToRe = (g) =>
  new RegExp('^' + g.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*\*\/?/g, '\u0000').replace(/\*/g, '[^/]*').replace(/\u0000/g, '.*') + '$');
const tokenRes = tokenGlobs.map(globToRe);
const isTokenFile = (f) => tokenRes.some((re) => re.test(f)) || /(^|\/)(tokens?|theme|variables)\.(css|scss|ts|js|json)$/.test(f);

const UI_FILE = /\.(tsx|jsx|vue|svelte|astro|html|css|scss|less|mdx)$/;

// Each check: rule id, what it suspects, a test on the added line (and the file path).
const checks = [
  { rule: 'CON-1', why: 'Raw color value outside a token file', test: (l, f) => !isTokenFile(f) && /#[0-9a-fA-F]{3,8}\b|rgba?\(\s*\d|hsla?\(\s*\d/.test(l) && !/^\s*(\/\/|\*|<!--)/.test(l) },
  { rule: 'CON-1', why: 'Raw Tailwind palette color instead of a token', test: (l) => /\b(?:bg|text|border|ring|fill|stroke)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3}\b/.test(l) },
  { rule: 'CON-1', why: 'One-off pixel value in an arbitrary class', test: (l) => /\b[a-z-]+-\[\d+px\]/.test(l) },
  { rule: 'A11Y-1', why: 'Focus outline removed', test: (l) => /outline\s*:\s*(none|0)\b|outline-none\b|focus:outline-none/.test(l) },
  { rule: 'A11Y-1', why: 'Click handler on a non-interactive element', test: (l) => /<(div|span|li|td|img)\b[^>]*\bon(Click|click)\s*=/.test(l) },
  { rule: 'A11Y-1', why: 'Positive tabindex reorders focus', test: (l) => /tab[iI]ndex\s*=\s*["{]?\s*[1-9]/.test(l) },
  { rule: 'A11Y-2', why: 'Image without alt', test: (l) => /<img\b(?![^>]*\balt=)[^>]*>/.test(l) },
  { rule: 'A11Y-2', why: 'Icon-only button may have no accessible name', test: (l) => /<button\b(?![^>]*aria-label)[^>]*>\s*<(svg|Icon|[A-Z]\w*Icon)\b/.test(l) },
  { rule: 'A11Y-2', why: 'Placeholder may be the only label', test: (l) => /<(input|textarea)\b[^>]*placeholder=(?![^>]*(aria-label|aria-labelledby|id=))/.test(l) },
  { rule: 'A11Y-4', why: 'Dialog or modal added; check focus moves in and returns', test: (l) => /<(dialog|Dialog|Modal)\b|role=["']dialog/.test(l) },
  { rule: 'A11Y-5', why: 'Animation or transition added; check prefers-reduced-motion', test: (l) => /\b(animation|transition)\s*:(?!\s*none)|@keyframes|\banimate-|\btransition-(all|transform|opacity)\b|framer-motion|motion\./.test(l) },
  { rule: 'PERF-3', why: 'Media without width and height', test: (l) => /<(img|video|iframe)\b(?![^>]*\bheight=)[^>]*>/.test(l) },
  { rule: 'PERF-4', why: 'New dependency; check what it adds to the route', test: (l, f) => /(^|\/)package\.json$/.test(f) && /^\s*"[@\w][^"]*"\s*:\s*"[\^~]?\d/.test(l) },
  { rule: 'PERF-4', why: 'Whole-library import', test: (l) => /import\s+\*\s+as\s+\w+\s+from\s+['"](lodash|date-fns|@mui\/icons-material|lucide-react|rxjs)['"]|from\s+['"]lodash['"]/.test(l) },
  { rule: 'INT-1', why: 'Button disabled during a request; check it also shows loading', test: (l) => /disabled=\{[^}]*(loading|pending|submitting|isLoading|isPending)/.test(l) },
  { rule: 'INT-3', why: 'Form reset in an error path; check input is kept', test: (l) => /catch[\s\S]*\b(reset|setValue\(\s*['"]{2}|set\w+\(\s*['"]{2}\s*\))/.test(l) },
  {
    rule: 'INT-4',
    why: 'Destructive action; check for confirmation or undo',
    test: (l) =>
      !/\.(removeAttribute|removeEventListener|removeChild|removeProperty|removeItem)\(|classList\.remove/.test(l) &&
      /\b(on|handle)(Delete|Remove|Destroy|Discard|Clear|Reset)\w*|method:\s*['"]DELETE|\b(delete|remove|destroy|discard|overwrite)[A-Z]\w*\s*\(/.test(l),
  },
  { rule: 'INT-5', why: 'Content revealed only on hover', test: (l) => /:hover[^{]*\{[^}]*(display\s*:\s*(block|flex)|opacity\s*:\s*1|visibility\s*:\s*visible)|group-hover:(block|flex|opacity-100|visible)/.test(l) },
];

const diff = readFileSync(0, 'utf8');
const candidates = {};
const reducedMotionFiles = new Set();
let file = null;
let lineNo = 0;
let filesChanged = 0;
let addedLines = 0;

for (const raw of diff.split('\n')) {
  if (raw.startsWith('+++ ')) {
    file = raw.replace(/^\+\+\+ (b\/)?/, '').trim();
    filesChanged++;
    continue;
  }
  const hunk = raw.match(/^@@ -\d+(?:,\d+)? \+(\d+)/);
  if (hunk) {
    lineNo = Number(hunk[1]);
    continue;
  }
  if (!file || file === '/dev/null') continue;
  if (raw.startsWith('+')) {
    addedLines++;
    const line = raw.slice(1);
    if (/prefers-reduced-motion|useReducedMotion|reducedMotion/.test(line)) reducedMotionFiles.add(file);
    const relevant = UI_FILE.test(file) || /package\.json$/.test(file) || /\.(ts|js)$/.test(file);
    if (relevant) {
      for (const c of checks) {
        if (c.test(line, file)) {
          (candidates[c.rule] ||= []).push({ file, line: lineNo, why: c.why, code: line.trim().slice(0, 160) });
        }
      }
    }
    lineNo++;
  } else if (!raw.startsWith('-')) {
    lineNo++;
  }
}

for (const c of candidates['A11Y-5'] || []) c.fileAddsReducedMotionHandling = reducedMotionFiles.has(c.file);

console.log(JSON.stringify({ filesChanged, addedLines, tokenFiles: tokenGlobs, candidates }, null, 2));
