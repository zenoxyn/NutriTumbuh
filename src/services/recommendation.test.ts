import test from 'node:test';
import assert from 'node:assert/strict';
import { seedStore, store } from '../store.ts';
import { rekomendasikanMenu } from './recommendation.ts';

seedStore();

test('all 93 seeded recipes start with TERVERIFIKASI status and verifier metadata', () => {
  const verified = store.reseps.filter((r) => r.status_verifikasi_data === 'TERVERIFIKASI');
  const other = store.reseps.filter((r) => r.status_verifikasi_data !== 'TERVERIFIKASI');

  assert.equal(store.reseps.length, 93);
  assert.equal(verified.length, 93);
  assert.equal(other.length, 0);
  for (const r of verified) {
    assert.ok(r.nama_pemverifikasi, `Expected verifier name on ${r.nama_resep}`);
    assert.ok(r.tanggal_verifikasi, `Expected verification date on ${r.nama_resep}`);
  }
});

test('rekomendasikanMenu returns verified recipes even when NUTRITION_DEMO_ALLOW_DATA_LENGKAP=false', () => {
  const prevFlag = process.env.NUTRITION_DEMO_ALLOW_DATA_LENGKAP;
  process.env.NUTRITION_DEMO_ALLOW_DATA_LENGKAP = 'false';
  try {
    const anak = store.anaks[0];
    assert.ok(anak, 'Expected demo child');

    const tempe = store.bahans.find(
      (b) => b.nama_bahan.toLowerCase() === 'tempe kedelai murni, mentah',
    );
    assert.ok(tempe, 'Expected tempe bahan in TKPI seed');

    const result = rekomendasikanMenu(anak, [tempe.id], 5);
    assert.ok(Number(result.jumlah_rekomendasi) > 0);
    assert.equal(result.saran, null);
    assert.equal(result.mode_demo, undefined);

    const menu = result.menu as Array<Record<string, unknown>>;
    assert.ok(menu.length > 0);
    for (const item of menu) {
      assert.equal(item.status_verifikasi_data, 'TERVERIFIKASI');
      assert.equal(item.label_data, 'TERVERIFIKASI');
    }
  } finally {
    if (prevFlag === undefined) delete process.env.NUTRITION_DEMO_ALLOW_DATA_LENGKAP;
    else process.env.NUTRITION_DEMO_ALLOW_DATA_LENGKAP = prevFlag;
  }
});
