alter table public.orders
  add column shipping_quote jsonb,
  add column delivery_details_in_stripe boolean not null default false,
  add constraint orders_stripe_delivery_details_only check (
    not delivery_details_in_stripe or (
      shipping_address = '{}'::jsonb and contact_email is null and contact_phone is null
    )
  );

create function public.bind_cart_checkout(
  p_cart_id uuid,
  p_expected jsonb,
  p_payment_intent_id text,
  p_shipping_lines jsonb
)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  if p_shipping_lines is not null and (
    jsonb_typeof(p_shipping_lines) <> 'object'
    or exists (
      select 1 from jsonb_object_keys(p_expected) as expected(id)
      where jsonb_typeof(p_shipping_lines -> expected.id) is distinct from 'object'
    )
  ) then return false; end if;

  if not public.bind_cart_payment(p_cart_id, p_expected, p_payment_intent_id) then return false; end if;

  update public.orders
    set shipping_address = '{}'::jsonb,
        contact_email = null,
        contact_phone = null,
        delivery_details_in_stripe = true,
        shipping_quote = p_shipping_lines -> id::text
    where cart_id = p_cart_id and status = 'pending_payment' and p_expected ? id::text;
  return true;
end;
$$;

revoke all on function public.bind_cart_checkout(uuid, jsonb, text, jsonb) from public, anon, authenticated;
grant execute on function public.bind_cart_checkout(uuid, jsonb, text, jsonb) to service_role;

create function public.enqueue_stripe_delivery_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  email_kind text;
begin
  if new.status = 'paid' then
    email_kind := 'receipt';
  elsif new.status = 'pdf_ready'
        and new.pdf_url = 'order-pdfs/' || new.id::text || '/book.pdf' then
    email_kind := 'pdf_email';
  else
    return new;
  end if;

  insert into public.order_fulfillment_jobs (order_id, kind)
    values (new.id, email_kind) on conflict (order_id, kind) do nothing;
  return new;
end;
$$;

create trigger stripe_delivery_email
after update of status on public.orders
for each row when (
  new.delivery_details_in_stripe and new.stripe_payment_intent_id is not null
  and old.status is distinct from new.status
) execute function public.enqueue_stripe_delivery_email();

revoke all on function public.enqueue_stripe_delivery_email() from public, anon, authenticated;
