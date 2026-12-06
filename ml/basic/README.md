# MBG-ML: Deteksi Dini Makanan Basi (IoT)

> **Data saat ini sepenuhnya sintetis.** Metrik hanya membuktikan pipeline berjalan, bukan performa nyata.

## Cara Menjalankan

### Google Colab / VS Code Notebook
1. Unggah repo atau buka dari Drive.
2. Buka mbg_ml.ipynb, lalu **Run All**.
3. Output: `ML/model.pkl`, `ML/features.json`, `ML/data/synthetic.csv`, `ML/reports/`

### Skrip baris perintah (lama, masih bisa dipakai)
`ash
pip install -r requirements.txt
`

## Skema Data (CSV)
| Kolom | Tipe | Keterangan |
|---|---|---|
| timestamp | ISO 8601 | Waktu pembacaan |
| session_id | str | ID unik per sesi |
| food_type | str | nasi / ayam / sayur |
| minutes_since_cooked | int | Menit sejak dimasak |
| temp_food_c | float | Suhu makanan (°C) |
| temp_air_c | float | Suhu udara chamber (°C) |
| humidity_pct | float | Kelembaban (%) |
| gas_mq135 | float | Nilai ADC MQ-135 |
| gas_baseline | float | Nilai gas saat purge |
| tvoc_sgp30 | float | TVOC ppb (boleh NaN) |
| label | int | 0=Aman, 1=Waspada, 2=Basi |

## Aturan Labeling Sintetis
- **Aman (0):** kumulatif menit di zona bahaya (5–60 °C) < 120 menit DAN pembusukan laten rendah (< 35 satuan).
- **Waspada (1):** 120–240 menit di zona bahaya ATAU pembusukan sedang (35–75).
- **Basi (2):** > 240 menit di zona bahaya ATAU pembusukan tinggi (> 75).
- **Label noise 4 %:** label bisa dibalik ke kelas tetangga di dekat batas keputusan (seed tetap agar reproducible).

## Pemilihan Model
Gerbang: **recall Basi ≥ 0.90**, lalu **macro F1 tertinggi**. Jika tidak ada kandidat lolos gerbang, pilih recall Basi tertinggi (peringatan akan ditampilkan di notebook).

## Inference (dipakai skrip MQTT)
`python
from inference import load_model, predict
model = load_model("ML/model.pkl")
result = predict(window_df, model)
# {"label": 2, "name": "Basi", "proba": {...}, "warming_up": False}
`

## Asumsi Teknis
- Interval sampling: 5 menit (SAMPLE_INTERVAL_MIN).
- Slope gas/TVOC dihitung atas jendela 1 jam terakhir (maks. 12 sampel ke belakang).
- Override aman: minutes_in_danger_zone > 240 → status minimal Waspada.
- warming_up=True jika riwayat < 13 baris (< 1 jam); prediksi tetap diberikan, tidak crash.
- 20% sesi disimpan di kulkas (4–8 °C), merata per jenis makanan; tetap mengikuti aturan labeling.
- Laju pembusukan bergantung jenis makanan: ayam > nasi > sayur.
- XGBoost opsional: dipakai jika xgboost terinstal, dilewati tanpa error jika tidak.
- Split evaluasi: StratifiedGroupKFold(5) dengan stratifikasi ood_type; split per sesi, bukan per baris.


