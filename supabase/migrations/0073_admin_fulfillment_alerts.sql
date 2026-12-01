alter table public.order_fulfillment_jobs
  drop constraint order_fulfillment_jobs_kind_check,
  add constraint order_fulfillment_jobs_kind_check check (kind in (
    'receipt', 'generate', 'pdf_email', 'admin_print_review',
    'admin_receipt_failed', 'admin_generate_failed', 'admin_pdf_email_failed',
    'admin_print_failed'
  ));

create function public.enqueue_order_print_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.archived is true or new.status <> 'pdf_ready' then return new; end if;

  if new.pdf_url = 'order-pdfs/' || new.id::text || '/book.pdf'
     and (old.status is distinct from new.status or old.pdf_url is distinct from new.pdf_url) then
    insert into public.order_fulfillment_jobs (order_id, kind)
      values (new.id, 'admin_print_review') on conflict (order_id, kind) do nothing;
  end if;

  return new;
end;
$$;

create trigger order_print_alert
after update of status, pdf_url on public.orders
for each row execute function public.enqueue_order_print_alert();

create function public.enqueue_order_job_failure_alert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.order_fulfillment_jobs (order_id, kind)
    values (new.order_id, 'admin_' || new.kind || '_failed')
    on conflict (order_id, kind) do nothing;
  return new;
end;
$$;

create trigger order_job_failure_alert
after update of failed_at on public.order_fulfillment_jobs
for each row when (
  old.failed_at is null and new.failed_at is not null
  and new.kind in ('receipt', 'generate', 'pdf_email')
) execute function public.enqueue_order_job_failure_alert();

revoke all on function public.enqueue_order_print_alert() from public, anon, authenticated;
revoke all on function public.enqueue_order_job_failure_alert() from public, anon, authenticated;
