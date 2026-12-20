-- db lint: foreign keys on change_history had no covering index
create index change_history_shop_idx on public.change_history (shop_id);
create index change_history_change_request_idx on public.change_history (change_request_id);
