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
   * Collega un selettore pazienti ricercabile (input ricerca + select + refresh + stato).
   */
  function bindPicker({ searchEl, selectEl, refreshEl, statusEl, getCurrentId, onPick }) {
    function renderOptions() {
      if (!selectEl) return;
      const q = (searchEl ? searchEl.value : '').trim().toLowerCase();
      const current = String(getCurrentId ? getCurrentId() : '').trim();

      const filtered = q
        ? store.patients.filter(
            (p) =>
              p.id.toLowerCase().includes(q) ||
              (p.name && p.name.toLowerCase().includes(q)) ||
              p.label.toLowerCase().includes(q)
          )
        : store.patients;

      selectEl.textContent = '';
      const placeholder = document.createElement('option');
      placeholder.value = '';
      if (store.loading) {
        placeholder.textContent = 'Caricamento pazienti da MongoDB…';
      } else if (store.error) {
        placeholder.textContent = 'Lista pazienti non disponibile';
      } else if (!filtered.length) {
        placeholder.textContent = q ? 'Nessun paziente trovato per la ricerca' : 'Nessun paziente in amica-patients';
      } else {
        placeholder.textContent = `Seleziona paziente (${filtered.length})…`;
      }
      selectEl.appendChild(placeholder);

      filtered.forEach((p) => {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.label;
        selectEl.appendChild(opt);
      });

      if (current && filtered.some((p) => p.id === current)) {
        selectEl.value = current;
      } else {
        selectEl.value = '';
      }

      if (statusEl) {
        if (store.loading) {
          statusEl.textContent = 'Caricamento pazienti da amica-patients…';
          statusEl.className = 'patient-status muted';
        } else if (store.error) {
          statusEl.textContent = store.error;
          statusEl.className = 'patient-status status-err';
        } else {
          const matched = findById(current);
          if (matched) {
            statusEl.textContent = `Selezionato: ${matched.label}`;
            statusEl.className = 'patient-status status-ok';
          } else {
            statusEl.textContent = `${store.patients.length} pazienti disponibili in amica-patients.patients_patient`;
            statusEl.className = 'patient-status muted';
          }
        }
      }
    }

    if (searchEl) {
      searchEl.addEventListener('input', renderOptions);
    }
    if (selectEl) {
      selectEl.addEventListener('change', () => {
        const val = selectEl.value;
        if (val && onPick) onPick(val, findById(val));
        renderOptions();
      });
    }
    if (refreshEl) {
      refreshEl.addEventListener('click', () => load(true));
    }

    onUpdate(renderOptions);

    return { sync: renderOptions };
  }

  window.AmicaPatients = {
    load,
    getList: () => store.patients,
    findById,
    onUpdate,
    bindPicker,
  };
})();
