const mysql = require('mysql2/promise');
const { env } = require('./env');

const pool = mysql.createPool({
  uri: env.databaseUrl,
  allowPublicKeyRetrieval: true,
  waitForConnections: true,
  connectionLimit: env.isTest ? 5 : 10,
  namedPlaceholders: false,
  supportBigNumbers: true,
  bigNumberStrings: true,
  decimalNumbers: false,
  timezone: 'Z',
  connectTimeout: 10000,
});

async function query(sql, params) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

async function exec(connection, sql, params) {
  const [rows] = await connection.query(sql, params);
  return rows;
}

async function withTransaction(work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    try {
      await connection.rollback();
    } catch (rollbackError) {
      error.rollbackError = rollbackError;
    }
    throw error;
  } finally {
    connection.release();
  }
}

async function ping() {
  await pool.query('SELECT 1');
}

module.exports = { pool, query, exec, withTransaction, ping };
