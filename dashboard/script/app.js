const $ = (id) => document.getElementById(id);
const now = new Date();
const state = {
    user: null,
    tasks: [],
    type: 'all',
    course: 'all',
    selectedDate: null,
    viewYear: now.getFullYear(),
    viewMonth: now.getMonth(),
};

// const toDateKey = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' });
const formatDue = (iso) => new Date(iso).toLocaleString('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'medium', timeStyle: 'short' });

function showToast(msg) {
    const el = $('toast');
    el.textContent = msg;
    el.classList.remove('is-hidden');
    clearTimeout(showToast.t);
    showToast.t = setTimeout(() => el.classList.add('is-hidden'), 3000);
}

function updateUserHeader() {
    const u = state.user;
    $('userBadge').classList.toggle('is-hidden', !u);
    if (!u) return;

    $('userBadge').textContent = `@${u.username}`;
    $('icalStatusChip').textContent = u.hasIcal ? 'เชื่อมต่อแล้ว ✓' : 'ยังไม่เชื่อมต่อ';
    $('icalStatusChip').className = `chip ${u.hasIcal ? 'chip-ok' : 'chip-purple'}`;
    $('discordLinkStatus').textContent = u.discordLinked
        ? '● สถานะการเชื่อมบัญชี: เชื่อม Discord แล้ว ✓'
        : '● สถานะการเชื่อมบัญชี: ยังไม่ได้เชื่อม';
    $('discordChannelInput').value = u.discordChannelId || '';
    $('discordModeBadge').textContent = u.discordChannelId
        ? `ปลายทาง: ช่อง ${u.discordChannelId}`
        : 'ปลายทาง: DM ส่วนตัว';
}

function updateCourseSelectors() {
    const codes = [...new Set(state.tasks.map((t) => t.course_code))].sort();
    const select = $('courseFilter');
    const prev = state.course;

    select.replaceChildren();
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = `ทุกวิชาใน MyCourse (${codes.length} วิชา)`;
    select.appendChild(allOpt);

    const badges = $('courseBadges');
    badges.replaceChildren();

    codes.forEach((code) => {
        const opt = document.createElement('option');
        opt.value = code;
        opt.textContent = code;
        select.appendChild(opt);

        const tag = document.createElement('span');
        tag.className = 'course-sync-tag';
        tag.textContent = `✓ ${code}`;
        badges.appendChild(tag);
    });

    select.value = codes.includes(prev) ? prev : 'all';
    state.course = select.value;
    }

    function renderTaskRow(task) {
    const hoursLeft = (new Date(task.due_at) - Date.now()) / 36e5;
    const urgency = task.is_done ? 'done' : hoursLeft <= 24 ? 'urgent' : hoursLeft <= 72 ? 'soon' : '';

    const card = document.createElement('div');
    card.className = `task-card ${urgency}`;

    const info = document.createElement('div');
    info.className = 'task-info';

    const title = document.createElement('div');
    title.className = 'task-title';
    title.textContent = `[${task.course_code}] ${task.title}`;

    const meta = document.createElement('div');
    meta.className = 'task-meta';
    meta.textContent = `กำหนดส่ง: ${formatDue(task.due_at)}`;

    const actions = document.createElement('div');
    actions.className = 'task-actions';

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `${task.is_done ? 'btn-ghost' : 'btn-primary'} btn-xs`;
    btn.textContent = task.is_done ? '↩️ เลิกทำ' : '✅ ทำแล้ว';
    btn.addEventListener('click', async () => {
        await window.Api.toggleTask(task.id);
        await refreshData();
        showToast(task.is_done ? 'คืนสถานะงานค้างแล้ว' : 'บันทึก "ทำแล้ว" ซิงก์กับ Discord Bot แล้ว');
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn-xs btn-delete';
    delBtn.textContent = '🗑️ ลบ';
    delBtn.addEventListener('click', async () => {
        const confirmed = await showConfirmModal({
            title: 'ยืนยันการลบงาน',
            itemName: task.title || 'รายการงานนี้',
            confirmText: 'ลบงาน',
            cancelText: 'ยกเลิก',
        });
        if (!confirmed) return;
        delBtn.disabled = true;
        try {
            await window.Api.deleteTask(task.id);
            await refreshData();
            showToast('ลบรายการงานแล้ว');
        } catch (err) {
            delBtn.disabled = false;
            showToast(err.message);
        }
    });

    // actions.appendChild(btn);
    // actions.appendChild(delBtn);
    // card.appendChild(actions);

    info.append(title, meta);
    actions.append(btn, delBtn);
    card.append(info, actions);
    return card;
}

function showConfirmModal({
    title = 'ยืนยันการลบงาน',
    itemName = '',
    message = 'ต้องการลบรายการนี้ใช่ไหม?',
    confirmText = 'ลบงาน',
    cancelText = 'ยกเลิก',
    } = {}) {
    return new Promise((resolve) => {
        const prevFocus = document.activeElement;
        const overlay = document.createElement('div');
        overlay.className = 'confirm-overlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');

        const box = document.createElement('div');
        box.className = 'confirm-box';

        const icon = document.createElement('div');
        icon.className = 'confirm-icon';
        icon.textContent = '🗑️';

        const heading = document.createElement('h3');
        heading.className = 'confirm-title';
        heading.textContent = title;

        const desc = document.createElement('p');
        desc.className = 'confirm-desc';
        if (itemName) {
        const strong = document.createElement('strong');
        strong.textContent = `"${itemName}"`;
        desc.append('ต้องการลบ ', strong, ' ออกจากรายการใช่ไหม?');
        } else {
        desc.textContent = message;
        }

        const actions = document.createElement('div');
        actions.className = 'confirm-actions';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'confirm-btn confirm-btn-cancel';
        cancelBtn.textContent = cancelText;

        const okBtn = document.createElement('button');
        okBtn.type = 'button';
        okBtn.className = 'confirm-btn confirm-btn-danger';
        okBtn.textContent = confirmText;

        actions.append(cancelBtn, okBtn);
        box.append(icon, heading, desc, actions);
        overlay.appendChild(box);
        document.body.appendChild(overlay);

        let closed = false;
        const onKeyDown = (e) => {
        if (e.key === 'Escape') close(false);
        };
        const close = (result) => {
        if (closed) return;
        closed = true;
        document.removeEventListener('keydown', onKeyDown);
        overlay.remove();
        prevFocus?.focus?.();
        resolve(result);
        };

        cancelBtn.addEventListener('click', () => close(false));
        okBtn.addEventListener('click', () => close(true));
        overlay.addEventListener('click', (e) => {
        if (e.target === overlay) close(false);
        });
        document.addEventListener('keydown', onKeyDown);

        cancelBtn.focus();
    });
}

function renderAll() {
    window.renderCalendar(state, (dateKey) => {
        state.selectedDate = dateKey;
        renderAll();
    });

    const list = $('taskList');
    list.replaceChildren();

    $('todoSectionTitle').textContent = state.selectedDate
        ? `📋 รายการที่ต้องทำ — ${state.selectedDate}`
        : '📋 รายการที่ต้องทำคร่าวๆ';
    $('resetDateFilterBtn').classList.toggle('is-hidden', !state.selectedDate);

    const filtered = state.tasks.filter((t) =>
        (state.type === 'all' || t.type === state.type) &&
        (state.course === 'all' || t.course_code === state.course) &&
        (!state.selectedDate || toDateKey(t.due_at) === state.selectedDate)
    );

    if (filtered.length === 0) {
        const empty = document.createElement('div');
        empty.className = 'task-empty';
        empty.textContent = 'ไม่มีรายการงานในเงื่อนไขที่เลือก 🎉';
        list.appendChild(empty);
    } else {
        filtered.forEach((t) => list.appendChild(renderTaskRow(t)));
    }

    const pending = state.tasks.filter((t) => !t.is_done);
    $('kpiPending').textContent = `${pending.length} รายการ`;
    $('kpiUrgent').textContent = `${pending.filter((t) => (new Date(t.due_at) - Date.now()) / 36e5 <= 24).length} รายการ`;
    $('kpiExams').textContent = `${pending.filter((t) => t.type === 'quiz' || t.type === 'exam').length} รายการ`;
    $('kpiDone').textContent = `${state.tasks.filter((t) => t.is_done).length} รายการ`;
}

async function refreshData() {
    const { tasks, lastSync } = await window.Api.getTasks();
    state.tasks = tasks;
    $('syncLabel').textContent = lastSync ? `ซิงก์ .ics ล่าสุด ${formatDue(lastSync)}` : 'รอวางลิงก์ .ics จาก Moodle';
    updateCourseSelectors();
    renderAll();
}

async function bootstrap() {
    const res = await window.Api.me();
    state.user = res.authenticated ? res.user : null;
    $('authOverlay').classList.toggle('is-hidden', res.authenticated);
    updateUserHeader();
    if (res.authenticated) await refreshData();
}

function switchAuthTab(mode) {
    const isLogin = mode === 'login';
    $('tabLogin').classList.toggle('active', isLogin);
    $('tabRegister').classList.toggle('active', !isLogin);
    $('loginForm').classList.toggle('is-hidden', !isLogin);
    $('registerForm').classList.toggle('is-hidden', isLogin);
    $('authError').textContent = '';
}

function copyText(text, msg) {
    navigator.clipboard?.writeText(text).then(() => showToast(msg)).catch(() => showToast('ไม่สามารถคัดลอกได้'));
}

// Event Listeners
$('addDateInput').value = toDateKey(now.toISOString());
$('tabLogin').addEventListener('click', () => switchAuthTab('login'));
$('tabRegister').addEventListener('click', () => switchAuthTab('register'));

$('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('authError').textContent = '';
    try {
        await window.Api.login($('loginUsername').value.trim(), $('loginPassword').value);
        $('loginPassword').value = '';
        await bootstrap();
    } catch (err) {
        $('authError').textContent = err.message;
    }
});

$('registerForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    $('authError').textContent = '';
    try {
        await window.Api.register($('regUsername').value.trim(), $('regPassword').value);
        $('regPassword').value = '';
        await bootstrap();
        showToast('สมัครสมาชิกและเข้าสู่ระบบสำเร็จ!');
    } catch (err) {
        $('authError').textContent = err.message;
    }
});

