// Polite navigation used by every adapter: robots.txt check, throttle, block detection.
// If a page looks like a bot wall, queue or block we stop and report it. We never try to get past one.
import { BlockedError, isAllowed, jitter, blockReason, parseRobots, sleep } from './normalize.mjs';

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

/** Read and parse a site's robots.txt in the browser. Returns null (polite defaults) when it cannot be read. */
export async function readRobots(page, origin, log = () => {}) {
  try {
    await page.goto(`${origin}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    const text = await page.evaluate(() => document.body?.innerText ?? '');
    const why = blockReason(text, page.url());
    if (why) throw new BlockedError(`robots.txt request hit a bot wall (matched "${why}") at ${page.url()}`);
    if (!/user-agent/i.test(text)) { log(`  robots.txt unreadable for ${origin}; continuing with polite defaults`); return null; }
    return parseRobots(text);
  } catch (err) {
    if (err instanceof BlockedError) throw err;
    log(`  robots.txt fetch failed for ${origin} (${err.message.split('\n')[0]}); continuing with polite defaults`);
    return null;
  }
}
