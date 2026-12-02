(function () {
  'use strict';

  const listeners = new Set();
  const store = {
    patients: [],
    loading: false,
    loaded: false,
    error: null,
  };

  function notify() {
    listeners.forEach((cb) => {
      try { cb(store); } catch { /* ignore listener errors */ }
    });
  }

  async function load(force) {
    if (store.loading) return store;
    if (store.loaded && !force) return store;
    store.loading = true;
    store.error = null;
    notify();

    try {
      const res = await fetch('/api/patients', { credentials: 'same-origin' });
      if (res.status === 401) {
        window.location.replace('/login');
        return store;
      }
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        store.patients = [];
        store.error = data.error || `Errore caricamento pazienti (${res.status})`;
      } else {
        store.patients = Array.isArray(data.patients) ? data.patients : [];
        store.loaded = true;
        store.error = null;
      }
    } catch (err) {
      store.patients = [];
      store.error = 'Errore di rete nel caricamento pazienti: ' + err.message;
    } finally {
      store.loading = false;
      notify();
    }
    return store;
  }

  function findById(id) {
    const target = String(id || '').trim().toLowerCase();
    if (!target) return null;
    return store.patients.find((p) => p.id.toLowerCase() === target) || null;
  }

  function onUpdate(cb) {
    listeners.add(cb);
    cb(store);
    return () => listeners.delete(cb);
  }

  /**
   * Unico campo combobox ricercabile per nome, cognome o codice fiscale.
   */
  function bindCombobox({ rootEl, inputEl, listEl, clearEl, refreshEl, statusEl, getCurrentId, onChange }) {
    if (!rootEl || !inputEl || !listEl) return { sync: () => {} };

    let isOpen = false;
    let activeIdx = -1;
    let filtered = [];
    let isTyping = false;

    function updateStatus() {
      const current = String(getCurrentId ? getCurrentId() : '').trim();
      if (clearEl) clearEl.hidden = !current && !inputEl.value;
      if (!statusEl) return;

      if (store.loading) {
        statusEl.textContent = 'Caricamento pazienti da amica-patients…';
        statusEl.className = 'patient-status muted';
      } else if (store.error) {
        statusEl.textContent = store.error;
        statusEl.className = 'patient-status status-err';
      } else {
        const matched = findById(current);
        if (matched) {
          statusEl.textContent = `Paziente selezionato · CF: ${matched.id}`;
          statusEl.className = 'patient-status status-ok';
        } else if (current) {
          statusEl.textContent = `ID manuale: ${current} (${store.patients.length} pazienti disponibili in lista)`;
          statusEl.className = 'patient-status muted';
        } else {
          statusEl.textContent = `${store.patients.length} pazienti disponibili — inizia a scrivere nome, cognome o codice fiscale`;
          statusEl.className = 'patient-status muted';
        }
      }
    }

    function filterList(query) {
      const q = String(query || '').trim().toLowerCase();
      if (!q) return store.patients.slice(0, 60);
      const terms = q.split(/\s+/).filter(Boolean);
      return store.patients
        .filter((p) => {
          const hay = `${p.name || ''} ${p.id} ${p.label}`.toLowerCase();
          return terms.every((t) => hay.includes(t));
        })
        .slice(0, 60);
    }

    function renderMenu(query) {
      filtered = filterList(query);
      if (activeIdx >= filtered.length) activeIdx = filtered.length - 1;
      listEl.textContent = '';

      if (store.loading) {
        const li = document.createElement('li');
        li.className = 'combobox-empty';
        li.textContent = 'Caricamento pazienti…';
        listEl.appendChild(li);
        return;
      }

      if (!filtered.length) {
        const li = document.createElement('li');
        li.className = 'combobox-empty';
        li.textContent = query
          ? 'Nessun paziente trovato (puoi comunque usare il codice digitato)'
          : store.error || 'Nessun paziente in amica-patients';
        listEl.appendChild(li);
        return;
      }

      const current = String(getCurrentId ? getCurrentId() : '').trim().toLowerCase();

      filtered.forEach((p, idx) => {
        const li = document.createElement('li');
        li.className = 'combobox-item';
        if (idx === activeIdx) li.classList.add('active');
        if (current && p.id.toLowerCase() === current) li.classList.add('selected');
        li.setAttribute('role', 'option');
        li.dataset.index = String(idx);

        const nameSpan = document.createElement('span');
        nameSpan.className = 'combobox-name';
        nameSpan.textContent = p.name || p.id;

        const cfSpan = document.createElement('span');
        cfSpan.className = 'combobox-cf';
        cfSpan.textContent = p.id;

        li.append(nameSpan, cfSpan);
        // mousedown evita che il blur chiuda il menu prima del click
        li.addEventListener('mousedown', (e) => {
          e.preventDefault();
          selectPatient(p);
        });
        listEl.appendChild(li);
      });

      if (!String(query || '').trim() && store.patients.length > 60) {
        const more = document.createElement('li');
        more.className = 'combobox-empty';
        more.textContent = `Mostrati 60 di ${store.patients.length} pazienti — digita per filtrare`;
        listEl.appendChild(more);
      }
    }

    function openMenu(query) {
      isOpen = true;
      listEl.hidden = false;
      inputEl.setAttribute('aria-expanded', 'true');
      renderMenu(query);
    }

    function closeMenu() {
      isOpen = false;
      activeIdx = -1;
      listEl.hidden = true;
      inputEl.setAttribute('aria-expanded', 'false');
    }

    function selectPatient(p) {
      isTyping = false;
      inputEl.value = p.label;
      closeMenu();
      if (onChange) onChange(p.id, p);
      updateStatus();
    }

    function sync() {
      const current = String(getCurrentId ? getCurrentId() : '').trim();
      if (!isTyping) {
        const matched = findById(current);
        const display = matched ? matched.label : current;
        if (inputEl.value !== display) inputEl.value = display;
      }
      if (isOpen) renderMenu(isTyping ? inputEl.value : '');
      updateStatus();
    }

    inputEl.addEventListener('focus', () => {
      // Se c'e' gia' un paziente selezionato, apri mostrando tutta la lista e seleziona il testo per ricerca rapida
      const current = String(getCurrentId ? getCurrentId() : '').trim();
      const matched = findById(current);
      if (matched && inputEl.value === matched.label) {
        inputEl.select();
        openMenu('');
      } else {
        openMenu(inputEl.value);
      }
    });

    inputEl.addEventListener('input', () => {
      isTyping = true;
      activeIdx = 0;
      const raw = inputEl.value.trim();
      openMenu(raw);

      const exact = findById(raw);
      if (exact) {
        if (onChange) onChange(exact.id, exact);
      } else {
        // Estrai eventuale CF tra parentesi se l'utente incolla "Cognome Nome (CF)"
        const m = raw.match(/\(([A-Za-z0-9_.-]+)\)$/);
        const val = m && findById(m[1]) ? findById(m[1]).id : raw;
        if (onChange) onChange(val, findById(val));
      }
      updateStatus();
    });

    inputEl.addEventListener('keydown', (e) => {
      if (!isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        openMenu(isTyping ? inputEl.value : '');
        e.preventDefault();
        return;
      }
      if (!isOpen) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (filtered.length) {
          activeIdx = (activeIdx + 1) % filtered.length;
          renderMenu(isTyping ? inputEl.value : '');
          const el = listEl.querySelector('.combobox-item.active');
          if (el) el.scrollIntoView({ block: 'nearest' });
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (filtered.length) {
          activeIdx = (activeIdx - 1 + filtered.length) % filtered.length;
          renderMenu(isTyping ? inputEl.value : '');
          const el = listEl.querySelector('.combobox-item.active');
          if (el) el.scrollIntoView({ block: 'nearest' });
        }
      } else if (e.key === 'Enter') {
        if (activeIdx >= 0 && filtered[activeIdx]) {
          e.preventDefault();
          selectPatient(filtered[activeIdx]);
        } else {
          closeMenu();
        }
      } else if (e.key === 'Escape') {
        closeMenu();
      }
    });

    inputEl.addEventListener('blur', () => {
      isTyping = false;
      closeMenu();
      sync();
    });

    if (clearEl) {
      clearEl.addEventListener('click', () => {
        isTyping = false;
        inputEl.value = '';
        if (onChange) onChange('', null);
        updateStatus();
        inputEl.focus();
      });
    }

    if (refreshEl) {
      refreshEl.addEventListener('click', () => load(true));
    }

    onUpdate(sync);
    return { sync };
  }

  // Modal condiviso per ispezionare il dettaglio degli ultimi invii
  let currentReloadFn = null;
  let currentCopyText = '';

  function openHistoryModal({ title, meta, ok, statusLabel, summaryRows, payload, response, onReload }) {
    const dlg = document.getElementById('history-detail-dialog');
    if (!dlg) return;

    document.getElementById('hd-title').textContent = title || 'Dettaglio invio';
    document.getElementById('hd-meta').textContent = meta || '';
    const badge = document.getElementById('hd-badge');
    badge.className = 'badge ' + (ok ? 'badge-ok' : 'badge-err');
    badge.textContent = ok ? 'OK' : String(statusLabel || 'ERR');

    const sumBox = document.getElementById('hd-summary');
    sumBox.textContent = '';
    if (Array.isArray(summaryRows) && summaryRows.length) {
      summaryRows.forEach((r) => {
        const row = document.createElement('div');
        row.className = 'history-row';
        const head = document.createElement('div');
        head.className = 'history-row-head';
        const left = document.createElement('span');
        left.textContent = r.title || '';
        const right = document.createElement('span');
        right.className = 'muted small';
        right.textContent = r.sub || '';
        head.append(left, right);
        const body = document.createElement('div');
        body.className = 'history-row-body';
        body.textContent = r.body || '';
        row.append(head, body);
        sumBox.appendChild(row);
      });
    } else if (!payload) {
      const p = document.createElement('p');
      p.className = 'muted small';
      p.textContent = 'Dettaglio completo non disponibile per questo invio precedente.';
      sumBox.appendChild(p);
    }

    const payloadWrap = document.getElementById('hd-payload-wrap');
    const payloadPre = document.getElementById('hd-payload');
    if (payload) {
      currentCopyText = typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
      payloadPre.textContent = currentCopyText;
      payloadWrap.hidden = false;
      payloadWrap.open = !(Array.isArray(summaryRows) && summaryRows.length);
    } else {
      currentCopyText = '';
      payloadWrap.hidden = true;
    }

    const respWrap = document.getElementById('hd-response-wrap');
    const respPre = document.getElementById('hd-response');
    if (response !== undefined && response !== null) {
      respPre.textContent = typeof response === 'string' ? response : JSON.stringify(response, null, 2);
      respWrap.hidden = false;
      respWrap.open = !ok;
    } else {
      respWrap.hidden = true;
    }

    const copyBtn = document.getElementById('hd-copy');
    copyBtn.hidden = !currentCopyText;
    copyBtn.textContent = 'Copia JSON';

    const reloadBtn = document.getElementById('hd-reload');
    currentReloadFn = typeof onReload === 'function' ? onReload : null;
    reloadBtn.hidden = !currentReloadFn;

    dlg.showModal();
  }

  document.addEventListener('click', async (e) => {
    if (e.target && e.target.id === 'hd-copy' && currentCopyText) {
      try {
        await navigator.clipboard.writeText(currentCopyText);
        e.target.textContent = 'Copiato!';
      } catch {
        e.target.textContent = 'Errore';
      }
      setTimeout(() => { e.target.textContent = 'Copia JSON'; }, 1500);
    }
    if (e.target && e.target.id === 'hd-reload' && currentReloadFn) {
      const fn = currentReloadFn;
      const dlg = document.getElementById('history-detail-dialog');
      if (dlg) dlg.close();
      fn();
    }
  });

  window.AmicaPatients = {
    load,
    getList: () => store.patients,
    findById,
    onUpdate,
    bindCombobox,
    openHistoryModal,
  };
})();
