-- CENTRAL DE GLOSAS (fase 4 do financeiro, seção 17 do prompt, 12/12/2026).
--
-- A glosa da avaliação cobrada pelo grupo guardava o valor glosado, a situação
-- do recurso, o prazo e o motivo do recurso. Faltava o que a central precisa
-- para responder "quanto perdemos e quanto recuperamos":
--   glosa_motivo              o motivo dado pelo convênio (o código ou o texto
--                             do demonstrativo) — diferente do motivo do recurso;
--   glosa_identificada_em     o dia em que a glosa apareceu;
--   glosa_recurso_enviado_em  o dia em que o recurso foi apresentado;
--   glosa_recuperado          quanto o recurso trouxe de volta.
-- A perda definitiva é conta (glosado − recuperado, quando o recurso termina),
-- e não coluna: duas fontes para o mesmo número é como elas começam a divergir.
--
-- A TRAVA DO MÊS FECHADO: os quatro campos entram na lista dos que podem mudar
-- com o período fechado, como os outros do recurso. A resposta do convênio
-- chega meses depois; registrar o motivo, a data ou o valor recuperado não
-- muda o faturado nem o recebido que alguém assinou. O dinheiro recuperado,
-- quando entra, é um pagamento — registrado como pagamento.
--
-- O HISTÓRICO: toda mudança nos campos da glosa (e a entrada e saída do
-- estado "glosa") vira uma linha na auditoria, com o antes e o depois.

alter table public.financeiro_atendimentos
  add column if not exists glosa_motivo text,
  add column if not exists glosa_identificada_em date,
  add column if not exists glosa_recurso_enviado_em date,
  add column if not exists glosa_recuperado numeric(12,2);

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'financeiro_atendimentos_glosa_recuperado_check') then
    alter table public.financeiro_atendimentos
      add constraint financeiro_atendimentos_glosa_recuperado_check check (glosa_recuperado is null or glosa_recuperado >= 0);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'financeiro_atendimentos_glosa_motivo_check') then
    alter table public.financeiro_atendimentos
      add constraint financeiro_atendimentos_glosa_motivo_check check (glosa_motivo is null or length(glosa_motivo) <= 500);
  end if;
end $$;

comment on column public.financeiro_atendimentos.glosa_motivo is 'Motivo da glosa dado pelo convênio (202612120008).';
comment on column public.financeiro_atendimentos.glosa_identificada_em is 'Dia em que a glosa foi identificada (202612120008).';
comment on column public.financeiro_atendimentos.glosa_recurso_enviado_em is 'Dia em que o recurso foi apresentado (202612120008).';
comment on column public.financeiro_atendimentos.glosa_recuperado is 'Quanto o recurso recuperou. A perda definitiva é glosado − recuperado quando o recurso termina (202612120008).';

-- A trava de sempre, com os quatro campos novos entre os livres.
create or replace function public.trava_financeiro_atendimentos()
 returns trigger
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_direto boolean := current_user in ('authenticated', 'anon')
    and coalesce(current_setting('avanest.escrita_financeira', true), '') <> 'sim';
  -- O acompanhamento do recurso de glosa não é dinheiro: a resposta do
  -- convênio chega meses depois, com o mês já fechado, e registrar "aceito"
  -- ou "negado" não muda nenhum número que alguém assinou. O motivo, as datas
  -- e o valor recuperado também não (202612120008).
  v_livres text[] := array['glosa_recurso_status', 'glosa_recurso_prazo', 'glosa_recurso_motivo', 'updated_at',
    'glosa_motivo', 'glosa_identificada_em', 'glosa_recurso_enviado_em', 'glosa_recuperado'];
begin
  if not v_direto then
    return case when tg_op = 'DELETE' then old else new end;
  end if;

  if tg_op = 'DELETE' then
    raise exception 'Use "Excluir lançamento": ele confere a permissão, recusa período fechado e grava a auditoria.';
  end if;

  if tg_op = 'INSERT' then
    if new.fechado_at is not null or new.fechado_by is not null then
      raise exception 'Lançamento não nasce fechado. Quem fecha é o fechamento do período.';
    end if;
    if exists (select 1 from public.financeiro_periodos
                where institution_id = new.institution_id
                  and periodo = coalesce(new.periodo, to_char(now(), 'YYYY-MM'))
                  and status = 'fechado') then
      raise exception 'O período % está fechado. Reabra o período antes de lançar nele.',
        coalesce(new.periodo, to_char(now(), 'YYYY-MM'));
    end if;
    return new;
  end if;

  -- UPDATE
  if new.fechado_at is distinct from old.fechado_at or new.fechado_by is distinct from old.fechado_by then
    raise exception 'Só o fechamento e a reabertura do período mexem na trava de um lançamento.';
  end if;
  if old.fechado_at is not null
     and (to_jsonb(new) - v_livres) is distinct from (to_jsonb(old) - v_livres) then
    raise exception 'Este período está fechado e não pode mais ser alterado.';
  end if;
  if new.periodo is distinct from old.periodo
     and exists (select 1 from public.financeiro_periodos
                  where institution_id = new.institution_id
                    and periodo = new.periodo
                    and status = 'fechado') then
    raise exception 'O período % está fechado. Não dá para mover um lançamento para dentro dele.', new.periodo;
  end if;
  return new;
end;
$function$;

-- O histórico da glosa.
create or replace function public.glosa_no_historico()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_campos constant text[] := array['status', 'glosa_valor', 'glosa_motivo', 'glosa_identificada_em', 'glosa_recurso_status',
    'glosa_recurso_prazo', 'glosa_recurso_motivo', 'glosa_recurso_enviado_em', 'glosa_recuperado'];
  v_antes jsonb := '{}'::jsonb;
  v_depois jsonb := '{}'::jsonb;
  v_campo text;
begin
  -- Só interessa o que é ou foi glosa.
  if old.status <> 'glosa' and new.status <> 'glosa' then
    return new;
  end if;
  foreach v_campo in array v_campos loop
    if (to_jsonb(old) -> v_campo) is distinct from (to_jsonb(new) -> v_campo) then
      v_antes := v_antes || jsonb_build_object(v_campo, to_jsonb(old) -> v_campo);
      v_depois := v_depois || jsonb_build_object(v_campo, to_jsonb(new) -> v_campo);
    end if;
  end loop;
  if v_depois = '{}'::jsonb then
    return new;
  end if;
  insert into public.auditoria (institution_id, actor_id, entidade, entidade_id, acao, detalhes, dados_anteriores, dados_novos)
  values (new.institution_id, auth.uid(), 'financeiro_atendimento', new.id, 'glosa_atualizada',
    jsonb_build_object('campos', (select jsonb_agg(k) from jsonb_object_keys(v_depois) k)), v_antes, v_depois);
  return new;
end;
$function$;

revoke all on function public.glosa_no_historico() from public, anon, authenticated;

drop trigger if exists glosa_no_historico on public.financeiro_atendimentos;
create trigger glosa_no_historico
  after update on public.financeiro_atendimentos
  for each row execute function public.glosa_no_historico();
