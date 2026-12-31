-- Review requests are one per paid checkout. Reviews are one per delivered book.
create table public.review_requests (
  id uuid primary key default gen_random_uuid(),
  payment_intent_id text not null unique,
  order_id uuid not null references public.orders(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  due_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'sending', 'sent', 'failed', 'skipped')),
  attempts integer not null default 0,
  first_attempt_at timestamptz,
  lease_until timestamptz,
  sent_at timestamptz,
  recipient_key text,
  last_error text
);

create index review_requests_due on public.review_requests (due_at)
where status in ('pending', 'sending');

create table public.book_reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  story_id uuid not null references public.stories(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  display_name text not null check (char_length(display_name) between 1 and 40),
  body text not null check (char_length(body) between 1 and 1500),
  photo_paths text[] not null default '{}' check (cardinality(photo_paths) <= 2),
  video_path text,
  media_consent boolean not null default false,
  status text not null default 'pending' check (status in ('pending', 'published', 'hidden')),
  show_media boolean not null default false,
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  check (not show_media or (media_consent and status = 'published')),
  check (not featured or status = 'published')
);
create index book_reviews_public on public.book_reviews (story_id, created_at desc) where status = 'published';

create table public.review_suppressions (
  recipient_key text primary key,
  created_at timestamptz not null default now()
);

alter table public.review_requests enable row level security;
alter table public.book_reviews enable row level security;
alter table public.review_suppressions enable row level security;
revoke all on public.review_requests, public.book_reviews, public.review_suppressions from anon, authenticated;
grant select, insert, update, delete on public.review_requests, public.book_reviews, public.review_suppressions to service_role;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('review-media', 'review-media', false, 5242880, array['image/webp', 'video/mp4'])
on conflict (id) do nothing;

create function public.queue_delivered_book_review()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'delivered' and old.status is distinct from new.status
    and new.gelato_order_id is not null and left(new.stripe_payment_intent_id, 3) = 'pi_' then
    insert into public.review_requests (payment_intent_id, order_id, due_at)
    values (new.stripe_payment_intent_id, new.id, now() + interval '3 days')
    on conflict (payment_intent_id) do update set
      due_at = greatest(review_requests.due_at, excluded.due_at)
    where review_requests.status = 'pending';
  end if;
  return new;
end;
$$;

create trigger queue_delivered_book_review after update of status on public.orders
for each row execute function public.queue_delivered_book_review();

-- Studio can confirm a delivery when the carrier never reported it. An older
-- delivered order can also be queued explicitly, without a bulk backfill.
create function public.confirm_review_delivery(p_order_id uuid)
returns boolean language plpgsql set search_path = '' as $$
declare target public.orders%rowtype;
begin
  select * into target from public.orders
    where id = p_order_id and status in ('shipped', 'delivered')
      and gelato_order_id is not null and left(stripe_payment_intent_id, 3) = 'pi_'
    for update;
  if not found then return false; end if;
  if target.status = 'shipped' then
    update public.orders set status = 'delivered' where id = target.id;
  else
    insert into public.review_requests (payment_intent_id, order_id, due_at)
    values (target.stripe_payment_intent_id, target.id, now() + interval '3 days')
    on conflict (payment_intent_id) do nothing;
  end if;
  return true;
end;
$$;

create function public.claim_review_request()
returns setof public.review_requests language plpgsql set search_path = '' as $$
begin
  -- A retry after the mail provider's deduplication window is ambiguous.
  update public.review_requests set status = 'failed', lease_until = null,
    last_error = 'Retry window elapsed. Check the email provider before resending.'
  where (status = 'pending' or (status = 'sending' and lease_until <= now()))
    and (attempts >= 3 or first_attempt_at < now() - interval '22 hours');

  return query
  with next_request as (
    select request.id from public.review_requests request
    where (request.status = 'pending' or (request.status = 'sending' and request.lease_until <= now()))
      and request.due_at <= now()
      and not exists (
        select 1 from public.orders o
        where o.stripe_payment_intent_id = request.payment_intent_id
          and o.status in ('paid', 'generating', 'preview_ready', 'pdf_ready', 'sent_to_print', 'shipped')
      )
    order by request.due_at, request.id
    limit 1 for update of request skip locked
  )
  update public.review_requests request set status = 'sending', attempts = request.attempts + 1,
    lease_until = now() + interval '5 minutes', first_attempt_at = coalesce(request.first_attempt_at, now())
  from next_request where request.id = next_request.id returning request.*;
end;
$$;

create function public.submit_verified_book_review(
  p_token uuid, p_order_id uuid, p_rating integer, p_display_name text, p_body text,
  p_photo_paths text[], p_video_path text, p_media_consent boolean
) returns boolean language plpgsql set search_path = '' as $$
begin
  insert into public.book_reviews (order_id, story_id, rating, display_name, body, photo_paths, video_path, media_consent)
  select o.id, o.story_id, p_rating, p_display_name, p_body, p_photo_paths, p_video_path, p_media_consent
  from public.orders o join public.review_requests r on r.payment_intent_id = o.stripe_payment_intent_id
  where o.id = p_order_id and o.status = 'delivered' and o.gelato_order_id is not null
    and r.token = p_token and r.status = 'sent' and r.sent_at >= now() - interval '30 days'
    and (p_media_consent or (cardinality(p_photo_paths) = 0 and p_video_path is null))
  on conflict (order_id) do nothing;
  return found;
end;
$$;

revoke execute on function public.queue_delivered_book_review() from public, anon, authenticated;
revoke execute on function public.confirm_review_delivery(uuid), public.claim_review_request(),
  public.submit_verified_book_review(uuid, uuid, integer, text, text, text[], text, boolean) from public, anon, authenticated;
grant execute on function public.confirm_review_delivery(uuid), public.claim_review_request(),
  public.submit_verified_book_review(uuid, uuid, integer, text, text, text[], text, boolean) to service_role;
