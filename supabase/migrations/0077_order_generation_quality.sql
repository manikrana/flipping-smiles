alter table orders add column cover_quality text
  check (cover_quality in ('pending', 'passed', 'review'));
alter table order_pages add column generation_quality text
  check (generation_quality in ('pending', 'passed', 'review'));

insert into storage.buckets (id, name, public)
values ('generation-history', 'generation-history', false);

create table order_generation_history (
  id uuid primary key,
  order_id uuid references orders(id) on delete set null,
  run_id uuid not null,
  page_number integer,
  attempt integer not null check (attempt >= 0),
  stage text not null,
  outcome text not null,
  reason text,
  model text not null,
  prompt_version text not null,
  reference_angle text,
  image_saved boolean not null default false,
  head_saved boolean not null default false,
  reviewer_label text check (reviewer_label in ('looks_good', 'hair', 'anatomy', 'other')),
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);
create index on order_generation_history (order_id, created_at desc);
create index on order_generation_history (created_at);
alter table order_generation_history enable row level security;
revoke all on order_generation_history from anon, authenticated;
grant select, insert, update, delete on order_generation_history to service_role;
