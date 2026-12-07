/**
 * Perhatian Kader - Data Controller
 * File: perhatian-kader.js
 * Sumber data: API backend (tanpa mock). Hanya anak yang perlu perhatian
 * (status selain normal, termasuk yang belum diukur).
 */

const PERHATIAN_STATUS = {
  AT_RISK_MONITORING: { label: 'Perlu Pemantauan', cls: 'gizi-kurang', avatar: 'yellow' },
  HIGH_RISK_REFERRAL: { label: 'Perlu Rujukan', cls: 'gizi-buruk', avatar: 'red' },
};

function inisial(nama) {
  if (!nama) return '?';
  return nama.trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text == null ? '' : String(text);
  return div.innerHTML;
}

function viewDetailAnak(anakId) {
  sessionStorage.setItem('selectedAnakKader', JSON.stringify({ anak_id: anakId }));
  window.location.href = `/riwayat-kader?id=${encodeURIComponent(anakId)}`;
}

// ==========================================
// RENDER TABEL
// ==========================================
function renderTable(data) {
  const tbody = document.getElementById('riwayat-table-body');
  if (!tbody) return;

  if (!data || data.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="table-empty-cell">Tidak ada balita yang perlu perhatian saat ini</td></tr>';
    return;
  }

  tbody.innerHTML = data.map((child) => {
    const ukur = child.ukur_terakhir || null;
    const meta = (ukur && PERHATIAN_STATUS[ukur.kategori_pemantauan])
      || { label: 'Belum Diukur', cls: 'belum-ukur', avatar: 'gray' };
    const id = escapeHtml(child.anak_id);

    return `
      <tr class="perhatian-row" data-anak-id="${id}">
        <td>
          <div class="user-cell">
            <div class="user-avatar ${meta.avatar}">${escapeHtml(inisial(child.nama))}</div>
            <span class="user-name">${escapeHtml(child.nama || '-')}</span>
          </div>
        </td>
        <td>${escapeHtml(child.usia_bulan)} Bulan <span class="perhatian-jk">(${escapeHtml(child.jenis_kelamin)})</span></td>
        <td>${escapeHtml(child.pemilik_nama || '-')}</td>
        <td>${escapeHtml(child.wilayah || '-')}</td>
        <td><span class="badge-status ${meta.cls}">${meta.label}</span></td>
        <td>
          <div class="perhatian-actions">
            <button type="button" class="btn-lihat btn-lihat--primary" data-action="lihat" data-id="${id}">Detail</button>
            <button type="button" class="btn-lihat" data-action="ukur" data-id="${id}">Ukur</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  tbody.querySelectorAll('.perhatian-row').forEach((row) => {
    row.addEventListener('click', () => {
      viewDetailAnak(row.getAttribute('data-anak-id'));
    });
  });

  tbody.querySelectorAll('[data-action="lihat"]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      viewDetailAnak(btn.getAttribute('data-id'));
    });
  });

  tbody.querySelectorAll('[data-action="ukur"]').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      window.location.href = `/ukur-kader?anak_id=${encodeURIComponent(btn.getAttribute('data-id'))}`;
    });
  });
}

// ==========================================
// INISIALISASI
// ==========================================
document.addEventListener('DOMContentLoaded', async () => {
  try {
    if (!(window.NutriApi && window.NutriApi.getToken())) {
      window.location.href = '/login';
      return;
    }

    const profil = await window.NutriApi.me();
    if (profil.role !== 'kader' && profil.role !== 'admin') {
      window.location.href = '/db-ortu';
      return;
    }

    const list = await window.NutriApi.get('/anak?ringkas_ukur=1&limit=100');
    const items = Array.isArray(list) ? list : (list && list.data) || [];

    const perlu = items.filter((c) => {
      const ukur = c.ukur_terakhir;
      if (!ukur || !ukur.kategori_pemantauan) return true;
      return ukur.kategori_pemantauan !== 'NORMAL_LOW_RISK';
    });

    renderTable(perlu);
  } catch (e) {
    console.error('Gagal memuat data perhatian:', e && e.message);
    renderTable(null);
  }
});
