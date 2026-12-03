# Integrasi eNotifikasi — Mod A / B / C / D

> **Status semasa: integrasi langsung BELUM DISAHKAN.** Sambungan, kebenaran, pemetaan medan dan rekonsiliasi data dengan eNotifikasi belum diuji. EpiWatch tidak mendakwa integrasi langsung berjaya sehingga semua langkah pengesahan di bawah selesai.

Alamat yang dibekalkan dalam spesifikasi (http://enotifikasi.moh.gov.my/eNotifikasi/) menggunakan **HTTP**. Adapter EpiWatch **menolak** menghantar kelayakan melalui HTTP. Sahkan alamat HTTPS rasmi dengan pentadbir sistem.

## Prinsip (tidak boleh diubah)

- Baca-sahaja. EpiWatch tidak mengubah, memadam, mendaftar atau mengemas kini rekod dalam eNotifikasi.
- Kelayakan hanya di pelayan (fail persekitaran / pengurus rahsia). Tidak pernah di frontend, kod sumber, repositori awam atau storan pelayar.
- Tiada pintasan CAPTCHA, MFA atau kawalan akses. Tiada endpoint, struktur pangkalan data atau pemilih halaman yang diteka.
- Satu cubaan log masuk bagi setiap larian. Kegagalan pengesahan mengunci adapter selama ENOTIFIKASI_LOCKOUT_HOURS (lalai 24 jam) untuk mengelakkan akaun pegawai dikunci.
- Hanya rekod dalam skop akses pegawai yang dibenarkan dan dalam daerah Segamat.
- Kegagalan pengambilan data tidak pernah dilaporkan sebagai sifar kes: data terakhir dikekalkan dan amaran data lapuk dipaparkan.

## Mod

| Mod | Penerangan | Bila digunakan | Status |
|---|---|---|---|
| A | API / eksport rasmi sistem-ke-sistem (HTTPS, token) | Selepas pentadbir eNotifikasi membekalkan endpoint, skema pengesahan dan nama medan rasmi | Adapter sedia; menolak berjalan tanpa konfigurasi lengkap |
| B | Automasi pelayar baca-sahaja (Playwright) menggunakan akaun pegawai yang dibenarkan | Hanya selepas kelulusan **bertulis** pentadbir sistem eNotifikasi / KKM | Adapter berkawal; dimatikan secara lalai |
| C | Import manual fail eksport yang dibenarkan (.xlsx / .csv / .json) | Sementara menunggu Mod A/B; juga sebagai sandaran | Siap; mod lalai produksi |
| D | Data sintetik untuk demo, latihan & ujian | Demo awam, UAT, latihan | Siap |

Pilih mod melalui DATA_SOURCE_MODE dalam fail persekitaran pelayan.

## Mod A — konfigurasi

| Pemboleh ubah | Sumber nilai |
|---|---|
| ENOTIFIKASI_INTEGRATION_ENABLED | true hanya selepas kelulusan |
| ENOTIFIKASI_API_BASE_URL | URL HTTPS rasmi daripada pentadbir sistem |
| ENOTIFIKASI_API_NOTIFICATIONS_PATH | Laluan endpoint rasmi (tidak diteka) |
| ENOTIFIKASI_API_TOKEN | Token/kunci yang dikeluarkan secara rasmi (pengurus rahsia) |
| ENOTIFIKASI_FIELD_MAP_FILE | Fail JSON pemetaan medan yang disahkan |

Adapter memanggil endpoint dengan julat masa (since / until) dan kod daerah, mengesahkan semua medan sumber yang dipetakan wujud, dan berhenti dengan selamat jika format berubah.

## Mod B — syarat pengaktifan

Semua syarat mesti dipenuhi; jika tidak, adapter enggan berjalan:

1. DATA_SOURCE_MODE=B dan ENOTIFIKASI_INTEGRATION_ENABLED=true.
2. ENOTIFIKASI_APPROVAL_REF mengandungi rujukan surat/e-mel kelulusan bertulis pentadbir sistem.
3. ENOTIFIKASI_URL bermula dengan https://.
4. ENOTIFIKASI_USERNAME / ENOTIFIKASI_PASSWORD akaun yang dibenarkan, disimpan di pelayan sahaja.
5. ENOTIFIKASI_SELECTORS_FILE: pemilih halaman yang **disahkan bersama pentadbir sistem** (templat kosong: backend/config/enotifikasi_selectors.example.json).
6. ENOTIFIKASI_FIELD_MAP_FILE: pemetaan lajur eksport kepada medan EpiWatch (templat kosong: backend/config/enotifikasi_field_map.example.json).
7. Pakej pilihan dipasang: requirements-playwright.txt dan pelayar Chromium Playwright.

Tingkah laku keselamatan: berhenti jika CAPTCHA/OTP dikesan, jika struktur halaman log masuk berubah, jika log masuk gagal (adapter dikunci), atau jika lajur eksport berubah. Fail eksport disimpan dalam direktori sementara dan dipadam selepas dibaca.

## Templat fail

Fail contoh dalam backend/config mempunyai nilai kosong dengan sengaja. Salin ke lokasi pelayan (contoh /etc/epiwatch/), isi bersama pentadbir sistem, dan **jangan** komit versi yang diisi ke repositori (ditapis oleh .gitignore).

Pemetaan medan: kunci = medan EpiWatch, nilai = nama lajur tepat dalam eksport/API sumber. Medan wajib: notification_id, disease, notified_at. Lajur pengenal peribadi (nama, No. KP, telefon, alamat, e-mel) tidak dipetakan dan diabaikan secara automatik.

## Langkah pengesahan sebelum mendakwa integrasi langsung

1. Ujian sambungan HTTPS (sijil sah, tiada amaran).
2. Kebenaran: akaun / token dalam skop daerah yang betul sahaja.
3. Pemetaan medan disemak satu persatu bersama pentadbir sistem; format tarikh dan zon masa disahkan.
4. Larian ujian dalam persekitaran UAT; semak log larian (rekod diambil, baharu, dikemas kini, berganda, ralat).
5. Rekonsiliasi harian kiraan EpiWatch dengan laporan eNotifikasi selama sekurang-kurangnya 2 minggu (termasuk notifikasi 2330H–2400H).
6. Rekod keputusan dan tandatangan dalam senarai semak keselamatan (docs/SECURITY_GOVERNANCE_CHECKLIST.md, bahagian E).
