# Hoodtap — Laporan Lantai A

11 Des 2026 (UTC). Ditulis untuk audit Hermes sebelum masuk fitur tahap B.

**Status: Lantai A selesai. Semua tes dan eval gate ketat hijau di kode final (commit `30fbb73`).** Build berhenti di sini. Belum ada push ke GitHub, belum ada deploy ke Netlify, dan fitur tahap B belum dimulai.

## 1. Angka akhir

| Pemeriksaan | Hasil | Catatan |
|---|---|---|
| Unit (Vitest) | **91/91 lulus**, 9 file | evidence 40, request 16, nhtsa 10, generate-core 7, stream 5, garage 6, batcher 4, context 2, prompt-freshness 1 |
| E2E (Playwright, build produksi, Chrome sistem) | **16/16 lulus** | NHTSA selalu di-mock; tes gagal kalau ada request ke `/api/generate` atau host asing |
| Eval gate ketat (R16), run 3 di kode final | **PASS** | angka per ambang ada di tabel §2 |
| Lint lapisan (eslint `no-restricted-imports`) | lulus | sudah dicek bahwa lint benar-benar menolak import yang salah (domain → react/app) |
| Typecheck (`tsc --noEmit`, strict) | lulus | |
| Build (`npm run build`) | lulus | prompt-freshness `--check` OK; JS 453,5 KB (gzip 142,3 KB), CSS 12,5 KB |

## 2. Eval gate (semua jalan tercatat di `eval/runs.jsonl`, program per mobil di `eval/runs/<id>/`)

Pipeline yang diuji sama dengan produk: snapshot → `buildPayload` → handler `/api/generate` yang dipanggil in-process (validasi, template, prompt statis, parameter terkunci) → stream SSE → cek host (`checkStep`/`checkLamp`/`checkCited`/`lookupNumber`) → render di Chrome headless lewat library asli dengan ritme 50 ms. Data yang dipakai: 20 mobil E0, kelas bodi dari `eval/vpic-e0.json`, konkurensi 3.

| Ambang (R16) | Batas | Run 1 (17:40) | Run 2 (17:45) | **Run 3 (17:57, final)** |
|---|---|---|---|---|
| Render | 20/20 | 20/20 | 20/20 | **20/20** |
| Nomor karangan | 0 | 0 | 0 | **0** |
| Cakupan grup recall | ≥95% | **100/107 = 93,5% ✗** | 104/107 = 97,2% | **107/107 = 100%** |
| (b) baru setelah top-up | 100% | 241/241 | 249/249 | **253/253** |
| Argumen bergeser | 0 | 0 | 0 | **0** |
| Bodi cocok label tangan | ≥19/20 | 20/20 | 20/20 | **20/20** |
| Token pertama p95 | ≤10 s | 2,2 s | 6,1 s | **5,7 s** |
| Total p95 | ≤30 s | 19,7 s (maks 43,4 s) | 21,4 s (maks 23,7 s) | **23,7 s (maks 29,2 s)** |
| Hasil | | FAIL | PASS | **PASS** |
| Biaya | | $0,0201 | $0,0191 | $0,0150 |

Angka yang dilaporkan tanpa ambang (run 3): ODI sekeluarga 694/709 = 97,9%; top-up host 20 nomor di 11 langkah; `part` kalah oleh keluarga recall di 1 langkah; finish `stop` 20/20; RecallTag dan Leverage tersembunyi 0.

**Run 1 gagal, dan inilah perbaikannya.** Ada dua penyebab:
1. Langkah recall sudah ditulis model tetapi tidak dimasukkan ke Phase mana pun, jadi tidak pernah tampil. Ini terjadi di Silverado, Outback dan Escape.
2. Dua grup recall yang keluarganya sama ditutup oleh satu langkah saja, misalnya SERVICE BRAKES dan SERVICE BRAKES, HYDRAULIC di Grand Cherokee. Selain itu, Escape kehilangan 2 grup lagi.

