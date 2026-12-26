// Creates the tables, or brings an older database up to date. Safe to run again.
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const config = require('./config');

const NEW_COLUMNS = [
    ['users', 'clerk_id', 'VARCHAR(64) NULL'],
    ['groups', 'geofence_latitude', 'DECIMAL(10, 8) NULL'],
    ['groups', 'geofence_longitude', 'DECIMAL(11, 8) NULL'],
    ['groups', 'geofence_radius_m', 'INT NULL'],
    ['notifications', 'is_read', 'BOOLEAN NOT NULL DEFAULT FALSE'],
];
const NEW_INDEXES = [
    ['users', 'unique_clerk_id', 'UNIQUE INDEX', '(clerk_id)'],
    ['location_history', 'user_time', 'INDEX', '(user_id, created_at)'],
];

async function migrate() {
    const connection = await mysql.createConnection({ ...config.db, multipleStatements: true });
    try {
        await connection.query(fs.readFileSync(path.join(__dirname, '../database/schema.sql'), 'utf8'));
        await connection.query('ALTER TABLE users MODIFY password VARCHAR(255) NULL');

        for (const [table, column, type] of NEW_COLUMNS) {
            const [found] = await connection.query(
                'SELECT 1 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?',
                [table, column]
            );
            if (found.length === 0) await connection.query(`ALTER TABLE \`${table}\` ADD COLUMN ${column} ${type}`);
        }
        for (const [table, index, kind, columns] of NEW_INDEXES) {
            const [found] = await connection.query(
                'SELECT 1 FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?',
                [table, index]
            );
            if (found.length === 0) await connection.query(`CREATE ${kind} ${index} ON \`${table}\` ${columns}`);
        }
    } finally {
        await connection.end();
    }
}

module.exports = migrate;

if (require.main === module) {
    migrate().then(
        () => console.log(`Database ${config.db.database} is up to date.`),
        (err) => {
            console.error('Migration failed:', err.message || err.code);
            process.exitCode = 1;
        }
    );
}
