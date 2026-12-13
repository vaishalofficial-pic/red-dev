/**
 * ============================================================================
 * Atomic Sequential Numbering (wh_counters)
 * ============================================================================
 * Produces APP-0001, WH-0001, MOD-0001, CHAR-0001, etc.
 * ============================================================================
 */

'use strict';

async function nextNumber(pool, counterKey, prefix = counterKey, pad = 4) {
  const conn = await pool.getConnection();
  try {
    await conn.query(
      `INSERT INTO wh_counters (counter_key, last_number) VALUES (?, 1)
       ON DUPLICATE KEY UPDATE last_number = LAST_INSERT_ID(last_number + 1)`,
      [counterKey]
    );
    const [[row]] = await conn.query('SELECT LAST_INSERT_ID() AS num');
    return `${prefix}-${String(row.num).padStart(pad, '0')}`;
  } finally {
    conn.release();
  }
}

module.exports = { nextNumber };