Perbaikannya ada di prompt dan template. Host tidak memperbaiki program diam-diam.
- Aturan langkah sekarang berbunyi "tulis langkah recall dulu, satu per grup, termasuk dua grup yang keluarganya sama".
- Ada aturan baru: "setiap InspectionStep wajib ada di children Phase".
- Baris `RECALL GROUPS` di pesan user sekarang mencantumkan nomor kampanye per grup.

Setelah itu eval diulang penuh (run 2). Run 3 dijalankan karena komponen library berubah setelah run 2. Perubahannya hanya tampilan: huruf kalimat, label, dan key state. Hash prompt tetap `2.7f50cf9b`.

Uji asap satu mobil (`--only=2015-honda-cr-v`, $0,0011) juga tercatat. Uji seperti itu tidak pernah dihitung lulus.

## 3. Preset (R13, R17)

Ketiga preset direkam setelah run 2 lulus. Pipeline-nya sama dengan live. Datanya diambil segar dari NHTSA dan vPIC pada 11 Des 17:50 UTC. Ketiganya lolos di take 1, dan semua take tercatat di `presets/takes.jsonl` dengan program di `presets/takes/`.

| Preset | Keluhan | Recall | vPIC | Take | Token pertama / total | Langkah | Top-up | File |
|---|---|---|---|---|---|---|---|---|
| 2012 Ford Focus | 3.805 | 8 | car | 1 | 1,5 s / 15,5 s | 12 | 0 | 281 KB |
| 2015 Honda CR-V | 674 | 3 | mpv | 1 | 1,5 s / 16,8 s | 12 | 2 | 148 KB |
| 2014 Honda Odyssey | 311 | 5 | mpv | 1 | 4,4 s / 18,0 s | 12 | 0 | 103 KB |

Isi file preset:
- Snapshot ringkas: semua ODI beserta keluarganya, 20 keluhan teratas per keluarga ditambah semua ODI di input model, dan semua recall.
- Program, `pipeline`, `recordedAt`, model, dan statistik take.

Saat preset dibuka, ada 0 panggilan model dan 0 panggilan NHTSA. Satu cek recall jalan di latar belakang; kalau gagal, diabaikan. Ini terverifikasi lewat e2e.

## 4. Yang dibangun (T1–T11)

| Tugas | Isi | File utama |
|---|---|---|
| T1 | Addendum E0 (sudah selesai sebelum sesi build) | `e0-report.md` §7 |
| T2 | Scaffold: Vite + React 19, TS strict, Vitest, Playwright (Chrome sistem, 127.0.0.1:5331), lint lapisan | `package.json`, `*.config.ts`, `eslint.config.js` |
| T3 | Keluarga komponen (port E0 apa adanya), snapshot/index, `checkStep` (recall > part > mayoritas; top-up ke min(3, total keluarga)), tabel lampu 12 entri, `checkCited`, regex kecepatan (golden F1 0,911), payload berkelompok | `src/domain/{families,evidence}.ts` |
| T4 | Skema request ketat (zod `strictObject`, batas R8, `share`, `component`, `vehicleType`), template user, golden | `src/domain/request.ts` |
| T5 | Fetch NHTSA (timeout 25 s, 400 + hasil kosong = 0 keluhan), picker products, kelas vPIC (exact lalu prefix), cek recall baru | `src/domain/nhtsa.ts` |
| T6 | Library v2: siluet termal untuk 6 bodi, ScanSummary/HotZone/RecallTag/ComplaintList/InspectionStep/DashLamp/SpeedScrub/SymptomBand/Leverage/OfferMeter/WalkAwayRule/WalkAwayStamp. Semua angka dibaca dari indeks host. Prompt statis dibangun saat build | `src/ui/library/*`, `scripts/build-prompt.ts`, `src/generated/system-prompt.ts` |
| T7 | Inti `/api/generate`: 405/400/413, model belum dikonfigurasi → 503, penghitung Blobs gagal atau >2 s → 503 tanpa memanggil model (R23), di atas `DAILY_CAP` → 429, parameter terkunci, SSE diteruskan, error tidak membocorkan key/URL. Wrapper Edge dengan `rateLimit` 3/60 s | `netlify/shared/generate-core.ts`, `netlify/edge-functions/generate.ts` |
| T8 | App: daftar preset, replay ritme live (potongan 48 karakter / 8 ms, batch 50 ms), kartu error dengan "Try again", meter panggilan model (0), "NHTSA data as of", badge recall baru, retry 1× saat render error | `src/app/App.tsx`, `src/app/batcher.ts` |
| T9 | Garage: localStorage, maks 10, mobil ke-11 → kartu "hapus satu dulu", QuotaExceeded → "Garage full", label kandidat ("#2"), `PIPELINE_VERSION` beda → tanda centang dihapus + catatan | `src/app/garage.ts` |
| T10 | Eval gate, perekam preset, harness render (khusus dev, port 5332), audit program bersama | `scripts/{eval,record-presets}.ts`, `scripts/lib/*`, `harness.html` |
| T11 | E2E: 16 alur Lantai A (§1) | `e2e/app.spec.ts` |

