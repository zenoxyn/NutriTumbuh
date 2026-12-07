import { NUTRITION_CONFIG } from '../config.ts';
import type { AnakRecord, KonsumsiRecord } from '../store.ts';
import { findBahanByNameOrId, store } from '../store.ts';
import { ValidationError, umurBulanPenuh } from './zscore.ts';

export const NUTRITION_CONSTANTS = {
  STATUS_DIANALISIS: 'DIANALISIS',
  STATUS_BELUM_ADA_DATA: 'TIDAK_DAPAT_DIANALISIS_BELUM_ADA_DATA',
  STATUS_ANAK_SAKIT: 'TIDAK_DAPAT_DIANALISIS_ANAK_SAKIT',
  STATUS_TIDAK_ADA_DATA_VALID: 'TIDAK_DAPAT_DIANALISIS_TIDAK_ADA_DATA_VALID',
  STATUS_DATA_TIDAK_LENGKAP: 'DATA_TIDAK_LENGKAP',
  CATATAN: 'Status bersifat indikatif (asupan di bawah acuan AKG), bukan diagnosis defisiensi.',
  PENANDA_ANAK_SAKIT: 'Anak tercatat sedang sakit pada tanggal ini — data konsumsi tidak digunakan dalam analisis.',
};

export const ZAT_GIZI_MAP = [
  ['energi_per100g', 'energi'],
  ['protein_per100g', 'protein'],
  ['lemak_per100g', 'lemak'],
  ['karbohidrat_per100g', 'karbohidrat'],
  ['zat_besi_per100g', 'zat_besi'],
  ['zinc_per100g', 'seng'],
] as const;

export function kelompokUmur(umurBulan: number): string {
  if (umurBulan < 6) return '0-5bln';
  if (umurBulan < 12) return '6-11bln';
  if (umurBulan < 48) return '1-3th';
  return '4-6th';
}

export function statusAkg(persen: number): 'cukup' | 'kurang' | 'sangat_kurang' {
  if (persen >= NUTRITION_CONFIG.cutoff_cukup) return 'cukup';
  if (persen >= NUTRITION_CONFIG.cutoff_kurang) return 'kurang';
  return 'sangat_kurang';
}

function totalZatGizi(items: KonsumsiRecord[]): Record<string, number | null> {
  const total: Record<string, number | null> = {};
  const missing: Record<string, boolean> = {};
  for (const [kolom] of ZAT_GIZI_MAP) {
    total[kolom] = 0;
    missing[kolom] = false;
  }

  for (const row of items) {
    if (row.status_validitas !== 'VALID') continue;
    const bahan = findBahanByNameOrId(row.bahan_id);
    const faktor = row.porsi_gram / 100.0;

    for (const [kolom] of ZAT_GIZI_MAP) {
      const nilai = bahan ? bahan[kolom] : null;
      if (nilai === null || nilai === undefined) {
        missing[kolom] = true;
        continue;
      }
      total[kolom] = (total[kolom] ?? 0) + nilai * faktor;
    }
  }

  for (const [kolom] of ZAT_GIZI_MAP) {
    if (missing[kolom]) total[kolom] = null;
  }
  return total;
}

export function analisisGizi(anak: AnakRecord, tanggal: string) {
  if (tanggal < anak.tanggal_lahir) {
    throw new ValidationError({
      tanggal: ['Tanggal analisis tidak boleh sebelum tanggal lahir anak.'],
    });
  }

  const kondisi = store.kondisiHarians.find(
    (k) => k.anak_id === anak.id && k.tanggal_kondisi === tanggal,
  );
  const konsumsi = store.konsumsis.filter(
    (k) => k.anak_id === anak.id && k.tanggal_konsumsi === tanggal,
  );

  const umur = umurBulanPenuh(anak.tanggal_lahir, tanggal);
  const akg = NUTRITION_CONFIG.akg[kelompokUmur(umur)];
  const statusKondisi = kondisi?.status_kondisi ?? null;
  const sakit = statusKondisi === 'SAKIT';

  const dasar = {
    tanggal,
    kelompok_umur: akg.label,
    status_kondisi: statusKondisi,
    catatan: NUTRITION_CONSTANTS.CATATAN,
    jumlah_konsumsi: konsumsi.length,
  };

  if (konsumsi.length === 0) {
    return {
      ...dasar,
      ringkasan: [],
      rekomendasi_tersedia: false,
      status_analisis: NUTRITION_CONSTANTS.STATUS_BELUM_ADA_DATA,
      analisis_status: 'tidak_dapat_dianalisis',
      penanda: null,
      dikecualikan: [],
      jumlah_konsumsi_dianalisis: 0,
    };
  }

  const valid = sakit ? [] : konsumsi.filter((r) => r.status_validitas === 'VALID');
  const dikecualikan = konsumsi
    .filter((r) => sakit || r.status_validitas !== 'VALID')
    .map((r) => ({
      konsumsi_id: r.id,
      bahan_id: r.bahan_id,
      nama_bahan: findBahanByNameOrId(r.bahan_id)?.nama_bahan ?? null,
      alasan_invalid: sakit ? 'ANAK_SAKIT' : r.alasan_invalid,
    }));

  if (valid.length === 0) {
    return {
      ...dasar,
      ringkasan: [],
      rekomendasi_tersedia: false,
      status_analisis: sakit
        ? NUTRITION_CONSTANTS.STATUS_ANAK_SAKIT
        : NUTRITION_CONSTANTS.STATUS_TIDAK_ADA_DATA_VALID,
      analisis_status: 'tidak_dapat_dianalisis',
      penanda: sakit ? NUTRITION_CONSTANTS.PENANDA_ANAK_SAKIT : null,
      dikecualikan,
      jumlah_konsumsi_dianalisis: 0,
    };
  }

  const total = totalZatGizi(valid);
  let defisiensi = false;
  const ringkasan = ZAT_GIZI_MAP.map(([kolom, nama]) => {
    const target = Number(akg[nama as keyof typeof akg]);
    const val = total[kolom];
    if (val === null) {
      return {
        zat_gizi: nama,
        total: null,
        akg: target,
        persentase_akg: null,
        status: 'tidak_tersedia',
      };
    }
    const persen = target > 0 ? Math.round((val / target) * 1000) / 10 : 0;
    const st = statusAkg(persen);
    if (nama !== 'energi' && st !== 'cukup') defisiensi = true;
    return {
      zat_gizi: nama,
      total: Math.round(val * 100) / 100,
      akg: target,
      persentase_akg: persen,
      status: st,
    };
  });

  return {
    ...dasar,
    ringkasan,
    rekomendasi_tersedia: defisiensi,
    status_analisis: NUTRITION_CONSTANTS.STATUS_DIANALISIS,
    analisis_status: 'dianalisis',
    penanda: null,
    dikecualikan,
    jumlah_konsumsi_dianalisis: valid.length,
  };
}

