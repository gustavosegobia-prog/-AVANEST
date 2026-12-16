-- AVALIAÇÃO SÓ ENTRA NO REPASSE QUITADA (revisão do PR #249, 16/12/2026).
--
-- O fechamento de 202612120010 aceitava a avaliação com qualquer valor já
-- recebido. Recebida em parte, ela ainda espera dinheiro; o pagamento do
-- repasse marca a avaliação inteira como repassada (repasse_status = 'pago')
-- e o resto que chegasse depois nunca entraria num repasse.
--
-- Agora a avaliação entra quando não se espera mais nada dela: paga por
-- inteiro (status 'pago') ou com a glosa encerrada (recurso aceito ou
-- negado). Só muda essa condição e o texto do erro; o resto da função é o
-- mesmo. A tela já usa a mesma regra (lib/repasses-do-grupo.ts,
-- avaliacaoQuitada).

create or replace function public.fechar_repasse(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inst uuid := public.current_institution_id();
  v_eu uuid := auth.uid();
  v_medico uuid;
  v_comp text := p->>'competencia';
  v_fim date;
  v_pct numeric := coalesce((p->'regra'->>'percentual')::numeric, 100);
  v_taxa numeric := coalesce((p->'regra'->>'taxa_administrativa')::numeric, 0);
  v_ret numeric := coalesce((p->'regra'->>'retencao')::numeric, 0);
  v_adiant numeric := round(coalesce((p->>'adiantamentos')::numeric, 0), 2);
  v_item jsonb; v_aj jsonb; v_origem text; v_id uuid;
  v_base numeric; v_parte numeric; v_conf numeric; v_data date; v_receb date; v_conv text; v_hosp text;
  v_bruto numeric := 0; v_parte_total numeric := 0; v_ajustes numeric := 0; v_ajustes_lista jsonb := '[]'::jsonb;
  v_taxa_val numeric; v_ret_val numeric; v_liq numeric;
  v_itens jsonb := '[]'::jsonb; v_regra jsonb; v_fech uuid;
begin
  if not (public.current_has_permission('financeiro') and public.modulo_liberado('financeiro')) then
    raise exception 'Só o financeiro do grupo fecha repasses.';
  end if;
  begin
    v_medico := (p->>'medico_id')::uuid;
  exception when others then
    raise exception 'Médico inválido.';
  end;
  if v_comp is null or v_comp !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Competência inválida.';
  end if;
  v_fim := (to_date(v_comp || '-01', 'YYYY-MM-DD') + interval '1 month' - interval '1 day')::date;
  if v_medico is null or not exists (select 1 from public.perfis where id = v_medico and institution_id = v_inst) then
    raise exception 'Médico não encontrado nesta organização.';
  end if;
  if v_pct < 0 or v_pct > 100 or v_taxa < 0 or v_taxa > 100 or v_ret < 0 or v_ret > 100 then
    raise exception 'Percentual, taxa e retenção vão de 0 a 100.';
  end if;
  if v_adiant < 0 then
    raise exception 'O adiantamento não pode ser negativo.';
  end if;
  if jsonb_typeof(p->'itens') is distinct from 'array' or jsonb_array_length(p->'itens') = 0 then
    raise exception 'Escolha ao menos um item para o repasse.';
  end if;
  if (p->'regra'->>'regra_id') is not null and not exists (
       select 1 from public.regras_de_repasse where id = (p->'regra'->>'regra_id')::uuid and institution_id = v_inst) then
    raise exception 'A regra escolhida não é desta organização.';
  end if;

  for v_item in select * from jsonb_array_elements(p->'itens') loop
    v_origem := v_item->>'origem';
    v_id := (v_item->>'id')::uuid;
    v_base := null; v_conf := null;
    if v_origem = 'producao' then
      select d.valor, d.data, d.grupo_recebido_em, d.convenio, (select l.nome from public.locais_atendimento l where l.id = d.local_id)
        into v_base, v_data, v_receb, v_conv, v_hosp
        from public.producao_do_dia d
       where d.id = v_id and d.institution_id = v_inst and d.perfil_id = v_medico and d.envio_status = 'aprovado'
         and d.grupo_recebido_em is not null and d.grupo_recebido_em <= v_fim and d.repassado_em is null
       for update;
    elsif v_origem = 'lancamento' then
      select d.valor, d.data, d.grupo_recebido_em, d.convenio,
             coalesce(nullif(trim(d.local_texto), ''), (select l.nome from public.locais_atendimento l where l.id = d.local_id))
        into v_base, v_data, v_receb, v_conv, v_hosp
        from public.lancamentos_pessoais d
       where d.id = v_id and d.institution_id = v_inst and d.perfil_id = v_medico and d.envio_status = 'aprovado'
         and d.grupo_recebido_em is not null and d.grupo_recebido_em <= v_fim and d.repassado_em is null
       for update;
    elsif v_origem = 'grupo' then
      select g.valor, g.data, g.recebido_em, g.convenio,
             coalesce(nullif(trim(g.local_texto), ''), (select l.nome from public.locais_atendimento l where l.id = g.local_id)),
             nullif(g.repasse_valor, 0)
        into v_base, v_data, v_receb, v_conv, v_hosp, v_conf
        from public.lancamentos_do_grupo g
       where g.id = v_id and g.institution_id = v_inst and g.medico_id = v_medico and g.situacao = 'recebido'
         and coalesce(g.recebido_em, g.data) <= v_fim and g.repasse_status = 'pendente'
       for update;
    elsif v_origem = 'consulta' then
      select f.recebido, f.created_at::date, f.data_recebimento, f.convenio, f.hospital, nullif(f.repasse_valor, 0)
        into v_base, v_data, v_receb, v_conv, v_hosp, v_conf
        from public.financeiro_atendimentos f
       where f.id = v_id and f.institution_id = v_inst and f.medico_id = v_medico
         -- Quitada: paga por inteiro, ou com a glosa encerrada (recurso aceito ou negado).
         and (f.status = 'pago' or (f.status = 'glosa' and f.glosa_recurso_status in ('aceito', 'negado')))
         and f.recebido > 0 and coalesce(f.data_recebimento, f.created_at::date) <= v_fim
         and coalesce(f.repasse_status, 'pendente') <> 'pago'
       for update;
    else
      raise exception 'Origem de item inválida.';
    end if;
    if v_base is null then
      raise exception 'Um dos itens não pode entrar: não é deste médico, ainda não foi recebido (ou quitado, no caso da avaliação) até o fim da competência ou já foi repassado.';
    end if;
    if exists (select 1 from public.fechamento_de_repasse_itens where origem = v_origem and item_id = v_id) then
      raise exception 'Um dos itens já está em outro fechamento de repasse.';
    end if;
    v_parte := case when v_conf is not null then least(v_conf, v_base) else round(v_base * v_pct / 100, 2) end;
    v_bruto := v_bruto + v_base;
    v_parte_total := v_parte_total + v_parte;
    v_itens := v_itens || jsonb_build_array(jsonb_build_object(
      'origem', v_origem, 'id', v_id, 'data', v_data, 'recebido_em', v_receb, 'convenio', v_conv, 'hospital', v_hosp,
      'base', v_base, 'parte', v_parte, 'repasse_do_item', v_conf is not null));
  end loop;

  for v_aj in select * from jsonb_array_elements(coalesce(p->'ajustes', '[]'::jsonb)) loop
    if length(trim(coalesce(v_aj->>'descricao', ''))) < 3 then
      raise exception 'Todo ajuste precisa de uma descrição.';
    end if;
    if coalesce((v_aj->>'valor')::numeric, 0) = 0 then
      raise exception 'Ajuste sem valor.';
    end if;
    v_ajustes := v_ajustes + round((v_aj->>'valor')::numeric, 2);
    v_ajustes_lista := v_ajustes_lista || jsonb_build_array(jsonb_build_object('descricao', trim(v_aj->>'descricao'), 'valor', round((v_aj->>'valor')::numeric, 2)));
  end loop;

  v_taxa_val := round(v_parte_total * v_taxa / 100, 2);
  v_ret_val := round((v_parte_total - v_taxa_val) * v_ret / 100, 2);
  v_liq := v_parte_total - v_taxa_val - v_ret_val + v_ajustes - v_adiant;
  if v_liq < 0 then
    raise exception 'O líquido ficou negativo: revise os adiantamentos e os ajustes.';
  end if;
  v_regra := jsonb_build_object('percentual', v_pct, 'taxa_administrativa', v_taxa, 'retencao', v_ret,
    'regra_id', p->'regra'->'regra_id', 'vigente_de', p->'regra'->'vigente_de', 'origem', coalesce(p->'regra'->>'origem', 'informada'));

  insert into public.fechamentos_de_repasse (institution_id, medico_id, competencia, regra, itens, bruto, parte,
    taxa_administrativa, retencao, ajustes, ajustes_total, adiantamentos, liquido, observacao, confirmado_por)
  values (v_inst, v_medico, v_comp, v_regra, v_itens, v_bruto, v_parte_total, v_taxa_val, v_ret_val, v_ajustes_lista,
    v_ajustes, v_adiant, v_liq, nullif(trim(coalesce(p->>'observacao', '')), ''), v_eu)
  returning id into v_fech;

  begin
    insert into public.fechamento_de_repasse_itens (fechamento_id, institution_id, origem, item_id, base, parte)
    select v_fech, v_inst, x->>'origem', (x->>'id')::uuid, (x->>'base')::numeric, (x->>'parte')::numeric
      from jsonb_array_elements(v_itens) x;
  exception when unique_violation then
    raise exception 'O mesmo item apareceu duas vezes no fechamento.';
  end;

  insert into public.auditoria (institution_id, actor_id, entidade, entidade_id, acao, detalhes)
  values (v_inst, v_eu, 'fechamento_de_repasse', v_fech, 'repasse_fechado',
    jsonb_build_object('medico_id', v_medico, 'competencia', v_comp, 'itens', jsonb_array_length(v_itens),
      'bruto', v_bruto, 'liquido', v_liq, 'regra', v_regra));
  return v_fech;
end;
$$;

revoke all on function public.fechar_repasse(jsonb) from public, anon;
grant execute on function public.fechar_repasse(jsonb) to authenticated;
