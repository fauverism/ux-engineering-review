# Rules

Each rule comes from a "What to check" item in the UX Engineering Field Guide:
[Interactions](https://robertfauver.com/ux-engineering/field-guide/interactions),
[Accessibility](https://robertfauver.com/ux-engineering/field-guide/accessibility),
[Performance](https://robertfauver.com/ux-engineering/field-guide/performance) and
[Consistency](https://robertfauver.com/ux-engineering/field-guide/consistency).
The Field Guide is v0.1. When it changes, this file changes with it.

Every rule has:

- **Page:** how to judge it on a running page. `probe` means a section of `scripts/probe.mjs` output.
- **PR:** how to judge it from a diff. `scan` means `scripts/scan-diff.mjs` output.
- **Fails when:** the condition that makes it FAIL. Anything short of that, with evidence, is PASS.

A rule with no evidence is NOT CHECKED, never PASS.

---

## Interactions

### INT-1 Every state of every control

Default, hover, focus, pressed, disabled, loading, success and error. A state missing from the design is decided and recorded.

- **Page:** For each form or button that sends a request, trigger it with the network throttled or offline (browser tools) and watch for loading, success and error. Without browser tools: NOT CHECKED.
- **PR:** Read each new or changed control. Does it handle disabled, loading and error? `scan` flags `disabled={isLoading}` with no visible loading state. Look for the state names in the component and its tests.
- **Fails when:** a control that sends a request has no loading or no error state, or looks enabled while a request is in flight.

### INT-2 Feedback within about 100 ms

A response to a tap or click shows within about 100 ms. Anything slower needs a visible loading state.

- **Page:** Click the control with the CPU throttled 4x. Does anything change on screen in the first frame? Needs browser tools.
- **PR:** Look for work done before the first state update in a click handler (awaiting a request before setting `loading`).
- **Fails when:** a click produces no visible change before a slow operation finishes.

### INT-3 Failure and recovery

When a request fails, the user sees what happened, what they can do next, and whether their input was kept.

- **Page:** Force a failure (offline, or block the request) after filling the form. Check the message, the next step and the field values.
- **PR:** Read every new `catch` and error branch. `scan` flags resets in error paths.
- **Fails when:** input is cleared after a failure, the error has no next step, or the error is a raw code.

### INT-4 Destructive actions have confirmation or undo

Deletes and overwrites have one or the other, chosen deliberately.

- **Page:** Find delete, remove, discard and overwrite controls. Activate on test data only. Never on real data.
- **PR:** `scan` flags delete handlers and `DELETE` requests. Check each path for a confirm step or an undo.
- **Fails when:** a destructive action runs on one activation with no undo.

### INT-5 Keyboard and pointer parity

Anything a mouse can do, a keyboard can do. Nothing is hover-only.

- **Page:** `probe` keyboard section: `clickableNonFocusable`. Compare tab stops with the visible controls. Look for menus or actions that only appear on hover.
- **PR:** `scan` flags hover-only reveals and click handlers on non-interactive elements.
- **Fails when:** a control or piece of content can only be reached with a pointer.

---

## Accessibility

### A11Y-1 Keyboard reachable, in order, with visible focus

- **Page:** `probe` keyboard section: `stops`, `outOfOrder`, `withoutVisibleIndicator`. Look at the focus ring on at least two stops before trusting the heuristic.
- **PR:** `scan` flags removed outlines, positive `tabindex` and click handlers on `div` and `span`.
- **Fails when:** an interactive element can't be reached, focus order jumps against reading order, or a focused element has no visible indicator.

### A11Y-2 Names and roles

Every control has an accessible name. Icon-only buttons have a label. Custom components expose role and state.

- **Page:** `probe` axe sections, light and dark. Any violation in a name or role rule (`button-name`, `link-name`, `label`, `image-alt`, `aria-*`, `label-content-name-mismatch`).
- **PR:** `scan` flags images without `alt`, icon-only buttons and placeholder-only inputs.
- **Fails when:** axe reports a name or role violation, or a control's name is missing or doesn't contain its visible text.

### A11Y-3 Contrast

Body text 4.5:1. Large text 3:1. Non-text UI such as borders and focus rings 3:1 (WCAG 2.2 AA).

- **Page:** `probe` axe `color-contrast` results in light and dark. axe does not check non-text contrast: sample input borders and focus rings by eye or with a picker, or mark that half NOT CHECKED.
- **PR:** New color pairs in the diff. Compute the ratio for any new text and background pair.
- **Fails when:** axe reports `color-contrast`, or a measured pair is under the threshold.

### A11Y-4 Focus management

Focus moves into a dialog when it opens and back to the trigger when it closes. Focus is never hidden behind a sticky header.

- **Page:** `probe` keyboard section: `obscured`. Open each dialog with the keyboard; check where focus lands and where it returns.
- **PR:** `scan` flags new dialogs. Check for initial focus and focus return.
- **Fails when:** focus stays behind an open dialog, is lost to `body` on close, or lands under a sticky element.

### A11Y-5 Reduced motion

Respect `prefers-reduced-motion`. Nothing essential depends on an animation.

- **Page:** `probe` motion section: `stillAnimatingUnderReduce`.
- **PR:** `scan` flags animations. `fileAddsReducedMotionHandling: true` means the same file adds a reduced-motion block; read it to confirm it covers that animation.
- **Fails when:** an animation longer than a fade still runs under `reduce`, or an infinite animation has no reduced-motion handling.

### A11Y-6 Zoom and reflow

Works at 200% zoom and at narrow widths without horizontal scrolling.

- **Page:** `probe` reflow section at 320, 375 and 768 px.
- **PR:** New fixed widths, `min-width` on containers, `white-space: nowrap` on long text, wide tables without a scroll container.
- **Fails when:** the page scrolls horizontally at 320 px, outside code blocks and data tables that scroll on their own.

---

## Performance

### PERF-1 Largest Contentful Paint 2.5 s or less

At the 75th percentile in the field.

- **Page:** `probe` performance section `lcpMs` (one lab load on a throttled phone profile). If field data is available (CrUX, Vercel Speed Insights), use p75 and say which.
- **PR:** Changes to what renders first: new hero images, fonts, blocking scripts, client-only rendering of main content.
- **Fails when:** LCP is over 2500 ms.

### PERF-2 Interaction to Next Paint 200 ms or less

- **Page:** Needs real interactions. Use field data if it exists. Otherwise click the main controls with the CPU throttled and read event timing from the browser, or mark NOT CHECKED.
- **PR:** Heavy synchronous work in event handlers, large re-renders on input.
- **Fails when:** INP is over 200 ms.

### PERF-3 Cumulative Layout Shift 0.1 or less

Reserve space for images, embeds and late-loading banners.

- **Page:** `probe` performance section: `cls`, `layoutShifts` (with the nodes that moved) and `unsizedMedia`.
- **PR:** `scan` flags media without dimensions. Look for banners and embeds inserted above content.
- **Fails when:** CLS is over 0.1, or media has no reserved space.

### PERF-4 Weight per route

Ship only the code the screen needs.

- **Page:** `probe` performance section: `transferBytesByType`. Name the largest type and whether it's plausible for the page.
- **PR:** `scan` flags new dependencies and whole-library imports. Check where a new dependency is imported: build time only, or shipped to the browser.
- **Fails when:** a dependency or import adds code to a route that doesn't use it.

### PERF-5 Tested slow

On a throttled connection and a mid-range phone, not only the development machine.

- **Page:** `probe` throttles by default (Slow 4G, CPU 4x, 412 px). Say if it was run with `--no-throttle`.
- **PR:** Is there evidence in the PR (a preview run, numbers in the description)? If not, this rule is NOT CHECKED for the PR, and the page review covers it.
- **Fails when:** the only numbers come from an unthrottled desktop.

---

## Consistency

### CON-1 Tokens, not values

Colors, spacing, type and radius come from named tokens.

- **Page:** NOT CHECKED from the page alone. Computed styles can't tell a token from a raw value.
- **PR:** `scan` flags raw colors, raw Tailwind palette classes and arbitrary pixel values outside token files. Pass the project's token files with `--tokens`.
- **Fails when:** a component file adds a raw color, or a one-off size where a token exists.

### CON-2 Components, not copies

A pattern used in three places is one component or a documented variant.

- **PR:** New markup that duplicates an existing component. Search the codebase for the component's class names or structure.
- **Page:** Two controls that look alike but differ in size, padding or markup.
- **Fails when:** the PR adds a copy of an existing component instead of using it.

### CON-3 Behavior, not only appearance

Two controls that look the same handle loading, disabled and errors the same way.

- **PR:** Compare the new control's states with the existing component it resembles.
- **Page:** Trigger the same state on two similar controls.
- **Fails when:** lookalike controls handle a state differently.

### CON-4 Copy

The same action uses the same verb everywhere.

- **Page:** `probe` copy section: `controlLabels`. Look for synonyms for one action (Delete and Remove, Save and Submit).
- **PR:** New button and link labels against the existing ones.
- **Fails when:** two labels name the same action with different verbs, unless the design says they differ.

### CON-5 Drift

The screen built from scratch last month no longer matches its neighbors.

- **PR:** New pages or screens that don't use the project's layout and components. For a project with a design system, does the new file import from it?
- **Page:** Compare the page's header, spacing and type with one neighboring page.
- **Fails when:** a new screen bypasses the shared layout or component library.
