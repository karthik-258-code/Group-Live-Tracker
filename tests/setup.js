// The tests delete everything in their database, so they only accept a local one made for tests.
const name = process.env.TEST_DB_NAME || 'location_tracker_test';
const host = process.env.TEST_DB_HOST || '127.0.0.1';
if (!name.endsWith('_test') || !['127.0.0.1', 'localhost'].includes(host)) {
    throw new Error('The test database must be on this computer and its name must end in _test');
}
Object.assign(process.env, {
    JWT_SECRET: 'only-for-tests-only-for-tests-only-for-tests',
    DB_HOST: host,
    DB_PORT: process.env.TEST_DB_PORT || '3307',
    DB_USER: 'root',
    DB_PASSWORD: process.env.TEST_DB_PASSWORD || 'test',
    DB_NAME: name,
    DB_SSL: 'false',
    CLERK_PUBLISHABLE_KEY: '',
    CLERK_SECRET_KEY: '',
    TRUST_PROXY: '0',
});

const mysql = require('mysql2/promise');
const config = require('../server/config');

async function emptyDatabase() {
    const { database, ...server } = config.db;
    const connection = await mysql.createConnection(server);
    await connection.query(`DROP DATABASE IF EXISTS \`${database}\``);
    await connection.query(`CREATE DATABASE \`${database}\``);
    await connection.end();
}

module.exports = { emptyDatabase };
