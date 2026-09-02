// Using vanilla puppeteer instead of puppeteer-extra because stealth plugin leaves outdated traces
// that trigger Cloudflare Turnstile 600010 errors.
const puppeteer = require('puppeteer');
const proxyChain = require('proxy-chain');
const fs = require('fs/promises');
const path = require('path');
const { getSettings } = require('./profileManager');
const { resolveChromeExecutablePath } = require('./chromePath');

// Keep track of active browser processes and their assigned proxy-chain addresses
const activeBrowsers = new Map();
const activeProxies = new Map(); // profileId -> local anonymized proxy URL
const BROWSER_CLOSE_TIMEOUT_MS = parseInt(process.env.MORECHROME_BROWSER_CLOSE_TIMEOUT_MS || '10000', 10);
const EXTENSION_UPDATE_COMPATIBLE_IGNORED_DEFAULT_ARGS = [
    '--enable-automation',
    '--disable-background-networking',
    '--disable-extensions',
    '--disable-default-apps',
    '--disable-component-extensions-with-background-pages'
];

function withTimeout(promise, timeoutMs, errorMessage) {
    let timer = null;
    const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(errorMessage)), timeoutMs);
    });

    return Promise.race([promise, timeoutPromise]).finally(() => {
        if (timer) clearTimeout(timer);
    });
}

async function cleanupProfileRuntime(profileId) {
    activeBrowsers.delete(profileId);

    const proxyUrl = activeProxies.get(profileId);
    if (!proxyUrl) return;

    // Delete first to make cleanup idempotent under concurrent/disconnected callbacks.
    activeProxies.delete(profileId);
    try {
        await proxyChain.closeAnonymizedProxy(proxyUrl, true);
        console.log(`[Proxy-Chain] Local forwarder closed for Profile ${profileId}`);
    } catch (e) {
        console.error(`[Proxy-Chain] Failed to close local forwarder for Profile ${profileId}:`, e);
    }
}

