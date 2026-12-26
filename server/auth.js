const jwt = require('jsonwebtoken');
const config = require('./config');
const db = require('./db');
const { userFromClerk } = require('./clerk');
const { HttpError } = require('./validate');

const ALGORITHM = 'HS256';

function createToken(userId) {
    return jwt.sign({ id: userId }, config.jwtSecret, { algorithm: ALGORITHM, expiresIn: '12h' });
}

async function userFromToken(token) {
    if (jwt.decode(token, { complete: true })?.header.alg !== ALGORITHM) return userFromClerk(token);
    let payload;
    try {
        payload = jwt.verify(token, config.jwtSecret, { algorithms: [ALGORITHM] });
    } catch {
        throw new HttpError(401, 'Please log in again');
    }
    // The role always comes from the database, so changes apply at once.
    const [[user]] = await db.query('SELECT id, username, email, role FROM users WHERE id = ?', [payload.id]);
    if (!user) throw new HttpError(401, 'Please log in again');
    return user;
}

async function requireUser(req, res, next) {
    const [scheme, token] = (req.get('Authorization') || '').split(' ');
    if (scheme !== 'Bearer' || !token) throw new HttpError(401, 'Please log in');
    req.user = await userFromToken(token);
    next();
}

function requireAdmin(req, res, next) {
    if (req.user.role !== 'admin') throw new HttpError(403, 'Only admins can do this');
    next();
}

module.exports = { createToken, requireUser, requireAdmin };
