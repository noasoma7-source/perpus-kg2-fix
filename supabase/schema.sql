create extension if not exists pgcrypto;

do $$ begin
  create type app_role as enum ('admin', 'guru', 'siswa');
exception
  when duplicate_object then null;
end $$;

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role app_role not null,
  name text not null,
  email text not null,
  identifier text not null,
  avatar_url text,
  active boolean not null default true,
  approval_status text not null default 'approved' check (approval_status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now()
);
alter table public.profiles alter column active set default false;
alter table public.profiles add column if not exists approval_status text not null default 'approved';
do $$ begin
  alter table public.profiles add constraint profiles_approval_status_check
    check (approval_status in ('pending', 'approved', 'rejected'));
exception
  when duplicate_object then null;
end $$;

create table if not exists public.books (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  author text not null,
  category text not null,
  isbn text,
  cover_url text,
  total_copies integer not null default 0 check (total_copies >= 0),
  available_copies integer not null default 0 check (available_copies >= 0 and available_copies <= total_copies),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.loans (
  id uuid primary key default gen_random_uuid(),
  borrower_id uuid not null references public.profiles(user_id) on delete restrict,
  book_id uuid not null references public.books(id) on delete restrict,
  borrowed_at date not null,
  due_at date not null,
  returned_at timestamptz,
  status text not null default 'dipinjam' check (status in ('dipinjam', 'dikembalikan', 'terlambat')),
  fine integer not null default 0 check (fine >= 0),
  created_at timestamptz not null default now()
);

create index if not exists loans_borrower_status_idx on public.loans(borrower_id,status);
create index if not exists loans_book_idx on public.loans(book_id);
create index if not exists loans_due_idx on public.loans(due_at);

create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles(user_id,role,name,email,identifier,active,approval_status)
  values (
    new.id,
    'siswa',
    coalesce(new.raw_user_meta_data->>'name', split_part(new.email,'@',1)),
    new.email,
    coalesce(new.raw_user_meta_data->>'identifier', ''),
    false,
    'pending'
  )
  on conflict (user_id) do update set
    name = excluded.name,
    email = excluded.email,
    identifier = excluded.identifier;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users for each row execute function public.handle_new_user();

create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.profiles where user_id=auth.uid() and role='admin' and active=true);
$$;

create or replace function public.is_guru()
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.profiles where user_id=auth.uid() and role='guru' and active=true);
$$;

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.profiles where user_id=auth.uid() and active=true);
$$;

alter table public.profiles enable row level security;
alter table public.books enable row level security;
alter table public.loans enable row level security;

drop policy if exists profiles_own_select on public.profiles;
create policy profiles_own_select on public.profiles for select to authenticated
using (user_id=auth.uid() or public.is_admin());

drop policy if exists profiles_teacher_students_select on public.profiles;
create policy profiles_teacher_students_select on public.profiles for select to authenticated
using (public.is_guru() and role='siswa' and active=true);

drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles for update to authenticated
using (public.is_admin() or (user_id=auth.uid() and public.is_active_user()))
with check (public.is_admin() or (user_id=auth.uid() and public.is_active_user()));

drop policy if exists profiles_admin_insert on public.profiles;
create policy profiles_admin_insert on public.profiles for insert to authenticated
with check (public.is_admin());

drop policy if exists books_authenticated_select on public.books;
create policy books_authenticated_select on public.books for select to authenticated using (public.is_active_user());

drop policy if exists books_admin_insert on public.books;
create policy books_admin_insert on public.books for insert to authenticated with check (public.is_admin());
drop policy if exists books_admin_update on public.books;
create policy books_admin_update on public.books for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists books_admin_delete on public.books;
create policy books_admin_delete on public.books for delete to authenticated using (public.is_admin());

drop policy if exists loans_own_or_admin_select on public.loans;
create policy loans_own_or_admin_select on public.loans for select to authenticated
using (public.is_active_user() and (borrower_id=auth.uid() or public.is_admin()));

drop policy if exists loans_insert on public.loans;
create policy loans_insert on public.loans for insert to authenticated
with check (
  public.is_active_user() and (
    borrower_id=auth.uid()
    or (public.is_admin() and exists(select 1 from public.profiles p where p.user_id=loans.borrower_id and p.active=true))
  )
);

drop policy if exists loans_admin_update on public.loans;
create policy loans_admin_update on public.loans for update to authenticated
using (public.is_admin()) with check (public.is_admin());

drop policy if exists loans_admin_delete on public.loans;
create policy loans_admin_delete on public.loans for delete to authenticated
using (public.is_admin() and status='dikembalikan');

