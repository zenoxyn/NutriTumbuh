import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { NUTRITION_CONFIG, todayLocalISO } from '../config.ts';
import {
  LABEL_PLACEHOLDER,
  findBahanByNameOrId,
  giziPerPorsi,
  hashPassword,
  logAudit,
  makroLengkap,
  signToken,
  store,
  tambahCatatanMakro,
  verifyToken,
  verifyPassword,
  type AnakRecord,
  type BahanMakananRecord,
  type ResepRecord,
  type UserRecord,
} from '../store.ts';
import { agregatBulanan, analisisGizi, NUTRITION_CONSTANTS } from '../services/nutrition.ts';
import { rekomendasikanMenu } from '../services/recommendation.ts';
import { ValidationError, hitungZScore, umurBulanPenuh } from '../services/zscore.ts';
import { aliasTarget, isPelengkap } from '../support/takaran.ts';

interface AuthedRequest extends Request {
  user?: UserRecord;
  tokenString?: string;
}

function ok(res: Response, data: unknown, message = 'OK', status = 200) {
  return res.status(status).json({ success: true, data, message });
}

function fail(
  res: Response,
  errorCode: string,
  message: string,
  status = 400,
  errors?: Record<string, string[]>,
) {
  const payload: Record<string, unknown> = {
    success: false,
    error_code: errorCode,
    message,
  };
  if (errors) payload.errors = errors;
  return res.status(status).json(payload);
}

function paginate<T>(items: T[], pageRaw: unknown, limitRaw: unknown) {
  const page = Math.max(1, Number.parseInt(String(pageRaw ?? '1'), 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(String(limitRaw ?? '20'), 10) || 20));
  const total = items.length;
  const lastPage = Math.max(1, Math.ceil(total / limit));
  const start = (page - 1) * limit;
  const data = items.slice(start, start + limit);
  return {
    current_page: page,
    last_page: lastPage,
    per_page: limit,
    total,
    data,
  };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const auth = req.headers.authorization || '';
  const m = /^Bearer\s+(.+)$/i.exec(auth.trim());
  if (!m) {
    return fail(res, 'UNAUTHENTICATED', 'Autentikasi diperlukan.', 401);
  }
  const tokenStr = m[1].trim();
  const verified = verifyToken(tokenStr);
  if (!verified) {
    return fail(res, 'UNAUTHENTICATED', 'Token tidak valid.', 401);
  }
  if (verified.expired) {
    return fail(res, 'TOKEN_EXPIRED', 'Sesi telah kedaluwarsa.', 401);
  }
  const user = store.users.find((u) => u.id === verified.payload.user_id);
  if (!user) {
    return fail(res, 'UNAUTHENTICATED', 'Pengguna tidak ditemukan.', 401);
  }
  req.user = user;
  req.tokenString = tokenStr;
  next();
}

function canViewAnak(user: UserRecord, anak: AnakRecord): boolean {
  if (user.role === 'admin') return true;
  if (user.role === 'orang_tua') return anak.user_id === user.id;
  if (user.role === 'kader') {
    if (!user.wilayah_posyandu) return false;
    const owner = store.users.find((u) => u.id === anak.user_id);
    return owner?.wilayah_posyandu === user.wilayah_posyandu;
  }
  return false;
}

function canUpdateAnak(user: UserRecord, anak: AnakRecord): boolean {
  return user.role === 'orang_tua' && anak.user_id === user.id;
}

function canUkurAnak(user: UserRecord, anak: AnakRecord): boolean {
  if (user.role === 'orang_tua') return anak.user_id === user.id;
  if (user.role === 'kader') {
    const owner = store.users.find((u) => u.id === anak.user_id);
    return Boolean(user.wilayah_posyandu && owner?.wilayah_posyandu === user.wilayah_posyandu);
  }
  return false;
}

function ringkasAnak(anak: AnakRecord, sertakanUkur = false) {
  const owner = store.users.find((u) => u.id === anak.user_id);
  const today = todayLocalISO();
  let usiaBulan = 0;
  try {
    usiaBulan = umurBulanPenuh(anak.tanggal_lahir, today);
  } catch {
    usiaBulan = 0;
  }

  const base: Record<string, unknown> = {
    anak_id: anak.id,
    nama: anak.nama,
    tanggal_lahir: anak.tanggal_lahir,
    usia_bulan: usiaBulan,
    jenis_kelamin: anak.jenis_kelamin,
    pemilik_nama: owner?.nama ?? '-',
    wilayah: owner?.wilayah_posyandu ?? null,
  };

  if (sertakanUkur) {
    const ukurList = store.pertumbuhans
      .filter((p) => p.anak_id === anak.id)
      .sort((a, b) => {
        if (b.tanggal_ukur !== a.tanggal_ukur) return b.tanggal_ukur.localeCompare(a.tanggal_ukur);
        return b.created_at.localeCompare(a.created_at);
      });
    const ukur = ukurList[0] ?? null;
    base.ukur_terakhir = ukur
      ? {
          tanggal_ukur: ukur.tanggal_ukur,
          umur_bulan: ukur.umur_bulan,
          berat_kg: ukur.berat_kg,
          tinggi_cm: ukur.tinggi_cm,
          zscore_bb_u: ukur.z_bb_u,
          zscore_tb_u: ukur.z_tb_u,
          zscore_bb_tb: ukur.z_bb_tb,
          kategori_pemantauan: ukur.kategori_pemantauan,
          metode_klasifikasi: ukur.metode_klasifikasi,
          versi_aturan: ukur.versi_aturan,
          status_validitas_pengukuran: ukur.status_validitas_pengukuran,
          pesan: ukur.pesan,
        }
      : null;
  }

  return base;
}

function detailAnak(anak: AnakRecord) {
  const owner = store.users.find((u) => u.id === anak.user_id);
  const pantangan = store.pantangans
    .filter((p) => p.anak_id === anak.id)
    .map((p) => ({
      id: p.id,
      bahan_id: p.bahan_id,
      nama_bahan: p.bahan_id ? (findBahanByNameOrId(p.bahan_id)?.nama_bahan ?? null) : null,
      alergen: p.alergen,
      jenis: p.jenis,
    }));
  return {
    ...ringkasAnak(anak),
    alamat: anak.alamat,
    pemilik_wilayah: owner?.wilayah_posyandu ?? null,
    pantangan,
  };
}

function savePantangan(
  anakId: string,
  items: Array<{ bahan_id?: string | null; alergen?: string | null; jenis?: string }>,
) {
  store.pantangans = store.pantangans.filter((p) => p.anak_id !== anakId);
  const seen = new Set<string>();
  for (const item of items) {
    const bahanId = item.bahan_id || null;
    const alergen = (item.alergen ?? '').trim() || null;
    if (!bahanId && !alergen) continue;
    const jenis: 'ALERGI' | 'PANTANGAN' =
      item.jenis === 'PANTANGAN' || item.jenis === 'ALERGI'
        ? item.jenis
        : bahanId
          ? 'PANTANGAN'
          : 'ALERGI';
    const key = `${bahanId ?? ''}|${alergen ?? ''}|${jenis}`;
    if (seen.has(key)) continue;
    seen.add(key);
    store.pantangans.push({
      id: crypto.randomUUID(),
      anak_id: anakId,
      bahan_id: bahanId,
      alergen,
      jenis,
    });
  }
}

function formatBahan(b: BahanMakananRecord) {
  return {
    id: b.id,
    bahan_id: b.id,
    nama_bahan: b.nama_bahan,
    kelompok_gizi: b.kelompok_gizi,
    energi_per100g: b.energi_per100g,
    karbohidrat_per100g: b.karbohidrat_per100g,
    protein_per100g: b.protein_per100g,
    lemak_per100g: b.lemak_per100g,
    zat_besi_per100g: b.zat_besi_per100g,
    zinc_per100g: b.zinc_per100g,
    sumber_rujukan: b.sumber_rujukan,
  };
}

function formatResep(r: ResepRecord, denganBahan = false) {
  const data: Record<string, unknown> = {
    id: r.id,
    resep_id: r.id,
    nama_resep: r.nama_resep,
    cara_memasak: r.cara_memasak,
    kategori_gizi: r.kategori_gizi,
    jumlah_porsi_hasil: r.jumlah_porsi_hasil,
    gizi_per_porsi: giziPerPorsi(r),
    usia_min_bulan: r.usia_min_bulan,
    usia_label_bulan: r.usia_label_bulan,
    usia_maks_bulan: r.usia_maks_bulan,
    usia_minimal_bulan_jika_dimodifikasi: r.usia_minimal_bulan_jika_dimodifikasi,
    modifikasi_untuk_turunkan_usia: r.modifikasi_untuk_turunkan_usia,
    keyakinan_label: r.keyakinan_label,
    jenis_menu: r.jenis_menu,
    alergen: r.alergen ?? [],
    catatan_resep: r.catatan_resep,
    tekstur_sajian: r.tekstur_sajian,
    sumber_resep: r.sumber_resep,
    status_verifikasi_data: r.status_verifikasi_data,
    nama_pemverifikasi: r.nama_pemverifikasi,
    tanggal_verifikasi: r.tanggal_verifikasi,
    tingkat_kesulitan: r.tingkat_kesulitan,
    jumlah_bahan: r.bahans.length,
  };
  if (denganBahan) {
    data.bahans = r.bahans.map((rb) => ({
      bahan_id: rb.bahan_id,
      nama_bahan: findBahanByNameOrId(rb.bahan_id)?.nama_bahan ?? null,
      takaran_jumlah: rb.takaran_jumlah,
      takaran_satuan: rb.takaran_satuan,
      takaran_gram_ekuivalen: rb.takaran_gram_ekuivalen,
      catatan_bahan: rb.catatan_bahan,
    }));
  }
  return data;
}

