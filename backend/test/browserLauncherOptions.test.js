const test = require('node:test');
const assert = require('node:assert/strict');

const {
    buildPuppeteerLaunchOptions,
    EXTENSION_UPDATE_COMPATIBLE_IGNORED_DEFAULT_ARGS
} = require('../src/browserLauncher');

test('launch options keep extensions enabled and allow background update checks', () => {
    const options = buildPuppeteerLaunchOptions({
        executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        args: ['--user-data-dir=/tmp/morechrome-profile'],
        profile: {
            timezone: 'Asia/Shanghai',
            language: 'zh-CN'
        }
    });

    assert.equal(options.enableExtensions, true);
    assert.deepEqual(options.ignoreDefaultArgs, EXTENSION_UPDATE_COMPATIBLE_IGNORED_DEFAULT_ARGS);
    assert.ok(options.ignoreDefaultArgs.includes('--disable-background-networking'));
    assert.ok(options.ignoreDefaultArgs.includes('--disable-extensions'));
    assert.equal(options.env.TZ, 'Asia/Shanghai');
    assert.equal(options.env.LANGUAGE, 'zh-CN');
    assert.equal(options.env.LANG, 'zh_CN.UTF-8');
});