function escapeHtml(input) {
    return String(input ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getConfiguredProxyAddress(profile) {
    if (!profile || !profile.proxy || !profile.proxy.host) {
        return 'No proxy configured (direct connection)';
    }
    const host = profile.proxy.host;
    return host;
}

function buildPuppeteerLaunchOptions({ executablePath, args, profile }) {
    return {
        executablePath,
        headless: false,
        defaultViewport: null,
        args,
        enableExtensions: true,
        ignoreDefaultArgs: EXTENSION_UPDATE_COMPATIBLE_IGNORED_DEFAULT_ARGS,
        env: {
            ...process.env,
            TZ: profile.timezone || 'Asia/Tokyo',
            LANGUAGE: profile.language || 'en-US',
            LANG: (profile.language || 'en-US').replace('-', '_') + '.UTF-8'
        }
    };
}

async function buildStartupPage(profile, displayedProxyIp) {
    const profileName = profile.name || 'Unnamed Profile';
    const notes = profile.notes || '';
    const timezone = profile.timezone || 'Asia/Tokyo';
    const language = profile.language || 'en-US';
    const profileDir = profile.userDataDir || '';
    const probeHint = 'Showing configured proxy address.';

    const startupHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(profileName)}</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      color: #0f172a;
      background: linear-gradient(120deg, #f8fafc 0%, #e2e8f0 100%);
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 24px;
    }
    .card {
      width: min(860px, 100%);
      background: rgba(255, 255, 255, 0.92);
      border: 1px solid #e2e8f0;
      border-radius: 16px;
      box-shadow: 0 12px 36px rgba(15, 23, 42, 0.10);
      padding: 28px;
    }
    .title {
      font-size: 28px;
      font-weight: 700;
      margin: 0 0 8px 0;
      line-height: 1.2;
    }
    .subtitle {
      margin: 0 0 22px 0;
      color: #475569;
      font-size: 14px;
    }
    .grid {
      display: grid;
      grid-template-columns: 170px 1fr;
      gap: 12px 16px;
      align-items: start;
    }
    .k {
      color: #334155;
      font-weight: 600;
      font-size: 14px;
    }
    .v {
      color: #0f172a;
      font-size: 14px;
      word-break: break-all;
      white-space: pre-wrap;
    }
    .hint {
      margin-top: 20px;
      padding: 10px 12px;
      border-radius: 10px;
      background: #f1f5f9;
      border: 1px solid #e2e8f0;
      color: #475569;
      font-size: 12px;
    }
  </style>
</head>
<body>
  <main class="card">
    <h1 class="title">${escapeHtml(profileName)}</h1>
    <p class="subtitle">Profile startup diagnostics</p>
    <section class="grid">
      <div class="k">Proxy IP</div>
      <div class="v">${escapeHtml(displayedProxyIp)}</div>

      <div class="k">Notes</div>
      <div class="v">${escapeHtml(notes) || '-'}</div>

      <div class="k">Timezone</div>
      <div class="v">${escapeHtml(timezone)}</div>

      <div class="k">Language</div>
      <div class="v">${escapeHtml(language)}</div>

      <div class="k">Profile Directory</div>
      <div class="v">${escapeHtml(profileDir)}</div>
    </section>
    <div class="hint">${escapeHtml(probeHint)}</div>
  </main>
</body>
</html>`;

    const base64Html = Buffer.from(startupHtml, 'utf8').toString('base64');
    return `data:text/html;base64,${base64Html}`;
}

async function launchBrowser(profile) {
    // 强制通过底层 Profile 配置文件写入 WebRTC 代理安全策略（比命令行参数更无敌）
    const defaultDir = path.join(profile.userDataDir, 'Default');
    await fs.mkdir(defaultDir, { recursive: true });
    const prefPath = path.join(defaultDir, 'Preferences');
    let prefs = {};
    try {
        const data = await fs.readFile(prefPath, 'utf8');
        prefs = JSON.parse(data);
    } catch (e) { }

    prefs.webrtc = prefs.webrtc || {};
    if (profile.proxy && profile.proxy.host) {
        // 当配置了代理时，强制切断非代理的 UDP 通讯，防止真实 IP 通过 WebRTC 漏洞泄漏
        prefs.webrtc.ip_handling_policy = "disable_non_proxied_udp";
        prefs.webrtc.multiple_routes_enabled = false;
        prefs.webrtc.nonproxied_udp_enabled = false;
    } else {
        // 没有代理时（直连），必须放开 WebRTC 限制
        // 否则会导致 Google 风控由于探测不到任何正常网络链路而判定为异常机房沙箱环境
        prefs.webrtc.ip_handling_policy = "default";
        prefs.webrtc.multiple_routes_enabled = true;
        prefs.webrtc.nonproxied_udp_enabled = true;
    }

    // 防止恢复上次未关闭的网页 & 清除崩溃提示气泡
    prefs.profile = prefs.profile || {};
    prefs.profile.exit_type = "Normal";

    const args = [
        `--user-data-dir=${profile.userDataDir}`,
        `--window-size=1440,900`,
        '--no-first-run',         // Skip unhelpful UI
        '--no-default-browser-check',
        '--disable-session-crashed-bubble', // 防止弹出“未正确关闭”提示
        `--disable-blink-features=AutomationControlled`, // 核心：绕过强反自动化检测（非常重要，Google 登录强依赖此标志）
        // Temporarily commented out to prevent UserAgentData (Client Hints) / Language mismatch detections!
        // `--user-agent=${profile.userAgent || 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/146.0.0.0 Safari/537.36'}`,
        `--lang=${profile.language || 'en-US'}`,
        `--accept-lang=${profile.language || 'en-US'}`
    ];

    // Proxy setup
    if (profile.proxy && profile.proxy.host) {
        if (profile.proxy.username && profile.proxy.password) {
            // Use proxy-chain to anonymize request and handle auth locally
            // Construct up-stream proxy URL: protocol://user:pass@host:port
            const upProxyUrl = `${profile.proxy.type || 'http'}://${encodeURIComponent(profile.proxy.username)}:${encodeURIComponent(profile.proxy.password)}@${profile.proxy.host}:${profile.proxy.port}`;
            try {
                // Starts a local HTTP proxy server that forwards traffic to the upProxyUrl
                const newProxyUrl = await proxyChain.anonymizeProxy(upProxyUrl);
                args.push(`--proxy-server=${newProxyUrl}`);
                activeProxies.set(profile.id, newProxyUrl);
                console.log(`[Proxy-Chain] Local forwarder started on ${newProxyUrl} for Profile ${profile.id}`);
            } catch (err) {
                console.error("Failed to setup local proxy chain", err);
                throw err;
            }
        } else {
            // No auth, plain proxy
            const plainProxyUrl = `${profile.proxy.type || 'http'}://${profile.proxy.host}:${profile.proxy.port}`;
            args.push(`--proxy-server=${plainProxyUrl}`);
        }

        // Settings for global proxy bypass
        try {
            const settings = await getSettings();
            if (settings && settings.globalProxyBypass) {
                // Formatting rules for proxy bypass: e.g. "127.0.0.1,localhost,*.local"
                const bypassStr = settings.globalProxyBypass.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean).join(',');
                if (bypassStr) {
                    args.push(`--proxy-bypass-list=${bypassStr}`);
                    console.log(`[Proxy] Bypass list set for Profile ${profile.id}: ${bypassStr}`);
                }
            }
        } catch (e) {
            console.error("Failed to read settings for proxy bypass", e);
        }
    }

    const configuredProxyIp = getConfiguredProxyAddress(profile);
    const startupPageUrl = await buildStartupPage(profile, configuredProxyIp);

    prefs.session = prefs.session || {};
    prefs.session.restore_on_startup = 4; // 4 = Open specific set of URLs
    prefs.session.startup_urls = [startupPageUrl];

    // 彻底清除历史会话缓存，物理层面阻断上次打开的标签页被恢复的可能性
    const sessionsDir = path.join(defaultDir, 'Sessions');
    try {
        await fs.rm(sessionsDir, { recursive: true, force: true });
    } catch (e) {}

    await fs.writeFile(prefPath, JSON.stringify(prefs));
    args.push(startupPageUrl); // 强行覆盖第一个初始页面为 profile 本地信息页

    try {
        const executablePath = resolveChromeExecutablePath();
        const browser = await puppeteer.launch(buildPuppeteerLaunchOptions({
            executablePath,
            args,
            profile
        }));

        activeBrowsers.set(profile.id, browser);

        // 只处理启动瞬间已有页面，确保首屏为本地信息页
        const pages = await browser.pages();
        for (const page of pages) {
            const currentUrl = page.url();
            if (currentUrl === 'chrome://newtab/') {
                await page.goto(startupPageUrl, { waitUntil: 'domcontentloaded' }).catch(e => {});
            }
        }

        console.log(`Browser launched for Profile ${profile.id}`);

        browser.on('disconnected', async () => {
            console.log(`Browser for profile ${profile.id} disconnected/closed`);
            await cleanupProfileRuntime(profile.id);
        });

        return true;
    } catch (e) {
        console.error("Failed to launch browser:", e);
        // Clean up proxy instantly if launch fails
        const proxyUrl = activeProxies.get(profile.id);
        if (proxyUrl) {
            await proxyChain.closeAnonymizedProxy(proxyUrl, true);
            activeProxies.delete(profile.id);
        }
        throw e;
    }
}

