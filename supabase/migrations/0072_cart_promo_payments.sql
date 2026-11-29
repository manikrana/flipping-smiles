alter table public.orders add column promo_code text;

create function public.bind_cart_payment(
  p_cart_id uuid, p_expected jsonb, p_payment_intent_id text
)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  existing jsonb;
begin
  -- Lock in a consistent order so two tabs cannot both bind different intents.
  select jsonb_object_agg(id, stripe_payment_intent_id) into existing
    from (
      select id, stripe_payment_intent_id from public.orders
      where cart_id = p_cart_id and status = 'pending_payment'
      order by id for update
    ) as locked_orders;
  if existing is null or existing is distinct from p_expected then return false; end if;

  update public.orders set stripe_payment_intent_id = p_payment_intent_id
    where cart_id = p_cart_id and status = 'pending_payment' and p_expected ? id::text;
  return true;
end;
$$;

create function public.record_priced_order_payment(
  p_order_id uuid, p_payment_intent_id text, p_paid_cents integer, p_promo_code text
)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if p_paid_cents < 0 then return false; end if;
  update public.orders set amount_usd = p_paid_cents / 100.0, promo_code = nullif(p_promo_code, '')
    where id = p_order_id and status = 'pending_payment'
      and stripe_payment_intent_id = p_payment_intent_id;
  if not found then return false; end if;
  return public.mark_order_paid_and_enqueue(p_order_id);
end;
$$;

revoke all on function public.bind_cart_payment(uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.record_priced_order_payment(uuid, text, integer, text) from public, anon, authenticated;
grant execute on function public.bind_cart_payment(uuid, jsonb, text) to service_role;
grant execute on function public.record_priced_order_payment(uuid, text, integer, text) to service_role;
