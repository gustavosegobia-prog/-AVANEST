-- RECEBIMENTO PARCIAL, EM LOTE E COM DESCONTO (12/12/2026).
--
-- Financeiro, fase 3, seção 10 do prompt do financeiro. Até aqui o médico só
-- marcava um item inteiro como recebido. Agora cada PAGAMENTO que cai na conta
-- vira um registro, e ele diz quanto foi para cada plantão, anestesia ou
-- lançamento:
--   valor    — o que abateu do item em dinheiro (bruto, antes da retenção);
--   liquido  — a parte disso que caiu de fato na conta;
--   desconto — abatimento combinado, sem dinheiro;
--   glosa    — o que o pagador recusou, sem dinheiro.
-- No pagamento: o que caiu (valor_liquido), a retenção de imposto e a taxa.
-- Regra de fechamento: soma dos valores − retenção − taxa = valor líquido.
--
-- Um pagamento cobre um ou vários itens (baixa em lote), e um item pode ter
-- vários pagamentos (parcelas). O item só vira "recebido" quando o que foi
-- abatido chega ao valor dele; antes disso fica "a receber" com o parcial.
-- Estornar um pagamento devolve os itens que ele tinha quitado.
--
-- Só o dono lê; ninguém grava direto nas tabelas: as duas funções abaixo
-- conferem tudo, gravam junto (tudo ou nada) e registram na auditoria.
-- Item enviado ao grupo não entra: quem dá baixa nele é o grupo.

create table if not exists public.recebimentos_pessoais (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.instituicoes(id) on delete cascade,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  recebido_em date not null,
  forma text not null default 'transferencia'
    check (forma in ('pix', 'transferencia', 'deposito', 'boleto', 'dinheiro', 'cheque', 'outro')),
  pagador text check (pagador is null or char_length(pagador) between 1 and 160),
  valor_liquido numeric(12, 2) not null check (valor_liquido >= 0),
  retencao numeric(12, 2) not null default 0 check (retencao >= 0),
  taxa numeric(12, 2) not null default 0 check (taxa >= 0),
  observacoes text check (observacoes is null or char_length(observacoes) <= 500),
  estornado_em timestamptz,
  estorno_motivo text check (estorno_motivo is null or char_length(estorno_motivo) <= 300),
  created_at timestamptz not null default now()
);

create table if not exists public.recebimento_partes (
  id uuid primary key default gen_random_uuid(),
  recebimento_id uuid not null references public.recebimentos_pessoais(id) on delete cascade,
  institution_id uuid not null references public.instituicoes(id) on delete cascade,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  origem text not null check (origem in ('plantao', 'producao', 'lancamento')),
  item_id uuid not null,
  valor numeric(12, 2) not null default 0 check (valor >= 0),
  liquido numeric(12, 2) not null default 0 check (liquido >= 0),
  desconto numeric(12, 2) not null default 0 check (desconto >= 0),
  glosa numeric(12, 2) not null default 0 check (glosa >= 0),
  created_at timestamptz not null default now(),
  constraint recebimento_partes_um_por_item unique (recebimento_id, origem, item_id),
  constraint recebimento_partes_abate_algo check (valor + desconto + glosa > 0),
  constraint recebimento_partes_liquido_cabe check (liquido <= valor)
);

create index if not exists recebimentos_pessoais_dono_idx on public.recebimentos_pessoais (perfil_id, recebido_em desc);
create index if not exists recebimento_partes_item_idx on public.recebimento_partes (perfil_id, origem, item_id);
create index if not exists recebimento_partes_recebimento_idx on public.recebimento_partes (recebimento_id);

alter table public.recebimentos_pessoais enable row level security;
alter table public.recebimento_partes enable row level security;

drop policy if exists recebimentos_pessoais_do_dono on public.recebimentos_pessoais;
create policy recebimentos_pessoais_do_dono on public.recebimentos_pessoais
  for select to authenticated
  using (perfil_id = (select auth.uid()) and institution_id = (select public.current_institution_id()));

drop policy if exists recebimento_partes_do_dono on public.recebimento_partes;
create policy recebimento_partes_do_dono on public.recebimento_partes
  for select to authenticated
  using (perfil_id = (select auth.uid()) and institution_id = (select public.current_institution_id()));

