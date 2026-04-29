const fs = require('fs');
const path = require('path');

const CONFIG_PATH = path.resolve(__dirname, '..', 'config.json');
const LOCAL_CONFIG_PATH = path.resolve(__dirname, '..', 'config.local.json');
const DEFAULT_CONFIG = Object.freeze({
    profileDataDir: '~/morechrome',
    executablePath: ''
});

function readJsonConfig(filePath) {
    try {
        if (!fs.existsSync(filePath)) {
            return {};
        }
        return JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (error) {
        throw new Error(`Failed to read config file ${filePath}: ${error.message}`);
    }
}

const config = {
    ...DEFAULT_CONFIG,
    ...readJsonConfig(CONFIG_PATH),
    ...readJsonConfig(LOCAL_CONFIG_PATH)
};

module.exports = {
    config,
    CONFIG_PATH,
    LOCAL_CONFIG_PATH,
    DEFAULT_CONFIG
};
