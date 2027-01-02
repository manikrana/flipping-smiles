alter table public.orders add column cover_manually_approved_at timestamptz;

create function public.clear_manual_cover_approval()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.cover_manually_approved_at is not null
    and new.cover_image_url is distinct from old.cover_image_url
    and new.cover_quality is not distinct from old.cover_quality then
    new.cover_quality := 'review';
  end if;
  if new.cover_image_url is distinct from old.cover_image_url or new.cover_quality is distinct from 'passed' then
    new.cover_manually_approved_at := null;
  end if;
  return new;
end;
$$;

create trigger clear_manual_cover_approval
  before update of cover_image_url, cover_quality on public.orders
  for each row execute function public.clear_manual_cover_approval();

create function public.approve_saved_order_cover(p_order_id uuid, p_expected_cover text)
returns boolean language plpgsql set search_path = '' as $$
declare
  target public.orders%rowtype;
  approved_at timestamptz := now();
begin
  select * into target from public.orders where id = p_order_id for update;
  if not found or target.archived or target.gelato_order_id is not null
    or target.status not in ('paid', 'preview_ready', 'pdf_ready')
    or p_expected_cover is null or btrim(p_expected_cover) = ''
    or target.cover_image_url is distinct from p_expected_cover then
    return false;
  end if;

  if exists (select 1 from public.order_fulfillment_jobs where order_id = p_order_id
      and kind = 'generate' and lease_until > now() and completed_at is null and failed_at is null)
    or exists (select 1 from public.order_fulfillment_jobs where order_id = p_order_id
      and kind = 'admin_print_failed') then
    return false;
  end if;

  if target.cover_quality = 'passed' and target.cover_manually_approved_at is not null then
    return true;
  end if;
  if target.cover_quality is distinct from 'review' then return false; end if;

  update public.orders set cover_quality = 'passed', cover_manually_approved_at = approved_at
    where id = p_order_id;
  insert into public.order_generation_history (
    id, order_id, run_id, attempt, stage, outcome, reason, model, prompt_version, reviewer_label, reviewed_at
  ) values (
    gen_random_uuid(), p_order_id, gen_random_uuid(), 0, 'manual cover approval', 'approved',
    'Studio approved the saved cover after manual review. The artwork was not replaced.',
    'manual', 'studio', 'looks_good', approved_at
  );
  return true;
end;
$$;

revoke all on function public.clear_manual_cover_approval() from public, anon, authenticated;
revoke all on function public.approve_saved_order_cover(uuid, text) from public, anon, authenticated;
grant execute on function public.approve_saved_order_cover(uuid, text) to service_role;
