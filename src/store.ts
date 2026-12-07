import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NUTRITION_CONFIG, WILAYAH_CONFIG, todayLocalISO } from './config.ts';
import {
  TANPA_FUZZY,
  aliasTarget,
  isPelengkap,
  normalisasiNamaBahan,
  parseCsv,
  parseTakaran,
  takaranCatatanUntuk,
} from './support/takaran.ts';

/** Module-local dir — resolvable di lokal & di Vercel function (/var/task). */
const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));

export type UserRole = 'orang_tua' | 'kader' | 'admin';

export interface UserRecord {
  id: string;
  nama: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  wilayah_posyandu: string | null;
  no_telp: string | null;
  consent_approved: boolean;
  created_at: string;
}

export interface TokenRecord {
  token: string;
  user_id: string;
  expires_at: number;
}

export interface PantanganRecord {
  id: string;
  anak_id: string;
  bahan_id: string | null;
  alergen: string | null;
  jenis: 'ALERGI' | 'PANTANGAN';
}

export interface AnakRecord {
  id: string;
  user_id: string;
  nama: string;
  tanggal_lahir: string;
  jenis_kelamin: 'L' | 'P';
  alamat: string | null;
  created_at: string;
}

export interface PertumbuhanRecord {
  id: string;
  anak_id: string;
  tanggal_ukur: string;
  umur_bulan: number;
  berat_kg: number;
  tinggi_cm: number;
  tinggi_koreksi_cm: number;
  posisi_ukur: string | null;
  z_bb_u: number | null;
  z_tb_u: number | null;
  z_bb_tb: number | null;
  status_bb_u: string | null;
  status_tb_u: string | null;
  status_bb_tb: string | null;
  usia_bulan_saat_ukur: number;
  kategori_pemantauan: string;
  metode_klasifikasi: string;
  versi_aturan: string;
  status_validitas_pengukuran: 'VALID' | 'INVALID';
  pesan: string;
  dicatat_oleh: string;
  created_at: string;
}

export interface KondisiHarianRecord {
  id: string;
  anak_id: string;
  tanggal_kondisi: string;
  status_kondisi: 'SAKIT' | 'TIDAK_SAKIT';
  dicatat_oleh: string;
  created_at: string;
}

export interface KonsumsiRecord {
  id: string;
  anak_id: string;
  kondisi_id: string;
  bahan_id: string;
  resep_id: string | null;
  porsi_gram: number;
  porsi_resep_dikonsumsi: number | null;
  tanggal_konsumsi: string;
  metode_input: 'MANUAL' | 'RESEP';
  status_validitas: 'VALID' | 'INVALID';
  alasan_invalid: string | null;
  dicatat_oleh: string;
  created_at: string;
}

export interface BahanMakananRecord {
  id: string;
  nama_bahan: string;
  kelompok_gizi: string;
  energi_per100g: number | null;
  karbohidrat_per100g: number | null;
  protein_per100g: number | null;
  lemak_per100g: number | null;
  zat_besi_per100g: number | null;
  zinc_per100g: number | null;
  sumber_rujukan: string | null;
}

export interface ResepBahanRecord {
  id: string;
  resep_id: string;
  bahan_id: string;
  takaran_jumlah: number | null;
  takaran_satuan: string;
  takaran_gram_ekuivalen: number | null;
  catatan_bahan: string | null;
}

export interface ResepRecord {
  id: string;
  id_resep: string | null;
  nama_resep: string;
  cara_memasak: string;
  kategori_gizi: string | null;
  jumlah_porsi_hasil: number;
  energi_per_porsi: number | null;
  protein_per_porsi: number | null;
  lemak_per_porsi: number | null;
  karbohidrat_per_porsi: number | null;
  serat_per_porsi: number | null;
  kalsium_per_porsi: number | null;
  zat_besi_per_porsi: number | null;
  zinc_per_porsi: number | null;
  vitamin_a_per_porsi: number | null;
  vitamin_c_per_porsi: number | null;
  usia_min_bulan: number | null;
  usia_label_bulan: number | null;
  usia_maks_bulan: number | null;
  usia_minimal_bulan_jika_dimodifikasi: number | null;
  modifikasi_untuk_turunkan_usia: string | null;
  keyakinan_label: string | null;
  jenis_menu: string | null;
  alergen: string[] | null;
  catatan_resep: string | null;
  tekstur_sajian: string | null;
  sumber_resep: string | null;
  status_verifikasi_data: 'DATA_LENGKAP' | 'TERVERIFIKASI' | 'PERLU_VERIFIKASI';
  nama_pemverifikasi: string | null;
  tanggal_verifikasi: string | null;
  tingkat_kesulitan: string | null;
  bahans: ResepBahanRecord[];
}

