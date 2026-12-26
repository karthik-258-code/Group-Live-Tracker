// Google sign-in through Clerk. Each Clerk account is matched to one row in the users table.
const { randomInt } = require('crypto');
const { createClerkClient, verifyToken } = require('@clerk/backend');
const config = require('./config');
const db = require('./db');
const { HttpError } = require('./validate');

const COLUMNS = 'id, username, email, role';

const clerk = {
    enabled: Boolean(config.clerk.secretKey && config.clerk.publishableKey),

    async verify(token) {
        const { sub } = await verifyToken(token, { secretKey: config.clerk.secretKey });
        return sub;
    },

    async getProfile(clerkId) {
        const user = await createClerkClient({ secretKey: config.clerk.secretKey }).users.getUser(clerkId);
        const email = user.primaryEmailAddress;
        return {
            name: user.username || user.firstName || '',
            email: email?.emailAddress,
            emailVerified: email?.verification?.status === 'verified',
        };
    },
};

async function findByClerkId(clerkId) {
    const [[user]] = await db.query(`SELECT ${COLUMNS} FROM users WHERE clerk_id = ?`, [clerkId]);
    return user;
}

async function createUser(clerkId, profile) {
    const base = profile.name.replace(/[^\w.-]/g, '').slice(0, 24) || 'user';
    for (let attempt = 0; attempt < 5; attempt++) {
        const username = attempt === 0 && base.length >= 3 ? base : `${base}${randomInt(1000, 1000000)}`;
        try {
            await db.query('INSERT INTO users (username, email, clerk_id) VALUES (?, ?, ?)', [username, profile.email, clerkId]);
        } catch (err) {
            if (err.code !== 'ER_DUP_ENTRY') throw err;
        }
        // Another request may have created the account in the meantime.
        const user = await findByClerkId(clerkId);
        if (user) return user;
    }
    throw new HttpError(409, 'Could not create an account. Please try again.');
}

async function userFromClerk(token) {
    if (!clerk.enabled) throw new HttpError(401, 'Please log in again');
    let clerkId;
    try {
        clerkId = await clerk.verify(token);
    } catch {
        throw new HttpError(401, 'Please log in again');
    }

    const known = await findByClerkId(clerkId);
    if (known) return known;

    const profile = await clerk.getProfile(clerkId);
    if (!profile.email || !profile.emailVerified) throw new HttpError(403, 'Verify your email address first');

    const [[existing]] = await db.query('SELECT id, password, clerk_id FROM users WHERE email = ?', [profile.email]);
    if (!existing) return createUser(clerkId, profile);
    if (existing.clerk_id === clerkId) return findByClerkId(clerkId); // another request was faster

    // Email addresses of password accounts are not verified, so such an account may belong to
    // somebody else. Only accounts that were made through Google are connected.
    if (existing.password || existing.clerk_id) {
        throw new HttpError(409, 'This email already has an account with a password. Log in with the password instead.');
    }
    await db.query('UPDATE users SET clerk_id = ? WHERE id = ? AND clerk_id IS NULL', [clerkId, existing.id]);
    return findByClerkId(clerkId);
}

module.exports = { clerk, userFromClerk };
