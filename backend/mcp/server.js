const express = require('express');
const puppeteer = require('puppeteer');

const DEFAULT_HOST = process.env.MORECHROME_MCP_HOST || '127.0.0.1';
const DEFAULT_PORT = parseInt(process.env.MORECHROME_MCP_PORT || '39200', 10);
const DEFAULT_API_BASE = process.env.MORECHROME_API_BASE || 'http://127.0.0.1:3001/api';
const DEFAULT_TIMEOUT_MS = parseInt(process.env.MORECHROME_MCP_TASK_TIMEOUT_MS || '120000', 10);

function ok(id, result) {
    return { jsonrpc: '2.0', id, result };
}

function fail(id, code, message, data) {
    return { jsonrpc: '2.0', id, error: { code, message, data } };
}

function textContent(payload) {
    return {
        content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }]
    };
}

function withTimeout(promise, timeoutMs, label) {
    let timer = null;
    const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`${label} timed out after ${timeoutMs}ms`)), timeoutMs);
    });
    return Promise.race([promise, timeoutPromise]).finally(() => {
        if (timer) clearTimeout(timer);
    });
}

function createApp(options = {}) {
    const apiBase = options.apiBase || DEFAULT_API_BASE;
    const app = express();
    app.use(express.json({ limit: '1mb' }));

    async function callApi(apiPath, requestOptions = {}) {
        const response = await fetch(`${apiBase}${apiPath}`, {
            headers: { 'content-type': 'application/json' },
            ...requestOptions
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(payload.error || `API ${response.status} on ${apiPath}`);
        }
        return payload;
    }

    const toolHandlers = {
        async list_profiles(args = {}) {
            const all = await callApi('/profiles');
            const onlyStopped = Boolean(args.onlyStopped);
            const profiles = onlyStopped ? all.filter(p => p.status !== 'running') : all;
            return textContent({ count: profiles.length, profiles });
        },

        async launch_profile(args = {}) {
            if (!args.profileId) throw new Error('profileId is required');
            const data = await callApi(`/profiles/${args.profileId}/launch`, { method: 'POST' });
            return textContent(data);
        },

        async run_task_via_cdp(args = {}) {
            const { profileId, wsEndpoint, taskSpec = {} } = args;
            if (!profileId) throw new Error('profileId is required');
            if (!wsEndpoint) throw new Error('wsEndpoint is required');

            const timeoutMs = Number.isInteger(taskSpec.timeoutMs) ? taskSpec.timeoutMs : DEFAULT_TIMEOUT_MS;
            const startedAt = Date.now();

            let browser;
            try {
                browser = await withTimeout(
                    puppeteer.connect({ browserWSEndpoint: wsEndpoint }),
                    timeoutMs,
                    'puppeteer.connect'
                );

                const pages = await browser.pages();
                const page = pages[0] || await browser.newPage();

                if (taskSpec.startUrl) {
                    await withTimeout(
                        page.goto(taskSpec.startUrl, { waitUntil: 'domcontentloaded' }),
                        timeoutMs,
                        'page.goto'
                    );
                }

                if (taskSpec.script && typeof taskSpec.script === 'string') {
                    await withTimeout(
                        page.evaluate(scriptSource => {
                            // eslint-disable-next-line no-eval
                            return eval(scriptSource);
                        }, taskSpec.script),
                        timeoutMs,
                        'page.evaluate(script)'
                    );
                }

                const title = await withTimeout(page.title(), timeoutMs, 'page.title');
                return textContent({
                    ok: true,
                    profileId,
                    taskName: taskSpec.taskName || 'unnamed-task',
                    title,
                    durationMs: Date.now() - startedAt
                });
            } catch (error) {
                return textContent({
                    ok: false,
                    profileId,
                    taskName: taskSpec.taskName || 'unnamed-task',
                    error: error.message || String(error),
                    durationMs: Date.now() - startedAt
                });
            } finally {
                try {
                    await browser?.disconnect();
                } catch (_) {}
            }
        },

        async close_profile(args = {}) {
            if (!args.profileId) throw new Error('profileId is required');
            const data = await callApi(`/profiles/${args.profileId}/close`, { method: 'POST' });
            return textContent(data);
        }
    };

    const toolsListResult = {
        tools: [
            {
                name: 'list_profiles',
                description: 'Get all available profiles and runtime status',
                inputSchema: {
                    type: 'object',
                    properties: {
                        onlyStopped: { type: 'boolean', default: false }
                    },
                    additionalProperties: false
                }
            },
            {
                name: 'launch_profile',
                description: 'Launch a profile browser and return CDP endpoint',
                inputSchema: {
                    type: 'object',
                    properties: {
                        profileId: { type: 'string' }
                    },
                    required: ['profileId'],
                    additionalProperties: false
                }
            },
            {
                name: 'run_task_via_cdp',
                description: 'Connect wsEndpoint via CDP and run one automation task',
                inputSchema: {
                    type: 'object',
                    properties: {
                        profileId: { type: 'string' },
                        wsEndpoint: { type: 'string' },
                        taskSpec: {
                            type: 'object',
                            properties: {
                                taskName: { type: 'string' },
                                startUrl: { type: 'string' },
                                timeoutMs: { type: 'integer', default: 120000 },
                                script: { type: 'string' }
                            },
                            required: ['taskName'],
                            additionalProperties: true
                        }
                    },
                    required: ['profileId', 'wsEndpoint', 'taskSpec'],
                    additionalProperties: false
                }
            },
            {
                name: 'close_profile',
                description: 'Close a launched profile browser',
                inputSchema: {
                    type: 'object',
                    properties: {
                        profileId: { type: 'string' }
                    },
                    required: ['profileId'],
                    additionalProperties: false
                }
            }
        ]
    };

    app.get('/health', (req, res) => {
        res.json({ ok: true, service: 'morechrome-mcp', apiBase });
    });

    app.post('/mcp', async (req, res) => {
        const body = req.body || {};
        const { jsonrpc, id, method, params = {} } = body;

        if (jsonrpc !== '2.0' || typeof method !== 'string') {
            res.status(400).json(fail(id ?? null, -32600, 'Invalid Request'));
            return;
        }

        try {
            if (method === 'initialize') {
                res.json(ok(id, {
                    protocolVersion: '2024-11-05',
                    serverInfo: { name: 'morechrome-mcp', version: '0.1.0' },
                    capabilities: { tools: {} }
                }));
                return;
            }

            if (method === 'notifications/initialized') {
                res.status(202).end();
                return;
            }

            if (method === 'tools/list') {
                res.json(ok(id, toolsListResult));
                return;
            }

            if (method === 'tools/call') {
                const { name, arguments: args } = params;
                if (!name || typeof name !== 'string') {
                    res.status(400).json(fail(id, -32602, 'Invalid params: name is required'));
                    return;
                }

                const handler = toolHandlers[name];
                if (!handler) {
                    res.status(404).json(fail(id, -32601, `Unknown tool: ${name}`));
                    return;
                }

                const result = await handler(args || {});
                res.json(ok(id, result));
                return;
            }

            res.status(404).json(fail(id, -32601, `Method not found: ${method}`));
        } catch (error) {
            res.status(500).json(fail(id ?? null, -32000, error.message || String(error)));
        }
    });

    return app;
}

function startMcpServer(options = {}) {
    const host = options.host || DEFAULT_HOST;
    const port = parseInt(options.port ?? DEFAULT_PORT, 10);
    const app = createApp(options);

    return new Promise((resolve, reject) => {
        const server = app.listen(port, host, () => {
            console.log(`[mcp] MoreChrome MCP service listening on http://${host}:${port}/mcp`);
            resolve(server);
        });

        server.on('error', reject);
    });
}

if (require.main === module) {
    startMcpServer().catch(error => {
        console.error(error);
        process.exit(1);
    });
}

module.exports = {
    createApp,
    startMcpServer
};
