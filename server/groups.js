// Rules shared by several routes.
const db = require('./db');
const { HttpError } = require('./validate');

// Groups that the user is not in look the same as groups that do not exist.
async function groupForMember(groupId, userId) {
    const [[group]] = await db.query(
        'SELECT g.* FROM `groups` g JOIN group_members gm ON gm.group_id = g.id WHERE g.id = ? AND gm.user_id = ?',
        [groupId, userId]
    );
    if (!group) throw new HttpError(404, 'Group not found');
    return group;
}

async function groupForCreator(groupId, userId) {
    const group = await groupForMember(groupId, userId);
    if (group.creator_id !== userId) throw new HttpError(403, 'Only the creator of the group can do this');
    return group;
}

async function shareGroup(userId, otherId) {
    const [rows] = await db.query(
        'SELECT 1 FROM group_members a JOIN group_members b ON a.group_id = b.group_id WHERE a.user_id = ? AND b.user_id = ? LIMIT 1',
        [userId, otherId]
    );
    return rows.length > 0;
}

async function notify(userId, groupId, message, type = 'info') {
    await db.query('INSERT INTO notifications (user_id, group_id, message, type) VALUES (?, ?, ?, ?)', [userId, groupId, message, type]);
}

// Distance in metres between two points, along the surface of the Earth.
function distance(a, b) {
    const radians = (degrees) => (degrees * Math.PI) / 180;
    const latitudes = Math.sin(radians(b.latitude - a.latitude) / 2) ** 2;
    const longitudes = Math.sin(radians(b.longitude - a.longitude) / 2) ** 2;
    const h = latitudes + Math.cos(radians(a.latitude)) * Math.cos(radians(b.latitude)) * longitudes;
    return 2 * 6371000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

module.exports = { groupForMember, groupForCreator, shareGroup, notify, distance };
