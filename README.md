# EpiWatch PKD
### District Epidemiological Surveillance & Early Warning System — PKD Segamat, Johor

*Detect Early. Respond Rapidly. Protect the Community.* · *Kesan Awal. Bertindak Pantas. Lindungi Komuniti.*

> **Sistem sokongan keputusan tambahan.** EpiWatch PKD tidak menggantikan sistem rasmi eNotifikasi KKM dan tidak mengisytiharkan wabak secara automatik. Amaran awal ialah isyarat surveilans yang memerlukan verifikasi oleh pegawai kesihatan awam yang diberi kuasa.

## Aplikasi (iPhone & Android)

**https://syaifularis.github.io/epiwatch-pkd/**

### Mod Data Sebenar (eNotifikasi)

1. Log masuk eNotifikasi dengan akaun anda sendiri dan eksport senarai notifikasi PKD Segamat (Excel/CSV; sebaiknya 1–2 tahun untuk baseline).
2. Buka aplikasi → **Mula — Data Sebenar** → muat naik fail. Dashboard, pop-up kemungkinan wabak, kes belum daftar / belum tindakan / tertunggak, laporan harian BM dan peta ESRI (latitud/longitud setiap kes) dikira serta-merta.
3. Kali pertama: Pakar Epidemiologi menyemak dan mengaktifkan peraturan penyakit (menu Tetapan Surveillance Rules).
4. Ulang muat naik pada 0800H, 1300H, 1700H dan 2330H — aplikasi memaparkan peringatan apabila slot berlalu.

Data diproses **dalam peranti itu sahaja**: tiada rekod dihantar ke GitHub atau mana-mana pelayan, tiada rekod disimpan dalam storan pelayar, dan data dibuang apabila aplikasi ditutup. Lajur nama, No. KP, telefon dan alamat diabaikan secara automatik. EpiWatch tidak meminta atau menyimpan kata laluan eNotifikasi.

Penarikan automatik terus dari eNotifikasi 4 kali sehari memerlukan versi pelayan (backend) dipasang dalam rangkaian KKM dengan kelulusan bertulis pentadbir eNotifikasi — lihat [docs/ENOTIFIKASI_INTEGRATION.md](docs/ENOTIFIKASI_INTEGRATION.md).

### Mod Demo / latihan

- Rekod **DATA SINTETIK** dijana dalam pelayar; pilih peranan (Pakar Epidemiologi, MO CDC, PPKA, PKD, Pentadbir Sistem) untuk melihat kawalan akses.
- Pasang sebagai aplikasi pada skrin utama: lihat [docs/PWA_INSTALL.md](docs/PWA_INSTALL.md).

## Status pelaksanaan

| Komponen | Status |
|---|---|
| Frontend PWA (React + TypeScript + Tailwind), 16 menu, BM/EN, mod gelap/cerah | Siap — mod demo & mod API |
| Dashboard 16 KPI boleh klik (bilangan selaras dengan senarai kes) | Siap |
| Senarai kes, aliran kerja tempatan, jejak audit, masa berlalu masa nyata | Siap |
| Analisis epidemiologi (lengkung epidemik, baseline, ME, umur/jantina/mukim/fasiliti, ketepatan masa) | Siap |
| Early Warning Engine (peraturan, Poisson, EARS C2, purata bergerak, had sejarah, Farrington ringkas, DBSCAN) | Siap |
| Pop-up amaran & kitaran hayat (Baharu, Diakui, Verifikasi, Disahkan/Ditolak, Diselesaikan) | Siap |
| Peta ESRI ArcGIS (titik, heatmap, agregat, penampan, basemap jalan/satelit, sempadan GeoJSON) | Siap |
| Laporan harian BM (2330H = sementara), mingguan, penjana WhatsApp, arkib | Siap |
| Eksport Excel/CSV/PDF dengan kawalan peranan & log audit | Siap |
| Backend FastAPI + PostgreSQL/PostGIS, RBAC 5 peranan, CSRF, sesi tamat, kunci akaun, MFA (TOTP) | Siap |
| Penjadual 0800H, 1300H, 1700H, 2330H (Asia/Kuala_Lumpur) di pelayan | Siap |
| Mod D (demo), Mod C (import Excel/CSV/JSON/HTML-xls) & Mod Data Sebenar dalam peranti | Siap |
| Mod A (API rasmi) | Adapter sedia — **menunggu endpoint, token & pemetaan medan rasmi** |
| Mod B (automasi baca-sahaja Playwright) | Adapter berkawal — **TIDAK aktif tanpa kelulusan bertulis pentadbir eNotifikasi** |
| Integrasi langsung eNotifikasi | **Belum disahkan** (sambungan, kebenaran, pemetaan medan & rekonsiliasi) |
| Peraturan penyakit | Dibekalkan sebagai **draf belum disahkan**; tiada ambang/tempoh rasmi direka |
| Sempadan mukim, populasi denominator | Perlu data rasmi (muat naik GeoJSON / jadual population) |

