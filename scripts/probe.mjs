#!/usr/bin/env node
// Collects evidence from a running page for the ux-engineering-review rules.
// Usage: node scripts/probe.mjs <url> [--no-throttle] [--tabs 40]
// Prints JSON to stdout. Each section names the rule ids it is evidence for.
// It gathers evidence; it does not decide pass or fail. The skill does that.

import { chromium } from 'playwright-core';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const args = process.argv.slice(2);
const url = args.find((a) => !a.startsWith('--'));
const throttle = !args.includes('--no-throttle');
const tabLimit = Number(args[args.indexOf('--tabs') + 1]) || 40;

if (!url) {
  console.error('Usage: node scripts/probe.mjs <url> [--no-throttle] [--tabs 40]');
  process.exit(2);
}

async function launch() {
  // Prefer an installed Chrome; fall back to Playwright's own Chromium if present.
  for (const opts of [{ channel: 'chrome' }, {}]) {
    try {
      return await chromium.launch({ headless: true, ...opts });
    } catch {
      /* try next */
    }
  }
  console.error('No Chrome found. Install Google Chrome, or run: npx playwright install chromium');
  process.exit(3);
}

const browser = await launch();
const result = { url, probedAt: new Date().toISOString(), throttled: throttle, sections: {} };

// ---------- Performance: PERF-1, PERF-3, PERF-4 (throttled mid-range phone profile) ----------
{
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2.6 });
  const page = await ctx.newPage();
  if (throttle) {
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    // Roughly "Slow 4G": 150 ms RTT, 1.6 Mbps down, 750 Kbps up. CPU 4x slower.
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: (1.6 * 1024 * 1024) / 8,
      uploadThroughput: (750 * 1024) / 8,
    });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  }
  await page.addInitScript(() => {
    window.__vitals = { lcp: null, lcpElement: null, cls: 0, shifts: [] };
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        window.__vitals.lcp = e.startTime;
        const el = e.element;
        window.__vitals.lcpElement = el ? el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') : null;
      }
    }).observe({ type: 'largest-contentful-paint', buffered: true });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        if (e.hadRecentInput) continue;
        window.__vitals.cls += e.value;
        window.__vitals.shifts.push({
          value: Number(e.value.toFixed(4)),
          at: Math.round(e.startTime),
          nodes: (e.sources || [])
            .map((s) => s.node && s.node.nodeType === 1 ? s.node.tagName.toLowerCase() + (s.node.className ? '.' + String(s.node.className).split(' ')[0] : '') : null)
            .filter(Boolean),
        });
      }
    }).observe({ type: 'layout-shift', buffered: true });
  });
  const t0 = Date.now();
  const response = await page.goto(url, { waitUntil: 'load', timeout: 90_000 });
  await page.waitForTimeout(3000); // let late banners and fonts land
  const vitals = await page.evaluate(() => window.__vitals);
  const weight = await page.evaluate(() => {
    const byType = {};
    for (const r of performance.getEntriesByType('resource')) {
      const t = r.initiatorType === 'link' && /\.css(\?|$)/.test(r.name) ? 'css' : r.initiatorType === 'script' ? 'js' : r.initiatorType;
      byType[t] = (byType[t] || 0) + (r.transferSize || 0);
    }
    const nav = performance.getEntriesByType('navigation')[0];
    byType.document = nav ? nav.transferSize : 0;
    return byType;
  });
  const unsizedImages = await page.evaluate(() =>
    [...document.querySelectorAll('img, video, iframe')]
      .filter((el) => {
        const hasAttrs = el.getAttribute('width') && el.getAttribute('height');
        const ar = getComputedStyle(el).aspectRatio;
        return !hasAttrs && (!ar || ar === 'auto');
      })
      .map((el) => el.outerHTML.slice(0, 160))
  );
  result.sections.performance = {
    rules: ['PERF-1', 'PERF-3', 'PERF-4', 'PERF-5'],
    status: response ? response.status() : null,
    profile: throttle ? '412x915, Slow 4G, CPU 4x' : '412x915, no throttling',
    loadMs: Date.now() - t0,
    lcpMs: vitals.lcp === null ? null : Math.round(vitals.lcp),
    lcpElement: vitals.lcpElement,
    cls: Number(vitals.cls.toFixed(4)),
    layoutShifts: vitals.shifts.slice(0, 10),
    transferBytesByType: weight,
    unsizedMedia: unsizedImages,
    note: 'Lab numbers from one load. INP (PERF-2) needs real interactions or field data and is not measured here.',
  };
  await ctx.close();
}

// ---------- Accessibility scan: A11Y-2, A11Y-3 (axe-core, WCAG 2.2 A/AA) ----------
for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: scheme });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'load' });
  await page.addScriptTag({ content: axeSource });
  const axe = await page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    const r = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
    });
    const slim = (v) => ({
      id: v.id,
      impact: v.impact,
      help: v.help,
      wcag: v.tags.filter((t) => /^wcag\d/.test(t)),
      nodes: v.nodes.slice(0, 5).map((n) => ({ target: n.target.join(' '), summary: n.failureSummary?.split('\n').slice(0, 2).join(' ') })),
      count: v.nodes.length,
    });
    return { violations: r.violations.map(slim), incomplete: r.incomplete.map(slim), passes: r.passes.length };
  });
  result.sections[`axe-${scheme}`] = { rules: ['A11Y-2', 'A11Y-3'], ...axe };
  await ctx.close();
}

