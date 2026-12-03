# Senarai Semak Ujian Penerimaan Pengguna (UAT)

Penguji: Pakar Epidemiologi Daerah, MO CDC, PPKA, Pegawai Kesihatan Daerah, Pentadbir Sistem. Gunakan **data sintetik** atau persekitaran ujian yang diluluskan.

| # | Senario | Jangkaan | Lulus? |
|---|---|---|---|
| 1 | Log masuk setiap peranan; MFA untuk peranan yang diwajibkan | Menu & fungsi mengikut peranan | |
| 2 | 5 cubaan kata laluan salah | Akaun dikunci 15 minit | |
| 3 | Sesi melahu >30 minit | Perlu log masuk semula | |
| 4 | Header: tarikh, hari, masa, ME, tahun epid, sync terakhir & seterusnya | Betul ikut waktu Malaysia & kalendar ME KKM | |
| 5 | Klik setiap 16 kad KPI | Senarai kes ditapis; bilangan sama dengan kad | |
| 6 | Tukar skop KPI (hari ini / 7 / 30 hari) | Kiraan berubah; definisi jelas | |
| 7 | Kemas Kini Sekarang | Larian manual direkod: baharu, dikemas kini, berganda, tempoh | |
| 8 | Simulasi kegagalan sumber (demo) / matikan sumber (ujian) | Amaran data lapuk; data terakhir dikekalkan; tiada kiraan sifar palsu | |
| 9 | Penjadual 0800H/1300H/1700H/2330H berjalan semasa dashboard ditutup | Larian berjadual dalam Sejarah Synchronisation | |
| 10 | Notifikasi lewat malam (23:45) | Masuk pada sync 0800H & dinyatakan dalam laporan | |
| 11 | Daftar kes, mula siasatan, rekod tindakan, sahkan tiada tindakan, tutup kes | Rekod tempatan + jejak audit; eNotifikasi tidak diubah | |
| 12 | Kes melebihi tempoh peraturan aktif | Muncul di Kes Tertunggak; susunan tertunggak paling lama | |
| 13 | 3 kes HFMD institusi sama dalam 48 jam (data ujian) | Pop-up amaran; status menunggu verifikasi | |
| 14 | Kes baharu menyertai kluster yang sama | Amaran sedia ada dikemas kini, bukan amaran berganda | |
| 15 | Kitaran amaran oleh MO CDC hingga "Dalam verifikasi"; cubaan sahkan wabak | Ditolak (hanya Pakar Epidemiologi) | |
| 16 | Pakar Epidemiologi sahkan wabak | ID wabak dijana; kes dikaitkan; muncul di Pengurusan Wabak | |
| 17 | Kadar serangan tanpa denominator | Tidak dikira; mesej jelas | |
| 18 | Analisis: tukar definisi tarikh (onset vs notifikasi) | Nota tafsiran berubah; tiada % palsu jika tempoh lepas 0 | |
| 19 | Prestasi fasiliti: rekod tanpa tarikh diagnosis | Tidak dikira lewat ("tidak boleh dinilai") | |
| 20 | Peta GIS: titik, heatmap, agregat, satelit, penampan, GeoJSON sempadan | Berfungsi; centroid anggaran dilabel; PKD hanya agregat | |
| 21 | Laporan harian 2330H | Ditanda SEMENTARA; 9 bahagian BM lengkap | |
| 22 | Penjana WhatsApp → Salin | Teks agregat sahaja, tiada pengenal | |
| 23 | Eksport Excel/CSV/PDF | Ikut kebenaran peranan; tercatat dalam log audit | |
| 24 | Import CSV/Excel dengan lajur nama/No. KP & baris berganda | Lajur pengenal diabaikan; berganda ditanda; pratonton & pemetaan | |
| 25 | Peraturan penyakit: sunting sebagai Pentadbir Sistem; luluskan sebagai Pakar Epid | Status draf/aktif dihormati; kelulusan direkod | |
| 26 | BM ↔ EN, mod gelap/cerah | Antara muka bertukar dengan betul | |
| 27 | Pasang PWA di Android & iPhone | Ikon skrin utama; tetingkap penuh | |
| 28 | Tahun epid bertukar (contoh 1–3 Jan) | ME 52/53 tahun sebelumnya digunakan dengan betul | |

Tandatangan penerimaan: ____________________ Tarikh: __________
