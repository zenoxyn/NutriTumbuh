const PECAHAN: Record<string, number> = {
  '½': 0.5,
  '¼': 0.25,
  '¾': 0.75,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '⅛': 0.125,
  '⅜': 0.375,
  '⅝': 0.625,
  '⅞': 0.875,
};

const PELENGKAP = [
  'garam', 'gula', 'air', 'asi', 'merica', 'lada', 'ketumbar', 'jinten',
  'kemiri', 'bunga lawang', 'jahe', 'kunyit', 'laos', 'lengkuas', 'sereh',
  'serai', 'santan', 'daun salam', 'daun jeruk', 'daun pandan', 'daun bawang',
  'daun pisang', 'seledri', 'lokio', 'bawang goreng', 'bawang merah',
  'bawang putih', 'bawang bombay', 'kaldu', 'kecap', 'saus', 'minyak',
  'margarin', 'tepung roti', 'panir', 'rempah', 'vanila',
];

export const TANPA_FUZZY = new Set(['jagung', 'ragi']);

export const ALIAS_RESEP: Record<string, string> = {
  'nasi putih': 'nasi',
  'minyak goreng': 'minyak kelapa',
  'minyak sayur': 'minyak kelapa',
  'minyak': 'minyak kelapa',
  'minyak untuk menumis': 'minyak kelapa',
  'minyak sayur untuk menumis': 'minyak kelapa',
  'beras': 'beras giling, mentah',
  'beras putih': 'beras giling, mentah',
  'gula pasir': 'gula putih',
  'gula': 'gula putih',
  'telur': 'telur ayam ras, segar',
  'telur ayam': 'telur ayam ras, segar',
  'telur puyuh': 'telur burung puyuh, segar',
  'telur puyuh rebus': 'telur burung puyuh, segar',
  'daging ayam': 'ayam, daging, segar',
  'daging ayam cincang': 'ayam, daging, segar',
  'ayam': 'ayam, daging, segar',
  'ayam cincang': 'ayam, daging, segar',
  'ayam fillet': 'ayam, daging, segar',
  'ayam giling': 'ayam, daging, segar',
  'dada ayam': 'ayam, daging, segar',
  'daging dada ayam': 'ayam, daging, segar',
  'fillet dada ayam': 'ayam, daging, segar',
  'filet dada ayam': 'ayam, daging, segar',
  'bayam': 'bayam, segar',
  'daun bayam': 'bayam, segar',
  'kelor': 'daun kelor, segar',
  'daun kelor': 'daun kelor, segar',
  'wortel': 'wortel, segar',
  'wortel parut': 'wortel, segar',
  'wortel cincang kecil': 'wortel, segar',
  'wortel dipotong dadu': 'wortel, segar',
  'wortel dipotong dadu kecil': 'wortel, segar',
  'wortel kecil': 'wortel, segar',
  'wortel potong dadu': 'wortel, segar',
  'tomat': 'tomat merah, segar',
  'buncis': 'buncis, segar',
  'buncis mentah': 'buncis, segar',
  'tahu': 'tahu, mentah',
  'tahu putih': 'tahu, mentah',
  'tahu mentah': 'tahu, mentah',
  'tahu kecil': 'tahu, mentah',
  'tahu potong dadu': 'tahu, mentah',
  'tahu potong kotak': 'tahu, mentah',
  'tahu putih potong dadu kecil': 'tahu, mentah',
  'tempe': 'tempe kedelai murni, mentah',
  'daun bawang': 'daun bawang merah, segar',
  'daun bawang diiris': 'daun bawang merah, segar',
  'daun bawang diiris halus': 'daun bawang merah, segar',
  'daun bawang iris': 'daun bawang merah, segar',
  'bawang daun': 'daun bawang merah, segar',
  'bawang daun diiris': 'daun bawang merah, segar',
  'bawang daun iris': 'daun bawang merah, segar',
  'seledri': 'seledri, segar',
  'seledri diiris': 'seledri, segar',
  'bawang merah': 'bawang merah, segar',
  'bawang merah cincang halus': 'bawang merah, segar',
  'bawang merah haluskan': 'bawang merah, segar',
  'bawang putih': 'bawang putih, segar',
  'bawang putih cincang halus': 'bawang putih, segar',
  'bawang putih haluskan': 'bawang putih, segar',
  'daun salam': 'daun salam, bubuk',
  'salam': 'daun salam, bubuk',
  'kunyit': 'kunyit, segar',
  'jahe': 'jahe, segar',
  'lengkuas': 'boros laja (lengkuas), segar',
  'lengkuas geprek': 'boros laja (lengkuas), segar',
  'laos': 'boros laja (lengkuas), segar',
  'merica': 'merica, kering',
  'merica bubuk': 'merica, kering',
  'lada': 'merica, kering',
  'lada bubuk': 'merica, kering',
  'sereh': 'serai',
  'batang sereh': 'serai',
  'susu': 'susu sapi, segar',
  'susu sapi': 'susu sapi, segar',
  'santan': 'santan (dengan air)',
  'santan cair': 'santan (dengan air)',
  'santan kental': 'santan murni',
  'santan kelapa': 'santan (dengan air)',
  'tepung tapioka': 'tepung singkong/ tapioka',
  'tapioka': 'tepung singkong/ tapioka',
  'tepung maizena': 'maizena, tepung',
  'maizena': 'maizena, tepung',
  'kacang hijau': 'kacang hijau, kering',
  'asi': 'susu ibu - asi',
  'ayam paha tanpa tulang giling': 'ayam, daging, segar',
  'cincang paha fillet': 'ayam, daging, segar',
  'dada fillet ayam dipotong dadu kecil': 'ayam, daging, segar',
  'filet dada ayam di potong kotak': 'ayam, daging, segar',
  'fillet dada ayam diiris tipis': 'ayam, daging, segar',
  'telur kocok': 'telur ayam ras, segar',
  'daun seledri': 'seledri, segar',
  'kentang': 'kentang, segar',
  'kentang dipotong dadu kecil': 'kentang, segar',
  'buah pepaya': 'pepaya, segar',
  'pepaya': 'pepaya, segar',
  'pepaya potong kecil-kecil': 'pepaya, segar',
  'keju parut': 'keju',
  'terigu serbaguna': 'tepung terigu',
  'udang cincang': 'udang, segar',
  'udang kupas': 'udang, segar',
  'singkong': 'ketela pohon/ singkong, segar',
  'jagung pipil': 'jagung kuning pipil, kering, mentah',
  'jagung pipil direbus dan ditumbuk': 'jagung kuning pipil, rebus',
  'cakalang': 'ikan cakalang, segar',
};