revoke all on public.recebimentos_pessoais, public.recebimento_partes from anon, authenticated;
grant select on public.recebimentos_pessoais, public.recebimento_partes to authenticated;

-- Quanto já foi abatido de um item pelos pagamentos que valem (não estornados).
create or replace function public.abatido_do_item(p_perfil uuid, p_origem text, p_item uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(rp.valor + rp.desconto + rp.glosa), 0)
    from public.recebimento_partes rp
    join public.recebimentos_pessoais r on r.id = rp.recebimento_id
   where rp.perfil_id = p_perfil and rp.origem = p_origem and rp.item_id = p_item and r.estornado_em is null;
$$;
revoke all on function public.abatido_do_item(uuid, text, uuid) from public, anon, authenticated;

-- p: { recebido_em, forma, pagador, observacoes, valor_liquido, retencao, taxa,
--      partes: [{ origem, id, valor, desconto, glosa }] }
-- Devolve { recebimento_id, quitados, parciais }.
create or replace function public.registrar_recebimento(p jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_eu uuid := auth.uid();
  v_inst uuid := public.current_institution_id();
  v_dia date; v_forma text; v_liquido numeric(12, 2); v_retencao numeric(12, 2); v_taxa numeric(12, 2);
  v_parte jsonb; v_origem text; v_id uuid;
  v_valor numeric(12, 2); v_desconto numeric(12, 2); v_glosa numeric(12, 2);
  v_valor_item numeric(12, 2); v_aberto boolean; v_abatido numeric;
  v_soma numeric(12, 2) := 0; v_n integer; v_k integer := 0; v_distribuido numeric(12, 2) := 0; v_parte_liquido numeric(12, 2);
  v_rec uuid; v_quitados integer := 0; v_parciais integer := 0;
  v_vistos text[] := '{}';
begin
  if v_eu is null or v_inst is null then raise exception 'Entre no sistema.'; end if;
  if p is null or jsonb_typeof(p) <> 'object' or jsonb_typeof(p->'partes') <> 'array' then
    raise exception 'Recebimento inválido.';
  end if;
  v_n := jsonb_array_length(p->'partes');
  if v_n = 0 then raise exception 'Escolha ao menos um item.'; end if;
  if v_n > 500 then raise exception 'No máximo 500 itens por recebimento.'; end if;
  begin
    v_dia := (p->>'recebido_em')::date;
    v_liquido := round(coalesce((p->>'valor_liquido')::numeric, -1), 2);
    v_retencao := round(coalesce((p->>'retencao')::numeric, 0), 2);
    v_taxa := round(coalesce((p->>'taxa')::numeric, 0), 2);
  exception when others then
    raise exception 'Valores do recebimento inválidos.';
  end;
  v_forma := coalesce(nullif(p->>'forma', ''), 'transferencia');
  if v_dia is null or v_dia < date '2000-01-01' or v_dia > (now() at time zone 'America/Sao_Paulo')::date + 1 then
    raise exception 'A data do recebimento não pode ser no futuro.';
  end if;
  if v_liquido < 0 or v_retencao < 0 or v_taxa < 0 then raise exception 'Valores do recebimento inválidos.'; end if;

  insert into public.recebimentos_pessoais (institution_id, perfil_id, recebido_em, forma, pagador, valor_liquido, retencao, taxa, observacoes)
  values (v_inst, v_eu, v_dia, v_forma, nullif(trim(p->>'pagador'), ''), v_liquido, v_retencao, v_taxa, nullif(trim(p->>'observacoes'), ''))
  returning id into v_rec;

  for v_parte in select value from jsonb_array_elements(p->'partes') loop
    v_origem := v_parte->>'origem';
    begin
      v_id := (v_parte->>'id')::uuid;
      v_valor := round(coalesce((v_parte->>'valor')::numeric, 0), 2);
      v_desconto := round(coalesce((v_parte->>'desconto')::numeric, 0), 2);
      v_glosa := round(coalesce((v_parte->>'glosa')::numeric, 0), 2);
    exception when others then
      raise exception 'Valores inválidos num dos itens.';
    end;
    if v_origem is null or v_origem not in ('plantao', 'producao', 'lancamento') then raise exception 'Origem inválida num dos itens.'; end if;
    if v_valor < 0 or v_desconto < 0 or v_glosa < 0 or v_valor + v_desconto + v_glosa <= 0 then
      raise exception 'Cada item precisa de um valor recebido, desconto ou glosa.';
    end if;
    if (v_origem || ':' || v_id) = any(v_vistos) then raise exception 'O mesmo item apareceu duas vezes.'; end if;
    v_vistos := v_vistos || (v_origem || ':' || v_id);

    -- O item é da pessoa, está em aberto e é ela quem dá a baixa. Trava a
    -- linha até o fim: dois recebimentos ao mesmo tempo não passam do valor.
    if v_origem = 'plantao' then
      select valor, situacao in ('realizado', 'faturado') into v_valor_item, v_aberto
        from public.plantoes where id = v_id and perfil_id = v_eu and institution_id = v_inst and natureza = 'plantao' for update;
    elsif v_origem = 'producao' then
      select valor, situacao in ('a_cobrar', 'faturado') and (enviado_em is null or envio_status in ('nao_enviado', 'devolvido'))
        into v_valor_item, v_aberto
        from public.producao_do_dia where id = v_id and perfil_id = v_eu and institution_id = v_inst for update;
    else
      select valor, situacao = 'a_receber' and (enviado_em is null or envio_status in ('nao_enviado', 'devolvido'))
        into v_valor_item, v_aberto
        from public.lancamentos_pessoais where id = v_id and perfil_id = v_eu and institution_id = v_inst for update;
    end if;
    if v_valor_item is null then raise exception 'Um dos itens não foi encontrado.'; end if;
    if not v_aberto then raise exception 'Um dos itens não está em aberto para você dar baixa (já recebido, previsto ou com o grupo).'; end if;
    v_abatido := public.abatido_do_item(v_eu, v_origem, v_id);
    if v_valor + v_desconto + v_glosa > v_valor_item - v_abatido + 0.005 then
      raise exception 'O valor informado passa do que falta receber num dos itens.';
    end if;

    insert into public.recebimento_partes (recebimento_id, institution_id, perfil_id, origem, item_id, valor, desconto, glosa)
    values (v_rec, v_inst, v_eu, v_origem, v_id, v_valor, v_desconto, v_glosa);
    v_soma := v_soma + v_valor;
    v_valor_item := null;
  end loop;

  -- O que caiu fecha com o que foi pago, menos retenção e taxa.
  if abs(v_soma - v_retencao - v_taxa - v_liquido) > 0.01 then
    raise exception 'A conta não fecha: itens (%) − retenção (%) − taxa (%) precisa dar o que caiu (%).', v_soma, v_retencao, v_taxa, v_liquido;
  end if;

  -- O líquido de cada item, na proporção do que ele pagou; o último leva o arredondamento.
  for v_parte in select to_jsonb(rp) from public.recebimento_partes rp where rp.recebimento_id = v_rec order by rp.valor, rp.id loop
    v_k := v_k + 1;
    v_parte_liquido := case
      when v_soma = 0 then 0
      when v_k = v_n then v_liquido - v_distribuido
      else round(v_liquido * (v_parte->>'valor')::numeric / v_soma, 2) end;
    v_parte_liquido := greatest(0, least(v_parte_liquido, (v_parte->>'valor')::numeric));
    v_distribuido := v_distribuido + v_parte_liquido;
    update public.recebimento_partes set liquido = v_parte_liquido where id = (v_parte->>'id')::uuid;
  end loop;

  -- Quita o que chegou ao valor; o resto fica a receber, com o parcial.
  for v_parte in select to_jsonb(rp) from public.recebimento_partes rp where rp.recebimento_id = v_rec loop
    v_origem := v_parte->>'origem'; v_id := (v_parte->>'item_id')::uuid;
    v_abatido := public.abatido_do_item(v_eu, v_origem, v_id);
    if v_origem = 'plantao' then
      update public.plantoes set situacao = 'pago', pago_em = v_dia, updated_at = now()
       where id = v_id and valor <= v_abatido + 0.005;
    elsif v_origem = 'producao' then
      -- Tudo glosado, sem dinheiro: o ato fica glosado, como na Produção.
      update public.producao_do_dia
         set situacao = case when (select coalesce(sum(rp.valor), 0) from public.recebimento_partes rp
                                     join public.recebimentos_pessoais r on r.id = rp.recebimento_id
                                    where rp.origem = 'producao' and rp.item_id = v_id and r.estornado_em is null) = 0
                             then 'glosado' else 'recebido' end,
             recebido_em = v_dia
       where id = v_id and valor <= v_abatido + 0.005;
    else
      update public.lancamentos_pessoais set situacao = 'recebido', recebido_em = v_dia
       where id = v_id and valor <= v_abatido + 0.005;
    end if;
    get diagnostics v_k = row_count;
    if v_k > 0 then v_quitados := v_quitados + 1; else v_parciais := v_parciais + 1; end if;
  end loop;

  insert into public.auditoria (institution_id, actor_id, user_id, tabela, entidade, entidade_id, acao, detalhes)
  values (v_inst, v_eu, v_eu, 'recebimentos_pessoais', 'recebimento', v_rec, 'recebimento_registrado',
          jsonb_build_object('recebido_em', v_dia, 'valor_liquido', v_liquido, 'retencao', v_retencao, 'taxa', v_taxa,
                             'itens', v_n, 'quitados', v_quitados, 'parciais', v_parciais));

  return jsonb_build_object('recebimento_id', v_rec, 'quitados', v_quitados, 'parciais', v_parciais);
end; $$;

revoke all on function public.registrar_recebimento(jsonb) from public, anon;
grant execute on function public.registrar_recebimento(jsonb) to authenticated;

-- Estornar: o pagamento deixa de valer e os itens que ele tinha quitado voltam
-- a "a receber" (com a nota, quando havia). Os outros pagamentos continuam.
create or replace function public.estornar_recebimento(p_id uuid, p_motivo text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_eu uuid := auth.uid();
  v_inst uuid := public.current_institution_id();
  v_parte record; v_abatido numeric; v_voltaram integer := 0; v_k integer;
begin
  if v_eu is null or v_inst is null then raise exception 'Entre no sistema.'; end if;
  update public.recebimentos_pessoais
     set estornado_em = now(), estorno_motivo = nullif(trim(coalesce(p_motivo, '')), '')
   where id = p_id and perfil_id = v_eu and institution_id = v_inst and estornado_em is null;
  if not found then raise exception 'Recebimento não encontrado ou já estornado.'; end if;

  for v_parte in select origem, item_id from public.recebimento_partes where recebimento_id = p_id loop
    v_abatido := public.abatido_do_item(v_eu, v_parte.origem, v_parte.item_id);
    if v_parte.origem = 'plantao' then
      update public.plantoes
         set situacao = case when faturado_em is not null then 'faturado' else 'realizado' end, pago_em = null, updated_at = now()
       where id = v_parte.item_id and perfil_id = v_eu and situacao = 'pago' and valor > v_abatido + 0.005;
    elsif v_parte.origem = 'producao' then
      update public.producao_do_dia
         set situacao = case when faturado_em is not null then 'faturado' else 'a_cobrar' end, recebido_em = null
       where id = v_parte.item_id and perfil_id = v_eu and situacao in ('recebido', 'glosado') and valor > v_abatido + 0.005
         and (enviado_em is null or envio_status in ('nao_enviado', 'devolvido'));
    else
      update public.lancamentos_pessoais set situacao = 'a_receber', recebido_em = null
       where id = v_parte.item_id and perfil_id = v_eu and situacao = 'recebido' and valor > v_abatido + 0.005;
    end if;
    get diagnostics v_k = row_count;
    v_voltaram := v_voltaram + v_k;
  end loop;

  insert into public.auditoria (institution_id, actor_id, user_id, tabela, entidade, entidade_id, acao, detalhes)
  values (v_inst, v_eu, v_eu, 'recebimentos_pessoais', 'recebimento', p_id, 'recebimento_estornado',
          jsonb_build_object('motivo', p_motivo, 'itens_reabertos', v_voltaram));
  return v_voltaram;
end; $$;

revoke all on function public.estornar_recebimento(uuid, text) from public, anon;
grant execute on function public.estornar_recebimento(uuid, text) to authenticated;
