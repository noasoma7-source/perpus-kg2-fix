begin;

drop policy if exists loans_admin_delete on public.loans;
create policy loans_admin_delete on public.loans for delete to authenticated
using (public.is_admin() and status='dikembalikan');

grant delete on public.loans to authenticated;

commit;
