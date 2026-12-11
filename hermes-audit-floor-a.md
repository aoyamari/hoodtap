# Audit Floor A — Hoodtap

**Verdict: LANJUT — tapi perbaiki 2 bug sebelum T12 deploy smoke.**

11 Des 2026. Audit berbasis kode langsung: 33 file sumber, 91 unit test, 16 e2e, eval/runs.jsonl, 3 preset, dan semua komponen library. Mode read-only; tidak ada file yang diubah.

---

## Ringkasan temuan (dari paling fatal)

| # | Severity | Temuan | File | Dampak |
|---|----------|--------|------|--------|
| F1 | **CRITICAL** | Render-check WalkAwayStamp hanya tes fase `outside`, bukan `inside` — metric `walkAwayTriggers: 18/20` undercount, dan bug model-expression tidak ketahuan gate | `scripts/lib/render-check.ts:77` | Juri bisa lihat stamp gagal trigger padahal semua high-risk di-Fail |
| F2 | **HIGH** | Tidak ada enforcement step count (prompt bilang 8–14, Tesla tulis 18 langkah, tetap PASS) | `scripts/lib/audit.ts:99-109` vs `src/ui/library/index.tsx:97` | Inkosistensi antar mobil, scroll panjang, bisa bikin judge bingung |
| F3 | **MEDIUM** | WalkAwayStamp `triggered` ditulis model tanpa validasi host — model bisa lupa satu langkah high-risk dan stamp mati | `src/ui/library/deal.tsx:101-112` | Sama dengan F1, tapi akar masalahnya di arsitektur komponen |
| F4 | **LOW** | Daily counter Blobs tidak atomik (read-then-write) | `netlify/edge-functions/generate.ts:12-14` | Beberapa panggilan bisa lolos cap; diakui di laporan §5.6 |
| F5 | **LOW** | Edge import `.ts` dan npm (`zod`) belum smoke-test di production | `netlify/edge-functions/generate.ts:2-3` | Bisa gagal deploy T12 kalau Deno resolver berbeda |
| F6 | **INFO** | Tesla 18 langkah: prompt diabaikan tanpa enforcement, tampil beda jauh dari mobil lain | `eval/runs/.../2018-tesla-model-3.oui` | Polish issue; bukan gate failure |

---

## 1. WalkAwayStamp: render-check undercount + model expression fragile (F1 + F3)

### Bukti

**Render-check hanya mengklik Fail di fase `outside`** (`scripts/lib/render-check.ts:76-84`):

```typescript
// fail every high-risk step on the walk-around, then look at the stamp
await page.locator('[data-phase="outside"]').first().click().catch(() => {});
const fails = page.locator('.sev-high [data-v="fail"]');
const nFail = await fails.count();
for (let i = 0; i < nFail; i++) await fails.nth(i).click();
await page.locator('[data-phase="deal"]').first().click().catch(() => {});
```

Tidak ada kunjungan ke fase `inside`. Bandingkan dengan e2e yang benar (`e2e/app.spec.ts:122-128`):
```typescript
for (const phase of ["outside", "inside"]) {
    await page.click(`[data-phase="${phase}"]`);
    const fails = page.locator(".sev-high [data-v=fail]");
    for (let i = 0; i < (await fails.count()); i++) await fails.nth(i).click();
}
```

**Akibat**: Kalau model menulis ekspresi `triggered` yang mereferensi variabel dari fase `inside` (contoh: `$s18` di Tesla), render-check tidak akan mengklik Fail di langkah itu dan `walkTriggeredAfterFail` jadi `false`.

**Ekspresi Tesla** (`2018-tesla-model-3.oui:127`):
```
dealStamp = WalkAwayStamp($s1 == "fail" || $s2 == "fail" || $s3 == "fail" || $s5 == "fail" || $s8 == "fail" || $s13 == "fail" || $s18 == "fail", ...)
```
`s18` ada di fase `inside` (baris 97: `s18 = InspectionStep(...)` di `insidePhase`). Render-check tidak pernah menyentuh `$s18`.

**Masalah kedua**: `triggered` adalah boolean yang ditulis model (`deal.tsx:104`: `triggered: z.boolean()`). Tidak ada validasi host bahwa ekspresi mencakup SEMUA langkah high-risk. Di laporan §6 diakui: "di 2 mobil ekspresi itu tidak mencakup semua langkah high-risk." Tapi akar masalahnya adalah render-check sendiri tidak menginspeksi seluruh program.

### Risiko demo

Juri membuka mobil, mengklik Fail di semua langkah high-risk (outside + inside), lalu pindah ke Deal. Stamp WALK AWAY tidak muncul. Juri menyimpulkan fitur broken. Ini **first-impression failure** yang fatal.

