-- ============================================================
-- Storage bucket: struk
-- Menyimpan foto bukti pembayaran / struk dari form transaksi
-- (lib/receiptUpload.ts). Path file: <user_id>/<timestamp>-<acak>.<ext>
-- Path tersebut disimpan di kolom public.transaksi.receipt_name.
-- ============================================================

-- Bucket privat, maks 5 MB, hanya gambar
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'struk',
    'struk',
    false,
    5242880,
    array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
on conflict (id) do update
set public             = excluded.public,
    file_size_limit    = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- ============================================================
-- Policy: user hanya bisa mengakses file di folder miliknya sendiri
-- (folder pertama pada path = auth.uid())
-- ============================================================
drop policy if exists "struk_insert_own" on storage.objects;
create policy "struk_insert_own"
    on storage.objects for insert
    to authenticated
    with check (
        bucket_id = 'struk'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists "struk_select_own" on storage.objects;
create policy "struk_select_own"
    on storage.objects for select
    to authenticated
    using (
        bucket_id = 'struk'
        and (storage.foldername(name))[1] = auth.uid()::text
    );

drop policy if exists "struk_delete_own" on storage.objects;
create policy "struk_delete_own"
    on storage.objects for delete
    to authenticated
    using (
        bucket_id = 'struk'
        and (storage.foldername(name))[1] = auth.uid()::text
    );
