export interface AkgGroup {
  label: string;
  energi: number;
  protein: number;
  lemak: number;
  karbohidrat: number;
  zat_besi: number;
  seng: number;
}

export const NUTRITION_CONFIG = {
  akg: {
    '0-5bln': { label: '0–5 bulan', energi: 550, protein: 9, lemak: 31, karbohidrat: 59, zat_besi: 0.3, seng: 1.1 },
    '6-11bln': { label: '6–11 bulan', energi: 800, protein: 15, lemak: 35, karbohidrat: 105, zat_besi: 11, seng: 3 },
    '1-3th': { label: '1–3 tahun', energi: 1350, protein: 20, lemak: 45, karbohidrat: 215, zat_besi: 7, seng: 3 },
    '4-6th': { label: '4–6 tahun', energi: 1400, protein: 25, lemak: 50, karbohidrat: 220, zat_besi: 10, seng: 5 },
  } as Record<string, AkgGroup>,

  cutoff_cukup: 80.0,
  cutoff_kurang: 70.0,

  zscore: {
    versi_aturan: 'permenkes-2-2020-baseline-v1',
    umur_min_bulan: 0,
    umur_max_bulan: 60,
    ambang: {
      bb_u: {
        sangat_kurang_max: -3.0,
        kurang_max: -2.0,
        normal_max: 1.0,
      },
      tb_u: {
        sangat_pendek_max: -3.0,
        pendek_max: -2.0,
        normal_max: 3.0,
      },
      bb_tb: {
        gizi_buruk_max: -3.0,
        gizi_kurang_max: -2.0,
        normal_max: 1.0,
        berisiko_lebih_max: 2.0,
        gizi_lebih_max: 3.0,
      },
      pemantauan: {
        high_risk_max: -3.0,
        at_risk_max: -2.0,
        bb_tb_at_risk_max: 2.0,
        bb_u_at_risk_max: 1.0,
      },
    },
  },

  kader: {
    bulan_default: 6,
    bulan_maks: 12,
    denominator_min: 5,
    zona_waktu: 'Asia/Jakarta',
  },

  rekomendasi: {
    versi_aturan: 'hybrid-baseline-v1',
    bobot_gizi_umum: 0.6,
    bobot_relevansi: 0.4,
    top_k_default: 5,
    top_k_maks: 5,
  },
};

export const WILAYAH_CONFIG = {
  desa: process.env.DESA_NAMA || null,
  daftar: [
    'Posyandu Melati',
    'Posyandu Mawar',
    'Posyandu Kecubung',
  ],
};

export function todayLocalISO(): string {
  const now = new Date();
  // Format in Asia/Jakarta (UTC+7) to match APP_TIMEZONE=Asia/Jakarta
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.APP_TIMEZONE || 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return formatter.format(now);
}
