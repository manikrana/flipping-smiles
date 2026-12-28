create function public.replace_worker_preview_artwork(
  p_order_id uuid, p_job_id uuid, p_attempt integer, p_page_id uuid,
  p_expected_url text, p_image_url text, p_verified boolean, p_quality text
)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  perform 1 from public.order_fulfillment_jobs
   where id = p_job_id and order_id = p_order_id and kind = 'generate'
     and attempts = p_attempt and completed_at is null and failed_at is null
     and lease_until > clock_timestamp()
   for update;
  if not found then
    raise exception 'Generation lease lost' using errcode = '55000';
  end if;

  update public.order_pages
     set image_url = p_image_url, upscaled_image_url = p_image_url, text_image_url = null,
         error_message = null, identity_verified = p_verified, generation_quality = p_quality
   where id = p_page_id and order_id = p_order_id
     and generation_status = 'done' and image_url = p_expected_url;
  return found;
end;
$$;

revoke all on function public.replace_worker_preview_artwork(uuid, uuid, integer, uuid, text, text, boolean, text)
  from public, anon, authenticated;
grant execute on function public.replace_worker_preview_artwork(uuid, uuid, integer, uuid, text, text, boolean, text)
  to service_role;
