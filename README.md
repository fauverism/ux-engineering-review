# ux-engineering-review

A Claude Code skill that reviews a running web page or a pull request against 21 rules for interactions, accessibility, performance and consistency, and reports PASS, FAIL or NOT CHECKED for each one, with evidence.

The rules come from the [UX Engineering Field Guide](https://robertfauver.com/ux-engineering/field-guide): the "What to check" lists on its [Interactions](https://robertfauver.com/ux-engineering/field-guide/interactions), [Accessibility](https://robertfauver.com/ux-engineering/field-guide/accessibility), [Performance](https://robertfauver.com/ux-engineering/field-guide/performance) and [Consistency](https://robertfauver.com/ux-engineering/field-guide/consistency) pages. Each one has an id (INT-1, A11Y-3, PERF-3, CON-1…) in [`references/rules.md`](references/rules.md), with how to judge it on a page, how to judge it in a diff, and what makes it fail.

**See a real report:** [`examples/sample-report.md`](examples/sample-report.md), a run against a page on my own site. It found a 0.32 layout shift and two naming problems.

## What it does

**On a URL**, `scripts/probe.mjs` loads the page in headless Chrome and collects:

- LCP and CLS on a throttled phone profile (Slow 4G, CPU 4x), with the elements that shifted
- axe-core WCAG 2.2 A/AA results in light and dark
- every keyboard tab stop, with its focus indicator and whether something covers it
- horizontal scroll at 320, 375 and 768 px
- animations still running with reduced motion on
- bytes shipped by type, media without dimensions, and button labels

**On a pull request**, `scripts/scan-diff.mjs` reads `gh pr diff` and flags added lines that may break a rule: raw colors outside token files, removed focus outlines, click handlers on `div`s, images without `alt` or dimensions, animations, new dependencies, hover-only reveals, destructive handlers.

The scripts gather evidence. Claude judges each rule against it, reads the code or uses the page for the rules a script can't settle, and writes the report. A rule without evidence is NOT CHECKED, never PASS.

## Install

You need [Claude Code](https://claude.com/claude-code), Node 20 or later, Google Chrome, and the [GitHub CLI](https://cli.github.com) for PR reviews.

For all your projects:

```bash
git clone https://github.com/fauverism/ux-engineering-review ~/.claude/skills/ux-engineering-review
cd ~/.claude/skills/ux-engineering-review && npm install
```

For one project, so everyone on the repo gets it:

```bash
git clone https://github.com/fauverism/ux-engineering-review .claude/skills/ux-engineering-review
cd .claude/skills/ux-engineering-review && npm install
```

No Chrome? Run `npx playwright install chromium` and the probe will use that.

## Use

In Claude Code:

```
/ux-engineering-review https://example.com/checkout
```

```
/ux-engineering-review PR 42
```

Or ask in your own words: "run a UX engineering review on localhost:3000/settings". Claude writes `ux-engineering-review.md` and shows the failures in the reply.

You can run the scripts without Claude too:

```bash
node scripts/probe.mjs https://example.com > probe.json
gh pr diff 42 | node scripts/scan-diff.mjs --tokens "src/styles/tokens.css"
```

## What it won't do

- **Judge a screen reader experience.** It checks names, roles, live regions and focus. A person with a screen reader still has to listen.
- **Give field numbers.** Performance numbers are from lab loads. Use CrUX or your RUM tool for the 75th percentile.
- **Interact without browser tools.** Loading, error and destructive-action rules need someone to click. Without Claude in Chrome or another browser tool, they're reported NOT CHECKED with what to try.
- **Fix anything.** It reviews. Ask for fixes separately.

## License

MIT. See [LICENSE](LICENSE).
