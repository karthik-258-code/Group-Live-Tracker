const path = require('path');
const express = require('express');
const config = require('./config');
const db = require('./db');
const { clerk } = require('./clerk');
const { requireUser, requireAdmin } = require('./auth');
const { HttpError } = require('./validate');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);

app.use((req, res, next) => {
    res.set({
        'X-Content-Type-Options': 'nosniff',
        'X-Frame-Options': 'DENY',
        // OpenStreetMap only serves tiles to pages that say which site they are on.
        'Referrer-Policy': 'strict-origin-when-cross-origin',
    });
    next();
});
app.use(express.json({ limit: '10kb' }));
app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    req.body ??= {};
    next();
});

app.get('/api/health', async (req, res) => {
    await db.query('SELECT 1');
    res.json({ status: 'OK' });
});
app.get('/api/config', (req, res) => {
    res.json({ clerkPublishableKey: clerk.enabled ? config.clerk.publishableKey : null });
});

app.use('/api/auth', require('./routes/auth'));
app.use('/api/groups', requireUser, require('./routes/groups'));
app.use('/api/locations', requireUser, require('./routes/locations'));
app.use('/api/invites', requireUser, require('./routes/invites'));
app.use('/api/notifications', requireUser, require('./routes/notifications'));
app.use('/api/admin', requireUser, requireAdmin, require('./routes/admin'));
app.use('/api', () => {
    throw new HttpError(404, 'Not found');
});

app.use(express.static(path.join(__dirname, '../client')));

// Express recognises an error handler by its four parameters.
app.use((err, req, res, next) => {
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(`${req.method} ${req.path} failed:`, err);
    res.status(status).json({ message: status === 500 ? 'Something went wrong. Please try again.' : err.message });
});

module.exports = app;
