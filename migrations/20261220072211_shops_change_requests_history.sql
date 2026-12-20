-- shops, change_requests, change_history
-- Owners can only READ their rows. All writes come from the platform's server routes (service_role).

create table public.shops (
  id           uuid primary key default gen_random_uuid(),
  owner_id     text not null references auth."user"(id) on delete cascade,
  name         text not null,
  github_repo  text not null,          -- owner/repo of the shop website
  amplify_app  text not null,          -- Amplify Gen 3 app name of the shop website
  created_at   timestamptz not null default now()
);
create unique index shops_owner_idx on public.shops (owner_id);
alter table public.shops enable row level security;
create policy "shops_select_own" on public.shops for select to authenticated
  using ((select auth.uid()) = owner_id);
grant select on public.shops to authenticated;

create table public.change_requests (
  id            uuid primary key default gen_random_uuid(),
  shop_id       uuid not null references public.shops(id) on delete cascade,
  owner_id      text not null references auth."user"(id) on delete cascade,
  request_text  text not null,
  status        text not null default 'processing'
                check (status in ('processing','building','preview_ready','approved','undone','rejected','failed')),
  summary       text,                  -- plain-language answer for the owner (no <thinking>)
  branch        text,
  pr_number     integer,
  pr_url        text,
  preview_url   text,
  error         text,
  tokens_in     integer,
  tokens_out    integer,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index change_requests_owner_idx on public.change_requests (owner_id, created_at desc);
-- one open change request per shop at a time
create unique index change_requests_one_open_per_shop on public.change_requests (shop_id)
  where status in ('processing','building','preview_ready');
alter table public.change_requests enable row level security;
create policy "cr_select_own" on public.change_requests for select to authenticated
  using ((select auth.uid()) = owner_id);
grant select on public.change_requests to authenticated;

create table public.change_history (
  id                 uuid primary key default gen_random_uuid(),
  shop_id            uuid not null references public.shops(id) on delete cascade,
  change_request_id  uuid references public.change_requests(id) on delete set null,
  owner_id           text not null references auth."user"(id) on delete cascade,
  kind               text not null check (kind in ('requested','previewed','approved','undone','rejected','failed')),
  summary            text not null,    -- plain language, safe to show the owner
  created_at         timestamptz not null default now()
);
create index change_history_owner_idx on public.change_history (owner_id, created_at desc);
alter table public.change_history enable row level security;
create policy "ch_select_own" on public.change_history for select to authenticated
  using ((select auth.uid()) = owner_id);
grant select on public.change_history to authenticated;
