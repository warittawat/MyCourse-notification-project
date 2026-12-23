import 'dotenv/config';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import db from './db.js';
import { syncUserIcal, validateIcalUrl } from '../1-moodle-ical-sync/sync-ical.js';
import {
    hashPassword, verifyPassword, encryptText, decryptText,
    createSessionToken, verifySessionToken, getCookie, setSessionCookie,
    clearSessionCookie, requireSession,
} from './auth.js';

for (const [key, minLen] of [['SESSION_SECRET', 32], ['ENCRYPTION_KEY', 32]]) {
    if (!process.env[key] || process.env[key].length < minLen) {
        console.error(`❌ กรุณาตั้งค่า ${key} ใน .env (อย่างน้อย ${minLen} ตัวอักษร)`);
        process.exit(1);
    }
}

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'"],
        imgSrc: ["'self'"],
        },
    },
}));
app.use(express.json({ limit: '50kb' }));

const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 5, message: { error: 'ลองบ่อยเกินไป กรุณารอ 15 นาที' } });
const syncLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: { error: 'ทำรายการบ่อยเกินไป กรุณารอสักครู่' } });
const apiLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 120, message: { error: 'คำขอมากเกินไป กรุณารอสักครู่' } });
app.use('/api', apiLimiter);

const VALID_USERNAME = /^[a-zA-Z0-9_.-]{3,24}$/;
const VALID_SNOWFLAKE = /^\d{17,22}$/;
const VALID_TYPES = new Set(['assignment', 'quiz', 'exam']);
const TEXT_CHANNEL_TYPES = new Set([0, 5, 11, 12]);
const DISCORD_API = 'https://discord.com/api/v10';

async function discordApi(endpoint, options = {}) {
    const token = process.env.DISCORD_BOT_TOKEN;
    if (!token) throw new Error('ยังไม่ได้ตั้งค่า DISCORD_BOT_TOKEN ในไฟล์ .env');

    const res = await fetch(`${DISCORD_API}${endpoint}`, {
        ...options,
        headers: {
        Authorization: `Bot ${token}`,
        'Content-Type': 'application/json',
        ...options.headers,
        },
        signal: AbortSignal.timeout(8_000),
    });
    return res;
}

// ตรวจว่าบอทเข้าถึงช่องนี้ได้ และผู้ใช้ที่เชื่อมไว้เป็นสมาชิกในเซิร์ฟเวอร์นั้นจริง
async function verifyDiscordChannel(channelId, discordUserId) {
    const chRes = await discordApi(`/channels/${channelId}`);
    if (!chRes.ok) throw new Error('บอทยังเข้าถึงช่องนี้ไม่ได้ (เช็กว่าบอทอยู่ในเซิร์ฟเวอร์และใส่ Channel ID ถูก)');

    const ch = await chRes.json();
    if (!ch.guild_id || !TEXT_CHANNEL_TYPES.has(ch.type)) {
        throw new Error('กรุณาใส่ Channel ID ของช่องข้อความ (Text Channel) หรือ Thread เท่านั้น');
    }

    const memRes = await discordApi(`/guilds/${ch.guild_id}/members/${discordUserId}`);
    if (!memRes.ok) throw new Error('บัญชี Discord ของคุณไม่ได้อยู่ในเซิร์ฟเวอร์ของช่องนี้');
    return { name: String(ch.name || channelId).slice(0, 60) };
}

function sanitizeTask(raw, userId) {
    const course_code = String(raw?.course_code || '').trim().slice(0, 30);
    const title = String(raw?.title || '').trim().slice(0, 150);
    const type = VALID_TYPES.has(raw?.type) ? raw.type : 'assignment';
    const dueDate = new Date(raw?.due_at);
    if (!course_code || !title || Number.isNaN(dueDate.getTime())) return null;

    return {
        id: `man-${crypto.randomUUID()}`,
        user_id: userId,
        course_code,
        title,
        type,
        due_at: dueDate.toISOString(),
        source: 'manual',
    };
}

// --- Auth Routes ---
app.get('/api/me', (req, res) => {
    const userId = verifySessionToken(getCookie(req), process.env.SESSION_SECRET);
    if (!userId) return res.json({ authenticated: false });

    const user = db.prepare('SELECT username, ical_url_enc, discord_user_id, discord_channel_id FROM users WHERE id = ?').get(userId);
    if (!user) return res.json({ authenticated: false });

    res.json({
        authenticated: true,
        user: {
        username: user.username,
        hasIcal: Boolean(user.ical_url_enc),
        discordLinked: Boolean(user.discord_user_id),
        discordChannelId: user.discord_channel_id || '',
        },
    });
});

