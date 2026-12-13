/* 导出、回归与截图共用本机的 Edge，不下载浏览器。 */
const { chromium } = require('playwright-core');
const { pathToFileURL } = require('url');
const path = require('path');
const { ROOT } = require('./project');

const exportURL = pathToFileURL(path.join(ROOT, 'export.html')).href;
async function openPage(width = 1280, height = 800) {
  const browser = await chromium.launch({
    channel: 'msedge', chromiumSandbox: true,
    args: ['--disable-background-networking', '--disable-gpu-shader-disk-cache']
  });
  const page = await browser.newPage({ viewport: { width, height } });
  const errs = [];
  page.on('pageerror', e => errs.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  page.on('response', r => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url()); });
  return { browser, page, errs };
}
module.exports = { openPage, exportURL };
