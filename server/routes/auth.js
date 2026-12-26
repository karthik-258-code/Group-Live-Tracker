const express = require('express');
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const db = require('../db');
const { createToken, requireUser } = require('../auth');
const { HttpError, text } = require('../validate');

const router = express.Router();

// Compared against when the email is unknown, so both cases take equally long.
const UNKNOWN_USER_HASH = bcrypt.hashSync('no such user', 10);

const loginLimit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true,
    message: { message: 'Too many failed logins. Try again in 15 minutes.' },
});
const registerLimit = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 20,
    message: { message: 'Too many new accounts. Try again later.' },
});

function readPassword(value) {
    // bcrypt ignores everything after 72 bytes.
    if (typeof value !== 'string' || value.length < 8 || Buffer.byteLength(value) > 72) {
        throw new HttpError(400, 'Password must be 8 to 72 characters long');
    }
    return value;
}

router.post('/register', registerLimit, async (req, res) => {
    const username = text(req.body.username, 'Username', { min: 3, max: 30 });
    if (!/^[\w.-]+$/.test(username)) {
        throw new HttpError(400, 'Username can only have letters, numbers, dots, dashes and underscores');
    }
    const email = text(req.body.email, 'Email', { max: 100 }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, 'Enter a valid email address');
    const password = await bcrypt.hash(readPassword(req.body.password), 10);

    try {
        await db.query('INSERT INTO users (username, email, password) VALUES (?, ?, ?)', [username, email, password]);
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'That username or email is already in use');
        throw err;
    }
    res.status(201).json({ message: 'Account created' });
});

router.post('/login', loginLimit, async (req, res) => {
    const { email, password } = req.body;
    if (typeof email !== 'string' || typeof password !== 'string') throw new HttpError(400, 'Enter your email and password');
    const [[user]] = await db.query('SELECT id, password FROM users WHERE email = ?', [email.trim()]);
    const matches = await bcrypt.compare(password, user?.password || UNKNOWN_USER_HASH);
    if (!user?.password || !matches) throw new HttpError(401, 'Wrong email or password');
    res.json({ token: createToken(user.id) });
});

router.get('/me', requireUser, (req, res) => {
    res.json(req.user);
});

module.exports = router;
