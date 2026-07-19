const sqlite3 = require('sqlite3').verbose();
const { open } = require('sqlite');
const path = require('path');

let dbPromise = null;

async function getDb() {
  if (!dbPromise) {
    dbPromise = open({
      filename: path.join(__dirname, 'payouts.db'),
      driver: sqlite3.Database
    });
  }
  return dbPromise;
}

async function initDb() {
  const db = await getDb();
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      withdrawable_balance DECIMAL(10, 2) DEFAULT 0.0,
      total_earnings DECIMAL(10, 2) DEFAULT 0.0,
      last_withdrawal_at DATETIME
    );

    CREATE TABLE IF NOT EXISTS sales (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      brand TEXT,
      status TEXT CHECK(status IN ('pending', 'approved', 'rejected')),
      earning DECIMAL(10, 2),
      advance_payout_amount DECIMAL(10, 2) DEFAULT 0.0,
      is_advance_paid BOOLEAN DEFAULT 0,
      FOREIGN KEY(user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS payouts (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      amount DECIMAL(10, 2),
      status TEXT CHECK(status IN ('initiated', 'completed', 'failed', 'cancelled', 'rejected')),
      type TEXT CHECK(type IN ('advance', 'withdrawal', 'final')),
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(user_id) REFERENCES users(id)
    );
  `);
  
  console.log("Database initialized.");
}

async function seedData() {
  const db = await getDb();
  
  // Seed a test user
  await db.run(`
    INSERT OR IGNORE INTO users (id, withdrawable_balance, total_earnings) 
    VALUES ('john_doe', 0.0, 0.0)
  `);

  // We won't pre-seed sales here so the API can be tested dynamically,
  // but if needed we can add them.
}

module.exports = {
  getDb,
  initDb,
  seedData
};