### Perbaikan minimal

1. **Render-check**: iterasi `["outside", "inside"]` seperti e2e (`render-check.ts:77`)
2. **Host validation di audit**: `carPasses()` bisa cek bahwa `triggered` expression mengandung referensi ke semua variabel `$sN` yang memiliki `severity: "high"`. Atau, lebih simpel: tambah assertion di render-check bahwa setelah klik SEMUA `.sev-high [data-v=fail]` di outside+inside, stamp harus triggered (kalau `nFail > 0`). Gagal = render FAIL.

---

## 2. Step count tidak di-enforce (F2)

### Bukti

**Prompt** (`src/ui/library/index.tsx:97`):
```
"outside and inside phases: 8 to 14 InspectionSteps in total."
```

**Audit gate** (`scripts/lib/audit.ts:99-109`):
```typescript
export function carPasses(a: Audit): { ok: boolean; why: string[] } {
  const why: string[] = [];
  if (a.parseErrors.length) why.push(...);
  if (a.invented.length) why.push(...);
  const missing = a.recallGroups.filter((g) => !a.coveredGroups.includes(g));
  if (missing.length) why.push(...);
  const bad = a.steps.filter((s) => !s.ok);
  if (bad.length) why.push(...);
  if (a.steps.some((s) => s.shifted)) why.push("argument shift");
  if (a.steps.length === 0) why.push("no inspection steps");
  return { ok: why.length === 0, why };
}
```

Tidak ada `if (a.steps.length > 14)` atau `if (a.steps.length < 8)`. Tesla menulis 18 langkah, tetap PASS.

**Data run 3** (`eval/runs/2026-12-11T17-57-25-818Z/_run.json:417`):
```json
{"slug": "2018-tesla-model-3", "steps": 18, "topUps": 0}
```

### Risiko demo

- Scroll panjang di mobile (18 langkah vs 12 langkah di mobil lain)
- Inkonsistensi antar mobil — judge melihat satu mobil punya 18 langkah, yang lain 12, bertanya "kenapa?"
- Tanpa enforcement, model bisa menulis 20+ langkah di mobil dengan banyak recall group

### Perbaikan

Tambah `if (a.steps.length > 14) why.push("too many steps")` di `carPasses()` — tapi harus hati-hati karena recall step harus 1:1 dengan recall group, dan beberapa mobil punya >14 recall group. Alternatif: enforcement hanya di prompt, dan render-check menambahkan assertion `maxSteps <= 14` plus catatan di laporan.

---

## 3. Keamanan & Integritas (klaim laporan diverifikasi)

### 3a. Nomor ODI karangan

**Klaim**: 0 nomor karangan lolos ke layar.

**Verifikasi**: ✓ BENAR.

- `checkStep()` (`evidence.ts:241-277`): semua ODI dicek lewat `ix.famOf.has(o)`. Yang tidak ada masuk ke `notFound`, TIDAK masuk ke `shown`.
- `RecallTag` (`scan.tsx:140-143`): `lookupNumber(ix, props.campaign)` — kalau bukan kampanye nyata, return `null`, komponen return `null` (tidak dirender).
- `Leverage` (`deal.tsx:24`): `sourceText(ix, props.source)` — kalau bukan recall/ODI nyata, return `null`, komponen tidak dirender.
- `DashLamp` / `SymptomBand` / `WalkAwayRule`: sama, `checkLamp`/`checkCited` memfilter ODI nyata.

Unit test `evidence.test.ts` membuktikan ini di 10 kasus (baris 41-103).

### 3b. Top-up host

**Klaim**: Top-up tidak menyembunyikan bug model, diberi label transparan.

**Verifikasi**: ✓ BENAR.

- `checkStep()` (`evidence.ts:267-273`): top-up hanya menambah ODI dari keluarga yang sama, maksimal `min(3, familyTotal)`, ditandai `addedByHost: true`.
- UI (`walk.tsx:24`): label "added by Hoodtap" dengan tooltip: "The model cited fewer than 3 matching reports, so Hoodtap added the next best ones from the same part".

### 3c. Preset 3 mobil = 0 panggilan model

**Verifikasi**: ✓ BENAR.

- `App.tsx:123`: `fetch(\`/presets/${meta.slug}.json\`)` — file JSON statis dari `public/presets/`.
- `e2e/app.spec.ts:45`: `expect(net.model).toEqual([])` — semua panggilan ke `/api/generate` di-intercept dan di-abort; test memverifikasi 0 panggilan.
- Background recall check (`App.tsx:143-148`) hanya hit `api.nhtsa.gov`, bukan `/api/generate`.

