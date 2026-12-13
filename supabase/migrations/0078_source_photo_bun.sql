alter table public.characters add column photo_bun_visible boolean;

comment on column public.characters.photo_bun_visible is
  'True only when a distinct bun is visible in the original uploaded photo. Null is unclassified or legacy. The original photo is not retained by this feature.';
