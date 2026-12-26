const { emptyDatabase } = require('./setup');
const test = require('node:test');
const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');
const config = require('../server/config');
const migrate = require('../server/migrate');

test('an older database is updated without losing data', async () => {
    await emptyDatabase();
    const connection = await mysql.createConnection({ ...config.db, multipleStatements: true });
    try {
        await connection.query(`
            CREATE TABLE users (id INT AUTO_INCREMENT PRIMARY KEY, username VARCHAR(50) NOT NULL UNIQUE,
                email VARCHAR(100) NOT NULL UNIQUE, password VARCHAR(255) NOT NULL,
                role ENUM('user', 'admin') DEFAULT 'user', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
            CREATE TABLE \`groups\` (id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(100) NOT NULL,
                group_code VARCHAR(10) NOT NULL UNIQUE, creator_id INT, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE);
            CREATE TABLE location_history (id INT AUTO_INCREMENT PRIMARY KEY, user_id INT, latitude DECIMAL(10, 8) NOT NULL,
                longitude DECIMAL(11, 8) NOT NULL, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE);
            CREATE TABLE notifications (id INT AUTO_INCREMENT PRIMARY KEY, user_id INT, group_id INT, message TEXT NOT NULL,
                type ENUM('info', 'warning', 'error') DEFAULT 'info', created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
            INSERT INTO users (username, email, password) VALUES ('old', 'old@example.test', 'hash');
            INSERT INTO \`groups\` (name, group_code, creator_id) VALUES ('Old group', 'ABC123', 1);
        `);
        await migrate();
        await migrate(); // running it again changes nothing

        const [[user]] = await connection.query('SELECT username, password, clerk_id FROM users');
        assert.deepEqual({ ...user }, { username: 'old', password: 'hash', clerk_id: null });
        const [[group]] = await connection.query('SELECT name, geofence_radius_m FROM `groups`');
        assert.deepEqual({ ...group }, { name: 'Old group', geofence_radius_m: null });
        await connection.query("INSERT INTO users (username, email, clerk_id) VALUES ('google', 'g@example.test', 'c1')");
        await assert.rejects(
            connection.query("INSERT INTO users (username, email, clerk_id) VALUES ('other', 'o@example.test', 'c1')"),
            { code: 'ER_DUP_ENTRY' }
        );
    } finally {
        await connection.end();
    }
});