$('logoutBtn').addEventListener('click', async () => {
    await window.Api.logout();
    state.tasks = [];
    state.user = null;
    $('linkCodeBox').classList.add('is-hidden');
    await bootstrap();
});

$('icalForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    showToast('กำลังตรวจสอบและดึงปฏิทิน .ics...');
    try {
        const res = await window.Api.saveIcalUrl($('icalUrlInput').value.trim());
        $('icalUrlInput').value = '';
        await bootstrap();
        showToast(`บันทึกและซิงก์สำเร็จ! พบ ${res.synced} รายการ`);
    } catch (err) {
        showToast(`⚠️ ${err.message}`);
    }
});

async function triggerSync() {
    showToast('กำลังดึงปฏิทิน .ics จาก Moodle...');
    try {
        const res = await window.Api.syncMoodle();
        await refreshData();
        showToast(`ซิงก์สำเร็จ! พบ ${res.synced} รายการ`);
    } catch (err) {
        showToast(`⚠️ ${err.message}`);
    }
}

$('navSyncBtn').addEventListener('click', triggerSync);
$('sideSyncBtn').addEventListener('click', triggerSync);

$('manualAddForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await window.Api.addTask({
        course_code: $('addCourse').value.trim(),
        title: $('addTitle').value.trim(),
        type: $('addType').value,
        due_at: `${$('addDateInput').value}T23:59:00+07:00`,
    });
    $('addTitle').value = '';
    await refreshData();
    showToast('เพิ่มงานลงปฏิทินส่วนตัวเรียบร้อย!');
});

