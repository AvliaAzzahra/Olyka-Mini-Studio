# Olyka — Studio Konversi Dokumen & Gambar

**Olyka** adalah website konversi dokumen dan gambar pribadi yang memproses berkas **100% di dalam browser** (tanpa server, database, login, atau pelacakan). Dirancang ringan dan ramah untuk dipakai di komputer Linux Mint maupun HP.

---

## Fitur yang Tersedia

### Kelompok Dokumen
1. **PDF ke Word (`#/pdf-ke-word`)** — mengekstrak teks PDF (judul, paragraf, daftar) menjadi berkas Word `.docx`.
2. **PDF ke Markdown (`#/pdf-ke-markdown`)** — mengubah teks PDF menjadi berkas Markdown `.md` lengkap dengan pilihan pemisah halaman dan tombol **Salin teks**.
3. **Word ke Markdown (`#/word-ke-markdown`)** — mengubah `.docx` menjadi Markdown termasuk tabel (gambar dilewati otomatis dan jumlahnya diberi tahu).
4. **Word ke PDF (`#/word-ke-pdf`)** — mengubah `.docx` ke HTML, menyaring keamanan dengan DOMPurify, lalu menyimpan sebagai PDF melalui dialog cetak browser (pilihan A4/Letter, margin, dan orientasi).

### Kelompok Gambar
5. **Hapus Background (`#/hapus-bg`)** — **Mode Sederhana** (instan untuk latar polos dengan pipet warna, toleransi, feather, dan bersihkan halo) dan **Mode AI** (`@imgly/background-removal@1.7.0` untuk foto kompleks).
6. **Kompres & Konversi (`#/kompres`)** — dua tab: **Gambar** (atur kualitas 10%–100%, ubah format JPG/PNG/WebP, *resize* opsional menjaga rasio, serta ringkasan penghematan ukuran) dan **PDF** (tingkat Ringan/Sedang/Kuat memakai `pdf.js` dengan `isEvalSupported: false` + `jsPDF`, cocok untuk KK, KTP, surat hasil scan, atau lampiran formulir).
7. **Scan Dokumen (`#/scan`)** — deteksi otomatis & geser manual 4 sudut kertas, putar ±90°, 4 filter dokumen (termasuk Hitam-Putih adaptif anti-bayangan), dan ekspor PDF/PNG/JPG atau **PDF gabungan multi-halaman**.

### Lainnya
- Tema **Terang** & **Gelap** (mengikuti sistem perangkat + tombol ☀️/🌙 manual yang tersimpan di `localStorage`).
- Navigasi hash satu halaman agar kucing pendamping chibi **Olyka** tetap aktif, bisa dielus, diberi makan, diganti nama, dan diganti 6 pilihan warna bulunya.
- Validasi header isi berkas (*magic bytes*): batas maksimal 30 MB untuk PDF/DOCX dan 20 MB / 25 MP untuk gambar.

---

## Cara Deploy Gratis ke Vercel (Paket Hobby)

Website ini hanya menggunakan **HTML, CSS, dan JavaScript biasa** sehingga tidak memerlukan langkah *build*.

