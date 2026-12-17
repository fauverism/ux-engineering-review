---
name: ux-engineering-review
description: Review a running web page or a pull request against the UX Engineering Field Guide checks for interactions, accessibility, performance and consistency, and report PASS, FAIL or NOT CHECKED for each rule with evidence. Use when the user asks for a UX review, a UX engineering review, a design QA, an accessibility and performance pass on a URL, or a review of a PR's UI changes against these rules.
---

# UX engineering review

Review one target against the 21 rules in `references/rules.md` and report a result for every rule.

The rules come from the UX Engineering Field Guide (robertfauver.com/ux-engineering/field-guide). Read `references/rules.md` before reviewing. It says, for each rule, how to judge it on a page, how to judge it in a PR, and what makes it fail.

## 1. Work out the target

- **A URL** (`https://…`, `localhost:…`): page review.
- **A PR** (a number, a GitHub PR link, or "this PR" / "my branch"): PR review. If the PR has a preview deployment URL (look in `gh pr view <n> --json comments,statusCheckRollup` or the deployment list), also do a page review of the preview and merge the results.
- **Neither:** ask which page or PR.

## 2. Make sure the scripts can run

The scripts live next to this file. Run them from this skill's directory (the folder containing this SKILL.md).

```bash
test -d node_modules || npm install --silent
```

`scripts/probe.mjs` needs Google Chrome installed, or Playwright's Chromium (`npx playwright install chromium`). If neither is there, say so and fall back to browser tools if you have them.

## 3a. Page review

```bash
node scripts/probe.mjs <url> > /tmp/uxer-probe.json
```

It loads the page several times and prints JSON with these sections, each naming its rules:

| Section | Rules | What it holds |
|---|---|---|
| `performance` | PERF-1, 3, 4, 5 | LCP, CLS and the nodes that shifted, bytes by type, media without dimensions, on a throttled phone profile |
| `axe-light`, `axe-dark` | A11Y-2, 3 | axe-core WCAG 2.2 A/AA violations in each color scheme |
| `keyboard` | A11Y-1, 4, INT-5 | Every tab stop: name, position, focus indicator, whether something covers it |
| `reflow` | A11Y-6 | Horizontal scroll at 320, 375 and 768 px |
| `motion` | A11Y-5 | Animations still running with reduced motion on |
| `copy` | CON-4 | Button labels |

The probe gathers evidence. You decide. Then:

1. Judge each rule the probe covers against "Fails when" in `references/rules.md`.
2. For rules that need interaction (INT-1 to INT-4, A11Y-4 dialogs, PERF-2), use browser tools if you have them: Claude in Chrome, the built-in browser, or a Playwright MCP. Never submit real data, never delete anything that isn't test data, and never sign in on the user's behalf. If you can't interact, mark them NOT CHECKED and say what a person should try.
3. Look at the page at least once (a screenshot) before trusting the focus-indicator heuristic or calling contrast on non-text UI.

## 3b. PR review

```bash
gh pr view <n> --json title,url,headRefName,files
gh pr diff <n> | node scripts/scan-diff.mjs --tokens "<token files, comma-separated>"
```

Find the project's token files first (look for `tokens`, `theme`, or the CSS file that defines custom properties) and pass them with `--tokens`, so token definitions aren't flagged as raw values.

The scanner returns candidates by rule: file, line, reason and code. They are leads, not verdicts. For each one, open the file at that line and decide. Then read the changed UI files yourself for the rules the scanner can't see: INT-1 to INT-3 states and error paths, CON-2 and CON-3 duplicates, CON-5 drift.

Rules a diff can't settle (PERF-1 to PERF-3 numbers, A11Y-3 contrast for computed colors) are NOT CHECKED unless you also probed a preview URL.

## 4. Report

Use the format in `examples/sample-report.md`. The rules:

- **Every rule gets a row.** All 21, in order, even when the result is NOT CHECKED or N/A.
- **Results are PASS, FAIL, NOT CHECKED or N/A.** N/A only when the page or PR has nothing the rule applies to (no forms for INT-3, no CSS for CON-1). Say why in the evidence.
- **No PASS without evidence.** The evidence column names what was checked: a number, a probe section, a file and line, a screenshot. "Looks fine" is not evidence.
- **Every FAIL says where and what to do.** Selector or `file:line`, what's wrong, and the smallest fix.
- **Say how it was checked.** Lab or field numbers, throttled or not, which scheme, which tools were missing.
- **Lead with the failures.** A short summary line, then the failures, then the full table.

Write the report to `ux-engineering-review.md` in the current directory unless the user asks for it somewhere else, and show the summary and failures in the reply.

## Don'ts

- Don't fix anything during the review unless the user asks. A review that also edits code is hard to trust.
- Don't post the report to the PR unless the user asks.
- Don't round a FAIL up because it's close. 0.11 CLS fails a 0.1 target.
- Don't count one axe pass as an accessibility pass. axe covers part of A11Y-2 and A11Y-3. Keyboard, focus and motion need their own evidence.
