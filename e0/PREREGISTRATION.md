# Hoodtap Gate E0: pre-registration

Dicatat 11 Des 2026, **sebelum** data NHTSA untuk daftar ini diambil. Hash SHA-256 file ini masuk ke `e0-report.md`, supaya kelihatan kalau daftar atau definisinya diubah setelah hasil keluar.

Sumber kriteria: design doc Hoodtap (sebelumnya nama kerja "Walkaround v2"), §Success Criteria. Disalin di `~/openui-stage0/ideation-round2.md` §5.

## Target: 20 model-year (pasar AS)

| # | Tahun | Merek | Model | Tipe bodi |
|---|---|---|---|---|
| 1 | 2013 | FORD | ESCAPE | suv |
| 2 | 2012 | FORD | FOCUS | sedan |
| 3 | 2015 | HONDA | CR-V | suv |
| 4 | 2014 | TOYOTA | CAMRY | sedan |
| 5 | 2015 | CHEVROLET | SILVERADO 1500 | pickup |
| 6 | 2014 | RAM | 1500 | pickup |
| 7 | 2016 | HONDA | CIVIC | sedan |
| 8 | 2011 | HYUNDAI | SONATA | sedan |
| 9 | 2014 | JEEP | GRAND CHEROKEE | suv |
| 10 | 2015 | TOYOTA | RAV4 | suv |
| 11 | 2014 | HONDA | ODYSSEY | minivan |
| 12 | 2013 | DODGE | GRAND CARAVAN | minivan |
| 13 | 2017 | CHEVROLET | BOLT EV | hatch (EV) |
| 14 | 2013 | NISSAN | LEAF | hatch (EV) |
| 15 | 2015 | SUBARU | OUTBACK | wagon |
| 16 | 2016 | MAZDA | CX-5 | suv |
| 17 | 2012 | CHEVROLET | EQUINOX | suv |
| 18 | 2018 | TESLA | MODEL 3 | sedan (EV) |
| 19 | 2014 | VOLKSWAGEN | JETTA | sedan |
| 20 | 2015 | FORD | F-150 | pickup |

**Cadangan, dipakai berurutan:** R1 2013 KIA SORENTO (suv), R2 2016 NISSAN ROGUE (suv), R3 2015 HYUNDAI ELANTRA (sedan).

**Di luar hitungan:** 2014 NISSAN ALTIMA. Model ini sudah pernah di-probe waktu ideasi, jadi cuma dipakai sebagai kasus dev/demo dan tidak masuk angka E0.

## Aturan data
- **Sumber:** `api.nhtsa.gov/complaints/complaintsByVehicle` dan `api.nhtsa.gov/recalls/recallsByVehicle`.
- **Nama model:** kalau nama di tabel menghasilkan 0 keluhan, nama dicocokkan lewat `api.nhtsa.gov/products/vehicle/models` (tahun + merek, issueType c). Yang dipilih adalah nama NHTSA yang paling persis sama. Setiap penggantian nama dicatat di laporan.
- **Eksklusi:** model-year yang tetap punya 0 recall atau 0 keluhan setelah pencocokan nama dikeluarkan, alasannya dicatat, lalu diganti cadangan berikutnya. Tidak boleh ada penggantian dengan alasan lain.

## Definisi kriteria (garis kill: Min 13 Des 2026 21:00 WIB)

**(a) Cakupan recall ≥ 80%**
- Satuan: kelompok komponen recall, yaitu teks sebelum ":" pertama di field `Component` recall. Dihitung unik per model-year.
- Sebuah kelompok tercakup kalau ada ≥1 `InspectionStep` di program yang menyebut nomor kampanye recall yang valid dari kelompok itu.
- Angka utama: micro-average dari semua kelompok di 20 model-year. Macro per model-year ikut dilaporkan.

**(b) Rujukan ODI: 100%**
- Setiap `InspectionStep` di program menyebut ≥3 nomor ODI.
- Setiap nomor ODI yang disebut harus ada di data keluhan model-year itu.
- Ikut dilaporkan:
  - jumlah nomor ODI dan nomor recall karangan, yang targetnya 0
  - konsistensi komponen: keluhan yang dirujuk memang dari kelompok komponen yang sama dengan langkahnya

**(c) Ekstraksi kecepatan: F1 model ≥ F1 regex**
- **Sampel 50 narasi**, diambil dengan seed 20261211 dari gabungan keluhan 20 model-year:
  - 35 narasi yang cocok dengan pola `\d+\s*(mph|miles per hour)`
  - 15 narasi yang menyebut kecepatan tanpa angka+mph, cocok dengan `highway speed|freeway speed|interstate speed|low speed|high speed|at speed|accelerat` (case-insensitive)
- **Label kebenaran:** himpunan kecepatan kendaraan (mph, bilangan bulat) saat kegagalan yang dilaporkan terjadi.
  - Rentang dicatat dua ujungnya, misalnya "30–40 mph" menjadi {30, 40}.
  - Kecepatan tanpa angka menjadi himpunan kosong.
  - Angka yang bukan kecepatan kendaraan saat kejadian (batas kecepatan jalan, jarak tempuh, umur kendaraan) tidak dihitung.
- **Urutan pengerjaan:** kode regex dan prompt model ditulis dan dibekukan dulu, lalu label dibuat, baru keduanya dijalankan.
- **Pelabel:** pelabel pertama Claude. Pelabel kedua (Hermes) belum ada, dan kesepakatan antar-pelabel dilaporkan nanti.
- **Metrik:** micro precision, recall, dan F1 atas pasangan (narasi, kecepatan). Akurasi himpunan persis ikut dilaporkan.

**(d) Render tanpa error ≥ 90%**
- Ada 20 generate DeepSeek, satu per model-year, memakai prompt OpenUI penuh (bindings + tools + editMode, bukan `cloud:true`) dengan library komponen E0.
- Setiap program di-render di Chrome headless dengan `Renderer`.
- Lolos kalau dua syarat terpenuhi:
  - `onError` tidak pernah dipanggil dengan error ber-severity error (warning dilaporkan terpisah)
  - root ter-render
- Angka utama memakai percobaan pertama. Hasil setelah 1× retry dengan umpan balik error dilaporkan sebagai angka sekunder.
- Jebakan dari friction.md yang ikut diperiksa: referensi yang tak terselesaikan, prop wajib yang datang `null`, komponen kembar setelah error, dan Query inline.

**Keputusan**
- **PASS** kalau (a), (b), (c), dan (d) semuanya tercapai.
- **KILL, pindah ke Black Box,** kalau (a) atau (b) gagal.
- Kalau yang gagal cuma (c) atau (d): laporkan, lalu builder yang memutuskan.

**Baseline (a):** checklist generik iSeeCars. Yang dihitung adalah jumlah kelompok komponen recall yang disebut item-itemnya lewat pencocokan kata kunci, dengan daftar kata kunci yang dicatat di laporan.
