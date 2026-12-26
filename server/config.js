const path = require('path');

require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });

const env = process.env;

const missing = ['JWT_SECRET', 'DB_HOST', 'DB_USER', 'DB_PASSWORD', 'DB_NAME'].filter((name) => !env[name]);
if (missing.length > 0) {
    throw new Error(`Missing settings: ${missing.join(', ')}. Copy .env.example to .env and fill it in.`);
}
if (env.JWT_SECRET.length < 32) {
    throw new Error('JWT_SECRET must have at least 32 characters. See .env.example for how to create one.');
}

module.exports = {
    port: Number(env.PORT) || 5000,
    trustProxy: Number(env.TRUST_PROXY) || 0,
    jwtSecret: env.JWT_SECRET,
    clerk: {
        publishableKey: env.CLERK_PUBLISHABLE_KEY || '',
        secretKey: env.CLERK_SECRET_KEY || '',
    },
    db: {
        host: env.DB_HOST,
        port: Number(env.DB_PORT) || 3306,
        user: env.DB_USER,
        password: env.DB_PASSWORD,
        database: env.DB_NAME,
        ssl: env.DB_SSL === 'true' ? { minVersion: 'TLSv1.2', rejectUnauthorized: true } : undefined,
        timezone: 'Z',
        decimalNumbers: true,
    },
};
