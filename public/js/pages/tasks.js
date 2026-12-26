const PageTasks = (() => {
  let renderVersion = 0;

  async function render(el) {
    if (!el.querySelector('.tasks-page')) {
      el.innerHTML = `
        <div class="tasks-page">
          <div class="week-host"></div>
          <div class="schedule-week-controls">
            <label class="schedule-date-picker">Choose a date<input id="task-date" type="date" aria-label="Choose task date"></label>
          </div>
          <div class="tasks-date-content"></div>
        </div>
      `;
      el.querySelector('#task-date').addEventListener('change', (event) => {
        if (!event.currentTarget.value) return;
        AppState.date = event.currentTarget.value;
        render(el);
      });
    }

    const date = AppState.date;
    const version = ++renderVersion;
    // Tasks first: the server generates any due recurring tasks while answering this call.
    const tasks = await Api.get(`/tasks?date=${date}`);
    const [routines, recurring, schedule] = await Promise.all([
      Api.get('/templates?kind=tasks'),
      Api.get('/recurring').catch(() => []),
      Api.get(`/schedule?date=${date}`).catch(() => []),
    ]);
    if (version !== renderVersion) return;
    WeekStrip.attach(el.querySelector('.week-host'), 'tasks', date, 'tasks', (next) => {
      AppState.date = next;
      render(el);
    });
    el.querySelector('#task-date').value = date;
    const content = el.querySelector('.tasks-date-content');
    content.innerHTML = template(date, tasks, routines, recurring, schedule);
    content.classList.remove('date-content-enter');
    requestAnimationFrame(() => content.classList.add('date-content-enter'));
    wire(content, date, tasks, routines, el);
  }

  function template(date, tasks, routines, recurring = [], schedule = []) {
    const am = tasks.filter((t) => t.period === 'AM');
    const pm = tasks.filter((t) => t.period === 'PM');
    const done = tasks.filter((t) => t.done).length;
    const total = tasks.length;
    const progress = total ? Math.round((done / total) * 100) : 0;
    const pointsEarned = tasks.filter((t) => t.done).reduce((sum, t) => sum + Number(t.points || 0), 0);
    const pointsPossible = tasks.reduce((sum, t) => sum + Number(t.points || 0), 0);
    const taskSuggestions = [
      ...tasks.map((task) => task.title),
      ...recurring.map((task) => task.title),
      ...routines.flatMap((routine) => (routine.items || []).map((item) => item.title)),
      'Drink a glass of water',
      'Take a short walk',
      'Read for 10 minutes',
    ];

    return `
      <div class="panel task-summary-panel">
        <div class="panel-title">
          <h3>Task momentum</h3>
          <span class="count">${done}/${total} done</span>
        </div>
        <div class="task-summary-grid">
          <div class="summary-card">
            <span>Completed</span>
            <strong>${done}</strong>
          </div>
          <div class="summary-card">
            <span>Open</span>
            <strong>${Math.max(0, total - done)}</strong>
          </div>
          <div class="summary-card">
            <span>Points</span>
            <strong>+${pointsEarned}</strong>
          </div>
          <div class="summary-card">
            <span>Rate</span>
            <strong>${progress}%</strong>
          </div>
        </div>
        <div class="task-progress">
          <div class="task-progress-bar" style="width:${progress}%"></div>
        </div>
        <div class="summary-footnote">${pointsPossible ? `${pointsEarned} of ${pointsPossible} points earned for ${DateUtil.label(date)}` : `A clear day for ${DateUtil.label(date)}. Add a task only if it would help.`}</div>
      </div>

      <div class="panel routine-panel routines-panel">
        <div class="panel-title"><h3>Reusable routines</h3><span class="count">${routines.length} saved</span></div>
        <div class="row routine-actions">
          <button class="btn btn-ghost btn-sm" id="save-task-routine" type="button" ${tasks.length ? '' : 'disabled'}>Save this day as routine</button>
          ${routines.length ? `<select id="routine-select" aria-label="Choose a task routine to preview"><option value="">Preview a routine…</option>${routines.map((routine) => `<option value="${routine.id}">${escapeHtml(routine.name)}</option>`).join('')}</select>` : ''}
        </div>
        ${routines.length ? UI.routineWeekPlanner('routine-week-select', 'apply-task-week', routines) : ''}
      </div>

      ${recurringPanel(recurring)}
      ${timelinePanel(tasks, schedule)}
      ${!tasks.length && date >= DateUtil.today() ? `<button class="btn btn-ghost btn-block" id="copy-yesterday" type="button" style="margin-bottom:14px">Copy yesterday's tasks</button>` : ''}
      ${!tasks.length ? '<p class="empty-state day-empty">Nothing planned yet. Pick a card to add your first task.</p>' : ''}
      ${periodPanel('AM', 'Morning focus', am, 'var(--tasks)', taskSuggestions, isTaskPeriodAvailable(date, 'AM'))}
      ${periodPanel('PM', 'Afternoon / evening', pm, 'var(--agenda)', taskSuggestions, isTaskPeriodAvailable(date, 'PM'))}
    `;
  }

  const REPEATS = { daily: [0, 1, 2, 3, 4, 5, 6], weekdays: [1, 2, 3, 4, 5], weekends: [0, 6] };
  const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function repeatLabel(days) {
    const k = Object.keys(REPEATS).find((n) => REPEATS[n].length === days.length && REPEATS[n].every((d) => days.includes(d)));
    return k === 'daily' ? 'Every day' : k === 'weekdays' ? 'Weekdays' : k === 'weekends' ? 'Weekends' : days.map((d) => DAY[d]).join(', ');
  }
  function recurringPanel(list) {
    if (!list.length) return '';
    return `<div class="panel routine-panel repeat-panel"><div class="panel-title"><h3>Repeating tasks</h3><span class="count">${list.length} active</span></div>
      ${list.map((r) => `<div class="list-item"><span class="repeat-ico" aria-hidden="true">↻</span><div class="grow"><div class="title">${escapeHtml(r.title)}</div><div class="meta">${repeatLabel(r.weekdays)} · ${r.period === 'AM' ? 'Morning' : 'Afternoon / evening'} · ${taskAreaLabel(r.area)} · ${formatTaskTime(r.scheduled_time)}</div></div><span class="pts-chip">+${r.points}</span><button class="icon-x" data-del-recurring="${r.id}" aria-label="Stop repeating">✕</button></div>`).join('')}</div>`;
  }

  const TASK_AREAS = [
    ['personal', 'Personal'], ['work', 'Work'], ['business', 'Business'],
    ['health', 'Health'], ['learning', 'Learning'], ['home', 'Home'],
  ];
  function taskAreaLabel(area) {
    return (TASK_AREAS.find(([value]) => value === area) || TASK_AREAS[0])[1];
  }

  function currentTaskPeriods(date) {
    if (date < DateUtil.today()) return [];
    if (date > DateUtil.today()) return ['AM', 'PM'];
    return new Date().getHours() < 12 ? ['AM', 'PM'] : ['PM'];
  }

  function isTaskPeriodAvailable(date, period) {
    return currentTaskPeriods(date).includes(period);
  }

  function formatTaskTime(value) {
    if (!value) return 'Any time';
    const [h, m] = String(value).slice(0, 5).split(':').map(Number);
    const suffix = h >= 12 ? 'PM' : 'AM';
    return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${suffix}`;
  }

  function timelinePanel(tasks, schedule) {
    const items = [
      ...tasks.filter((task) => task.scheduled_time).map((task) => ({
        time: task.scheduled_time,
        title: task.title,
        kind: 'Task',
        done: task.done,
      })),
      ...schedule.filter((item) => item.start_time).map((item) => ({
        time: String(item.start_time).slice(0, 5),
        title: item.title,
        kind: 'Agenda',
        done: item.status === 'done' || item.status === 'overtime',
      })),
    ].sort((a, b) => a.time.localeCompare(b.time));
    if (!items.length) return '';
    return `
      <div class="panel timeline-panel">
        <div class="panel-title"><h3>Today's timeline</h3><span class="count">${items.length} timed</span></div>
        ${items.map((item) => `
          <div class="timeline-row ${item.done ? 'done' : ''}">
            <strong>${escapeHtml(formatTaskTime(item.time))}</strong>
            <span>${escapeHtml(item.kind)}</span>
            <div>${escapeHtml(item.title)}</div>
          </div>`).join('')}
      </div>`;
  }

  function periodPanel(period, title, list, accent, suggestions, available = true) {
    const done = list.filter((t) => t.done).length;
    const percent = list.length ? Math.round((done / list.length) * 100) : 0;
    return `
      <div class="panel panel-accent period-panel ${list.length ? '' : 'is-empty'}" style="--accent:${accent}">
        <div class="panel-title">
          <h3>${title}</h3>
          <span class="count">${done}/${list.length}</span>
        </div>
        <div class="mini-progress-track"><div class="mini-progress-fill" style="width:${percent}%; background:${accent}"></div></div>
        ${list.length ? list.map((t) => taskRow(t)).join('') : '<p class="empty-state">Nothing planned here yet. Add a task if it would make your day easier.</p>'}
        ${available ? `<button type="button" class="btn btn-primary btn-sm" data-open-task="${period}">Add ${period === 'AM' ? 'morning' : 'evening'} task</button>` : `<p class="meta task-period-closed">${period === 'AM' ? 'Morning has passed for this date.' : 'This date is in the past; new tasks cannot be added.'}</p>`}
        <form class="add-form" data-add="${period}" hidden>
          <section data-form-step>
            <label for="task-title-${period}">What would you like to do?</label>
            <input type="text" id="task-title-${period}" list="suggestions-task-title-${period}" placeholder="Type your own" required maxlength="140" aria-label="${period === 'AM' ? 'Morning' : 'Afternoon or evening'} task name">
            ${UI.suggestions(`task-title-${period}`, `${period === 'AM' ? 'Morning' : 'Afternoon or evening'} task`, suggestions)}
          </section>
          <section data-form-step>
            <label for="task-area-${period}">What area is this for?</label>
            <select id="task-area-${period}" aria-label="Task area">${TASK_AREAS.map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}</select>
            <label for="task-time-${period}" class="task-time-label">When? <span class="meta">Optional exact time</span></label>
            <div class="task-time-picker">
              <button type="button" class="btn btn-ghost btn-sm" data-task-time-clear="${period}">Any time</button>
              <input type="time" id="task-time-${period}" class="task-scheduled-time" value="" aria-label="Exact task time">
            </div>
            <div class="task-time-suggestions" aria-label="Suggested task times">
              ${[{v:'07:30',l:'7:30 AM'},{v:'09:00',l:'9 AM'},{v:'12:00',l:'Noon'},{v:'15:00',l:'3 PM'},{v:'18:00',l:'6 PM'},{v:'21:00',l:'9 PM'}].map((x)=>`<button type="button" class="btn btn-ghost btn-sm" data-task-time="${period}" data-value="${x.v}">${x.l}</button>`).join('')}
            </div>
          </section>
          <section data-form-step>
            <label>How often?
              <select class="repeat-select" aria-label="Repeat"><option value="">Just today</option><option value="daily">Every day</option><option value="weekdays">Weekdays</option><option value="weekends">Weekends</option></select>
            </label>
            <details>
              <summary>More options</summary>
              <label>Points (default 10)
                <input type="number" class="task-points" value="10" min="1" max="100" aria-label="Progress points, from 1 to 100">
              </label>
              <small class="meta">Bigger tasks can count for more in your daily score.</small>
            </details>
            <button type="submit" class="btn btn-primary btn-sm">Add task</button>
          </section>
        </form>
      </div>
    `;
  }

  function taskRow(t) {
    const scheduled = t.scheduled_time ? formatTaskTime(t.scheduled_time) : 'Any time';
    return `
      <div class="list-item ${t.done ? 'done' : ''}" draggable="true" data-task-id="${t.id}" data-id="${t.id}" data-task-date="${t.task_date}">
        <div class="checkbox ${t.done ? 'checked' : ''}" data-toggle="${t.id}" data-done="${t.done}">
          ${t.done ? '<svg viewBox="0 0 16 16" fill="none"><path d="M3 8.5l3 3 7-7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' : ''}
        </div>
        <div class="grow task-text-block">
          <div class="title" data-edit="${t.id}" data-field="title" data-current="${escapeHtml(t.title)}">${escapeHtml(t.title)}</div>
          <div class="meta task-meta">${t.done ? 'Finished' : 'Still on the list'} · ${t.period} block · ${taskAreaLabel(t.area)} · <button type="button" class="task-time-edit" data-edit-time="${t.id}" data-current-time="${t.scheduled_time || ''}">${scheduled}</button></div>
        </div>
        <span class="pts-chip">+${t.points}</span>
        <button class="icon-x" data-del="${t.id}">✕</button>
      </div>
    `;
  }

  function wire(el, date, tasks, routines, root) {
    el.querySelectorAll('[data-task-id]').forEach((row) => {
      row.addEventListener('dragstart', (event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/selfup-task-id', row.dataset.taskId);
        row.classList.add('is-dragging');
      });
      row.addEventListener('dragend', () => row.classList.remove('is-dragging'));
    });
    el.querySelectorAll('.wk-day[data-date]').forEach((day) => {
      day.addEventListener('dragover', (event) => {
        if (day.dataset.date < DateUtil.today()) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = 'move';
        day.classList.add('is-drag-target');
      });
      day.addEventListener('dragleave', () => day.classList.remove('is-drag-target'));
      day.addEventListener('drop', async (event) => {
        event.preventDefault();
        day.classList.remove('is-drag-target');
        if (day.dataset.date < DateUtil.today()) return;
        const id = event.dataTransfer.getData('text/selfup-task-id');
        if (!id) return;
        try {
          await Api.patch(`/tasks/${encodeURIComponent(id)}`, { task_date: day.dataset.date });
          UI.toast(`Task moved to ${DateUtil.label(day.dataset.date)}.`, { kind: 'win' });
          AppState.date = day.dataset.date;
          render(root);
        } catch (error) {
          UI.alert(error.message);
        }
      });
    });
    const saveRoutine = el.querySelector('#save-task-routine');
    if (saveRoutine) {
      saveRoutine.addEventListener('click', async () => {
        const name = await UI.prompt('Name this routine:', 'My routine', ['Weekday routine', 'Weekend routine', 'Busy day']);
        if (!name || !name.trim()) return;
        try {
          await Api.post('/templates', {
            name: name.trim(),
            kind: 'tasks',
            items: tasks.map((task) => ({ period: task.period, title: task.title, points: task.points, area: task.area || 'personal', scheduled_time: task.scheduled_time || null })),
          });
          UI.toast('Task routine saved.', { kind: 'win' });
          render(root);
        } catch (error) {
          UI.alert(error.message);
        }
      });
    }

    const routineSelect = el.querySelector('#routine-select');
    if (routineSelect) {
      routineSelect.addEventListener('change', async () => {
        const routine = routines.find((item) => String(item.id) === routineSelect.value);
        if (!routine) return;
        routineSelect.disabled = true;
        try {
          const preview = await UI.confirmRoutineApply(routine, date, tasks);
          if (!preview) return;
          if (!preview.additions) {
            UI.toast('Those routine items are already planned.');
            return;
          }
          const result = await Api.post(`/templates/${encodeURIComponent(routine.id)}/apply`, { date, items: preview.items });
          if (result && result.queued) {
            UI.toast('Routine saved offline. Its items will appear after your device syncs.', { kind: 'win' });
          } else {
            UI.toast(`Added ${result.count} routine ${result.count === 1 ? 'item' : 'items'}.`, { kind: 'win' });
          }
          render(root);
        } catch (error) {
          UI.alert(error.message);
        } finally {
          routineSelect.disabled = false;
          routineSelect.value = '';
        }
      });
    }
    UI.wireRoutineWeek(el, 'routine-week-select', 'apply-task-week', date, () => render(root));

    el.querySelectorAll('[data-toggle]').forEach((box) => {
      box.addEventListener('click', async () => {
        const id = box.dataset.toggle;
        const done = box.dataset.done === 'true';
        await Api.patch(`/tasks/${id}`, { done: !done });
        render(root);
      });
    });

    el.querySelectorAll('[data-edit]').forEach((label) => {
      label.addEventListener('click', async () => {
        const next = await UI.prompt('Edit task:', label.dataset.current);
        if (next === null || !next.trim() || next.trim() === label.dataset.current) return;
        await Api.patch(`/tasks/${label.dataset.edit}`, { title: next.trim() });
        render(root);
      });
    });

    el.querySelectorAll('[data-edit-time]').forEach((button) => {
      button.addEventListener('click', async () => {
        const next = await UI.prompt('Set task time (leave blank for any time):', button.dataset.currentTime, ['07:30', '09:00', '12:00', '15:00', '18:00', '21:00']);
        if (next === null) return;
        const value = next.trim();
        if (value && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
          UI.alert('Choose a valid time such as 7:30 AM (format 07:30).');
          return;
        }
        await Api.patch(`/tasks/${button.dataset.editTime}`, { scheduled_time: value || null });
        render(root);
      });
    });

    el.querySelectorAll('[data-del]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const gone = tasks.find((t) => String(t.id) === String(btn.dataset.del));
        await Api.del(`/tasks/${btn.dataset.del}`);
        render(root);
        if (gone) UI.toast('Task deleted', { undo: async () => { await Api.post('/tasks', { task_date: gone.task_date ? String(gone.task_date).slice(0, 10) : date, period: gone.period, title: gone.title, points: gone.points, area: gone.area || 'personal', scheduled_time: gone.scheduled_time || null }); render(root); } });
      });
    });

    el.querySelectorAll('[data-del-recurring]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!await UI.confirm('Stop repeating this task? Tasks already created stay.')) return;
        await Api.del(`/recurring/${btn.dataset.delRecurring}`);
        render(root);
      });
    });

    const copyBtn = el.querySelector('#copy-yesterday');
    if (copyBtn) {
      copyBtn.addEventListener('click', async () => {
        copyBtn.disabled = true;
        copyBtn.textContent = 'Copying…';
        try {
          const yesterday = DateUtil.addDays(date, -1);
          const prevTasks = await Api.get(`/tasks?date=${yesterday}`);
          if (!prevTasks.length) {
            UI.toast("Yesterday's list was clear, too. You can start fresh whenever you're ready.");
          } else {
            for (const t of prevTasks) {
              await Api.post('/tasks', { task_date: date, period: t.period, title: t.title, points: t.points, area: t.area || 'personal', scheduled_time: t.scheduled_time || null });
            }
          }
        } finally {
          render(root);
        }
      });
    }

    el.querySelectorAll('[data-add]').forEach((form) => {
      let formDialog;
      const openButton = el.querySelector(`[data-open-task="${form.dataset.add}"]`);
      if (openButton) {
        openButton.addEventListener('click', () => {
          formDialog = UI.showForm(form, `${form.dataset.add === 'AM' ? 'Morning' : 'Afternoon / evening'} task`);
        });
      } else {
        form.hidden = true;
      }
      form.querySelectorAll('[data-task-time]').forEach((chip) => {
        chip.addEventListener('click', () => {
          form.querySelector('.task-scheduled-time').value = chip.dataset.value;
          form.querySelectorAll('[data-task-time]').forEach((item) => item.classList.remove('btn-primary'));
          chip.classList.add('btn-primary');
        });
      });
      form.querySelector('[data-task-time-clear]')?.addEventListener('click', () => {
        form.querySelector('.task-scheduled-time').value = '';
        form.querySelectorAll('[data-task-time]').forEach((item) => item.classList.remove('btn-primary'));
      });
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (form.dataset.submitting === '1') return;
        form.dataset.submitting = '1';
        const submitButton = form.querySelector('button[type="submit"]');
        if (submitButton) submitButton.disabled = true;
        const titleInput = form.querySelector('input[type="text"]');
        const ptsInput = form.querySelector('.task-points');
        const title = titleInput.value.trim();
        if (!title) return;
        const repeat = form.querySelector('.repeat-select').value;
        const area = form.querySelector('select[aria-label="Task area"]').value;
        const scheduledTime = form.querySelector('.task-scheduled-time').value || null;
        const body = { period: form.dataset.add, title, points: Number(ptsInput.value) || 10, area, scheduled_time: scheduledTime };
        try {
          if (repeat) {
            await Api.post('/recurring', { ...body, weekdays: REPEATS[repeat], start_date: date });
            UI.toast(`Repeats ${repeatLabel(REPEATS[repeat]).toLowerCase()}`, { kind: 'win' });
          } else {
            await Api.post('/tasks', { ...body, task_date: date });
          }
          formDialog?.close();
          render(root);
        } catch (error) {
          UI.alert(error.message);
        } finally {
          delete form.dataset.submitting;
          if (submitButton) submitButton.disabled = false;
        }
      });
    });
  }

  return { render };
})();
