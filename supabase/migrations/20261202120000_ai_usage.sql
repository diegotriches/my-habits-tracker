-- Cota diária das funções de IA (Edge Function `ai-assistant`).
--
-- Cada pedido à IA custa dinheiro na conta da Anthropic: sem um limite, uma
-- conta (ou um bug que repita a chamada) geraria gasto sem controle. A Edge
-- Function chama `consume_ai_quota` antes de falar com a IA e
-- `refund_ai_quota` quando a IA falha (o usuário não perde a vez por erro
-- nosso).
--
-- O dia é o de São Paulo, o mesmo em que o app agrupa tudo.
--
-- As funções só podem ser chamadas pela chave de serviço (dentro da Edge
-- Function): se o app pudesse chamá-las, poderia zerar o próprio contador.
-- Pela mesma razão, a tabela não tem política de escrita para o usuário —
-- ele só lê o próprio uso.
--
-- Tabela nova: nada existente muda, e o app antigo continua funcionando.

begin;

create type public.ai_feature as enum ('insights', 'habit_draft');

create table public.ai_usage (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  feature public.ai_feature not null,
  count integer not null default 0 check (count >= 0),
  primary key (user_id, day, feature)
);

comment on table public.ai_usage is
  'Pedidos às funções de IA por usuário, dia (fuso de São Paulo) e função. Escrito só pela Edge Function ai-assistant.';

alter table public.ai_usage enable row level security;

create policy "ai_usage: usuário lê o próprio uso"
  on public.ai_usage for select
  to authenticated
  using (user_id = auth.uid());

-- Conta um pedido, se ainda houver cota. Devolve o total do dia já com este
-- pedido, ou null se a cota acabou (nada é gravado nesse caso).
create or replace function public.consume_ai_quota(
  p_user_id uuid,
  p_feature public.ai_feature,
  p_limit integer
)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_limit <= 0 then
    return null;
  end if;

  insert into public.ai_usage as u (user_id, day, feature, count)
  values (p_user_id, (now() at time zone 'America/Sao_Paulo')::date, p_feature, 1)
  on conflict (user_id, day, feature)
    do update set count = u.count + 1
    where u.count < p_limit
  returning u.count into v_count;

  return v_count;
end;
$$;

-- Devolve um pedido que falhou por erro da IA.
create or replace function public.refund_ai_quota(
  p_user_id uuid,
  p_feature public.ai_feature
)
returns void
language sql
security invoker
set search_path = ''
as $$
  update public.ai_usage
     set count = greatest(count - 1, 0)
   where user_id = p_user_id
     and feature = p_feature
     and day = (now() at time zone 'America/Sao_Paulo')::date;
$$;

revoke execute on function public.consume_ai_quota(uuid, public.ai_feature, integer)
  from public, anon, authenticated;
revoke execute on function public.refund_ai_quota(uuid, public.ai_feature)
  from public, anon, authenticated;
grant execute on function public.consume_ai_quota(uuid, public.ai_feature, integer)
  to service_role;
grant execute on function public.refund_ai_quota(uuid, public.ai_feature)
  to service_role;

grant select, insert, update, delete on public.ai_usage to service_role;
grant select on public.ai_usage to authenticated;

commit;