### 3d. Netlify Edge /api/generate

**Verifikasi**: ✓ AMAN, dengan catatan.

- Validasi input ketat: `parsePayload()` pakai zod `strictObject` — field tidak dikenal → 400 (`request.test.ts:22-34`).
- Method check: hanya POST → 405, lainnya → 405.
- Size check: Content-Length > 96KB → 413 SEBELUM baca body.
- Daily cap: `incrementDaily` dipanggil SEBELUM model (`generate-core.ts:47`). Cap terlampaui → 429. Gagal baca counter → 503.
- Tidak bocorkan secret: error messages tidak mengandung key/URL (`generate-core.test.ts:81-94`).
- Rate limit: 3/60s/IP (`generate.ts:21`).
- **Catatan**: Counter tidak atomik (`generate.ts:12-14`), diakui di laporan §5.6.

---

## 4. UX & OpenUI — Apakah "Burn The Chat"?

**Verifikasi**: ✓ Ya, ini bukan chat berkedok form.

- Struktur: 5 fase layar penuh (Scan → Walk around → Cabin & engine → Test drive → Deal), bukan bubbles/messages.
- Input: semua lewat komponen OpenUI (HotZone tap, InspectionStep verdict, SpeedScrub drag, OfferMeter input angka). Tidak ada text input bebas.
- Model tidak pernah menulis dollar amount: `OfferMeter` hanya menghitung dari angka buyer (`deal.tsx:55-60`), dan ada teks "Hoodtap never suggests dollar amounts."
- ScanSummary selalu membaca dari host index (`scan.tsx:18-21`), bukan dari argumen model.
- RecallTag hanya render kalau kampanye nyata (`scan.tsx:141-142`).

**Kelemahan UX terbesar untuk judging sekarang**:

1. **Hanya 3 mobil preset** — tidak ada custom car, tidak ada compare. Stage B belum dimulai.
2. **WalkAwayStamp bisa mati** (F1/F3) — juri klik Fail di mana-mana, stamp tidak muncul.
3. **Inkonsistensi step count** — Tesla 18 langkah vs mobil lain 12 langkah, tidak ada penjelasan kenapa.

---

## 5. Celah state/rendering

- **Evidence list carry-over**: ✓ Sudah diperbaiki (`walk.tsx:77` — key by step name), ada e2e regression test (`e2e/app.spec.ts:111-119`).
- **Render error retry**: ✓ 1× retry (`App.tsx:151-159`), lalu kartu error.
- **Garage state**: ✓ localStorage, cap 10, QuotaExceeded → "Garage full", pipeline version mismatch → cleared marks (`App.tsx:110-112`).
- **Stream replay**: ✓ Batcher 50ms, replay chunk 48 char / 8ms (`batcher.ts:27`).

Tidak ada celah state/rendering yang tersisa di Floor A.

---

## 6. Checklist sebelum T12 (deploy smoke)

| Item | Status | Catatan |
|------|--------|---------|
| Perbaiki render-check WalkAway (F1) | **WAJIB** | 1 baris: iterasi outside+inside seperti e2e |
| Tambah enforcement step count (F2) | **SARAN** | Bisa soft (render warning) dulu, jangan hard gate sebelum uji di lebih banyak mobil |
| Smoke test Edge import `.ts` + npm (F5) | **WAJIB** | Tanpa ini, T12 bisa gagal total. Tes dengan `netlify dev` sebelum push. |
| Atomic counter (F4) | **NANTI** | Tidak blocking; rate limit 3/60s/IP sudah membatasi dampak |
| Test Tesla 18-step di HP nyata (T13) | **NANTI** | Pastikan scroll 18 step tidak merusak layout di 390×844 |

---

## 7. Verdict

**LANJUT ke T12**, dengan syarat:

1. **Sebelum deploy**: perbaiki `render-check.ts:77` — tambah iterasi fase `inside` untuk klik Fail. Ini 1 baris perubahan dan mencegah bug WalkAwayStamp lolos gate.
2. **Saat deploy smoke**: verifikasi Edge import npm berfungsi (`zod` dari npm, import `.ts` extension). Kalau gagal, rollback dan cari workaround Deno compatibility.
3. **Setelah deploy**: re-run eval gate dengan render-check yang sudah diperbaiki; pastikan `walkAwayTriggers` tetap ≥18/20 (idealnya 20/20).

F2 (step count), F4 (atomic counter), dan F6 (Tesla polish) bisa dicatat untuk Tahap B — tidak blocking T12.