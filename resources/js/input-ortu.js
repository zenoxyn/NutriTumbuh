/**
 * Input Orang Tua - Rencana Makan Mingguan
 * File: input-ortu.js
 */
document.addEventListener('DOMContentLoaded', () => {
  const tagsContainer = document.getElementById('ingredients-tags');
  const ingredientSearch = document.getElementById('ingredient-search');
  const errorBox = document.getElementById('input-error');
  let selectedIngredients = [];

  if (document.querySelector('.ingredient-tag.selected')) {
    document.querySelectorAll('.ingredient-tag.selected').forEach((t) => {
      selectedIngredients.push({ id: t.dataset.bahanId || null, nama: t.dataset.ingredient });
    });
  }

  function setError(pesan) {
    if (errorBox) {
      errorBox.textContent = pesan || '';
      errorBox.style.display = pesan ? 'flex' : 'none';
    }
    if (pesan && window.NutriUI && window.NutriUI.toast) {
      window.NutriUI.toast(pesan, 'error');
    }
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text == null ? '' : String(text);
    return div.innerHTML;
  }

  const CHECK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" style="width:14px;height:14px;"><polyline points="20 6 9 17 4 12"/></svg>';

  function tambahTag(nama, bahanId) {
    const sudah = selectedIngredients.some((i) => i.nama.toLowerCase() === nama.toLowerCase());
    if (sudah) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ingredient-tag selected';
    btn.dataset.ingredient = nama;
    if (bahanId) btn.dataset.bahanId = bahanId;
    btn.innerHTML = `<span class="check-icon">${CHECK_SVG}</span> ${escapeHtml(nama)}`;
    btn.addEventListener('click', () => {
      btn.remove();
      selectedIngredients = selectedIngredients.filter((i) => i.nama.toLowerCase() !== nama.toLowerCase());
    });
    tagsContainer.appendChild(btn);
    selectedIngredients.push({ id: bahanId || null, nama });
  }

  function hapusTag(nama) {
    selectedIngredients = selectedIngredients.filter((i) => i.nama.toLowerCase() !== nama.toLowerCase());
  }

  document.querySelectorAll('.ingredient-tag').forEach((tag) => {
    tag.addEventListener('click', () => {
      const ingredient = tag.dataset.ingredient;

      if (tag.classList.contains('selected')) {
        tag.classList.remove('selected');
        tag.textContent = ingredient;
        hapusTag(ingredient);
      } else {
        tag.classList.add('selected');
        tag.innerHTML = `<span class="check-icon">${CHECK_SVG}</span> ${escapeHtml(ingredient)}`;
        selectedIngredients.push({ id: tag.dataset.bahanId || null, nama: ingredient });
      }
    });
  });

  // Autocomplete katalog bahan
  const searchWrap = ingredientSearch.closest('.search-ingredients') || ingredientSearch.parentElement;
  const saranBox = document.createElement('div');
  saranBox.id = 'ingredient-suggest';
  saranBox.className = 'ingredient-suggest-box';
  saranBox.style.display = 'none';
  searchWrap.insertAdjacentElement('afterend', saranBox);

  let debounceTimer = null;

  function tutupSaran() {
    saranBox.style.display = 'none';
    saranBox.innerHTML = '';
  }

  ingredientSearch.addEventListener('input', () => {
    clearTimeout(debounceTimer);
    const kata = ingredientSearch.value.trim();
    if (kata.length < 2 || !(window.NutriApi && window.NutriApi.getToken())) {
      tutupSaran();
      return;
    }
    debounceTimer = setTimeout(async () => {
      try {
        const hasil = await window.NutriApi.bahanSearch(kata, 10);
        const items = Array.isArray(hasil) ? hasil : (hasil && hasil.data) || [];
        if (items.length === 0) {
          tutupSaran();
          return;
        }
        saranBox.innerHTML = '';
        items.forEach((b) => {
          const el = document.createElement('button');
          el.type = 'button';
          el.className = 'ingredient-suggest-item';
          el.innerHTML = `<strong>${escapeHtml(b.nama_bahan)}</strong> <span class="ingredient-suggest-group">${escapeHtml(b.kelompok_gizi || '')}</span>`;
          el.addEventListener('mousedown', (e) => {
            e.preventDefault();
            tambahTag(b.nama_bahan, b.id);
            ingredientSearch.value = '';
            tutupSaran();
          });
          saranBox.appendChild(el);
        });
        saranBox.style.display = 'block';
      } catch {
        tutupSaran();
      }
    }, 300);
  });

  ingredientSearch.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') tutupSaran();
  });
  ingredientSearch.addEventListener('blur', () => setTimeout(tutupSaran, 150));

  ingredientSearch.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && ingredientSearch.value.trim()) {
      e.preventDefault();
      tambahTag(ingredientSearch.value.trim(), null);
      ingredientSearch.value = '';
      tutupSaran();
    }
  });

  // 2. Generate Recommendations (API real)
  const btnGenerate = document.getElementById('btn-generate');
  const recommendationsSection = document.getElementById('recommendations-section');
  const menuGrid = document.getElementById('menu-cards-grid');

  function tampilkanPesanMenu(pesan, denganGambar = false) {
    if (!menuGrid) return;
    menuGrid.innerHTML = '';

    const kotak = document.createElement('div');
    kotak.className = 'menu-empty-state';

    if (denganGambar) {
      const gambar = document.createElement('img');
      gambar.src = '/img/placeholder-menu.svg';
      gambar.alt = '';
      gambar.className = 'menu-empty-image';
      kotak.appendChild(gambar);
    }

    const teks = document.createElement('p');
    teks.textContent = pesan;
    kotak.appendChild(teks);
    menuGrid.appendChild(kotak);
  }

  async function resolveBahanId(item) {
    if (item.id) return item.id;
    if (!(window.NutriApi && window.NutriApi.getToken())) return null;
    try {
      const hasil = await window.NutriApi.bahanSearch(item.nama, 3);
      const items = Array.isArray(hasil) ? hasil : (hasil && hasil.data) || [];
      return items.length > 0 ? items[0].id : null;
    } catch {
      return null;
    }
  }

  async function anakAktifId() {
    const tersimpan = sessionStorage.getItem('lastAnakId');
    if (tersimpan) return tersimpan;
    const list = await window.NutriApi.anakList();
    const items = Array.isArray(list) ? list : (list && list.data) || [];
    if (items.length === 0) return null;
    sessionStorage.setItem('lastAnakId', items[0].anak_id);
    return items[0].anak_id;
  }

  function tampilkanHasilReal(data) {
    const grid = recommendationsSection.querySelector('.menu-cards-grid');
    const banners = [];
    if (data.defisiensi_terdeteksi && data.defisiensi_terdeteksi.length > 0) {
      banners.push(`<p class="recommendation-focus-note">Fokus perbaikan: ${escapeHtml(data.defisiensi_terdeteksi.join(', '))}.</p>`);
    }
    if (data.peringatan) {
      banners.push(`<div class="nt-alert nt-alert--warning">${escapeHtml(data.peringatan)}</div>`);
    }
    if (data.mode_demo) {
      banners.push(`<div class="demo-banner"><strong>Mode demo — data belum terverifikasi.</strong> ${escapeHtml(data.peringatan_demo || '')}</div>`);
    }
    if (data.saran) {
      banners.push(`<div class="nt-alert nt-alert--warning">${escapeHtml(data.saran)}</div>`);
    }
    if (data.pemeriksaan_pantangan === 'tidak_dilakukan') {
      banners.push('<p class="recommendation-subtle-note">Data alergi/pantangan anak belum diisi, sehingga penyaringan alergen tidak dilakukan. Lengkapi dari dashboard bila ada alergi.</p>');
    }
    if (data.jumlah_rekomendasi === 0 && !data.saran) {
      banners.push('<p class="recommendation-subtle-note">Tidak ada rekomendasi yang cocok. Coba tambah bahan yang berbeda.</p>');
    }

    const info = banners.length ? `<div class="recommendation-info-stack">${banners.join('')}</div>` : '';

    const kartu = (data.menu || []).map((m, idx) => `
      <div class="menu-card">
        <div class="menu-card-header">
          <h3 class="menu-title">Opsi ${idx + 1}</h3>
          <span class="menu-calories">${m.kecocokan_bahan ? `${escapeHtml(m.kecocokan_bahan)} cocok` : 'Rekomendasi umum'}</span>
        </div>
        ${m.label_data === 'DEMO_BELUM_TERVERIFIKASI' ? '<div class="menu-demo-badge">Demo — belum terverifikasi</div>' : ''}
        <div class="menu-porsi-badge">
          Menghasilkan: ${escapeHtml(m.jumlah_porsi_hasil || '-')} Porsi
        </div>
        ${m.perlu_modifikasi ? `<div class="menu-mod-alert"><strong>Perlu modifikasi:</strong> ${escapeHtml(m.instruksi_modifikasi || m.peringatan_modifikasi || '')}</div>` : ''}
        <div class="meal-section">
          <div class="meal-info">
            <h4 class="meal-name">${escapeHtml(m.nama_resep)}</h4>
            <p class="meal-meta-text">${escapeHtml(m.kategori_gizi || 'Menu bergizi')}</p>
            ${m.alasan_peringkat ? `<p class="meal-meta-text">${escapeHtml(m.alasan_peringkat)}</p>` : ''}
            ${Array.isArray(m.alergen) && m.alergen.length ? `<p class="meal-allergen-text">Alergen: ${escapeHtml(m.alergen.join(', '))}</p>` : ''}
            ${m.catatan_resep ? `<p class="meal-note-text">${escapeHtml(m.catatan_resep)}</p>` : ''}
          </div>
        </div>
        <a href="/resep-detail?id=${encodeURIComponent(m.resep_id)}" class="btn-see-more" data-resep-id="${escapeHtml(m.resep_id)}">Lihat Resep →</a>
      </div>`).join('');

    grid.innerHTML = info + kartu;

    grid.querySelectorAll('.btn-see-more[data-resep-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        sessionStorage.setItem('selectedResepId', btn.getAttribute('data-resep-id'));
        sessionStorage.removeItem('selectedResep');
        window.location.href = '/resep-detail';
      });
    });

    recommendationsSection.style.display = 'block';
    recommendationsSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  btnGenerate.addEventListener('click', async () => {
    const originalText = btnGenerate.innerHTML;
    btnGenerate.innerHTML = 'Sedang Membuat Rekomendasi...';
    btnGenerate.disabled = true;
    setError('');

    try {
      if (!(window.NutriApi && window.NutriApi.getToken())) {
        setError('Silakan login terlebih dahulu untuk rekomendasi personal.');
        window.location.href = '/login';
        return;
      }

      const ids = (await Promise.all(selectedIngredients.map(resolveBahanId))).filter(Boolean);
      const dilewati = selectedIngredients.length - ids.length;

      const anakId = await anakAktifId();
      if (!anakId) {
        setError('Belum ada data anak. Lengkapi pendaftaran anak terlebih dahulu.');
        return;
      }

      recommendationsSection.style.display = 'block';
      tampilkanPesanMenu('Sedang membuat rekomendasi...');

      const hasil = await window.NutriApi.rekomendasi(anakId, {
        bahan_tersedia: ids,
        top_k: 5,
      });

      if (dilewati > 0) {
        hasil.saran = (hasil.saran ? `${hasil.saran} ` : '')
          + `${dilewati} bahan tidak dikenal di katalog dan dilewati.`;
      }

      tampilkanHasilReal(hasil);
    } catch (err) {
      console.error('Rekomendasi API gagal:', err && err.message);
      tampilkanPesanMenu('Rekomendasi belum tersedia. Periksa koneksi lalu coba lagi.', true);
      setError((err && err.message) || 'Rekomendasi gagal dimuat. Periksa koneksi lalu coba lagi.');
    } finally {
      btnGenerate.innerHTML = originalText;
      btnGenerate.disabled = false;
    }
  });
});