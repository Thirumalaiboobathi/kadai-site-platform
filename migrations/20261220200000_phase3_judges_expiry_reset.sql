-- Phase 3: judge access to the demo shop, change expiry, nightly demo reset.
-- Owners and members still only READ their rows; all writes come from the platform's server routes.

-- A shop can have members besides its owner (the demo "judge" login uses Selvi's shop). Members keep their own
-- change requests and history (owner_id = the member), but share the shop's one-open-change rule and daily cap.
create table public.shop_members (
  shop_id  uuid not null references public.shops(id) on delete cascade,
  user_id  text not null references auth."user"(id) on delete cascade,
  primary key (shop_id, user_id)
);
create index shop_members_user_idx on public.shop_members (user_id);
alter table public.shop_members enable row level security;
create policy "members_select_own" on public.shop_members for select to authenticated
  using ((select auth.uid()) = user_id);
grant select on public.shop_members to authenticated;

drop policy "shops_select_own" on public.shops;
create policy "shops_select_own" on public.shops for select to authenticated
  using ((select auth.uid()) = owner_id
         or exists (select 1 from public.shop_members m where m.shop_id = shops.id and m.user_id = (select auth.uid())));

-- Only a shop flagged as demo is ever reset by the nightly job.
alter table public.shops
  add column is_demo       boolean not null default false,
  add column last_reset_at timestamptz;

-- 'reset': an approved change that the nightly reset put back to the starting content (can no longer be undone).
alter table public.change_requests drop constraint change_requests_status_check;
alter table public.change_requests add constraint change_requests_status_check
  check (status in ('processing','building','preview_ready','approving','approved','undoing','rolled_back','rejected','failed','reset'));

alter table public.change_history drop constraint change_history_kind_check;
alter table public.change_history add constraint change_history_kind_check
  check (kind in ('requested','previewed','approved','live','undone','rejected','failed','warning','expired','reset'));

-- expiry sweep and the daily cap both look at a shop's recent requests
create index change_requests_shop_created_idx on public.change_requests (shop_id, created_at desc);
create index change_requests_open_idx on public.change_requests (created_at) where status in ('processing','building','preview_ready');
