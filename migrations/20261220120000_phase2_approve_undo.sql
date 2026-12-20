-- Phase 2: approve / undo / go-live tracking, change card, shop production URL.
-- Owners still only READ their rows; all writes come from the platform's server routes.

alter table public.shops add column production_url text;

-- status: 'undone' becomes 'rolled_back'; add the in-between states approving / undoing
alter table public.change_requests drop constraint change_requests_status_check;
update public.change_requests set status = 'rolled_back' where status = 'undone';
alter table public.change_requests add constraint change_requests_status_check
  check (status in ('processing','building','preview_ready','approving','approved','undoing','rolled_back','rejected','failed'));

alter table public.change_requests
  add column error_code         text,          -- machine reason for the message shown to the owner
  add column diff               jsonb,         -- change card: field-level diff of the content JSON
  add column merge_sha          text,          -- squash-merge commit on main
  add column merged_at          timestamptz,
  add column prev_deployment_id text,          -- production deployment that was live before this change
  add column live_at            timestamptz,   -- production deployment of the merge finished
  add column rolled_back_at     timestamptz,
  add column undo_warning       text;          -- set when the rollback worked but the revert commit did not

-- 'approving' still counts as the shop's one open change
drop index public.change_requests_one_open_per_shop;
create unique index change_requests_one_open_per_shop on public.change_requests (shop_id)
  where status in ('processing','building','preview_ready','approving');

alter table public.change_history drop constraint change_history_kind_check;
alter table public.change_history add constraint change_history_kind_check
  check (kind in ('requested','previewed','approved','live','undone','rejected','failed','warning'));
