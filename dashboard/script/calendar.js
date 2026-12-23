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

    for (let i = 0; i < offset; i++) {
        const empty = document.createElement('div');
        empty.className = 'cal-cell other-month';
        grid.appendChild(empty);
    }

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

        for (const ev of events) {
        const hoursLeft = (new Date(ev.due_at) - Date.now()) / 36e5;
        const tone = ev.is_done ? 'done' : ev.type === 'exam' ? 'exam' : hoursLeft <= 24 ? 'urgent' : ev.type === 'quiz' ? 'soon' : 'normal';
        const pill = document.createElement('div');
        pill.className = `cal-event-pill ${tone}`;
        pill.textContent = `${ev.course_code}: ${ev.title}`;
        cell.appendChild(pill);
        }

        cell.addEventListener('click', () => onSelectDate(state.selectedDate === key ? null : key));
        grid.appendChild(cell);
    }
};
