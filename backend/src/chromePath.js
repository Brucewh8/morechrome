const fs = require('fs');
const os = require('os');
const path = require('path');
const puppeteer = require('puppeteer');
const { config } = require('./appConfig');

function pathExists(targetPath) {
    if (!targetPath) return false;
    try {
        return fs.existsSync(targetPath);
    } catch {
        return false;
    }
}

function getConfiguredCandidates() {
    return [
        process.env.MORECHROME_CHROME_PATH,
        config.executablePath
    ].filter(Boolean);
}

function getPlatformCandidates() {
    const homeDir = os.homedir();

    switch (process.platform) {
        case 'darwin':
            return [
                '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
                path.join(homeDir, 'Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
            ];
        case 'win32':
            return [
                path.join(process.env.LOCALAPPDATA || path.join(homeDir, 'AppData', 'Local'), 'Google', 'Chrome', 'Application', 'chrome.exe'),
                path.join(process.env.PROGRAMFILES || 'C:\\Program Files', 'Google', 'Chrome', 'Application', 'chrome.exe'),
                path.join(process.env['PROGRAMFILES(X86)'] || 'C:\\Program Files (x86)', 'Google', 'Chrome', 'Application', 'chrome.exe')
            ];
        case 'linux':
            return [
                '/usr/bin/google-chrome',
                '/usr/bin/google-chrome-stable',
                '/usr/bin/chromium',
                '/usr/bin/chromium-browser'
            ];
        default:
            return [];
    }
}

function getBundledBrowserCandidate() {
    try {
        return puppeteer.executablePath();
    } catch {
        return null;
    }
}

function resolveChromeExecutablePath() {
    const candidates = [
        ...getConfiguredCandidates(),
        ...getPlatformCandidates(),
        getBundledBrowserCandidate()
    ].filter(Boolean);

    for (const candidate of candidates) {
        if (pathExists(candidate)) {
            return candidate;
        }
    }

    throw new Error(
        `Google Chrome executable not found for platform ${process.platform}. Checked: ${candidates.join(', ')}`
    );
}

module.exports = {
    resolveChromeExecutablePath
};
