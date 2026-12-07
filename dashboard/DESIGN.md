---
name: MBG Chamber Monitor
description: Dashboard operasional sensor makanan dengan permukaan putih-abu dan fokus VOC ungu.
colors:
  canvas: "#e8ebea"
  workspace: "#f3f5f4"
  surface: "#fff"
  soft: "#f3f4f4"
  ink: "#19191c"
  muted: "#66686d"
  border: "#e7e9e9"
  accent: "#5146ed"
  accent-soft: "#eeecff"
  good: "#15734e"
  warn: "#8a560b"
  bad: "#b1323b"
  canvas-dark: "#141517"
  workspace-dark: "#1b1d20"
  surface-dark: "#24262a"
  soft-dark: "#2c2e33"
  ink-dark: "#f1f2f6"
  muted-dark: "#b1b3bc"
  border-dark: "#3a3c43"
  accent-dark: "#aaa2ff"
  accent-soft-dark: "#373252"
  good-dark: "#87d9b3"
  warn-dark: "#f2ca86"
  bad-dark: "#ffadb2"
  white: "#fff"
  voc-start: "#6258ed"
  voc-end: "#4538cf"
  focus: "#7971ff"
typography:
  display:
    fontSize: "clamp(30px, 3.3vw, 48px)"
    fontWeight: 500
    lineHeight: 1.14
    letterSpacing: "-0.035em"
  title:
    fontSize: "17px"
    fontWeight: 500
    letterSpacing: "-0.015em"
  chart-title:
    fontSize: "20px"
    fontWeight: 500
    letterSpacing: "-0.015em"
  sensor-value:
    fontSize: "clamp(29px, 3vw, 42px)"
    fontWeight: 600
    lineHeight: 1.1
    letterSpacing: "-0.03em"
  body:
    fontFamily: "'Segoe UI', Arial, sans-serif"
    fontSize: "14px"
    lineHeight: 1.5
  label:
    fontSize: "12px"
    fontWeight: 500
rounded:
  workspace: "38px"
  surface: "28px"
  metric: "20px"
  pill: "40px"
  nav-item: "30px"
  control: "24px"
  tooltip: "12px"
  tag: "6px"
spacing:
  "4": "4px"
  "8": "8px"
  "12": "12px"
  "18": "18px"
  "24": "24px"
  "34": "34px"
components:
  export-button:
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "0 15px"
  export-button-hover:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
  device-select:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    padding: "13px 3px 0"
  primary-nav:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.pill}"
    padding: "7px"
  primary-nav-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.surface}"
    rounded: "{rounded.nav-item}"
    padding: "0 21px"
  phase-chip:
    backgroundColor: "{colors.soft}"
    textColor: "{colors.muted}"
    rounded: "{rounded.tag}"
    padding: "4px 8px"
  voc-metric:
    textColor: "{colors.white}"
    rounded: "{rounded.metric}"
    padding: "20px"
---

# Design System: MBG Chamber Monitor

## Overview

**Creative North Star: "Dashboard operasional sensor makanan"**

Putih-abu, lapang, dan membulat mengikuti referensi pilihan pengguna. Satu kartu VOC ungu memusatkan perhatian; hasil, grafik, dan metadata tetap mudah dipindai tanpa metafora tambahan.

Dokumen ini merekam implementasi, bukan pustaka komponen baru. `src/App.css`, `src/index.css`, dan `src/App.tsx` menjadi sumber kebenaran; konteks produk di `../PRODUCT.md`, arah permukaan di `DESIGN-BRIEF.md`. Frontmatter menyimpan token terpakai; ekstensi bayangan, motion, breakpoint, dan pratinjau statis berada di `.impeccable/design.json`.

**Key Characteristics:**
- Kartu besar putih-abu dan navigasi pil.
- VOC sebagai fokus ungu; warna hasil tetap semantik.
- Angka tabular, grafik interaktif, dan state data yang jujur.

## Colors

### Primary

