import Database from 'better-sqlite3';

const db = new Database(process.env.DB_PATH || './mycourse.db');
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');
db.pragma('busy_timeout = 5000');

db.exec(`
    CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        ical_url_enc TEXT,
        discord_user_id TEXT UNIQUE,
        discord_channel_id TEXT,
        last_sync TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        course_code TEXT NOT NULL,
        title TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'assignment',
        due_at TEXT NOT NULL,
        is_done INTEGER NOT NULL DEFAULT 0,
        source TEXT NOT NULL DEFAULT 'moodle-ical',
        reminded_24h INTEGER NOT NULL DEFAULT 0,
        reminded_3h INTEGER NOT NULL DEFAULT 0,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_user_due ON tasks(user_id, due_at);

    CREATE TABLE IF NOT EXISTS discord_links (
        code TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
    );
`);

// อัปเกรดตารางอัตโนมัติสำหรับไฟล์ mycourse.db เดิมที่ยังไม่มีคอลัมน์ discord_channel_id
const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
if (!userCols.includes('discord_channel_id')) {
    db.exec('ALTER TABLE users ADD COLUMN discord_channel_id TEXT');
}

export default db;
