/**
 * ============================================================================
 * MariaDB Connection Pool (mysql2/promise)
 * ============================================================================
 * Shares the same MariaDB instance as the RedM server (oxmysql).
 * Bot tables are prefixed with `wh_`.
 * ============================================================================
 */

'use strict';

const mysql = require('mysql2/promise');

function createPool(overrides = {}) {
  return mysql.createPool({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'westhaven',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    charset: 'utf8mb4',
    timezone: 'Z',
    ...overrides,
  });
}

async function testConnection(pool) {
  const conn = await pool.getConnection();
  try {
    await conn.ping();
  } finally {
    conn.release();
  }
}

module.exports = { createPool, testConnection };
