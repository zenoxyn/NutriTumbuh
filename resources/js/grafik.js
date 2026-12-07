import Chart from 'chart.js/auto';

const charts = new WeakMap();

const FONT_FAMILY = "'Plus Jakarta Sans', system-ui, -apple-system, sans-serif";

const KATEGORI_WARNA = {
  NORMAL_LOW_RISK: '#0d6e4e',
  AT_RISK_MONITORING: '#d97706',
  HIGH_RISK_REFERRAL: '#dc2626',
};

function destroyChart(canvas) {
  const chart = charts.get(canvas);
  if (chart) {
    chart.destroy();
    charts.delete(canvas);
  }
}

function formatAngka(nilai) {
  return Number(nilai).toLocaleString('id-ID', {
    maximumFractionDigits: 1,
  });
}

export function renderDonutDistribusi(canvas, { baik = 0, kurang = 0, buruk = 0 } = {}) {
  if (!canvas) return;

  destroyChart(canvas);

  const total = baik + kurang + buruk;
  const datasetData = total > 0 ? [baik, kurang, buruk] : [1];
  const datasetColors = total > 0
    ? ['#0d6e4e', '#d97706', '#dc2626']
    : ['#e2e8e2'];

  const chart = new Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: total > 0
        ? ['Normal / Risiko Rendah', 'Perlu Pemantauan', 'Perlu Rujukan']
        : ['Belum ada pengukuran'],
      datasets: [{
        data: datasetData,
        backgroundColor: datasetColors,
        borderColor: '#ffffff',
        borderWidth: total > 0 ? 3 : 0,
        hoverOffset: total > 0 ? 4 : 0,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: true,
      cutout: '72%',
      plugins: {
        legend: { display: false },
        tooltip: {
          enabled: total > 0,
          backgroundColor: '#0f172a',
          padding: 10,
          cornerRadius: 10,
          titleFont: { family: FONT_FAMILY, size: 12, weight: '600' },
          bodyFont: { family: FONT_FAMILY, size: 12 },
          callbacks: {
            label: (ctx) => {
              const val = ctx.parsed || 0;
              const pct = total > 0 ? Math.round((val / total) * 100) : 0;
              return `${ctx.label}: ${val} anak (${pct}%)`;
            },
          },
        },
      },
    },
  });

  charts.set(canvas, chart);
}

export function renderPrevalensi(canvas, data) {
  if (!canvas || !Array.isArray(data) || data.length === 0) return;

  destroyChart(canvas);

  const labels = data.map((item) => item.label);
  const nilai = data.map((item) => item.persen_perlu_perhatian);
  const points = data.map((item) => {
    if (item.persen_perlu_perhatian === null) return 0;
    return item.denominator_kecil ? 5 : 4;
  });

  const ctx = canvas.getContext('2d');
  const gradient = ctx
    ? (() => {
        const g = ctx.createLinearGradient(0, 0, 0, canvas.height || 240);
        g.addColorStop(0, 'rgba(13, 110, 78, 0.18)');
        g.addColorStop(1, 'rgba(13, 110, 78, 0.0)');
        return g;
      })()
    : 'rgba(13, 110, 78, 0.1)';

  const chart = new Chart(canvas, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: '% perlu perhatian',
        data: nilai,
        borderColor: '#0d6e4e',
        borderWidth: 2.5,
        backgroundColor: gradient,
        pointBackgroundColor: data.map((item) => (
          item.denominator_kecil ? '#dc2626' : '#0d6e4e'
        )),
        pointBorderColor: '#ffffff',
        pointBorderWidth: 2,
        pointRadius: points,
        pointHoverRadius: 6,
        spanGaps: false,
        tension: 0.3,
        fill: true,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'index',
        intersect: false,
      },
      scales: {
        x: {
          grid: { display: false },
          border: { display: false },
          ticks: {
            color: '#64748b',
            font: { family: FONT_FAMILY, size: 11.5 },
          },
        },
        y: {
          beginAtZero: true,
          max: 100,
          border: { display: false, dash: [4, 4] },
          grid: {
            color: 'rgba(148, 163, 184, 0.18)',
          },
          ticks: {
            color: '#64748b',
            font: { family: FONT_FAMILY, size: 11.5 },
            callback: (value) => `${value}%`,
          },
        },
      },
      plugins: {
        legend: {
          display: false,
        },
        tooltip: {
          backgroundColor: '#0f172a',
          padding: 12,
          cornerRadius: 10,
          titleFont: { family: FONT_FAMILY, size: 12.5, weight: '600' },
          bodyFont: { family: FONT_FAMILY, size: 12 },
          callbacks: {
            label: (context) => {
              const item = data[context.dataIndex];
              if (item.persen_perlu_perhatian === null) {
                return 'Belum ada data pengukuran';
              }

              const baris = [
                `${formatAngka(item.persen_perlu_perhatian)}% perlu perhatian (n=${item.total_diukur})`,
                `Normal ${item.normal} · Pantau ${item.at_risk} · Rujuk ${item.high_risk}`,
              ];

              if (item.tidak_terklasifikasi > 0) {
                baris.push(`Tidak terklasifikasi ${item.tidak_terklasifikasi}`);
              }
              if (item.denominator_kecil) {
                baris.push('Denominator kecil — tafsirkan hati-hati');
              }

              return baris;
            },
          },
        },
      },
    },
  });

  charts.set(canvas, chart);
}

