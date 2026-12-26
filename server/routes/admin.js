const express = require('express');
const db = require('../db');
const { HttpError, id } = require('../validate');

const router = express.Router();

router.get('/users', async (req, res) => {
    const [users] = await db.query('SELECT id, username, email, role, created_at FROM users ORDER BY id');
    res.json(users);
});

router.get('/groups', async (req, res) => {
    const [groups] = await db.query(
        `SELECT g.id, g.name, u.username AS creator_name, g.created_at
         FROM \`groups\` g JOIN users u ON g.creator_id = u.id ORDER BY g.id`
    );
    res.json(groups);
});

router.delete('/users/:userId', async (req, res) => {
    const userId = id(req.params.userId);
    if (userId === req.user.id) throw new HttpError(400, 'You cannot delete your own account here');
    const [result] = await db.query('DELETE FROM users WHERE id = ?', [userId]);
    if (result.affectedRows === 0) throw new HttpError(404, 'User not found');
    res.json({ message: 'User deleted' });
});

router.delete('/groups/:groupId', async (req, res) => {
    const [result] = await db.query('DELETE FROM `groups` WHERE id = ?', [id(req.params.groupId)]);
    if (result.affectedRows === 0) throw new HttpError(404, 'Group not found');
    res.json({ message: 'Group deleted' });
});

module.exports = router;
