import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = 9346;
const PROD_URL = 'https://vitararequestportal.web.app';
const STAGING_URL = 'https://vitararequestportal-staging.web.app';
const OUT_DIR = path.resolve('presentation/screenshots');
const USER_DATA_DIR = `/tmp/vrp_pres_chrome_${Date.now()}`;

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(USER_DATA_DIR, { recursive: true });

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForDevTools(port) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await sleep(250);
  }
  throw new Error('Chrome DevTools failed to start');
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve);
      this.ws.addEventListener('error', reject);
    });
    this.ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(String(evt.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      }
    });
  }

  async send(method, params = {}) {
    await this.ready;
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(
        res.exceptionDetails.exception?.description ||
          res.exceptionDetails.text ||
          'Evaluate failed'
      );
    }
    return res.result?.value;
  }

  async setViewport(width, height, deviceScaleFactor = 2, mobile = false) {
    await this.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor,
      mobile,
    });
  }

  async waitLoaded() {
    for (let i = 0; i < 30; i++) {
      const ready = await this.evaluate(`(() => {
        const txt = document.body ? document.body.innerText : '';
        return !txt.includes('Loading view...') && !txt.includes('Loading...');
      })()`);
      if (ready) break;
      await sleep(250);
    }
    await sleep(300);
  }

  async waitNoToast() {
    for (let i = 0; i < 25; i++) {
      const hasToast = await this.evaluate(`Boolean(
        document.querySelector('[class*="toast-"], [role="status"]')
      )`);
      if (!hasToast) break;
      await sleep(250);
    }
    await sleep(150);
  }

  async goto(url) {
    await this.send('Page.navigate', { url });
    await sleep(2000);
    await this.evaluate(
      `document.fonts && document.fonts.ready ? document.fonts.ready.then(() => true) : true`
    );
    await this.waitLoaded();
  }

  async screenshot(filename) {
    await this.waitLoaded();
    const { data } = await this.send('Page.captureScreenshot', {
      format: 'png',
      fromSurface: true,
    });
    const outPath = path.join(OUT_DIR, filename);
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
    const kb = Math.round(fs.statSync(outPath).size / 1024);
    console.log(`Captured ${filename} (${kb} KB)`);
  }

  async clickButton(textMatch, exact = false) {
    const clicked = await this.evaluate(`(() => {
      const btns = Array.from(document.querySelectorAll('button, [role="tab"], a'));
      const found = btns.find((el) => {
        const style = window.getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') return false;
        const rect = el.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return false;
        const txt = (el.textContent || '').replace(/\\s+/g, ' ').trim();
        return ${exact} ? txt === ${JSON.stringify(textMatch)} : txt.includes(${JSON.stringify(textMatch)});
      });
      if (!found) return false;
      found.scrollIntoView({ block: 'center', inline: 'center' });
      found.click();
      return true;
    })()`);
    await sleep(600);
    await this.waitLoaded();
    return clicked;
  }

  close() {
    this.ws.close();
  }
}

