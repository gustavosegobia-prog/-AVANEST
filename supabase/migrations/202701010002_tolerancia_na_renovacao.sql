-- Quem está em dia não fica de fora na hora da renovação (01/01/2027).
--
-- A validade da assinatura termina exatamente quando o mês vira, e o Stripe só
-- cobra a mensalidade seguinte algum tempo depois: ele gera a fatura, espera
-- cerca de uma hora e então passa o cartão. Nesse intervalo "liberada" virava
-- falso, e o painel mandava um assinante em dia para "Sua assinatura venceu".
-- Acontecia todo mês, e sempre perto das 21h para quem entrou pelo teste grátis.
--
-- Agora a assinatura ativa, no cartão e sem cancelamento marcado continua
-- liberada por até 48 horas depois do fim do período. O prazo cobre a hora da
-- cobrança e um atraso do aviso do Stripe (ele reenvia por dias).
--
-- O QUE NÃO MUDA:
--   - teste grátis, cortesia e conta sem assinatura no cartão: sem tolerância;
--   - cancelamento marcado: o acesso acaba na data combinada;
--   - cartão recusado: o aviso do Stripe põe a organização em "suspenso", e
--     "suspenso" continua bloqueando na hora, com ou sem tolerância;
--   - assinatura_ate não é alterada, e nenhum dado é tocado.
--
-- É a mesma função de 202611250001, com uma condição a mais em "liberada". O
-- tipo de retorno é igual, então create or replace basta e as permissões ficam.

create or replace function public.minha_assinatura()
returns table(organizacao text, plano text, assinatura_ate timestamp with time zone, dias_restantes integer,
  profissionais integer, valor_mensal numeric, liberada boolean, cancelada_em timestamp with time zone,
  reembolso_devido boolean, dias_de_uso integer, prazo_de_reembolso integer, provedor text, tem_cobranca boolean,
  em_teste boolean)
language sql
stable security definer
set search_path to 'public'
as $function$
  select
    i.nome,
    i.plano,
    i.assinatura_ate,
    case when i.assinatura_ate is null then null
         else greatest(0, extract(day from i.assinatura_ate - now())::integer) end,
    public.contar_profissionais(i.id),
    round(public.contar_profissionais(i.id) * i.valor_por_profissional, 2),
    case
      when i.plano in ('suspenso','cancelado') then false
      when i.assinatura_ate is null then true
      -- A hora da renovação. O vínculo tem de ser uma assinatura de verdade
      -- ("sub_"): a sessão de um checkout que ninguém terminou ("cs_") não conta.
      when i.plano = 'ativo' and i.cancelada_em is null
           and i.pagamento_provedor = 'stripe' and i.pagamento_assinatura_id like 'sub\_%'
        then i.assinatura_ate > now() - interval '48 hours'
      else i.assinatura_ate > now()
    end,
    i.cancelada_em,
    -- Sem devolução desde 25/11/2026.
    false,
    case when public.inicio_do_ciclo(i.id) is null then null
         else floor(extract(epoch from (now() - public.inicio_do_ciclo(i.id))) / 86400)::integer end,
    0,
    i.pagamento_provedor,
    i.pagamento_assinatura_id is not null,
    public.assinatura_em_teste(i.id)
  from public.instituicoes i
  join public.perfis p on p.institution_id = i.id
  where p.id = auth.uid() and p.status = 'ativo';
$function$;

-- Repetidas de propósito: se um dia a função for recriada do zero, ela nasce
-- aberta para todos, e estas duas linhas fecham.
revoke all on function public.minha_assinatura() from public, anon;
grant execute on function public.minha_assinatura() to authenticated, service_role;
