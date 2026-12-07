import { NUTRITION_CONFIG } from '../config.ts';
import type { WhoStandardRecord } from '../store.ts';
import { store } from '../store.ts';

export class ValidationError extends Error {
  errors: Record<string, string[]>;
  constructor(errors: Record<string, string[]>, message = 'Data belum valid.') {
    super(message);
    this.errors = errors;
  }
}

export const ZSCORE_MESSAGES = {
  NORMAL: 'Hasil ini bukan diagnosis. Lanjutkan pemantauan rutin dan konsultasikan dengan kader atau tenaga kesehatan bila diperlukan.',
  AT_RISK: 'Hasil ini bukan diagnosis. Lakukan pemantauan lebih dekat dan konsultasikan dengan kader atau tenaga kesehatan.',
  HIGH_RISK: 'Hasil ini bukan diagnosis. Segera konsultasikan dengan kader atau tenaga kesehatan sesuai alur rujukan.',
};

export function umurBulanPenuh(tanggalLahir: string, tanggalUkur: string): number {
  const [ly, lm, ld] = tanggalLahir.split('-').map(Number);
  const [uy, um, ud] = tanggalUkur.split('-').map(Number);
  const lahirUtc = Date.UTC(ly, lm - 1, ld);
  const ukurUtc = Date.UTC(uy, um - 1, ud);

  if (ukurUtc < lahirUtc) {
    throw new ValidationError({
      tanggal_ukur: ['Tanggal ukur tidak boleh sebelum tanggal lahir.'],
    });
  }

  let months = (uy - ly) * 12 + (um - lm);
  if (ud < ld) {
    // Handle end-of-month edge cases cleanly like Carbon::diffInMonths
    const prevMonthLastDay = new Date(Date.UTC(uy, um - 1, 0)).getUTCDate();
    if (!(ud === new Date(Date.UTC(uy, um, 0)).getUTCDate() && ld >= prevMonthLastDay)) {
      months -= 1;
    }
  }
  return Math.max(0, months);
}

export function koreksiTinggi(
  umurBulan: number,
  tinggiCm: number,
  posisiUkur: string | null | undefined,
): number {
  let koreksi = 0.0;
  if (posisiUkur === 'berdiri' && umurBulan <= 24) {
    koreksi = 0.7;
  } else if (posisiUkur === 'terlentang' && umurBulan > 24) {
    koreksi = -0.7;
  }
  return Math.round((tinggiCm + koreksi) * 10) / 10;
}

const THRESHOLDS = [-3.0, -2.0, -1.0, 0.0, 1.0, 2.0, 3.0];

function sdValues(row: WhoStandardRecord): number[] {
  return [
    row.sd_minus3,
    row.sd_minus2,
    row.sd_minus1,
    row.median,
    row.sd_plus1,
    row.sd_plus2,
    row.sd_plus3,
  ];
}

export function zDariKurva(nilai: number, values: number[]): number {
  const n = THRESHOLDS.length;
  if (nilai <= values[0]) {
    const den = Math.max(values[1] - values[0], 1e-9);
    return Math.round((THRESHOLDS[0] - (values[0] - nilai) / den) * 100) / 100;
  }
  for (let i = 0; i < n - 1; i++) {
    if (nilai <= values[i + 1]) {
      const den = Math.max(values[i + 1] - values[i], 1e-9);
      const z = THRESHOLDS[i] + ((nilai - values[i]) / den) * (THRESHOLDS[i + 1] - THRESHOLDS[i]);
      return Math.round(z * 100) / 100;
    }
  }
  const den = Math.max(values[n - 1] - values[n - 2], 1e-9);
  return Math.round((THRESHOLDS[n - 1] + (nilai - values[n - 1]) / den) * 100) / 100;
}

function zDariUmur(
  indikator: 'bb_u' | 'tb_u',
  jk: string,
  varian: 'pb' | 'tb' | null,
  umur: number,
  nilai: number,
): number {
  const std = store.whoStandards.find(
    (r) =>
      r.indikator === indikator &&
      r.jenis_kelamin === jk &&
      r.dasar === 'umur' &&
      r.varian === varian &&
      r.umur_bulan === umur,
  );
  if (!std) {
    throw new ValidationError({
      tanggal_ukur: [`Baku rujukan ${indikator} tidak tersedia untuk umur ${umur} bulan.`],
    });
  }
  return zDariKurva(nilai, sdValues(std));
}