Ungu VOC (`accent`) menandai respons gas, garis grafik, serta seri terpilih. Kartu VOC memakai gradasi lokal (145deg, `voc-start` pada 0%, `accent` pada 58%, `voc-end` pada 100%) dengan teks `white`. Gradasi kartu dan teks putih tetap sama pada tema gelap; jangan mengganti putih tersebut dengan `surface-dark`.

**The VOC Focal Rule.** Ungu memusatkan VOC dan pilihan aktif, bukan mewarnai semua kartu sensor.

### Neutral

`canvas`, `workspace`, `surface`, dan `soft` membentuk lapisan abu dingin, ruang kerja, kartu, dan inset. `ink`, `muted`, dan `border` memisahkan bacaan utama, metadata, dan pembatas. Varian `-dark` memetakan peran yang sama saat kelas tema gelap aktif; tema awal terang. Navigasi aktif memakai `ink` dan `surface`, bukan ungu.

### Status

`good`, `warn`, dan `bad` menyampaikan AMAN, WASPADA, dan BASI; teks status tetap hadir, tidak hanya warna. Status koneksi/heartbeat aktif memakai `good`. `focus` adalah indikator keyboard global, bukan warna data.

## Typography

Satu stack **Segoe UI, Arial, sans-serif** untuk judul, isi, dan kontrol: mudah dipindai pada dashboard operasional, tanpa font unduhan. Angka sensor, persentase, sumbu, tooltip, dan nilai detail memakai `font-variant-numeric: tabular-nums` agar perubahan digit tidak menggeser pembacaan; bukan font monospace terpisah.

Hierarki frontmatter mengikuti CSS: display untuk judul halaman, title untuk panel, chart-title untuk grafik, sensor-value untuk bacaan, body untuk isi, label untuk subjudul. Nilai hasil memakai clamp tersendiri (28px, 2.9vw, 43px; bobot 600; line-height 1.15). Metadata memakai ukuran kecil sesuai konteks (9–12px), bukan teks utama. Deskripsi judul dibatasi (62ch desktop, 50ch mobile). Override responsif tetap mengikuti CSS, bukan skala tipografi baru.

## Layout

Shell terpusat dengan lebar maksimum (1660px), padding luar (24px), dan padding ruang kerja (26px 30px 18px). Area isi memakai rel (54px) dan kolom fleksibel, dipisahkan (34px). Ringkasan dan detail masing-masing dua kolom dengan gap (24px); sensor membentuk grid 2×2 dalam kartu besar. Grafik memenuhi lebar isi, tinggi plot (235px).

| Kondisi CSS | Perubahan teramati |
| --- | --- |
| `min-width: 1600px` | Padding shell (32px 40px 24px), gap rel (42px), padding metrik (25px). |
| `max-width: 1280px` | Padding luar (16px), shell (23px), navigasi boleh membungkus, gap panel (18px), metadata judul disembunyikan. |
| `max-width: 1020px` | Ringkasan/detail satu kolom; sensor satu baris empat kolom; probabilitas tiga kolom; kontrol utama minimum (44px). |
| `max-width: 760px` | Padding luar (10px), shell (17px); rel cepat hilang, tema menjadi horizontal; sensor kembali 2×2; plot (205px). |
| `max-width: 480px` | Padding shell (14px); seri grafik grid dua kolom, rentang selebar kartu; judul (28px), metrik (29px). |

Lebar minimum body (320px). Konten fleksibel memakai `min-width: 0`; nilai detail panjang boleh membungkus. Urutan baca tetap perangkat, hasil/sensor, grafik, lalu detail. Tampilan Tren sensor dan Perangkat memakai komponen yang sama, bukan halaman dengan sistem visual berbeda.

## Elevation & Depth

Lapisan tonal, bukan bayangan kartu, membedakan ruang kerja dan isi. Hanya pilihan rentang terangkat tipis (`0 2px 4px #00000008`) dan tooltip mengambang (`0 8px 22px #00000014`). Nilai mesin berada di ekstensi sidecar.

**The Quiet Depth Rule.** Kartu tetap tanpa bayangan; elevasi hanya menegaskan pilihan rentang dan tooltip.

## Shapes

