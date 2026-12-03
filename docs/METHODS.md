# Kaedah, Definisi Penunjuk & Kamus Data

## 1. Masa & kalendar

- Semua masa dipaparkan dalam zon **Asia/Kuala_Lumpur (UTC+8)**; disimpan sebagai ISO 8601 dengan ofset.
- **Minggu Epidemiologi (ME)** mengikut kalendar KKM: minggu bermula **Ahad** dan berakhir **Sabtu**; ME1 ialah minggu yang mengandungi 4 Januari. Tahun boleh mempunyai 52 atau 53 ME; 1–3 Januari boleh tergolong dalam ME terakhir tahun sebelumnya. Disahkan dengan laporan ME rasmi JKN (ME52–53/2025 dan ME1–6/2026).
- Sync berjadual: 0800H, 1300H, 1700H, 2330H. Laporan 2330H ditanda **SEMENTARA**.

## 2. Kad KPI dashboard

Setiap kad menggunakan penapis yang sama dengan senarai kes, jadi bilangan kad sentiasa sama dengan senarai yang dibuka. Kad berstatus menggunakan skop yang dipilih (hari ini / 7 hari / 30 hari).

| Kad | Definisi |
|---|---|
| Notifikasi hari ini / semalam / ME ini / bulan ini / tahun epid | Rekod dengan tarikh notifikasi dalam tempoh tersebut (tidak termasuk ditolak/berganda) |
| Baharu sejak sync terakhir | Rekod pertama kali diterima dalam larian sync terakhir yang berjaya |
| Menunggu pendaftaran | Status pendaftaran = belum didaftar |
| Menunggu siasatan | Didaftar, siasatan belum dimulakan |
| Tiada tindakan direkod | Tiada tarikh tindakan pertama dan kes belum selesai |
| Tertunggak | Tempoh tindakan peraturan **aktif** telah tamat dan tiada tindakan pertama |
| Notifikasi lewat | Notifikasi melebihi tempoh notifikasi peraturan aktif, diukur dari **akhir hari diagnosis** (tarikh diagnosis tanpa masa) |
| Amaran aktif / Wabak disahkan | Amaran berstatus Baharu, Diakui, Verifikasi, Disahkan / amaran yang disahkan sebagai wabak |
| Data tidak lengkap / Menunggu geokod / Selesai | Mengikut bendera kualiti data dan status siasatan |

Jika peraturan penyakit masih **draf**, tiada tempoh dikira: kes tidak dilabel tertunggak atau lewat (dipaparkan sebagai "tidak boleh dinilai"). Ini mengelakkan ambang atau tempoh rasmi yang direka.

## 3. Analisis

- **Lengkung epidemik** harian/mingguan, dengan purata bergerak 7 hari. Paksi boleh menggunakan tarikh onset, diagnosis atau notifikasi (dinyatakan pada carta).
- **Baseline sejarah**: min (± SP) kiraan ME yang sama dalam tahun sebelumnya apabila data sejarah tersedia.
- **Perubahan peratus** tidak dikira apabila tempoh rujukan bernilai sifar.
- **Kadar insiden** per 100,000 hanya dikira apabila jadual populasi rasmi dimuat naik.
- **Kadar serangan** (Pengurusan Wabak) = kes / populasi berisiko × 100, dengan selang keyakinan Wilson 95%; hanya dikira apabila denominator dimasukkan oleh pegawai.
- **Ketepatan masa**: median dan IQR jam dari diagnosis ke notifikasi, notifikasi ke pendaftaran, dan notifikasi ke tindakan pertama; peratusan dalam tempoh mengikut peraturan aktif.
- **Prestasi fasiliti**: bilangan notifikasi, % lewat (antara rekod yang boleh dinilai), median kelewatan, kelengkapan.

## 4. Early Warning Engine

Enjin menghasilkan **isyarat** untuk verifikasi. Ia tidak mengisytiharkan wabak.

| Kaedah | Ringkasan | Parameter (dalam peraturan penyakit) |
|---|---|---|
| Kes tunggal keutamaan tinggi | Setiap kes penyakit yang ditandakan "amaran kes tunggal" (contoh campak, difteria, AFP) dalam 72 jam | Bendera peraturan |
| Kluster lokaliti / institusi | ≥ N kes di lokaliti atau institusi sama dalam tetingkap T hari | min_cases, window_days |
| Kluster ruang (DBSCAN) | Jarak haversine; hanya koordinat tepat (centroid anggaran dikecualikan) | radius_m (eps), min_cases (minPts), window_days |
| Poisson | 7 hari terakhir vs λ = min kiraan 7-hari bagi 8 minggu sebelumnya (jalur pengawal 1 minggu); isyarat jika P(X ≥ x) < α | α, kiraan minimum, peringkat daerah/mukim |
| EARS C2 | Kiraan semalam vs min ± SP hari ke-3 hingga ke-9 sebelumnya; C2 = (x − μ)/σ | ambang (contoh 3) |
| Purata bergerak | 7 hari terakhir > μ + kσ daripada 8 blok minggu sebelumnya | k |
| Had sejarah | 7 hari terakhir > μ + kσ daripada tetingkap ME setara (±3 minggu) 1–3 tahun lalu (≥ 10 tetingkap) | k |
| Farrington Flexible (dipermudah) | GLM quasi-Poisson dengan trend, penyebaran berlebihan φ (Pearson), had atas pada skala kuasa 2/3; backend sahaja; perlukan 2–3 tahun data | α |