function zDariPanjang(
  jk: string,
  varian: 'pb' | 'tb',
  panjangCm: number,
  beratKg: number,
): number {
  const rows = store.whoStandards
    .filter(
      (r) =>
        r.indikator === 'bb_tb' &&
        r.jenis_kelamin === jk &&
        r.dasar === 'panjang' &&
        r.varian === varian &&
        r.panjang_cm !== null,
    )
    .sort((a, b) => (a.panjang_cm ?? 0) - (b.panjang_cm ?? 0));

  let bawah: WhoStandardRecord | null = null;
  let atas: WhoStandardRecord | null = null;

  for (const r of rows) {
    const p = r.panjang_cm!;
    if (p <= panjangCm) bawah = r;
    if (p >= panjangCm && atas === null) atas = r;
  }

  if (!bawah || !atas) {
    throw new ValidationError({
      tinggi_badan_cm: ['Tinggi badan di luar jangkauan tabel rujukan BB/TB.'],
    });
  }

  if (bawah === atas) {
    return zDariKurva(beratKg, sdValues(bawah));
  }

  const rentang = atas.panjang_cm! - bawah.panjang_cm!;
  const fraksi = rentang > 0 ? (panjangCm - bawah.panjang_cm!) / rentang : 0;
  const vBawah = sdValues(bawah);
  const vAtas = sdValues(atas);
  const values = vBawah.map((v, i) => v + (vAtas[i] - v) * fraksi);

  return zDariKurva(beratKg, values);
}

export function kategoriBbU(z: number): string {
  const a = NUTRITION_CONFIG.zscore.ambang.bb_u;
  if (z < a.sangat_kurang_max) return 'berat_badan_sangat_kurang';
  if (z < a.kurang_max) return 'berat_badan_kurang';
  if (z <= a.normal_max) return 'berat_badan_normal';
  return 'risiko_berat_badan_lebih';
}

export function kategoriTbU(z: number): string {
  const a = NUTRITION_CONFIG.zscore.ambang.tb_u;
  if (z < a.sangat_pendek_max) return 'sangat_pendek';
  if (z < a.pendek_max) return 'pendek';
  if (z <= a.normal_max) return 'normal';
  return 'tinggi';
}

export function kategoriBbTb(z: number): string {
  const a = NUTRITION_CONFIG.zscore.ambang.bb_tb;
  if (z < a.gizi_buruk_max) return 'gizi_buruk';
  if (z < a.gizi_kurang_max) return 'gizi_kurang';
  if (z <= a.normal_max) return 'gizi_baik';
  if (z <= a.berisiko_lebih_max) return 'berisiko_gizi_lebih';
  if (z <= a.gizi_lebih_max) return 'gizi_lebih';
  return 'obesitas';
}

export function kategoriPemantauan(zBbU: number, zTbU: number, zBbTb: number): string {
  const a = NUTRITION_CONFIG.zscore.ambang.pemantauan;
  if (zBbU < a.high_risk_max || zTbU < a.high_risk_max || zBbTb < a.high_risk_max) {
    return 'HIGH_RISK_REFERRAL';
  }
  if (
    zBbU < a.at_risk_max ||
    zTbU < a.at_risk_max ||
    zBbTb < a.at_risk_max ||
    zBbTb > a.bb_tb_at_risk_max ||
    zBbU > a.bb_u_at_risk_max
  ) {
    return 'AT_RISK_MONITORING';
  }
  return 'NORMAL_LOW_RISK';
}

export function pesanKategori(kategori: string): string {
  if (kategori === 'HIGH_RISK_REFERRAL') return ZSCORE_MESSAGES.HIGH_RISK;
  if (kategori === 'AT_RISK_MONITORING') return ZSCORE_MESSAGES.AT_RISK;
  return ZSCORE_MESSAGES.NORMAL;
}

export function hitungZScore(
  tanggalLahir: string,
  jenisKelamin: 'L' | 'P',
  beratKg: number,
  tinggiCm: number,
  tanggalUkur: string,
  posisiUkur: string | null | undefined,
) {
  const umur = umurBulanPenuh(tanggalLahir, tanggalUkur);
  const { umur_min_bulan: minU, umur_max_bulan: maxU, versi_aturan } = NUTRITION_CONFIG.zscore;

  if (umur < minU || umur > maxU) {
    throw new ValidationError({
      tanggal_ukur: [`Umur anak saat pengukuran di luar rentang ${minU}-${maxU} bulan.`],
    });
  }

  const varian: 'pb' | 'tb' = umur < 24 ? 'pb' : 'tb';
  const tinggiKoreksi = koreksiTinggi(umur, tinggiCm, posisiUkur);

  const zBbU = zDariUmur('bb_u', jenisKelamin, null, umur, beratKg);
  const zTbU = zDariUmur('tb_u', jenisKelamin, varian, umur, tinggiKoreksi);
  const zBbTb = zDariPanjang(jenisKelamin, varian, tinggiKoreksi, beratKg);

  const statusBbU = kategoriBbU(zBbU);
  const statusTbU = kategoriTbU(zTbU);
  const statusBbTb = kategoriBbTb(zBbTb);
  const kategori = kategoriPemantauan(zBbU, zTbU, zBbTb);

  return {
    umur_bulan: umur,
    tinggi_koreksi_cm: tinggiKoreksi,
    z_bb_u: zBbU,
    z_tb_u: zTbU,
    z_bb_tb: zBbTb,
    status_bb_u: statusBbU,
    status_tb_u: statusTbU,
    status_bb_tb: statusBbTb,
    kategori_pemantauan: kategori,
    metode_klasifikasi: 'ACUAN_ATURAN',
    versi_aturan,
    pesan: pesanKategori(kategori),
  };
}
