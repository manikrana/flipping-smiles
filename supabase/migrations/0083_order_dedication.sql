-- The customer's own dedication, a paid extra added at checkout. Null means the
-- book prints its usual dedication.
alter table public.orders add column if not exists dedication_text text
  constraint orders_dedication_text_length check (char_length(dedication_text) between 1 and 200);
