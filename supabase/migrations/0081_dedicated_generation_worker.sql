begin;

-- Reuse the existing global generation lock and retry policy. Legacy
-- Studio workers continue to use their original ten-minute lease.
create function public.claim_order_generation_job()
returns setof public.order_fulfillment_jobs
language plpgsql
set search_path = ''
as $$
declare
  claimed_id uuid;
begin
  select id into claimed_id from public.claim_order_fulfillment_job('generate');
  if not found then return; end if;
  return query update public.order_fulfillment_jobs j
     set lease_until = clock_timestamp() + interval '90 seconds'
   where j.id = claimed_id
  returning j.*;
end;
$$;

create function public.renew_order_generation_lease(p_job_id uuid, p_attempt integer)
returns timestamptz
language sql
set search_path = ''
as $$
  update public.order_fulfillment_jobs
     set lease_until = clock_timestamp() + interval '90 seconds'
   where id = p_job_id and kind = 'generate' and attempts = p_attempt
     and completed_at is null and failed_at is null and lease_until > clock_timestamp()
  returning lease_until;
$$;

create function public.save_worker_order_page(
  p_order_id uuid, p_job_id uuid, p_attempt integer, p_page_id uuid,
  p_image_url text default null, p_verified boolean default null,
  p_quality text default null, p_error text default null, p_text_url text default null
)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  -- Lock the lease row so a concurrent claim cannot race a page checkpoint.
  perform 1 from public.order_fulfillment_jobs
   where id = p_job_id and order_id = p_order_id and kind = 'generate'
     and attempts = p_attempt and completed_at is null and failed_at is null
     and lease_until > clock_timestamp()
   for update;
  if not found then
    raise exception 'Generation lease lost' using errcode = '55000';
  end if;

  if p_text_url is not null then
    update public.order_pages set text_image_url = p_text_url
     where id = p_page_id and order_id = p_order_id and generation_status = 'done'
       and image_url = p_image_url and text_image_url is null;
  elsif p_image_url is not null then
    update public.order_pages
       set image_url = p_image_url, upscaled_image_url = p_image_url,
           generation_status = 'done', error_message = null, identity_verified = p_verified,
           generation_quality = coalesce(p_quality, generation_quality)
     where id = p_page_id and order_id = p_order_id
       and (generation_status is distinct from 'done' or image_url is null);
  elsif p_error is not null then
    update public.order_pages set generation_status = 'failed', error_message = p_error
     where id = p_page_id and order_id = p_order_id
       and (generation_status is distinct from 'done' or image_url is null);
  else
    raise exception 'No generation checkpoint provided';
  end if;
  return found;
end;
$$;

revoke all on function public.claim_order_generation_job() from public, anon, authenticated;
revoke all on function public.renew_order_generation_lease(uuid, integer) from public, anon, authenticated;
revoke all on function public.save_worker_order_page(uuid, uuid, integer, uuid, text, boolean, text, text, text) from public, anon, authenticated;
grant execute on function public.claim_order_generation_job() to service_role;
grant execute on function public.renew_order_generation_lease(uuid, integer) to service_role;
grant execute on function public.save_worker_order_page(uuid, uuid, integer, uuid, text, boolean, text, text, text) to service_role;

commit;