## Seni bina

- Sumber data: eNotifikasi (Mod A/B, selepas kelulusan), import manual (Mod C), demo sintetik (Mod D), melalui adapter baca-sahaja.
- Sync service + APScheduler: 0800H/1300H/1700H/2330H waktu Malaysia, kunci anti-pertindihan, cubaan semula terkawal.
- PostgreSQL + PostGIS: rekod sumber, versi perubahan, aliran kerja tempatan, log audit.
- Enjin: Early Warning, analitik, laporan BM, kualiti data, geokod (ArcGIS Enterprise / locator dalaman).
- FastAPI (RBAC, CSRF, sesi, MFA, eksport berlog) di belakang nginx (HTTPS, CSP).
- PWA React untuk desktop, tablet, Android dan iPhone.

## Struktur repositori

| Folder | Kandungan |
|---|---|
| frontend | PWA React + TS + Tailwind (mod demo dalam pelayar & mod API); src/engine = enjin analitik/EWS/laporan; src/demo = penjana data sintetik |
| backend | FastAPI, SQLAlchemy, penjadual, adapter sumber, ujian pytest |
| docs | pemasangan, pelaksanaan, PWA, keselamatan, UAT, integrasi, kaedah |

## Mula pantas

- Demo frontend sahaja: dalam folder frontend jalankan npm install kemudian npm run dev.
- Backend tempatan dengan data sintetik: lihat [docs/INSTALL.md](docs/INSTALL.md).
- Produksi (Docker, infrastruktur KKM yang diluluskan): lihat [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Ujian

- Backend (pytest, 20 ujian): kalendar ME KKM, EWS (kluster, kes tunggal, Poisson, DBSCAN, Farrington, deduplikasi), penjadual, RBAC, CSRF, kunci akaun, rekonsiliasi KPI dengan senarai kes, kegagalan sync (data dikekalkan, amaran data lapuk), import, laporan 2330H.
- Frontend: typecheck dan build.
- GitHub Actions (CI) menjalankan kedua-duanya pada setiap push.

## Dokumentasi

| Dokumen | Kandungan |
|---|---|
| [INSTALL.md](docs/INSTALL.md) | Pemasangan Windows & Linux |
| [DEPLOYMENT.md](docs/DEPLOYMENT.md) | Docker Compose, HTTPS, migrasi, sandaran & pemulihan |
| [PWA_INSTALL.md](docs/PWA_INSTALL.md) | Pasang di Android & iPhone |
| [ENOTIFIKASI_INTEGRATION.md](docs/ENOTIFIKASI_INTEGRATION.md) | Mod A/B/C/D, syarat kelulusan, pemetaan medan |
| [METHODS.md](docs/METHODS.md) | Definisi penunjuk, kalendar ME, kaedah EWS, kamus data |
| [SECURITY_GOVERNANCE_CHECKLIST.md](docs/SECURITY_GOVERNANCE_CHECKLIST.md) | Senarai semak keselamatan & tadbir urus data |
| [UAT_CHECKLIST.md](docs/UAT_CHECKLIST.md) | Senarai semak ujian penerimaan pengguna |

## Keselamatan & kerahsiaan

- Jangan sekali-kali memuat naik rekod pesakit sebenar, kelayakan, alamat, koordinat tepat, kuki sesi atau sandaran pangkalan data ke GitHub, Claude.ai atau perkhidmatan luar yang tidak diluluskan.
- Kelayakan eNotifikasi hanya disimpan di pelayan (fail persekitaran / pengurus rahsia), tidak pernah di frontend.
- Service worker hanya cache aset aplikasi; respons API (data pesakit) tidak pernah di-cache.
- Repositori ini awam dan hanya mengandungi kod serta data sintetik. Untuk produksi, gunakan repositori peribadi yang diluluskan.
