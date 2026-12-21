-- Chat Part B: paid AI picks.
-- One row per Stripe Checkout session. Holds the frozen request, payment state, the generated
-- pick, the buyer's email (decides $1 first pick vs $5 after), the email-list opt-in and any flag.
-- Recent delivered rows double as the AI's short-term pick memory (by game + market).
-- Server-only: RLS on with no policies, so only the service role can read or write.

create table if not exists public.chat_orders (
  id uuid primary key,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  visitor_id uuid not null,
  conversation_id uuid not null,
  email text not null,
  email_opt_in boolean not null default false,
  price_cents integer not null,
  status text not null default 'pending'
    check (status in ('pending', 'paid', 'generating', 'delivered', 'failed')),
  stripe_session_id text unique,
  stripe_payment_intent text,
  game_id text not null,
  market_key text not null,
  request jsonb not null,
  page_path text,
  paid_at timestamptz,
  generation_started_at timestamptz,
  delivered_at timestamptz,
  pick jsonb,
  pick_text text,
  model text,
  error text,
  flagged_at timestamptz,
  flag_reason text
);

create index if not exists chat_orders_email_status_idx on public.chat_orders (email, status);
create index if not exists chat_orders_memory_idx on public.chat_orders (game_id, market_key, delivered_at desc);

alter table public.chat_orders enable row level security;
