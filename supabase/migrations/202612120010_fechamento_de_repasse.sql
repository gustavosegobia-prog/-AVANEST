-- REPASSES COM REGRA POR PERÍODO E FECHAMENTO POR MÉDICO (fase 4 do
-- financeiro, seção 18 do prompt, 12/12/2026).
--
-- O MODELO (escolhido pelo dono): o médico recebe um percentual do que o grupo
-- recebeu pelo trabalho dele (100% se nada for dito), menos a taxa
-- administrativa do grupo e, quando houver, a retenção. Mais os ajustes
-- individuais autorizados e menos os adiantamentos já feitos.
--
--   parte     = Σ base × percentual   (ou o repasse já configurado no item,
--                                       quando a avaliação ou o lançamento do
--                                       grupo tem um — a regra de hoje)
--   taxa      = parte × taxa administrativa
--   retenção  = (parte − taxa) × retenção
--   líquido   = parte − taxa − retenção + ajustes − adiantamentos
--
-- A REGRA vale a partir de uma data (vigente_de) e pode ser a geral do grupo
-- ou a de um médico; a do médico vence a geral. Mudar a regra é criar outra
-- com data nova: as antigas ficam como história.
--
-- O FECHAMENTO guarda a regra usada e cada item com a base e a parte (o
-- retrato do dia em que foi fechado). Mudar a regra depois não muda o que já
-- foi fechado. Um item entra em um fechamento só (a chave de
-- fechamento_de_repasse_itens). Desfazer, só antes de pagar.
--
-- QUEM VÊ: o financeiro do grupo vê e faz tudo, pelas funções; o médico lê só
-- os próprios fechamentos, para o demonstrativo dele.
--
-- O QUE ENTRA: o que o grupo já recebeu até o fim da competência e ainda não
-- foi repassado — a anestesia e o lançamento enviados pelo médico (aprovados
-- e recebidos pelo grupo), o lançamento do grupo recebido e a avaliação com
-- dinheiro recebido.

-- ── As regras ──────────────────────────────────────────────────────────────
create table if not exists public.regras_de_repasse (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.instituicoes(id) on delete cascade,
  -- Nulo: a regra geral do grupo.
  medico_id uuid references public.perfis(id) on delete cascade,
  percentual numeric(5,2) not null default 100 check (percentual >= 0 and percentual <= 100),
  taxa_administrativa numeric(5,2) not null default 0 check (taxa_administrativa >= 0 and taxa_administrativa <= 100),
  retencao numeric(5,2) not null default 0 check (retencao >= 0 and retencao <= 100),
  vigente_de date not null,
  observacao text check (observacao is null or length(observacao) <= 300),
  created_by uuid references public.perfis(id) on delete set null default auth.uid(),
  created_at timestamptz not null default now()
);
create unique index if not exists regras_de_repasse_vigencia
  on public.regras_de_repasse (institution_id, coalesce(medico_id, '00000000-0000-0000-0000-000000000000'::uuid), vigente_de);

alter table public.regras_de_repasse enable row level security;
drop policy if exists regras_de_repasse_do_financeiro on public.regras_de_repasse;
create policy regras_de_repasse_do_financeiro on public.regras_de_repasse for all to authenticated
  using (institution_id = (select public.current_institution_id())
         and (select public.current_has_permission('financeiro')) and (select public.modulo_liberado('financeiro')))
  with check (institution_id = (select public.current_institution_id())
              and (select public.current_has_permission('financeiro')) and (select public.modulo_liberado('financeiro')));
revoke all on table public.regras_de_repasse from anon;
revoke update on table public.regras_de_repasse from authenticated;
grant select, insert, delete on table public.regras_de_repasse to authenticated;

