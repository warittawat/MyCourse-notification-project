const THAI_MONTHS = ['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
const toDateKey = (iso) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Asia/Bangkok' });


window.renderCalendar = (state, onSelectDate) => {
    const grid = document.getElementById('calDaysGrid');
    document.getElementById('calMonthTitle').textContent = `🗓️ ตารางปฏิทิน — ${THAI_MONTHS[state.viewMonth]} ${state.viewYear}`;
    grid.replaceChildren();

    const first = new Date(state.viewYear, state.viewMonth, 1);
    const offset = (first.getDay() + 6) % 7;
    const days = new Date(state.viewYear, state.viewMonth + 1, 0).getDate();
    const todayKey = toDateKey(new Date().toISOString());

    // 1) เติมช่องว่างก่อนวันที่ 1
    for (let i = 0; i < offset; i++) {
        const empty = document.createElement('div');
        empty.className = 'cal-cell other-month';
        grid.appendChild(empty);
    }

    // 2) วาดวันที่ 1 ถึงวันสุดท้ายของเดือน
    const MAX_VISIBLE = 2; // แสดงสูงสุด 2 รายการต่อช่อง ที่เหลือซ่อนไว้

    for (let d = 1; d <= days; d++) {
        const key = `${state.viewYear}-${String(state.viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
        const cell = document.createElement('div');
        cell.className = `cal-cell${key === todayKey ? ' today' : ''}${key === state.selectedDate ? ' selected' : ''}`;

        const num = document.createElement('span');
        num.className = 'cal-date-num';
        num.textContent = String(d);
        cell.appendChild(num);

        const events = state.tasks.filter((t) =>
            toDateKey(t.due_at) === key && (state.course === 'all' || t.course_code === state.course)
        );

        // แสดงแค่ 2 อันแรก
        const visibleEvents = events.slice(0, MAX_VISIBLE);
        const hiddenCount = events.length - visibleEvents.length;

        for (const ev of visibleEvents) {
            const tag = document.createElement('div');
            const typeKey = ev.type || ev.category || 'task';
            tag.className = `cal-event ${typeKey}`;
            const label = ev.course_code ? `${ev.course_code}: ${ev.title || ''}` : (ev.title || '');
            tag.textContent = label;
            tag.title = label; // เอาเมาส์ชี้แล้วดูชื่อเต็มได้
            cell.appendChild(tag);
        }

        // ถ้าเกิน 2 รายการ ให้โชว์ปุ่มกดดูรายละเอียด
        if (hiddenCount > 0) {
            const moreBtn = document.createElement('button');
            moreBtn.type = 'button';
            moreBtn.className = 'cal-more-btn';
            moreBtn.textContent = `+${hiddenCount} ดูรายละเอียด`;
            moreBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                state.selectedDate = key;
                window.renderCalendar(state);
                renderAll(); // ⚠️ เช็กชื่อฟังก์ชันวาดรายการด้านล่างในไฟล์ของคุณ
                document.querySelector('.task-list, #taskList')?.scrollIntoView({
                    behavior: 'smooth',
                    block: 'nearest',
                });
            });
            cell.appendChild(moreBtn);
        }

        // กดที่ช่องวันเพื่อกรองรายการด้านล่าง
        cell.addEventListener('click', () => {
            state.selectedDate = key;
            window.renderCalendar(state);
            renderAll(); // ⚠️ เช็กชื่อฟังก์ชันวาดรายการด้านล่างในไฟล์ของคุณ
        });
        grid.appendChild(cell);
    }
        // 3) เติมช่องว่างท้ายตารางให้ครบ 42 ช่อง (6 แถวคงที่ทุกเดือน)
    const trailing = 42 - (offset + days);
    for (let i = 0; i < trailing; i++) {
        const empty = document.createElement('div');
        empty.className = 'cal-cell other-month';
        grid.appendChild(empty);
    }
};
