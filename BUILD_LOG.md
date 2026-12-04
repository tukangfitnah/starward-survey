# BUILD_LOG — Starward Survey

- **Lomba:** make.fun `best-space-exploration-game-20261204-1200` — "Make the best space exploration game" ($175, 50 tempat, juara 1 $35, fee $0)
- **Entri / repo:** **Starward Survey** → repo baru `tukangfitnah/starward-survey` (nama segar, dipilih setelah lomba dibuka 4 Des 2026 19:00 WIB)
- **Dibangun:** 4 Des 2026, ~19:13–20:05 WIB (sesi builder; deadline entri 7 Des 2026 19:00 WIB)
- **Status:** BUILD SELESAI — menunggu audit independen. Belum di-push, belum di-submit (sesuai gerbang audit Bos).

## Keputusan desain

Kapal survei SS Lumen memetakan sistem Virelle: 10 situs (7 planet + sabuk asteroid +
derelict + anomali), kontrak 30 sol, bahan bakar sebagai keputusan rute.

Pelajaran dari entri game yang sudah diterima (Sunroot Garden) yang diterapkan:
- (a) Tujuan terlihat: HUD selalu menunjukkan skor, survei 0/10, kredit, Sol n/30,
  bahan bakar, hull, kargo — plus panel target (jarak, resource, nilai survei).
- (b) 3 gangguan, 3 counter berbeda: sabuk asteroid → terbang pelan / menghindar;
  solar flare → dock, tahan posisi, atau terbang ke dalam (di luar zona panas) —
  MENJAUH dari sistem dalam justru respons terburuk (gelombang 620 u/s vs kapal
  maks 520 u/s, ~94 hull); panas bintang → jangan mendekat; bahan bakar habis →
  refine es jadi bahan bakar / kembali ke stasiun. Hull bisa diperbaiki di stasiun
  (H, 1 cr per poin hull).
- (c) Upgrade + sink berulang: 5 upgrade (tangki, scanner, mesin, kargo, plating)
  dibeli dari hasil jual kargo; bahan bakar dan refine adalah sink kredit/es.
- (d) 4 screenshot komposisi BERBEDA: title (seluruh sistem), survei Kethra
  (✓ + log penemuan), mining di sabuk (kargo Nickel-Iron 12 + hull 82, bekas tabrakan),
  mission complete (skor akhir + final log).
- (e) Kedalaman rute: situs jauh (Bhor 200, Anomali 250) membayar paling besar tapi
  butuh bahan bakar paling banyak; es Glaciem adalah "pom bensin" di tengah jalan.

Teknik (skill lokal yang dipakai): game-architecture (fixed timestep 60 Hz, GameState
terpusat, aksi sebagai fungsi di world.js), procedural-gen (mulberry32, satu stream per
sistem — layout, rocks, flare, fx), game-progression (kurva ekonomi + kontrak 30 sol
sebagai state machine), game-inventory (template/instance resource, transaksi atomik),
game-performance (tanpa alokasi di hot loop, partikel ber-batas 300),
game-audio (synth WebAudio prosedural, tanpa file audio), game-save (localStorage
berversi + autosave tiap ganti sol, skor terbaik terpisah).

## Verifikasi (headless Chrome 155, CDP driver `~/workspace/makefun/starward-cdp.mjs`)

Playtest interaktif (4 Des 2026 ~19:45 WIB), semua lewat keyboard + mouse asli:
- Title → Enter → playing; klik (900,200) → waypoint ter-set (305, 82); tahan W 2 dtk
  → kecepatan 504 (maks 520), bahan bakar 100→95, posisi bergerak (0,300)→(423,-69).
- Teleport dekat stasiun → docked=true, panel stasiun tampil; T jual kargo
  (10 Silica + 6 Ice = +68 cr, 40→108); R isi bahan bakar; D undock → docked=false.
- P pause ↔ lanjut. 0 console error, 0 unhandled rejection di semua run setelah fix.
- `main.ts` 2× ke direktori berbeda → `dossier.json` byte-identik
  (sha256 `7d052636…b451b576`), 443.408 byte, 10 file sumber game (93.888 byte, semua masuk
  penuh di bawah cap teks 160 KiB), 4 gambar, cover = gambar pertama.
- Screenshot deterministik: `?shot=survey&seed=1` diambil 2× (tunggu 2,5 dtk vs 4,5 dtk)
  → hash JPEG identik (semua sumber acak di sim memakai stream seeded; flame mesin
  memakai jam sim, bukan Math.random). Retake pasca-audit: shot 2/3/4 dirender ulang
  → byte-identik dengan hasil retake pertama.
- Screenshot final: 1280×720 JPEG, 84.581 / 57.810 / 53.968 / 63.053 byte (batas 256 KiB).

Perbaikan selama build (ditemukan dari screenshot / playtest, bukan dari teori):
- **[B1] Kapal auto-dock saat spawn.** Spawn (jarak 144 dari stasiun) berada di dalam
  dock range (184). Perbaikan: spawn dan undock di jarak 314; docked ship mengikuti
  stasiun di orbit.
