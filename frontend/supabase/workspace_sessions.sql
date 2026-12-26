-- Run this in your Supabase Dashboard -> SQL Editor
-- Syncs logged-in user workspace sessions (repos + chats) across browsers.

create table if not exists public.workspace_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  unique (user_id, session_id)
);

grant usage on schema public to authenticated;
grant select, insert, update, delete on table public.workspace_sessions to authenticated;

alter table public.workspace_sessions enable row level security;

drop policy if exists "Users can view their own workspace sessions" on public.workspace_sessions;
create policy "Users can view their own workspace sessions"
  on public.workspace_sessions for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert their own workspace sessions" on public.workspace_sessions;
create policy "Users can insert their own workspace sessions"
  on public.workspace_sessions for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update their own workspace sessions" on public.workspace_sessions;
create policy "Users can update their own workspace sessions"
  on public.workspace_sessions for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete their own workspace sessions" on public.workspace_sessions;
create policy "Users can delete their own workspace sessions"
  on public.workspace_sessions for delete
  using (auth.uid() = user_id);
