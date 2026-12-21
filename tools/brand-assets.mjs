// Writes the ARCHLOOM mark files from design-tokens' mark (one source): the web favicon (app/icon.svg) and the iPhone
// app icon PNG. Run: node tools/brand-assets.mjs <path to playwright>  (rerun after changing the mark)
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { markSvg } = require('jiti')(import.meta.url)('../libs/design-tokens/src/tokens.ts');
const { chromium } = require(process.argv[2] ?? 'playwright');

writeFileSync('apps/next-app/src/app/icon.svg', markSvg(64));
const square = (size) => markSvg(size).replace(/rx="\d+"/, 'rx="0"'); // iOS masks the corners itself and wants no alpha
const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
for (const [file, size] of [['icon.png', 1024]]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>*{margin:0}svg{display:block}</style>${square(size)}`);
  await page.screenshot({ path: `apps/mobile/assets/${file}`, omitBackground: false });
}
await browser.close();
