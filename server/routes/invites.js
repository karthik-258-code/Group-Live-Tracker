const express = require('express');
const db = require('../db');
const { groupForCreator, notify } = require('../groups');
const { HttpError, text, id } = require('../validate');

const router = express.Router();

router.post('/send', async (req, res) => {
    const group = await groupForCreator(id(req.body.groupId), req.user.id);
    const username = text(req.body.username, 'Username', { max: 50 });
    const [[invitee]] = await db.query('SELECT id FROM users WHERE username = ?', [username]);
    if (!invitee) throw new HttpError(404, 'User not found');

    const [members] = await db.query('SELECT 1 FROM group_members WHERE group_id = ? AND user_id = ?', [group.id, invitee.id]);
    if (members.length > 0) throw new HttpError(409, 'This person is already in the group');
    const [pending] = await db.query("SELECT 1 FROM invites WHERE group_id = ? AND invitee_id = ? AND status = 'pending'", [group.id, invitee.id]);
    if (pending.length > 0) throw new HttpError(409, 'This person already has an invitation');

    // There is one row per person and group, so an earlier answer is replaced.
    await db.query(
        `INSERT INTO invites (group_id, inviter_id, invitee_id) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE inviter_id = VALUES(inviter_id), status = 'pending', created_at = CURRENT_TIMESTAMP`,
        [group.id, req.user.id, invitee.id]
    );
    await notify(invitee.id, group.id, `${req.user.username} invited you to join ${group.name}`);
    res.status(201).json({ message: 'Invitation sent' });
});

router.get('/pending', async (req, res) => {
    const [invites] = await db.query(
        `SELECT i.id, g.name AS group_name, u.username AS inviter_name
         FROM invites i
         JOIN \`groups\` g ON i.group_id = g.id
         JOIN users u ON i.inviter_id = u.id
         WHERE i.invitee_id = ? AND i.status = 'pending' ORDER BY i.created_at`,
        [req.user.id]
    );
    res.json(invites);
});

router.post('/respond', async (req, res) => {
    const inviteId = id(req.body.inviteId);
    const { response } = req.body;
    if (!['accepted', 'declined'].includes(response)) throw new HttpError(400, 'The response must be accepted or declined');

    await db.transaction(async (connection) => {
        const [result] = await connection.query(
            "UPDATE invites SET status = ? WHERE id = ? AND invitee_id = ? AND status = 'pending'",
            [response, inviteId, req.user.id]
        );
        if (result.affectedRows === 0) throw new HttpError(404, 'Invitation not found');
        if (response === 'accepted') {
            await connection.query(
                'INSERT IGNORE INTO group_members (group_id, user_id) SELECT group_id, invitee_id FROM invites WHERE id = ?',
                [inviteId]
            );
        }
    });
    res.json({ message: `Invitation ${response}` });
});

module.exports = router;
