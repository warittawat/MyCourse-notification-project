import 'dotenv/config';
import { REST, Routes, SlashCommandBuilder } from 'discord.js';

const commands = [
    new SlashCommandBuilder()
        .setName('link')
        .setDescription('เชื่อมบัญชี Discord เข้ากับบัญชี MyCourseSync ของคุณ')
        .addStringOption((opt) => opt.setName('code').setDescription('รหัส 6 หลักจากหน้าเว็บ').setRequired(true)),
    new SlashCommandBuilder().setName('due').setDescription('ดูงานส่งและสอบที่ใกล้ถึงกำหนดของคุณ'),
    new SlashCommandBuilder().setName('week').setDescription('ดูงานทั้งหมดใน 7 วันข้างหน้าของคุณ'),
    new SlashCommandBuilder().setName('exams').setDescription('กรองเฉพาะ Quiz และตารางสอบของคุณ'),
    new SlashCommandBuilder().setName('refresh').setDescription('สั่งดึงปฏิทิน .ics ของคุณทันที'),
].map((c) => c.toJSON());

const rest = new REST({ version: '10' }).setToken(process.env.DISCORD_BOT_TOKEN);
await rest.put(Routes.applicationCommands(process.env.DISCORD_CLIENT_ID), { body: commands });
console.log('✅ ลงทะเบียน Slash Commands (Multi-User) เรียบร้อย');