// ---------- Keyboard walk: A11Y-1, A11Y-4, INT-5 ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'load' });
  const stops = [];
  for (let i = 0; i < tabLimit; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const hit = cx >= 0 && cy >= 0 && cx <= innerWidth && cy <= innerHeight ? document.elementFromPoint(cx, cy) : null;
      const visibleIndicator =
        (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) ||
        cs.boxShadow !== 'none' ||
        cs.textDecorationLine.includes('underline');
      const name = (el.getAttribute('aria-label') || el.innerText || el.getAttribute('title') || el.value || '').trim().slice(0, 60);
      return {
        tag: el.tagName.toLowerCase(),
        name,
        href: el.getAttribute('href'),
        top: Math.round(r.top + scrollY),
        left: Math.round(r.left),
        visibleIndicator,
        obscured: hit ? !(hit === el || el.contains(hit) || hit.contains(el)) : null,
      };
    });
    if (!info) break;
    if (stops.length && stops[0].tag === info.tag && stops[0].name === info.name && stops[0].top === info.top) break; // wrapped
    stops.push(info);
  }
  // Order check: a stop that jumps back up the page by more than one row is out of visual order.
  const outOfOrder = [];
  for (let i = 1; i < stops.length; i++) {
    if (stops[i].top < stops[i - 1].top - 40) outOfOrder.push({ from: stops[i - 1].name, to: stops[i].name });
  }
  const clickableNonFocusable = await page.evaluate(() =>
    [...document.querySelectorAll('div[onclick], span[onclick], [role="button"]:not([tabindex])')]
      .filter((el) => !['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName))
      .map((el) => el.outerHTML.slice(0, 140))
  );
  result.sections.keyboard = {
    rules: ['A11Y-1', 'A11Y-4', 'INT-5'],
    tabStops: stops.length,
    stops,
    withoutVisibleIndicator: stops.filter((s) => !s.visibleIndicator).map((s) => s.name || s.tag),
    obscured: stops.filter((s) => s.obscured).map((s) => s.name || s.tag),
    outOfOrder,
    clickableNonFocusable,
    note: 'visibleIndicator is a computed-style heuristic (outline, box-shadow, underline). Confirm by looking.',
  };
  await ctx.close();
}

// ---------- Reflow and zoom: A11Y-6 ----------
{
  const widths = [320, 375, 768];
  const reflow = [];
  for (const width of widths) {
    const ctx = await browser.newContext({ viewport: { width, height: 800 } });
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'load' });
    const m = await page.evaluate(() => {
      const doc = document.documentElement;
      const wide = [...document.querySelectorAll('body *')]
        .filter((el) => el.getBoundingClientRect().right > doc.clientWidth + 1)
        .filter((el) => !el.closest('pre, table, [data-scroll-x]'))
        .slice(0, 5)
        .map((el) => el.tagName.toLowerCase() + (el.className ? '.' + String(el.className).split(' ')[0] : ''));
      return { scrollWidth: doc.scrollWidth, clientWidth: doc.clientWidth, overflowing: wide };
    });
    reflow.push({ width, horizontalScroll: m.scrollWidth > m.clientWidth, ...m });
    await ctx.close();
  }
  result.sections.reflow = {
    rules: ['A11Y-6'],
    reflow,
    note: '320 CSS px is the WCAG 1.4.10 reflow width and stands in for 400% zoom at 1280px. 200% zoom at 1280 is the 640px case.',
  };
}

// ---------- Reduced motion: A11Y-5 ----------
{
  const counts = {};
  for (const motion of ['no-preference', 'reduce']) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, reducedMotion: motion });
    const page = await ctx.newPage();
    await page.goto(url, { waitUntil: 'load' });
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight / 2));
    await page.waitForTimeout(400);
    counts[motion] = await page.evaluate(() =>
      document.getAnimations().map((a) => {
        const t = a.effect && a.effect.target;
        const timing = a.effect ? a.effect.getComputedTiming() : {};
        return {
          target: t ? t.tagName.toLowerCase() + (t.className ? '.' + String(t.className).split(' ')[0] : '') : null,
          durationMs: typeof timing.duration === 'number' ? Math.round(timing.duration) : null,
          name: a.animationName || a.transitionProperty || a.constructor.name,
        };
      })
    );
    await ctx.close();
  }
  result.sections.motion = {
    rules: ['A11Y-5'],
    animationsWithNoPreference: counts['no-preference'].length,
    animationsWithReduce: counts.reduce.filter((a) => (a.durationMs ?? 0) > 10).length,
    stillAnimatingUnderReduce: counts.reduce.filter((a) => (a.durationMs ?? 0) > 10).slice(0, 10),
  };
}

// ---------- Copy inventory: CON-4 (verbs on controls) ----------
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'load' });
  result.sections.copy = {
    rules: ['CON-4'],
    controlLabels: await page.evaluate(() =>
      [...new Set([...document.querySelectorAll('button, [role="button"], input[type="submit"], a.button, a[class*="btn"]')]
        .map((el) => (el.getAttribute('aria-label') || el.innerText || el.value || '').trim())
        .filter(Boolean))].slice(0, 60)
    ),
  };
  await ctx.close();
}

await browser.close();
console.log(JSON.stringify(result, null, 2));