-- ── Os fechamentos ─────────────────────────────────────────────────────────
create table if not exists public.fechamentos_de_repasse (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.instituicoes(id) on delete cascade,
  medico_id uuid not null references public.perfis(id) on delete restrict,
  competencia text not null check (competencia ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  -- A regra usada: percentual, taxa, retenção, de onde veio e desde quando.
  regra jsonb not null,
  -- Os itens como estavam no dia: origem, id, data, recebido_em, convênio, hospital, base e parte.
  itens jsonb not null,
  bruto numeric(12,2) not null,
  parte numeric(12,2) not null,
  taxa_administrativa numeric(12,2) not null,
  retencao numeric(12,2) not null,
  ajustes jsonb not null default '[]'::jsonb,
  ajustes_total numeric(12,2) not null default 0,
  adiantamentos numeric(12,2) not null default 0 check (adiantamentos >= 0),
  liquido numeric(12,2) not null check (liquido >= 0),
  observacao text check (observacao is null or length(observacao) <= 500),
  confirmado_em timestamptz not null default now(),
  confirmado_por uuid references public.perfis(id) on delete set null,
  pago_em date,
  pago_por uuid references public.perfis(id) on delete set null,
  cancelado_em timestamptz,
  cancelado_por uuid references public.perfis(id) on delete set null,
  cancelado_motivo text
);
create index if not exists fechamentos_de_repasse_competencia on public.fechamentos_de_repasse (institution_id, competencia);
create index if not exists fechamentos_de_repasse_medico on public.fechamentos_de_repasse (medico_id, competencia);

alter table public.fechamentos_de_repasse enable row level security;
drop policy if exists fechamentos_de_repasse_do_financeiro on public.fechamentos_de_repasse;
create policy fechamentos_de_repasse_do_financeiro on public.fechamentos_de_repasse for select to authenticated
  using (institution_id = (select public.current_institution_id())
         and (select public.current_has_permission('financeiro')) and (select public.modulo_liberado('financeiro')));
drop policy if exists fechamentos_de_repasse_do_medico on public.fechamentos_de_repasse;
create policy fechamentos_de_repasse_do_medico on public.fechamentos_de_repasse for select to authenticated
  using (medico_id = (select auth.uid()) and institution_id = (select public.current_institution_id()));
revoke all on table public.fechamentos_de_repasse from anon;
revoke insert, update, delete, truncate on table public.fechamentos_de_repasse from authenticated;
grant select on table public.fechamentos_de_repasse to authenticated;

-- Um item, um fechamento (enquanto o fechamento valer: desfazer apaga a trava).
create table if not exists public.fechamento_de_repasse_itens (
  fechamento_id uuid not null references public.fechamentos_de_repasse(id) on delete cascade,
  institution_id uuid not null references public.instituicoes(id) on delete cascade,
  origem text not null check (origem in ('producao', 'lancamento', 'grupo', 'consulta')),
  item_id uuid not null,
  base numeric(12,2) not null,
  parte numeric(12,2) not null,
  primary key (origem, item_id)
);
create index if not exists fechamento_de_repasse_itens_fechamento on public.fechamento_de_repasse_itens (fechamento_id);

alter table public.fechamento_de_repasse_itens enable row level security;
drop policy if exists fechamento_de_repasse_itens_do_financeiro on public.fechamento_de_repasse_itens;
create policy fechamento_de_repasse_itens_do_financeiro on public.fechamento_de_repasse_itens for select to authenticated
  using (institution_id = (select public.current_institution_id())
         and (select public.current_has_permission('financeiro')) and (select public.modulo_liberado('financeiro')));
revoke all on table public.fechamento_de_repasse_itens from anon;
revoke insert, update, delete, truncate on table public.fechamento_de_repasse_itens from authenticated;
grant select on table public.fechamento_de_repasse_itens to authenticated;

-- ── Fechar ─────────────────────────────────────────────────────────────────
-- p = { medico_id, competencia, regra: {percentual, taxa_administrativa,
--       retencao, regra_id?, vigente_de?, origem?}, itens: [{origem, id}],
--       ajustes: [{descricao, valor}], adiantamentos, observacao }
-- A conta é feita aqui, com os valores do banco; a tela só mostra a prévia
-- (lib/repasses-do-grupo.ts, a mesma conta).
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
       where f.id = v_id and f.institution_id = v_inst and f.medico_id = v_medico and f.status <> 'cancelado'
         and f.recebido > 0 and coalesce(f.data_recebimento, f.created_at::date) <= v_fim
         and coalesce(f.repasse_status, 'pendente') <> 'pago'
       for update;
    else
      raise exception 'Origem de item inválida.';
    end if;
    if v_base is null then
      raise exception 'Um dos itens não pode entrar: não é deste médico, ainda não foi recebido pelo grupo até o fim da competência ou já foi repassado.';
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

-- ── Pagar ──────────────────────────────────────────────────────────────────
-- Marca o fechamento como pago e cada item como repassado, com a parte dele.
create or replace function public.pagar_repasse(p_id uuid, p_data date default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inst uuid := public.current_institution_id();
  v_eu uuid := auth.uid();
  v_dia date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);
  v_f public.fechamentos_de_repasse;
  v_i record;
  v_n integer;
begin
  if not (public.current_has_permission('financeiro') and public.modulo_liberado('financeiro')) then
    raise exception 'Só o financeiro do grupo registra o pagamento do repasse.';
  end if;
  select * into v_f from public.fechamentos_de_repasse where id = p_id and institution_id = v_inst for update;
  if v_f.id is null then raise exception 'Fechamento não encontrado.'; end if;
  if v_f.cancelado_em is not null then raise exception 'Este fechamento foi desfeito.'; end if;
  if v_f.pago_em is not null then raise exception 'Este repasse já foi pago.'; end if;

  perform set_config('avanest.envio', 'sim', true);
  for v_i in select origem, item_id, parte from public.fechamento_de_repasse_itens where fechamento_id = p_id loop
    if v_i.origem = 'producao' then
      update public.producao_do_dia set repassado_em = v_dia, repasse_valor = v_i.parte
       where id = v_i.item_id and institution_id = v_inst and repassado_em is null;
    elsif v_i.origem = 'lancamento' then
      update public.lancamentos_pessoais set repassado_em = v_dia, repasse_valor = v_i.parte
       where id = v_i.item_id and institution_id = v_inst and repassado_em is null;
    elsif v_i.origem = 'grupo' then
      update public.lancamentos_do_grupo set repasse_status = 'pago', repassado_em = v_dia, repasse_valor = v_i.parte
       where id = v_i.item_id and institution_id = v_inst and repasse_status = 'pendente';
    else
      update public.financeiro_atendimentos set repasse_status = 'pago', repasse_valor = v_i.parte
       where id = v_i.item_id and institution_id = v_inst and coalesce(repasse_status, 'pendente') <> 'pago';
    end if;
    get diagnostics v_n = row_count;
    if v_n = 0 then
      raise exception 'Um dos itens já foi repassado por fora deste fechamento. Desfaça o fechamento e feche de novo.';
    end if;
  end loop;
  perform set_config('avanest.envio', '', true);

  update public.fechamentos_de_repasse set pago_em = v_dia, pago_por = v_eu where id = p_id;
  insert into public.auditoria (institution_id, actor_id, entidade, entidade_id, acao, detalhes)
  values (v_inst, v_eu, 'fechamento_de_repasse', p_id, 'repasse_pago',
    jsonb_build_object('medico_id', v_f.medico_id, 'competencia', v_f.competencia, 'liquido', v_f.liquido, 'pago_em', v_dia));
end;
$$;

-- ── Desfazer (antes de pagar) ──────────────────────────────────────────────
create or replace function public.desfazer_fechamento_de_repasse(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inst uuid := public.current_institution_id();
  v_eu uuid := auth.uid();
  v_f public.fechamentos_de_repasse;
begin
  if not (public.current_has_permission('financeiro') and public.modulo_liberado('financeiro')) then
    raise exception 'Só o financeiro do grupo desfaz um fechamento de repasse.';
  end if;
  if length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Escreva o motivo.';
  end if;
  select * into v_f from public.fechamentos_de_repasse where id = p_id and institution_id = v_inst for update;
  if v_f.id is null then raise exception 'Fechamento não encontrado.'; end if;
  if v_f.cancelado_em is not null then raise exception 'Este fechamento já foi desfeito.'; end if;
  if v_f.pago_em is not null then raise exception 'Repasse já pago não se desfaz por aqui.'; end if;

  delete from public.fechamento_de_repasse_itens where fechamento_id = p_id;
  update public.fechamentos_de_repasse
     set cancelado_em = now(), cancelado_por = v_eu, cancelado_motivo = trim(p_motivo)
   where id = p_id;
  insert into public.auditoria (institution_id, actor_id, entidade, entidade_id, acao, detalhes)
  values (v_inst, v_eu, 'fechamento_de_repasse', p_id, 'repasse_desfeito',
    jsonb_build_object('medico_id', v_f.medico_id, 'competencia', v_f.competencia, 'motivo', trim(p_motivo)));
end;
$$;

revoke all on function public.fechar_repasse(jsonb) from public, anon;
revoke all on function public.pagar_repasse(uuid, date) from public, anon;
revoke all on function public.desfazer_fechamento_de_repasse(uuid, text) from public, anon;
grant execute on function public.fechar_repasse(jsonb) to authenticated;
grant execute on function public.pagar_repasse(uuid, date) to authenticated;
grant execute on function public.desfazer_fechamento_de_repasse(uuid, text) to authenticated;