async function main() {
  const chromeProc = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${USER_DATA_DIR}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-gpu',
      '--window-size=1440,900',
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let client;
  try {
    await waitForDevTools(PORT);
    const pages = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
    const pageTarget = pages.find((p) => p.type === 'page') || pages[0];
    client = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.setViewport(1440, 900, 2, false);

    // 1. Production Auth Gate
    await client.goto(PROD_URL);
    await client.screenshot('01_prod_auth.png');

    // 2. Staging Onboarding Modal (fresh session)
    await client.goto(STAGING_URL);
    await sleep(700);
    await client.screenshot('02_onboarding.png');

    // Dismiss onboarding & hide checklist for clean workspace captures
    await client.clickButton('Skip tour') ||
      (await client.clickButton('Close tutorial'));
    await sleep(250);
    await client.evaluate(`(() => {
      const dismissBtn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.getAttribute('aria-label') || b.textContent || '').includes('Dismiss') ||
        (b.textContent || '').includes('Hide checklist')
      );
      if (dismissBtn) dismissBtn.click();
    })()`);
    await client.clickButton('Super Admin');
    await client.waitNoToast();

    // 4a. Requests Analytics Charts & Lifecycle Diagram (top overview)
    await client.evaluate(`window.scrollTo({ top: 0, behavior: 'instant' })`);
    await sleep(350);
    await client.screenshot('04a_requests_charts.png');

    // 3. Requests Pastel Cards Grid & Sidebar Filters
    await client.evaluate(`(() => {
      const cardBtn = Array.from(document.querySelectorAll('button')).find((b) =>
        (b.textContent || '').trim() === 'Details'
      );
      if (cardBtn) {
        const card = cardBtn.closest('article, div[class*="rounded-3xl"]');
        const y = card ? card.getBoundingClientRect().top + window.scrollY - 220 : 620;
        window.scrollTo({ top: Math.max(0, y), behavior: 'instant' });
      }
    })()`);
    await sleep(400);
    await client.screenshot('03_requests_cards.png');

    // 4b. Requests Table View
    await client.evaluate(`window.scrollTo({ top: 0, behavior: 'instant' })`);
    await sleep(250);
    await client.clickButton('Table', true);
    await sleep(450);
    await client.evaluate(`(() => {
      const tbl = document.querySelector('table');
      if (tbl) tbl.scrollIntoView({ block: 'center', behavior: 'instant' });
    })()`);
    await sleep(300);
    await client.screenshot('04b_requests_table.png');
    await client.clickButton('Cards', true);
    await sleep(300);

    // 5. Request Details modal via deep-link ?req=REQ-104
    await client.goto(`${STAGING_URL}/?req=REQ-104`);
    await client.clickButton('Super Admin');
    await client.waitNoToast();
    await client.screenshot('05_request_details.png');

    // 7. Update Request modal
    await client.clickButton('Update request');
    await sleep(450);
    await client.screenshot('07_update_modal.png');

    // 6. Submit Request modal with live AI Alignment preview
    await client.goto(STAGING_URL);
    await client.clickButton('Super Admin');
    await client.waitNoToast();
    const submitOk = await client.clickButton('Submit new request');
    console.log('Opened Submit modal:', submitOk);
    await sleep(400);
    await client.evaluate(`(() => {
      const inputs = Array.from(document.querySelectorAll('[role="dialog"] input[type="text"]'));
      const textareas = Array.from(document.querySelectorAll('[role="dialog"] textarea'));
      const setNativeValue = (el, value) => {
        const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
        setter?.call(el, value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
      };
      if (inputs[0]) setNativeValue(inputs[0], 'Automated PRE bag weight verification alerts for Logistics');
      if (textareas[0]) setNativeValue(textareas[0], 'Warehouse officers and Finance need real-time alerts whenever outbound bag weight differs from inbound PRE receipts at rural aggregation depots.');
    })()`);
    await sleep(600);
    await client.screenshot('06_submit_modal.png');
    await client.clickButton('Cancel');
    await sleep(300);

    // 8. Notifications tab
    await client.clickButton('Notifications');
    await sleep(600);
    await client.screenshot('08_notifications.png');

    // 9. Built-in AI Chatbot (click prompt button to generate real Draft Request preview)
    await client.clickButton('Requests');
    await sleep(350);
    await client.clickButton('Ask AI');
    await sleep(450);
    const chipOk = await client.clickButton('We need offline bag weight alerts in TreeSyt for Logistics');
    console.log('Clicked Chatbot prompt chip:', chipOk);
    await sleep(1000);
    await client.screenshot('09_chatbot.png');
    await client.evaluate(`(() => {
      const closeBtn = Array.from(document.querySelectorAll('button[aria-label*="Close"]')).pop();
      if (closeBtn) closeBtn.click();
    })()`);
    await sleep(300);

    // 10. Vision tab
    await client.clickButton('Vision');
    await sleep(650);
    await client.screenshot('10_vision.png');

    // 11. Product Hub tab
    await client.clickButton('Product Hub');
    await sleep(650);
    await client.screenshot('11_product_hub.png');

    // 12. Field Issues tab
    await client.clickButton('Field Issues');
    await sleep(750);
    await client.screenshot('12_field_issues.png');

    // 13a. AI & Tools -> Google Forms
    await client.clickButton('AI & Tools');
    await sleep(600);
    await client.clickButton('Google Forms');
    await sleep(450);
    await client.screenshot('13a_google_forms.png');

    // 13b. AI & Tools -> Connected Tools
    await client.clickButton('Connected Tools');
    await sleep(450);
    await client.screenshot('13b_connectors.png');

    // 14. Admin & Users tab
    await client.clickButton('Admin & Users');
    await sleep(600);
    await client.screenshot('14_admin_users.png');

    // 15a. French Côte d'Ivoire (fr-CI) on Requests Workspace
    await client.evaluate(`localStorage.setItem('vitara_portal_locale_v1', 'fr-CI');`);
    await client.goto(STAGING_URL);
    await client.clickButton('Super Admin');
    await client.waitNoToast();
    await client.screenshot('15a_french_ci.png');

    // 15b. Deep Forest Dark Theme (EN)
    await client.evaluate(`(() => {
      localStorage.setItem('vitara_portal_locale_v1', 'en');
      localStorage.setItem('vitara_portal_theme_v2', 'forest-dark');
    })()`);
    await client.goto(STAGING_URL);
    await client.clickButton('Super Admin');
    await client.waitNoToast();
    await client.screenshot('15b_dark_theme.png');

    // 15c. Mobile (390x844, Vitara Light)
    await client.evaluate(`localStorage.setItem('vitara_portal_theme_v2', 'vitara-light');`);
    await client.setViewport(390, 844, 2, true);
    await client.goto(STAGING_URL);
    await client.clickButton('Super Admin');
    await client.waitNoToast();
    await client.screenshot('15c_mobile.png');
  } finally {
    if (client) client.close();
    chromeProc.kill('SIGTERM');
    await sleep(500);
    try {
      fs.rmSync(USER_DATA_DIR, { recursive: true, force: true });
    } catch {
      // ignore macOS Lock/Default cleanup race
    }
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
