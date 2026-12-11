# Hoodtap: laporan Gate E0

Dijalankan 11 Des 2026, kira-kira 12:13–12:50 UTC (19:13–19:50 WIB). Garis kill: Min 13 Des 2026 21:00 WIB.
Kriteria dan daftar 20 model-year dicatat dulu di `e0/PREREGISTRATION.md` (SHA-256 `b79c7fd6…c8ecec`, dikunci 12:13:39 UTC), baru setelah itu data NHTSA diambil.

## Putusan

| Kriteria | Target | Hasil | Status |
|---|---|---|---|
| (a) Cakupan recall | ≥ 80% | **99,1%** (106 dari 107 kelompok; rata-rata per mobil 99,4%) | **PASS** |
| (b) Rujukan ODI | 100% langkah menyebut ≥3 ODI nyata | **98,7%** (234 dari 237 langkah); 0 nomor karangan | **FAIL** |
| (c) Ekstraksi kecepatan | F1 model ≥ F1 regex | model **0,986** vs regex **0,911** | **PASS** (pelabel tunggal) |
| (d) Render tanpa error | ≥ 90% | **100%** (20 dari 20, percobaan pertama) | **PASS** |

**Menurut aturan yang dicatat duluan, hasilnya KILL, pindah ke Black Box,** karena (b) gagal.

Ketiga langkah yang gagal ada di satu mobil, 2017 Chevrolet Bolt EV. Di semua mobil nggak ada satu pun nomor karangan: 0 dari 740 nomor ODI di langkah cek, dan 0 dari 1.287 nomor lain di lampu, pita gejala, poin negosiasi, aturan walk-away, dan tag recall. Detailnya ada di §2.

Sesuai instruksi lu, gue berhenti di sini. `/plan-eng-review` **belum dijalankan**. Keputusannya ada di lu (§1).

## 1. Yang perlu lu putuskan

**Kenapa (b) gagal.** Bolt EV punya 48 keluhan, dan 43 di antaranya soal setir. Recall kebakaran baterai (21V560000) dan recall pretensioner (22V930000) masing-masing cuma punya 0–2 keluhan pemilik yang terkait. Model mengutip 1 nomor yang memang terkait, bukannya menambal dengan keluhan setir supaya genap 3. Langkah ketiga (lampu blind-spot) mengutip 2 ODI nyata.

Jadi yang gagal adalah ambang "≥3 per langkah". Fabrikasi nggak terjadi, dan fabrikasi itulah yang sebenarnya mau ditangkap garis kill ini.

**Dua pilihan:**

- **A. Ikuti aturan, pindah ke Black Box.** Ini konsisten dengan pra-registrasi. Ongkosnya: mulai dari nol dengan sisa ±7,5 hari, dan Black Box belum punya E0 sama sekali.
- **B. Lanjut Hoodtap dengan deviasi yang ditulis terang-terangan.** Kriteria (b) diubah *setelah* hasil keluar menjadi: "≥3 ODI nyata, atau semua keluhan terkait kalau jumlahnya kurang dari 3, dan 0 nomor karangan". Perubahan ini dicatat di README sebagai deviasi post-hoc, dan layar menampilkan jumlah bukti apa adanya (misalnya "1 laporan pemilik").

**Rekomendasi gue: B,** dengan syarat deviasinya ditulis jujur. Ambang 3 itu gue yang pasang, dan buat mobil yang datanya tipis ambang itu justru menghukum perilaku yang benar. Tapi ini memang memindahkan tiang gawang setelah bola masuk, jadi lu yang memutuskan, bukan gue.

**Risiko yang lebih serius dari (b),** dan perlu dibereskan apa pun pilihannya:

1. **Kecocokan komponen.** Ini metrik sekunder (b). Di langkah yang berakar recall, cuma 97 dari 127 (76%) yang semua ODI-nya sekeluarga komponen dengan recall-nya. Di langkah lain, 75 dari 110 (68%) punya kelompok komponen yang sama di semua kutipannya. Sebagian beda keluarga itu wajar. Contohnya recall 26V011000 (pemanas blok mesin) dikategorikan NHTSA sebagai EQUIPMENT, padahal keluhan yang relevan tercatat sebagai ENGINE. Tapi ada 11 dari 123 langkah recall yang **nggak punya satu pun** kutipan sekeluarga. Angka ini belum direview manual. Validator di host perlu mengecek keluarga komponen, bukan cuma memastikan nomornya ada.
2. **Latensi.** Token pertama keluar di detik ke-46 (median) dan selesai di detik ke-60. 19 dari 20 generate baru mengeluarkan token pertama setelah 30 detik, dan 9 dari 20 selesai setelah 60 detik. Penyebabnya reasoning: median 8.024 token reasoning dibanding 3.502 token jawaban. Preset aman karena pakai rekaman. Tapi input custom live lewat Netlify kemungkinan besar terputus, kecuali reasoning dikecilkan (endpoint ini menerima `reasoning_effort`, kualitasnya belum diuji), atau koneksinya dijaga dengan byte keep-alive.

