-- ============================================================
-- Storage bucket: struk
-- Menyimpan foto bukti pembayaran / struk dari src/app/transaksi/form.tsx
-- Path file: <user_id>/<timestamp>_<nama-file>
-- Path disimpan ke kolom public.transaksi.receipt_name
-- ============================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'struk',
    'struk',
    false,
    5242880, -- Maksimal 5 MB
    array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update
set public             = excluded.public,
    file_size_limit    = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- User terautentikasi hanya boleh upload, membaca, mengubah, dan menghapus
-- file di dalam folder miliknya sendiri (folder pertama = auth.uid()).
drop policy if exists "struk_own_files" on storage.objects;
create policy "struk_own_files"
    on storage.objects for insert
    to authenticated
    with check (
        bucket_id = 'struk'
        and auth.uid()::text = (storage.foldername(name))[1]
    );

drop policy if exists "struk_read_own" on storage.objects;
create policy "struk_read_own"
    on storage.objects for select
    to authenticated
    using (
        bucket_id = 'struk'
        and auth.uid()::text = (storage.foldername(name))[1]
    );

drop policy if exists "struk_delete_own" on storage.objects;
create policy "struk_delete_own"
    on storage.objects for delete
    to authenticated
    using (
        bucket_id = 'struk'
        and auth.uid()::text = (storage.foldername(name))[1]
    );
