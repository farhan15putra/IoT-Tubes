## Desain visual (MENGGANTIKAN bagian "Desain visual" sebelumnya)

### Arah
Referensi: dashboard bento terang. Satu panel putih besar di atas latar abu, berisi kartu bulat berbagai
ukuran, angka besar, chip delta kecil, segmented tabs berbentuk pill, tombol pill hitam, rail ikon di kiri.
Tiru GAYA-nya saja. Jangan menyalin teks, foto, ikon, atau logo dari referensi.
Palet brand: Black #000000, Lime Green #C7FF00, White #FFFFFF.

### Token (styles/tokens.css, light default + dark, ikuti prefers-color-scheme + toggle manual)
Light:  --bg #ECEDEF  --panel #FFFFFF  --card #F4F4F5  --card-dark #0B0B0C  --text #000000
        --muted #6B6B72  --border #E2E2E6
Dark:   --bg #0A0A0B  --panel #111112  --card #1A1A1C  --text #FFFFFF  --muted #9A9AA2  --border #2A2A2E
Hijau Lime dipakai sebagai warna aksen utama dan status: #C7FF00. Jangan gunakan warna status hijau/amber sebagai warna kartu, progress bar, atau teks utama.
Satu indikator kecil boleh memakai warna terang untuk menunjukkan kondisi aktif/terhubung; indikator ini tidak menjadi warna status utama.
Aturan teks: PUTIH di atas hijau lime dan HITAM di atas putih/abu muda.
Hijau Lime dipakai pada status, aksen brand tipis (logo), dan elemen aktif penting. Jangan dipakai berlebihan pada seluruh tombol atau elemen umum.
Radius: panel 28px, kartu 22px, chip dan pill 999px. Bayangan sangat tipis. Jarak grid 12-16px.
Di dark mode, elemen hijau lime kecil diberi outline putih tipis agar tetap terbaca.

### Tipografi
Manrope (fallback Inter, lalu system font). Judul 700-800, angka metrik 600 dengan tabular-nums,
label kecil 12-13px warna muted. Judul halaman dua-tone seperti referensi: "Chamber" muted + "Monitor" hitam.

### Layout desktop (>= 1024 px)
Panel putih besar (radius 28) di atas latar abu:
- Rail ikon kiri: logo kecil, Live, Tren, toggle tema.
- Top bar: judul dua-tone + badge ikon kecil. Di kanan, satu pill toolbar berisi ConnectionBadge,
  tanggal/jam, dan segmented rentang (30 mnt | 2 jam | Semua).
- Bento grid 12 kolom:
  1. Hero Status (5 kol, 2 baris): kartu gelap bergaya referensi. Label kecil dengan ikon kotak,
     kata status sangat besar (AMAN/WASPADA/BASI) + ikon, tiga bar probabilitas tipis, baris info
     (jenis makanan, sesi, lama sejak dimasak), chip "Kalibrasi" (warming_up) dan "Dinaikkan timer zona
     bahaya" (danger_override). Warna per status: Aman = kartu gelap + aksen hijau lime, Waspada = kartu gelap +
     aksen hijau lime, Basi = seluruh kartu burgundy (gradient halus #6D001A ke #3A000D, teks putih).
  2. Kartu grafik (7 kol, 2 baris): segmented chips seperti referensi (Gas | Suhu | Kelembapan),
     angka terbaru besar + chip delta, bar chart. Batang terbaru berwarna status, batang lain hitam
     (abu terang di dark), dengan tooltip bubble di batang terbaru.
  3. DangerTimer (4 kol): ring besar progres menit di zona bahaya terhadap batas 240 menit.
     Warna berubah: > 50% amber, > 90% hijau lime (#C7FF00).
  4. Tile metrik (masing-masing 2-3 kol): suhu makanan, suhu udara, kelembapan, gas delta, TVOC
     (hilang jika null, grid menyesuaikan). Isi tile: label + ikon kotak kecil, angka besar + satuan muted,
     chip delta (panah naik/turun + selisih dari pembacaan sebelumnya).
  5. PhaseBadge (3 kol): ikon animatif per fase (lihat animasi).
  6. Strip disclaimer tipis di bawah: "Peringatan dini, bukan pengganti uji laboratorium."
TrendsView memakai gaya yang sama: kartu grafik besar bersegmented chips, strip waktu berwarna status.

### Layout mobile (< 1024 px)
Grid 2 kolom. Hero status penuh lebar di atas, lalu DangerTimer penuh lebar, lalu tile metrik 2 kolom,
lalu grafik mini. Navigasi: bottom tab pill mengambang (Live, Tren) dengan indikator yang bergeser.
Top bar ringkas (judul, ConnectionBadge, tema).

### Aksesibilitas
Status selalu warna + ikon + teks. Kontras AA. Focus ring hitam 2px (putih di dark). Target sentuh >= 44px.

## Animasi (GSAP)
Pakai gsap, dibungkus gsap.context per komponen dan di-revert saat unmount. Jangan memakai library animasi
lain bersamaan.
1. Masuk halaman (sekali saja): kartu bento muncul dari y 24, opacity 0, scale 0.98 ke normal,
   durasi ~0.6s, ease power3.out, stagger 0.06. Tidak diulang tiap ada pesan MQTT.
2. Count-up angka: nilai metrik di-tween ke nilai baru (~0.6s, snap ke 1 desimal). Maksimal satu tween per
   tile per detik agar tidak berkedip.
3. Pergantian status: warna latar hero bertransisi ~0.6s, kata status bertukar dengan slide/clip,
   ring aksen berdenyut sekali. Pada Basi: glow hijau lime berdenyut pelan (loop), dan banner muncul.
4. DangerTimer: stroke-dashoffset ring dianimasikan, warna diinterpolasi sesuai persentase.
5. PhaseBadge: Purge = ikon kipas berputar, Sampling = partikel gas naik pelan, Membaca = pulse
   pada ikon sensor.
6. ConnectionBadge: titik hijau berdenyut saat terhubung, abu saat data tidak terbaru.
7. Grafik: ECharts animasi bar tumbuh saat load (~800ms, cubicOut), batang terbaru ditandai.
8. Hover/press: kartu naik 2px saat hover (desktop), pill menekan ke scale 0.97 saat ditekan.
9. Pindah halaman Live dan Tren: crossfade + geser tipis. Indikator tab pill bergeser halus.
Aturan performa: animasikan hanya transform, opacity, warna, dan stroke-dashoffset. Jangan animasi
width, height, top, left. Tampil mulus di Android menengah.
Reduced motion: dengan gsap.matchMedia(), jika prefers-reduced-motion aktif, matikan semua gerak
kecuali fade singkat dan ganti denyut dengan perubahan warna statis.

## Tambahan Definition of Done
- Tampilan mengikuti arah bento di atas dan palet brand, di light dan dark, pada 360x800 dan 1280x800.
- Animasi berjalan halus, tidak berulang berlebihan saat data masuk, dan menghormati reduced motion.
- Status Basi jelas terbaca (hijau lime accent atau burgundy + ikon + teks) tanpa bergantung pada warna saja.