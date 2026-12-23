import 'dotenv/config';
import { Client, GatewayIntentBits, EmbedBuilder } from 'discord.js';
import db from '../4-backend-api/db.js';
import { decryptText } from '../4-backend-api/auth.js';
import { syncUserIcal } from '../1-moodle-ical-sync/sync-ical.js';
import { runReminderCheck } from './reminder.js';

const client = new Client({ intents: [GatewayIntentBits.Guilds] });

const formatTH = (iso) =>
    new Date(iso).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' });

const formatList = (rows) =>
    rows.length
        ? rows.map((t) => `• **[${t.course_code}]** ${t.title} — \`${formatTH(t.due_at)}\``).join('\n')
        : '🎉 ไม่มีงานค้างในช่วงนี้';

client.once('ready', () => {
    console.log(`🤖 Bot (Multi-User) ออนไลน์ในชื่อ ${client.user.tag}`);
    runReminderCheck(client, db).catch((e) => console.error('[Reminder]', e.message));
    setInterval(() => runReminderCheck(client, db).catch((e) => console.error('[Reminder]', e.message)), 15 * 60 * 1000);
});

client.on('interactionCreate', async (interaction) => {
    if (interaction.isChatInputCommand() && interaction.commandName === 'link') {
        const code = interaction.options.getString('code', true).trim().toUpperCase();
        const row = db.prepare('SELECT user_id, expires_at FROM discord_links WHERE code = ?').get(code);
        if (!row || row.expires_at < Date.now()) {
        return interaction.reply({ content: '⚠️ รหัสไม่ถูกต้องหรือหมดอายุแล้ว กรุณากดขอรหัสใหม่บนหน้าเว็บ', ephemeral: true });
        }

        const bind = db.transaction(() => {
        db.prepare('UPDATE users SET discord_user_id = NULL WHERE discord_user_id = ?').run(interaction.user.id);
        db.prepare('UPDATE users SET discord_user_id = ? WHERE id = ?').run(interaction.user.id, row.user_id);
        db.prepare('DELETE FROM discord_links WHERE code = ?').run(code);
        });
        bind();
        return interaction.reply({ content: '✅ เชื่อมบัญชีเรียบร้อย! กลับไปเลือกช่องแจ้งเตือนบนหน้าเว็บได้เลยครับ', ephemeral: true });
    }

    const user = db.prepare('SELECT id, ical_url_enc FROM users WHERE discord_user_id = ?').get(interaction.user.id);
    if (!user) {
        return interaction.reply({ content: '🔗 กรุณาเข้าสู่ระบบหน้าเว็บแล้วกดขอรหัสเชื่อมบัญชีด้วยคำสั่ง `/link` ก่อนใช้งานครับ', ephemeral: true });
    }

    // ตรวจ user_id เพื่อป้องกันคนอื่นกดปุ่มงานของคุณในแชทกลุ่ม (กัน IDOR)
    if (interaction.isButton() && interaction.customId.startsWith('done:')) {
        const taskId = interaction.customId.slice(5);
        const res = db.prepare("UPDATE tasks SET is_done = 1, updated_at = datetime('now') WHERE id = ? AND user_id = ?").run(taskId, user.id);
        if (res.changes === 0) return interaction.reply({ content: '⚠️ ไม่พบรายการงานของคุณ', ephemeral: true });
        return interaction.update({ content: '✅ บันทึก "ทำแล้ว" ซิงก์ไปที่หน้าเว็บของคุณเรียบร้อย!', components: [] });
    }

    if (!interaction.isChatInputCommand()) return;

    const nowIso = new Date().toISOString();
    const weekIso = new Date(Date.now() + 7 * 86400000).toISOString();

    if (interaction.commandName === 'due') {
        const rows = db.prepare('SELECT * FROM tasks WHERE user_id = ? AND is_done = 0 AND due_at >= ? ORDER BY due_at ASC LIMIT 8').all(user.id, nowIso);
        const embed = new EmbedBuilder().setColor(0x7c3aed).setTitle('📋 งานที่ใกล้ถึงกำหนดของคุณ').setDescription(formatList(rows));
        return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (interaction.commandName === 'week') {
        const rows = db.prepare('SELECT * FROM tasks WHERE user_id = ? AND is_done = 0 AND due_at BETWEEN ? AND ? ORDER BY due_at ASC').all(user.id, nowIso, weekIso);
        const embed = new EmbedBuilder().setColor(0x7c3aed).setTitle('🗓️ ภาพรวม 7 วันข้างหน้าของคุณ').setDescription(formatList(rows));
        return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (interaction.commandName === 'exams') {
        const rows = db.prepare("SELECT * FROM tasks WHERE user_id = ? AND is_done = 0 AND type IN ('quiz','exam') AND due_at >= ? ORDER BY due_at ASC").all(user.id, nowIso);
        const embed = new EmbedBuilder().setColor(0x2563eb).setTitle('🎓 รายการ Quiz และตารางสอบของคุณ').setDescription(formatList(rows));
        return interaction.reply({ embeds: [embed], ephemeral: true });
    }

    if (interaction.commandName === 'refresh') {
        await interaction.deferReply({ ephemeral: true });
        try {
        const icalUrl = decryptText(user.ical_url_enc);
        const res = await syncUserIcal(db, user.id, icalUrl, { respectCooldown: true });
        return interaction.editReply(`🔄 ซิงก์ปฏิทิน .ics สำเร็จ! อัปเดต **${res.synced} รายการ** (\`${formatTH(res.lastSync)}\`)`);
        } catch (err) {
        return interaction.editReply(`⚠️ ซิงก์ไม่สำเร็จ: ${err.message}`);
        }
    }
});

client.login(process.env.DISCORD_BOT_TOKEN);