export function agregatBulanan(anak: AnakRecord, bulan: string) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(bulan)) {
    throw new ValidationError({ bulan: ['Format bulan harus YYYY-MM.'] });
  }

  const [y, m] = bulan.split('-').map(Number);
  const startStr = `${bulan}-01`;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const endStr = `${bulan}-${String(lastDay).padStart(2, '0')}`;

  if (endStr < anak.tanggal_lahir) {
    throw new ValidationError({
      bulan: ['Bulan analisis tidak boleh sebelum tanggal lahir anak.'],
    });
  }

  const sakitDates = new Set(
    store.kondisiHarians
      .filter(
        (k) =>
          k.anak_id === anak.id &&
          k.tanggal_kondisi >= startStr &&
          k.tanggal_kondisi <= endStr &&
          k.status_kondisi === 'SAKIT',
      )
      .map((k) => k.tanggal_kondisi),
  );

  const byDate = new Map<string, KonsumsiRecord[]>();
  for (const row of store.konsumsis) {
    if (
      row.anak_id === anak.id &&
      row.tanggal_konsumsi >= startStr &&
      row.tanggal_konsumsi <= endStr
    ) {
      const list = byDate.get(row.tanggal_konsumsi) ?? [];
      list.push(row);
      byDate.set(row.tanggal_konsumsi, list);
    }
  }

  const validDates = Array.from(byDate.entries())
    .filter(([tgl, items]) => !sakitDates.has(tgl) && items.some((r) => r.status_validitas === 'VALID'))
    .sort(([a], [b]) => a.localeCompare(b));

  if (validDates.length === 0) {
    return {
      bulan,
      hari_tercatat: 0,
      hari_dikecualikan: byDate.size,
      rata_persen_akg: null,
      status: 'belum_tercatat',
      zat_terendah: null,
      rata_per_zat: {},
    };
  }

  const perHari: Array<Record<string, number | null>> = [];
  for (const [tgl, items] of validDates) {
    const umur = umurBulanPenuh(anak.tanggal_lahir, tgl);
    const akg = NUTRITION_CONFIG.akg[kelompokUmur(umur)];
    const total = totalZatGizi(items);
    const persen: Record<string, number | null> = {};
    for (const [kolom, nama] of ZAT_GIZI_MAP) {
      const val = total[kolom];
      if (val === null) {
        persen[nama] = null;
      } else {
        const target = Number(akg[nama as keyof typeof akg]);
        persen[nama] = target > 0 ? Math.min((val / target) * 100.0, 100.0) : 0.0;
      }
    }
    perHari.push(persen);
  }

  const rataPerZat: Record<string, number | null> = {};
  for (const [, nama] of ZAT_GIZI_MAP) {
    const vals = perHari.map((h) => h[nama]).filter((v): v is number => v !== null);
    rataPerZat[nama] =
      vals.length === 0 ? null : Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
  }

  const tersedia = Object.values(rataPerZat).filter((v): v is number => v !== null);
  const rata =
    tersedia.length === 0
      ? null
      : Math.round((tersedia.reduce((a, b) => a + b, 0) / tersedia.length) * 10) / 10;

  const dataLengkap = perHari.every((h) => Object.values(h).every((v) => v !== null));
  const tanpaEnergi = Object.entries(rataPerZat)
    .filter(([k, v]) => k !== 'energi' && v !== null)
    .sort(([, a], [, b]) => (a as number) - (b as number));
  const zatTerendah = tanpaEnergi[0]?.[0] ?? null;

  let status = 'tidak_tersedia';
  if (rata !== null) {
    if (!dataLengkap) status = NUTRITION_CONSTANTS.STATUS_DATA_TIDAK_LENGKAP;
    else if (rata >= NUTRITION_CONFIG.cutoff_cukup) status = 'TERPENUHI';
    else if (rata >= NUTRITION_CONFIG.cutoff_kurang) status = 'KURANG TERPENUHI';
    else status = 'TIDAK TERPENUHI';
  }

  return {
    bulan,
    hari_tercatat: perHari.length,
    hari_dikecualikan: byDate.size - perHari.length,
    rata_persen_akg: rata,
    status,
    zat_terendah: zatTerendah,
    rata_per_zat: rataPerZat,
  };
}