async function closeBrowser(profileId) {
    const browser = activeBrowsers.get(profileId);
    if (browser) {
        try {
            await withTimeout(
                browser.close(),
                BROWSER_CLOSE_TIMEOUT_MS,
                `Timed out closing browser for profile ${profileId} after ${BROWSER_CLOSE_TIMEOUT_MS}ms`
            );
        } catch (e) {
            console.error(e);
        } finally {
            // If disconnected callback did not run (e.g. timeout/hung close), enforce fallback cleanup.
            if (activeBrowsers.get(profileId) === browser) {
                try {
                    browser.disconnect();
                } catch (disconnectError) {
                    console.error(`Failed to disconnect hung browser for profile ${profileId}:`, disconnectError);
                }
                await cleanupProfileRuntime(profileId);
            }
        }
        // Disconnected event listener will handle the rest of map deletions
    }
}

function getBrowserStatus(profileId) {
    const browser = activeBrowsers.get(profileId);
    if (browser) {
        const wsEndpoint = browser.wsEndpoint();
        const debugPort = parseInt(new URL(wsEndpoint).port, 10);
        return { running: true, wsEndpoint, debugPort };
    }
    return { running: false };
}

module.exports = {
    launchBrowser,
    closeBrowser,
    getBrowserStatus,
    buildPuppeteerLaunchOptions,
    EXTENSION_UPDATE_COMPATIBLE_IGNORED_DEFAULT_ARGS
};