export function createApiRouter() {
  const router = express.Router();

  router.get('/ping', (_req, res) => {
    ok(res, { time: new Date().toISOString() }, 'API v1 aktif');
  });

  // --- AUTH ---
  router.post('/auth/register', (req, res) => {
    const body = req.body ?? {};
    if (!body.consent_approved) {
      return fail(
        res,
        'CONSENT_REQUIRED',
        'Registrasi ditolak karena persetujuan pengolahan data belum diberikan.',
        400,
      );
    }

    const errors: Record<string, string[]> = {};
    const nama = String(body.nama ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const role = String(body.role ?? '');
    const wilayahRaw = body.wilayah_posyandu ? String(body.wilayah_posyandu).trim() : null;
    const noTelp = body.no_telp ? String(body.no_telp).trim() : null;

    if (!nama) errors.nama = ['Nama wajib diisi.'];
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      errors.email = ['Format email tidak valid.'];
    } else if (store.users.some((u) => u.email.toLowerCase() === email)) {
      errors.email = ['Email sudah digunakan.'];
    }
    if (!/^(?=.*[A-Za-z])(?=.*\d).{8,}$/.test(password)) {
      errors.password = ['Password minimal 8 karakter dengan kombinasi huruf dan angka.'];
    }
    if (role !== 'orang_tua' && role !== 'kader') {
      errors.role = ['Role harus orang_tua atau kader.'];
    }

    let wilayahFinal = wilayahRaw;
    if (role === 'kader') {
      if (!wilayahRaw) {
        errors.wilayah_posyandu = ['Wilayah posyandu wajib diisi untuk peran kader.'];
      } else {
        const matched = store.wilayahs.find(
          (w) => w.toLowerCase() === wilayahRaw.toLowerCase(),
        );
        if (!matched) {
          errors.wilayah_posyandu = [
            `Wilayah posyandu tidak terdaftar. Pilihan: ${store.wilayahs.join(', ')}.`,
          ];
        } else {
          wilayahFinal = matched;
        }
      }
    } else if (wilayahRaw) {
      const matched = store.wilayahs.find(
        (w) => w.toLowerCase() === wilayahRaw.toLowerCase(),
      );
      if (matched) wilayahFinal = matched;
    }

    if (Object.keys(errors).length > 0) {
      return fail(res, 'VALIDATION_ERROR', 'Data registrasi belum valid.', 400, errors);
    }

    const user: UserRecord = {
      id: crypto.randomUUID(),
      nama,
      email,
      passwordHash: hashPassword(password),
      role: role as 'orang_tua' | 'kader',
      wilayah_posyandu: wilayahFinal,
      no_telp: noTelp,
      consent_approved: true,
      created_at: new Date().toISOString(),
    };
    store.users.push(user);
    logAudit(user.id, 'register', { role: user.role });

    return ok(res, { user_id: user.id, role: user.role }, 'Registrasi berhasil', 201);
  });

  router.post('/auth/login', (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    if (!email || !password) {
      return fail(res, 'VALIDATION_ERROR', 'Email dan password wajib diisi.', 400);
    }

    const user = store.users.find((u) => u.email.toLowerCase() === email);
    if (!user || !verifyPassword(password, user.passwordHash)) {
      logAudit(null, 'login_gagal', { email });
      return fail(res, 'INVALID_CREDENTIALS', 'Email atau password salah', 401);
    }

    const token = signToken(user.id, Date.now() + 24 * 60 * 60 * 1000);
    // Untuk logout revoke (opsional): simpan juga di in-memory.
    store.tokens.set(token, {
      token,
      user_id: user.id,
      expires_at: Date.now() + 24 * 60 * 60 * 1000,
    });
    logAudit(user.id, 'login');

    return ok(res, { token, role: user.role, user_id: user.id }, 'Login berhasil');
  });

  router.post('/auth/logout', requireAuth, (req: AuthedRequest, res) => {
    if (req.tokenString) {
      store.tokens.delete(req.tokenString);
      store.revokedTokens.add(req.tokenString);
    }
    logAudit(req.user!.id, 'logout');
    return ok(res, [], 'Logout berhasil');
  });

  router.get('/me', requireAuth, (req: AuthedRequest, res) => {
    const u = req.user!;
    return ok(
      res,
      {
        user_id: u.id,
        nama: u.nama,
        email: u.email,
        role: u.role,
        wilayah_posyandu: u.wilayah_posyandu,
        no_telp: u.no_telp,
      },
      'Profil pengguna',
    );
  });

  router.get('/wilayah', requireAuth, (_req, res) => {
    const set = new Set(store.wilayahs);
    for (const u of store.users) {
      if (u.wilayah_posyandu) set.add(u.wilayah_posyandu);
    }
    return ok(res, Array.from(set).sort((a, b) => a.localeCompare(b, 'id')), 'Daftar wilayah posyandu');
  });

  // --- ANAK ---
  router.get('/anak', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const ringkasUkur = req.query.ringkas_ukur === '1' || req.query.ringkas_ukur === 'true';

    let list = [...store.anaks];
    if (user.role === 'kader' && user.wilayah_posyandu) {
      const sameWilayah = new Set(
        store.users
          .filter((u) => u.wilayah_posyandu === user.wilayah_posyandu)
          .map((u) => u.id),
      );
      list = list.filter((a) => sameWilayah.has(a.user_id));
    } else if (user.role !== 'admin') {
      list = list.filter((a) => a.user_id === user.id);
    }

    list.sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    const paged = paginate(list, req.query.page, req.query.limit);
    return ok(
      res,
      {
        ...paged,
        data: paged.data.map((a) => ringkasAnak(a, ringkasUkur)),
      },
      'Daftar anak',
    );
  });

  router.post('/anak', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'orang_tua') {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Hanya orang tua yang dapat menambah profil anak.', 403);
    }

    const body = req.body ?? {};
    const errors: Record<string, string[]> = {};
    const nama = String(body.nama ?? '').trim();
    const tglLahir = String(body.tanggal_lahir ?? '').trim();
    const jk = String(body.jenis_kelamin ?? '').trim();
    const alamat = body.alamat ? String(body.alamat).trim() : null;
    const today = todayLocalISO();

    if (!nama) errors.nama = ['Nama anak wajib diisi.'];
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tglLahir) || tglLahir > today) {
      errors.tanggal_lahir = ['Tanggal lahir tidak valid atau di masa depan.'];
    } else {
      const umur = umurBulanPenuh(tglLahir, today);
      if (umur < 0 || umur > 60) {
        errors.tanggal_lahir = ['Usia anak harus antara 0 sampai 60 bulan.'];
      }
    }
    if (jk !== 'L' && jk !== 'P') {
      errors.jenis_kelamin = ['Jenis kelamin harus L atau P.'];
    }

    if (Object.keys(errors).length > 0) {
      return fail(res, 'VALIDATION_ERROR', 'Data anak belum valid.', 400, errors);
    }

    const anak: AnakRecord = {
      id: crypto.randomUUID(),
      user_id: user.id,
      nama,
      tanggal_lahir: tglLahir,
      jenis_kelamin: jk as 'L' | 'P',
      alamat,
      created_at: new Date().toISOString(),
    };
    store.anaks.push(anak);
    if (Array.isArray(body.pantangan)) {
      savePantangan(anak.id, body.pantangan);
    }
    logAudit(user.id, 'anak_create', { anak_id: anak.id });

    return ok(res, ringkasAnak(anak), 'Data anak tersimpan', 201);
  });

  router.get('/anak/:id', requireAuth, (req: AuthedRequest, res) => {
    const anak = store.anaks.find((a) => a.id === req.params.id);
    if (!anak) return fail(res, 'RESOURCE_NOT_FOUND', 'Data anak tidak ditemukan.', 404);
    if (!canViewAnak(req.user!, anak)) {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Akses ke data anak ditolak.', 403);
    }
    return ok(res, detailAnak(anak), 'Detail anak');
  });

  const updateAnakHandler = (req: AuthedRequest, res: Response) => {
    const anak = store.anaks.find((a) => a.id === req.params.id);
    if (!anak) return fail(res, 'RESOURCE_NOT_FOUND', 'Data anak tidak ditemukan.', 404);
    if (!canUpdateAnak(req.user!, anak)) {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Akses ubah data anak ditolak.', 403);
    }

    const body = req.body ?? {};
    if (body.nama !== undefined) anak.nama = String(body.nama).trim();
    if (body.tanggal_lahir !== undefined) anak.tanggal_lahir = String(body.tanggal_lahir).trim();
    if (body.jenis_kelamin === 'L' || body.jenis_kelamin === 'P') anak.jenis_kelamin = body.jenis_kelamin;
    if (body.alamat !== undefined) anak.alamat = body.alamat ? String(body.alamat).trim() : null;
    if (Array.isArray(body.pantangan)) {
      savePantangan(anak.id, body.pantangan);
    }
    logAudit(req.user!.id, 'anak_update', { anak_id: anak.id });
    return ok(res, ringkasAnak(anak), 'Data anak diperbarui');
  };
  router.put('/anak/:id', requireAuth, updateAnakHandler);
  router.patch('/anak/:id', requireAuth, updateAnakHandler);

  router.delete('/anak/:id', requireAuth, (req: AuthedRequest, res) => {
    const idx = store.anaks.findIndex((a) => a.id === req.params.id);
    if (idx === -1) return fail(res, 'RESOURCE_NOT_FOUND', 'Data anak tidak ditemukan.', 404);
    const anak = store.anaks[idx];
    if (!canUpdateAnak(req.user!, anak)) {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Akses hapus data anak ditolak.', 403);
    }
    store.anaks.splice(idx, 1);
    store.pantangans = store.pantangans.filter((p) => p.anak_id !== anak.id);
    store.pertumbuhans = store.pertumbuhans.filter((p) => p.anak_id !== anak.id);
    store.kondisiHarians = store.kondisiHarians.filter((k) => k.anak_id !== anak.id);
    store.konsumsis = store.konsumsis.filter((k) => k.anak_id !== anak.id);
    logAudit(req.user!.id, 'anak_delete', { anak_id: anak.id });
    return ok(res, [], 'Data anak dihapus');
  });

  // --- PERTUMBUHAN ---
  router.post('/anak/:anakId/pertumbuhan', requireAuth, (req: AuthedRequest, res) => {
    const anak = store.anaks.find((a) => a.id === req.params.anakId);
    if (!anak) return fail(res, 'RESOURCE_NOT_FOUND', 'Data anak tidak ditemukan.', 404);
    if (!canUkurAnak(req.user!, anak)) {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Anda tidak berwenang mencatat pengukuran anak ini.', 403);
    }

    const body = req.body ?? {};
    const berat = Number(body.berat_badan_kg);
    const tinggi = Number(body.tinggi_badan_cm);
    const tanggalUkur = String(body.tanggal_ukur ?? '').trim();
    const posisiUkur = body.posisi_ukur ? String(body.posisi_ukur).trim() : null;
    const today = todayLocalISO();

    const errors: Record<string, string[]> = {};
    if (!Number.isFinite(berat) || berat < 0.5 || berat > 40) {
      errors.berat_badan_kg = ['Berat badan harus antara 0.5 sampai 40 kg.'];
    }
    if (!Number.isFinite(tinggi) || tinggi < 30 || tinggi > 150) {
      errors.tinggi_badan_cm = ['Tinggi badan harus antara 30 sampai 150 cm.'];
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggalUkur) || tanggalUkur > today) {
      errors.tanggal_ukur = ['Tanggal ukur tidak valid atau di masa depan.'];
    }
    if (posisiUkur !== null && posisiUkur !== 'terlentang' && posisiUkur !== 'berdiri') {
      errors.posisi_ukur = ['Posisi ukur harus terlentang atau berdiri.'];
    }
    if (Object.keys(errors).length > 0) {
      return fail(res, 'VALIDATION_ERROR', 'Data pengukuran tidak valid.', 400, errors);
    }

    try {
      const umur = umurBulanPenuh(anak.tanggal_lahir, tanggalUkur);
      if (umur > 60) {
        return fail(
          res,
          'USIA_DI_LUAR_RENTANG',
          'Umur anak saat pengukuran di luar rentang 0-60 bulan.',
          400,
        );
      }

      const hasil = hitungZScore(
        anak.tanggal_lahir,
        anak.jenis_kelamin,
        berat,
        tinggi,
        tanggalUkur,
        posisiUkur,
      );

      const rec = {
        id: crypto.randomUUID(),
        anak_id: anak.id,
        tanggal_ukur: tanggalUkur,
        umur_bulan: hasil.umur_bulan,
        berat_kg: berat,
        tinggi_cm: tinggi,
        tinggi_koreksi_cm: hasil.tinggi_koreksi_cm,
        posisi_ukur: posisiUkur,
        z_bb_u: hasil.z_bb_u,
        z_tb_u: hasil.z_tb_u,
        z_bb_tb: hasil.z_bb_tb,
        status_bb_u: hasil.status_bb_u,
        status_tb_u: hasil.status_tb_u,
        status_bb_tb: hasil.status_bb_tb,
        usia_bulan_saat_ukur: hasil.umur_bulan,
        kategori_pemantauan: hasil.kategori_pemantauan,
        metode_klasifikasi: hasil.metode_klasifikasi,
        versi_aturan: hasil.versi_aturan,
        status_validitas_pengukuran: 'VALID' as const,
        pesan: hasil.pesan,
        dicatat_oleh: req.user!.id,
        created_at: new Date().toISOString(),
      };
      store.pertumbuhans.push(rec);
      logAudit(req.user!.id, 'pertumbuhan_create', { anak_id: anak.id, pertumbuhan_id: rec.id });

      return ok(
        res,
        {
          pertumbuhan_id: rec.id,
          usia_bulan_saat_ukur: hasil.umur_bulan,
          umur_bulan: hasil.umur_bulan,
          zscore_bb_u: hasil.z_bb_u,
          zscore_tb_u: hasil.z_tb_u,
          zscore_bb_tb: hasil.z_bb_tb,
          kategori_pemantauan: hasil.kategori_pemantauan,
          metode_klasifikasi: hasil.metode_klasifikasi,
          versi_aturan: hasil.versi_aturan,
          ml1: { tersedia: false, alasan_tidak_tersedia: 'disabled' },
          status_validitas_pengukuran: 'VALID',
          pesan: hasil.pesan,
          status_rincian: {
            bb_u: hasil.status_bb_u,
            tb_u: hasil.status_tb_u,
            bb_tb: hasil.status_bb_tb,
          },
        },
        'Data pertumbuhan tersimpan',
        201,
      );
    } catch (err) {
      if (err instanceof ValidationError) {
        return fail(res, 'VALIDATION_ERROR', err.message, 400, err.errors);
      }
      throw err;
    }
  });

  router.get('/anak/:anakId/pertumbuhan', requireAuth, (req: AuthedRequest, res) => {
    const anak = store.anaks.find((a) => a.id === req.params.anakId);
    if (!anak) return fail(res, 'RESOURCE_NOT_FOUND', 'Data anak tidak ditemukan.', 404);
    if (!canViewAnak(req.user!, anak)) {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Akses ditolak.', 403);
    }

    const dari = req.query.dari_tanggal ? String(req.query.dari_tanggal) : null;
    const sampai = req.query.sampai_tanggal ? String(req.query.sampai_tanggal) : null;
    const limit = req.query.limit ? Math.min(100, Math.max(1, Number(req.query.limit))) : null;

    let rows = store.pertumbuhans
      .filter((p) => p.anak_id === anak.id)
      .filter((p) => (!dari || p.tanggal_ukur >= dari) && (!sampai || p.tanggal_ukur <= sampai))
      .sort((a, b) => a.tanggal_ukur.localeCompare(b.tanggal_ukur));

    if (limit) rows = rows.slice(0, limit);

    return ok(
      res,
      rows.map((p) => ({
        pertumbuhan_id: p.id,
        tanggal_ukur: p.tanggal_ukur,
        usia_bulan_saat_ukur: p.usia_bulan_saat_ukur ?? p.umur_bulan,
        umur_bulan: p.umur_bulan,
        berat_kg: p.berat_kg,
        tinggi_cm: p.tinggi_cm,
        zscore_bb_u: p.z_bb_u,
        zscore_tb_u: p.z_tb_u,
        zscore_bb_tb: p.z_bb_tb,
        kategori_pemantauan: p.kategori_pemantauan,
        metode_klasifikasi: p.metode_klasifikasi,
        versi_aturan: p.versi_aturan,
        status_validitas_pengukuran: p.status_validitas_pengukuran,
        pesan: p.pesan,
      })),
      'Riwayat pertumbuhan',
    );
  });

  router.get('/anak/:anakId/tren-pertumbuhan', requireAuth, (req: AuthedRequest, res) => {
    const anak = store.anaks.find((a) => a.id === req.params.anakId);
    if (!anak) return fail(res, 'RESOURCE_NOT_FOUND', 'Data anak tidak ditemukan.', 404);
    if (!canViewAnak(req.user!, anak)) {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Akses ditolak.', 403);
    }

    const dari = req.query.dari_tanggal ? String(req.query.dari_tanggal) : null;
    const sampai = req.query.sampai_tanggal ? String(req.query.sampai_tanggal) : null;

    const titik = store.pertumbuhans
      .filter((p) => p.anak_id === anak.id)
      .filter((p) => (!dari || p.tanggal_ukur >= dari) && (!sampai || p.tanggal_ukur <= sampai))
      .sort((a, b) => {
        if (a.tanggal_ukur !== b.tanggal_ukur) return a.tanggal_ukur.localeCompare(b.tanggal_ukur);
        return a.created_at.localeCompare(b.created_at);
      })
      .map((p) => ({
        pertumbuhan_id: p.id,
        tanggal_ukur: p.tanggal_ukur,
        usia_bulan_saat_ukur: p.usia_bulan_saat_ukur ?? p.umur_bulan,
        umur_bulan: p.umur_bulan,
        berat_kg: p.berat_kg,
        tinggi_cm: p.tinggi_cm,
        zscore_bb_u: p.z_bb_u,
        zscore_tb_u: p.z_tb_u,
        zscore_bb_tb: p.z_bb_tb,
        kategori_pemantauan: p.kategori_pemantauan,
        status_validitas_pengukuran: p.status_validitas_pengukuran,
        pesan: p.pesan,
      }));

    const rows = store.whoStandards.filter(
      (w) => w.jenis_kelamin === anak.jenis_kelamin && w.dasar === 'umur',
    );
    const bbU = rows
      .filter((w) => w.indikator === 'bb_u')
      .sort((a, b) => (a.umur_bulan ?? 0) - (b.umur_bulan ?? 0))
      .map((w) => ({
        usia_bulan: w.umur_bulan!,
        sd_minus3: w.sd_minus3,
        sd_minus2: w.sd_minus2,
        sd_minus1: w.sd_minus1,
        median: w.median,
        sd_plus1: w.sd_plus1,
        sd_plus2: w.sd_plus2,
        sd_plus3: w.sd_plus3,
      }));

    const tbMap = new Map<number, typeof rows[number]>();
    for (const w of rows) {
      if (w.indikator !== 'tb_u' || w.umur_bulan === null) continue;
      const expected = w.umur_bulan < 24 ? 'pb' : 'tb';
      if (w.varian === expected) tbMap.set(w.umur_bulan, w);
    }
    const tbU = Array.from(tbMap.entries())
      .sort(([a], [b]) => a - b)
      .map(([, w]) => ({
        usia_bulan: w.umur_bulan!,
        sd_minus3: w.sd_minus3,
        sd_minus2: w.sd_minus2,
        sd_minus1: w.sd_minus1,
        median: w.median,
        sd_plus1: w.sd_plus1,
        sd_plus2: w.sd_plus2,
        sd_plus3: w.sd_plus3,
      }));

    return ok(
      res,
      {
        anak_id: anak.id,
        nama: anak.nama,
        jenis_kelamin: anak.jenis_kelamin,
        tanggal_lahir: anak.tanggal_lahir,
        titik,
        acuan: {
          sumber: 'Permenkes No. 2/2020 / WHO',
          versi_aturan: NUTRITION_CONFIG.zscore.versi_aturan,
          bb_u: bbU,
          tb_u: tbU,
        },
      },
      'Grafik pertumbuhan anak',
    );
  });

  // --- KONDISI HARIAN ---
  router.post('/anak/:anakId/kondisi-harian', requireAuth, (req: AuthedRequest, res) => {
    const anak = store.anaks.find((a) => a.id === req.params.anakId);
    if (!anak) return fail(res, 'RESOURCE_NOT_FOUND', 'Data anak tidak ditemukan.', 404);
    if (!canUpdateAnak(req.user!, anak)) {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Akses ditolak.', 403);
    }

    const tanggal = String(req.body?.tanggal ?? '').trim();
    const statusKondisi = String(req.body?.status_kondisi ?? '').trim();
    const today = todayLocalISO();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || tanggal > today) {
      return fail(res, 'VALIDATION_ERROR', 'Tanggal kondisi tidak valid.', 400);
    }
    if (tanggal < anak.tanggal_lahir) {
      return fail(res, 'VALIDATION_ERROR', 'Tanggal kondisi tidak boleh sebelum tanggal lahir anak.', 400);
    }
    if (statusKondisi !== 'SAKIT' && statusKondisi !== 'TIDAK_SAKIT') {
      return fail(res, 'VALIDATION_ERROR', 'Status kondisi harus SAKIT atau TIDAK_SAKIT.', 400);
    }

    let kondisi = store.kondisiHarians.find(
      (k) => k.anak_id === anak.id && k.tanggal_kondisi === tanggal,
    );
    const baru = !kondisi;
    if (!kondisi) {
      kondisi = {
        id: crypto.randomUUID(),
        anak_id: anak.id,
        tanggal_kondisi: tanggal,
        status_kondisi: statusKondisi as 'SAKIT' | 'TIDAK_SAKIT',
        dicatat_oleh: req.user!.id,
        created_at: new Date().toISOString(),
      };
      store.kondisiHarians.push(kondisi);
    } else {
      kondisi.status_kondisi = statusKondisi as 'SAKIT' | 'TIDAK_SAKIT';
      kondisi.dicatat_oleh = req.user!.id;
    }

    const sakit = statusKondisi === 'SAKIT';
    const validitas = sakit ? 'INVALID' : 'VALID';
    const alasan = sakit ? 'ANAK_SAKIT' : null;
    let terdampak = 0;

    for (const row of store.konsumsis) {
      if (row.anak_id === anak.id && row.tanggal_konsumsi === tanggal) {
        if (row.status_validitas !== validitas || row.alasan_invalid !== alasan) {
          terdampak++;
        }
        row.kondisi_id = kondisi.id;
        row.status_validitas = validitas;
        row.alasan_invalid = alasan;
      }
    }

    return ok(
      res,
      {
        kondisi_id: kondisi.id,
        tanggal: kondisi.tanggal_kondisi,
        status_kondisi: kondisi.status_kondisi,
        konsumsi_terdampak: terdampak,
      },
      'Kondisi anak tersimpan',
      baru ? 201 : 200,
    );
  });

  router.get('/anak/:anakId/kondisi-harian', requireAuth, (req: AuthedRequest, res) => {
    const anak = store.anaks.find((a) => a.id === req.params.anakId);
    if (!anak) return fail(res, 'RESOURCE_NOT_FOUND', 'Data anak tidak ditemukan.', 404);
    if (!canViewAnak(req.user!, anak)) {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Akses ditolak.', 403);
    }
    const tanggal = String(req.query.tanggal ?? '').trim();
    const kondisi = store.kondisiHarians.find(
      (k) => k.anak_id === anak.id && k.tanggal_kondisi === tanggal,
    );
    if (!kondisi) {
      return fail(res, 'RESOURCE_NOT_FOUND', 'Kondisi anak belum diisi untuk tanggal ini.', 404);
    }
    return ok(
      res,
      {
        kondisi_id: kondisi.id,
        tanggal: kondisi.tanggal_kondisi,
        status_kondisi: kondisi.status_kondisi,
      },
      'Kondisi anak',
    );
  });

  // --- KONSUMSI & ANALISIS ---
  router.post('/anak/:anakId/konsumsi', requireAuth, (req: AuthedRequest, res) => {
    const anak = store.anaks.find((a) => a.id === req.params.anakId);
    if (!anak) return fail(res, 'RESOURCE_NOT_FOUND', 'Data anak tidak ditemukan.', 404);
    if (!canUpdateAnak(req.user!, anak)) {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Akses ditolak.', 403);
    }

    const body = req.body ?? {};
    const tanggal = String(body.tanggal_konsumsi ?? '').trim();
    const metode = String(body.metode_input ?? '').trim();
    const items = Array.isArray(body.items) ? body.items : [];
    const today = todayLocalISO();

    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || tanggal > today || tanggal < anak.tanggal_lahir) {
      return fail(res, 'VALIDATION_ERROR', 'Tanggal konsumsi tidak valid.', 400);
    }
    if (metode !== 'MANUAL' && metode !== 'RESEP') {
      return fail(res, 'VALIDATION_ERROR', 'Metode input harus MANUAL atau RESEP.', 400);
    }
    if (items.length === 0) {
      return fail(res, 'VALIDATION_ERROR', 'Minimal satu item makanan wajib diisi.', 400);
    }

    const kondisi = store.kondisiHarians.find(
      (k) => k.anak_id === anak.id && k.tanggal_kondisi === tanggal,
    );
    if (!kondisi) {
      return fail(
        res,
        'KONDISI_BELUM_DIISI',
        'Isi kondisi anak terlebih dahulu untuk tanggal konsumsi ini.',
        400,
      );
    }

    let porsiResep: number | null = null;
    let resep: ResepRecord | undefined;
    if (metode === 'RESEP') {
      porsiResep = Number(body.jumlah_porsi_dikonsumsi ?? body.porsi_resep_dikonsumsi ?? NaN);
      resep = store.reseps.find((r) => r.id === body.resep_id);
      if (!resep || !Number.isFinite(porsiResep) || porsiResep <= 0) {
        return fail(res, 'VALIDATION_ERROR', 'Resep dan jumlah porsi wajib valid.', 400);
      }
    }

    const itemsSiap: Array<{ bahan_id: string; gram: number }> = [];
    for (const item of items) {
      const bahan = findBahanByNameOrId(String(item.bahan_id ?? ''));
      if (!bahan) {
        return fail(res, 'VALIDATION_ERROR', 'Bahan makanan tidak ditemukan.', 400);
      }
      let gram: number | null = null;
      const rawVal = item.porsi_gram ?? item.jumlah;
      if (rawVal !== undefined && rawVal !== null) {
        gram = Number(rawVal);
        if ((item.satuan ?? 'g') === 'kg') gram *= 1000;
        gram = Math.round(gram * 100) / 100;
      } else if (metode === 'RESEP' && resep && porsiResep !== null) {
        const rb = resep.bahans.find((b) => b.bahan_id === bahan.id);
        if (rb?.takaran_gram_ekuivalen && resep.jumlah_porsi_hasil > 0) {
          gram = Math.round(((rb.takaran_gram_ekuivalen / resep.jumlah_porsi_hasil) * porsiResep) * 100) / 100;
        }
      }
      if (gram === null || !Number.isFinite(gram) || gram < 0.1 || gram > 999999.99) {
        return fail(res, 'VALIDATION_ERROR', 'Jumlah bahan tidak valid.', 400);
      }
      itemsSiap.push({ bahan_id: bahan.id, gram });
    }

    const sakit = kondisi.status_kondisi === 'SAKIT';
    const validitas = sakit ? 'INVALID' : 'VALID';
    const alasan = sakit ? 'ANAK_SAKIT' : null;
    const ids: string[] = [];

    for (const it of itemsSiap) {
      const id = crypto.randomUUID();
      ids.push(id);
      store.konsumsis.push({
        id,
        anak_id: anak.id,
        kondisi_id: kondisi.id,
        bahan_id: it.bahan_id,
        resep_id: metode === 'RESEP' ? (resep?.id ?? null) : null,
        porsi_gram: it.gram,
        porsi_resep_dikonsumsi:
          metode === 'RESEP' && porsiResep !== null ? Math.round(porsiResep * 100) / 100 : null,
        tanggal_konsumsi: tanggal,
        metode_input: metode as 'MANUAL' | 'RESEP',
        status_validitas: validitas,
        alasan_invalid: alasan,
        dicatat_oleh: req.user!.id,
        created_at: new Date().toISOString(),
      });
    }

    return ok(
      res,
      {
        tanggal_konsumsi: tanggal,
        jumlah_item: ids.length,
        konsumsi_ids: ids,
        metode_input: metode,
        resep_id: metode === 'RESEP' ? (resep?.id ?? null) : null,
        porsi_resep_dikonsumsi:
          porsiResep !== null ? Math.round(porsiResep * 100) / 100 : null,
        status_kondisi: kondisi.status_kondisi,
        status_validitas: validitas,
        alasan_invalid: alasan,
      },
      'Konsumsi tersimpan',
      201,
    );
  });

  router.get('/anak/:anakId/konsumsi', requireAuth, (req: AuthedRequest, res) => {
    const anak = store.anaks.find((a) => a.id === req.params.anakId);
    if (!anak) return fail(res, 'RESOURCE_NOT_FOUND', 'Data anak tidak ditemukan.', 404);
    if (!canViewAnak(req.user!, anak)) {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Akses ditolak.', 403);
    }

    const tanggal = req.query.tanggal ? String(req.query.tanggal) : null;
    const dari = req.query.dari_tanggal ? String(req.query.dari_tanggal) : null;
    const sampai = req.query.sampai_tanggal ? String(req.query.sampai_tanggal) : null;

    const list = store.konsumsis
      .filter((k) => k.anak_id === anak.id)
      .filter((k) => {
        if (tanggal) return k.tanggal_konsumsi === tanggal;
        if (dari && k.tanggal_konsumsi < dari) return false;
        if (sampai && k.tanggal_konsumsi > sampai) return false;
        return true;
      })
      .sort((a, b) => {
        if (a.tanggal_konsumsi !== b.tanggal_konsumsi) {
          return a.tanggal_konsumsi.localeCompare(b.tanggal_konsumsi);
        }
        return a.created_at.localeCompare(b.created_at);
      })
      .map((k) => {
        const bahan = findBahanByNameOrId(k.bahan_id);
        const resep = k.resep_id ? store.reseps.find((r) => r.id === k.resep_id) : null;
        const kondisi = store.kondisiHarians.find((c) => c.id === k.kondisi_id);
        return {
          konsumsi_id: k.id,
          bahan_id: k.bahan_id,
          nama_bahan: bahan?.nama_bahan ?? 'Bahan',
          porsi_gram: k.porsi_gram,
          tanggal_konsumsi: k.tanggal_konsumsi,
          metode_input: k.metode_input,
          resep_id: k.resep_id,
          nama_resep: resep?.nama_resep ?? null,
          porsi_resep_dikonsumsi: k.porsi_resep_dikonsumsi,
          status_validitas: k.status_validitas,
          alasan_invalid: k.alasan_invalid,
          status_kondisi: kondisi?.status_kondisi ?? null,
        };
      });

    return ok(res, list, 'Daftar konsumsi harian');
  });

  router.get('/anak/:anakId/analisis-gizi', requireAuth, (req: AuthedRequest, res) => {
    const anak = store.anaks.find((a) => a.id === req.params.anakId);
    if (!anak) return fail(res, 'RESOURCE_NOT_FOUND', 'Data anak tidak ditemukan.', 404);
    if (!canViewAnak(req.user!, anak)) {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Akses ditolak.', 403);
    }

    const tanggal = String(req.query.tanggal ?? '').trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(tanggal) || tanggal > todayLocalISO()) {
      return fail(res, 'VALIDATION_ERROR', 'Tanggal analisis tidak valid.', 400);
    }

    try {
      return ok(res, analisisGizi(anak, tanggal), 'Analisis kecukupan gizi');
    } catch (err) {
      if (err instanceof ValidationError) {
        return fail(res, 'VALIDATION_ERROR', err.message, 400, err.errors);
      }
      throw err;
    }
  });

  router.get('/anak/:anakId/gizi-bulanan', requireAuth, (req: AuthedRequest, res) => {
    const anak = store.anaks.find((a) => a.id === req.params.anakId);
    if (!anak) return fail(res, 'RESOURCE_NOT_FOUND', 'Data anak tidak ditemukan.', 404);
    if (!canViewAnak(req.user!, anak)) {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Akses ditolak.', 403);
    }
    const bulan = String(req.query.bulan ?? '').trim();
    try {
      return ok(res, agregatBulanan(anak, bulan), 'Agregat gizi bulanan');
    } catch (err) {
      if (err instanceof ValidationError) {
        return fail(res, 'VALIDATION_ERROR', err.message, 400, err.errors);
      }
      throw err;
    }
  });

  // --- REKOMENDASI & RESEP ---
  router.post('/anak/:anakId/rekomendasi-menu', requireAuth, (req: AuthedRequest, res) => {
    const anak = store.anaks.find((a) => a.id === req.params.anakId);
    if (!anak) return fail(res, 'RESOURCE_NOT_FOUND', 'Data anak tidak ditemukan.', 404);
    if (!canUpdateAnak(req.user!, anak)) {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Akses ditolak.', 403);
    }
    if (req.body?.anggaran_max !== undefined) {
      return fail(res, 'VALIDATION_ERROR', 'Field anggaran_max tidak didukung.', 400);
    }

    const bahanTersedia = Array.isArray(req.body?.bahan_tersedia)
      ? req.body.bahan_tersedia.map(String)
      : [];
    const topK = req.body?.top_k ? Number(req.body.top_k) : null;
    const tanggal = req.body?.tanggal ? String(req.body.tanggal) : null;

    const hasil = rekomendasikanMenu(anak, bahanTersedia, topK, tanggal);
    logAudit(req.user!.id, 'rekomendasi_minta', { anak_id: anak.id });
    return ok(res, hasil, 'Rekomendasi menu');
  });

  router.get('/resep/:resepId', requireAuth, (req: AuthedRequest, res) => {
    const resep = store.reseps.find((r) => r.id === req.params.resepId);
    if (!resep) return fail(res, 'RESOURCE_NOT_FOUND', 'Resep tidak ditemukan.', 404);

    return ok(
      res,
      {
        resep_id: resep.id,
        nama_resep: resep.nama_resep,
        cara_memasak: resep.cara_memasak,
        kategori_gizi: resep.kategori_gizi,
        jumlah_porsi_hasil: resep.jumlah_porsi_hasil,
        gizi_per_porsi: giziPerPorsi(resep),
        usia_min_bulan: resep.usia_min_bulan,
        usia_maks_bulan: resep.usia_maks_bulan,
        usia_minimal_bulan_jika_dimodifikasi: resep.usia_minimal_bulan_jika_dimodifikasi,
        modifikasi_untuk_turunkan_usia: resep.modifikasi_untuk_turunkan_usia,
        catatan_resep: resep.catatan_resep,
        alergen: resep.alergen ?? [],
        keyakinan_label: resep.keyakinan_label,
        jenis_menu: resep.jenis_menu,
        tekstur_sajian: resep.tekstur_sajian,
        sumber_resep: resep.sumber_resep,
        status_verifikasi_data: resep.status_verifikasi_data,
        tingkat_kesulitan: resep.tingkat_kesulitan,
        bahans: resep.bahans.map((rb) => ({
          bahan_id: rb.bahan_id,
          nama_bahan: findBahanByNameOrId(rb.bahan_id)?.nama_bahan ?? 'Bahan',
          takaran_jumlah: rb.takaran_jumlah,
          takaran_satuan: rb.takaran_satuan,
          takaran_gram_ekuivalen: rb.takaran_gram_ekuivalen,
          catatan_bahan: rb.catatan_bahan,
        })),
      },
      'Detail resep',
    );
  });

  // --- KADER DASHBOARD & LOGBOOK ---
  router.get('/kader/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'kader' && user.role !== 'admin') {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Hanya kader dan admin yang dapat mengakses dashboard.', 403);
    }

    const wilayah = String(req.query.wilayah ?? '').trim();
    if (!wilayah) {
      return fail(res, 'VALIDATION_ERROR', 'Parameter wilayah wajib diisi.', 400);
    }
    if (user.role === 'kader' && wilayah !== user.wilayah_posyandu) {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Anda hanya dapat mengakses wilayah binaan Anda.', 403);
    }

    const jumlahBulan = Math.min(
      NUTRITION_CONFIG.kader.bulan_maks,
      Math.max(1, Number(req.query.bulan ?? NUTRITION_CONFIG.kader.bulan_default) || 6),
    );

    const ownerIds = new Set(
      store.users.filter((u) => u.wilayah_posyandu === wilayah).map((u) => u.id),
    );
    const anakIds = store.anaks.filter((a) => ownerIds.has(a.user_id)).map((a) => a.id);

    const latestByAnak = new Map<string, (typeof store.pertumbuhans)[number]>();
    for (const p of [...store.pertumbuhans].sort((a, b) => {
      if (b.tanggal_ukur !== a.tanggal_ukur) return b.tanggal_ukur.localeCompare(a.tanggal_ukur);
      return b.created_at.localeCompare(a.created_at);
    })) {
      if (anakIds.includes(p.anak_id) && !latestByAnak.has(p.anak_id)) {
        latestByAnak.set(p.anak_id, p);
      }
    }

    const dist = {
      NORMAL_LOW_RISK: 0,
      AT_RISK_MONITORING: 0,
      HIGH_RISK_REFERRAL: 0,
    };
    for (const p of latestByAnak.values()) {
      if (p.kategori_pemantauan in dist) {
        dist[p.kategori_pemantauan as keyof typeof dist]++;
      }
    }

    // Monthly prevalence trend
    const today = todayLocalISO();
    const [cy, cm] = today.split('-').map(Number);
    const namaBulan = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
    const buckets: Array<{
      bulan: string;
      label: string;
      normal: number;
      at_risk: number;
      high_risk: number;
      tidak_terklasifikasi: number;
      total_diukur: number;
      persen_perlu_perhatian: number | null;
      denominator_kecil: boolean;
    }> = [];
    const bucketMap = new Map<string, (typeof buckets)[number]>();

    for (let i = jumlahBulan - 1; i >= 0; i--) {
      const dt = new Date(Date.UTC(cy, cm - 1 - i, 1));
      const key = `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`;
      const b = {
        bulan: key,
        label: `${namaBulan[dt.getUTCMonth()]} ${dt.getUTCFullYear()}`,
        normal: 0,
        at_risk: 0,
        high_risk: 0,
        tidak_terklasifikasi: 0,
        total_diukur: 0,
        persen_perlu_perhatian: null as number | null,
        denominator_kecil: false,
      };
      buckets.push(b);
      bucketMap.set(key, b);
    }

    const latestPerAnakBulan = new Map<string, (typeof store.pertumbuhans)[number]>();
    for (const p of [...store.pertumbuhans].sort((a, b) => {
      if (a.tanggal_ukur !== b.tanggal_ukur) return a.tanggal_ukur.localeCompare(b.tanggal_ukur);
      return a.created_at.localeCompare(b.created_at);
    })) {
      if (!anakIds.includes(p.anak_id)) continue;
      const key = p.tanggal_ukur.slice(0, 7);
      if (bucketMap.has(key)) {
        latestPerAnakBulan.set(`${p.anak_id}|${key}`, p);
      }
    }

    for (const [compound, p] of latestPerAnakBulan.entries()) {
      const key = compound.split('|')[1];
      const bucket = bucketMap.get(key);
      if (!bucket) continue;
      if (p.kategori_pemantauan === 'NORMAL_LOW_RISK') bucket.normal++;
      else if (p.kategori_pemantauan === 'AT_RISK_MONITORING') bucket.at_risk++;
      else if (p.kategori_pemantauan === 'HIGH_RISK_REFERRAL') bucket.high_risk++;
      else bucket.tidak_terklasifikasi++;
    }

    for (const bucket of buckets) {
      bucket.total_diukur =
        bucket.normal + bucket.at_risk + bucket.high_risk + bucket.tidak_terklasifikasi;
      if (bucket.total_diukur > 0) {
        bucket.persen_perlu_perhatian =
          Math.round(((bucket.at_risk + bucket.high_risk) / bucket.total_diukur) * 1000) / 10;
      }
      bucket.denominator_kecil =
        bucket.total_diukur > 0 && bucket.total_diukur < NUTRITION_CONFIG.kader.denominator_min;
    }

    return ok(
      res,
      {
        wilayah,
        total_anak_binaan: anakIds.length,
        anak_terukur: latestByAnak.size,
        distribusi_kategori_pemantauan: dist,
        tren_prevalensi: buckets,
      },
      'Dashboard kader',
    );
  });

  router.get('/kader/anak/:anakId/logbook', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    if (user.role !== 'kader' && user.role !== 'admin') {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Hanya kader dan admin yang dapat mengakses logbook.', 403);
    }

    const anak = store.anaks.find((a) => a.id === req.params.anakId);
    if (!anak) return fail(res, 'RESOURCE_NOT_FOUND', 'Data anak tidak ditemukan.', 404);
    if (!canViewAnak(user, anak)) {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Akses ditolak.', 403);
    }

    const owner = store.users.find((u) => u.id === anak.user_id);
    const riwayat = store.pertumbuhans
      .filter((p) => p.anak_id === anak.id)
      .sort((a, b) => a.tanggal_ukur.localeCompare(b.tanggal_ukur))
      .map((p) => ({
        tanggal_ukur: p.tanggal_ukur,
        usia_bulan_saat_ukur: p.usia_bulan_saat_ukur ?? p.umur_bulan,
        umur_bulan: p.umur_bulan,
        berat_kg: p.berat_kg,
        tinggi_cm: p.tinggi_cm,
        zscore_bb_u: p.z_bb_u,
        zscore_tb_u: p.z_tb_u,
        zscore_bb_tb: p.z_bb_tb,
        kategori_pemantauan: p.kategori_pemantauan,
        metode_klasifikasi: p.metode_klasifikasi,
        versi_aturan: p.versi_aturan,
        status_validitas_pengukuran: p.status_validitas_pengukuran,
        pesan: p.pesan,
      }));

    const today = todayLocalISO();
    const [ty, tm, td] = today.split('-').map(Number);
    const startDt = new Date(Date.UTC(ty, tm - 1, td - 6)).toISOString().slice(0, 10);

    const kondisi = store.kondisiHarians
      .filter((k) => k.anak_id === anak.id && k.tanggal_kondisi >= startDt)
      .sort((a, b) => b.tanggal_kondisi.localeCompare(a.tanggal_kondisi))
      .map((k) => ({
        tanggal: k.tanggal_kondisi,
        status_kondisi: k.status_kondisi,
        penanda: k.status_kondisi === 'SAKIT' ? NUTRITION_CONSTANTS.PENANDA_ANAK_SAKIT : null,
      }));

    const konsumsiByDate = new Map<string, typeof store.konsumsis>();
    for (const k of store.konsumsis
      .filter((r) => r.anak_id === anak.id && r.tanggal_konsumsi >= startDt)
      .sort((a, b) => b.tanggal_konsumsi.localeCompare(a.tanggal_konsumsi))) {
      const list = konsumsiByDate.get(k.tanggal_konsumsi) ?? [];
      list.push(k);
      konsumsiByDate.set(k.tanggal_konsumsi, list);
    }

    const konsumsiTerakhir = Array.from(konsumsiByDate.entries()).map(([tgl, rows]) => {
      const cond = store.kondisiHarians.find((c) => c.id === rows[0].kondisi_id);
      const statusKondisi = cond?.status_kondisi ?? null;
      return {
        tanggal_konsumsi: tgl,
        status_kondisi: statusKondisi,
        penanda: statusKondisi === 'SAKIT' ? NUTRITION_CONSTANTS.PENANDA_ANAK_SAKIT : null,
        items: rows.map((r) => ({
          konsumsi_id: r.id,
          nama_bahan: findBahanByNameOrId(r.bahan_id)?.nama_bahan ?? 'Bahan',
          porsi_gram: r.porsi_gram,
          metode_input: r.metode_input,
          resep_id: r.resep_id,
          nama_resep: r.resep_id
            ? (store.reseps.find((resItem) => resItem.id === r.resep_id)?.nama_resep ?? null)
            : null,
          porsi_resep_dikonsumsi: r.porsi_resep_dikonsumsi,
          status_validitas: r.status_validitas,
          alasan_invalid: r.alasan_invalid,
        })),
      };
    });

    return ok(
      res,
      {
        anak_id: anak.id,
        nama: anak.nama,
        tanggal_lahir: anak.tanggal_lahir,
        jenis_kelamin: anak.jenis_kelamin,
        pemilik_nama: owner?.nama ?? '-',
        wilayah: owner?.wilayah_posyandu ?? null,
        riwayat,
        kondisi_harian: kondisi,
        konsumsi_terakhir: konsumsiTerakhir,
      },
      'Logbook anak binaan',
    );
  });

  // --- REFERENSI BAHAN & RESEP ---
  router.get('/bahan-makanan', requireAuth, (req: AuthedRequest, res) => {
    const q = req.query.q ? String(req.query.q).trim() : '';
    const untukKonsumsi = req.query.untuk_konsumsi === '1' || req.query.untuk_konsumsi === 'true';
    const target = q ? aliasTarget(q) : null;

    let list = [...store.bahans];
    if (untukKonsumsi) {
      list = list.filter(
        (b) =>
          (!b.sumber_rujukan || !b.sumber_rujukan.startsWith(LABEL_PLACEHOLDER)) &&
          (b.energi_per100g !== null ||
            b.protein_per100g !== null ||
            b.lemak_per100g !== null ||
            b.karbohidrat_per100g !== null ||
            b.zat_besi_per100g !== null ||
            b.zinc_per100g !== null),
      );
    }

    if (q) {
      const ql = q.toLowerCase();
      list = list.filter((b) => {
        const nl = b.nama_bahan.toLowerCase();
        return nl.includes(ql) || (target !== null && target !== ql && nl.includes(target));
      });
    }

    list.sort((a, b) => {
      if (target) {
        const al = a.nama_bahan.toLowerCase();
        const bl = b.nama_bahan.toLowerCase();
        const aExact = al === target ? 0 : 1;
        const bExact = bl === target ? 0 : 1;
        if (aExact !== bExact) return aExact - bExact;
        const aStarts = al.startsWith(target) ? 0 : 1;
        const bStarts = bl.startsWith(target) ? 0 : 1;
        if (aStarts !== bStarts) return aStarts - bStarts;
      }
      return a.nama_bahan.localeCompare(b.nama_bahan, 'id');
    });

    const paged = paginate(list, req.query.page, req.query.limit);
    return ok(
      res,
      {
        ...paged,
        data: paged.data.map(formatBahan),
      },
      'Daftar bahan makanan',
    );
  });

  router.post('/bahan-makanan', requireAuth, (req: AuthedRequest, res) => {
    if (req.user!.role !== 'admin') {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Hanya admin yang dapat mengelola data referensi.', 403);
    }
    const body = req.body ?? {};
    if (body.estimasi_harga_per100g !== undefined) {
      return fail(res, 'VALIDATION_ERROR', 'Field harga tidak didukung.', 400);
    }
    const nama = String(body.nama_bahan ?? '').trim();
    const kelompok = String(body.kelompok_gizi ?? '').trim();
    if (!nama || !kelompok) {
      return fail(res, 'VALIDATION_ERROR', 'Nama bahan dan kelompok gizi wajib diisi.', 400);
    }
    if (store.bahans.some((b) => b.nama_bahan.toLowerCase() === nama.toLowerCase())) {
      return fail(res, 'VALIDATION_ERROR', 'Nama bahan sudah terdaftar.', 400, {
        nama_bahan: ['Nama bahan sudah digunakan.'],
      });
    }

    const optNum = (v: unknown) =>
      v === null || v === undefined || v === '' ? null : Number(v);

    const created: BahanMakananRecord = {
      id: crypto.randomUUID(),
      nama_bahan: nama,
      kelompok_gizi: kelompok,
      energi_per100g: optNum(body.energi_per100g),
      karbohidrat_per100g: optNum(body.karbohidrat_per100g),
      protein_per100g: optNum(body.protein_per100g),
      lemak_per100g: optNum(body.lemak_per100g),
      zat_besi_per100g: optNum(body.zat_besi_per100g),
      zinc_per100g: optNum(body.zinc_per100g),
      sumber_rujukan: body.sumber_rujukan ? String(body.sumber_rujukan) : null,
    };
    store.bahans.push(created);
    return ok(res, formatBahan(created), 'Bahan makanan tersimpan', 201);
  });

  const updateBahanHandler = (req: AuthedRequest, res: Response) => {
    if (req.user!.role !== 'admin') {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Hanya admin yang dapat mengelola data referensi.', 403);
    }
    const bahan = findBahanByNameOrId(String(req.params.id));
    if (!bahan) return fail(res, 'RESOURCE_NOT_FOUND', 'Bahan makanan tidak ditemukan.', 404);

    const body = req.body ?? {};
    if (body.nama_bahan !== undefined) bahan.nama_bahan = String(body.nama_bahan).trim();
    if (body.kelompok_gizi !== undefined) bahan.kelompok_gizi = String(body.kelompok_gizi).trim();
    for (const k of [
      'energi_per100g',
      'karbohidrat_per100g',
      'protein_per100g',
      'lemak_per100g',
      'zat_besi_per100g',
      'zinc_per100g',
    ] as const) {
      if (body[k] !== undefined) {
        bahan[k] = body[k] === null || body[k] === '' ? null : Number(body[k]);
      }
    }
    if (body.sumber_rujukan !== undefined) {
      bahan.sumber_rujukan = body.sumber_rujukan ? String(body.sumber_rujukan) : null;
    }
    return ok(res, formatBahan(bahan), 'Bahan makanan diperbarui');
  };
  router.put('/bahan-makanan/:id', requireAuth, updateBahanHandler);
  router.patch('/bahan-makanan/:id', requireAuth, updateBahanHandler);

  router.delete('/bahan-makanan/:id', requireAuth, (req: AuthedRequest, res) => {
    if (req.user!.role !== 'admin') {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Hanya admin yang dapat mengelola data referensi.', 403);
    }
    const idx = store.bahans.findIndex((b) => b.id === req.params.id);
    if (idx === -1) return fail(res, 'RESOURCE_NOT_FOUND', 'Bahan makanan tidak ditemukan.', 404);

    const id = store.bahans[idx].id;
    const used =
      store.reseps.some((r) => r.bahans.some((rb) => rb.bahan_id === id)) ||
      store.konsumsis.some((k) => k.bahan_id === id);
    if (used) {
      return fail(
        res,
        'VALIDATION_ERROR',
        'Bahan masih dipakai resep/konsumsi dan tidak dapat dihapus.',
        400,
      );
    }
    store.bahans.splice(idx, 1);
    return ok(res, [], 'Bahan makanan dihapus');
  });

  router.get('/resep', requireAuth, (req: AuthedRequest, res) => {
    const q = req.query.q ? String(req.query.q).trim().toLowerCase() : '';
    const kategori = req.query.kategori_gizi ? String(req.query.kategori_gizi).trim() : '';
    const status = req.query.status_verifikasi_data
      ? String(req.query.status_verifikasi_data).trim()
      : '';

    let list = [...store.reseps];
    if (q) list = list.filter((r) => r.nama_resep.toLowerCase().includes(q));
    if (kategori) list = list.filter((r) => r.kategori_gizi === kategori);
    if (status) list = list.filter((r) => r.status_verifikasi_data === status);
    list.sort((a, b) => a.nama_resep.localeCompare(b.nama_resep, 'id'));

    const paged = paginate(list, req.query.page, req.query.limit);
    return ok(
      res,
      {
        ...paged,
        data: paged.data.map((r) => formatResep(r, false)),
      },
      'Daftar resep',
    );
  });

  router.post('/resep', requireAuth, (req: AuthedRequest, res) => {
    if (req.user!.role !== 'admin') {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Hanya admin yang dapat mengelola data referensi.', 403);
    }
    const body = req.body ?? {};
    if (body.estimasi_biaya !== undefined) {
      return fail(res, 'VALIDATION_ERROR', 'Field biaya tidak didukung.', 400);
    }
    const nama = String(body.nama_resep ?? '').trim();
    const cara = String(body.cara_memasak ?? '').trim();
    const porsi = Number(body.jumlah_porsi_hasil);
    const bahansIn = Array.isArray(body.bahans) ? body.bahans : [];

    if (!nama || !cara || !Number.isFinite(porsi) || porsi < 1 || bahansIn.length === 0) {
      return fail(res, 'VALIDATION_ERROR', 'Data resep belum lengkap.', 400);
    }

    const optNum = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number(v));
    const resepId = crypto.randomUUID();

    const bahans = bahansIn.map((b: Record<string, unknown>) => {
      const bahanObj = findBahanByNameOrId(String(b.bahan_id ?? ''));
      let gram = optNum(b.takaran_gram_ekuivalen);
      if (gram === null && b.takaran_satuan === 'kg' && b.takaran_jumlah) {
        gram = Number(b.takaran_jumlah) * 1000;
      }
      return {
        id: crypto.randomUUID(),
        resep_id: resepId,
        bahan_id: String(b.bahan_id),
        takaran_jumlah: optNum(b.takaran_jumlah) ?? gram,
        takaran_satuan: String(b.takaran_satuan ?? 'g'),
        takaran_gram_ekuivalen: gram,
        catatan_bahan: b.catatan_bahan
          ? String(b.catatan_bahan)
          : gram === null && bahanObj && isPelengkap(bahanObj.nama_bahan)
            ? 'Pelengkap tanpa takaran'
            : null,
      };
    });

    const resep: ResepRecord = {
      id: resepId,
      id_resep: null,
      nama_resep: nama,
      cara_memasak: cara,
      kategori_gizi: body.kategori_gizi ? String(body.kategori_gizi) : 'umum',
      jumlah_porsi_hasil: Math.trunc(porsi),
      energi_per_porsi: optNum(body.energi_per_porsi),
      protein_per_porsi: optNum(body.protein_per_porsi),
      lemak_per_porsi: optNum(body.lemak_per_porsi),
      karbohidrat_per_porsi: optNum(body.karbohidrat_per_porsi),
      serat_per_porsi: optNum(body.serat_per_porsi),
      kalsium_per_porsi: optNum(body.kalsium_per_porsi),
      zat_besi_per_porsi: optNum(body.zat_besi_per_porsi),
      zinc_per_porsi: optNum(body.zinc_per_porsi),
      vitamin_a_per_porsi: optNum(body.vitamin_a_per_porsi),
      vitamin_c_per_porsi: optNum(body.vitamin_c_per_porsi),
      usia_min_bulan: optNum(body.usia_min_bulan),
      usia_label_bulan: optNum(body.usia_label_bulan),
      usia_maks_bulan: optNum(body.usia_maks_bulan),
      usia_minimal_bulan_jika_dimodifikasi: optNum(body.usia_minimal_bulan_jika_dimodifikasi),
      modifikasi_untuk_turunkan_usia: body.modifikasi_untuk_turunkan_usia
        ? String(body.modifikasi_untuk_turunkan_usia)
        : null,
      keyakinan_label: body.keyakinan_label ? String(body.keyakinan_label) : null,
      jenis_menu: body.jenis_menu ? String(body.jenis_menu) : null,
      alergen: Array.isArray(body.alergen) ? body.alergen.map(String) : [],
      catatan_resep: body.catatan_resep ? String(body.catatan_resep) : null,
      tekstur_sajian: body.tekstur_sajian ? String(body.tekstur_sajian) : null,
      sumber_resep: body.sumber_resep ? String(body.sumber_resep) : null,
      status_verifikasi_data:
        body.status_verifikasi_data === 'DATA_LENGKAP' ? 'DATA_LENGKAP' : 'PERLU_VERIFIKASI',
      nama_pemverifikasi: null,
      tanggal_verifikasi: null,
      tingkat_kesulitan: body.tingkat_kesulitan ? String(body.tingkat_kesulitan) : null,
      bahans,
    };

    if (!makroLengkap(resep)) {
      resep.status_verifikasi_data = 'PERLU_VERIFIKASI';
      resep.catatan_resep = tambahCatatanMakro(resep.catatan_resep);
    }

    store.reseps.push(resep);
    return ok(res, formatResep(resep, true), 'Resep tersimpan', 201);
  });

  const updateResepHandler = (req: AuthedRequest, res: Response) => {
    if (req.user!.role !== 'admin') {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Hanya admin yang dapat mengelola data referensi.', 403);
    }
    const resep = store.reseps.find((r) => r.id === req.params.id);
    if (!resep) return fail(res, 'RESOURCE_NOT_FOUND', 'Resep tidak ditemukan.', 404);

    const body = req.body ?? {};
    if (body.nama_resep !== undefined) resep.nama_resep = String(body.nama_resep).trim();
    if (body.cara_memasak !== undefined) resep.cara_memasak = String(body.cara_memasak);
    if (body.kategori_gizi !== undefined) resep.kategori_gizi = body.kategori_gizi ? String(body.kategori_gizi) : null;
    if (body.jumlah_porsi_hasil !== undefined) resep.jumlah_porsi_hasil = Number(body.jumlah_porsi_hasil);
    if (body.status_verifikasi_data !== undefined) {
      resep.status_verifikasi_data = body.status_verifikasi_data;
    }
    if (Array.isArray(body.alergen)) resep.alergen = body.alergen.map(String);

    for (const k of [
      'energi_per_porsi', 'protein_per_porsi', 'lemak_per_porsi', 'karbohidrat_per_porsi',
      'serat_per_porsi', 'kalsium_per_porsi', 'zat_besi_per_porsi', 'zinc_per_porsi',
      'vitamin_a_per_porsi', 'vitamin_c_per_porsi', 'usia_min_bulan', 'usia_label_bulan',
      'usia_maks_bulan', 'usia_minimal_bulan_jika_dimodifikasi',
    ] as const) {
      if (body[k] !== undefined) {
        resep[k] = body[k] === null || body[k] === '' ? null : Number(body[k]);
      }
    }

    if (Array.isArray(body.bahans)) {
      resep.bahans = body.bahans.map((b: Record<string, unknown>) => ({
        id: crypto.randomUUID(),
        resep_id: resep.id,
        bahan_id: String(b.bahan_id),
        takaran_jumlah: b.takaran_jumlah !== undefined && b.takaran_jumlah !== null ? Number(b.takaran_jumlah) : null,
        takaran_satuan: String(b.takaran_satuan ?? 'g'),
        takaran_gram_ekuivalen:
          b.takaran_gram_ekuivalen !== undefined && b.takaran_gram_ekuivalen !== null
            ? Number(b.takaran_gram_ekuivalen)
            : null,
        catatan_bahan: b.catatan_bahan ? String(b.catatan_bahan) : null,
      }));
    }

    if (!makroLengkap(resep)) {
      resep.status_verifikasi_data = 'PERLU_VERIFIKASI';
      resep.catatan_resep = tambahCatatanMakro(resep.catatan_resep);
    }

    return ok(res, formatResep(resep, true), 'Resep diperbarui');
  };
  router.put('/resep/:id', requireAuth, updateResepHandler);
  router.patch('/resep/:id', requireAuth, updateResepHandler);

  router.delete('/resep/:id', requireAuth, (req: AuthedRequest, res) => {
    if (req.user!.role !== 'admin') {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Hanya admin yang dapat mengelola data referensi.', 403);
    }
    const idx = store.reseps.findIndex((r) => r.id === req.params.id);
    if (idx === -1) return fail(res, 'RESOURCE_NOT_FOUND', 'Resep tidak ditemukan.', 404);
    store.reseps.splice(idx, 1);
    return ok(res, [], 'Resep dihapus');
  });

  router.patch('/admin/resep/:id/status', requireAuth, (req: AuthedRequest, res) => {
    if (req.user!.role !== 'admin') {
      return fail(res, 'FORBIDDEN_RESOURCE', 'Hanya admin yang dapat memverifikasi resep.', 403);
    }
    const resep = store.reseps.find((r) => r.id === req.params.id);
    if (!resep) return fail(res, 'RESOURCE_NOT_FOUND', 'Resep tidak ditemukan.', 404);
    if (resep.status_verifikasi_data !== 'DATA_LENGKAP' || !makroLengkap(resep)) {
      return fail(
        res,
        'VALIDATION_ERROR',
        'Hanya resep DATA_LENGKAP dengan makro lengkap yang dapat diverifikasi.',
        400,
      );
    }
    const namaPemverifikasi = String(req.body?.nama_pemverifikasi ?? '').trim();
    const tanggalVerifikasi = String(req.body?.tanggal_verifikasi ?? '').trim();
    if (!namaPemverifikasi || !tanggalVerifikasi) {
      return fail(res, 'VALIDATION_ERROR', 'Nama pemverifikasi dan tanggal wajib diisi.', 400);
    }
    resep.status_verifikasi_data = 'TERVERIFIKASI';
    resep.nama_pemverifikasi = namaPemverifikasi;
    resep.tanggal_verifikasi = tanggalVerifikasi;
    return ok(res, formatResep(resep, true), 'Resep terverifikasi');
  });

  router.post('/admin/impor-anak', requireAuth, (_req, res) => {
    return res.status(501).json({ error: 'Not yet migrated' });
  });
  router.post('/admin/impor-ukur', requireAuth, (_req, res) => {
    return res.status(501).json({ error: 'Not yet migrated' });
  });

  return router;
}
