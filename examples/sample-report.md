# UX engineering review: Field Guide, Accessibility page

**Target:** https://robertfauver.com/ux-engineering/field-guide/accessibility (production)
**Reviewed:** 2026-12-17
**How:** `scripts/probe.mjs`, run three times throttled (Slow 4G, CPU 4x, 412 × 915) and once unthrottled. axe-core 4.14 in light and dark. Focus ring checked by screenshot in both themes. No interaction tools beyond keyboard. Lab numbers only, no field data.

> This is a real run against my own site, kept as the example. The two failures are open as of the date above.

**Summary:** 10 pass, 2 fail, 5 not checked, 4 not applicable.

## Failures

### PERF-3 Layout shift: CLS 0.32 (target 0.1 or less)

The same shift on every run: 0.3196, at 469 ms unthrottled and 1.8 to 2.0 s throttled.

At 412 px wide the header fits on one row in the fallback font. When the web fonts load, the nav links get slightly wider ("Resume" goes from 48.0 to 48.6 px), the theme button `button.rfv-theme-btn` wraps to a second row (from x 351, y 68 to x 21, y 109), and `main` moves down 41 px.

**Fix:** Let the header wrap the same way before and after the font loads. Either size the fallback font to match (`size-adjust` on a fallback `@font-face`), or give the nav row enough slack at this width that a sub-pixel change can't push the button to a new line. Then rerun the probe at 412 px.

### A11Y-2 Names and roles: two problems

1. **The brand link's name leaves out visible words.** `a.rfv-brand` shows "Robert Fauver UX Engineering" and its `aria-label` is "Robert Fauver — home". axe: `label-content-name-mismatch` (serious, WCAG 2.5.3), in light and dark. A speech-input user who says "click UX Engineering" won't reach it.
   **Fix:** Remove the `aria-label` so the visible text is the name, or make the label contain all of it: "Robert Fauver, UX Engineering, home".
2. **The theme toggle doesn't expose its state.** `button.rfv-theme-btn` has `aria-label="Toggle dark mode"` and no `aria-pressed`, so a screen reader can't tell whether dark mode is on. axe doesn't catch this.
   **Fix:** Add `aria-pressed="true|false"` and update it on toggle, and keep the label fixed ("Dark mode").

## All rules

| Rule | Result | Evidence |
|---|---|---|
| INT-1 Every state | NOT CHECKED | The only control is the theme toggle. Its focus state was seen (screenshot). Hover and pressed weren't viewed. |
| INT-2 Feedback within 100 ms | NOT CHECKED | Toggle click timing wasn't measured. |
| INT-3 Failure and recovery | N/A | No forms or requests on the page. |
| INT-4 Destructive actions | N/A | No destructive actions. |
| INT-5 Keyboard and pointer parity | PASS | 14 tab stops cover every link and button in the header, article and footer. `clickableNonFocusable` is empty. No hover-only content found. |
| A11Y-1 Keyboard and visible focus | PASS | 14 stops in reading order (`outOfOrder` empty). Skip link is first. Focus ring visible in light and dark (screenshots). |
| A11Y-2 Names and roles | **FAIL** | Brand link name mismatch; theme toggle has no pressed state. See above. |
| A11Y-3 Contrast | PASS · non-text NOT CHECKED | axe `color-contrast` passes in light and dark. Focus ring and border contrast weren't measured. |
| A11Y-4 Focus management | PASS | No dialogs. No tab stop is covered by the sticky header (`obscured` empty). |
| A11Y-5 Reduced motion | PASS | 0 animations running with `no-preference` or `reduce`. |
| A11Y-6 Zoom and reflow | PASS | No horizontal scroll at 320, 375 or 768 px. |
| PERF-1 LCP | PASS | 940, 1000 and 1160 ms over three throttled loads. LCP element is a `p`. Lab, not field. |
| PERF-2 INP | NOT CHECKED | Needs real interactions or field data. |
| PERF-3 CLS | **FAIL** | 0.3196 on every run. See above. |
| PERF-4 Weight | PASS | 2.4 KB JS, 6.8 KB HTML, 26.6 KB images, 164 KB CSS plus the three variable fonts it loads. Nothing loaded that the page doesn't use. |
| PERF-5 Tested slow | PASS | Throttled phone profile, plus one unthrottled run to confirm the shift isn't a throttling artifact. |
| CON-1 Tokens | NOT CHECKED | Can't tell a token from a raw value on a running page. Review the source. |
| CON-2 Components | N/A | One control on the page. |
| CON-3 Behavior | N/A | One control, so nothing to compare. |
| CON-4 Copy | PASS | One button label, "Toggle dark mode". No competing verbs. |
| CON-5 Drift | NOT CHECKED | Not compared with a neighboring page. |