export function normalisasiNamaBahan(nama: string): string {
  let s = nama.replace(/\([^)]*\)/g, ' ').toLowerCase();
  s = s.replace(/[^a-z0-9\u00C0-\u00FF\s]/g, ' ');
  s = s.replace(/\s+/g, ' ');
  return s.trim();
}

export function aliasTarget(nama: string): string {
  const normal = normalisasiNamaBahan(nama);
  return ALIAS_RESEP[normal] ?? normal;
}

export function isPelengkap(nama: string): boolean {
  const normal = normalisasiNamaBahan(nama);
  return PELENGKAP.some((kata) => {
    const esc = kata.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${esc}\\b`, 'i').test(normal);
  });
}

function pisahTakaran(teks: string): [string, string] {
  let level = 0;
  for (let i = 0; i < teks.length; i++) {
    const ch = teks[i];
    if (ch === '(') level++;
    else if (ch === ')') level = Math.max(0, level - 1);
    else if (ch === ':' && level === 0) {
      return [teks.slice(0, i), teks.slice(i + 1)];
    }
  }
  return [teks, ''];
}

function parseAngka(teks: string | null): number | null {
  if (!teks) return null;
  const s = teks.trim();
  if (!s) return null;
  let m = /(\d+)\s+(\d+)\s*\/\s*(\d+)/.exec(s);
  if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = /(\d+)\s*\/\s*(\d+)/.exec(s);
  if (m) return Number(m[1]) / Number(m[2]);
  for (const [ch, val] of Object.entries(PECAHAN)) {
    if (s.includes(ch)) return val;
  }
  m = /(\d+[.,]\d+)/.exec(s);
  if (m) return Number(m[1].replace(',', '.'));
  m = /(\d+)/.exec(s);
  if (m) return Number(m[1]);
  return null;
}

function parseSatuan(kuantitas: string): string | null {
  const teks = kuantitas.toLowerCase();
  const aliases: Array<[string, string]> = [
    ['helai', 'lembar'], ['btr', 'butir'], ['lbr', 'lembar'], ['bh', 'buah'],
    ['bks', 'bungkus'], ['btg', 'batang'], ['sm', 'sdm'], ['sd', 'sdm'],
    ['biji', 'butir'], ['ukuran besar', 'buah'],
  ];
  for (const [alias, target] of aliases) {
    const esc = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`\\b${esc}\\b`, 'i').test(teks)) return target;
  }
  const units = [
    'sdm', 'sdt', 'gram', 'kg', 'ml', 'gls', 'gelas', 'butir', 'siung',
    'lembar', 'batang', 'ruas', 'potong', 'ptg', 'buah', 'ikat', 'ekor',
    'bungkus', 'sachet', 'porsi', 'mangkok', 'ons',
  ];
  for (const unit of units) {
    if (new RegExp(`\\b${unit}\\b`, 'i').test(teks)) return unit;
  }
  if (/\b(gr|g)\b/i.test(teks)) return 'g';
  if (/\bcm\b/i.test(teks)) return 'cm';
  return null;
}

function gramEksplisit(kuantitas: string): number | null {
  const m = /\b(\d+(?:[.,]\d+)?)\s*(?:gr|g)\b/i.exec(kuantitas);
  return m ? Number(m[1].replace(',', '.')) : null;
}

function hitungGram(nama: string, jumlah: number, satuan: string | null): number {
  const n = normalisasiNamaBahan(nama);
  const s = satuan ?? 'g';
  let faktor = 1.0;
  switch (s) {
    case 'kg': faktor = 1000.0; break;
    case 'g': case 'gram': case 'ml': faktor = 1.0; break;
    case 'sdm': faktor = 15.0; break;
    case 'sdt': faktor = 5.0; break;
    case 'gls': case 'gelas': case 'mangkok': faktor = 200.0; break;
    case 'ons': case 'ikat': case 'porsi': faktor = 100.0; break;
    case 'bungkus': case 'sachet': faktor = 5.0; break;
    case 'siung': faktor = n.includes('bawang putih') ? 4.0 : 5.0; break;
    case 'butir':
      faktor = n.includes('puyuh') ? 10.0 : (n.includes('telur') || n.includes('ayam') ? 50.0 : 10.0);
      break;
    case 'lembar': faktor = 1.0; break;
    case 'batang': faktor = (n.includes('daun bawang') || n.includes('seledri')) ? 15.0 : 10.0; break;
    case 'ruas': faktor = 5.0; break;
    case 'cm': faktor = 3.0; break;
    case 'potong': case 'ptg':
      faktor = (n.includes('ikan') || n.includes('tuna') || n.includes('gabus')) ? 40.0 : 30.0;
      break;
    case 'buah':
      if (n.includes('pisang') || n.includes('tomat')) faktor = 80.0;
      else if (n.includes('wortel')) faktor = 60.0;
      else if (n.includes('naga')) faktor = 150.0;
      else faktor = 100.0;
      break;
    case 'ekor': faktor = 50.0; break;
    default: faktor = 1.0;
  }
  return Math.round(jumlah * faktor * 100) / 100;
}

export function parseTakaran(baris: string): {
  nama: string;
  jumlah: number | null;
  satuan: string | null;
  gram: number | null;
  teks: string;
} {
  const teks = baris.trim();
  const [nama, kuantitas] = pisahTakaran(teks);
  const utama = kuantitas.replace(/\([^)]*\)/g, ' ').trim();
  let jumlah = parseAngka(utama);
  let satuan = parseSatuan(utama);
  let gram = gramEksplisit(kuantitas);

  if (gram !== null && jumlah === null) {
    jumlah = gram;
    satuan = 'g';
  }
  if (gram === null && jumlah !== null) {
    gram = hitungGram(nama, jumlah, satuan);
  }

  return { nama: nama.trim(), jumlah, satuan, gram, teks };
}

export function takaranCatatanUntuk(
  idResep: string,
  nama: string,
  pelengkap: boolean,
  satuan: string | null,
  gram: number | null,
): string | null {
  const n = normalisasiNamaBahan(nama);
  if (idResep === 'R040' && n.includes('kayu manis')) {
    return 'Takaran tidak tersedia di sumber; perlu verifikasi';
  }
  if (pelengkap && gram === null) {
    return 'Pelengkap tanpa takaran';
  }
  if (!pelengkap && satuan === 'secukupnya' && gram === null) {
    return 'Takaran tidak tersedia di sumber; perlu verifikasi';
  }
  return null;
}

/**
 * Simple RFC 4180 CSV parser supporting quoted multiline fields and escaped quotes.
 */
export function parseCsv(content: string): string[][] {
  const clean = content.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(field);
      field = '';
    } else if (ch === '\r') {
      if (clean[i + 1] === '\n') i++;
      currentRow.push(field);
      rows.push(currentRow);
      currentRow = [];
      field = '';
    } else if (ch === '\n') {
      currentRow.push(field);
      rows.push(currentRow);
      currentRow = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || currentRow.length > 0) {
    currentRow.push(field);
    rows.push(currentRow);
  }
  return rows;
}
