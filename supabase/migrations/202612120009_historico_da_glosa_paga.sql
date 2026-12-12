-- O HISTÓRICO TAMBÉM DA GLOSA JÁ PAGA (12/12/2026).
--
-- Achado da revisão automática do PR #248: depois que o dinheiro do recurso
-- quita a avaliação, a situação passa de "glosa" para "pago" e a central de
-- glosas continua mostrando e deixando editar os campos dela (lib/central-de-
-- glosas.ts: fica quem tem o valor glosado registrado). Mas o gatilho da
-- 202612120008 só gravava quando a linha estava ou ia para "glosa", e as
-- mudanças feitas depois de paga não entravam no histórico.
--
-- Agora vale a mesma regra da central: grava se a linha está (ou esteve, nesta
-- mudança) em "glosa", ou se tem valor glosado registrado. O resto do gatilho
-- não muda.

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
  -- Só interessa o que é ou foi glosa: em "glosa" agora ou antes desta
  -- mudança, ou com o valor glosado registrado (a glosa recuperada e paga).
  if not (old.status = 'glosa' or new.status = 'glosa'
          or coalesce(old.glosa_valor, 0) > 0 or coalesce(new.glosa_valor, 0) > 0) then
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