### Cara 1: Lewat GitHub (paling rapi & mudah diperbarui)
1. Buat repositori baru (boleh **Private**) di [github.com](https://github.com) lalu unggah berkas proyek Olyka (`index.html`, `css/`, `js/`, `vercel.json`, `README.md`).
2. Masuk ke [vercel.com](https://vercel.com) menggunakan akun GitHub.
3. Klik **Add New… → Project**, lalu pilih repositori Olyka tadi.
4. Pada pengaturan **Framework Preset**, pilih **Other**.
5. Kosongkan **Build Command** dan **Install Command**.
6. Pada **Output Directory**, biarkan kosong (atau isi `.` jika diminta).
7. Klik **Deploy** — dalam beberapa detik alamat `https://nama-proyek.vercel.app` langsung aktif dan siap dibagikan ke 3–5 orang terdekat.

### Cara 2: Lewat Terminal di Linux Mint (Vercel CLI)
1. Pastikan Node.js terpasang, lalu jalankan:
   ```bash
   npx vercel
   ```
2. Ikuti pertanyaan singkat di layar (pilih folder saat ini, tanpa framework, tanpa build command).
3. Untuk menerbitkan ke alamat produksi:
   ```bash
   npx vercel --prod
   ```

> **Catatan CSP di `vercel.json`**: Header keamanan sudah disesuaikan agar seluruh pustaka (`cdn.jsdelivr.net`, `esm.sh`, `staticimgly.com`, dan Google Fonts `Poppins`) tetap bisa dimuat sambil menjaga situs bebas skrip berbahaya.

---

## Cara Mencoba di Komputer Lokal (Linux Mint)

Karena modul JavaScript (`type="module"`) tidak bisa dijalankan langsung lewat klik dua kali `file://`, gunakan server lokal ringan:

```bash
python3 -m http.server 8000
```

Lalu buka `http://localhost:8000` di browser.

---

## Versi Pustaka Terpin & Hash SRI (SHA-384)

Semua pustaka berat dimuat secara **malas (*lazy load*)** hanya ketika fiturnya pertama kali dibuka.

| Pustaka | Versi | CDN | Hash SRI (SHA-384) |
| --- | --- | --- | --- |
| `pdfjs-dist` (`pdf.min.mjs`) | `4.10.38` *(patch CVE-2024-4367, `isEvalSupported: false`)* | `cdn.jsdelivr.net` | `sha384-+0ti2moQlmLN7WZHE2RHIf5lV8hHxhxEalN0il3YZceG26fUPyOkR0hp9daxk1i7` |
| `pdfjs-dist` (`pdf.worker.min.mjs`) | `4.10.38` | `cdn.jsdelivr.net` | `sha384-ToeVvShCxKc6CEvhHeMt0Q8A06pSPDbAlngO9nokrDmh914gk/pYd0N7D0a4Lz2o` |
| `docx` | `9.5.0` | `cdn.jsdelivr.net` | `sha384-eqBkW6C7/RJJ22hIyIntLLf8x/EssJ46rhZbL4ZjWVG+IjlzO/S71x/+rFWhT1fy` |
| `mammoth` | `1.9.0` | `cdn.jsdelivr.net` | `sha384-F9c4WGfCRfzaY1ngABA8Z7qHFDuWabKbcwCb2Tk3Qf4njoUVhOChtw0UrXJmSp1y` |
| `turndown` | `7.2.0` | `cdn.jsdelivr.net` | `sha384-OGauEFaI5hnS8jXK4qdSGShAUAObMBKoLXgcL1ORhRh7ulx5jPZH35qVpacIEA4Z` |
| `jspdf` | `4.2.1` | `cdn.jsdelivr.net` | `sha384-qovJwSBbRDPP5cEjCp8S0UP66wrvnjaa60XMOGzTNanrThcrGfXfnZkvgY8N1KT3` |
| `DOMPurify` | `3.5.2` | `cdn.jsdelivr.net` | `sha384-Zde7GXYEqivtf6MDEdlJYlSvFw8HvMuFNe97MxA/ZaALvsMNSB/+vUheqcIZyTlL` |
| `@imgly/background-removal` | `1.7.0` | `esm.sh` + model `staticimgly.com` | *Tanpa SRI (ES module dinamis & shard model)* |

### Cara Menghitung Ulang Hash SRI Sendiri (di Linux Mint)
Jika suatu saat kamu ingin memeriksa atau memperbarui hash sebuah berkas dari CDN:

```bash
curl -fsSL "https://cdn.jsdelivr.net/npm/NAMA@VERSI/PATH/BERKAS.js" \
  | openssl dgst -sha384 -binary \
  | openssl base64 -A
```

Tambahkan awalan `sha384-` di depan hasil keluaran perintah tersebut.

---

## Privasi & Tips Penggunaan
- Tidak ada berkas yang diunggah ke server mana pun. Saat memakai **Mode AI** pada **Hapus Background**, yang diunduh hanyalah **model AI** ke dalam cache browser — foto tetap diproses lokal di perangkatmu.
- Di HP dengan RAM terbatas, disarankan menggunakan **Mode Sederhana** pada Hapus Background, serta memakai tingkat **Sedang** atau **Kuat** pada kompresi PDF agar ukuran turun optimal dan tab browser tetap ringan.
- Pada **Kompres & Konversi → PDF**, setiap halaman diubah menjadi gambar agar ukuran turun maksimal; cocok untuk dokumen hasil scan (KK, KTP, surat), namun teks pada file hasil tidak bisa diseleksi atau disalin.
