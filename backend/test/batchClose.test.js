const assert = require('node:assert/strict');
const test = require('node:test');

const { closeProfilesByIds } = require('../src/batchClose');

const VALID_PROFILE_ID_ONE = '11111111-1111-4111-8111-111111111111';
const VALID_PROFILE_ID_TWO = '22222222-2222-4222-8222-222222222222';

test('closes selected profile ids once and preserves input order', async () => {
    const closeCalls = [];

    const result = await closeProfilesByIds(
        [VALID_PROFILE_ID_ONE, VALID_PROFILE_ID_TWO, VALID_PROFILE_ID_ONE],
        async (profileId) => {
            closeCalls.push(profileId);
        }
    );

    assert.deepEqual(closeCalls, [VALID_PROFILE_ID_ONE, VALID_PROFILE_ID_TWO]);
    assert.deepEqual(result, {
        success: true,
        closedIds: [VALID_PROFILE_ID_ONE, VALID_PROFILE_ID_TWO],
        errors: []
    });
});

test('rejects requests without at least one valid id', async () => {
    const closeCalls = [];

    await assert.rejects(
        () => closeProfilesByIds([], async (profileId) => {
            closeCalls.push(profileId);
        }),
        error => error.statusCode === 400 && error.message === 'Profile ids must be a non-empty array'
    );
    assert.deepEqual(closeCalls, []);
});

test('rejects malformed profile ids before closing any browser', async () => {
    const closeCalls = [];

    await assert.rejects(
        () => closeProfilesByIds([VALID_PROFILE_ID_ONE, 'not-a-profile-id'], async (profileId) => {
            closeCalls.push(profileId);
        }),
        error => error.statusCode === 400 && error.message === 'Invalid profile id format'
    );
    assert.deepEqual(closeCalls, []);
});

test('reports per-profile close failures while keeping successful closes', async () => {
    const closeCalls = [];

    const result = await closeProfilesByIds(
        [VALID_PROFILE_ID_ONE, VALID_PROFILE_ID_TWO],
        async (profileId) => {
            closeCalls.push(profileId);
            if (profileId === VALID_PROFILE_ID_TWO) {
                throw new Error('close failed');
            }
        }
    );

    assert.deepEqual(closeCalls, [VALID_PROFILE_ID_ONE, VALID_PROFILE_ID_TWO]);
    assert.deepEqual(result, {
        success: false,
        closedIds: [VALID_PROFILE_ID_ONE],
        errors: [{ id: VALID_PROFILE_ID_TWO, error: 'close failed' }]
    });
});
