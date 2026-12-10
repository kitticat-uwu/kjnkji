-- WebyTj: техзадание с сайта открывает бота. start_code одноразовый (t.me/<бот>?start=<код>), после входа в бота стирается;
-- client_chat = чат клиента в боте, чтобы команда могла ответить ему реплаем.
alter table public.leads add column if not exists start_code text;
alter table public.leads add column if not exists client_chat bigint;
create unique index if not exists leads_start_code on public.leads (start_code) where start_code is not null;
