# MBG Chamber Monitor

<!-- impeccable:product-schema 1 -->

## Platform
web

## Product Purpose
Dashboard pemantauan pengujian makanan per perangkat, menampilkan sensor, hasil klasifikasi, fase proses, dan kesehatan perangkat.

## Capabilities and Constraints
- React, TypeScript, Vite, MQTT melalui WebSocket.
- Pertahankan `ws://127.0.0.1:9001`, reconnect 3000 ms, connect timeout 5000 ms.
- Subscribe `mbg/sensor`, `mbg/hasil-ml`, dan `mbg/+/status`.
- MQ135 ditampilkan sebagai respons VOC dalam ADC, bukan TVOC atau konsentrasi ppm/ppb.
- Data kosong tidak digantikan angka mock. Probabilitas, timer, jenis makanan, dan waktu sejak dimasak hanya tersedia bila payload mengirimkannya.
- Firmware saat ini mengirim klasifikasi ambang dan probabilitas/timer placeholder; jangan menyebutnya hasil model ML terverifikasi.
- Tidak mengubah firmware atau menambah command perangkat dalam revisi desain.

## Brand Commitments
Gunakan layout referensi unggahan pengguna: putih-abu, navigasi membulat, kartu berjarak lapang, aksen ungu. Bahasa Indonesia. Grafik interaktif, animasi load dan hover memakai Framer Motion.

## Evidence on Hand
`firmware/firmware.ino`, `dashboard/src/App.tsx`. Identitas pengguna akhir di luar tim proyek belum ditetapkan.