- **[B2] Belt edge salah.** `nearestSurveyable` dan mining memakai
  `max(0, r−3700)` sehingga belt "ter-scan" dari mana saja di dalam ring. Perbaikan:
  `Math.abs(r−3700)` di 4 tempat (world.js ×2, main.js ×2) — shot survey sempat
  mencatat "SURVEYED The Shattered Ring" padahal targetnya Kethra.
- **[B3] Station panel crash di frame docking.** `uiForFrame()` dibaca sebelum step,
  jadi `_stationActions` belum ada saat draw. Perbaikan: ui dibaca SETELAH step, dan
  stationActions lewat objek `ui`, bukan mutasi state.
- **[B4] Panel stasiun terpotong.** Tinggi 420 tidak muat 3 aksi + 5 upgrade.
  Perbaikan: tinggi 480.
- **[B5] Screenshot tidak deterministik.** Partikel memakai Math.random dan flame mesin
  memakai Math.random. Perbaikan: stream fx seeded (di-reset bersama world) dan
  flame dari `sin(state.time)`.
- **[B6] Teks end screen tertabrak label dunia.** Kapal/stasiun di tengah layar
  menabrak teks. Perbaikan: overlay 0,88 + label dunia disembunyikan di end screen
  (`ui.quiet`).
- **[B7] "nine sites" di title.** Seharusnya ten (7 planet + belt + derelict + anomaly).

## Perbaikan pasca-audit independen (4 Des 2026 ~20:54–21:04 WIB, fixer)

Auditor memvonis GAGAL (1 blocking + 6 minor). Semua diperbaiki dan diverifikasi
live di headless Chrome 155 via CDP; `vendor/makefun-game.ts` tidak disentuh
(md5 tetap `2da03e097f2d64ae65e3d1c3586e652a`).

- **[B1] Screenshot 3 & 4 basi.** Retake keempat screenshot dengan kode final
  (`?shot=…&seed=1`, 1280×720 JPEG). Shot 3 kini tampil "Nickel-Iron · 28 left"
  + kargo 12, shot 4 "Survey 1,720 · FINAL SCORE 2,206" — cocok dengan kode.
  Catatan: retake pertama shot 3 ternyata byte-identik dengan file lama (26 left)
  — aritmetika auditor (28) benar, tapi kode lama kehilangan fraksi mining:
  `state.mine` di-null-kan tiap jeda mining sehingga ~2,5 unit Nickel-Iron
  menguap. Perbaikan: fraksi dipertahankan antar jeda, hanya direset saat
  ganti target (world.js). Setelah itu remaining terukur 27,999… → tampil 28.
- **[M1] Panduan flare salah arah + repair hull.** Panduan dibalik di semua tempat
  (log peringatan, HUD "RADIATION WAVE — DOCK OR HOLD STILL", title screen, README,
  BUILD_LOG): dock / tahan posisi / terbang ke dalam — menjauh justru terburuk
  (gelombang 620 u/s vs kapal maks 520 u/s, ~94 hull). Repair hull di stasiun:
  tombol H / baris panel, 1 cr per poin hull (perbaikan penuh ~100–160 cr, vs
  refuel 0,5 cr/unit, upgrade 80–120 cr, potensi kargo maks ~2.340 cr).
  Terverifikasi live: hull 50→100, kredit 100→50, log "Repaired 50 hull for 50 cr."
  `FLARE.safeRadius=700` yang tak terpakai dihapus (bukan dipakai).
- **[M2] Cincin scan belt tak terlihat.** `paintScanRing` kini punya kasus khusus
  belt: busur progres + bar + teks "SCANNING %" di sekitar kapal (radius 44,
  clear dari label "SS LUMEN"). Terverifikasi visual: scan belt 66–67% tampil
  lengkap di layar.
- **[M3] Escape tidak pernah undock.** Escape dihapus dari penanganan undock
  (main.js); undock hanya D. Terverifikasi live: Escape saat docked → layar
  paused, tetap docked; P lanjut, D undock.
- **[M4] Klik target: belt kalahkan planet.** `selectAt` kini dua tahap: planet/
  situs dulu (jarak murni, toleransi per-bodi), belt hanya bila tak ada yang kena.
  Terverifikasi: Sylva dipindah ke cincin belt, klik di dekatnya → target 'sylva'.
- **[M5] BUILD_LOG basi.** Dossier baru sha256 `7d052636…b451b576`, 443.408 byte;
  total sumber aktual 93.888 byte (bukan 88.418 — angka lama sudah salah sebelum
  perbaikan; file transkrip ikut dikoreksi).
- **[M6] Higiene kode.** (a) `random.js: pick()` yang tak terpakai dihapus.
  (b) `reset()`: `_flareRng` kini memakai stream yang sama dengan `freshState`
  (satu draw terpakai — timer awal), jadi interval flare pertama pasca-reset
  sama seperti dunia fresh. (c) Panas bintang: guard `starD > 0,01`, kapal di
  (0,0) ditempatkan di batas zona panas, bukan NaN. (d) `save.js`: `writeSave` /
  `applySave` kini menyimpan & memulihkan `docked`, `targetId`, `waypoint`, dan
  `flare` (phase/timer/radius) — terverifikasi round-trip live; satu batasan
  tercatat: posisi stream RNG flare tidak tersimpan, jadi waktu flare berikutnya
  setelah load bisa bergeser satu interval draw.
