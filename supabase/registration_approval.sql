begin;

alter table public.profiles alter column active set default false;
alter table public.profiles add column if not exists approval_status text not null default 'approved';
do $$ begin
  alter table public.profiles add constraint profiles_approval_status_check
    check (approval_status in ('pending', 'approved', 'rejected'));
exception
  when duplicate_object then null;
end $$;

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

create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.profiles where user_id=auth.uid() and active=true);
$$;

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

drop policy if exists profiles_teacher_students_select on public.profiles;
create policy profiles_teacher_students_select on public.profiles for select to authenticated
using (public.is_guru() and role='siswa' and active=true);

drop policy if exists profiles_admin_update on public.profiles;
create policy profiles_admin_update on public.profiles for update to authenticated
using (public.is_admin() or (user_id=auth.uid() and public.is_active_user()))
with check (public.is_admin() or (user_id=auth.uid() and public.is_active_user()));

drop policy if exists books_authenticated_select on public.books;
create policy books_authenticated_select on public.books for select to authenticated using (public.is_active_user());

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

grant execute on function public.popular_books(integer) to authenticated;
grant select,insert,update on public.profiles to service_role;

commit;
