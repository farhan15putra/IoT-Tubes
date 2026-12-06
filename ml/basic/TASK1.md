# BRIEF: Modul ML untuk Sistem IoT Deteksi Dini Makanan Basi (MBG)

## Konteks
Proyek kampus: chamber kecil berisi ESP32 + sensor (gas MQ-135 dan/atau SGP30, 2x DS18B20, DHT22, RTC) yang
membaca kondisi makanan. Model ML (supervised classification) menentukan status: Aman (0), Waspada (1), Basi (2).
Model dijalankan di LAPTOP (Python), bukan di ESP32. Hardware belum ada, jadi semua data awal SINTETIS.
Tujuan tahap ini: pipeline lengkap yang siap dipakai ulang, nanti cukup ganti CSV sintetis dengan data asli.
Ini demo pipeline, bukan klaim akurasi nyata. Jangan menulis klaim performa di komentar atau README seolah
model sudah valid di dunia nyata.

## Struktur repo
mbg-ml/
  README.md
  requirements.txt
  config.py            # konstanta: nama kolom, urutan fitur, ambang, seed
  src/
    schema.py          # definisi kolom + validasi dataframe
    synth.py           # generator data sintetis
    features.py        # feature engineering (fungsi murni, terpisah)
    train.py           # training + evaluasi + simpan model
    evaluate.py        # metrik, confusion matrix, plot
    predict.py         # fungsi predict() untuk dipakai skrip inference MQTT nanti
  data/                # CSV hasil generate (jangan commit file besar)
  models/              # model.pkl + features.json
  reports/             # gambar dan tabel hasil evaluasi

## Skema data (kolom CSV, harus identik dengan yang dikirim firmware nanti)
timestamp (ISO8601), session_id, food_type (nasi/ayam/sayur), minutes_since_cooked,
temp_food_c, temp_air_c, humidity_pct, gas_mq135 (nilai ADC 0-4095, float),
tvoc_sgp30 (ppb, BOLEH NaN karena opsi sensor belum diputuskan), label (0/1/2).
Satu baris = satu pembacaan hasil siklus chamber (purge, sampling, baca), interval 5 menit. Nilai ini wajib berasal dari `config.py` sebagai `SAMPLE_INTERVAL_MIN = 5`.
Tambahan kolom gas_baseline (nilai gas saat purge/udara bersih) per baris, karena fitur utama berbasis selisih.

## Tugas 1: generator data sintetis (src/synth.py)
- Generate 45 sesi (15 per jenis makanan), tiap sesi 24-48 jam.
- Suhu: makanan mulai 60-70 C (baru masak), turun eksponensial menuju suhu ruang (27-32 C), tambah noise kecil.
  20% sesi disimpan di kulkas (4-8 C), dibagi rata per jenis makanan. Sesi kulkas tetap mengikuti aturan labeling dan tidak otomatis Aman.
- Gas: baseline + komponen pembusukan. Pembusukan mengikuti kurva logistik (lag lama, lalu naik cepat),
  lajunya bergantung suhu (makin hangat makin cepat) dan jenis makanan:
  ayam: gas naik tinggi dan cepat; nasi: sedang; sayur: lambat.
- Tambah noise sensor, drift baseline pelan antar sesi (efek MQ-135), dan sesekali outlier.
- tvoc_sgp30: secara default dikorelasikan dengan gas_mq135 plus noise sendiri. Sediakan flag `--no-tvoc` agar data dapat digenerate tanpa kolom ini.
- Label ditentukan oleh aturan yang jelas dan terdokumentasi, kombinasi:
  waktu di zona bahaya (5-60 C) kumulatif, dan tingkat pembusukan laten per sesi.
  Contoh: Aman = kumulatif zona bahaya < 2 jam dan pembusukan rendah; Waspada = 2-4 jam atau pembusukan sedang;
  Basi = > 4 jam atau pembusukan tinggi. Tulis aturannya di README.
- Label noise 3-5%: balik label ke kelas tetangga, terutama dekat batas Aman/Waspada dan Waspada/Basi. Seed tetap (config.SEED) agar reproducible. Simpan ke data/synthetic.csv.

## Tugas 2: feature engineering (src/features.py)
Fungsi murni, input DataFrame per sesi terurut waktu, output DataFrame fitur. Harus bisa dipakai ulang oleh
predict.py saat inference streaming, jadi hindari pemakaian data masa depan (tidak boleh ada look-ahead).
Fitur:
1. gas_delta = gas_mq135 - gas_baseline
2. gas_slope_per_hour = laju kenaikan gas_delta pada jendela 1 jam terakhir (regresi linear)
3. temp_food_c, temp_air_c, temp_diff = temp_food_c - temp_air_c
4. humidity_pct
5. minutes_in_danger_zone = menit kumulatif suhu makanan di 5-60 C (reset per sesi)
6. minutes_since_cooked
7. food_type (one-hot)
8. tvoc_delta dan tvoc_slope_per_hour (hanya jika kolom tvoc ada, jika tidak, dilewati tanpa error)
Urutan dan nama fitur disimpan di models/features.json dan config.py (sumber tunggal kebenaran).

