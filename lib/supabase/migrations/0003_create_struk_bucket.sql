-- ============================================================
-- Storage bucket: struk
-- Dipakai oleh lib/uploadStruk.ts (fitur upload struk di
-- src/app/transaksi/form.tsx). File disimpan di path
-- <user_id>/<timestamp>_<nama-file>, lalu path tersebut
-- disimpan di kolom transaksi.receipt_name.
-- ============================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
    'struk',
    'struk',
    false,
    5242880, -- 5 MB
    array['image/jpeg', 'image/png', 'application/pdf']
)
on conflict (id) do nothing;

-- User hanya boleh upload / baca / hapus file di folder miliknya
-- sendiri (folder pertama = auth.uid()).
drop policy if exists "struk_insert_own" on storage.objects;
create policy "struk_insert_own"
    on storage.objects for insert
    to authenticated
    with check (bucket_id = 'struk' and auth.uid()::text = (storage.foldername(name))[1]);

drop policy if exists "struk_select_own" on storage.objects;
create policy "struk_select_own"
    on storage.objects for select
    to authenticated
    using (bucket_id = 'struk' and auth.uid()::text = (storage.foldername(name))[1]);

drop policy if exists "struk_delete_own" on storage.objects;
create policy "struk_delete_own"
    on storage.objects for delete
    to authenticated
    using (bucket_id = 'struk' and auth.uid()::text = (storage.foldername(name))[1]);
