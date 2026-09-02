const path = require('path');
const fs = require('fs');
const http = require('http');
const { app, BrowserWindow, Menu, Tray, dialog } = require('electron');
const {
    createCloseToTrayHandler,
    createTrayMenuTemplate
} = require('./windowTrayController.cjs');
const { getIconCandidates } = require('./iconResolver.cjs');

const APP_HOST = '127.0.0.1';
const APP_PORT = 3001;
const MCP_PORT = 39200;

let mainWindow = null;
let tray = null;
let apiServer = null;
let mcpServer = null;
let quitting = false;
let quittingApproved = false;

function getResourceRoot() {
    return app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '..');
}

function getResourcePath(...parts) {
    return path.join(getResourceRoot(), ...parts);
}

function resolveWindowIcon() {
    const candidates = getIconCandidates().map(parts => getResourcePath(...parts));

    return candidates.find(candidate => fs.existsSync(candidate));
}

function requireResourceModule(...parts) {
    return require(getResourcePath(...parts));
}

function showMainWindow() {
    if (!mainWindow) {
        createMainWindow();
        return;
    }

    if (mainWindow.isMinimized()) {
        mainWindow.restore();
    }
    mainWindow.show();
    mainWindow.focus();
}

function requestJson(targetPath, timeoutMs = 1000) {
    return new Promise((resolve, reject) => {
        const request = http.get(
            {
                hostname: APP_HOST,
                port: APP_PORT,
                path: targetPath,
                timeout: timeoutMs
            },
            response => {
                let body = '';

                response.setEncoding('utf8');
                response.on('data', chunk => {
                    body += chunk;
                });
                response.on('end', () => {
                    if (response.statusCode < 200 || response.statusCode >= 500) {
                        reject(new Error(`HTTP ${response.statusCode} on ${targetPath}`));
                        return;
                    }

                    try {
                        resolve(body ? JSON.parse(body) : {});
                    } catch (error) {
                        reject(error);
                    }
                });
            }
        );

        request.on('timeout', () => {
            request.destroy(new Error(`Timed out requesting ${targetPath}`));
        });
        request.on('error', reject);
    });
}

async function waitForBackend(remainingAttempts = 40) {
    for (let attempt = 0; attempt < remainingAttempts; attempt += 1) {
        try {
            await requestJson('/api/settings', 1000);
            return;
        } catch (_) {
            await new Promise(resolve => setTimeout(resolve, 350));
        }
    }

    throw new Error('Backend started but the UI endpoint did not become ready in time.');
}

async function startServices() {
    const frontendDist = getResourcePath('frontend_dist');
    const { startServer } = requireResourceModule('backend', 'server.js');
    const { startMcpServer } = requireResourceModule('backend', 'mcp', 'server.js');

    apiServer = await startServer({
        host: APP_HOST,
        port: APP_PORT,
        frontendDist,
        allowedOrigins: 'http://127.0.0.1:3001,http://localhost:3001,http://127.0.0.1:4479,http://localhost:4479'
    });

    mcpServer = await startMcpServer({
        host: APP_HOST,
        port: MCP_PORT,
        apiBase: `http://${APP_HOST}:${APP_PORT}/api`
    });

    await waitForBackend();
}

function closeServer(server) {
    return new Promise(resolve => {
        if (!server) {
            resolve();
            return;
        }
        server.close(() => resolve());
    });
}

async function stopServices() {
    await closeServer(mcpServer);
    await closeServer(apiServer);
    mcpServer = null;
    apiServer = null;
}

function createMainWindow() {
    const icon = resolveWindowIcon();

    mainWindow = new BrowserWindow({
        width: 1280,
        height: 840,
        minWidth: 1100,
        minHeight: 720,
        show: false,
        autoHideMenuBar: true,
        icon,
        title: 'MoreChrome',
        webPreferences: {
            contextIsolation: true,
            nodeIntegration: false
        }
    });

    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
    });

    mainWindow.on('closed', () => {
        mainWindow = null;
    });

    mainWindow.on('close', createCloseToTrayHandler({
        isQuitAllowed: () => quittingApproved,
        hideWindow: () => mainWindow?.hide()
    }));

    mainWindow.loadURL(`http://${APP_HOST}:${APP_PORT}`);
}

function createTray() {
    if (tray) {
        return;
    }

    const icon = resolveWindowIcon();
    if (!icon) {
        return;
    }

    tray = new Tray(icon);
    tray.setToolTip('MoreChrome');
    tray.setContextMenu(Menu.buildFromTemplate(createTrayMenuTemplate({
        showWindow: showMainWindow,
        quitApp: () => app.quit()
    })));
    tray.on('click', showMainWindow);
}

async function verifyQuitAllowed() {
    if (!apiServer) {
        return { allow: true };
    }

    try {
        const profiles = await requestJson('/api/profiles', 2000);
        const runningProfiles = Array.isArray(profiles)
            ? profiles.filter(profile => String(profile.status || '').toLowerCase() !== 'stopped').map(profile => profile.name)
            : [];

        if (runningProfiles.length > 0) {
            return { allow: false, reason: `The following profiles are still running: ${runningProfiles.join(', ')}` };
        }

        return { allow: true };
    } catch (error) {
        return { allow: false, reason: `Profile status could not be verified: ${error.message}` };
    }
}

async function bootstrap() {
    await app.whenReady();
    app.setAppUserModelId('com.morechrome.desktop');

    await startServices();
    createMainWindow();
    createTray();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createMainWindow();
            return;
        }
        mainWindow?.show();
        mainWindow?.focus();
    });
}

const singleInstanceLock = app.requestSingleInstanceLock();
if (!singleInstanceLock) {
    app.quit();
} else {
    app.on('second-instance', () => {
        showMainWindow();
    });

    app.on('before-quit', event => {
        if (quittingApproved || quitting) {
            return;
        }

        event.preventDefault();
        quitting = true;

        verifyQuitAllowed()
            .then(async result => {
                if (!result.allow) {
                    dialog.showMessageBoxSync({
                        type: 'warning',
                        title: 'Unable to quit MoreChrome',
                        message: result.reason
                    });
                    quitting = false;
                    return;
                }

                quittingApproved = true;
                await stopServices();
                app.quit();
            })
            .catch(async error => {
                dialog.showErrorBox('Unable to quit MoreChrome', error.message || String(error));
                quitting = false;
            });
    });

    app.on('window-all-closed', () => {
        if (quittingApproved) {
            app.quit();
        }
    });

    bootstrap().catch(async error => {
        try {
            await stopServices();
        } catch (_) {}

        dialog.showErrorBox(
            'MoreChrome failed to start',
            `${error.message || String(error)}\n\nPlease ensure bundled resources are complete.`
        );
        app.exit(1);
    });
}
