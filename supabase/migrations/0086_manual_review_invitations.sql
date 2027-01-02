create table public.review_test_recipients (
  order_id uuid primary key references public.orders(id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '1 hour')
);

alter table public.review_test_recipients enable row level security;
revoke all on public.review_test_recipients from anon, authenticated;
grant select, insert, delete on public.review_test_recipients to service_role;

create function public.reserve_manual_review_request(p_order_id uuid, p_use_test_inbox boolean)
returns table (id uuid, token uuid) language plpgsql set search_path = '' as $$
declare
  target public.orders%rowtype;
  test_order_id uuid;
  reserved_id uuid;
  reserved_token uuid;
begin
  select * into target from public.orders o where o.id = p_order_id
    and o.status = 'delivered' and o.gelato_order_id is not null
    and left(o.stripe_payment_intent_id, 3) = 'pi_'
    for update;
  if not found then return; end if;

  if exists (
    select 1 from public.orders o where o.stripe_payment_intent_id = target.stripe_payment_intent_id
      and o.status in ('paid', 'generating', 'preview_ready', 'pdf_ready', 'sent_to_print', 'shipped')
  ) then return; end if;

  select t.order_id into test_order_id from public.review_test_recipients t
    join public.orders o on o.id = t.order_id
    where o.stripe_payment_intent_id = target.stripe_payment_intent_id and t.expires_at > now()
    order by t.order_id limit 1 for update of t;
  if (test_order_id is not null) is distinct from p_use_test_inbox
    or (test_order_id is not null and test_order_id <> p_order_id) then return; end if;

  -- Keep a manual send out of the automatic retry queue until its outcome is known.
  insert into public.review_requests as request (
    order_id, payment_intent_id, due_at, status, attempts, first_attempt_at, last_error
  ) values (
    target.id, target.stripe_payment_intent_id, now(), 'failed', 1, now(),
    'Manual send unconfirmed. Check Resend before retrying.'
  )
  on conflict (payment_intent_id) do update set
    order_id = excluded.order_id, status = excluded.status, attempts = excluded.attempts,
    first_attempt_at = excluded.first_attempt_at, last_error = excluded.last_error
  where request.status = 'pending' and request.attempts = 0
  returning request.id, request.token into reserved_id, reserved_token;

  if not found then return; end if;
  if test_order_id is not null then
    delete from public.review_test_recipients t where t.order_id = p_order_id;
  end if;
  return query select reserved_id, reserved_token;
end;
$$;

revoke execute on function public.reserve_manual_review_request(uuid, boolean) from public, anon, authenticated;
grant execute on function public.reserve_manual_review_request(uuid, boolean) to service_role;
