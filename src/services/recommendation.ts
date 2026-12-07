import { NUTRITION_CONFIG, todayLocalISO } from '../config.ts';
import type { AnakRecord, ResepRecord } from '../store.ts';
import { findBahanByNameOrId, giziPerPorsi, makroLengkap, store } from '../store.ts';
import { analisisGizi, kelompokUmur } from './nutrition.ts';
import { umurBulanPenuh } from './zscore.ts';

const NUTRISI_AKG: Record<string, string> = {
  energi: 'energi',
  protein: 'protein',
  lemak: 'lemak',
  karbohidrat: 'karbohidrat',
  zat_besi: 'zat_besi',
  zinc: 'seng',
};

function filterWajib(
  resep: ResepRecord,
  umurBulan: number,
  alergenAnak: string[],
  bahanPantangan: string[],
  punyaPantangan: boolean,
  bolehDemo: boolean,
): { lolos: boolean; modifikasi: boolean } {
  const layak =
    resep.status_verifikasi_data === 'TERVERIFIKASI' ||
    (bolehDemo && resep.status_verifikasi_data === 'DATA_LENGKAP');
  if (!layak) return { lolos: false, modifikasi: false };

  if (resep.status_verifikasi_data !== 'TERVERIFIKASI' && !makroLengkap(resep)) {
    return { lolos: false, modifikasi: false };
  }

  if (
    resep.bahans.length === 0 ||
    !resep.cara_memasak.trim() ||
    resep.bahans.some((rb) => !rb.takaran_satuan.trim())
  ) {
    return { lolos: false, modifikasi: false };
  }

  if (resep.usia_min_bulan === null) return { lolos: false, modifikasi: false };

  let perluModifikasi = false;
  if (umurBulan < resep.usia_min_bulan) {
    const usiaMod = resep.usia_minimal_bulan_jika_dimodifikasi;
    if (
      usiaMod === null ||
      umurBulan < usiaMod ||
      !resep.modifikasi_untuk_turunkan_usia?.trim()
    ) {
      return { lolos: false, modifikasi: false };
    }
    perluModifikasi = true;
  }

  if (resep.usia_maks_bulan !== null && umurBulan > resep.usia_maks_bulan) {
    return { lolos: false, modifikasi: false };
  }

  if (!resep.jumlah_porsi_hasil || resep.jumlah_porsi_hasil < 1) {
    return { lolos: false, modifikasi: false };
  }

  if (punyaPantangan) {
    if (resep.alergen === null) return { lolos: false, modifikasi: false };
    for (const tag of resep.alergen) {
      if (alergenAnak.includes(tag.trim().toLowerCase())) {
        return { lolos: false, modifikasi: false };
      }
    }
    if (
      bahanPantangan.length > 0 &&
      resep.bahans.some((rb) => bahanPantangan.includes(rb.bahan_id))
    ) {
      return { lolos: false, modifikasi: false };
    }
  }

  return { lolos: true, modifikasi: perluModifikasi };
}

function skorGiziUmum(
  gizi: Record<string, number | null>,
  akg: Record<string, unknown>,
): number {
  const skor: number[] = [];
  for (const [kunciGizi, kunciAkg] of Object.entries(NUTRISI_AKG)) {
    const target = Number(akg[kunciAkg] ?? 0);
    const nilai = gizi[kunciGizi];
    if (target <= 0 || nilai === null || nilai === undefined) continue;
    skor.push(Math.min((nilai / (target / 3.0)) * 100.0, 100.0));
  }
  if (skor.length === 0) return 0.0;
  return Math.round((skor.reduce((a, b) => a + b, 0) / skor.length) * 1000) / 1000;
}

function skorRelevansi(
  gizi: Record<string, number | null>,
  akg: Record<string, unknown>,
  defisiensi: string[],
): number {
  const skor: number[] = [];
  for (const zat of defisiensi) {
    const kunciGizi = zat === 'seng' ? 'zinc' : zat;
    const kunciAkg = NUTRISI_AKG[kunciGizi] ?? zat;
    const target = Number(akg[kunciAkg] ?? 0);
    const nilai = gizi[kunciGizi];
    if (target <= 0 || nilai === null || nilai === undefined) continue;
    skor.push(Math.min((nilai / (target / 3.0)) * 100.0, 100.0));
  }
  if (skor.length === 0) return 0.0;
  return Math.round((skor.reduce((a, b) => a + b, 0) / skor.length) * 1000) / 1000;
}

