import crypto from 'node:crypto';
import readline from 'node:readline/promises';

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const pw = await rl.question('ตั้งรหัสผ่านเข้าหน้า Dashboard (อย่างน้อย 10 ตัว): ');
rl.close();

if (pw.length < 10) {
    console.error('รหัสผ่านสั้นเกินไป กรุณาตั้งอย่างน้อย 10 ตัวอักษร');
    process.exit(1);
}

const salt = crypto.randomBytes(16).toString('hex');
const hash = crypto.scryptSync(pw, salt, 64).toString('hex');
console.log(`\nนำบรรทัดนี้ไปใส่ในไฟล์ .env:\nADMIN_PASSWORD_HASH=${salt}:${hash}\n`);