const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const launcherPath = path.resolve(__dirname, '../MoreChromeLauncher/main.swift');
const source = fs.readFileSync(launcherPath, 'utf8');

test('native launcher wires WKUIDelegate for JavaScript dialogs', () => {
  assert.match(source, /final class AppDelegate:[^{]*WKUIDelegate/);
  assert.match(source, /webView\.uiDelegate\s*=\s*self/);
  assert.match(source, /runJavaScriptAlertPanelWithMessage/);
  assert.match(source, /runJavaScriptConfirmPanelWithMessage/);
  assert.match(source, /runJavaScriptTextInputPanelWithPrompt/);
});