$('genLinkCodeBtn').addEventListener('click', async () => {
    try {
        const { code } = await window.Api.createDiscordCode();
        $('linkCodeText').textContent = `/link code:${code}`;
        $('linkCodeBox').classList.remove('is-hidden');
        showToast('สร้างรหัสเชื่อม Discord แล้ว (ใช้ได้ใน 10 นาที)');
    } catch (err) {
        showToast(`⚠️ ${err.message}`);
    }
});

$('copyLinkCmdBtn').addEventListener('click', () => copyText($('linkCodeText').textContent, 'คัดลอกคำสั่ง /link แล้ว'));

// บันทึก Channel ID หรือสลับกลับเป็น DM ส่วนตัว
async function saveChannelSetting(channelId) {
    try {
        const res = await window.Api.saveDiscordChannel(channelId);
        if (state.user) state.user.discordChannelId = res.discordChannelId || '';
        updateUserHeader();
        showToast(res.mode === 'channel'
        ? `✅ บันทึกช่องแจ้งเตือน #${res.channelName || res.discordChannelId} แล้ว!`
        : '↩️ เปลี่ยนกลับเป็นส่งแจ้งเตือนเข้า DM ส่วนตัวแล้ว');
    } catch (err) {
        showToast(`⚠️ ${err.message}`);
    }
}