create or replace function public.protect_profile_fields()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    if new.role is distinct from old.role then
      raise exception 'Peran akun hanya dapat diubah oleh admin';
    end if;
    if new.active is distinct from old.active then
      raise exception 'Status akun hanya dapat diubah oleh admin';
    end if;
    if new.approval_status is distinct from old.approval_status then
      raise exception 'Status persetujuan hanya dapat diubah oleh admin';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists protect_profile_fields_trigger on public.profiles;
create trigger protect_profile_fields_trigger
before update on public.profiles
for each row execute function public.protect_profile_fields();

create or replace function public.borrow_book(
  p_book_id uuid,
  p_borrower_id uuid default null,
  p_borrowed_at date default null,
  p_due_at date default null
) returns public.loans language plpgsql security definer set search_path=public as $$
declare
  v_borrower uuid := coalesce(p_borrower_id, auth.uid());
  v_book public.books%rowtype;
  v_active_count integer;
  v_loan public.loans%rowtype;
begin
  if auth.uid() is null then raise exception 'Autentikasi diperlukan'; end if;
  if v_borrower <> auth.uid() and not public.is_admin() then raise exception 'Anda hanya dapat meminjam untuk diri sendiri'; end if;
  if not exists(select 1 from public.profiles where user_id=v_borrower and active=true and role in ('guru','siswa')) then
    raise exception 'Peminjam tidak aktif';
  end if;

  select * into v_book from public.books where id=p_book_id for update;
  if not found then raise exception 'Buku tidak ditemukan'; end if;
  if v_book.available_copies < 1 then raise exception 'Stok buku habis'; end if;

  select count(*) into v_active_count from public.loans
  where borrower_id=v_borrower and status in ('dipinjam','terlambat');
  if v_active_count >= 3 then raise exception 'Batas maksimal 3 buku sedang dipinjam tercapai'; end if;

  insert into public.loans(borrower_id,book_id,borrowed_at,due_at,status)
  values (
    v_borrower,
    p_book_id,
    coalesce(p_borrowed_at,current_date),
    coalesce(p_due_at,current_date+7),
    'dipinjam'
  )
  returning * into v_loan;

  update public.books set available_copies=available_copies-1, updated_at=now()
  where id=p_book_id;
  return v_loan;
end $$;

create or replace function public.return_book(p_loan_id uuid)
returns public.loans language plpgsql security definer set search_path=public as $$
declare
  v_loan public.loans%rowtype;
  v_late_days integer;
  v_fine integer;
begin
  if not public.is_admin() then raise exception 'Hanya admin yang dapat memproses pengembalian'; end if;
  select * into v_loan from public.loans where id=p_loan_id for update;
  if not found then raise exception 'Transaksi tidak ditemukan'; end if;
  if v_loan.status='dikembalikan' then raise exception 'Buku sudah dikembalikan'; end if;

  v_late_days := greatest(current_date-v_loan.due_at,0);
  v_fine := v_late_days*1000;
  update public.loans set status='dikembalikan', returned_at=now(), fine=v_fine
  where id=p_loan_id returning * into v_loan;
  update public.books set available_copies=least(total_copies,available_copies+1), updated_at=now()
  where id=v_loan.book_id;
  return v_loan;
end $$;

create or replace function public.popular_books(period_days integer default null)
returns table(id uuid,title text,author text,borrow_count bigint) language plpgsql stable security definer set search_path=public as $$
begin
  if not public.is_active_user() then raise exception 'Akun belum diaktifkan'; end if;
  return query
    select b.id,b.title,b.author,count(l.id) as borrow_count
    from public.books b
    left join public.loans l on l.book_id=b.id
      and (period_days is null or l.borrowed_at >= (current_date-period_days))
    group by b.id,b.title,b.author
    having count(l.id)>0
    order by count(l.id) desc,b.title
    limit 10;
end $$;

grant execute on function public.borrow_book(uuid,uuid,date,date) to authenticated;
grant execute on function public.return_book(uuid) to authenticated;
grant execute on function public.popular_books(integer) to authenticated;

grant usage on schema public to authenticated;
grant select on public.profiles to authenticated;
grant select,insert,update on public.profiles to authenticated;
grant select,insert,update on public.profiles to service_role;
grant select on public.books to authenticated;
grant insert,update,delete on public.books to authenticated;
grant select on public.loans to authenticated;
grant insert,update on public.loans to authenticated;
grant delete on public.loans to authenticated;
