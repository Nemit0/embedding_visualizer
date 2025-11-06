import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

async function waitOnUrl(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { method: 'GET' });
      if (res.ok) return;
    } catch {}
    await new Promise(r => setTimeout(r, 500));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

async function run() {
  const [,, url = 'http://localhost:4010/kg', outPath = './.tmp/kg.png'] = process.argv;
  const port = Number(new URL(url).port || 4010);

  // Ensure build exists (optional: user can run build beforehand)
  await new Promise((resolve, reject) => {
    const p = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'build'], { cwd: path.resolve(process.cwd()), stdio: 'inherit' });
    p.on('exit', (code) => code === 0 ? resolve() : reject(new Error('build failed')));
  });

  // Start next in prod on requested port
  const nextStart = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['run', 'start', '--', '-p', String(port)], { cwd: path.resolve(process.cwd()), stdio: 'inherit' });

  try {
    await waitOnUrl(url);
    const puppeteer = await import('puppeteer');
    const browser = await puppeteer.launch({ headless: 'new' });
    const page = await browser.newPage();
    await page.goto(url, { waitUntil: 'networkidle0' });
    // wait for body to settle
    await page.waitForSelector('body');
    await page.screenshot({ path: outPath, fullPage: true });
    await browser.close();
    console.log(`Saved screenshot to ${outPath}`);
  } finally {
    nextStart.kill('SIGTERM');
  }
}

run().catch((e) => { console.error(e); process.exit(1); });
