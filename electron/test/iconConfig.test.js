const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const projectRoot = path.resolve(__dirname, '..', '..');

test('Windows build uses the bundled application ico', () => {
    const packageJson = JSON.parse(fs.readFileSync(path.join(projectRoot, 'package.json'), 'utf8'));

    assert.equal(packageJson.build.win.icon, 'windows/assets/MoreChrome.ico');
    assert.equal(
        fs.existsSync(path.join(projectRoot, packageJson.build.win.icon)),
        true
    );
});

test('runtime icon lookup prefers the Windows ico before monochrome fallbacks', () => {
    const { getIconCandidates } = require('../iconResolver.cjs');

    assert.deepEqual(getIconCandidates(), [
        ['windows', 'assets', 'MoreChrome.ico'],
        ['assets', 'MoreChrome.ico'],
        ['assets', 'menubar-logo-monochrome.png'],
        ['macos', 'assets', 'menubar-logo-monochrome.png']
    ]);
});
