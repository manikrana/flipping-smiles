begin;

create or replace function public.record_order_pdf(p_order_id uuid, p_path text, p_page_count integer)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.orders
     set pdf_url = p_path, pdf_page_count = p_page_count, status = 'pdf_ready'
   where id = p_order_id and status in ('paid', 'generating', 'preview_ready', 'pdf_ready')
     and p_path = 'order-pdfs/' || p_order_id::text || '/book.pdf'
     and p_page_count > 0;
  return found;
end;
$$;

create or replace function public.enqueue_stripe_delivery_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'paid' then
    insert into public.order_fulfillment_jobs (order_id, kind)
      values (new.id, 'receipt') on conflict (order_id, kind) do nothing;
  end if;
  return new;
end;
$$;

create function public.approved_order_pdf_path(p_order public.orders)
returns text
language sql stable
set search_path = ''
as $$
  select case when (p_order).status in ('sent_to_print', 'shipped', 'delivered')
    and nullif(btrim((p_order).gelato_order_id), '') is not null
    and (p_order).pdf_url = 'order-pdfs/' || (p_order).id::text || '/book.pdf'
    then (p_order).pdf_url end;
$$;

revoke all on function public.approved_order_pdf_path(public.orders) from public, anon, authenticated;
grant execute on function public.approved_order_pdf_path(public.orders) to service_role;

create function public.enqueue_approved_order_pdf_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if public.approved_order_pdf_path(new) is not null
    and (new.delivery_details_in_stripe or nullif(btrim(new.contact_email), '') is not null) then
    insert into public.order_fulfillment_jobs (order_id, kind)
      values (new.id, 'pdf_email') on conflict (order_id, kind) do nothing;
  end if;
  return new;
end;
$$;

create trigger approved_order_pdf_email
after update of status, gelato_order_id on public.orders
for each row when (
  new.status = 'sent_to_print'
  and (old.status is distinct from new.status or old.gelato_order_id is distinct from new.gelato_order_id)
) execute function public.enqueue_approved_order_pdf_email();

revoke all on function public.enqueue_approved_order_pdf_email() from public, anon, authenticated;

create or replace function public.claim_order_fulfillment_job(p_kind text, p_order_id uuid default null)
returns setof public.order_fulfillment_jobs
language plpgsql
set search_path = ''
as $$
begin
  if p_kind = 'generate' then
    if not pg_try_advisory_xact_lock(710001) then return; end if;
    if exists (
      select 1 from public.order_fulfillment_jobs
       where kind = 'generate' and lease_until > now()
         and completed_at is null and failed_at is null
    ) then return; end if;
  end if;

  -- Keep legacy PDF jobs parked while the book is still under review.
  update public.order_fulfillment_jobs j
     set failed_at = now(), last_error = 'Worker lease expired after final attempt'
   where j.kind = p_kind and j.attempts >= 5 and j.lease_until <= now()
     and j.completed_at is null and j.failed_at is null
     and (j.kind <> 'pdf_email' or exists (
       select 1 from public.orders o where o.id = j.order_id
         and public.approved_order_pdf_path(o) is not null
     ));

  return query
  with candidate as (
    select j.id
      from public.order_fulfillment_jobs j
     where j.kind = p_kind and (p_order_id is null or j.order_id = p_order_id)
       and j.available_at <= now() and j.attempts < 5
       and j.completed_at is null and j.failed_at is null
       and (j.lease_until is null or j.lease_until <= now())
       and (j.kind <> 'pdf_email' or (
         exists (
           select 1 from public.orders o where o.id = j.order_id
             and public.approved_order_pdf_path(o) is not null
         ) and not exists (
           select 1 from public.order_fulfillment_jobs receipt
            where receipt.order_id = j.order_id and receipt.kind = 'receipt'
              and receipt.completed_at is null and receipt.failed_at is null
         )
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

create or replace function public.get_order_pdf_download(p_token uuid)
returns text
language sql stable
set search_path = ''
as $$
  select public.approved_order_pdf_path(o)
    from public.order_fulfillment_jobs j
    join public.orders o on o.id = j.order_id
   where j.id = p_token and j.kind = 'pdf_email'
     and j.completed_at is not null
     and j.completed_at > now() - interval '30 days';
$$;

commit;
