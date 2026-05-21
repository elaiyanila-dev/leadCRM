alter table public.messages
  add column if not exists whatsapp_message_id text;

alter table public.messages
  add column if not exists whatsapp_status text;

alter table public.messages
  add column if not exists whatsapp_error text;

alter table public.messages
  add column if not exists whatsapp_raw_payload jsonb;

create unique index if not exists messages_whatsapp_message_id_key
  on public.messages (whatsapp_message_id)
  where whatsapp_message_id is not null;

comment on column public.messages.whatsapp_message_id is
  'WhatsApp wamid for this inbound or outbound CRM message.';

comment on column public.messages.whatsapp_status is
  'Latest WhatsApp delivery state, such as pending, sent, delivered, read, failed, or received.';

comment on column public.messages.whatsapp_error is
  'Latest WhatsApp API or delivery error message for this CRM message.';

comment on column public.messages.whatsapp_raw_payload is
  'Raw webhook or send payload returned by WhatsApp Cloud API for debugging and delivery tracking.';

notify pgrst, 'reload schema';