## 2. Detail per kriteria

### Per mobil

| # | Model-year | Keluhan | Recall | (a) kelompok tercakup | (b) langkah ≥3 ODI nyata | (d) render | Generate total | Token pertama |
|---|---|---|---|---|---|---|---|---|
| 1 | 2011 Hyundai Sonata | 3.384 | 14 | 8/8 | 12/12 | lolos | 51 dtk | 37 dtk |
| 2 | 2012 Chevrolet Equinox | 685 | 3 | 3/3 | 12/12 | lolos | 39 dtk | 25 dtk |
| 3 | 2012 Ford Focus | 3.805 | 8 | 5/5 | 12/12 | lolos | 72 dtk | 57 dtk |
| 4 | 2013 Dodge Grand Caravan | 471 | 4 | 3/3 | 13/13 | lolos | 69 dtk | 59 dtk |
| 5 | 2013 Ford Escape | 2.759 | 18 | 11/11 | 14/14 | lolos | 62 dtk | 42 dtk |
| 6 | 2013 Kia Sorento (cadangan R1) | 989 | 5 | 5/5 | 12/12 | lolos | 85 dtk | 73 dtk |
| 7 | 2013 Nissan Leaf | 81 | 5 | 4/4 | 12/12 | lolos | 60 dtk | 47 dtk |
| 8 | 2014 Honda Odyssey | 311 | 5 | 3/3 | 12/12 | lolos | 65 dtk | 49 dtk |
| 9 | 2014 Jeep Grand Cherokee | 2.395 | 19 | 11/11 | 12/12 | lolos | 79 dtk | 62 dtk |
| 10 | 2014 Ram 1500 | 1.793 | 17 | 9/9 | 13/13 | lolos | 79 dtk | 64 dtk |
| 11 | 2014 Toyota Camry | 17 | 3 | 3/3 | 10/10 | lolos | 51 dtk | 40 dtk |
| 12 | 2014 Volkswagen Jetta | 389 | 5 | 5/5 | 13/13 | lolos | 58 dtk | 45 dtk |
| 13 | 2015 Chevrolet Silverado 1500 | 1.195 | 11 | 4/4 | 12/12 | lolos | 52 dtk | 38 dtk |
| 14 | 2015 Honda CR-V | 674 | 3 | 3/3 | 10/10 | lolos | 56 dtk | 45 dtk |
| 15 | 2015 Subaru Outback | 511 | 5 | 5/5 | 12/12 | lolos | 57 dtk | 43 dtk |
| 16 | 2015 Toyota RAV4 | 307 | 4 | 4/4 | 10/10 | lolos | 62 dtk | 48 dtk |
| 17 | 2016 Honda Civic | 1.086 | 5 | 5/5 | 13/13 | lolos | 48 dtk | 34 dtk |
| 18 | 2016 Mazda CX-5 | 513 | 5 | 5/5 | 11/11 | lolos | 59 dtk | 48 dtk |
| 19 | 2017 Chevrolet Bolt EV | 48 | 4 | 2/2 | **7/10** | lolos | 88 dtk | 77 dtk |
| 20 | 2018 Tesla Model 3 | 1.050 | 19 | **8/9** | 12/12 | lolos | 50 dtk | 33 dtk |

### (a) Cakupan recall: PASS
- **Hasil:** 106 dari 107 kelompok komponen recall punya ≥1 langkah cek yang menyebut nomor kampanye nyata dari kelompok itu. Satu-satunya yang terlewat: BACK OVER PREVENTION di Tesla Model 3.
- **Baseline checklist generik iSeeCars** (12 item fisik, dicocokkan lewat kata kunci, sengaja longgar; daftarnya di `e0/scripts/baseline.mjs`):
  - topik 59 dari 107 kelompok (55,1%) disinggung
  - 0 kelompok yang nomor recall-nya disebut
  - yang sama sekali nggak disinggung: AIR BAGS (8×), rem (8×), STEERING (6×), EXTERIOR LIGHTING (6×), EQUIPMENT (6×), SUSPENSION (4×), dan beberapa lain
