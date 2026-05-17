const express = require('express');
const cors = require('cors');
const path = require('path');
const {
    getProfilesWithResolvedProxy,
    getProfileWithResolvedProxy,
    createProfile,
    updateProfile,
    deleteProfile,
    getProxiesWithUsage,
    createProxy,
    updateProxy,
    deleteProxy,
    getSettings,
    saveSettings
} = require('./src/profileManager');
const { launchBrowser, closeBrowser, getBrowserStatus } = require('./src/browserLauncher');
const { closeProfilesByIds } = require('./src/batchClose');

const DEFAULT_PORT = parseInt(process.env.PORT || '3001', 10);
const DEFAULT_HOST = process.env.MORECHROME_HOST || '127.0.0.1';

function getAllowedOrigins(override) {
    const source = override ||
        process.env.MORECHROME_ALLOWED_ORIGINS ||
        'http://localhost:4479,http://127.0.0.1:4479,http://localhost:3001,http://127.0.0.1:3001';

    return source
        .split(',')
        .map(item => item.trim())
        .filter(Boolean);
}

function createHttpError(statusCode, message) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

function createApp(options = {}) {
    const FRONTEND_DIST = options.frontendDist ?? process.env.MORECHROME_FRONTEND_DIST ?? null;
    const allowedOrigins = getAllowedOrigins(options.allowedOrigins);
    const app = express();

    app.use(cors({
        origin(origin, callback) {
            if (!origin) {
                callback(null, true);
                return;
            }
            if (allowedOrigins.includes(origin)) {
                callback(null, true);
                return;
            }
            callback(new Error('Not allowed by CORS'));
        }
    }));
    app.use(express.json());

    app.use((err, req, res, next) => {
        if (err && err.message === 'Not allowed by CORS') {
            res.status(403).json({ error: 'CORS origin denied' });
            return;
        }
        next(err);
    });

    const ALLOWED_PROFILE_FIELDS = ['name', 'notes', 'proxyId', 'userAgent', 'timezone', 'language'];
    const ALLOWED_PROXY_FIELDS = ['name', 'type', 'host', 'port', 'username', 'password'];
    const ALLOWED_PROXY_TYPES = ['http', 'socks5'];
    const PROFILE_ID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    function sanitizeProxyConfig(proxy) {
        if (!proxy || typeof proxy !== 'object') return null;
        if (!proxy.host) return null;
        const host = String(proxy.host).replace(/[^a-zA-Z0-9.\-:]/g, '');
        if (!host) return null;
        return {
            name: proxy.name ? String(proxy.name).slice(0, 100).trim() : '',
            type: ALLOWED_PROXY_TYPES.includes(proxy.type) ? proxy.type : 'http',
            host,
            port: parseInt(proxy.port, 10) || 8080,
            username: proxy.username ? String(proxy.username).replace(/[^a-zA-Z0-9_\-@.]/g, '') : '',
            password: proxy.password ? String(proxy.password) : ''
        };
    }

    function sanitizeProfileData(data) {
        if (!data || typeof data !== 'object') return {};
        const sanitized = {};
        for (const key of ALLOWED_PROFILE_FIELDS) {
            if (data[key] !== undefined) {
                sanitized[key] = data[key];
            }
        }
        if (sanitized.name !== undefined) sanitized.name = String(sanitized.name).slice(0, 100);
        if (sanitized.notes !== undefined) sanitized.notes = String(sanitized.notes).slice(0, 500);
        if (sanitized.userAgent !== undefined) sanitized.userAgent = String(sanitized.userAgent).slice(0, 300);
        if (sanitized.timezone !== undefined) sanitized.timezone = String(sanitized.timezone).replace(/[^a-zA-Z0-9_\/\-+]/g, '').slice(0, 50);
        if (sanitized.language !== undefined) sanitized.language = String(sanitized.language).replace(/[^a-zA-Z0-9\-]/g, '').slice(0, 10);
        if (sanitized.proxyId !== undefined) {
            if (sanitized.proxyId === null || sanitized.proxyId === '') {
                sanitized.proxyId = null;
            } else if (!PROFILE_ID_REGEX.test(String(sanitized.proxyId))) {
                throw createHttpError(400, 'Invalid proxy id format');
            } else {
                sanitized.proxyId = String(sanitized.proxyId);
            }
        }
        return sanitized;
    }

    function sanitizeProxyData(data) {
        if (!data || typeof data !== 'object') return {};
        const candidate = {};
        for (const key of ALLOWED_PROXY_FIELDS) {
            if (data[key] !== undefined) {
                candidate[key] = data[key];
            }
        }

        const sanitized = sanitizeProxyConfig(candidate);
        if (!sanitized) {
            throw createHttpError(400, 'Invalid proxy configuration');
        }

        return sanitized;
    }

    function validateProfileIdParam(req, res, next) {
        const { id } = req.params;
        if (!PROFILE_ID_REGEX.test(id)) {
            res.status(400).json({ error: 'Invalid profile id format' });
            return;
        }
        next();
    }

    function validateProxyIdParam(req, res, next) {
        const { id } = req.params;
        if (!PROFILE_ID_REGEX.test(id)) {
            res.status(400).json({ error: 'Invalid proxy id format' });
            return;
        }
        next();
    }

    app.get('/api/settings', async (req, res) => {
        try {
            const settings = await getSettings();
            res.json(settings);
        } catch (e) {
            res.status(500).json({ error: e.message });
        }
    });

    app.post('/api/settings', async (req, res) => {
        try {
            const data = req.body || {};
            const sanitizedSettings = {
                globalProxyBypass: data.globalProxyBypass ? String(data.globalProxyBypass).slice(0, 5000) : ''
            };
            await saveSettings(sanitizedSettings);
            res.json(sanitizedSettings);
        } catch (e) {
            res.status(500).json({ error: e.message });
        }
    });

    app.get('/api/profiles', async (req, res) => {
        try {
            const profiles = await getProfilesWithResolvedProxy();
            const profilesWithStatus = profiles.map(p => {
                const browserStatus = getBrowserStatus(p.id);
                return {
                    ...p,
                    status: browserStatus.running ? 'running' : 'stopped',
                    wsEndpoint: browserStatus.wsEndpoint || null,
                    debugPort: browserStatus.debugPort || null
                };
            });
            res.json(profilesWithStatus);
        } catch (e) {
            res.status(500).json({ error: e.message });
        }
    });

    app.post('/api/profiles', async (req, res) => {
        try {
            const data = sanitizeProfileData(req.body);
            const profile = await createProfile(data);
            res.json(profile);
        } catch (e) {
            res.status(e.statusCode || 500).json({ error: e.message });
        }
    });

    app.put('/api/profiles/:id', validateProfileIdParam, async (req, res) => {
        try {
            const data = sanitizeProfileData(req.body);
            const profile = await updateProfile(req.params.id, data);
            res.json(profile);
        } catch (e) {
            res.status(e.statusCode || 500).json({ error: e.message });
        }
    });

    app.delete('/api/profiles/:id', validateProfileIdParam, async (req, res) => {
        try {
            await closeBrowser(req.params.id);
            await deleteProfile(req.params.id);
            res.json({ success: true });
        } catch (e) {
            res.status(500).json({ error: e.message });
        }
    });

    app.get('/api/proxies', async (req, res) => {
        try {
            const proxies = await getProxiesWithUsage();
            res.json(proxies);
        } catch (e) {
            res.status(e.statusCode || 500).json({ error: e.message });
        }
    });

    app.post('/api/proxies', async (req, res) => {
        try {
            const data = sanitizeProxyData(req.body);
            const proxy = await createProxy(data);
            res.json(proxy);
        } catch (e) {
            res.status(e.statusCode || 500).json({ error: e.message });
        }
    });

    app.put('/api/proxies/:id', validateProxyIdParam, async (req, res) => {
        try {
            const data = sanitizeProxyData(req.body);
            const proxy = await updateProxy(req.params.id, data);
            res.json(proxy);
        } catch (e) {
            res.status(e.statusCode || 500).json({ error: e.message });
        }
    });

    app.delete('/api/proxies/:id', validateProxyIdParam, async (req, res) => {
        try {
            await deleteProxy(req.params.id);
            res.json({ success: true });
        } catch (e) {
            res.status(e.statusCode || 500).json({ error: e.message });
        }
    });

    app.post('/api/profiles/:id/launch', validateProfileIdParam, async (req, res) => {
        try {
            const profile = await getProfileWithResolvedProxy(req.params.id);
            if (!profile) return res.status(404).json({ error: 'Profile not found' });

            if (getBrowserStatus(profile.id).running) {
                return res.status(400).json({ error: 'Browser is already running' });
            }

            await launchBrowser(profile);
            const browserStatus = getBrowserStatus(profile.id);
            res.json({ success: true, status: 'running', wsEndpoint: browserStatus.wsEndpoint, debugPort: browserStatus.debugPort });
        } catch (e) {
            res.status(500).json({ error: e.message });
        }
    });

    app.post('/api/profiles/:id/close', validateProfileIdParam, async (req, res) => {
        try {
            await closeBrowser(req.params.id);
            res.json({ success: true, status: 'stopped' });
        } catch (e) {
            res.status(500).json({ error: e.message });
        }
    });

    app.post('/api/profiles/batch-close', async (req, res) => {
        try {
            const result = await closeProfilesByIds(req.body?.ids, closeBrowser);
            res.json(result);
        } catch (e) {
            res.status(e.statusCode || 500).json({ error: e.message });
        }
    });

    if (FRONTEND_DIST) {
        app.use(express.static(FRONTEND_DIST));
        app.get(/^\/(?!api).*/, (req, res) => {
            res.sendFile(path.join(FRONTEND_DIST, 'index.html'));
        });
    }

    return app;
}

function startServer(options = {}) {
    const port = parseInt(options.port ?? DEFAULT_PORT, 10);
    const host = options.host ?? DEFAULT_HOST;
    const frontendDist = options.frontendDist ?? process.env.MORECHROME_FRONTEND_DIST ?? null;
    const allowedOrigins = options.allowedOrigins;
    const app = createApp({ frontendDist, allowedOrigins });

    return new Promise((resolve, reject) => {
        const server = app.listen(port, host, () => {
            if (frontendDist) {
                console.log(`Backend + Frontend running on http://${host}:${port}`);
            } else {
                console.log(`Backend Server running securely on http://${host}:${port} (Local access only)`);
            }
            resolve(server);
        });

        server.on('error', reject);
    });
}

if (require.main === module) {
    startServer().catch(error => {
        console.error(error);
        process.exit(1);
    });
}

module.exports = {
    createApp,
    startServer
};