Radius besar membedakan shell, permukaan, dan metrik; pil untuk navigasi serta kontrol, bukan semua elemen. Pada mobile, radius shell menjadi (25px), kartu besar (23px), dan metrik (16px); pada lebar sampai 1280px shell memakai (30px). Ikon dan penanda status berbentuk lingkaran. Bar probabilitas dan chip fase kecil memakai radius `tag`. Garis pembatas tipis memisahkan baris detail tanpa kotak tambahan.

## Components

- **Navigasi dan tema:** tombol Ringkasan, Tren sensor, Perangkat mengganti view; aktif memakai inversi `ink`/`surface`. Tema memakai tombol berlabel dan `aria-pressed`; pemilih perangkat adalah `select` native di dalam pil, bukan dropdown buatan.
- **Tombol ekspor:** outline tipis, tinggi minimum (44px); hover membalik warna. Nonaktif saat riwayat kosong. Ekspor mencakup riwayat perangkat yang tersimpan, bukan hanya seri/rentang grafik terpilih.
- **Kartu sensor:** inset abu untuk suhu/kelembapan, satu kartu VOC ungu. Hover hanya pada pointer halus: naik (3px), durasi (180ms), easing `cubic-bezier(0.23, 1, 0.32, 1)` melalui CSS; bukan gerak data numerik.
- **Hasil dan fase:** hasil menyebut klasifikasi lokal; probabilitas ditandai Placeholder firmware. Chip menunjukkan fase terakhir diterima, bukan proses yang diperkirakan browser.
- **Grafik:** empat seri, rentang 30 mnt/2 jam/Semua, crosshair dan tooltip sampel terdekat. Pointer/touch serta input range keyboard berbagi pilihan sampel; satu sampel tampil sebagai titik. Riwayat di memori selama halaman terbuka, maksimum (1440 sampel per perangkat), berdasarkan waktu penerimaan browser. Tanpa sampel valid, tampil pesan kosong, bukan kurva mock.
- **Motion Framer Motion:** judul, hasil, sensor, dan grafik masuk dari opacity (0.4) serta y (10px), durasi (250ms), delay (0/40/80/120ms), easing yang sama. Garis grafik dan bar probabilitas berubah (250ms). Tooltip masuk dari y (4px) serta fade (125ms), bergeser ke kiri di sisi kanan plot. `prefers-reduced-motion` meniadakan hover/transform dan delay; garis/bar menjadi instan. Fade entrance (250ms) dan tooltip (125ms) tetap ada.
- **State dan akses:** koneksi awal/putus serta payload invalid memakai notice; data terakhir tetap tampil saat putus. Nilai hilang memakai `−` atau Belum tersedia. Skip link, fokus global (3px, offset 4px), fokus plot (2px, offset 6px), label kontrol, serta target utama minimum (44px) mengikuti implementasi.

Konfigurasi MQTT tetap `ws://127.0.0.1:9001`, reconnect (3000ms), timeout (5000ms), dengan subscribe `mbg/sensor`, `mbg/hasil-ml`, dan `mbg/+/status`. Ini batas integrasi, bukan token visual. Bukti tampilan tersedia di `../.impeccable/review/desktop.png` dan `../.impeccable/review/mobile.png`; angka dalam tangkapan adalah data uji, bukan nilai default aplikasi.

## Do's and Don'ts

### Do:
- **Do** gunakan token CSS sebagai sumber kebenaran dan dokumentasikan perubahan token bersama implementasi.
- **Do** pertahankan satu fokus VOC, angka tabular, kontrol keyboard, dan kedua tema.
- **Do** tampilkan state kosong/putus serta keterangan placeholder firmware dekat data terkait.

### Don't:
- **Don't** sebut ADC relatif MQ135 sebagai TVOC, ppm/ppb, atau bukti keamanan pangan.
- **Don't** tampilkan probabilitas/timer placeholder sebagai prediksi model ML terverifikasi atau hitung mundur keselamatan.
- **Don't** isi data hilang dengan angka mock, menambah command perangkat, atau mengubah konfigurasi MQTT demi tampilan.