export function rekomendasikanMenu(
  anak: AnakRecord,
  bahanTersedia: string[] = [],
  topKInput: number | null = null,
  tanggalInput: string | null = null,
) {
  const tanggal = tanggalInput ?? todayLocalISO();
  const unikBahan = Array.from(new Set(bahanTersedia));
  const maksTopK = Math.max(1, NUTRITION_CONFIG.rekomendasi.top_k_maks);
  const topK = Math.max(
    1,
    Math.min(topKInput ?? NUTRITION_CONFIG.rekomendasi.top_k_default, maksTopK),
  );

  const analisis = analisisGizi(anak, tanggal);
  const sakit = analisis.status_kondisi === 'SAKIT';
  const defisiensi =
    sakit || analisis.status_analisis !== 'DIANALISIS'
      ? []
      : analisis.ringkasan
          .filter((r) => r.status === 'kurang' || r.status === 'sangat_kurang')
          .map((r) => r.zat_gizi);

  const pemicu = defisiensi.filter((z) => z !== 'energi');
  const umurBulan = umurBulanPenuh(anak.tanggal_lahir, tanggal);
  const akg = NUTRITION_CONFIG.akg[kelompokUmur(umurBulan)] as unknown as Record<string, unknown>;

  const pantangan = store.pantangans.filter((p) => p.anak_id === anak.id);
  const alergenAnak = Array.from(
    new Set(
      pantangan
        .map((p) => p.alergen?.trim().toLowerCase())
        .filter((v): v is string => Boolean(v)),
    ),
  );
  const bahanPantangan = Array.from(
    new Set(pantangan.map((p) => p.bahan_id).filter((v): v is string => Boolean(v))),
  );
  const punyaPantangan = pantangan.length > 0;

  const demoFlag = process.env.NUTRITION_DEMO_ALLOW_DATA_LENGKAP;
  const bolehDemo = demoFlag !== 'false';

  const kandidat: Array<{
    resep: ResepRecord;
    gizi: ReturnType<typeof giziPerPorsi>;
    kecocokan: number | null;
    skor_gizi_umum: number;
    skor_relevansi: number;
    skor_akhir: number;
    perlu_modifikasi: boolean;
  }> = [];

  const reseps = [...store.reseps].sort((a, b) => a.nama_resep.localeCompare(b.nama_resep, 'id'));
  for (const resep of reseps) {
    const filter = filterWajib(
      resep,
      umurBulan,
      alergenAnak,
      bahanPantangan,
      punyaPantangan,
      bolehDemo,
    );
    if (!filter.lolos) continue;

    let persenCocok: number | null = null;
    if (unikBahan.length > 0) {
      const bahanResep = resep.bahans.map((rb) => rb.bahan_id);
      const cocok = bahanResep.filter((id) => unikBahan.includes(id)).length;
      persenCocok = bahanResep.length === 0 ? 0 : Math.round((cocok / bahanResep.length) * 100);
      if (persenCocok === 0) continue;
    }

    const gizi = giziPerPorsi(resep);
    const skorUmum = skorGiziUmum(gizi, akg);
    const skorRel = skorRelevansi(gizi, akg, pemicu);
    const skorAkhir =
      Math.round(
        (skorUmum * NUTRITION_CONFIG.rekomendasi.bobot_gizi_umum +
          skorRel * NUTRITION_CONFIG.rekomendasi.bobot_relevansi) *
          1000,
      ) / 1000;

    kandidat.push({
      resep,
      gizi,
      kecocokan: persenCocok,
      skor_gizi_umum: skorUmum,
      skor_relevansi: skorRel,
      skor_akhir: skorAkhir,
      perlu_modifikasi: filter.modifikasi,
    });
  }

  kandidat.sort((a, b) => {
    if (b.skor_akhir !== a.skor_akhir) return b.skor_akhir - a.skor_akhir;
    const ka = a.kecocokan ?? 0;
    const kb = b.kecocokan ?? 0;
    if (kb !== ka) return kb - ka;
    return a.resep.nama_resep.localeCompare(b.resep.nama_resep, 'id');
  });

  const terpilih = kandidat.slice(0, topK);
  const fokus = pemicu[0] ?? null;
  let demoDigunakan = false;

  const menu = terpilih.map((k, idx) => {
    if (k.resep.status_verifikasi_data === 'DATA_LENGKAP') demoDigunakan = true;

    let alasan = `Skor gizi umum ${k.skor_gizi_umum.toFixed(1)} dan relevansi ${k.skor_relevansi.toFixed(1)}`;
    alasan += fokus
      ? ` terhadap ${fokus.replace(/_/g, ' ')}`
      : '; tidak ada defisiensi terdeteksi';
    if (k.kecocokan !== null) {
      alasan += `; kecocokan bahan ${k.kecocokan}%`;
    }
    alasan += '.';

    const item: Record<string, unknown> = {
      peringkat: idx + 1,
      resep_id: k.resep.id,
      nama_resep: k.resep.nama_resep,
      kategori_gizi: k.resep.kategori_gizi,
      tekstur_sajian: k.resep.tekstur_sajian,
      jumlah_porsi_hasil: k.resep.jumlah_porsi_hasil,
      gizi_per_porsi: k.gizi,
      skor_gizi_umum: k.skor_gizi_umum,
      skor_relevansi: k.skor_relevansi,
      skor_akhir: k.skor_akhir,
      sumber_ranking: 'LOKAL',
      alasan_peringkat: alasan,
      alergen: k.resep.alergen ?? [],
      usia_min_bulan: k.resep.usia_min_bulan,
      usia_label_bulan: k.resep.usia_label_bulan,
      usia_minimal_bulan_jika_dimodifikasi: k.resep.usia_minimal_bulan_jika_dimodifikasi,
      label_data:
        k.resep.status_verifikasi_data === 'DATA_LENGKAP'
          ? 'DEMO_BELUM_TERVERIFIKASI'
          : 'TERVERIFIKASI',
      status_verifikasi_data: k.resep.status_verifikasi_data,
      cara_memasak: k.resep.cara_memasak,
      bahans: k.resep.bahans.map((rb) => ({
        bahan_id: rb.bahan_id,
        nama_bahan: findBahanByNameOrId(rb.bahan_id)?.nama_bahan ?? 'Bahan',
        takaran_jumlah: rb.takaran_jumlah,
        takaran_satuan: rb.takaran_satuan,
        takaran_gram_ekuivalen: rb.takaran_gram_ekuivalen,
        catatan_bahan: rb.catatan_bahan,
      })),
      perlu_modifikasi: k.perlu_modifikasi,
      instruksi_modifikasi: k.perlu_modifikasi
        ? k.resep.modifikasi_untuk_turunkan_usia
        : null,
      catatan_resep: k.resep.catatan_resep,
      pemeriksaan_pantangan: punyaPantangan ? 'dilakukan' : 'tidak_dilakukan',
      peringatan_modifikasi: k.perlu_modifikasi
        ? `Resep ini memerlukan modifikasi untuk anak usia ${umurBulan} bulan. Ikuti instruksi modifikasi dan konsultasikan dengan tenaga kesehatan.`
        : null,
    };

    if (k.kecocokan !== null) item.kecocokan_bahan = `${k.kecocokan}%`;
    return item;
  });

  const saran =
    menu.length === 0
      ? 'Belum ada resep terverifikasi yang cocok untuk kriteria ini.'
      : null;

  const peringatan = sakit
    ? 'Anak tercatat sedang sakit pada tanggal ini. Data konsumsi tidak digunakan untuk personalisasi. Konsultasikan dengan kader atau tenaga kesehatan.'
    : null;

  const hasil: Record<string, unknown> = {
    jumlah_rekomendasi: menu.length,
    metode_ranking: 'BASELINE_ATURAN',
    menu,
    defisiensi_terdeteksi: pemicu,
    saran,
    peringatan,
    pemeriksaan_pantangan: punyaPantangan ? 'dilakukan' : 'tidak_dilakukan',
    ml2: {
      tersedia: false,
      alasan_tidak_tersedia: 'disabled',
      status_model: 'EKSPERIMEN',
      jenis_ranking: 'PERSENTIL_CONTENT_BASED',
      status_validasi: 'BELUM_DIVALIDASI_AHLI_GIZI',
      versi_model: null,
      metode: 'baseline',
      jumlah_dikembalikan: 0,
      jumlah_dipakai: 0,
    },
  };

  if (demoDigunakan) {
    hasil.mode_demo = true;
    hasil.label_data = 'DEMO_BELUM_TERVERIFIKASI';
    hasil.peringatan_demo =
      'Sebagian resep belum terverifikasi tenaga kesehatan; hasil ini hanya untuk demo non-produksi.';
  }

  return hasil;
}