- **Data tipis tetap aman:** Camry (17 keluhan) dan Leaf (81) tercakup penuh.

### (b) Rujukan ODI: FAIL
- **Ambang ≥3 ODI:** 234 dari 237 langkah memenuhi. Tiga langkah yang gagal, semuanya di Bolt EV:

  | Langkah | Isi | Recall | ODI yang dikutip |
  |---|---|---|---|
  | s4 | bukti recall kebakaran baterai | 21V560000 | 1 (11780286) |
  | s5 | trim pilar B / pretensioner | 22V930000 | 1 (11773587) |
  | s6 | lampu blind-spot dan rem mendadak | tanpa recall | 2 (11485170, 11466631) |

- **Nomor karangan: 0.** Rinciannya: 0 dari 740 nomor ODI di langkah cek, 0 nomor recall karangan di langkah cek, dan 0 dari 1.287 nomor di komponen lain.
- **Kecocokan komponen** (metrik sekunder; definisinya di `e0/scripts/families.mjs`, yang di-hash sebelum generate):
  - langkah recall: 97/127
  - langkah non-recall: 75/110
  - bacaan dan contohnya ada di §1
- **Skrip penilai diuji pakai program yang sengaja dirusak** (salinan Camry):
  - satu ODI karangan → 9/10 langkah lolos
  - nomor recall dihapus → cakupan 0/3
  - daftar ODI dipotong jadi 1 → 0/10 langkah lolos

  Ketiganya tertangkap.

### (c) Ekstraksi kecepatan: PASS, dengan catatan
- **Sampel:** 50 narasi dengan seed 20261211.
  - 35 dari strata angka+mph (dari 3.452 keluhan)
  - 15 dari strata kata tanpa angka (dari 2.256 keluhan)
  - total kolam: 22.463 keluhan unik dari 20 model-year
- **Hasil:**

  | | Presisi | Recall | F1 | Himpunan persis benar |
  |---|---|---|---|---|
  | Regex | 0,837 | 1,000 | 0,911 | 45/50 |
  | Model | 1,000 | 0,972 | 0,986 | 49/50 |

- **Kesalahan regex (7 positif palsu):**
  - batas kecepatan jalan: n27, n28
  - kecepatan kendaraan lain: n21
  - kalimat hipotetis "would have been": n30
  - kecepatan lalu lintas yang cuma latar: n31
- **Kesalahan model (1):** di n14 ("AT 70 MPH [SPEED LIMIT]") model menganggap 70 sebagai batas kecepatan. Bacaan itu bisa dibela. Kalau label n14 dibaca begitu, F1 model jadi 1,000.
- **Catatan:**
  - Pelabelnya baru satu (Claude). Pelabel kedua (Hermes) belum, jadi kesepakatan antar-pelabel belum ada.
  - Di strata kata, kedua metode benar 15/15 dengan himpunan kosong.
- **Urutan pengerjaan** (cap waktunya ada di `e0/speed/FROZEN.sha256`):
  1. Regex dan prompt dibekukan dan di-hash (12:19:06 UTC).
  2. Sampel diambil.
  3. Label dikunci (12:19:45 UTC).
  4. Baru keduanya dijalankan.

### (d) Render tanpa error: PASS
- **Cara uji:** 20 program di-stream ke `Renderer` layar penuh di Chrome headless (potongan 48 karakter, seperti memutar preset). Lalu kelima fase dikunjungi, satu HotZone di-tap, dan satu langkah ditandai fail.
- **Hasil:**
  - `onError` dengan error: 0
  - warning: 0
  - error halaman: 0
  - root ter-render tepat satu (nggak ada komponen kembar)
  - tab yang hilang: 0
  - fase kosong: 0
- **Isi per program (min / median / maks):**
  - langkah cek: 10 / 12 / 14
  - DashLamp: 3 / 6 / 8
  - SymptomBand: 3 / 6 / 10
  - HotZone: 5 / 10 / 10
  - RecallTag: 3 / 5 / 19
  - OfferMeter dan WalkAwayStamp: 1 di tiap program
- **Jebakan dari friction.md:**
  - referensi tak terselesaikan: 0
  - statement yatim: 0
  - error parser: 0
  - Query inline: 0
  - prop `null` waktu streaming: nggak bikin crash
