alter table public.book_reviews
  add column family_media_path text,
  add column family_media_consent_at timestamptz,
  add column show_family_media boolean not null default false,
  add constraint book_reviews_family_media_consent check (
    (family_media_path is null) = (family_media_consent_at is null)
  ),
  add constraint book_reviews_family_media_visibility check (
    not show_family_media or (status = 'published' and family_media_consent_at is not null)
  ),
  add constraint book_reviews_family_media_path check (
    family_media_path is null or
    family_media_path ~ ('^' || order_id::text || '/family-[0-9a-f-]{36}\.(webp|mp4)$')
  );

create function public.submit_verified_book_review_with_testimonial(
  p_token uuid, p_order_id uuid, p_rating integer, p_display_name text, p_body text,
  p_photo_paths text[], p_video_path text, p_media_consent boolean,
  p_family_media_path text, p_family_consent boolean
) returns boolean language plpgsql set search_path = '' as $$
begin
  if p_family_media_path is not null and p_family_consent is not true then
    return false;
  end if;

  if not public.submit_verified_book_review(
    p_token, p_order_id, p_rating, p_display_name, p_body,
    p_photo_paths, p_video_path, p_media_consent
  ) then
    return false;
  end if;

  if p_family_media_path is not null then
    update public.book_reviews
    set family_media_path = p_family_media_path, family_media_consent_at = now()
    where order_id = p_order_id;
  end if;
  return true;
end;
$$;

revoke execute on function public.submit_verified_book_review_with_testimonial(
  uuid, uuid, integer, text, text, text[], text, boolean, text, boolean
) from public, anon, authenticated;
grant execute on function public.submit_verified_book_review_with_testimonial(
  uuid, uuid, integer, text, text, text[], text, boolean, text, boolean
) to service_role;
