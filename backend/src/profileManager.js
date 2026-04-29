const fs = require('fs/promises');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const os = require('os');
const { config } = require('./appConfig');

const rawDataDir = config.profileDataDir || '~/morechrome';
const DATA_DIR = rawDataDir.startsWith('~/')
    ? path.join(os.homedir(), rawDataDir.slice(2))
    : path.resolve(rawDataDir);
const PROFILES_FILE = path.join(DATA_DIR, 'profiles.json');
const PROXIES_FILE = path.join(DATA_DIR, 'proxies.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const UPDATABLE_PROFILE_FIELDS = new Set(['name', 'notes', 'proxyId', 'userAgent', 'timezone', 'language']);
const UPDATABLE_PROXY_FIELDS = new Set(['name', 'type', 'host', 'port', 'username', 'password']);

let dataWriteQueue = Promise.resolve();
let settingsWriteQueue = Promise.resolve();
let dataStoreInitialized = false;

function withQueueLock(queueName, fn) {
    const currentQueue = queueName === 'data' ? dataWriteQueue : settingsWriteQueue;
    const nextRun = currentQueue.then(fn, fn);
    const settled = nextRun.then(() => undefined, () => undefined);

    if (queueName === 'data') {
        dataWriteQueue = settled;
    } else {
        settingsWriteQueue = settled;
    }

    return nextRun;
}

function createDataError(message, statusCode = 400) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

async function atomicWriteJson(filePath, value) {
    const tempFile = `${filePath}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tempFile, JSON.stringify(value, null, 2));
    await fs.rename(tempFile, filePath);
}

async function readJsonFile(filePath, fallbackValue) {
    try {
        const data = await fs.readFile(filePath, 'utf8');
        return JSON.parse(data);
    } catch {
        return fallbackValue;
    }
}

async function ensureDataDirUnlocked() {
    try {
        await fs.mkdir(DATA_DIR, { recursive: true });
        const defaults = [
            [PROFILES_FILE, []],
            [PROXIES_FILE, []],
            [SETTINGS_FILE, {}]
        ];

        for (const [filePath, defaultValue] of defaults) {
            try {
                await fs.access(filePath);
            } catch {
                await fs.writeFile(filePath, JSON.stringify(defaultValue, null, 2));
            }
        }
    } catch (e) {
        console.error('Error creating data directory:', e);
    }
}

function normalizeProxyConfig(proxy) {
    if (!proxy || typeof proxy !== 'object' || !proxy.host) return null;

    return {
        type: proxy.type || 'http',
        host: String(proxy.host),
        port: parseInt(proxy.port, 10) || 8080,
        username: proxy.username ? String(proxy.username) : '',
        password: proxy.password ? String(proxy.password) : ''
    };
}

function buildProxySignature(proxy) {
    const normalized = normalizeProxyConfig(proxy);
    if (!normalized) return '';
    return JSON.stringify(normalized);
}

function buildDefaultProxyName(proxy) {
    const normalized = normalizeProxyConfig(proxy);
    if (!normalized) return 'Unnamed Proxy';
    return `${normalized.host}:${normalized.port}`;
}

function normalizeStoredProxy(proxy) {
    const normalized = normalizeProxyConfig(proxy);
    if (!normalized) return null;

    return {
        id: proxy.id || uuidv4(),
        name: String(proxy.name || buildDefaultProxyName(normalized)).slice(0, 100),
        type: normalized.type,
        host: normalized.host,
        port: normalized.port,
        username: normalized.username,
        password: normalized.password,
        createdAt: Number.isFinite(proxy.createdAt) ? proxy.createdAt : Date.now()
    };
}

function buildProxyIndex(proxies) {
    return new Map(proxies.map(proxy => [proxy.id, proxy]));
}

function buildProxyUsageMap(profiles) {
    const usage = new Map();

    for (const profile of profiles) {
        if (!profile.proxyId) continue;
        usage.set(profile.proxyId, (usage.get(profile.proxyId) || 0) + 1);
    }

    return usage;
}

function hydrateProfile(profile, proxyIndex) {
    const proxy = profile.proxyId ? proxyIndex.get(profile.proxyId) || null : null;
    return {
        ...profile,
        proxy: proxy ? { ...proxy } : null
    };
}

function hydrateProfiles(profiles, proxies) {
    const proxyIndex = buildProxyIndex(proxies);
    return profiles.map(profile => hydrateProfile(profile, proxyIndex));
}

async function readProfilesUnlocked() {
    return readJsonFile(PROFILES_FILE, []);
}

async function readProxiesUnlocked() {
    return readJsonFile(PROXIES_FILE, []);
}

async function migrateLegacyProxyStorageUnlocked() {
    const existingProfiles = await readProfilesUnlocked();
    const existingProxies = await readProxiesUnlocked();

    let proxiesChanged = false;
    const normalizedProxies = [];
    const proxyBySignature = new Map();

    for (const proxy of existingProxies) {
        const normalized = normalizeStoredProxy(proxy);
        if (!normalized) {
            proxiesChanged = true;
            continue;
        }

        if (
            normalized.id !== proxy.id ||
            normalized.name !== proxy.name ||
            normalized.type !== proxy.type ||
            normalized.host !== proxy.host ||
            normalized.port !== proxy.port ||
            normalized.username !== proxy.username ||
            normalized.password !== proxy.password ||
            normalized.createdAt !== proxy.createdAt
        ) {
            proxiesChanged = true;
        }

        normalizedProxies.push(normalized);
        proxyBySignature.set(buildProxySignature(normalized), normalized);
    }

    let profilesChanged = false;
    const migratedProfiles = existingProfiles.map(profile => {
        const nextProfile = { ...profile };

        if (nextProfile.proxy && nextProfile.proxy.host) {
            const signature = buildProxySignature(nextProfile.proxy);
            let proxyRecord = proxyBySignature.get(signature);

            if (!proxyRecord) {
                proxyRecord = normalizeStoredProxy({
                    ...nextProfile.proxy,
                    name: nextProfile.proxy.name || buildDefaultProxyName(nextProfile.proxy),
                    createdAt: nextProfile.createdAt
                });

                if (proxyRecord) {
                    normalizedProxies.push(proxyRecord);
                    proxyBySignature.set(signature, proxyRecord);
                    proxiesChanged = true;
                }
            }

            nextProfile.proxyId = proxyRecord ? proxyRecord.id : null;
            delete nextProfile.proxy;
            profilesChanged = true;
            return nextProfile;
        }

        if (nextProfile.proxyId === undefined) {
            nextProfile.proxyId = null;
            profilesChanged = true;
        }

        if ('proxy' in nextProfile) {
            delete nextProfile.proxy;
            profilesChanged = true;
        }

        return nextProfile;
    });

    if (proxiesChanged) {
        await atomicWriteJson(PROXIES_FILE, normalizedProxies);
    }

    if (profilesChanged) {
        await atomicWriteJson(PROFILES_FILE, migratedProfiles);
    }
}

async function ensureDataStoreUnlocked() {
    await ensureDataDirUnlocked();

    if (!dataStoreInitialized) {
        await migrateLegacyProxyStorageUnlocked();
        dataStoreInitialized = true;
    }
}

async function getSettings() {
    await ensureDataDirUnlocked();
    return readJsonFile(SETTINGS_FILE, {});
}

async function saveSettings(settings) {
    return withQueueLock('settings', async () => {
        await ensureDataDirUnlocked();
        await atomicWriteJson(SETTINGS_FILE, settings);
    });
}

async function getProfiles() {
    return withQueueLock('data', async () => {
        await ensureDataStoreUnlocked();
        return readProfilesUnlocked();
    });
}

async function getProfilesWithResolvedProxy() {
    return withQueueLock('data', async () => {
        await ensureDataStoreUnlocked();
        const profiles = await readProfilesUnlocked();
        const proxies = await readProxiesUnlocked();
        return hydrateProfiles(profiles, proxies);
    });
}

async function getProfileWithResolvedProxy(id) {
    return withQueueLock('data', async () => {
        await ensureDataStoreUnlocked();
        const profiles = await readProfilesUnlocked();
        const proxies = await readProxiesUnlocked();
        const profile = profiles.find(item => item.id === id);
        return profile ? hydrateProfile(profile, buildProxyIndex(proxies)) : null;
    });
}

async function getProxies() {
    return withQueueLock('data', async () => {
        await ensureDataStoreUnlocked();
        return readProxiesUnlocked();
    });
}

async function getProxiesWithUsage() {
    return withQueueLock('data', async () => {
        await ensureDataStoreUnlocked();
        const profiles = await readProfilesUnlocked();
        const proxies = await readProxiesUnlocked();
        const usageMap = buildProxyUsageMap(profiles);

        return proxies.map(proxy => ({
            ...proxy,
            usageCount: usageMap.get(proxy.id) || 0
        }));
    });
}

async function createProfile(data) {
    return withQueueLock('data', async () => {
        await ensureDataStoreUnlocked();
        const profiles = await readProfilesUnlocked();
        const proxies = await readProxiesUnlocked();
        const proxyId = data.proxyId ?? null;

        if (proxyId && !proxies.some(proxy => proxy.id === proxyId)) {
            throw createDataError('Selected proxy not found', 400);
        }

        const newId = uuidv4();
        const newProfile = {
            id: newId,
            name: data.name || 'New Profile',
            notes: data.notes || '',
            proxyId,
            userAgent: data.userAgent || '',
            timezone: data.timezone || 'Asia/Tokyo',
            language: data.language || 'en-US',
            createdAt: Date.now(),
            userDataDir: path.join(DATA_DIR, 'profiles', `profile_${newId}`)
        };

        await fs.mkdir(newProfile.userDataDir, { recursive: true });

        profiles.push(newProfile);
        await atomicWriteJson(PROFILES_FILE, profiles);
        return hydrateProfile(newProfile, buildProxyIndex(proxies));
    });
}

async function updateProfile(id, data) {
    return withQueueLock('data', async () => {
        await ensureDataStoreUnlocked();
        const profiles = await readProfilesUnlocked();
        const proxies = await readProxiesUnlocked();
        const index = profiles.findIndex(profile => profile.id === id);

        if (index === -1) {
            throw createDataError('Profile not found', 404);
        }

        const safeUpdates = {};
        if (data && typeof data === 'object') {
            for (const key of Object.keys(data)) {
                if (UPDATABLE_PROFILE_FIELDS.has(key)) {
                    safeUpdates[key] = data[key];
                }
            }
        }

        if (Object.prototype.hasOwnProperty.call(safeUpdates, 'proxyId')) {
            const nextProxyId = safeUpdates.proxyId ?? null;
            if (nextProxyId && !proxies.some(proxy => proxy.id === nextProxyId)) {
                throw createDataError('Selected proxy not found', 400);
            }
            safeUpdates.proxyId = nextProxyId;
        }

        const updatedProfile = {
            ...profiles[index],
            ...safeUpdates,
            id
        };
        delete updatedProfile.proxy;

        profiles[index] = updatedProfile;
        await atomicWriteJson(PROFILES_FILE, profiles);
        return hydrateProfile(updatedProfile, buildProxyIndex(proxies));
    });
}

async function deleteProfile(id) {
    return withQueueLock('data', async () => {
        await ensureDataStoreUnlocked();
        const profiles = await readProfilesUnlocked();
        const profile = profiles.find(item => item.id === id);

        if (!profile) return;

        const nextProfiles = profiles.filter(item => item.id !== id);
        await atomicWriteJson(PROFILES_FILE, nextProfiles);

        try {
            if (profile.userDataDir) {
                await fs.rm(profile.userDataDir, { recursive: true, force: true });
            }
        } catch (e) {
            console.error(`Failed to delete user data dir for profile ${id}:`, e);
        }
    });
}

async function createProxy(data) {
    return withQueueLock('data', async () => {
        await ensureDataStoreUnlocked();
        const proxies = await readProxiesUnlocked();
        const newProxy = normalizeStoredProxy({
            ...data,
            id: uuidv4(),
            createdAt: Date.now()
        });

        if (!newProxy) {
            throw createDataError('Invalid proxy configuration', 400);
        }

        proxies.push(newProxy);
        await atomicWriteJson(PROXIES_FILE, proxies);
        return {
            ...newProxy,
            usageCount: 0
        };
    });
}

async function updateProxy(id, data) {
    return withQueueLock('data', async () => {
        await ensureDataStoreUnlocked();
        const profiles = await readProfilesUnlocked();
        const proxies = await readProxiesUnlocked();
        const index = proxies.findIndex(proxy => proxy.id === id);

        if (index === -1) {
            throw createDataError('Proxy not found', 404);
        }

        const safeUpdates = {};
        if (data && typeof data === 'object') {
            for (const key of Object.keys(data)) {
                if (UPDATABLE_PROXY_FIELDS.has(key)) {
                    safeUpdates[key] = data[key];
                }
            }
        }

        const updatedProxy = normalizeStoredProxy({
            ...proxies[index],
            ...safeUpdates,
            id,
            createdAt: proxies[index].createdAt
        });

        if (!updatedProxy) {
            throw createDataError('Invalid proxy configuration', 400);
        }

        proxies[index] = updatedProxy;
        await atomicWriteJson(PROXIES_FILE, proxies);

        return {
            ...updatedProxy,
            usageCount: buildProxyUsageMap(profiles).get(id) || 0
        };
    });
}

async function deleteProxy(id) {
    return withQueueLock('data', async () => {
        await ensureDataStoreUnlocked();
        const profiles = await readProfilesUnlocked();
        const proxies = await readProxiesUnlocked();
        const proxy = proxies.find(item => item.id === id);

        if (!proxy) {
            throw createDataError('Proxy not found', 404);
        }

        const usageCount = profiles.filter(profile => profile.proxyId === id).length;
        if (usageCount > 0) {
            throw createDataError(`Proxy is referenced by ${usageCount} profile(s)`, 409);
        }

        await atomicWriteJson(
            PROXIES_FILE,
            proxies.filter(item => item.id !== id)
        );
    });
}

module.exports = {
    getProfiles,
    getProfilesWithResolvedProxy,
    getProfileWithResolvedProxy,
    createProfile,
    updateProfile,
    deleteProfile,
    getProxies,
    getProxiesWithUsage,
    createProxy,
    updateProxy,
    deleteProxy,
    ensureDataDir: ensureDataDirUnlocked,
    getSettings,
    saveSettings
};
