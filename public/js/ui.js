// Shared premium UI layer: toasts, modals (replace native prompt/confirm/alert),
// celebrations (confetti + haptics), count-up numbers and the quick-add sheet.
const UI = (() => {
  const $ = (h) => { const t = document.createElement('div'); t.innerHTML = h.trim(); return t.firstChild; };
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const haptic = (p = 12) => { try { navigator.vibrate && navigator.vibrate(p); } catch (e) {} };

  function cleanSuggestions(values) {
    return [...new Set((values || [])
      .filter((value) => typeof value === 'string')
      .map((value) => value.trim())
      .filter(Boolean))].slice(0, 10);
  }

  function renderSuggestionButtons(inputId, label, options) {
    if (!options.length) return '';
    return `<div class="input-suggestions" role="group" aria-label="${escapeHtml(label)} suggestions">
        <span>Tap one, or type your own</span>
        ${options.slice(0, 6).map((value) => `<button type="button" data-suggestion-for="${escapeHtml(inputId)}" data-suggestion-value="${escapeHtml(value)}">${escapeHtml(value)}</button>`).join('')}
      </div>`;
  }

  function suggestionButtons(inputId, label, values) {
    return renderSuggestionButtons(inputId, label, cleanSuggestions(values));
  }

  function suggestions(inputId, label, values) {
    const options = cleanSuggestions(values);
    if (!options.length) return '';
    const listId = `suggestions-${inputId}`;
    return `<datalist id="${escapeHtml(listId)}">${options.map((value) => `<option value="${escapeHtml(value)}"></option>`).join('')}</datalist>
      ${renderSuggestionButtons(inputId, label, options)}`;
  }

  document.addEventListener('click', (event) => {
    const button = event.target.closest('[data-suggestion-for]');
    if (!button) return;
    const input = document.getElementById(button.dataset.suggestionFor);
    if (!input || input.disabled) return;
    input.value = button.dataset.suggestionValue;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new CustomEvent('choice-picked', { bubbles: true }));
  });

  function toast(msg, { kind = 'info', undo, ms = 3200 } = {}) {
    let host = document.getElementById('toasts');
    if (!host) { host = $('<div id="toasts" aria-live="polite"></div>'); document.body.appendChild(host); }
    const t = $(`<div class="toast ${kind}"><span>${escapeHtml(msg)}</span>${undo ? '<button type="button">Undo</button>' : ''}</div>`);
    host.appendChild(t);
    const close = () => { t.classList.add('out'); setTimeout(() => t.remove(), 220); };
    if (undo) t.querySelector('button').onclick = () => { undo(); close(); };
    setTimeout(close, undo ? 5000 : ms);
  }

  function modal(inner, className = '', getResult = null, onReady = null) {
    return new Promise((resolve) => {
      const previousFocus = document.activeElement;
      const m = $(`<div class="modal-backdrop"><div class="modal ${className}" role="dialog" aria-modal="true" tabindex="-1">${inner}</div></div>`);
      const dialog = m.querySelector('.modal');
      const title = dialog.querySelector('h3');
      if (title) {
        title.id = `dialog-title-${Date.now()}`;
        dialog.setAttribute('aria-labelledby', title.id);
      }
      document.body.appendChild(m);
      requestAnimationFrame(() => m.classList.add('open'));
      const done = (v) => {
        m.classList.remove('open');
        setTimeout(() => {
          m.remove();
          if (previousFocus && previousFocus.isConnected) previousFocus.focus();
        }, 200);
        document.removeEventListener('keydown', esc);
        resolve(v);
      };
      const esc = (e) => {
        if (e.key === 'Escape') done(null);
        if (e.key === 'Tab') {
          const focusable = [...dialog.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [href], [tabindex]:not([tabindex="-1"])')]
            .filter((element) => element.getClientRects().length);
          if (!focusable.length) { e.preventDefault(); dialog.focus(); return; }
          const first = focusable[0], last = focusable[focusable.length - 1];
          if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
          else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
        }
      };
      document.addEventListener('keydown', esc);
      m.addEventListener('click', (e) => { if (e.target === m) done(null); });
      m._done = done;
      const input = m.querySelector('input:not([type="checkbox"]):not([type="radio"])');
      if (input) { input.focus(); input.select(); }
      else (dialog.querySelector('input[type="checkbox"]:not(:disabled), button:not(:disabled)') || dialog).focus();
      m.querySelector('[data-ok]')?.addEventListener('click', () => done(input ? input.value : getResult ? getResult(dialog) : true));
      m.querySelector('[data-cancel]')?.addEventListener('click', () => done(input ? null : false));
      input?.addEventListener('keydown', (e) => { if (e.key === 'Enter') done(input.value); });
      if (onReady) onReady(dialog);
    });
  }
  const prompt = (title, value = '', choices = []) => modal(`<h3>${escapeHtml(title)}</h3><input type="text" id="prompt-input" value="${escapeHtml(value)}">${suggestionButtons('prompt-input', title, choices)}<div class="modal-actions"><button class="btn btn-ghost" data-cancel>Cancel</button><button class="btn btn-primary" data-ok>Save</button></div>`);
  const passwordPrompt = (title, help) => modal(`<h3>${escapeHtml(title)}</h3>${help ? `<p class="meta">${escapeHtml(help)}</p>` : ''}<label>Passphrase<div class="password-input-wrap"><input type="password" id="password-prompt-input" autocomplete="new-password"><button type="button" class="password-toggle" data-password-toggle aria-controls="password-prompt-input" aria-label="Show password" aria-pressed="false">Show</button></div></label><div class="modal-actions"><button class="btn btn-ghost" data-cancel>Cancel</button><button class="btn btn-primary" data-ok>Continue</button></div>`);
  const confirm = (msg) => modal(`<h3>${escapeHtml(msg)}</h3><div class="modal-actions"><button class="btn btn-ghost" data-cancel>Cancel</button><button class="btn btn-danger" data-ok>Confirm</button></div>`);
  const alert = (msg) => toast(msg);

  // Turn each drop-down into tappable choices. The drop-down stays as the real value.
  function choiceSelects(form) {
    const cleanups = [];
    form.querySelectorAll('select').forEach((select) => {
      const options = [...select.options];
      const group = document.createElement('div');
      group.className = 'choice-chips';
      group.setAttribute('role', 'group');
      group.setAttribute('aria-label', `${select.getAttribute('aria-label') || 'Options'} choices`);
      const limit = options.length > 12 ? 8 : options.length;
      const paint = () => group.querySelectorAll('[data-value]').forEach((chip) => {
        const on = chip.dataset.value === select.value;
        chip.classList.toggle('on', on);
        chip.setAttribute('aria-pressed', String(on));
        if (on) chip.hidden = false;
      });
      options.forEach((option, index) => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.dataset.value = option.value;
        chip.textContent = option.textContent;
        chip.hidden = index >= limit;
        chip.addEventListener('click', () => {
          select.value = option.value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
          select.dispatchEvent(new CustomEvent('choice-picked', { bubbles: true }));
        });
        group.appendChild(chip);
      });
      if (limit < options.length) {
        const more = document.createElement('button');
        more.type = 'button';
        more.className = 'choice-more';
        more.textContent = 'More…';
        more.addEventListener('click', () => {
          group.querySelectorAll('[data-value]').forEach((chip) => { chip.hidden = false; });
          more.remove();
        });
        group.appendChild(more);
      }
      select.classList.add('choice-source');
      select.after(group);
      select.addEventListener('change', paint);
      paint();
      cleanups.push(() => {
        select.removeEventListener('change', paint);
        select.classList.remove('choice-source');
        group.remove();
      });
    });
    return () => cleanups.forEach((cleanup) => cleanup());
  }

  function showForm(form, title) {
    const placeholder = document.createComment('form placeholder');
    form.parentNode.insertBefore(placeholder, form);
    const steps = Array.from(form.querySelectorAll('[data-form-step]'));
    const originalNoValidate = form.noValidate;
    let activeStep = 0;
    let wizardControls;
    let wizardSubmitHandler;
    let removeChoices;
    let onPicked;
    let onEnter;
    let backdrop;
    const closed = modal(`
      <h3>${escapeHtml(title)}</h3>
      ${steps.length > 1 ? `<div class="form-wizard-progress" aria-live="polite">
        <span data-wizard-label></span>
        <div class="form-wizard-track" role="progressbar" aria-valuemin="1" aria-valuemax="${steps.length}" aria-valuenow="1"><span></span></div>
      </div>` : ''}
      <div class="form-modal-slot"></div>
      <div class="modal-actions"><button class="btn btn-ghost" type="button" data-cancel>Cancel</button></div>
    `, 'form-entry-modal', null, (dialog) => {
      backdrop = dialog.closest('.modal-backdrop');
      form.hidden = false;
      dialog.querySelector('.form-modal-slot').appendChild(form);
      removeChoices = choiceSelects(form);
      if (steps.length > 1) {
        form.noValidate = true;
        wizardControls = document.createElement('div');
        wizardControls.className = 'form-wizard-controls';
        wizardControls.innerHTML = `
          <button type="button" class="btn btn-ghost" data-wizard-back>Back</button>
          <button type="button" class="btn btn-primary" data-wizard-next>Next</button>
        `;
        dialog.insertBefore(wizardControls, dialog.querySelector('.modal-actions'));
        const label = dialog.querySelector('[data-wizard-label]');
        const progress = dialog.querySelector('.form-wizard-track');
        const renderStep = (index) => {
          activeStep = index;
          steps.forEach((step, stepIndex) => { step.hidden = stepIndex !== activeStep; });
          label.textContent = `Step ${activeStep + 1} of ${steps.length}`;
          progress.setAttribute('aria-valuenow', String(activeStep + 1));
          progress.querySelector('span').style.width = `${((activeStep + 1) / steps.length) * 100}%`;
          wizardControls.querySelector('[data-wizard-back]').disabled = activeStep === 0;
          wizardControls.querySelector('[data-wizard-next]').hidden = activeStep === steps.length - 1;
          // Focus a choice when there is one, so the keyboard does not cover the options.
          const step = steps[activeStep];
          const first = step.querySelector('.choice-chips button, .input-suggestions button')
            || step.querySelector('input:not([type="hidden"]):not([type="checkbox"]), textarea, button');
          if (first) first.focus();
        };
        const isCurrentStepValid = () => {
          const invalid = Array.from(steps[activeStep].querySelectorAll('input, select, textarea'))
            .find((field) => !field.disabled && !field.checkValidity());
          if (invalid) invalid.reportValidity();
          return !invalid;
        };
        const previous = () => { if (activeStep > 0) renderStep(activeStep - 1); };
        const next = () => {
          if (activeStep < steps.length - 1 && isCurrentStepValid()) renderStep(activeStep + 1);
        };
        const handleWizardSubmit = (event) => {
          if (activeStep !== steps.length - 1 || !isCurrentStepValid()) {
            event.preventDefault();
            event.stopImmediatePropagation();
          }
        };
        wizardControls.querySelector('[data-wizard-back]').addEventListener('click', previous);
        wizardControls.querySelector('[data-wizard-next]').addEventListener('click', next);
        form.addEventListener('submit', handleWizardSubmit, true);
        wizardSubmitHandler = handleWizardSubmit;
        // One question on screen and one tap answers it: go straight to the next.
        onPicked = () => {
          const fields = steps[activeStep].querySelectorAll('input:not([type="hidden"]), select, textarea');
          if (fields.length === 1) setTimeout(next, 120);
        };
        onEnter = (event) => {
          if (event.key !== 'Enter' || event.target.tagName !== 'INPUT' || activeStep === steps.length - 1) return;
          event.preventDefault();
          next();
        };
        form.addEventListener('choice-picked', onPicked);
        form.addEventListener('keydown', onEnter);
        renderStep(0);
      }
      const firstInput = form.querySelector('input:not([type="hidden"]), select, textarea');
      if (firstInput && steps.length < 2) firstInput.focus();
    }).then((result) => {
      if (result !== true) form.reset();
      if (wizardSubmitHandler) form.removeEventListener('submit', wizardSubmitHandler, true);
      if (onPicked) form.removeEventListener('choice-picked', onPicked);
      if (onEnter) form.removeEventListener('keydown', onEnter);
      removeChoices?.();
      if (steps.length > 1) {
        steps.forEach((step) => { step.hidden = false; });
        form.noValidate = originalNoValidate;
      }
      wizardControls?.remove();
      form.hidden = true;
      if (placeholder.parentNode) placeholder.parentNode.insertBefore(form, placeholder);
      placeholder.remove();
      return result;
    });
    form.hidden = false;
    return {
      close: () => { if (backdrop && backdrop._done) backdrop._done(true); },
      closed,
    };
  }

  function routineItemKey(kind, item) {
    if (kind === 'tasks') return JSON.stringify([item.period, item.title.trim(), item.area || 'personal']);
    if (kind === 'workouts') {
      const exercises = (item.exercises || []).map((exercise) => [
        exercise.name, exercise.sets, exercise.reps, exercise.weight_kg ?? null,
      ]);
      return JSON.stringify([
        item.activity_type, Number(item.duration_minutes || 0), item.training_split || null,
        item.distance_km ?? null, item.steps ?? null, exercises,
      ]);
    }
    return JSON.stringify([item.title.trim(), item.start_time ? item.start_time.slice(0, 5) : null]);
  }

  function routineItemLabel(kind, item) {
    if (kind === 'tasks') return `${item.period === 'AM' ? 'Morning' : 'Evening'} · ${item.title}`;
    if (kind === 'workouts') return `${item.activity_type}${item.duration_minutes ? ` · ${item.duration_minutes} min` : ''}`;
    return `${item.start_time ? `${item.start_time.slice(0, 5)} · ` : ''}${item.title}`;
  }

  async function confirmRoutineApply(routine, date, existing) {
    const planned = new Set(existing.map((item) => routineItemKey(routine.kind, item)));
    const previews = routine.items.map((item) => {
      const key = routineItemKey(routine.kind, item);
      const duplicate = planned.has(key);
      planned.add(key);
      return { item, duplicate };
    });
    const list = previews.map(({ item, duplicate }, index) => `
      <li class="${duplicate ? 'routine-preview-existing' : ''}">
        <label class="routine-preview-choice">
          <input type="checkbox" data-routine-include="${index}" ${duplicate ? '' : 'checked'}>
          <span>${escapeHtml(routineItemLabel(routine.kind, item))}</span>
        </label>
        <small data-routine-status="${index}">${duplicate ? 'Already planned' : 'Will be added'}</small>
      </li>`).join('');
    const result = await modal(`
      <h3>Preview ${escapeHtml(routine.name)}</h3>
      <p class="meta">${escapeHtml(DateUtil.label(date))}</p>
      <p class="meta" data-routine-summary aria-live="polite"></p>
      <ul class="routine-preview-list">${list}</ul>
      <p class="meta">Uncheck anything you don’t want. Matching items are kept, not duplicated.</p>
      <div class="modal-actions">
        <button class="btn btn-ghost" data-cancel>Cancel</button>
        <button class="btn btn-primary" data-ok>Add selected items</button>
      </div>`, 'routine-apply-modal', (dialog) => {
      const selectedItems = [];
      const seen = new Set(existing.map((item) => routineItemKey(routine.kind, item)));
      dialog.querySelectorAll('[data-routine-include]:checked').forEach((input) => {
        const item = routine.items[Number(input.dataset.routineInclude)];
        const key = routineItemKey(routine.kind, item);
        if (seen.has(key)) return;
        seen.add(key);
        selectedItems.push(item);
      });
      return { items: selectedItems, additions: selectedItems.length };
    }, (dialog) => {
      const update = () => {
        const seen = new Set(existing.map((item) => routineItemKey(routine.kind, item)));
        let additions = 0;
        let duplicates = 0;
        dialog.querySelectorAll('[data-routine-include]').forEach((input) => {
          const index = Number(input.dataset.routineInclude);
          const key = routineItemKey(routine.kind, routine.items[index]);
          const duplicate = seen.has(key);
          if (input.checked && !duplicate) additions += 1;
          if (duplicate) duplicates += 1;
          const status = dialog.querySelector(`[data-routine-status="${index}"]`);
          status.textContent = duplicate ? 'Already planned' : input.checked ? 'Will be added' : 'Not selected';
          status.parentElement.classList.toggle('routine-preview-existing', duplicate);
          if (input.checked) seen.add(key);
        });
        const selected = dialog.querySelectorAll('[data-routine-include]:checked').length;
        dialog.querySelector('[data-routine-summary]').textContent =
          `${selected} selected · ${additions} to add · ${duplicates} already planned`;
        const confirmButton = dialog.querySelector('[data-ok]');
        confirmButton.disabled = additions === 0;
        confirmButton.textContent = additions ? 'Add selected items' : 'Nothing to add';
      };
      dialog.querySelectorAll('[data-routine-include]').forEach((input) => input.addEventListener('change', update));
      update();
    });
    return result || null;
  }

  function routineWeekPlanner(selectId, buttonId, routines) {
    const days = [['Mon', 1], ['Tue', 2], ['Wed', 3], ['Thu', 4], ['Fri', 5], ['Sat', 6], ['Sun', 0]];
    return `<details class="routine-week-planner">
      <summary>Plan this routine across the week</summary>
      <select id="${selectId}" aria-label="Choose a routine to plan this week">
        <option value="">Choose a routine…</option>
        ${routines.map((routine) => `<option value="${routine.id}">${escapeHtml(routine.name)}</option>`).join('')}
      </select>
      <div class="routine-week-days">${days.map(([label, day]) => `
        <label><input type="checkbox" data-plan-weekday value="${day}" ${day >= 1 && day <= 5 ? 'checked' : ''}>${label}</label>`).join('')}
      </div>
      <button class="btn btn-ghost btn-sm" id="${buttonId}" type="button">Plan selected days</button>
      <p class="meta">Existing matching items are kept; this won’t duplicate the same routine entry.</p>
    </details>`;
  }

  function wireRoutineWeek(el, selectId, buttonId, date, refresh) {
    const button = el.querySelector(`#${buttonId}`);
    if (!button) return;
    button.addEventListener('click', async () => {
      const routineId = el.querySelector(`#${selectId}`)?.value;
      if (!routineId) {
        UI.alert('Choose a saved routine first.');
        return;
      }
      const weekdays = Array.from(el.querySelectorAll('[data-plan-weekday]:checked'), (input) => Number(input.value));
      if (!weekdays.length) {
        UI.alert('Choose at least one day for this routine.');
        return;
      }
      if (!await UI.confirm('Add this routine to the selected days? Existing matching entries will be kept.')) return;
      button.disabled = true;
      button.textContent = 'Planning…';
      try {
        const result = await Api.post(`/templates/${encodeURIComponent(routineId)}/apply-week`, {
          week_start: DateUtil.weekStart(date),
          weekdays,
        });
        if (result && result.queued) {
          toast('Routine saved offline. Its items will appear after your device syncs.', { kind: 'win' });
          await refresh();
          return;
        }
        toast(result.count
          ? `Added ${result.count} routine ${result.count === 1 ? 'item' : 'items'} to your week.`
          : 'Those routine items are already planned for the selected days.',
          { kind: 'win' });
        await refresh();
      } catch (error) {
        UI.alert(error.message);
        button.disabled = false;
        button.textContent = 'Plan selected days';
      }
    });
  }

  function confetti(n = 70) {
    if (reduce()) return;
    const c = document.createElement('canvas');
    c.className = 'confetti'; c.width = innerWidth; c.height = innerHeight;
    document.body.appendChild(c);
    const x = c.getContext('2d'), cols = ['#e8b54d', '#4fd1ae', '#9b87f5', '#6c8cff', '#e5636f'];
    const ps = Array.from({ length: n }, () => ({ x: c.width / 2, y: c.height * 0.6, vx: (Math.random() - 0.5) * 12, vy: -Math.random() * 14 - 4, s: Math.random() * 6 + 4, r: Math.random() * 6, c: cols[(Math.random() * cols.length) | 0] }));
    let f = 0;
    (function tick() {
      x.clearRect(0, 0, c.width, c.height);
      ps.forEach((p) => { p.vy += 0.42; p.x += p.vx; p.y += p.vy; p.r += 0.2; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.6); x.restore(); });
      if (++f < 110) requestAnimationFrame(tick); else c.remove();
    })();
  }

  function countUp(el, to, ms = 700, from = 0) {
    if (!el || reduce() || isNaN(to)) return;
    const t0 = performance.now();
    (function step(t) { const k = Math.min(1, (t - t0) / ms); el.textContent = Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); })(t0);
  }

  function celebrate(msg) { haptic([12, 40, 12]); if (msg) toast(msg, { kind: 'win' }); }

  // ---- Quick add (floating + button): pick a card, then answer step by step ----
  function quickAdd() {
    const availableTaskPeriods = () => {
      if (AppState.date < DateUtil.today()) return [];
      if (AppState.date > DateUtil.today()) return ['AM', 'PM'];
      return new Date().getHours() < 12 ? ['AM', 'PM'] : ['PM'];
    };
    const taskPeriod = availableTaskPeriods()[0];
    const taskChoice = taskPeriod
      ? ['circle-check', taskPeriod === 'AM' ? 'Morning task' : 'Evening task', '/tasks', `[data-open-task="${taskPeriod}"]`]
      : null;
    const choices = [
      ...(taskChoice ? [taskChoice] : []),
      ['wallet', 'Money', '/money', '[data-open-transaction]'],
      ['activity', 'Activity', '/body', '[data-open-workout]', () => PageBody.setTab('workouts')],
      ['utensils', 'Meal', '/body', '[data-open-meal]', () => PageBody.setTab('diet')],
      ['calendar-days', 'Plan', '/schedule', '[data-open-agenda]'],
      ['target', 'Goal', '/goals', '[data-open-goal]'],
    ];
    modal(`<h3>What would you like to add?</h3>
      <p class="meta">For ${escapeHtml(DateUtil.label(AppState.date))}</p>
      <div class="card-grid">${choices.map(([icon, label], index) => `
        <button type="button" class="choice-card" data-add-kind="${index}"><span class="choice-icon">${Icons.get(icon)}</span><strong>${label}</strong></button>`).join('')}
      </div>
      <div class="modal-actions"><button type="button" class="btn btn-ghost" data-cancel>Cancel</button></div>`, 'quick-add-modal', null, (dialog) => {
      dialog.querySelectorAll('[data-add-kind]').forEach((button) => button.addEventListener('click', () => {
        const choice = choices[Number(button.dataset.addKind)];
        if (!choice) return;
        const [, , path, selector, before] = choice;
        dialog.closest('.modal-backdrop')._done(true);
        Cards.goAndPress(path, selector, before);
      }));
    });
  }

  // Celebrate automatically whenever something gets completed.
  const origPatch = Api.patch;
  Api.patch = async (path, body) => {
    const r = await origPatch(path, body);
    if (body && (body.done === true || body.eaten === true || body.status === 'done')) { celebrate('Nice work—small wins add up. This one counts.'); window.refreshXp && refreshXp(); }
    return r;
  };

  // Accessibility: make div-based checkboxes keyboard-operable; swipe right on a row to complete it.
  function enhance(root) {
    // Items created offline have a temporary "pending-…" id until they sync.
    root.querySelectorAll('[data-del^="pending-"], [data-toggle^="pending-"], [data-edit^="pending-"]').forEach((el) => {
      const row = el.closest('.list-item');
      if (!row || row.dataset.pending) return;
      row.dataset.pending = '1';
      row.classList.add('is-pending');
      const badge = document.createElement('span');
      badge.className = 'pending-badge';
      badge.textContent = 'Waiting to sync';
      (row.querySelector('.title') || row).appendChild(badge);
    });
    root.querySelectorAll('.checkbox:not([data-a11y])').forEach((c) => {
      c.dataset.a11y = '1';
      if (c.tagName !== 'BUTTON') { c.setAttribute('role', 'checkbox'); c.tabIndex = 0; c.addEventListener('keydown', (e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); c.click(); } }); }
      c.setAttribute('aria-checked', String(c.classList.contains('checked')));
    });
    root.querySelectorAll('.list-item:not([data-swipe])').forEach((row) => {
      row.dataset.swipe = '1';
      let x0 = 0, y0 = 0;
      row.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
      row.addEventListener('touchend', (e) => {
        const dx = e.changedTouches[0].clientX - x0, dy = Math.abs(e.changedTouches[0].clientY - y0);
        const box = row.querySelector('.checkbox:not(.checked)');
        if (dx > 90 && dy < 40 && box) { haptic(); box.click(); }
      }, { passive: true });
    });
  }
  new MutationObserver(() => enhance(document.getElementById('content') || document)).observe(document.body, { childList: true, subtree: true });

  // ---- Smooth render engine ----
  // Every page redraws through content.innerHTML. We intercept that single setter so that:
  //  * page changes cross-fade in with a stagger,
  //  * in-page refreshes keep scroll position, glide progress bars/ring from old -> new values,
  //    fade in only genuinely new rows, and slide when changing day.
  const BARS = '.bar-fill,.task-progress-bar,.mini-progress-fill,.xp-bar-fill,.availability-bar';
  function installRenderEngine() {
    const content = document.getElementById('content');
    if (!content) return;
    const desc = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
    content.setRaw = (h) => desc.set.call(content, h);
    Object.defineProperty(content, 'innerHTML', {
      configurable: true,
      get() { return desc.get.call(this); },
      set(html) {
        const routeChange = this.classList.contains('is-leaving') || !this.children.length || !!this.querySelector('.skeleton');
        const y = window.scrollY;
        const oldBars = routeChange ? [] : [...this.querySelectorAll(BARS)].map((b) => b.style.width);
        const oldRing = routeChange ? null : this.querySelector('.score-ring.animated');
        const oldPct = oldRing ? Number(oldRing.dataset.pct) : null;
        const oldIds = new Set([...this.querySelectorAll('.list-item[data-id]')].map((r) => r.dataset.id));
        desc.set.call(this, html);
        // Any animated ring (Home, Money, Body) fills to its value on the next frame.
        const fillRings = () => this.querySelectorAll('.score-ring.animated').forEach((r) => requestAnimationFrame(() => requestAnimationFrame(() => r.style.setProperty('--p', Math.min(100, Number(r.dataset.pct) || 0)))));
        if (routeChange) {
          fillRings();
          this.classList.remove('is-leaving'); this.classList.add('route-enter');
          setTimeout(() => this.classList.remove('route-enter'), 500);
          window.scrollTo({ top: 0, behavior: 'instant' });
          return;
        }
        window.scrollTo({ top: y, behavior: 'instant' });
        fillRings();
        this.querySelectorAll(BARS).forEach((b, i) => {
          const to = b.style.width;
          if (oldBars[i] != null && oldBars[i] !== to) { b.style.width = oldBars[i]; b.getBoundingClientRect(); b.style.width = to; }
        });
        const ring = this.querySelector('.score-ring.animated');
        if (ring && oldPct != null && !isNaN(oldPct)) { ring.style.setProperty('--p', oldPct); ring.dataset.from = oldPct; }
        this.querySelectorAll('.list-item[data-id]').forEach((r) => { if (!oldIds.has(r.dataset.id)) r.classList.add('item-new'); });
        if (window.__slide) {
          const cls = window.__slide > 0 ? 'slide-next' : 'slide-prev'; window.__slide = 0;
          this.classList.add(cls); setTimeout(() => this.classList.remove(cls), 360);
        }
      },
    });
  }

  // Sliding pill behind the active nav tab.
  function movePill() {
    const nav = document.querySelector('.bottom-nav'); if (!nav) return;
    let pill = nav.querySelector('.nav-pill');
    if (!pill) { pill = document.createElement('span'); pill.className = 'nav-pill'; nav.prepend(pill); }
    const a = nav.querySelector('.nav-item.active');
    pill.style.opacity = a ? 1 : 0;
    if (a) { pill.style.width = a.offsetWidth + 'px'; pill.style.transform = `translateX(${a.offsetLeft}px)`; }
  }
  window.addEventListener('resize', movePill);

  // Instant feedback: tick the box before the server answers, remember swipe direction, tiny haptics.
  document.addEventListener('click', (e) => {
    const nav = e.target.closest('[data-nav]'); if (nav) window.__slide = Number(nav.dataset.nav);
    const box = e.target.closest('.checkbox[data-toggle][data-done]');
    if (box) {
      const on = box.dataset.done !== 'true';
      box.classList.toggle('checked', on); box.classList.toggle('tick', on); box.closest('.list-item')?.classList.toggle('done', on);
      box.setAttribute('aria-checked', String(on));
      box.innerHTML = on ? '<svg viewBox="0 0 16 16" fill="none"><path d="M3 8.5l3 3 7-7" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' : '';
    }
    if (e.target.closest('.nav-item,.btn,.checkbox,.fab')) haptic(8);
  }, true);

  // Soft cross-fade when the theme is switched.
  new MutationObserver(() => { document.documentElement.classList.add('theme-anim'); setTimeout(() => document.documentElement.classList.remove('theme-anim'), 400); })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  installRenderEngine();

  function queueReview(entries) {
    return new Promise((resolve) => {
      const previousFocus = document.activeElement;
      const rows = entries.map((entry) => `
        <li class="queue-review-item">
          <strong>${escapeHtml(entry.method)} ${escapeHtml(entry.path)}</strong>
          <span>${entry.createdAt ? new Date(entry.createdAt).toLocaleString() : 'Saved on this device'}</span>
          <span>${escapeHtml(entry.lastError || 'Waiting to sync when a connection is available.')}${entry.lastStatus ? ` (HTTP ${entry.lastStatus})` : ''}</span>
          <button type="button" class="btn btn-ghost btn-sm" data-remove-queue="${escapeHtml(entry.id)}">Remove this change</button>
        </li>`).join('');
      const m = $(`<div class="modal-backdrop"><div class="modal queue-review-modal" role="dialog" aria-modal="true" aria-labelledby="queue-review-title" tabindex="-1">
        <h3 id="queue-review-title">Queued changes (${entries.length})</h3>
        <p class="meta">Changes stay on this device until the server accepts them. A failed change remains here for review and retry.</p>
        <ul class="queue-review-list">${rows}</ul>
        <div class="modal-actions"><button type="button" class="btn btn-ghost" data-close-queue>Close</button><button type="button" class="btn btn-primary" data-retry-queue ${navigator.onLine ? '' : 'disabled'}>Retry sync</button></div>
      </div></div>`);
      document.body.appendChild(m);
      requestAnimationFrame(() => {
        m.classList.add('open');
        m.querySelector('[data-close-queue]').focus();
      });
      const finish = (action) => {
        m.classList.remove('open');
        setTimeout(() => {
          m.remove();
          if (previousFocus && previousFocus.isConnected) previousFocus.focus();
        }, 200);
        document.removeEventListener('keydown', onKeydown);
        resolve(action);
      };
      const onKeydown = (event) => {
        if (event.key === 'Escape') finish('close');
        if (event.key === 'Tab') {
          const focusable = [...m.querySelectorAll('button:not(:disabled)')];
          const first = focusable[0], last = focusable[focusable.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
      };
      document.addEventListener('keydown', onKeydown);
      m.querySelector('[data-close-queue]').addEventListener('click', () => finish('close'));
      m.querySelector('[data-retry-queue]').addEventListener('click', () => finish({ type: 'retry' }));
      m.querySelectorAll('[data-remove-queue]').forEach((button) => {
        button.addEventListener('click', () => finish({ type: 'remove', id: button.dataset.removeQueue }));
      });
      m.addEventListener('click', (event) => { if (event.target === m) finish('close'); });
    });
  }

  return { movePill, toast, prompt, passwordPrompt, confirm, confirmRoutineApply, alert, confetti, countUp, celebrate, haptic, quickAdd, routineWeekPlanner, wireRoutineWeek, queueReview, suggestions, suggestionButtons, showForm };
})();
window.addEventListener('offline', () => UI.toast('You’re offline — supported changes are saved on this device until they can sync.', { ms: 5000 }));
window.addEventListener('online', () => UI.toast('Back online', { kind: 'win' }));
