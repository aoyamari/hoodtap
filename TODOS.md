# TODOS

## Eval

### Pelabel kedua untuk 50 narasi kecepatan E0

**What:** Pelabel kedua (Hermes atau builder) melabeli `e0/speed/sample.json` tanpa melihat `e0/speed/labels-claude.json`; hitung kesepakatan per narasi, adjudikasi yang beda, skor ulang regex dan model, lalu perbarui golden test `regexSpeeds` dengan label hasil adjudikasi.

**Why:** Kriteria (c) E0 (F1 model 0,986 vs regex 0,911) dan golden test regex bergantung pada satu pelabel (Claude) yang juga menulis regex-nya (e0-report.md:12,114).

**Context:** Diputuskan di /plan-eng-review 11 Des 2026 (R21/D22): ditunda, bukan dikerjakan sekarang, karena status pelabel tunggal sudah diungkap dan regex bukan jalur klaim utama (klaim utama = bukti ODI sekeluarga). README tetap menulis "pelabel tunggal" sampai ini selesai. Mulai dari `e0/speed/sample.json`; jangan buka label Claude sebelum label kedua dikunci.

**Effort:** S
**Priority:** P2
**Depends on:** akses Hermes (di luar sesi Claude) atau waktu builder ±30–45 menit

## Completed
