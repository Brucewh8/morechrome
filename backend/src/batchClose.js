const PROFILE_ID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createHttpError(statusCode, message) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

function normalizeProfileIds(ids) {
    if (!Array.isArray(ids) || ids.length === 0) {
        throw createHttpError(400, 'Profile ids must be a non-empty array');
    }

    const uniqueIds = [];
    const seenIds = new Set();

    for (const id of ids) {
        if (!PROFILE_ID_REGEX.test(String(id))) {
            throw createHttpError(400, 'Invalid profile id format');
        }

        const profileId = String(id);
        if (!seenIds.has(profileId)) {
            seenIds.add(profileId);
            uniqueIds.push(profileId);
        }
    }

    return uniqueIds;
}

async function closeProfilesByIds(ids, closeProfile) {
    const uniqueIds = normalizeProfileIds(ids);
    const closedIds = [];
    const errors = [];

    for (const id of uniqueIds) {
        try {
            await closeProfile(id);
            closedIds.push(id);
        } catch (e) {
            errors.push({ id, error: e.message || 'Close failed' });
        }
    }

    return {
        success: errors.length === 0,
        closedIds,
        errors
    };
}

module.exports = {
    closeProfilesByIds
};
