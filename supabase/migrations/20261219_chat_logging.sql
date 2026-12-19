-- On-site betting-analyst chat logging (Part A). NOT applied by the pull request that adds it.
-- Written and read only by api/chat/message.ts with the service role. Row level security is enabled with
-- deliberately NO policy, and Data API grants are revoked, so the anon/authenticated key shipped in the
-- browser bundle can neither read nor write these tables.

create table if not exists public.chat_conversations (
  id uuid primary key,
  visitor_id uuid not null,
  last_page_path text,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
  visitor_id uuid not null,
  role text not null check (role in ('user', 'assistant', 'event')),
  content text not null,
  payload jsonb,
  page_path text,
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_conversation_idx on public.chat_messages (conversation_id, created_at);
create index if not exists chat_messages_visitor_rate_idx on public.chat_messages (visitor_id, role, created_at);
create index if not exists chat_conversations_visitor_idx on public.chat_conversations (visitor_id, updated_at);

alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;

revoke all on table public.chat_conversations from anon, authenticated;
revoke all on table public.chat_messages from anon, authenticated;
