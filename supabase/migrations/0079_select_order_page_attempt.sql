alter table public.order_generation_history
  add column full_image_saved boolean not null default false;

alter table public.order_pages
  add column selected_attempt_id uuid;

create function public.clear_replaced_page_attempt()
returns trigger language plpgsql set search_path = ''
as $$
begin
  if new.image_url is distinct from old.image_url
    and new.selected_attempt_id is not distinct from old.selected_attempt_id then
    new.selected_attempt_id := null;
  end if;
  return new;
end;
$$;

create trigger clear_replaced_page_attempt
  before update of image_url on public.order_pages
  for each row execute function public.clear_replaced_page_attempt();

create function public.select_order_page_attempt(
  p_order_id uuid,
  p_attempt_id uuid,
  p_page_id uuid,
  p_expected_image text,
  p_expected_status text,
  p_image_path text,
  p_text_image_path text,
  p_allow_archive boolean
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  target_order public.orders%rowtype;
  attempt public.order_generation_history%rowtype;
  path_prefix text := 'order-pages/' || p_page_id::text || '/selected-' || p_attempt_id::text || '-';
begin
  select * into target_order from public.orders
  where id = p_order_id for update;
  if not found or target_order.archived or target_order.gelato_order_id is not null
    or target_order.status not in ('paid', 'generating', 'preview_ready', 'pdf_ready') then
    return false;
  end if;

  if exists (select 1 from public.order_fulfillment_jobs where order_id = p_order_id
      and kind = 'generate' and lease_until > now() and completed_at is null and failed_at is null)
    or exists (select 1 from public.order_fulfillment_jobs where order_id = p_order_id
      and kind = 'admin_print_failed') then
    return false;
  end if;

  select * into attempt from public.order_generation_history
  where id = p_attempt_id and order_id = p_order_id
    and created_at >= now() - interval '30 days'
    and page_number is not null and (full_image_saved or (image_saved and p_allow_archive));
  if not found or not starts_with(p_image_path, path_prefix)
    or (p_text_image_path is not null and not starts_with(p_text_image_path, path_prefix)) then
    return false;
  end if;

  update public.order_pages set
    image_url = p_image_path, upscaled_image_url = p_image_path,
    text_image_url = p_text_image_path, selected_attempt_id = p_attempt_id,
    generation_status = 'done', generation_quality = 'passed', identity_verified = true,
    error_message = null
  where id = p_page_id and order_id = p_order_id and page_number = attempt.page_number
    and generation_status in ('pending', 'failed', 'done')
    and generation_status = p_expected_status and image_url is not distinct from p_expected_image;
  if not found then return false; end if;

  update public.orders set pdf_url = null, pdf_page_count = null,
    status = case when status = 'pdf_ready' then 'preview_ready' else status end
  where id = p_order_id;
  return true;
end;
$$;

revoke all on function public.select_order_page_attempt(uuid, uuid, uuid, text, text, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.select_order_page_attempt(uuid, uuid, uuid, text, text, text, text, boolean)
  to service_role;
