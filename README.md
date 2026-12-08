# Sistem Perpustakaan Sekolah

Aplikasi frontend React dan Vite untuk katalog, peminjaman, pengembalian, dan pengelolaan akun perpustakaan. Data dan autentikasi menggunakan Supabase. Tidak ada server Express yang diperlukan.

## Persiapan Supabase

1. Buat proyek baru di Supabase.
2. Buka SQL Editor dan jalankan `supabase/schema.sql`.
3. Jalankan `supabase/registration_approval.sql` untuk mengaktifkan pendaftaran mandiri dengan status menunggu persetujuan.
4. Buat akun admin pertama melalui Supabase Authentication, menu Users, tombol Add user.
5. Isi nama dan identitas melalui user metadata atau jalankan pembaruan profil:

```sql
update public.profiles p
set role='admin', name='Administrator', identifier='ADMIN', active=true
from auth.users u
where p.user_id=u.id
  and lower(u.email)=lower('admin@sekolah.id');
```

Untuk koreksi otomatis akun `admin@admin.com`, jalankan `supabase/fix_admin_role.sql`.

Pengguna yang mendaftar dari halaman login dibuat sebagai siswa nonaktif. Admin dapat menyetujui satu atau beberapa permintaan dari dashboard. Akun belum dapat mengakses katalog atau pinjaman sampai disetujui.

## Memperbaiki database yang sudah berjalan

Jika peminjaman menampilkan `INSERT has more target columns than expressions`, jalankan `supabase/fix_borrow_book.sql` melalui SQL Editor Supabase. Fungsi `borrow_book` pada database lama belum menyertakan nilai status transaksi.

Untuk mengaktifkan tombol hapus riwayat pinjaman pada database yang sudah berjalan, jalankan `supabase/delete_returned_loans.sql` melalui SQL Editor Supabase. Hanya admin yang dapat menghapus transaksi yang sudah dikembalikan; pinjaman aktif dan terlambat tetap terlindungi.

## Variabel lingkungan

Salin `.env.example` menjadi `client/.env.local` dan isi:

```text
VITE_SUPABASE_URL=https://YOUR_PROJECT.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
```

Jangan menaruh service role key di frontend atau berkas Vite.

## Pendaftaran dan persetujuan

Setelah menjalankan skema, jalankan `supabase/registration_approval.sql` di SQL Editor. Formulir Daftar pada halaman login membuat akun siswa berstatus nonaktif. Jika konfirmasi email Supabase aktif, pendaftar perlu mengonfirmasi email terlebih dahulu. Admin melihat permintaan di dashboard, memilih satu atau beberapa akun, lalu menekan tombol persetujuan. Sampai persetujuan diberikan, akun hanya dapat melihat status permintaannya sendiri dan tidak dapat membaca katalog atau pinjaman.

## Edge Function admin

Fungsi ini digunakan admin untuk membuat akun guru. Pendaftaran siswa dilakukan dari halaman login. Service role key hanya disimpan sebagai secret Supabase.

```bash
supabase functions deploy create-user --project-ref YOUR_PROJECT_REF
supabase secrets set SUPABASE_SERVICE_ROLE_KEY=YOUR_SERVICE_ROLE_KEY
```

Pastikan Edge Function dipasang dengan Anon key yang dikonfigurasi otomatis oleh Supabase.

## Menjalankan lokal

```bash
cd client
npm install
npm run dev
```

## Build dan deploy Vercel

```bash
cd client
npm run build
```

`vercel.json` sudah mengarahkan seluruh rute SPA ke `index.html`. Masukkan kedua variabel `VITE_SUPABASE_URL` dan `VITE_SUPABASE_ANON_KEY` pada pengaturan Environment Variables proyek Vercel.

## Konfigurasi mudah

- Nama sekolah: ubah konstanta `SCHOOL_NAME` di `client/src/App.jsx`.
- Batas peminjaman aktif: ubah `MAX_ACTIVE_LOANS` di frontend dan fungsi `borrow_book` di SQL.
- Lama peminjaman: ubah `DEFAULT_LOAN_DAYS`.
- Denda: ubah `FINE_PER_DAY` di frontend dan nilai `1000` dalam `return_book`.