$('discordChannelForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    await saveChannelSetting($('discordChannelInput').value.trim());
});

$('useDmBtn').addEventListener('click', async () => {
    await saveChannelSetting('');
});

$('testDiscordBtn').addEventListener('click', async () => {
    try {
        const res = await window.Api.sendDiscordTest();
        showToast(res.mode === 'channel'
        ? '🔔 ส่งข้อความทดสอบเข้าช่อง Discord ที่เลือกแล้ว!'
        : '🔔 ส่งข้อความทดสอบเข้า DM ส่วนตัวแล้ว!');
    } catch (err) {
        showToast(`⚠️ ${err.message}`);
    }
});

$('prevMonthBtn').addEventListener('click', () => {
    if (--state.viewMonth < 0) { state.viewMonth = 11; state.viewYear--; }
    renderAll();
});
$('nextMonthBtn').addEventListener('click', () => {
    if (++state.viewMonth > 11) { state.viewMonth = 0; state.viewYear++; }
    renderAll();
});
$('todayMonthBtn').addEventListener('click', () => {
    const today = new Date();
    state.viewYear = today.getFullYear();
    state.viewMonth = today.getMonth();
    state.selectedDate = null;
    renderAll();
});

$('resetDateFilterBtn').addEventListener('click', () => { state.selectedDate = null; renderAll(); });
$('courseFilter').addEventListener('change', (e) => { state.course = e.target.value; renderAll(); });

document.querySelectorAll('.filter-pill').forEach((btn) =>
    btn.addEventListener('click', () => {
        document.querySelectorAll('.filter-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        state.type = btn.dataset.type;
        renderAll();
    })
);

document.querySelectorAll('[data-copy-cmd]').forEach((btn) =>
    btn.addEventListener('click', () => copyText(btn.dataset.copyCmd, `คัดลอกคำสั่ง ${btn.dataset.copyCmd} แล้ว`))
);

$('themeToggle').addEventListener('click', () => {
    const root = document.documentElement;
    const toDark = root.getAttribute('data-theme') === 'light';
    root.setAttribute('data-theme', toDark ? 'dark' : 'light');
    $('themeToggle').textContent = toDark ? '🌙 โหมดมืด' : '☀️ โหมดสว่าง';
});

async function deleteTask(id) {
    const res = await fetch(`/api/tasks/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
    });
    if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || 'ลบงานไม่สำเร็จ');
    }
    return res.json();
}

bootstrap();