## 5. Keputusan selama build yang perlu diaudit

1. **Perbaikan setelah run 1 gagal** (§2): aturan prompt dan baris `RECALL GROUPS` diubah. Diff prompt terhadap probe E0 v2 hanya menyentuh SymptomBand/WalkAwayRule (R11), aturan bodi (R10), dan dua aturan cakupan ini. Tes `evidence.test.ts` memastikan, untuk 20 mobil, isi pesan user sama baris-per-baris dengan input probe v2, kecuali baris CAR dan RECALL GROUPS.
2. **`part` tetap string bebas**, persis signature probe v2 (R4: "persis seperti probe v2"). Pemeriksaan keluarga dilakukan di host lewat `knownFamily`, jadi tidak perlu enum yang disinkronkan manual.
3. **Tampilan host-truth**:
   - ScanSummary mengabaikan angka model.
   - Jumlah dan panas HotZone diambil dari keluarga di `@Set($zone, …)`. Kalau keluarganya tidak dikenali, jumlah tidak ditampilkan.
   - RecallTag dan Leverage disembunyikan kalau nomornya tidak nyata.
   - Isi ComplaintList dibaca ulang dari indeks lewat ODI.
   - Langkah tanpa keluarga ditampilkan sebagai penanda redup "Hidden: no matching NHTSA evidence".
   - Laporan tambahan dari top-up diberi label "added by Hoodtap".
4. **Narasi NHTSA yang ALL CAPS ditampilkan dalam huruf kalimat.** Kata-katanya sama dan akronim seperti ABS atau VIN dibiarkan. Ini murni soal keterbacaan, dan ada tesnya.
5. **Bug yang ketemu lewat e2e lalu diperbaiki.** React memakai ulang instance komponen berdasarkan posisi, sehingga daftar bukti yang terbuka di Walk around ikut terbuka di Cabin. Perbaikannya: state diberi key per langkah, kampanye, dan keluarga. Tes regresinya sudah dibuktikan gagal kalau perbaikan dicabut.
6. **Penghitung harian Blobs tidak atomik.** Kalau ada race, beberapa panggilan bisa lolos melewati batas. Ini dibatasi oleh rate limit per IP. Tujuannya menjaga anggaran, bukan menghitung tagihan.
7. **Import Edge memakai ekstensi `.ts`** supaya cocok dengan Deno. Ada dua hal yang baru terbukti saat deploy (T12): `zod` diimpor dari npm di Edge, dan bentuk `config.rateLimit`.
8. **Latensi eval diukur dengan konkurensi 3.**
9. **`PIPELINE_VERSION`** = `2.` + 8 karakter hash prompt (`2.7f50cf9b`). Preset dan entri garage menyimpan nilai ini.

## 6. Temuan informasional (tidak di-gate, run 3)

