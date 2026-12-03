# Senarai Semak Keselamatan & Tadbir Urus Data

Tandakan setiap item sebelum produksi. Rujuk dasar keselamatan ICT kerajaan, arahan kerahsiaan KKM dan rangka kerja tadbir urus data yang berkuat kuasa.

## A. Kelulusan & tadbir urus
- [ ] Kelulusan pemilik data / Pengarah Kesihatan Negeri untuk pemprosesan rekod peringkat kes dalam EpiWatch
- [ ] Kelulusan bertulis pentadbir sistem eNotifikasi untuk Mod A atau Mod B (rujukan disimpan dalam ENOTIFIKASI_APPROVAL_REF)
- [ ] Hosting di infrastruktur KKM yang diluluskan / hosting peribadi yang dibenarkan (bukan GitHub Pages)
- [ ] Repositori kod produksi bersifat peribadi; tiada data sebenar, kelayakan, alamat, koordinat tepat, kuki atau sandaran di GitHub / Claude.ai / perkhidmatan luar
- [ ] Pegawai bertanggungjawab (data steward) dan proses semakan akses berkala dilantik

## B. Pengesahan & akses
- [ ] Akaun individu sahaja; tiada akaun dikongsi
- [ ] MFA (TOTP) diaktifkan untuk Pakar Epidemiologi, MO CDC dan Pentadbir Sistem
- [ ] Polisi kata laluan ≥12 aksara; kunci akaun selepas 5 cubaan gagal (15 minit)
- [ ] Sesi tamat selepas 30 minit tidak aktif; kuki Secure, HttpOnly, SameSite=Strict
- [ ] Matriks peranan disahkan (5 peranan, keistimewaan minimum); PKD hanya agregat; Pentadbir Sistem tanpa data peringkat pesakit
- [ ] Akaun tidak aktif dinyahaktifkan serta-merta apabila pegawai bertukar

## C. Aplikasi
- [ ] HTTPS di hujung ke hujung; HSTS aktif; port pangkalan data tidak didedahkan
- [ ] Perlindungan CSRF (double-submit token) aktif untuk semua permintaan yang mengubah data
- [ ] Perlindungan XSS: React escaping, Content-Security-Policy nginx, tiada HTML mentah daripada input
- [ ] Perlindungan suntikan SQL: ORM SQLAlchemy dengan parameter terikat
- [ ] Dokumentasi API (/api/docs) dimatikan dalam produksi
- [ ] Service worker hanya cache aset aplikasi; respons API tidak di-cache (Cache-Control: no-store)
- [ ] Imbasan kebergantungan (pip-audit, npm audit / Dependabot) dijalankan dan isu kritikal diselesaikan

## D. Data
- [ ] Pengenal langsung (nama, No. KP, telefon, alamat) tidak diambil atau disimpan; lajur sedemikian diabaikan semasa import
- [ ] ID kes dipseudonimkan (HMAC dengan SECRET_KEY)
- [ ] Penyulitan semasa transit (TLS) dan semasa rehat (penyulitan cakera/volum pangkalan data dan sandaran)
- [ ] Geokod melalui ArcGIS Enterprise / locator dalaman sahaja (GEOCODER_EXTERNAL_ALLOWED=false)
- [ ] Titik kes individu terhad kepada peranan yang dibenarkan; paparan umum menggunakan agregat
- [ ] Laporan WhatsApp hanya agregat; tiada penghantaran automatik ke platform luar
- [ ] Eksport terhad mengikut peranan dan direkodkan dalam log audit
- [ ] Tempoh penyimpanan data, log audit dan eksport ditetapkan dan dilaksanakan

## E. Integrasi eNotifikasi
- [ ] Kelayakan hanya di pelayan (pengurus rahsia / .env), tidak di frontend atau storan pelayar
- [ ] URL HTTPS rasmi disahkan (adapter menolak HTTP)
- [ ] Tiada pintasan CAPTCHA/MFA; satu cubaan log masuk setiap larian; kunci adapter selepas kegagalan
- [ ] Baca-sahaja: tiada pengubahsuaian, pemadaman atau pendaftaran dalam eNotifikasi
- [ ] Pemetaan medan dan pemilih halaman disahkan oleh pentadbir sistem; tiada endpoint diteka
- [ ] Rekonsiliasi kiraan EpiWatch vs eNotifikasi selama sekurang-kurangnya 2 minggu sebelum mendakwa integrasi langsung

## F. Operasi
- [ ] Log audit disemak berkala (log masuk, eksport, perubahan aliran kerja, peralihan amaran, perubahan peraturan)
- [ ] Sandaran harian disulitkan dan ujian pemulihan setiap suku tahun
- [ ] Pelan tindak balas insiden keselamatan dan pelaporan kebocoran data
