create table public.order_fulfillment_jobs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  kind text not null check (kind in ('receipt', 'generate', 'pdf_email')),
  created_at timestamptz not null default now(),
  available_at timestamptz not null default now(),
  lease_until timestamptz,
  attempts integer not null default 0,
  completed_at timestamptz,
  failed_at timestamptz,
  last_error text,
  unique (order_id, kind)
);

alter table public.order_fulfillment_jobs enable row level security;
revoke all on public.order_fulfillment_jobs from public, anon, authenticated;
grant select, insert, update on public.order_fulfillment_jobs to service_role;

create index order_fulfillment_jobs_pending
  on public.order_fulfillment_jobs (kind, available_at)
  where completed_at is null and failed_at is null;

create function public.mark_order_paid_and_enqueue(p_order_id uuid)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  recipient text;
begin
  update public.orders set status = 'paid'
    where id = p_order_id and status = 'pending_payment'
    returning contact_email into recipient;
  if not found then return false; end if;

  insert into public.order_fulfillment_jobs (order_id, kind)
    values (p_order_id, 'generate') on conflict (order_id, kind) do nothing;
  if nullif(btrim(recipient), '') is not null then
    insert into public.order_fulfillment_jobs (order_id, kind)
      values (p_order_id, 'receipt') on conflict (order_id, kind) do nothing;
  end if;
  return true;
end;
$$;

create function public.claim_order_fulfillment_job(p_kind text, p_order_id uuid default null)
returns setof public.order_fulfillment_jobs
language plpgsql
set search_path = ''
as $$
begin
  if p_kind = 'generate' then
    -- Limit expensive full-book generation across overlapping scheduler ticks.
    if not pg_try_advisory_xact_lock(710001) then return; end if;
    if exists (
      select 1 from public.order_fulfillment_jobs
       where kind = 'generate' and lease_until > now()
         and completed_at is null and failed_at is null
    ) then return; end if;
  end if;

  -- Reap a job whose final worker disappeared before recording an outcome.
  update public.order_fulfillment_jobs
     set failed_at = now(), last_error = 'Worker lease expired after final attempt'
   where kind = p_kind and attempts >= 5 and lease_until <= now()
     and completed_at is null and failed_at is null;

  return query
  with candidate as (
    select j.id
      from public.order_fulfillment_jobs j
     where j.kind = p_kind and (p_order_id is null or j.order_id = p_order_id)
       and j.available_at <= now() and j.attempts < 5
       and j.completed_at is null and j.failed_at is null
       and (j.lease_until is null or j.lease_until <= now())
       and (j.kind <> 'pdf_email' or not exists (
         select 1 from public.order_fulfillment_jobs receipt
          where receipt.order_id = j.order_id and receipt.kind = 'receipt'
            and receipt.completed_at is null and receipt.failed_at is null
       ))
     order by j.available_at, j.created_at
     limit 1
     for update of j skip locked
  )
  update public.order_fulfillment_jobs j
     set attempts = j.attempts + 1, lease_until = now() + interval '10 minutes'
    from candidate where j.id = candidate.id returning j.*;
end;
$$;

create function public.record_order_pdf(p_order_id uuid, p_path text, p_page_count integer)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  recipient text;
begin
  update public.orders
     set pdf_url = p_path, pdf_page_count = p_page_count, status = 'pdf_ready'
   where id = p_order_id and status in ('paid', 'generating', 'preview_ready', 'pdf_ready')
     and p_path = 'order-pdfs/' || p_order_id::text || '/book.pdf'
     and p_page_count > 0
   returning contact_email into recipient;
  if not found then return false; end if;

  if nullif(btrim(recipient), '') is not null then
    insert into public.order_fulfillment_jobs (order_id, kind)
      values (p_order_id, 'pdf_email') on conflict (order_id, kind) do nothing;
  end if;
  return true;
end;
$$;

create function public.get_order_pdf_download(p_token uuid)
returns text
language sql stable
set search_path = ''
as $$
  select o.pdf_url
    from public.order_fulfillment_jobs j
    join public.orders o on o.id = j.order_id
   where j.id = p_token and j.kind = 'pdf_email'
     and j.completed_at is not null
     and j.completed_at > now() - interval '30 days'
     and o.status in ('pdf_ready', 'sent_to_print', 'shipped', 'delivered')
     and o.pdf_url = 'order-pdfs/' || o.id::text || '/book.pdf';
$$;

revoke all on function public.mark_order_paid_and_enqueue(uuid) from public, anon, authenticated;
revoke all on function public.claim_order_fulfillment_job(text, uuid) from public, anon, authenticated;
revoke all on function public.record_order_pdf(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.mark_order_paid_and_enqueue(uuid) to service_role;
grant execute on function public.claim_order_fulfillment_job(text, uuid) to service_role;
grant execute on function public.record_order_pdf(uuid, text, integer) to service_role;
revoke all on function public.get_order_pdf_download(uuid) from public, anon, authenticated;
grant execute on function public.get_order_pdf_download(uuid) to service_role;