- Stamp WALK AWAY terpicu 18/20 setelah semua langkah high-risk diberi Fail. Ekspresi pemicunya ditulis model, dan di 2 mobil ekspresi itu tidak mencakup semua langkah high-risk. Kandidat untuk tahap B: host menghitung pemicu dari severity.
- Tap zona kedua mengubah daftar keluhan di 19/20 mobil.
- Model Tesla Model 3 menulis 18 langkah, padahal aturannya 8–14. Semuanya tetap lolos aturan bukti.
- DashLamp: 8 dari 107 lampu disembunyikan karena tidak ada ODI yang cocok dengan tabel lampu. 36 ODI lampu dibuang karena beda keluarga.
- SymptomBand: 0 dari 111 disembunyikan, 5 ODI dibuang. WalkAwayRule: 84 dari 85 berlabel bukti.
- Ram 1500 token pertamanya 14,8 s. Ini satu mobil saja, p95 tetap 5,7 s.

## 7. Belum dikerjakan (di luar Lantai A)

- **T12** deploy smoke: butuh OK. Termasuk verifikasi batas Edge, Blobs, `rateLimit`, dan import npm di Edge.
- **T13** cek di HP nyata: butuh deploy.
- **T14** README: termasuk pengungkapan aturan (b) yang diamandemen dan angka dari jalan eval lulus terakhir.
- **Tahap B**:
  - Input mobil custom lewat Edge streaming (picker + UI live; kodenya sudah ada di `nhtsa.ts`, `stream.ts`, `generate-core`, tapi belum disambung ke UI).
  - Surgical edit (R12).
  - Polish ghost drive (SpeedScrub/DashLamp/SymptomBand).
  - Polish router 5 fase dan WalkAwayStamp.
  - Compare.
- Endpoint Edge sudah ada beserta unit test-nya, tapi belum di-deploy dan belum dipanggil dari UI. Meter panggilan model akan tetap 0 sampai tahap B.

## 8. Aturan keras yang dipatuhi

- `~/.config/hoodtap/deepseek.env` tidak pernah dibaca, dicetak, di-stat, atau di-commit. Key hanya dimuat lewat `set -a; . ~/.config/hoodtap/deepseek.env >/dev/null 2>&1; set +a`. Setiap commit discan dulu (pola `sk-`, `DEEPSEEK_API_KEY=`, `Bearer`, private key): bersih. `.gitignore` menutup `*.env`, `.env*`, `deepseek.env`, `*.pem`, `*.key` dan lainnya sejak commit pertama.
- Tidak ada push dan tidak ada deploy.
- Port yang dipakai cuma 5331 (preview/e2e) dan 5332 (harness eval). ~/rillbuf, ~/stocksmaxxing, port 4199 dan 20128 tidak disentuh. Preview server yang gue jalankan sendiri sudah dimatikan.
- `e0/` tidak berubah: `git status e0` bersih, dan `gen/INPUTS.sha256`, `PREREGISTRATION.sha256`, `speed/FROZEN.sha256` semuanya OK.
- Total biaya model sesi build: ±$0,057. Rinciannya: uji asap $0,0011, eval $0,0201 + $0,0191 + $0,0150, dan tiga take preset $0,0021.

## 9. Reproduksi

```bash
cd ~/hoodtap
npm ci
npx vitest run                 # 91 unit
npx playwright test            # 16 e2e (build + preview di 127.0.0.1:5331)
npx eslint . && npx tsc --noEmit -p tsconfig.json && npm run build
set -a; . ~/.config/hoodtap/deepseek.env >/dev/null 2>&1; set +a
npm run eval                   # gate 20 mobil, ±$0,02, ±3 menit; log ke eval/runs.jsonl
npm run presets                # menolak jalan kalau eval terakhir tidak lulus di pipeline ini
```

## 10. Commit (lokal, branch `main`, belum di-push)

```
30fbb73 Record eval run 3 on the final floor A code: PASS
a32a0ee Record eval runs and the three presets
307447e Add floor A e2e suite (Playwright, production build, NHTSA mocked)
f2ebe8e Polish the library display and key local UI state by identity
c7468db Scaffold Hoodtap floor A: evidence domain, library v2, generate core, app, eval tooling
e016709 Add E0 evidence, E0 report with 11 Dec addendum, and TODOS
```
