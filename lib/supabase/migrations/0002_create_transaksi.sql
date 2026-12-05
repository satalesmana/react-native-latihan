-- ============================================================
-- Tabel: transaksi
-- Cocok dengan payload insert di src/app/transaksi/form.tsx:
-- user_id, dompet_id, type, amount, method, note,
-- transaction_at, receipt_name
-- ============================================================

create extension if not exists pgcrypto;

create table if not exists public.transaksi (
    id             uuid primary key default gen_random_uuid(),
    user_id        uuid references auth.users (id) on delete set null,
    dompet_id      integer not null references public.dompet (id) on delete cascade,
    type           text not null check (type in ('in', 'out')),
    amount         numeric(18, 0) not null check (amount > 0),
    method         text not null,
    note           text,
    transaction_at timestamptz not null default now(),
    receipt_name   text,
    created_at     timestamptz not null default now(),
    updated_at     timestamptz not null default now()
);

create index if not exists transaksi_dompet_id_idx
    on public.transaksi (dompet_id);
create index if not exists transaksi_user_id_idx
    on public.transaksi (user_id);
create index if not exists transaksi_dompet_waktu_idx
    on public.transaksi (dompet_id, transaction_at desc);

-- updated_at otomatis
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists transaksi_set_updated_at on public.transaksi;
create trigger transaksi_set_updated_at
    before update on public.transaksi
    for each row
    execute function public.set_updated_at();

-- ============================================================
-- Row Level Security
-- User terautentikasi hanya bisa melihat/menambah/mengubah
-- transaksinya sendiri.
-- ============================================================
alter table public.transaksi enable row level security;

drop policy if exists "transaksi_select_own" on public.transaksi;
create policy "transaksi_select_own"
    on public.transaksi for select
    to authenticated
    using (auth.uid() = user_id);

drop policy if exists "transaksi_insert_own" on public.transaksi;
create policy "transaksi_insert_own"
    on public.transaksi for insert
    to authenticated
    with check (auth.uid() = user_id);

drop policy if exists "transaksi_update_own" on public.transaksi;
create policy "transaksi_update_own"
    on public.transaksi for update
    to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

drop policy if exists "transaksi_delete_own" on public.transaksi;
create policy "transaksi_delete_own"
    on public.transaksi for delete
    to authenticated
    using (auth.uid() = user_id);

-- ============================================================
-- (Opsional) Bucket Storage untuk file struk
-- ============================================================
-- insert into storage.buckets (id, name, public)
-- values ('struk', 'struk', false)
-- on conflict (id) do nothing;
--
-- create policy "struk_own_files" on storage.objects for insert
--     to authenticated
--     with check (bucket_id = 'struk' and auth.uid()::text = (storage.foldername(name))[1]);
-- create policy "struk_read_own" on storage.objects for select
--     to authenticated
--     using (bucket_id = 'struk' and auth.uid()::text = (storage.foldername(name))[1]);