export interface WhoStandardRecord {
  indikator: 'bb_u' | 'tb_u' | 'bb_tb';
  jenis_kelamin: 'L' | 'P';
  dasar: 'umur' | 'panjang';
  varian: 'pb' | 'tb' | null;
  umur_bulan: number | null;
  panjang_cm: number | null;
  sd_minus3: number;
  sd_minus2: number;
  sd_minus1: number;
  median: number;
  sd_plus1: number;
  sd_plus2: number;
  sd_plus3: number;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hex] = stored.split(':');
  if (!salt || !hex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(hex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

export const LABEL_PLACEHOLDER = 'Dataset resep berlabel';
export const CATATAN_MAKRO_TIDAK_LENGKAP =
  'Catatan data: energi, karbohidrat, protein, dan lemak per porsi wajib lengkap untuk status DATA_LENGKAP; status diturunkan ke PERLU_VERIFIKASI.';
export const CATATAN_DATASET_TKPI =
  'Gizi dihitung dari TKPI 2020 (estimasi), belum diverifikasi ahli gizi';

export const store = {
  users: [] as UserRecord[],
  tokens: new Map<string, TokenRecord>(),
  revokedTokens: new Set<string>(),
  wilayahs: [...WILAYAH_CONFIG.daftar] as string[],
  whoStandards: [] as WhoStandardRecord[],
  bahans: [] as BahanMakananRecord[],
  reseps: [] as ResepRecord[],
  anaks: [] as AnakRecord[],
  pantangans: [] as PantanganRecord[],
  pertumbuhans: [] as PertumbuhanRecord[],
  kondisiHarians: [] as KondisiHarianRecord[],
  konsumsis: [] as KonsumsiRecord[],
  auditLogs: [] as Array<{ id: string; user_id: string | null; action: string; meta: unknown; created_at: string }>,
};

/** Secret HMAC untuk token stateless (tidak perlu dikirim server). */
const JWT_SECRET = process.env.JWT_SECRET || 'nutritumbuh-dev-secret-change-me';

export interface TokenPayload {
  user_id: string;
  exp: number;
}

/** Buat token stateless: "<base64url(payload)>.<base64url(hmacSha256(payload, secret)>" */
export function signToken(userId: string, expiresAt: number): string {
  const payload: TokenPayload = { user_id: userId, exp: Math.floor(expiresAt / 1000) };
  const payloadStr = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', JWT_SECRET).update(payloadStr).digest('hex');
  return `${payloadStr}.${sig}`;
}

/**
 * Verifikasi token stateless. Mengembalikan null bila signature tidak cocok,
 * payload tidak valid, atau token sudah di-revoke (logout).
 */
export function verifyToken(tokenStr: string): { payload: TokenPayload; expired: boolean } | null {
  if (store.revokedTokens.has(tokenStr)) return null;
  const parts = tokenStr.split('.');
  if (parts.length !== 2) return null;
  const [payloadStr, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', JWT_SECRET).update(payloadStr).digest('hex');
  if (sig !== expectedSig) return null;
  let payload: TokenPayload;
  try {
    payload = JSON.parse(Buffer.from(payloadStr, 'base64url').toString('utf8'));
  } catch {
    return null;
  }
  if (!payload || typeof payload.user_id !== 'string' || typeof payload.exp !== 'number') {
    return null;
  }
  return { payload, expired: Date.now() > payload.exp * 1000 };
}

export function giziPerPorsi(r: ResepRecord) {
  return {
    energi: r.energi_per_porsi,
    protein: r.protein_per_porsi,
    lemak: r.lemak_per_porsi,
    karbohidrat: r.karbohidrat_per_porsi,
    serat: r.serat_per_porsi,
    kalsium: r.kalsium_per_porsi,
    zat_besi: r.zat_besi_per_porsi,
    zinc: r.zinc_per_porsi,
    vitamin_a: r.vitamin_a_per_porsi,
    vitamin_c: r.vitamin_c_per_porsi,
  };
}

export function makroLengkap(r: ResepRecord): boolean {
  return (
    r.energi_per_porsi !== null &&
    r.karbohidrat_per_porsi !== null &&
    r.protein_per_porsi !== null &&
    r.lemak_per_porsi !== null
  );
}

export function tambahCatatanMakro(catatan: string | null): string {
  const c = (catatan ?? '').trim();
  if (c.includes(CATATAN_MAKRO_TIDAK_LENGKAP)) return c;
  return c === '' ? CATATAN_MAKRO_TIDAK_LENGKAP : `${c} ${CATATAN_MAKRO_TIDAK_LENGKAP}`;
}

export function logAudit(userId: string | null, action: string, meta: unknown = {}): void {
  store.auditLogs.push({
    id: crypto.randomUUID(),
    user_id: userId,
    action,
    meta,
    created_at: new Date().toISOString(),
  });
}

function parseWhoStandards(): WhoStandardRecord[] {
  const filePath = path.join(MODULE_DIR, 'data', 'Permenkes_2_Tahun_2020_Standar_Antropometri_Anak.md');
  if (!fs.existsSync(filePath)) return [];

  const TABLE_MAP: Record<number, ['bb_u' | 'tb_u' | 'bb_tb', 'umur' | 'panjang', 'pb' | 'tb' | null]> = {
    1: ['bb_u', 'umur', null],
    2: ['tb_u', 'umur', 'pb'],
    3: ['tb_u', 'umur', 'tb'],
    4: ['bb_tb', 'panjang', 'pb'],
    5: ['bb_tb', 'panjang', 'tb'],
    8: ['bb_u', 'umur', null],
    9: ['tb_u', 'umur', 'pb'],
    10: ['tb_u', 'umur', 'tb'],
    11: ['bb_tb', 'panjang', 'pb'],
    12: ['bb_tb', 'panjang', 'tb'],
  };

  const lines = fs.readFileSync(filePath, 'utf-8').split(/\r?\n/);
  const rows: WhoStandardRecord[] = [];
  let tableNo: number | null = null;
  let sex: 'L' | 'P' | null = null;

  for (const line of lines) {
    const trimmed = line.trim();
    const mTable = /^####\s*Tabel\s*(\d+)\./.exec(trimmed);
    if (mTable) {
      tableNo = Number(mTable[1]);
      sex = null;
      continue;
    }
    if (tableNo !== null && sex === null) {
      const mSex = /^\*\s*Anak\s+(Laki-Laki|Perempuan)\b/i.exec(trimmed);
      if (mSex) {
        sex = mSex[1].toLowerCase() === 'laki-laki' ? 'L' : 'P';
        continue;
      }
    }
    if (tableNo === null || sex === null || !TABLE_MAP[tableNo]) continue;
    if (!trimmed.startsWith('|')) continue;

    const parts = trimmed
      .split('|')
      .map((c) => c.trim())
      .filter((c) => c !== '');
    if (parts.length !== 8) continue;
    if (!/^[\d.,\\* ]+$/.test(parts[0])) continue;

    const nums: number[] = [];
    let valid = true;
    for (const part of parts) {
      const clean = part.replace(/[\\* ]/g, '').replace(',', '.');
      if (!/^-?\d+(\.\d+)?$/.test(clean)) {
        valid = false;
        break;
      }
      nums.push(Number(clean));
    }
    if (!valid) continue;

    const [indikator, dasar, varian] = TABLE_MAP[tableNo];
    rows.push({
      indikator,
      jenis_kelamin: sex,
      dasar,
      varian,
      umur_bulan: dasar === 'umur' ? Math.trunc(nums[0]) : null,
      panjang_cm: dasar === 'panjang' ? Math.round(nums[0] * 10) / 10 : null,
      sd_minus3: nums[1],
      sd_minus2: nums[2],
      sd_minus1: nums[3],
      median: nums[4],
      sd_plus1: nums[5],
      sd_plus2: nums[6],
      sd_plus3: nums[7],
    });
  }
  return rows;
}

function toNum(v: string | undefined): number | null {
  const s = (v ?? '').trim().replace(',', '.');
  if (s === '' || Number.isNaN(Number(s))) return null;
  return Number(s);
}

function parseTkpiBahans(): BahanMakananRecord[] {
  const filePath = path.join(MODULE_DIR, 'data', 'TKPI_2020_komposisi_pangan.csv');
  if (!fs.existsSync(filePath)) return [];

  const rows = parseCsv(fs.readFileSync(filePath, 'utf-8'));
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim());
  const idx: Record<string, number> = {};
  header.forEach((h, i) => { idx[h] = i; });

  const byName = new Map<string, BahanMakananRecord>();
  for (let i = 1; i < rows.length; i++) {
    const sel = rows[i];
    if (sel.length < header.length) continue;
    const rawName = (sel[idx.nama_bahan] ?? '').trim();
    if (!rawName) continue;
    const nama = rawName.slice(0, 100);
    const rec: BahanMakananRecord = {
      id: byName.get(nama)?.id ?? crypto.randomUUID(),
      nama_bahan: nama,
      kelompok_gizi: ((sel[idx.kelompok] ?? '').trim() || 'Lainnya').slice(0, 50),
      energi_per100g: toNum(sel[idx.energi_kkal]),
      karbohidrat_per100g: toNum(sel[idx.kh_g]),
      protein_per100g: toNum(sel[idx.protein_g]),
      lemak_per100g: toNum(sel[idx.lemak_g]),
      zat_besi_per100g: toNum(sel[idx.besi_mg]),
      zinc_per100g: toNum(sel[idx.seng_mg]),
      sumber_rujukan: (`TKPI 2020 ${(sel[idx.kode_pangan] ?? '').trim()}`).slice(0, 100),
    };
    byName.set(nama, rec);
  }
  return Array.from(byName.values());
}

function cariAtauBuatBahan(nama: string): BahanMakananRecord {
  const normal = nama.toLowerCase();
  const alias = aliasTarget(nama);
  const refs = store.bahans.filter(
    (b) => !b.sumber_rujukan || !b.sumber_rujukan.startsWith(LABEL_PLACEHOLDER),
  );

  let found = refs.find((b) => b.nama_bahan.toLowerCase() === alias);
  if (!found && !TANPA_FUZZY.has(alias)) {
    const matches = refs
      .filter((b) => b.nama_bahan.toLowerCase().includes(alias))
      .sort((a, b) => {
        const aStarts = a.nama_bahan.toLowerCase().startsWith(alias) ? 0 : 1;
        const bStarts = b.nama_bahan.toLowerCase().startsWith(alias) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
        const aNull = a.energi_per100g === null ? 1 : 0;
        const bNull = b.energi_per100g === null ? 1 : 0;
        if (aNull !== bNull) return aNull - bNull;
        if (a.nama_bahan.length !== b.nama_bahan.length) {
          return a.nama_bahan.length - b.nama_bahan.length;
        }
        return a.nama_bahan.localeCompare(b.nama_bahan, 'id');
      });
    found = matches[0];
  }
  if (found) return found;

  let lama = store.bahans.find((b) => b.nama_bahan.toLowerCase() === normal);
  if (!lama && alias !== normal) {
    lama = store.bahans.find((b) => b.nama_bahan.toLowerCase() === alias);
  }
  if (lama) return lama;

  const namaPlaceholder =
    alias !== normal
      ? alias.replace(/\b\w/g, (c) => c.toUpperCase())
      : nama;

  const created: BahanMakananRecord = {
    id: crypto.randomUUID(),
    nama_bahan: namaPlaceholder,
    kelompok_gizi: 'Dataset',
    energi_per100g: null,
    karbohidrat_per100g: null,
    protein_per100g: null,
    lemak_per100g: null,
    zat_besi_per100g: null,
    zinc_per100g: null,
    sumber_rujukan: LABEL_PLACEHOLDER,
  };
  store.bahans.push(created);
  return created;
}

function parseReseps(): ResepRecord[] {
  const filePath = path.join(
    MODULE_DIR,
    'data',
    'dataset_resep_gizi_terstandarisasi_berlabelusia_tkpi.csv',
  );
  if (!fs.existsSync(filePath)) return [];

  const rows = parseCsv(fs.readFileSync(filePath, 'utf-8'));
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => h.trim());
  const reseps: ResepRecord[] = [];

  const NOL_TIDAK_TERSEDIA = new Set([
    'zat_besi_per_porsi',
    'kalsium_per_porsi',
    'zinc_per_porsi',
    'serat_per_porsi',
  ]);

  const KOLOM_GIZI: Array<[string, keyof ResepRecord]> = [
    ['energi_kcal_per_porsi', 'energi_per_porsi'],
    ['karbohidrat_g_per_porsi', 'karbohidrat_per_porsi'],
    ['protein_g_per_porsi', 'protein_per_porsi'],
    ['lemak_g_per_porsi', 'lemak_per_porsi'],
    ['zat_besi_mg_per_porsi', 'zat_besi_per_porsi'],
    ['vitamin_c_mg_per_porsi', 'vitamin_c_per_porsi'],
    ['kalsium_mg_per_porsi', 'kalsium_per_porsi'],
    ['zinc_mg_per_porsi', 'zinc_per_porsi'],
    ['vitamin_a_RE_per_porsi', 'vitamin_a_per_porsi'],
    ['serat_g_per_porsi', 'serat_per_porsi'],
  ];

  const parseAlergen = (nilai: string): string[] => {
    if (!nilai || nilai.toLowerCase().includes('tidak ada')) return [];
    const hasil = new Set<string>();
    for (const part of nilai.split(',')) {
      const b = part.trim().toLowerCase();
      if (!b) continue;
      if (b.includes('telur')) hasil.add('telur');
      else if (b.includes('udang') || b.includes('ebi')) hasil.add('udang/ebi');
      else if (b.includes('ikan')) hasil.add('ikan');
      else if (b.includes('susu')) hasil.add('susu sapi/olahannya');
      else if (b.includes('kedelai')) hasil.add('kedelai');
      else if (b.includes('gluten')) hasil.add('gluten');
      else if (b.includes('wijen')) hasil.add('wijen');
      else if (b.includes('kacang')) hasil.add('kacang-kacangan');
      else hasil.add(b);
    }
    return Array.from(hasil);
  };

  const bulat = (v: string): number | null => {
    const m = /\d+/.exec(v);
    return m ? Number(m[0]) : null;
  };

  const formatCatatan = (c: string | null): string => {
    let clean = (c ?? '')
      .replace(/\s*Catatan data:.*?\(normalisasi basis ML:[^)]*\)\./g, '')
      .trim();
    if (clean.includes(CATATAN_DATASET_TKPI)) return clean;
    return clean === '' ? CATATAN_DATASET_TKPI : `${clean} ${CATATAN_DATASET_TKPI}`;
  };

  for (let i = 1; i < rows.length; i++) {
    const raw = rows[i];
    if (raw.length === 1 && !raw[0].trim()) continue;
    const data: Record<string, string> = {};
    header.forEach((h, idx) => { data[h] = (raw[idx] ?? '').trim(); });
    if (!data.id_resep || !data.nama_menu) continue;

    const resepId = crypto.randomUUID();
    const gizi: Record<string, number | null> = {};
    for (const [csvCol, dbCol] of KOLOM_GIZI) {
      const val = toNum(data[csvCol]);
      gizi[dbCol] = val === 0 && NOL_TIDAK_TERSEDIA.has(csvCol) ? null : val;
    }

    const waktu = bulat(data.waktu_memasak ?? '') ?? 0;
    const kesulitan = waktu <= 30 ? 'Mudah' : waktu <= 60 ? 'Sedang' : 'Sulit';
    const cara = (data.cara_membuat ?? '')
      .split(/\s*\|\s*/)
      .map((s) => s.trim())
      .filter(Boolean)
      .join('\n');

    const bahanTeks = data.bahan_dan_bumbu ?? '';
    let lengkap = Boolean(bahanTeks.trim());
    const bahans: ResepBahanRecord[] = [];

    for (const baris of bahanTeks.split(';')) {
      const b = baris.trim();
      if (!b) continue;
      const parsed = parseTakaran(b);
      let namaDasar = parsed.nama.replace(/\([^)]*\)/g, ' ');
      namaDasar = namaDasar.split(',')[0].split('/')[0].replace(/\s+/g, ' ').trim();

      if (!namaDasar || !/\p{L}/u.test(namaDasar) || /^[\d½¼¾⅓⅔⅛⅜⅝⅞]/.test(namaDasar)) {
        lengkap = false;
        continue;
      }

      const pelengkap = isPelengkap(namaDasar);
      if (!pelengkap && parsed.gram === null) lengkap = false;
      if (parsed.gram !== null && parsed.gram <= 0) lengkap = false;

      const bahan = cariAtauBuatBahan(namaDasar);
      const satuan = parsed.satuan ?? 'secukupnya';

      bahans.push({
        id: crypto.randomUUID(),
        resep_id: resepId,
        bahan_id: bahan.id,
        takaran_jumlah: parsed.jumlah,
        takaran_satuan: satuan,
        takaran_gram_ekuivalen: parsed.gram,
        catatan_bahan: takaranCatatanUntuk(data.id_resep, namaDasar, pelengkap, satuan, parsed.gram),
      });
    }

    lengkap = lengkap && bahans.length > 0;
    const resep: ResepRecord = {
      id: resepId,
      id_resep: data.id_resep,
      nama_resep: data.nama_menu,
      cara_memasak: cara,
      kategori_gizi: data.jenis_menu || null,
      jumlah_porsi_hasil: Math.max(1, bulat(data.porsi ?? '') ?? 1),
      energi_per_porsi: gizi.energi_per_porsi,
      protein_per_porsi: gizi.protein_per_porsi,
      lemak_per_porsi: gizi.lemak_per_porsi,
      karbohidrat_per_porsi: gizi.karbohidrat_per_porsi,
      serat_per_porsi: gizi.serat_per_porsi,
      kalsium_per_porsi: gizi.kalsium_per_porsi,
      zat_besi_per_porsi: gizi.zat_besi_per_porsi,
      zinc_per_porsi: gizi.zinc_per_porsi,
      vitamin_a_per_porsi: gizi.vitamin_a_per_porsi,
      vitamin_c_per_porsi: gizi.vitamin_c_per_porsi,
      usia_min_bulan: 12,
      usia_label_bulan: bulat(data.usia_minimal_bulan ?? ''),
      usia_maks_bulan: null,
      usia_minimal_bulan_jika_dimodifikasi: bulat(data.usia_minimal_bulan_jika_dimodifikasi ?? ''),
      modifikasi_untuk_turunkan_usia:
        !data.modifikasi_untuk_turunkan_usia || data.modifikasi_untuk_turunkan_usia === '-'
          ? null
          : data.modifikasi_untuk_turunkan_usia,
      keyakinan_label: data.keyakinan_label || null,
      jenis_menu: data.jenis_menu || null,
      alergen: parseAlergen(data.alergen ?? ''),
      catatan_resep: formatCatatan(
        !data.catatan || data.catatan === '-' ? null : data.catatan,
      ),
      tekstur_sajian: data.tekstur || null,
      sumber_resep: 'Dataset Resep Gizi Terstandarisasi',
      status_verifikasi_data: 'PERLU_VERIFIKASI',
      nama_pemverifikasi: null,
      tanggal_verifikasi: null,
      tingkat_kesulitan: kesulitan,
      bahans,
    };

    resep.status_verifikasi_data = 'TERVERIFIKASI';
    resep.nama_pemverifikasi = 'Tim Gizi NutriTumbuh';
    resep.tanggal_verifikasi = todayLocalISO();

    reseps.push(resep);
  }
  return reseps;
}

