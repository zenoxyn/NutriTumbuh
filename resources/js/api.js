/**
 * NutriTumbuh API client — dinas backend Laravel /api/v1 (envelope SKPL §5.4.1).
 *
 * Sukses: { success: true, data, message }
 * Galat:  { success: false, error_code, message, errors? }
 *
 * Diekspos sebagai window.NutriApi agar bisa dipakai skrip inline Blade.
 */
(function () {
  const BASE = '/api/v1';
  const K_TOKEN = 'nutrisi_token';
  const K_ROLE = 'nutrisi_role';
  const K_USER_ID = 'nutrisi_user_id';

  class ApiError extends Error {
    constructor(errorCode, message, status, errors) {
      super(message || errorCode);
      this.name = 'ApiError';
      this.error_code = errorCode;
      this.status = status;
      this.errors = errors || null;
    }
  }

  function getToken() {
    return localStorage.getItem(K_TOKEN);
  }

  function setSession({ token, role, user_id }) {
    if (token) localStorage.setItem(K_TOKEN, token);
    if (role) localStorage.setItem(K_ROLE, role);
    if (user_id) localStorage.setItem(K_USER_ID, user_id);
  }

  function clearSession() {
    localStorage.removeItem(K_TOKEN);
    localStorage.removeItem(K_ROLE);
    localStorage.removeItem(K_USER_ID);
  }

  function requireAuth() {
    if (!getToken()) {
      window.location.href = '/login';
      throw new ApiError('UNAUTHENTICATED', 'Silakan login terlebih dahulu.', 401);
    }
    return getToken();
  }

  async function request(method, path, body) {
    const headers = { Accept: 'application/json', 'Content-Type': 'application/json' };
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const res = await fetch(BASE + path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });

    let json = null;
    try {
      json = await res.json();
    } catch {
      throw new ApiError('NETWORK_ERROR', `Respons server tidak valid (HTTP ${res.status}).`, res.status);
    }

    if (json && json.success === true) {
      return json.data;
    }

    const code = (json && json.error_code) || 'UNKNOWN_ERROR';
    const message = (json && json.message) || `Terjadi kesalahan (HTTP ${res.status}).`;

    // Sesi kedaluwarsa / tidak sah -> buang token, arahkan ke login.
    if ((code === 'TOKEN_EXPIRED' || code === 'UNAUTHENTICATED') && token) {
      clearSession();
      if (!window.location.pathname.startsWith('/login')) {
        window.location.href = '/login';
      }
    }

    throw new ApiError(code, message, res.status, json && json.errors);
  }

  const get = (path) => request('GET', path);
  const post = (path, body) => request('POST', path, body);
  const put = (path, body) => request('PUT', path, body);
  const del = (path) => request('DELETE', path);

  window.NutriApi = {
    ApiError,
    getToken,
    setSession,
    clearSession,
    requireAuth,
    getRole: () => localStorage.getItem(K_ROLE),
    getUserId: () => localStorage.getItem(K_USER_ID),
    request,
    get,
    post,
    put,
    del,
    register: (payload) => post('/auth/register', payload),
    login: async (email, password) => {
      const data = await post('/auth/login', { email, password });
      setSession(data);
      return data;
    },
    logout: async () => {
      try {
        await post('/auth/logout', {});
      } finally {
        clearSession();
        try {
          sessionStorage.clear();
        } catch {
          // abaikan: privasi sebisa mungkin
        }
      }
    },
    me: () => get('/me'),
    anakList: () => get('/anak'),
    anakCreate: (payload) => post('/anak', payload),
    anakUpdate: (id, payload) => put(`/anak/${id}`, payload),
    anakDetail: (id) => get(`/anak/${id}`),
    ukurCreate: (anakId, payload) => post(`/anak/${anakId}/pertumbuhan`, payload),
    ukurRiwayat: (anakId, params) => {
      const q = params ? `?${new URLSearchParams(params).toString()}` : '';
      return get(`/anak/${anakId}/pertumbuhan${q}`);
    },
    trenPertumbuhan: (anakId, params) => {
      const q = params ? `?${new URLSearchParams(params).toString()}` : '';
      return get(`/anak/${anakId}/tren-pertumbuhan${q}`);
    },
    konsumsiList: (anakId, tanggal) => get(`/anak/${anakId}/konsumsi?tanggal=${tanggal}`),
    konsumsiRentang: (anakId, dari, sampai) => get(`/anak/${anakId}/konsumsi?dari_tanggal=${dari}&sampai_tanggal=${sampai}`),
    bahanSearch: (q, limit) => get(`/bahan-makanan?q=${encodeURIComponent(q)}&limit=${limit || 10}&untuk_konsumsi=1`),
    rekomendasi: (anakId, payload) => post(`/anak/${anakId}/rekomendasi-menu`, payload),
    resepDetail: (id) => get(`/resep/${id}`),
    bindLogoutButtons,
  };

  /**
   * Non-blocking UI feedback (toast + accessible confirmation dialog)
   * and automatic sidebar drawer toggling for .nt-shell pages.
   */
  function ensureToastStack() {
    let stack = document.getElementById('nt-toast-stack');
    if (!stack) {
      stack = document.createElement('div');
      stack.id = 'nt-toast-stack';
      stack.className = 'nt-toast-stack';
      stack.setAttribute('aria-live', 'polite');
      document.body.appendChild(stack);
    }
    return stack;
  }

  function showToast(message, type = 'info', duration = 3600) {
    if (!message) return;
    const stack = ensureToastStack();
    const toast = document.createElement('div');
    toast.className = `nt-toast nt-toast--${type}`;
    toast.textContent = String(message);
    stack.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 180ms ease';
      setTimeout(() => toast.remove(), 200);
    }, duration);
  }

  function showConfirm({ title = 'Konfirmasi', message = '', confirmLabel = 'Lanjutkan', cancelLabel = 'Batal', tone = 'primary' } = {}) {
    return new Promise((resolve) => {
      const existing = document.getElementById('nt-confirm-overlay');
      if (existing) existing.remove();

      const overlay = document.createElement('div');
      overlay.id = 'nt-confirm-overlay';
      overlay.className = 'nt-confirm-overlay';

      const dialog = document.createElement('div');
      dialog.className = 'nt-confirm-dialog';
      dialog.setAttribute('role', 'alertdialog');
      dialog.setAttribute('aria-modal', 'true');

      const h3 = document.createElement('h3');
      h3.textContent = title;
      const p = document.createElement('p');
      p.textContent = message;

      const actions = document.createElement('div');
      actions.className = 'nt-confirm-actions';

      const btnCancel = document.createElement('button');
      btnCancel.type = 'button';
      btnCancel.className = 'nt-btn nt-btn--secondary';
      btnCancel.textContent = cancelLabel;

      const btnConfirm = document.createElement('button');
      btnConfirm.type = 'button';
      btnConfirm.className = `nt-btn nt-btn--${tone === 'danger' ? 'danger' : 'primary'}`;
      btnConfirm.textContent = confirmLabel;

      actions.append(btnCancel, btnConfirm);
      dialog.append(h3, p, actions);
      overlay.appendChild(dialog);
      document.body.appendChild(overlay);
      btnCancel.focus();

      const close = (result) => {
        document.removeEventListener('keydown', onKey);
        overlay.remove();
        resolve(result);
      };
      const onKey = (ev) => {
        if (ev.key === 'Escape') close(false);
      };
      document.addEventListener('keydown', onKey);
      overlay.addEventListener('mousedown', (ev) => {
        if (ev.target === overlay) close(false);
      });
      btnCancel.addEventListener('click', () => close(false));
      btnConfirm.addEventListener('click', () => close(true));
    });
  }

  window.NutriUI = {
    toast: showToast,
    confirm: showConfirm,
  };

  function bindShellDrawer() {
    if (bindShellDrawer._done) return;
    bindShellDrawer._done = true;

    const getElements = () => ({
      sidebar: document.querySelector('.nt-sidebar'),
      backdrop: document.querySelector('.nt-shell-backdrop'),
    });

    const closeDrawer = () => {
      const { sidebar, backdrop } = getElements();
      sidebar?.classList.remove('is-open');
      backdrop?.classList.remove('is-open');
    };

    const toggleDrawer = () => {
      const { sidebar, backdrop } = getElements();
      if (!sidebar) return;
      const next = !sidebar.classList.contains('is-open');
      sidebar.classList.toggle('is-open', next);
      backdrop?.classList.toggle('is-open', next);
    };

    document.addEventListener('click', (e) => {
      if (e.target.closest('[data-shell-toggle]')) {
        e.preventDefault();
        toggleDrawer();
        return;
      }
      if (e.target.closest('.nt-shell-backdrop') || e.target.closest('[data-shell-close]')) {
        closeDrawer();
        return;
      }
      if (e.target.closest('.nt-sidebar .nt-nav-link') && window.innerWidth <= 1024) {
        closeDrawer();
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeDrawer();
    });
  }

  /**
   * Popup konfirmasi logout + auto-bind ke semua [data-logout].
   * Dipanggil otomatis saat DOM siap; aman dipanggil ulang.
   */
  function bindLogoutButtons() {
    bindShellDrawer();
    if (bindLogoutButtons._done) return;
    bindLogoutButtons._done = true;

    document.addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-logout]');
      if (!btn) return;
      e.preventDefault();
      const confirmed = await showConfirm({
        title: 'Keluar dari akun?',
        message: 'Sesi aktif akan diakhiri dan data sementara di perangkat ini dibersihkan.',
        confirmLabel: 'Ya, Keluar',
        cancelLabel: 'Batal',
        tone: 'danger',
      });
      if (!confirmed) return;
      try {
        await window.NutriApi.logout();
      } finally {
        window.location.href = '/login';
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bindLogoutButtons);
  } else {
    bindLogoutButtons();
  }
})();
