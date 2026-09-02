const assert = require('node:assert/strict');
const test = require('node:test');

const {
    createCloseToTrayHandler,
    createTrayMenuTemplate
} = require('../windowTrayController.cjs');

test('window close hides the window when app quit has not been approved', () => {
    let prevented = false;
    let hidden = false;

    const handleClose = createCloseToTrayHandler({
        isQuitAllowed: () => false,
        hideWindow: () => {
            hidden = true;
        }
    });

    handleClose({
        preventDefault: () => {
            prevented = true;
        }
    });

    assert.equal(prevented, true);
    assert.equal(hidden, true);
});

test('window close is allowed after app quit has been approved', () => {
    let prevented = false;
    let hidden = false;

    const handleClose = createCloseToTrayHandler({
        isQuitAllowed: () => true,
        hideWindow: () => {
            hidden = true;
        }
    });

    handleClose({
        preventDefault: () => {
            prevented = true;
        }
    });

    assert.equal(prevented, false);
    assert.equal(hidden, false);
});

test('tray menu exposes show and quit actions', () => {
    let shown = false;
    let quit = false;

    const menu = createTrayMenuTemplate({
        showWindow: () => {
            shown = true;
        },
        quitApp: () => {
            quit = true;
        }
    });

    assert.equal(menu[0].label, '显示 MoreChrome');
    assert.equal(menu[2].label, '退出');

    menu[0].click();
    menu[2].click();

    assert.equal(shown, true);
    assert.equal(quit, true);
});
