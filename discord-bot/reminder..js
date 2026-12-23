import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, PermissionFlagsBits } from 'discord.js';

const formatTH = (iso) =>
    new Date(iso).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' });

async function sendToTarget(client, task, embed, row) {
    if (task.discord_channel_id) {
        const channel = await client.channels.fetch(task.discord_channel_id);
        if (!channel || !channel.isTextBased() || !channel.guild) {
        throw new Error('ไม่พบช่องข้อความที่กำหนดไว้');
        }
        const member = await channel.guild.members.fetch(task.discord_user_id);
        const sendPerm = channel.isThread()
        ? PermissionFlagsBits.SendMessagesInThreads
        : PermissionFlagsBits.SendMessages;
        const perms = channel.permissionsFor(member);
        if (!perms?.has(PermissionFlagsBits.ViewChannel) || !perms?.has(sendPerm)) {
        throw new Error('ผู้ใช้ไม่มีสิทธิ์ส่งข้อความในช่องที่ตั้งไว้');
        }
        await channel.send({
        content: `<@${task.discord_user_id}>`,
        embeds: [embed],
        components: [row],
        allowedMentions: { users: [task.discord_user_id] },
        });
        return;
    }

    const user = await client.users.fetch(task.discord_user_id);
    await user.send({ embeds: [embed], components: [row] });
}

export async function runReminderCheck(client, db) {
    const now = Date.now();
    const pending = db.prepare(`
        SELECT t.*, u.discord_user_id, u.discord_channel_id
        FROM tasks t
        JOIN users u ON u.id = t.user_id
        WHERE t.is_done = 0 AND u.discord_user_id IS NOT NULL
    `).all();

    for (const task of pending) {
        const hoursLeft = (new Date(task.due_at).getTime() - now) / 36e5;
        if (hoursLeft <= 0 || hoursLeft > 24) continue;

        let alert = null;
        if (hoursLeft <= 3 && !task.reminded_3h) {
        alert = { flag: '3h', color: 0xdc2626, label: '🚨 ด่วน! เหลือไม่ถึง 3 ชม.' };
        } else if (hoursLeft <= 24 && !task.reminded_24h) {
        alert = { flag: '24h', color: 0xd97706, label: '⏰ เตือนล่วงหน้า 24 ชม.' };
        }
        if (!alert) continue;

        try {
        const embed = new EmbedBuilder()
            .setColor(alert.color)
            .setTitle(`${alert.label} — ${task.course_code}`)
            .setDescription(`**${task.title}**\nกำหนดส่ง: \`${formatTH(task.due_at)}\``);

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`done:${task.id}`).setLabel('✅ ทำแล้ว').setStyle(ButtonStyle.Success)
        );

        await sendToTarget(client, task, embed, row);

        if (alert.flag === '3h') {
            db.prepare('UPDATE tasks SET reminded_3h = 1 WHERE id = ? AND user_id = ?').run(task.id, task.user_id);
        } else {
            db.prepare('UPDATE tasks SET reminded_24h = 1 WHERE id = ? AND user_id = ?').run(task.id, task.user_id);
        }
        } catch (err) {
        console.error(`[Notify Skip] user=${task.user_id.slice(0, 8)}:`, err.message);
        }
    }
}
