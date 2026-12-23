import crypto from 'node:crypto';

const COOKIE_NAME = 'mc_session';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function safeEqual(a = '', b = '') {
    const bufA = Buffer.from(String(a));
    const bufB = Buffer.from(String(b));
    return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}

export function hashPassword(password) {
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return `${salt}:${hash}`;
}

export function verifyPassword(password, storedHash) {
    const [salt, keyHex] = String(storedHash || '').split(':');
    if (!salt || !keyHex) return false;
    const derived = crypto.scryptSync(password, salt, 64).toString('hex');
    return safeEqual(derived, keyHex);
}

function getEncKey() {
    return crypto.createHash('sha256').update(process.env.ENCRYPTION_KEY).digest();
}

export function encryptText(plain) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', getEncKey(), iv);
    const enc = Buffer.concat([cipher.update(String(plain), 'utf8'), cipher.final()]);
    return `${iv.toString('hex')}:${cipher.getAuthTag().toString('hex')}:${enc.toString('hex')}`;
}

export function decryptText(payload) {
    if (!payload) return '';
    const [ivHex, tagHex, encHex] = String(payload).split(':');
    if (!ivHex || !tagHex || !encHex) return '';
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncKey(), Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    return Buffer.concat([decipher.update(Buffer.from(encHex, 'hex')), decipher.final()]).toString('utf8');
}

export function createSessionToken(userId, secret) {
    const payload = `${userId}.${Date.now() + SESSION_TTL_MS}`;
    const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    return `${payload}.${sig}`;
}

export function verifySessionToken(token, secret) {
    const parts = String(token || '').split('.');
    if (parts.length !== 3) return null;
    const [userId, exp, sig] = parts;
    if (!userId || !exp || !sig || Number(exp) < Date.now()) return null;
    const expected = crypto.createHmac('sha256', secret).update(`${userId}.${exp}`).digest('hex');
    return safeEqual(sig, expected) ? userId : null;
}

export function getCookie(req, name = COOKIE_NAME) {
    const raw = req.headers.cookie || '';
    const hit = raw.split(';').map((s) => s.trim()).find((s) => s.startsWith(`${name}=`));
    return hit ? decodeURIComponent(hit.slice(name.length + 1)) : '';
}

export function setSessionCookie(res, token) {
    const isProd = process.env.NODE_ENV === 'production';
    const attrs = [
        `${COOKIE_NAME}=${encodeURIComponent(token)}`,
        'HttpOnly',
        'SameSite=Strict',
        'Path=/',
        `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
        isProd ? 'Secure' : '',
    ].filter(Boolean);
    res.setHeader('Set-Cookie', attrs.join('; '));
}

export function clearSessionCookie(res) {
    res.setHeader('Set-Cookie', `${COOKIE_NAME}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
}

export function requireSession(req, res, next) {
    const userId = verifySessionToken(getCookie(req), process.env.SESSION_SECRET);
    if (!userId) return res.status(401).json({ error: 'กรุณาเข้าสู่ระบบก่อนใช้งาน' });
    req.userId = userId;
    next();
}
