import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';

const MAX_ICS_BYTES = 2 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 15_000;
const MANUAL_COOLDOWN_MS = 60_000;
const userCooldowns = new Map();

function isPrivateIp(ip) {
    if (net.isIPv4(ip)) {
        const [a, b] = ip.split('.').map(Number);
        return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
    }
    const low = ip.toLowerCase();
    return low === '::1' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe80');
}

export async function validateIcalUrl(rawUrl) {
    let url;
    try {
        url = new URL(String(rawUrl || '').trim());
    } catch {
        throw new Error('รูปแบบลิงก์ .ics ไม่ถูกต้อง');
    }
    if (url.protocol !== 'https:') throw new Error('ลิงก์ .ics ต้องใช้ https:// เท่านั้น');
    if (url.username || url.password) throw new Error('ห้ามใส่ชื่อผู้ใช้หรือรหัสผ่านใน URL');

    const { address } = await dns.lookup(url.hostname);
    if (isPrivateIp(address)) throw new Error('ไม่อนุญาตให้เชื่อมต่อที่อยู่เครือข่ายภายใน');
    return url;
}

function detectType(text) {
    if (/quiz|แบบทดสอบ/i.test(text)) return 'quiz';
    if (/exam|midterm|final|สอบ/i.test(text)) return 'exam';
    return 'assignment';
}

function unescapeIcal(str = '') {
    return str.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim();
}

function parseIcalDate(raw = '') {
    const clean = raw.trim();
    const dt = clean.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
    if (dt) {
        const [, y, m, d, H, M, S, z] = dt;
        const date = new Date(`${y}-${m}-${d}T${H}:${M}:${S}${z ? 'Z' : '+07:00'}`);
        return Number.isNaN(date.getTime()) ? null : date.toISOString();
    }
    const day = clean.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (day) {
        const [, y, m, d] = day;
        const date = new Date(`${y}-${m}-${d}T23:59:00+07:00`);
        return Number.isNaN(date.getTime()) ? null : date.toISOString();
    }
    return null;
}

export function parseMoodleIcs(icsText, userId) {
    const lines = String(icsText || '')
        .replace(/\r\n[ \t]/g, '')
        .replace(/\n[ \t]/g, '')
        .split(/\r?\n/);

    const tasks = [];
    let current = null;
    const userPrefix = userId.slice(0, 8);

    for (const line of lines) {
        if (line === 'BEGIN:VEVENT') { current = {}; continue; }
        if (line === 'END:VEVENT') {
        if (current) {
            const title = unescapeIcal(current.SUMMARY).slice(0, 150);
            const dueAt = parseIcalDate(current.DTEND || current.DTSTART);
            if (title && dueAt) {
            const uidHash = crypto.createHash('sha256')
                .update(`${userId}:${current.UID || `${title}-${dueAt}`}`)
                .digest('hex')
                .slice(0, 24);
            const courseCode = (unescapeIcal(current.CATEGORIES).split(/[, ]+/)[0] || 'MOODLE').slice(0, 30);

            tasks.push({
                id: `ical-${userPrefix}-${uidHash}`,
                user_id: userId,
                course_code: courseCode,
                title,
                type: detectType(`${title} ${unescapeIcal(current.DESCRIPTION)}`),
                due_at: dueAt,
                source: 'moodle-ical',
            });
            }
        }
        current = null;
        continue;
        }
        if (!current) continue;
        const colon = line.indexOf(':');
        if (colon === -1) continue;
        const key = line.slice(0, colon).split(';')[0].toUpperCase();
        if (['UID', 'SUMMARY', 'DESCRIPTION', 'CATEGORIES', 'DTSTART', 'DTEND'].includes(key)) {
        current[key] = line.slice(colon + 1);
        }
    }
    return tasks;
}

export async function syncUserIcal(db, userId, icalUrl, { respectCooldown = false } = {}) {
    if (!icalUrl) throw new Error('ยังไม่ได้บันทึกลิงก์ปฏิทิน .ics ของคุณ');
    const parsedUrl = await validateIcalUrl(icalUrl);

    const prev = userCooldowns.get(userId) || 0;
    if (respectCooldown && Date.now() - prev < MANUAL_COOLDOWN_MS) {
        const waitSec = Math.ceil((MANUAL_COOLDOWN_MS - (Date.now() - prev)) / 1000);
        throw new Error(`เพิ่งซิงก์ไปเมื่อสักครู่ กรุณารออีก ${waitSec} วินาที`);
    }
    userCooldowns.set(userId, Date.now());

    const res = await fetch(parsedUrl, {
        redirect: 'error',
        headers: { 'User-Agent': 'MyCourseSync-Calendar/2.3' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`ดึงไฟล์ปฏิทินไม่สำเร็จ (HTTP ${res.status})`);
    if (Number(res.headers.get('content-length') || 0) > MAX_ICS_BYTES) {
        throw new Error('ไฟล์ปฏิทินมีขนาดใหญ่เกินกำหนด');
    }

    const rawText = await res.text();
    if (rawText.length > MAX_ICS_BYTES || !rawText.includes('BEGIN:VCALENDAR')) {
        throw new Error('ข้อมูลที่ได้รับไม่ใช่ไฟล์ปฏิทิน .ics ที่ถูกต้อง');
    }

    const tasks = parseMoodleIcs(rawText, userId).slice(0, 300);
    const upsert = db.prepare(`
        INSERT INTO tasks (id, user_id, course_code, title, type, due_at, source)
        VALUES (@id, @user_id, @course_code, @title, @type, @due_at, @source)
        ON CONFLICT(id) DO UPDATE SET
        course_code = excluded.course_code,
        title = excluded.title,
        type = excluded.type,
        due_at = excluded.due_at,
        updated_at = datetime('now')
        WHERE tasks.user_id = excluded.user_id
    `);

    const nowIso = new Date().toISOString();
    const commit = db.transaction((list) => {
        for (const item of list) upsert.run(item);
        db.prepare('UPDATE users SET last_sync = ? WHERE id = ?').run(nowIso, userId);
    });

    commit(tasks);
    return { synced: tasks.length, lastSync: nowIso };
}