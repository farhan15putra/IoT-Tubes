# Verifikasi dashboard MBG

Tanggal: 7 Desember 2026. Uji Chromium lokal; screenshot memakai data sintetis melalui intersepsi WebSocket Playwright, bukan data perangkat nyata. Aplikasi tidak menyimpan data uji atau menyediakan mode mock.

## Hasil teknis

- PASS: `npm run build`.
- PASS: `npm run lint`.
- PASS: `node --test tests/telemetry.test.ts`, 4/4 tes.
- PASS: 30 pemeriksaan interaksi browser, tanpa exception JavaScript.
- PASS: subscription MQTT teramati persis `mbg/sensor`, `mbg/hasil-ml`, `mbg/+/status`.
- PASS: pemutusan transport menampilkan pesan koneksi putus dan mempertahankan bacaan terakhir.
- PASS: detector UI pada App.tsx, App.css, index.css, index.html menghasilkan `[]`.
- PASS: animasi masuk teramati dari opacity 0,4 / translateY 10 px menjadi opacity 1 / tanpa transform; hover kartu translateY -3 px, reduced motion tanpa transform.

## Bukti kontrol

| Kontrol | Hasil teramati |
| --- | --- |
| Ringkasan, Tren sensor, Perangkat | Ketiga tampilan terbuka lewat navigasi atas dan rel samping |
| Tema terang / gelap | Token permukaan, teks, kontrol, dan grafik berubah |
| Tentang data / Tutup | Penjelasan VOC dan placeholder terbuka lalu tertutup |
| Pilih perangkat | TEST-A: 24 sampel; TEST-B: 1 sampel; nilai dan riwayat terpisah |
| VOC, Suhu makanan, Suhu udara, Kelembapan | Seri, satuan, nilai ringkasan, dan grafik berubah |
| 30 mnt, 2 jam, Semua | Status pilihan berubah; pemotongan waktu diuji juga pada tes parser |
| Grafik hover | Crosshair, titik terpilih, waktu, dan nilai muncul |
| Grafik keyboard | Home memilih indeks 0, End indeks 23, ArrowLeft indeks 22 |
| Grafik sentuh | Chromium touch emulation: tap indeks 7, geser indeks 16 |
| Unduh CSV | TEST-A-sensor.csv berisi header + 24 sampel TEST-A, tanpa TEST-B |
| Lewati navigasi / tautan merek | Tujuan `#content` tersedia; skip link memindahkan fokus ke main |
| Payload rusak | JSON tidak valid menampilkan peringatan, pesan valid menghapusnya |

## Delivery Gate desain

- PASS R-02: teks UI tanpa em dash.
- PASS R-03: lebar 320, 390, 600, 768, 1024, 1280, 1440 px tanpa overflow dokumen/navigasi; tombol dan select tampak minimal 44 px.
- PASS R-17, R-18, R-36, R-38: angka hanya dari payload; tanpa testimoni/klaim buatan; probabilitas dan timer firmware jelas berlabel placeholder.
- PASS R-23, R-37: arah visual mengikuti referensi pilihan pengguna; ikon radio/CPU merupakan glyph fungsi, bukan logo atau foto identitas baru.
- PASS R-24, R-26, R-35: semua kontrol pada tabel dijalankan; tanpa tautan kosong.
- PASS R-25: pemeriksaan 104 node teks per tema lulus ambang AA; titik paling terang gradien VOC turut dihitung.
- PASS R-27: keadaan kosong, menghubungkan, payload rusak, koneksi putus, dan data terisi diperiksa.
- PASS R-28: tidak ada FAQ pengisi.
- PASS R-32: fokus terlihat, skip link, kontrol native, serta navigasi grafik keyboard bekerja.
- PASS R-33: perubahan UI langsung pada sumber, tanpa skrip penulis ulang CSS.
- PASS R-34: screenshot desktop/mobile kedua tema diperiksa.
- PASS Purpose-Gate: ungu memusatkan VOC/pilihan; ikon menjelaskan sensor/aksi; bayangan hanya tooltip dan pilihan rentang; alasan layout/motion tercatat pada DESIGN-BRIEF.md dan DESIGN.md.
- PASS Liveliness: ENERGY 2 / RHYTHM 2 / MOTION 2; VOC menjadi fokus, kartu hasil memisahkan klasifikasi, grafik memberi detail interaktif; hover 3 px nonaktif saat reduced motion.
- PASS Craftsmanship: susunan mengikuti sensor/hasil/perangkat, tanpa bagian pemasaran; keadaan kosong tidak memakai angka pengisi; desain memakai radius bertingkat, bukan semua pil.

## Batas verifikasi dan peringatan

- Broker nyata `ws://127.0.0.1:9001` tidak aktif saat pengujian (`ERR_CONNECTION_REFUSED`). Uji transport terisolasi membuktikan parser/render/subscribe, bukan koneksi hardware ujung-ke-ujung.
- URL, reconnect 3000 ms, connect timeout 5000 ms, dan topic aplikasi tetap. Firmware tidak diedit dalam revisi desain ini.
- Heartbeat retained dapat berasal dari sesi lama; label aktif memakai umur penerimaan browser, bukan bukti perangkat hidup absolut.
- Fase hanya mengikuti pesan diterima. Seluruh siklus firmware belum teruji.
- Riwayat di memori maksimal 1.440 sampel, hilang saat reload.
- Vite memperingatkan chunk JavaScript sekitar 728 kB sebelum gzip. Pemisahan bundle tidak masuk revisi ini.
- `npm audit`: satu kerentanan high pada `ws@8.22.0`, dependency transitif `mqtt@5.16.1`, advisory [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr). Perbaikan tersedia pada ws >=8.23.0; tidak menjalankan upgrade dependency luas tanpa permintaan.

Screenshot pemeriksaan berada pada `../.impeccable/review/`: desktop.png, desktop-dark.png, mobile.png, mobile-dark.png. Ini bukti pengujian, bukan aset yang dikirim ke browser.

## Review visual independen

Disposition: **ship**. Empat capture final valid: desktop kedua tema 1440×1849, mobile kedua tema 390×2721. Header perangkat terbaca tanpa overlap. Tidak ada material fix tersisa pada permukaan yang ditinjau. Fidelity dinilai terhadap deskripsi referensi pilihan pengguna, bukan pixel-match gambar asli. Koneksi hardware nyata tetap di luar cakupan hasil ini.
