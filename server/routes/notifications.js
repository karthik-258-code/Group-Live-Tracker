const express = require('express');
const db = require('../db');

const router = express.Router();

router.get('/', async (req, res) => {
    const [notifications] = await db.query(
        'SELECT id, message, type, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 50',
        [req.user.id]
    );
    res.json(notifications.map((n) => ({ ...n, is_read: Boolean(n.is_read) })));
});

router.put('/read', async (req, res) => {
    await db.query('UPDATE notifications SET is_read = TRUE WHERE user_id = ? AND is_read = FALSE', [req.user.id]);
    res.json({ message: 'Notifications marked as read' });
});

module.exports = router;
