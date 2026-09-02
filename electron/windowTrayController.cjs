function createCloseToTrayHandler({ isQuitAllowed, hideWindow }) {
    return event => {
        if (isQuitAllowed()) {
            return;
        }

        event.preventDefault();
        hideWindow();
    };
}

function createTrayMenuTemplate({ showWindow, quitApp }) {
    return [
        {
            label: '显示 MoreChrome',
            click: showWindow
        },
        { type: 'separator' },
        {
            label: '退出',
            click: quitApp
        }
    ];
}

module.exports = {
    createCloseToTrayHandler,
    createTrayMenuTemplate
};
