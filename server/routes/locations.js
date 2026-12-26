const express = require('express');
const db = require('../db');
const { groupForMember, shareGroup, notify, distance } = require('../groups');
const { HttpError, id, coordinates } = require('../validate');

const router = express.Router();

const DAY_MS = 24 * 60 * 60 * 1000;

// Alerts once when somebody leaves the area, not on every update while they are outside.
async function checkGeofences(user, previous, current) {
    const [groups] = await db.query(
        `SELECT g.* FROM \`groups\` g JOIN group_members gm ON gm.group_id = g.id
         WHERE gm.user_id = ? AND g.geofence_radius_m IS NOT NULL`,
        [user.id]
    );
    for (const group of groups) {
        const center = { latitude: group.geofence_latitude, longitude: group.geofence_longitude };
        const outside = (point) => distance(center, point) > group.geofence_radius_m;
        if (!outside(current) || (previous && outside(previous))) continue;

        await notify(user.id, group.id, `You left the area of ${group.name}`, 'warning');
        if (group.creator_id !== user.id) {
            await notify(group.creator_id, group.id, `${user.username} left the area of ${group.name}`, 'warning');
        }
    }
}

router.post('/update', async (req, res) => {
    const current = coordinates(req.body);
    const point = [req.user.id, current.latitude, current.longitude];
    const [[previous]] = await db.query('SELECT latitude, longitude FROM live_locations WHERE user_id = ?', [req.user.id]);
    await db.query(
        `INSERT INTO live_locations (user_id, latitude, longitude) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE latitude = VALUES(latitude), longitude = VALUES(longitude), updated_at = CURRENT_TIMESTAMP`,
        point
    );
    await db.query('INSERT INTO location_history (user_id, latitude, longitude) VALUES (?, ?, ?)', point);
    await checkGeofences(req.user, previous, current);
    res.json({ message: 'Location updated' });
});

// Lists every member. Those who never shared a location have empty coordinates.
router.get('/group/:groupId', async (req, res) => {
    const group = await groupForMember(id(req.params.groupId), req.user.id);
    const [locations] = await db.query(
        `SELECT u.id, u.username, l.latitude, l.longitude, l.updated_at
         FROM group_members gm
         JOIN users u ON u.id = gm.user_id
         LEFT JOIN live_locations l ON l.user_id = u.id
         WHERE gm.group_id = ? ORDER BY u.username`,
        [group.id]
    );
    res.json(locations);
});

// The caller sends the start and end of the day, because only the browser knows its time zone.
router.get('/history/:userId', async (req, res) => {
    const userId = id(req.params.userId);
    const from = new Date(req.query.from);
    const to = new Date(req.query.to);
    if (!(to > from) || to - from > 2 * DAY_MS) throw new HttpError(400, 'Choose a period of at most two days');
    if (userId !== req.user.id && !(await shareGroup(req.user.id, userId))) throw new HttpError(404, 'User not found');

    const [history] = await db.query(
        `SELECT latitude, longitude, created_at FROM location_history
         WHERE user_id = ? AND created_at >= ? AND created_at < ? ORDER BY created_at, id`,
        [userId, from, to]
    );
    res.json(history);
});

module.exports = router;