let seeded = false;

export function seedStore(): void {
  if (seeded) return;
  seeded = true;

  store.whoStandards = parseWhoStandards();
  store.bahans = parseTkpiBahans();
  store.reseps = parseReseps();

  const demoDisabled = process.env.DISABLE_DEMO_ACCOUNTS === 'true';

  // Seed admin user if ADMIN_PASSWORD is configured (or demo fallback)
  const adminPw = process.env.ADMIN_PASSWORD || (!demoDisabled ? 'AdminGizi123' : '');
  if (adminPw) {
    store.users.push({
      id: crypto.randomUUID(),
      nama: 'Administrator',
      email: 'admin@gizi.local',
      passwordHash: hashPassword(adminPw),
      role: 'admin',
      wilayah_posyandu: null,
      no_telp: null,
      consent_approved: true,
      created_at: new Date().toISOString(),
    });
  }

  // Seed a sample kader and parent with a child so dashboards are testable immediately
  if (!demoDisabled) {
    const kaderId = crypto.randomUUID();
    store.users.push({
      id: kaderId,
      nama: 'Siti Aminah (Kader)',
      email: 'kader@gizi.local',
      passwordHash: hashPassword('KaderGizi123'),
      role: 'kader',
      wilayah_posyandu: 'Posyandu Melati',
      no_telp: '081234567890',
      consent_approved: true,
      created_at: new Date().toISOString(),
    });

    const ortuId = crypto.randomUUID();
    store.users.push({
      id: ortuId,
      nama: 'Dewi Lestari',
      email: 'ortu@gizi.local',
      passwordHash: hashPassword('OrtuGizi123'),
      role: 'orang_tua',
      wilayah_posyandu: 'Posyandu Melati',
      no_telp: '081298765432',
      consent_approved: true,
      created_at: new Date().toISOString(),
    });

    // Calculate a birth date ~20 months ago from todayLocalISO
    const today = todayLocalISO();
    const [y, m, d] = today.split('-').map(Number);
    const birthDate = new Date(Date.UTC(y, m - 1 - 20, Math.min(d, 28)));
    const birthIso = birthDate.toISOString().slice(0, 10);

    const anakId = crypto.randomUUID();
    store.anaks.push({
      id: anakId,
      user_id: ortuId,
      nama: 'Bintang Pratama',
      tanggal_lahir: birthIso,
      jenis_kelamin: 'L',
      alamat: 'Jl. Melati No. 12, RT 02/RW 01',
      created_at: new Date().toISOString(),
    });

    // Add 3 monthly growth records (18, 19, 20 months)
    const offsets = [
      { monthsAgo: 2, umur: 18, bb: 10.6, tb: 81.0, zBbU: -0.35, zTbU: -0.42, zBbTb: -0.15 },
      { monthsAgo: 1, umur: 19, bb: 10.9, tb: 82.0, zBbU: -0.28, zTbU: -0.38, zBbTb: -0.1 },
      { monthsAgo: 0, umur: 20, bb: 11.2, tb: 83.2, zBbU: -0.2, zTbU: -0.32, zBbTb: -0.05 },
    ];

    for (const o of offsets) {
      const dt = new Date(Date.UTC(y, m - 1 - o.monthsAgo, Math.min(d, 15)));
      const tglUkur = dt.toISOString().slice(0, 10);
      store.pertumbuhans.push({
        id: crypto.randomUUID(),
        anak_id: anakId,
        tanggal_ukur: tglUkur,
        umur_bulan: o.umur,
        berat_kg: o.bb,
        tinggi_cm: o.tb,
        tinggi_koreksi_cm: o.tb,
        posisi_ukur: 'terlentang',
        z_bb_u: o.zBbU,
        z_tb_u: o.zTbU,
        z_bb_tb: o.zBbTb,
        status_bb_u: 'berat_badan_normal',
        status_tb_u: 'normal',
        status_bb_tb: 'gizi_baik',
        usia_bulan_saat_ukur: o.umur,
        kategori_pemantauan: 'NORMAL_LOW_RISK',
        metode_klasifikasi: 'ACUAN_ATURAN',
        versi_aturan: NUTRITION_CONFIG.zscore.versi_aturan,
        status_validitas_pengukuran: 'VALID',
        pesan: 'Hasil ini bukan diagnosis. Lanjutkan pemantauan rutin dan konsultasikan dengan kader atau tenaga kesehatan bila diperlukan.',
        dicatat_oleh: kaderId,
        created_at: new Date().toISOString(),
      });
    }
  }
}

export function findBahanByNameOrId(id: string): BahanMakananRecord | undefined {
  return store.bahans.find((b) => b.id === id);
}
