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
  if v_borrower <> auth.uid() and not public.is_admin() then
    raise exception 'Anda hanya dapat meminjam untuk diri sendiri';
  end if;
  if not exists(
    select 1 from public.profiles
    where user_id=v_borrower and active=true and role in ('guru','siswa')
  ) then
    raise exception 'Peminjam tidak aktif';
  end if;

  select * into v_book from public.books where id=p_book_id for update;
  if not found then raise exception 'Buku tidak ditemukan'; end if;
  if v_book.available_copies < 1 then raise exception 'Stok buku habis'; end if;

  select count(*) into v_active_count from public.loans
  where borrower_id=v_borrower and status in ('dipinjam','terlambat');
  if v_active_count >= 3 then
    raise exception 'Batas maksimal 3 buku sedang dipinjam tercapai';
  end if;

  insert into public.loans(borrower_id,book_id,borrowed_at,due_at,status)
  values (
    v_borrower,
    p_book_id,
    coalesce(p_borrowed_at,current_date),
    coalesce(p_due_at,current_date+7),
    'dipinjam'
  )
  returning * into v_loan;

  update public.books
  set available_copies=available_copies-1, updated_at=now()
  where id=p_book_id;

  return v_loan;
end $$;

grant execute on function public.borrow_book(uuid,uuid,date,date) to authenticated;
