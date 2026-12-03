# Pemasangan — Windows & Linux

## Keperluan

| Komponen | Versi |
|---|---|
| Node.js | 20 atau 22 LTS |
| Python | 3.12 (3.11–3.13 diuji) |
| PostgreSQL + PostGIS | 16 + 3.4 untuk produksi (SQLite memadai untuk ujian tempatan) |
| Docker Desktop / Docker Engine | pilihan, disyorkan untuk produksi |

## A. Mod demo sahaja (tanpa backend)

Dalam folder `frontend`:

1. `npm install`
2. `npm run dev` — buka http://localhost:5173. Semua data dijana dalam pelayar, sama seperti GitHub Pages.

## B. Backend tempatan dengan data sintetik — Linux / macOS

Dalam folder `backend`:

1. Cipta persekitaran Python: `python3 -m venv .venv`
2. Pasang pakej: `.venv/bin/pip install -r requirements.txt`
3. Salin fail `.env.example` (di akar repositori) ke folder `backend` dengan nama `.env`. Untuk ujian tempatan tetapkan `APP_ENV=development`, `COOKIE_SECURE=false`, `DATA_SOURCE_MODE=D`, `AUTO_CREATE_TABLES=true`.
4. Cipta skema: `.venv/bin/python -m app.migrate`
5. Data sintetik + akaun demo (kata laluan dicetak di skrin): `.venv/bin/python -m app.seed --demo`
6. Jalankan API: `.venv/bin/uvicorn app.main:app --port 8000`
7. Penjadual (satu proses sahaja, terminal lain): `.venv/bin/python -m app.worker`

Frontend dalam mod API (folder `frontend`): cipta fail `.env` berisi `VITE_DATA_MODE=api`, kemudian `npm install` dan `npm run dev`. Pelayan pembangunan memproksi `/api` ke port 8000.

## C. Windows 10/11 (PowerShell)

1. Pasang Python 3.12 (tandakan *Add to PATH*), Node.js LTS dan Git.
2. Klon repositori: `git clone https://github.com/SyaifulAris/epiwatch-pkd.git`
3. Dalam folder `backend`:
   - `py -3.12 -m venv .venv`
   - `.venv\Scripts\pip install -r requirements.txt`
   - salin `.env.example` dari akar repositori ke `backend` sebagai `.env` dan sunting nilainya
   - `.venv\Scripts\python -m app.migrate`
   - `.venv\Scripts\python -m app.seed --demo`
   - `.venv\Scripts\uvicorn app.main:app --port 8000`
4. Frontend: dalam folder `frontend`, cipta `.env` berisi `VITE_DATA_MODE=api`, kemudian `npm install` dan `npm run dev`.
5. Untuk Windows Server, daftarkan modul `app.worker` sebagai perkhidmatan Windows (contoh NSSM) supaya synchronisation berjadual sentiasa berjalan, atau gunakan Docker Desktop.

## D. Akaun pertama (produksi)

Tetapkan pemboleh ubah `INITIAL_ADMIN_PASSWORD` (sekurang-kurangnya 12 aksara, huruf dan nombor), kemudian jalankan modul `app.seed` dengan pilihan `--admin admin`. Pentadbir Sistem mencipta akaun lain melalui menu **Pengurusan Pengguna** dan mengaktifkan MFA (aplikasi pengesah TOTP seperti Google Authenticator / Microsoft Authenticator).

## E. Ujian

- Backend: dalam folder `backend`, jalankan `pytest`.
- Frontend: `npm run typecheck` dan `npm run build`.