app.post('/api/register', authLimiter, (req, res) => {
    if (process.env.ALLOW_REGISTRATION === 'false') {
        return res.status(403).json({ error: 'ปิดรับสมัครสมาชิกใหม่ชั่วคราวแล้ว' });
    }
    const username = String(req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    if (!VALID_USERNAME.test(username)) {
        return res.status(400).json({ error: 'ชื่อผู้ใช้ต้องเป็น a-z, 0-9 ยาว 3–24 ตัวอักษร' });
    }
    if (password.length < 10) {
        return res.status(400).json({ error: 'รหัสผ่านต้องมีอย่างน้อย 10 ตัวอักษร' });
    }

    const exists = db.prepare('SELECT 1 FROM users WHERE username = ?').get(username);
    if (exists) return res.status(409).json({ error: 'ชื่อผู้ใช้นี้ถูกใช้ไปแล้ว' });

    const id = crypto.randomUUID();
    db.prepare('INSERT INTO users (id, username, password_hash) VALUES (?, ?, ?)').run(id, username, hashPassword(password));
    setSessionCookie(res, createSessionToken(id, process.env.SESSION_SECRET));
    res.status(201).json({ ok: true });
});

app.post('/api/login', authLimiter, (req, res) => {
    const username = String(req.body?.username || '').trim().toLowerCase();
    const password = String(req.body?.password || '');

    const user = db.prepare('SELECT id, password_hash FROM users WHERE username = ?').get(username);
    if (!user || !verifyPassword(password, user.password_hash)) {
        return res.status(401).json({ error: 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง' });
    }
    setSessionCookie(res, createSessionToken(user.id, process.env.SESSION_SECRET));
    res.json({ ok: true });
});

app.post('/api/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
});

// --- User Settings & Discord Channel Config ---
app.put('/api/settings/ical', requireSession, syncLimiter, async (req, res) => {
    try {
        const rawUrl = String(req.body?.icalUrl || '').trim();
        await validateIcalUrl(rawUrl);
        db.prepare('UPDATE users SET ical_url_enc = ? WHERE id = ?').run(encryptText(rawUrl), req.userId);
        const result = await syncUserIcal(db, req.userId, rawUrl);
        res.json(result);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

app.post('/api/sync', requireSession, syncLimiter, async (req, res) => {
    try {
        const row = db.prepare('SELECT ical_url_enc FROM users WHERE id = ?').get(req.userId);
        const result = await syncUserIcal(db, req.userId, decryptText(row?.ical_url_enc), { respectCooldown: true });
        res.json(result);
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

app.post('/api/discord/link-code', requireSession, (req, res) => {
    const code = crypto.randomBytes(3).toString('hex').toUpperCase();
    const expiresAt = Date.now() + 10 * 60 * 1000;
    db.prepare('DELETE FROM discord_links WHERE user_id = ? OR expires_at < ?').run(req.userId, Date.now());
    db.prepare('INSERT INTO discord_links (code, user_id, expires_at) VALUES (?, ?, ?)').run(code, req.userId, expiresAt);
    res.json({ code, expiresInMinutes: 10 });
});

app.put('/api/settings/discord-channel', requireSession, syncLimiter, async (req, res) => {
    try {
        const channelId = String(req.body?.channelId || '').trim();
        if (!channelId) {
        db.prepare('UPDATE users SET discord_channel_id = NULL WHERE id = ?').run(req.userId);
        return res.json({ mode: 'dm', discordChannelId: '' });
        }
        if (!VALID_SNOWFLAKE.test(channelId)) {
        return res.status(400).json({ error: 'Channel ID ต้องเป็นตัวเลข 17–22 หลัก' });
        }

        const user = db.prepare('SELECT discord_user_id FROM users WHERE id = ?').get(req.userId);
        if (!user?.discord_user_id) {
        return res.status(400).json({ error: 'กรุณาเชื่อมบัญชี Discord ด้วยคำสั่ง /link ก่อนระบุช่อง' });
        }

        const channel = await verifyDiscordChannel(channelId, user.discord_user_id);
        db.prepare('UPDATE users SET discord_channel_id = ? WHERE id = ?').run(channelId, req.userId);
        res.json({ mode: 'channel', discordChannelId: channelId, channelName: channel.name });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

app.post('/api/discord/test', requireSession, syncLimiter, async (req, res) => {
    try {
        const user = db.prepare('SELECT discord_user_id, discord_channel_id FROM users WHERE id = ?').get(req.userId);
        if (!user?.discord_user_id) {
        return res.status(400).json({ error: 'กรุณาเชื่อมบัญชี Discord ด้วยคำสั่ง /link ก่อนทดสอบ' });
        }

        let targetChannelId = user.discord_channel_id;
        let mode = 'channel';
        if (targetChannelId) {
        await verifyDiscordChannel(targetChannelId, user.discord_user_id);
        } else {
        mode = 'dm';
        const dmRes = await discordApi('/users/@me/channels', {
            method: 'POST',
            body: JSON.stringify({ recipient_id: user.discord_user_id }),
        });
        if (!dmRes.ok) throw new Error('เปิดห้อง DM ไม่สำเร็จ (เช็กว่าเปิดรับข้อความจากบอทอยู่)');
        const dm = await dmRes.json();
        targetChannelId = dm.id;
        }

        const sendRes = await discordApi(`/channels/${targetChannelId}/messages`, {
        method: 'POST',
        body: JSON.stringify({
            content: mode === 'channel' ? `<@${user.discord_user_id}>` : undefined,
            allowed_mentions: { users: [user.discord_user_id] },
            embeds: [{
            color: 0x7c3aed,
            title: '✅ ทดสอบการเชื่อมต่อ MyCourseSync สำเร็จ',
            description: 'เมื่อมีงานส่งหรือสอบใกล้ถึง บอทจะส่งแจ้งเตือนมาที่นี่ครับ',
            }],
        }),
        });
        if (!sendRes.ok) throw new Error('ส่งข้อความไม่สำเร็จ (เช็กสิทธิ์ Send Messages / Embed Links ของบอท)');
        res.json({ ok: true, mode });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// --- Task Routes (ตรวจ user_id ทุกจุดเพื่อป้องกัน IDOR) ---
app.get('/api/tasks', requireSession, (req, res) => {
    const tasks = db.prepare('SELECT id, course_code, title, type, due_at, is_done, source FROM tasks WHERE user_id = ? ORDER BY is_done ASC, due_at ASC').all(req.userId);
    const lastSync = db.prepare('SELECT last_sync FROM users WHERE id = ?').get(req.userId)?.last_sync || null;
    res.json({ tasks, lastSync });
});

app.post('/api/tasks', requireSession, (req, res) => {
    const task = sanitizeTask(req.body, req.userId);
    if (!task) return res.status(400).json({ error: 'ข้อมูลงานหรือวันที่ไม่ถูกต้อง' });

    db.prepare(`
        INSERT INTO tasks (id, user_id, course_code, title, type, due_at, source)
        VALUES (@id, @user_id, @course_code, @title, @type, @due_at, @source)
    `).run(task);
    res.status(201).json({ task });
});

app.patch('/api/tasks/:id/toggle', requireSession, (req, res) => {
    const id = String(req.params.id || '').slice(0, 80);
    const result = db.prepare("UPDATE tasks SET is_done = 1 - is_done, updated_at = datetime('now') WHERE id = ? AND user_id = ?").run(id, req.userId);
    if (result.changes === 0) return res.status(404).json({ error: 'ไม่พบรายการงาน' });
    res.json({ ok: true });
});

app.delete('/api/tasks/:id', requireSession, (req, res) => {
    const id = String(req.params.id || '').slice(0, 80);
    const result = db.prepare('DELETE FROM tasks WHERE id = ? AND user_id = ?').run(id, req.userId);
    if (result.changes === 0) return res.status(404).json({ error: 'ไม่พบรายการงาน' });
    res.json({ ok: true });
});

app.use(express.static(path.resolve('2-web-dashboard')));
app.use('/api', (_req, res) => res.status(404).json({ error: 'ไม่พบเส้นทาง API' }));
app.use((err, _req, res, _next) => {
    console.error('[Server Error]', err.message);
    res.status(500).json({ error: 'เกิดข้อผิดพลาดภายในระบบ' });
});

const intervalHours = Math.max(1, Number(process.env.SYNC_INTERVAL_HOURS || 3));
async function runScheduledSyncAll() {
    const users = db.prepare('SELECT id, ical_url_enc FROM users WHERE ical_url_enc IS NOT NULL').all();
    for (const u of users) {
        try {
        await syncUserIcal(db, u.id, decryptText(u.ical_url_enc));
        } catch (err) {
        console.error(`[iCal Sync] user=${u.id.slice(0, 8)}:`, err.message);
        }
    }
}

const port = Number(process.env.PORT || 3000);
app.listen(port, '127.0.0.1', () => {
    console.log(`MyCourseSync Multi-User API running on 127.0.0.1:${port}`);
    runScheduledSyncAll();
    setInterval(runScheduledSyncAll, intervalHours * 60 * 60 * 1000);
});
