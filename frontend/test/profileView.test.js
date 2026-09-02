import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  PROFILE_VIEW_ALL,
  PROFILE_VIEW_RUNNING,
  getBatchCloseButtonState,
  getSelectableRunningProfileIds,
  getVisibleProfiles
} from '../src/profileView.js';

const profiles = [
  { id: 'one', name: 'One', status: 'running' },
  { id: 'two', name: 'Two', status: 'stopped' },
  { id: 'three', name: 'Three', status: 'running' }
];

test('all profile view returns every profile in original order', () => {
  assert.deepEqual(getVisibleProfiles(profiles, PROFILE_VIEW_ALL), profiles);
});

test('running profile view returns only running profiles in original order', () => {
  assert.deepEqual(getVisibleProfiles(profiles, PROFILE_VIEW_RUNNING), [
    profiles[0],
    profiles[2]
  ]);
});

test('selectable running ids include only visible running profile ids', () => {
  assert.deepEqual(getSelectableRunningProfileIds(profiles), ['one', 'three']);
});

test('batch close button is disabled until profiles are selected', () => {
  assert.deepEqual(getBatchCloseButtonState(0, false), {
    disabled: true,
    label: '结束选中环境'
  });
});

test('batch close button is enabled with a selected count and disabled while closing', () => {
  assert.deepEqual(getBatchCloseButtonState(2, false), {
    disabled: false,
    label: '结束选中环境'
  });
  assert.deepEqual(getBatchCloseButtonState(2, true), {
    disabled: true,
    label: '正在结束...'
  });
});

test('profile list keeps action controls stable when notes are long', () => {
  const appSource = readFileSync(new URL('../src/App.jsx', import.meta.url), 'utf8');

  assert.match(appSource, /<table className="[^"]*\btable-fixed\b/);
  assert.match(appSource, /<td className="[^"]*\bbreak-words\b[^"]*\bwhitespace-normal\b[^"]*\bmin-w-0\b/);
  assert.match(appSource, /<td className="[^"]*w-\[11rem\][^"]*\bwhitespace-nowrap\b/);
});