**Deduplikasi**: isyarat dengan kunci kumpulan sama atau kes bertindih mengemas kini amaran sedia ada (bukan amaran baharu). Kluster yang telah ditutup tidak dicetuskan semula tanpa kes baharu.

**Kitaran hayat amaran**: Baharu → Diakui → Dalam verifikasi → Disahkan sebagai wabak / Ditolak → Diselesaikan. Hanya Pakar Epidemiologi Daerah boleh mengesahkan wabak; ID wabak dijana dalam format WBK-SGT-TTTT-NNN.

**Had tafsiran**: isyarat statistik bergantung kepada kelengkapan dan ketepatan masa pelaporan; peningkatan kecil pada kiraan rendah perlu disahkan dengan semakan kes. Semua ambang dalam templat ialah **nilai draf untuk demo** dan mesti disahkan dengan garis panduan KKM semasa sebelum diaktifkan.

## 5. Skor kualiti data

Skor = 100 × (1 − Σ(wᵢ × pᵢ) / Σwᵢ), pᵢ = perkadaran rekod dengan isu i.

| Pemberat | Isu |
|---|---|
| 3 (kritikal) | Tiada ID notifikasi, tiada penyakit, tiada tarikh notifikasi |
| 2 (penting) | Tiada klasifikasi, tiada tarikh onset, tarikh tidak konsisten, tiada lokaliti, kemungkinan berganda |
| 1 (sokongan) | Tiada status siasatan, koordinat tidak sah, di luar daerah, geokod keyakinan rendah, menunggu geokod, data sumber lapuk (> 14 hari tanpa kemas kini bagi kes terbuka) |

## 6. Kamus data (rekod kes)

Medan berlabel **S** datang daripada sumber (eNotifikasi / import) dan tidak diubah oleh EpiWatch; **L** ialah aliran kerja tempatan EpiWatch.

| Medan | Jenis | Asal | Keterangan |
|---|---|---|---|
| id | teks | L | ID dalaman |
| case_ref | teks | L | Rujukan dipseudonimkan (HMAC) |
| notification_id | teks | S | ID notifikasi sumber (wajib) |
| disease | kod | S | Kod penyakit (contoh DENGUE, HFMD, FOOD_POISONING, TB, MEASLES) |
| case_classification | teks | S | Klasifikasi kes (disyaki / kemungkinan / disahkan) |
| age, sex, nationality | nombor / teks | S | Demografi tanpa pengenal |
| onset_date, diagnosis_date | tarikh | S | Tarikh onset dan diagnosis |
| notified_at, received_at | tarikh-masa | S | Masa notifikasi dan diterima PKD |
| facility | teks | S | Fasiliti pemberi notifikasi |
| lab_confirmed, admitted, outcome | teks | S | Pengesahan makmal, kemasukan wad, hasil |
| registration_status, registration_no, registered_at | teks / tarikh-masa | S/L | Status dan butiran pendaftaran |
| investigation_status, first_action_at, assigned_officer | teks / tarikh-masa | S/L | Siasatan, tindakan pertama, pegawai |
| mukim, locality, premise_category, institution | teks | S | Lokasi pada peringkat kawasan (tiada alamat penuh) |
| lat, lng, coord_source, geocode_confidence, geocode_verified | nombor / teks / boolean | S/L | Koordinat, sumbernya (sumber, locator dalaman, centroid lokaliti), skor keyakinan geokod dan pengesahan manual |
| outbreak_id | teks | L | Pautan ke wabak yang disahkan |
| dq_flags | senarai | L (dikira) | Bendera kualiti data, dikira semasa paparan (tidak disimpan) |
| action_documentation, investigation_completed_at, closed, closed_at | teks / tarikh-masa / boolean | L | Dokumentasi tindakan, tarikh siasatan selesai, status tutup |
| facility_type, assigned_unit, district | teks | S/L | Jenis fasiliti, unit pegawai, daerah |

Pengenal langsung (nama, No. KP, telefon, alamat, e-mel) **tidak** disimpan.
