/**
 * ============================================================================
 * SQL Migration Runner
 * ============================================================================
 * Executes pending *.sql files in db/migrations/ in lexical order.
 * Uses a dedicated connection with multipleStatements: true for migrations,
 * while the main runtime pool keeps multipleStatements: false.
 * ============================================================================
 */

'use strict';

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const MIGRATIONS_DIR = path.join(__dirname, 'migrations');

async function runMigrations() {
  const dbName = (process.env.DB_NAME || 'westhaven').replace(/`/g, '');
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true,
    charset: 'utf8mb4',
  });

  try {
    await conn.query(
      `CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`
    );
    await conn.query(`USE \`${dbName}\`;`);
    await conn.query(`
      CREATE TABLE IF NOT EXISTS wh_migrations (
        id INT UNSIGNED NOT NULL AUTO_INCREMENT,
        filename VARCHAR(255) NOT NULL UNIQUE,
        applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (id)
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    `);

    const [rows] = await conn.query('SELECT filename FROM wh_migrations');
    const applied = new Set(rows.map((r) => r.filename));

    if (!fs.existsSync(MIGRATIONS_DIR)) {
      return [];
    }

    const files = fs
      .readdirSync(MIGRATIONS_DIR)
      .filter((f) => f.endsWith('.sql'))
      .sort();

    const newlyApplied = [];
    for (const file of files) {
      if (applied.has(file)) continue;

      const sql = fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8');
      await conn.beginTransaction();
      try {
        await conn.query(sql);
        await conn.query('INSERT INTO wh_migrations (filename) VALUES (?)', [file]);
        await conn.commit();
        newlyApplied.push(file);
        console.log(`🗄️  Applied migration: ${file}`);
      } catch (err) {
        await conn.rollback();
        throw new Error(`Migration failed (${file}): ${err.message}`);
      }
    }

    return newlyApplied;
  } finally {
    await conn.end();
  }
}

if (require.main === module) {
  require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });
  runMigrations()
    .then((applied) => {
      console.log(
        applied.length > 0
          ? `✅ Migrations complete (${applied.length} applied).`
          : '✅ Database is up to date.'
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error('❌ Migration error:', err);
      process.exit(1);
    });
}

module.exports = { runMigrations };