export function renderPertumbuhan(canvas, payload, indikator = 'bb_u') {
  if (!canvas || !payload) return;

  destroyChart(canvas);

  const acuan = payload.acuan && Array.isArray(payload.acuan[indikator])
    ? payload.acuan[indikator]
    : [];
  const titik = Array.isArray(payload.titik) ? payload.titik : [];
  const berat = indikator === 'bb_u';
  const labelSumbu = berat ? 'Berat badan (kg)' : 'Tinggi badan (cm)';

  const garis = [
    { kunci: 'sd_minus3', label: '-3 SD', warna: '#fca5a5', dash: [4, 4], width: 1.2 },
    { kunci: 'sd_minus2', label: '-2 SD', warna: '#f59e0b', dash: [5, 3], width: 1.4 },
    { kunci: 'median', label: 'Median WHO', warna: '#64748b', dash: [], width: 2 },
    { kunci: 'sd_plus2', label: '+2 SD', warna: '#f59e0b', dash: [5, 3], width: 1.4 },
    { kunci: 'sd_plus3', label: '+3 SD', warna: '#fca5a5', dash: [4, 4], width: 1.2 },
  ];

  const datasets = garis.map((garisAcuan) => ({
    label: garisAcuan.label,
    data: acuan.map((row) => ({
      x: row.usia_bulan,
      y: row[garisAcuan.kunci],
    })),
    borderColor: garisAcuan.warna,
    borderDash: garisAcuan.dash,
    backgroundColor: 'transparent',
    borderWidth: garisAcuan.width,
    pointRadius: 0,
    pointHoverRadius: 0,
    tension: 0.25,
  }));

  datasets.push({
    label: 'Anak',
    data: titik.map((item) => ({
      x: item.usia_bulan_saat_ukur ?? item.umur_bulan,
      y: berat ? item.berat_kg : item.tinggi_cm,
      _titik: item,
    })),
    borderColor: '#0d6e4e',
    backgroundColor: '#0d6e4e',
    borderWidth: 2.8,
    pointRadius: 5.5,
    pointHoverRadius: 7.5,
    pointBackgroundColor: titik.map((item) => (
      KATEGORI_WARNA[item.kategori_pemantauan] || '#475569'
    )),
    pointBorderColor: '#ffffff',
    pointBorderWidth: 2,
    tension: 0.22,
  });

  const chart = new Chart(canvas, {
    type: 'line',
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: {
        mode: 'nearest',
        intersect: false,
      },
      scales: {
        x: {
          type: 'linear',
          min: 0,
          max: 60,
          grid: {
            color: 'rgba(148, 163, 184, 0.12)',
          },
          border: { display: false },
          title: {
            display: true,
            text: 'Usia (bulan)',
            color: '#64748b',
            font: { family: FONT_FAMILY, size: 12, weight: '600' },
          },
          ticks: {
            stepSize: 6,
            color: '#64748b',
            font: { family: FONT_FAMILY, size: 11.5 },
          },
        },
        y: {
          beginAtZero: false,
          grid: {
            color: 'rgba(148, 163, 184, 0.16)',
          },
          border: { display: false },
          title: {
            display: true,
            text: labelSumbu,
            color: '#64748b',
            font: { family: FONT_FAMILY, size: 12, weight: '600' },
          },
          ticks: {
            color: '#64748b',
            font: { family: FONT_FAMILY, size: 11.5 },
          },
        },
      },
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            boxWidth: 12,
            boxHeight: 2,
            padding: 16,
            color: '#475569',
            font: { family: FONT_FAMILY, size: 11.5, weight: '500' },
            filter: (item) => item.text !== 'Anak',
          },
        },
        tooltip: {
          backgroundColor: '#0f172a',
          padding: 12,
          cornerRadius: 10,
          titleFont: { family: FONT_FAMILY, size: 12.5, weight: '600' },
          bodyFont: { family: FONT_FAMILY, size: 12 },
          filter: (context) => context.dataset.label === 'Anak',
          callbacks: {
            label: (context) => {
              const item = context.raw._titik;
              if (!item) return '';

              const ukuran = berat
                ? `${formatAngka(item.berat_kg)} kg`
                : `${formatAngka(item.tinggi_cm)} cm`;

              return [
                `${item.tanggal_ukur} · ${formatAngka(item.usia_bulan_saat_ukur ?? item.umur_bulan)} bln`,
                `${ukuran} · ${item.kategori_pemantauan || 'Tidak terklasifikasi'}`,
              ];
            },
          },
        },
      },
    },
  });

  charts.set(canvas, chart);
}
