-- Run this once in your Supabase Dashboard -> SQL Editor
-- Allows an authenticated user to permanently delete their own account from auth.users.

create or replace function public.delete_user()
returns void
language sql
security definer
set search_path = public, auth
as $$
  delete from auth.users where id = auth.uid();
$$;

revoke all on function public.delete_user() from public;
grant execute on function public.delete_user() to authenticated;