## Tugas 3: training dan evaluasi (src/train.py, src/evaluate.py)
- Split WAJIB per sesi dengan `StratifiedGroupKFold` 5 fold, stratifikasi `food_type`. Jika tidak tersedia, gunakan `GroupKFold`. Dilarang split acak per baris. Tuning hiperparameter hanya di dalam train fold memakai inner group split; fold uji tidak boleh disentuh.
- Jalankan evaluasi dua konfigurasi: dengan TVOC dan tanpa TVOC. Gabungkan hasil keduanya ke `reports/metrics.csv`.
- Model yang dibandingkan:
  a. Baseline threshold: aturan sederhana pada gas_delta dan minutes_in_danger_zone (ambang di config.py)
  b. Decision Tree (max_depth dibatasi)
  c. Random Forest (n_estimators dan max_depth dari tuning kecil)
  d. Opsional: XGBoost jika tersedia; jika tidak terpasang, lewati tanpa menambah dependency dan catat di README serta log.
- Tangani ketidakseimbangan kelas jika ada (class_weight='balanced').
- Metrik: accuracy, precision/recall/F1 per kelas, macro F1, confusion matrix. Beri perhatian khusus pada
  recall kelas Basi (kesalahan paling berbahaya = Basi terbaca Aman); laporkan jumlah kasus itu secara eksplisit untuk setiap model, beserta rata-rata dan standar deviasi antar fold.
- Pemilihan model memakai gerbang recall kelas Basi >= 0.90, lalu macro F1 tertinggi. Jika tidak ada kandidat lolos, pilih recall Basi tertinggi dan tulis peringatan di README. Tie-breaker: jumlah kasus Basi terbaca Aman paling sedikit.
- Evaluasi tambahan: hasil per food_type.
- Feature importance untuk Random Forest (plot bar).
- Simpan ke reports/: confusion_matrix_*.png, feature_importance.png, metrics.csv (tabel perbandingan model).
- Simpan model terbaik ke models/model.pkl (joblib) + models/features.json + models/meta.json
  (tanggal, seed, sumber data, apakah data sintetis).

## Tugas 4: fungsi inference (src/predict.py)
- load_model() dan predict(window_df) -> dict {label: 0/1/2, name: "Aman/Waspada/Basi", proba: {...}}.
- window_df berisi riwayat pembacaan terakhir satu sesi (cukup untuk hitung slope 1 jam). Pakai fungsi dari
  features.py yang sama, jangan menulis ulang rumus.
- Override aman: jika minutes_in_danger_zone > 240 maka status minimal Waspada, terlepas dari output model.
- Tangani input kurang (data belum cukup 1 jam): kembalikan status dengan flag "warming_up", jangan crash.

## Aturan kerja
- Python 3.10+, pandas, numpy, scikit-learn, matplotlib, joblib. requirements.txt dengan versi.
- Seed tetap, hasil harus reproducible. Satu perintah menjalankan semuanya:
  python -m src.synth && python -m src.train
- Tulis unit test singkat (pytest) untuk: validasi skema, features.py (tanpa look-ahead), dan predict() pada
  input pendek.
- README berisi: cara menjalankan, penjelasan skema, aturan labeling sintetis, catatan jelas bahwa data saat ini sintetis sehingga metrik hanya menunjukkan pipeline berjalan, dan bagian **Asumsi** yang memuat seluruh keputusan teknis di atas.
- Jangan membuat asumsi diam-diam: jika ada keputusan desain yang belum jelas, tulis di README bagian "Asumsi".

## Definition of Done tahap ini
- Perintah di atas jalan dari nol tanpa error.
- reports/ berisi tabel perbandingan model, confusion matrix, dan feature importance.
- predict() bisa dipanggil dengan sample window dan mengembalikan status + probabilitas.
- Mengganti data/synthetic.csv dengan CSV berskema sama tidak butuh mengubah kode.

## Tahap berikutnya (JANGAN dikerjakan sekarang, hanya jadi acuan agar desain kompatibel)
1. Skrip inference MQTT (paho-mqtt): subscribe mbg/chamber1/sensor, panggil predict(), publish ke
   mbg/chamber1/status.
2. Dashboard Vue 3 + Vite (mqtt.js over WebSocket), responsif untuk desktop dan Android (PWA).
3. Penyimpanan riwayat (SQLite) + API FastAPI, bot Telegram.