- **Interaksi tanpa model:**
  - tap HotZone → Query `complaints_by_component` jalan ulang (2 panggilan tool per program), dengan nol panggilan model
  - satu langkah ditandai fail → cap WALK AWAY menyala di 11/20 mobil. Di 9 mobil lainnya, langkah s1 memang bukan langkah berbahaya tinggi yang dipakai syarat cap itu.
- **Retry dengan umpan balik error** (angka sekunder): nggak perlu, karena percobaan pertama sudah bersih.
- **Satu-satunya pesan console:** 404 untuk favicon harness.

## 3. Temuan lain
- **Model dan biaya:**
  - API melaporkan model `deepseek-v4.1-flash` untuk semua panggilan.
  - Biaya 20 generate total $0,0698 (median $0,0034 per mobil).
  - Ekstraksi kecepatan: $0,0015, ditambah $0,0014 untuk percobaan pertama yang terpotong.
  - Total E0 sekitar $0,073.
  - Dengan batas $1–2 per hari, biaya bukan masalah. Latensi yang jadi masalah.
- **Ukuran token per generate (median):** input 11.574 token (prompt OpenUI 22.617 karakter ditambah data mobil), output 11.669 token (8.024 reasoning, 3.502 program). Panjang program 11.234 karakter.
- **Format output:** nggak ada yang dibungkus code fence, dan semua berakhir `finish = stop`.
- **Keanehan data NHTSA:**
  - 2015 Ford F-150 mendapat HTTP 400 dengan 0 keluhan untuk nama "F-150", dan daftar model NHTSA untuk Ford 2015 nggak memuatnya. Mobil ini dikeluarkan dan diganti cadangan R1 sesuai aturan. Truk terlaris di AS bisa tampil "kosong", jadi produk butuh empty state dan pencocokan nama yang lebih baik.
  - 2014 Toyota Camry cuma punya 17 keluhan.
- **Reasoning bisa dikecilkan:** parameter `reasoning_effort: "low"`/`"none"` diterima endpoint (probe kecil, HTTP 200). Pengaruhnya ke kualitas program belum diuji.

## 4. Deviasi dan catatan kejujuran
1. **Penggantian F-150 → 2013 Kia Sorento,** sesuai aturan eksklusi yang dicatat duluan (0 keluhan setelah pencocokan nama).
2. **Percobaan pertama ekstraksi kecepatan terpotong:** `max_tokens` 4.000 habis semua untuk reasoning, jadi output kosong. Diulang dengan 24.000; prompt tetap yang beku. Hasil percobaan pertama disimpan di `e0/speed/result-attempt1-truncated.json`.
3. **Tipe bodi diambil dari tabel pra-registrasi,** bukan dari vPIC BodyClass seperti di design doc.
4. **Tool Query cuma menerima `component`.** Host yang mengikat merek/model/tahun mobil yang sedang dibuka. Design doc menulis argumen merek/model/tahun; perubahan ini sengaja, supaya model nggak bisa salah ketik nama mobil.
5. **Skrip penilai (`score.mjs`, `render-check.mjs`) ditulis waktu generate sudah berjalan,** setelah gue melihat 5.000 karakter pertama program Escape, tapi sebelum skor apa pun keluar. Aturan "kelompok komponen yang sama" untuk langkah non-recall ditentukan di skrip itu.
6. **Hitungan langkah recall beda antar-skrip:** 127 menurut pohon parser, 123 menurut analisis per baris. Angka resmi pakai pohon parser.
7. **Ada bug kosmetik di daftar ketidakcocokan `speed-run.mjs`:** n32 ikut tercantum karena urutan sortir string. Skor nggak terpengaruh.
8. **Baseline iSeeCars cuma mengukur topik,** jadi nggak sebanding dengan kriteria (a) yang menuntut nomor kampanye. Dua-duanya dilaporkan apa adanya.
9. **Key DeepSeek:** disalin ke `~/.config/hoodtap/deepseek.env` (mode 600) dengan perintah `install` dari lu. Isinya nggak pernah dibaca, dicetak, atau di-commit. Skrip cuma memuatnya ke environment proses dengan output dibuang. Yang dicek cuma nama variabelnya: `DEEPSEEK_API_KEY`, `DEEPSEEK_BASE_URL`, `DEEPSEEK_MODEL`.

## 5. Belum dikerjakan
- Pelabel kedua (Hermes) untuk 50 narasi kecepatan. File labelnya `e0/speed/labels-claude.json`, dan sampelnya `e0/speed/sample.json`.
- Review manual 11 langkah recall yang tanpa kutipan sekeluarga komponen.
- Uji `reasoning_effort` rendah terhadap (a), (b), dan (d), demi latensi.
- Pengecekan batas nyata Netlify Edge/Function di akun lu.
- Pengecekan apakah patch `mergeStatements` bisa di-stream.
- `/plan-eng-review`, ditahan sampai lu memutuskan A atau B.

