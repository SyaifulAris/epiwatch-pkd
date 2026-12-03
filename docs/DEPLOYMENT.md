# Panduan Pelaksanaan (Deployment)

Sasaran: infrastruktur KKM yang diluluskan atau hosting peribadi yang dibenarkan. **GitHub Pages hanya untuk demo** — laman statik tidak boleh menjalankan synchronisation berjadual di pelayan atau mengurus kelayakan pangkalan data dengan selamat.

## 1. Komponen (docker-compose.yml)

| Perkhidmatan | Peranan |
|---|---|
| db | PostgreSQL 16 + PostGIS 3.4 (volum dbdata) |
| backend | FastAPI (API sahaja; penjadual dimatikan) |
| scheduler | Satu proses penjadual 0800H / 1300H / 1700H / 2330H Asia/Kuala_Lumpur |
| frontend | nginx menghidangkan PWA, memproksi /api, menetapkan CSP & pengepala keselamatan |

## 2. Langkah

1. Di pelayan, salin `.env.example` sebagai `.env`. Tetapkan `POSTGRES_PASSWORD`, `SECRET_KEY` (64 aksara rawak), `APP_ENV=production`, `COOKIE_SECURE=true`, `DATA_SOURCE_MODE=C` (sehingga integrasi diluluskan) dan `INITIAL_ADMIN_PASSWORD`.
2. Bina imej: `docker compose build`
3. Mulakan pangkalan data: `docker compose up -d db`
4. Migrasi skema (termasuk lajur geometri PostGIS dan indeks GiST): `docker compose run backend python -m app.migrate`
5. Cipta Pentadbir Sistem pertama: `docker compose run backend python -m app.seed --admin admin` — kemudian kosongkan `INITIAL_ADMIN_PASSWORD` dalam `.env`.
6. Mulakan semua perkhidmatan: `docker compose up -d`
7. Log masuk sebagai pentadbir, aktifkan MFA, cipta akaun mengikut peranan. Pakar Epidemiologi Daerah kemudian menyemak, mengisi nilai garis panduan yang disahkan dan meluluskan setiap peraturan penyakit (menu **Tetapan Surveillance Rules**).

## 3. HTTPS

Tamatkan TLS pada reverse proxy / load balancer KKM yang diluluskan dan majukan trafik ke port `HTTP_PORT` (lalai 8080). Hantar pengepala `X-Forwarded-Proto`. Kuki sesi bertanda Secure, HttpOnly dan SameSite=Strict; HSTS aktif dalam mod produksi. Jangan dedahkan port pangkalan data.

## 4. Penjadual

- Jalankan **satu** contoh `scheduler` sahaja; kunci larian dalam pangkalan data juga menghalang pertindihan.
- Cron (zon Asia/Kuala_Lumpur): `0 8 * * *`, `0 13 * * *`, `0 17 * * *`, `30 23 * * *`.
- Kegagalan: satu cubaan semula terkawal selepas 15 minit; data terakhir yang berjaya dikekalkan dan dashboard memaparkan amaran data lapuk (tidak pernah melaporkan sifar kerana kegagalan).
- 2330H menjana laporan sementara akhir hari; notifikasi 2330H–2400H direkonsiliasi pada sync 0800H.

## 5. Sandaran & pemulihan

- Sandaran harian disulitkan menggunakan pg_dump (format custom) daripada bekas `db` ke storan sandaran yang diluluskan — bukan GitHub atau perkhidmatan awam.
- Uji pemulihan (pg_restore) sekurang-kurangnya setiap suku tahun ke persekitaran berasingan.
- Simpan `.env` dan kunci dalam pengurus rahsia institusi, berasingan daripada sandaran pangkalan data.

## 6. Dasar penyimpanan data

Tetapkan tempoh penyimpanan rekod peringkat kes, log audit, laporan dan kelompok import mengikut dasar KKM. Fail eksport yang dimuat turun perlu disimpan dan dilupuskan mengikut arahan keselamatan ICT kerajaan.

## 7. Pemantauan & penyelenggaraan

- Semakan kesihatan: `GET /api/health`.
- Semak menu **Sejarah Synchronisation** dan log perkhidmatan `scheduler` setiap hari bekerja.
- Imbasan kebergantungan berkala (pip-audit, npm audit atau Dependabot) dan kemas kini imej asas.

## 8. Demo GitHub Pages

Aliran kerja `.github/workflows/deploy-pages.yml` membina frontend dalam mod demo (`VITE_DATA_MODE=demo`) dan menerbitkannya ke GitHub Pages pada setiap push ke cawangan main. Versi ini tidak bersambung ke mana-mana backend.
