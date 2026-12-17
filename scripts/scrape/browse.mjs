// Polite navigation used by every adapter: robots.txt check, throttle, block detection.
// If a page looks like a bot wall, queue or block we stop and report it. We never try to get past one.
import { BlockedError, isAllowed, jitter, blockReason, sleep } from './normalize.mjs';

/** Per-chain context: shared throttle clock and robots rules. */
export function makeChainContext({ chain, minDelayMs, robots, days }) {
  const delayMs = Math.max(minDelayMs, robots?.crawlDelay ? robots.crawlDelay * 1000 + 500 : 0);
  let last = 0;
  return {
    chain, days, robots, delayMs, cache: {},
    async throttle() {
      const wait = last + jitter(delayMs) - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
    },
    allowed(url) {
      if (!robots) return true;
      const u = new URL(url);
      return isAllowed(u.pathname + u.search, robots);
    },
  };
}

export async function guardedGoto(page, url, ctx, { settleMs = 2500 } = {}) {
  if (!ctx.allowed(url)) throw new Error(`robots.txt disallows ${new URL(url).pathname}`);
  await ctx.throttle();
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
  await page.waitForTimeout(settleMs);
  const text = await page.evaluate(() => document.body?.innerText?.slice(0, 4000) ?? '');
  const why = blockReason(text, page.url());
  if (why) throw new BlockedError(`${ctx.chain} served a bot wall, queue or block (matched "${why}") at ${page.url()}`);
}