## 6. Cara reproduksi
Semua perintah dijalankan dari `~/hoodtap/e0`. Key dimuat dulu dengan `set -a; . ~/.config/hoodtap/deepseek.env >/dev/null 2>&1; set +a`.

| Langkah | Perintah | Output |
|---|---|---|
| Ambil data NHTSA | `node scripts/fetch.mjs` | `data/*.json`, log di `data/_fetch-log.json` |
| (c) Ambil sampel | `node scripts/speed-sample.mjs` | `speed/sample.json` |
| (c) Ekstraksi kecepatan | `node scripts/speed-run.mjs` | `speed/result.json` |
| (a)/(b)/(d) Generate | `node scripts/generate.mjs` | `gen/*.oui`, `gen/*.raw.txt`, `gen/*.json` |
| (a)/(b) Penilaian | `node scripts/score.mjs gen` | `gen/_score.json` |
| Baseline | `node scripts/baseline.mjs` | `baseline-result.json` |
| (d) Render | `npx vite --config harness/vite.config.mjs` (127.0.0.1:5327), lalu `node scripts/render-check.mjs gen` | `gen/_render.json` |

Hash bukti:
- `e0/PREREGISTRATION.sha256`
- `e0/gen/INPUTS.sha256`: prompt, library, input builder, dan peta keluarga komponen, dibekukan 12:23:06 UTC sebelum generate pertama
- `e0/speed/FROZEN.sha256`

