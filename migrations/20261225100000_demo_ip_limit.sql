-- Public demo login: a per-network-address hourly limit. Only a keyed hash of the address is stored (never the address), and only for the demo account.
alter table public.change_requests add column client_ip_hash text;
create index change_requests_ip_idx on public.change_requests (owner_id, client_ip_hash, created_at desc) where client_ip_hash is not null;
