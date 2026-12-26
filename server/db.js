const mysql = require('mysql2/promise');
const config = require('./config');

const pool = mysql.createPool({ ...config.db, connectionLimit: 10 });

// Times are stored and returned in UTC, whatever the database server's own time zone is.
pool.on('connection', (connection) => connection.query("SET time_zone = '+00:00'"));

async function transaction(work) {
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const result = await work(connection);
        await connection.commit();
        return result;
    } catch (err) {
        await connection.rollback();
        throw err;
    } finally {
        connection.release();
    }
}

module.exports = {
    query: (sql, values) => pool.query(sql, values),
    transaction,
    close: () => pool.end(),
};