Sumber baseline: [iSeeCars Used Car Inspection Checklist (PDF)](https://blog.iseecars.com/wp-content/uploads/2017/03/iSeeCars.com-Used-Car-Inspection-Checklist.pdf). Data: [NHTSA complaints & recalls API](https://api.nhtsa.gov).

## 7. Addendum 11 Des (setelah keputusan builder dan /plan-eng-review)
Bagian ini ditambahkan setelah builder memilih lanjut dengan Hoodtap (opsi B). Angka dan teks di bagian 1–6 tidak diubah. Hasil kriteria (b) pra-registrasi tetap **FAIL 98,7%**.

### 7.1 Aturan (b) yang diperbarui (keputusan builder, post-hoc)
"Minimal 3 keluhan nyata, atau semua keluhan terkait kalau jumlahnya di NHTSA memang kurang dari 3, dengan 0 nomor karangan, dan layar wajib menampilkan jumlah bukti apa adanya." Aturan ini dibuat **setelah** E0 dan akan ditulis terang-terangan di README. "Terkait" diartikan sekeluarga komponen dengan langkahnya. Keluarga ditentukan berurutan: dari recall dulu, lalu `part` yang dideklarasikan, lalu mayoritas ODI. Ini mandat builder: validator memeriksa kecocokan keluarga, bukan cuma keberadaan nomor.

### 7.2 Probe reasoning dan bentuk input (20 mobil yang sama, data yang sama)
Semua setting dinilai ulang dengan `scripts/score2.mjs` (aturan validator usulan + aturan (b) baru), lalu dicek render dengan `scripts/render-check.mjs`. Kolom (b) baru dihitung **sebelum** host top-up.

| Setting | Token pertama med/p95 | Total med/p95/maks | (a) cakupan | (b) baru | ODI sekeluarga | Argumen bergeser | Render | Biaya 20 mobil |
|---|---|---|---|---|---|---|---|---|
| default, input datar (E0, `gen/`) | 45,7 / 73,0 s | 59,6 / 85,4 / 87,8 s | 106/107 | 187/237 = 78,9% | 644/740 = 87,0% | 0 | 20/20 | $0,0698 |
| `low`, datar (`gen-low/`) | 24,4 / 32,0 s | 39,7 / 46,3 / 56,1 s | 107/107 | 189/250 = 75,6% | 670/788 = 85,0% | 10 | 20/20 | $0,0382 |
| `none`, datar (`gen-none/`) | 2,7 / 7,0 s | 17,0 / 25,5 / 26,4 s | 97/107 | 154/245 = 62,9% | 620/719 = 86,2% | 1 | 20/20 | $0,0189 |
| `none`, berkelompok (`gen-gnone/`) | 2,6 / 9,7 s | 18,4 / 24,8 / 31,6 s | 104/107 | 239/275 = 86,9% | 725/765 = 94,8% | 0 | 20/20 | $0,0198 |
| `low`, berkelompok (`gen-glow/`) | 33,4 / 56,2 s | 46,0 / 73,5 / 93,8 s | 102/107 | 220/220 = 100% | 626/626 = 100% | 2 | 20/20 | $0,0448 |
| `none`, berkelompok, signature v2 (`gen-gv2/`) | 2,3 / 5,8 s | 18,1 / 23,1 / 23,8 s | 107/107 | 232/247 = 93,9% | 693/703 = 98,6% | 0 | 20/20 | $0,0211 |

Catatan:
- "Berkelompok" artinya bukti dikirim per keluarga komponen (`scripts/probe-input.mjs`), maksimal 5 keluhan per grup. "Signature v2" artinya InspectionStep punya argumen `part`, dan argumen opsional `recall` dipindah ke posisi terakhir (`harness/lib-v2.mjs`).
- Nomor karangan 0 di semua setting. Satu hitungan "invented" di `gen-gnone` sebenarnya nomor kampanye asli (14V577000) yang ditaruh di daftar ODI, jadi salah slot, bukan karangan.
- Semua generate selesai dengan `finish: stop`. Completion maksimal di v2 adalah 4.259 token.
- Keputusan produk: `reasoning_effort: "none"` + input berkelompok + signature v2 (eng review D5/D6). Langkah yang masih kurang bukti (15/247 di v2) ditambah oleh host dari keluarga yang sama sampai min(3, total keluarga) (D4).

### 7.3 Ralat penilaian
- Regex nomor kampanye di skor ulang awalnya cuma menerima tipe V. Kampanye equipment, tire, dan child-seat (E/T/C, misalnya 12E035000) jadi terhitung sebagai pergeseran argumen. Setelah diperbaiki ke `[VETC]`, cakupan E0 tetap 99,1%. Angka "96,3%" yang sempat disebut di diskusi eng review itu salah.
- Langkah recall E0 yang tanpa satu pun keluhan sekeluarga: 11 dari 127 (bukan 11/124).

### 7.4 Integritas file beku
Saat probe, `scripts/build-input.mjs` dan `scripts/prompt.mjs` sempat ikut berubah. Keduanya sudah dikembalikan ke isi asli, dan `sha256sum -c gen/INPUTS.sha256` memberi 5/5 OK (diperiksa ulang 11 Des). Semua varian probe dipindah ke file terpisah: `scripts/probe-input.mjs`, `scripts/probe-prompt.mjs`, `scripts/generate-variant.mjs`, `harness/lib-v2.mjs`. `scripts/llm.mjs` dapat parameter `extra`; tanpa parameter itu perilakunya sama dengan E0.

### 7.5 Status daftar "Belum dikerjakan" (bagian 5) per 11 Des
- Pelabel kedua: belum. Dicatat di `TODOS.md` (P2).
- 11 langkah recall tanpa kutipan sekeluarga: diganti aturan produk. Host menambah bukti sekeluarga kalau ada; kalau keluarganya memang 0 keluhan, layar menulis "0 owner reports · based on recall <kampanye>".
- Uji `reasoning_effort`: selesai (7.2).
- Batas Netlify di akun builder: belum. Dicek saat deploy pertama, yang menunggu OK builder.
- Streaming patch `mergeStatements`: tidak diperlukan. Edit menunggu jawaban selesai dulu (D13).
- `/plan-eng-review`: selesai 11 Des, semua keputusan disetujui builder.

### 7.6 Reproduksi probe
Dari `~/hoodtap/e0`, setelah key dimuat:

| Setting | Perintah |
|---|---|
| `low` / `none`, datar | `mkdir -p gen-low && OUT=gen-low REASONING=low node scripts/generate-variant.mjs` (ganti `low` → `none` untuk `gen-none`) |
| berkelompok | `OUT=gen-gnone REASONING=none PROMPT=grouped node scripts/generate-variant.mjs` (atau `REASONING=low` untuk `gen-glow`) |
| v2 | `OUT=gen-gv2 REASONING=none PROMPT=grouped HOODTAP_LIB=v2 node scripts/generate-variant.mjs` |
| Skor | `node scripts/score2.mjs <dir>` (pakai `HOODTAP_LIB=v2` untuk `gen-gv2`) |
| Render | server harness jalan, lalu `node scripts/render-check.mjs <dir>` (pakai `HOODTAP_LIB=v2` untuk v2) |
