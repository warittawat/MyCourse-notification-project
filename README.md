"# MyCourse-notification-project" 
โปรเจคนี้มีเป้าหมายเพื่อใช้ส่วนตัวและภายในกลุ่มเพื่อนเท่านั้น ไม่ได้มีเจตนาจะเปิดเผยเนื้อหาการสอนทุกประการ

-------------- ถ้าจะsetup ใหม่หมดเลย-------------------
## โครงสร้างโปรเจกต์
```text
├── back-end/        # Express API, SQLite Database และ Auth
├── dashboard/       # หน้าเว็บ HTML / CSS / JS
├── discord-bot/     # ตัวบอท Discord, ตัวลงทะเบียนคำสั่ง และระบบแจ้งเตือน
├── ical-sync/       # ตัวดึงและแปลงไฟล์ปฏิทิน .ics
├── .env.example     # ตัวอย่างไฟล์ตั้งค่าตัวแปรแวดล้อม
├── .gitignore
└── package.json
```

## สิ่งที่ต้องเตรียมก่อนติดตั้ง
1. **Node.js** (แนะนำเวอร์ชัน LTS)
2. **Discord Application & Bot** จาก [Discord Developer Portal](https://discord.com/developers/applications)
3. **ลิงก์ Moodle iCalendar (`.ics`)** ของแต่ละบัญชีผู้ใช้

---

## วิธีติดตั้งและใช้งานสำหรับผู้ใช้ใหม่

### 1. ดึงโค้ดและติดตั้งแพ็กเกจ
```bash
git clone <URL_ของ_Repository_นี้>
cd MyCourse-notification-project
npm install
```

### 2. สร้างและตั้งค่าไฟล์ `.env`
คัดลอกไฟล์ `.env.example` เป็น `.env` (บน Windows CMD ใช้ `copy .env.example .env` หรือ macOS/Linux ใช้ `cp .env.example .env`) แล้วกรอกค่าต่อไปนี้:

- **`SESSION_SECRET`** และ **`ENCRYPTION_KEY`** — รันคำสั่งนี้ **2 ครั้ง** เพื่อสุ่มค่าคนละชุด (ห้ามใช้ค่าเดียวกัน):
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
- **`DISCORD_BOT_TOKEN`** และ **`DISCORD_CLIENT_ID`** — นำมาจากหน้าแอปใน Discord Developer Portal
  - `DISCORD_CLIENT_ID`: เมนู **General Information** → **Application ID**
  - `DISCORD_BOT_TOKEN`: เมนู **Bot** → **Reset Token** แล้วคัดลอกมาวาง

> ⚠️ **คำเตือน:** ห้าม commit หรือแชร์ไฟล์ `.env` และ `mycourse.db*` ขึ้น GitHub เด็ดขาด

### 3. เชิญบอทเข้าเซิร์ฟเวอร์ Discord
1. ใน Discord Developer Portal ไปที่ **OAuth2** → **URL Generator**
2. ติ๊ก **Scopes:** `bot` และ `applications.commands`
3. ติ๊กสิทธิ์บอทที่จำเป็น (เช่น `View Channels`, `Send Messages`, `Send Messages in Threads`, `Embed Links`, `Read Message History`)
4. เปิดลิงก์ที่ระบบสร้างขึ้นเพื่อเชิญบอทเข้าเซิร์ฟเวอร์ที่ต้องการ

### 4. ลงทะเบียน Slash Commands (ทำครั้งแรกหรือเมื่อแก้คำสั่ง)
```bash
npm run command
```

### 5. รันระบบ (เปิด 2 เทอร์มินัลคู่กันจากโฟลเดอร์ root)
- **เทอร์มินัลที่ 1 (Web & API):**
  ```bash
  npm run api
  ```
- **เทอร์มินัลที่ 2 (Discord Bot):**
  ```bash
  npm run bot
  ```

### 6. ตั้งค่าบัญชีและเชื่อม Discord บนหน้าเว็บ
1. เปิดเบราว์เซอร์ไปที่ `http://127.0.0.1:3000` แล้วสมัครสมาชิก / เข้าสู่ระบบ
2. วางลิงก์ **Moodle iCalendar (`.ics`)** แล้วบันทึก/ซิงก์
3. กดปุ่มขอรหัสเชื่อมบัญชี Discord แล้วนำคำสั่ง `/link code:xxxxxx` ไปพิมพ์ใน Discord
4. เลือกปลายทางแจ้งเตือน:
   - **ช่องในเซิร์ฟเวอร์:** เปิด Developer Mode ใน Discord → คลิกขวาช่องข้อความ (หรือ Thread) → Copy Channel ID มาวาง → กดบันทึก
   - **DM ส่วนตัว:** เว้นช่อง Channel ID ว่างไว้ (หรือกดปุ่มสลับกลับเป็นส่งเข้า DM)
5. กดปุ่ม **ทดสอบส่งข้อความ** เพื่อยืนยันว่าบอทส่งได้จริง

---

## การแก้ไขปัญหาเบื้องต้น
- **ขึ้น `ยังไม่ได้ตั้งค่า DISCORD_BOT_TOKEN ในไฟล์ .env`:** เช็กว่าไฟล์ `.env` วางอยู่คู่กับ `package.json`, กดบันทึกไฟล์แล้ว และปิด (`Ctrl + C`) แล้วรัน `npm run api` ใหม่
- **พอร์ต `3000` ถูกใช้งานอยู่ (`EADDRINUSE`):** ปิดโปรเซสเก่าที่ค้างพอร์ต `3000` ก่อนรันใหม่ (Windows: `netstat -ano | findstr :3000` แล้ว `taskkill /PID <PID> /F` / Linux & macOS: `lsof -i :3000` แล้ว `kill -9 <PID>`)
- **ขึ้น `ทำรายการบ่อยเกินไป กรุณารอสักครู่`:** ระบบจำกัดความถี่การเรียกซิงก์/ตั้งค่า Discord (สูงสุด 10 ครั้งต่อ 15 นาที) ให้รอสักครู่หรือรีสตาร์ท `npm run api`
- **เปลี่ยน `ENCRYPTION_KEY` ทีหลัง:** ลิงก์ `.ics` เดิมที่เข้ารหัสไว้ในฐานข้อมูลจะถอดรหัสไม่ได้ ให้เข้าไปบันทึกลิงก์ `.ics` ใหม่อีกครั้งบนหน้าเว็บ

## หมายเหตุและความปลอดภัย
- โปรเจกต์นี้พัฒนาเพื่อช่วยจัดการการเรียนส่วนตัว ไม่ใช่ระบบทางการของมหาวิทยาลัยหรือ Moodle
- ฐานข้อมูล `mycourse.db` จะถูกสร้างขึ้นอัตโนมัติบนเครื่องที่รัน (ไม่รวมอยู่ใน Repository)
- กรณีอัปโหลดขึ้นเซิร์ฟเวอร์สาธารณะ ควรใช้งานผ่าน HTTPS (Reverse Proxy เช่น Nginx หรือ Caddy) และไม่เปิดพอร์ต `3000` ออกสู่สาธารณะโดยตรง

---------------------- ใช้งานปกติ ---------------------------
1. เปิดลิงก์เว็บไซต์: `<URL_เว็บของคุณ>`
2. สมัครสมาชิกหรือเข้าสู่ระบบ
3. นำลิงก์ **Moodle iCalendar (`.ics`)** ของตัวเองมาวาง บันทึก และกดซิงก์
    3.1 <img width="271" height="55" alt="image" src="https://github.com/user-attachments/assets/3cf71179-3498-418c-9bbd-9601faafd4ab" />
    3.2 <img width="73" height="26" alt="image" src="https://github.com/user-attachments/assets/dbdf5d9a-1cad-482d-bcb3-bddbf85679a9" />
    3.3 <img width="249" height="233" alt="image" src="https://github.com/user-attachments/assets/4d64b13d-f574-4029-9e1b-31ec98e18182" />
4. กดขอรหัสเชื่อมบัญชี Discord บนหน้าเว็บ แล้วนำคำสั่ง `/link` พร้อมรหัสที่ได้ไปพิมพ์ใน Discord
    4.1 <img width="394" height="41" alt="image" src="https://github.com/user-attachments/assets/d03b210a-64e2-4cc2-adf8-d9910d8f4545" />
    4.2 <img width="158" height="31" alt="image" src="https://github.com/user-attachments/assets/99c02237-d199-4456-889c-c649d68adf93" />

6. เลือกช่องทางรับแจ้งเตือน:
   - **ช่องในเซิร์ฟเวอร์:** เปิด Developer Mode ใน Discord → คลิกขวาที่ช่อง → Copy Channel ID มาวางบนเว็บแล้วบันทึก
   - **แชทส่วนตัว (DM):** เว้นช่อง Channel ID ว่างไว้ *(ต้องอยู่ในเซิร์ฟเวอร์เดียวกับบอทอย่างน้อย 1 เซิร์ฟเวอร์เพื่อให้บอทส่ง DM ได้)*
7. กดปุ่มทดสอบส่งข้อความบนหน้าเว็บเพื่อยืนยันว่าใช้งานได้
