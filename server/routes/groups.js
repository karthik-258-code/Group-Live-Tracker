const express = require('express');
const { randomInt } = require('crypto');
const { rateLimit } = require('express-rate-limit');
const db = require('../db');
const { groupForMember, groupForCreator, notify } = require('../groups');
const { HttpError, text, id, coordinates } = require('../validate');

const router = express.Router();

// Without letters and digits that are easy to mix up.
const CODE_CHARACTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

const joinLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    keyGenerator: (req) => String(req.user.id),
    skipSuccessfulRequests: true,
    message: { message: 'Too many wrong codes. Try again in 15 minutes.' },
});

const createCode = () => Array.from({ length: 8 }, () => CODE_CHARACTERS[randomInt(CODE_CHARACTERS.length)]).join('');

router.post('/create', async (req, res) => {
    const name = text(req.body.name, 'Group name', { max: 100 });
    const code = createCode();
    const groupId = await db.transaction(async (connection) => {
        const [result] = await connection.query('INSERT INTO `groups` (name, group_code, creator_id) VALUES (?, ?, ?)', [name, code, req.user.id]);
        await connection.query('INSERT INTO group_members (group_id, user_id) VALUES (?, ?)', [result.insertId, req.user.id]);
        return result.insertId;
    });
    res.status(201).json({ id: groupId, name, group_code: code });
});

router.post('/join', joinLimit, async (req, res) => {
    const code = text(req.body.groupCode, 'Group code', { max: 10 }).toUpperCase();
    const [[group]] = await db.query('SELECT id, name, creator_id FROM `groups` WHERE group_code = ?', [code]);
    if (!group) throw new HttpError(404, 'No group has this code');

    const [result] = await db.query('INSERT IGNORE INTO group_members (group_id, user_id) VALUES (?, ?)', [group.id, req.user.id]);
    if (result.affectedRows === 0) throw new HttpError(409, 'You are already in this group');
    await notify(group.creator_id, group.id, `${req.user.username} joined your group ${group.name}`);
    res.json({ id: group.id, name: group.name });
});

router.get('/my-groups', async (req, res) => {
    const [groups] = await db.query(
        'SELECT g.* FROM `groups` g JOIN group_members gm ON g.id = gm.group_id WHERE gm.user_id = ? ORDER BY g.name, g.id',
        [req.user.id]
    );
    res.json(groups);
});

router.get('/:groupId/members', async (req, res) => {
    const group = await groupForMember(id(req.params.groupId), req.user.id);
    const [members] = await db.query(
        'SELECT u.id, u.username FROM users u JOIN group_members gm ON u.id = gm.user_id WHERE gm.group_id = ? ORDER BY u.username',
        [group.id]
    );
    res.json(members);
});

router.delete('/:groupId', async (req, res) => {
    const group = await groupForCreator(id(req.params.groupId), req.user.id);
    await db.query('DELETE FROM `groups` WHERE id = ?', [group.id]);
    res.json({ message: 'Group deleted' });
});

// The creator can remove anyone else. Other members can remove themselves, which is leaving.
router.post('/:groupId/remove/:memberId', async (req, res) => {
    const memberId = id(req.params.memberId);
    const group = await groupForMember(id(req.params.groupId), req.user.id);
    const leaving = memberId === req.user.id;

    if (!leaving && group.creator_id !== req.user.id) throw new HttpError(403, 'Only the creator of the group can do this');
    if (memberId === group.creator_id) throw new HttpError(400, 'The creator cannot leave. Delete the group instead.');

    const [result] = await db.query('DELETE FROM group_members WHERE group_id = ? AND user_id = ?', [group.id, memberId]);
    if (result.affectedRows === 0) throw new HttpError(404, 'This person is not in the group');

    if (leaving) await notify(group.creator_id, group.id, `${req.user.username} left your group ${group.name}`);
    else await notify(memberId, group.id, `You were removed from the group ${group.name}`, 'warning');
    res.json({ message: leaving ? 'You left the group' : 'Member removed' });
});

router.put('/:groupId/geofence', async (req, res) => {
    const group = await groupForCreator(id(req.params.groupId), req.user.id);
    const { latitude, longitude } = coordinates(req.body);
    const { radius } = req.body;
    if (!Number.isInteger(radius) || radius < 50 || radius > 1000000) {
        throw new HttpError(400, 'The radius must be 50 to 1,000,000 metres');
    }
    await db.query('UPDATE `groups` SET geofence_latitude = ?, geofence_longitude = ?, geofence_radius_m = ? WHERE id = ?', [latitude, longitude, radius, group.id]);
    res.json({ message: 'Geofence saved' });
});

router.delete('/:groupId/geofence', async (req, res) => {
    const group = await groupForCreator(id(req.params.groupId), req.user.id);
    await db.query('UPDATE `groups` SET geofence_latitude = NULL, geofence_longitude = NULL, geofence_radius_m = NULL WHERE id = ?', [group.id]);
    res.json({ message: 'Geofence removed' });
});

module.exports = router;
