-- CONCILIAÇÃO DO EXTRATO NO FINANCEIRO DO GRUPO (17/12/2026, seção 20 do
-- prompt do financeiro).
--
-- A tela do grupo lê o extrato do banco no aparelho (o arquivo não sobe) e
-- sugere o que cada crédito paga. Esta migração é o que grava, e grava de uma
-- vez só: um crédito pode pagar anestesias enviadas pelos médicos, lançamentos
-- do grupo e atendimentos (avaliações), e ou entra tudo ou nada entra.
--
-- POR QUE UMA FUNÇÃO NOVA, e não as que já existem:
--   * registrar_pagamento_financeiro grava a data de HOJE; o crédito do extrato
--     tem a data dele, e o caixa do grupo depende dela;
--   * três chamadas separadas (conferir_no_grupo, o update do lançamento e o
--     pagamento do atendimento) deixam metade gravada quando uma falha;
--   * nenhuma delas guarda de qual linha do extrato veio a baixa, e sem isso
--     não há histórico nem "desfazer" (pedidos da seção 20).
--
-- O QUE FICA GUARDADO do extrato: a data, o valor e a descrição da linha
-- (até 300 caracteres). O arquivo não. Nenhuma credencial bancária.
--
-- QUEM PODE: quem tem o financeiro do grupo (a mesma regra de conferir_no_grupo).

begin;

create table if not exists public.conciliacoes_do_grupo (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.instituicoes(id) on delete cascade,
  -- A data do crédito no extrato: é ela que vira a data do recebimento.
  data date not null,
  valor numeric(12, 2) not null check (valor > 0),
  descricao text check (descricao is null or char_length(descricao) <= 300),
  -- [{origem, id, valor, pagamento_id?}]: o que este crédito baixou.
  itens jsonb not null default '[]'::jsonb check (jsonb_typeof(itens) = 'array'),
  created_by uuid default auth.uid() references public.perfis(id) on delete set null,
  created_at timestamptz not null default now(),
  desfeito_em timestamptz,
  desfeito_por uuid references public.perfis(id) on delete set null,
  desfeito_motivo text check (desfeito_motivo is null or char_length(desfeito_motivo) <= 300)
);
create index if not exists conciliacoes_do_grupo_idx on public.conciliacoes_do_grupo (institution_id, data desc);

alter table public.conciliacoes_do_grupo enable row level security;
drop policy if exists conciliacoes_do_grupo_do_financeiro on public.conciliacoes_do_grupo;
create policy conciliacoes_do_grupo_do_financeiro on public.conciliacoes_do_grupo for select to authenticated
  using (institution_id = (select public.current_institution_id())
         and (select public.current_has_permission('financeiro')) and (select public.modulo_liberado('financeiro')));
revoke all on table public.conciliacoes_do_grupo from anon;
revoke insert, update, delete, truncate on table public.conciliacoes_do_grupo from authenticated;
grant select on table public.conciliacoes_do_grupo to authenticated;

-- ── Conciliar ──────────────────────────────────────────────────────────────
-- p = { data, valor, descricao, metodo,
--       itens: [{origem: 'producao'|'lancamento'|'grupo'|'atendimento', id, valor?}] }
-- valor do item só vale para o atendimento (pagamento parcial); os outros são
-- marcados como recebidos inteiros, como no "Recebido pelo grupo".
create or replace function public.conciliar_extrato_do_grupo(p jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_inst uuid := public.current_institution_id();
  v_eu uuid := auth.uid();
  v_dia date; v_valor numeric(12, 2); v_desc text; v_metodo text;
  v_item jsonb; v_origem text; v_id uuid; v_parte numeric(12, 2);
  v_at public.financeiro_atendimentos; v_pag uuid;
  v_itens jsonb := '[]'::jsonb; v_vistos text[] := '{}'; v_n integer;
  v_conc uuid;
begin
  if v_eu is null or v_inst is null then raise exception 'Entre no sistema.'; end if;
  if not (public.current_has_permission('financeiro') and public.modulo_liberado('financeiro')) then
    raise exception 'Só o financeiro do grupo concilia o extrato.';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' or jsonb_typeof(p->'itens') <> 'array' then
    raise exception 'Conciliação inválida.';
  end if;
  v_n := jsonb_array_length(p->'itens');
  if v_n = 0 then raise exception 'Escolha ao menos um item.'; end if;
  if v_n > 500 then raise exception 'No máximo 500 itens por crédito.'; end if;
  begin
    v_dia := (p->>'data')::date;
    v_valor := round((p->>'valor')::numeric, 2);
  exception when others then raise exception 'Data ou valor do crédito inválido.';
  end;
  if v_dia is null or v_dia > (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'A data do crédito não pode ser depois de hoje.';
  end if;
  if v_valor is null or v_valor <= 0 then raise exception 'O valor do crédito precisa ser maior que zero.'; end if;
  v_desc := nullif(left(trim(coalesce(p->>'descricao', '')), 300), '');
  v_metodo := coalesce(nullif(p->>'metodo', ''), 'Transferência');
  if v_metodo not in ('PIX', 'Dinheiro', 'Cartão', 'Transferência', 'Outro') then v_metodo := 'Outro'; end if;

  -- As marcas das travas que já existem: o recebido pelo grupo e o pagamento
  -- do atendimento só mudam por função (202612090002 e 202609300004).
  perform set_config('avanest.envio', 'sim', true);
  perform set_config('avanest.escrita_financeira', 'sim', true);

  for v_item in select * from jsonb_array_elements(p->'itens') loop
    v_origem := v_item->>'origem';
    begin v_id := (v_item->>'id')::uuid;
    exception when others then raise exception 'Item inválido.';
    end;
    if v_origem || ':' || v_id = any(v_vistos) then raise exception 'O mesmo item apareceu duas vezes.'; end if;
    v_vistos := v_vistos || (v_origem || ':' || v_id);

    if v_origem = 'producao' then
      update public.producao_do_dia set grupo_recebido_em = v_dia
       where id = v_id and institution_id = v_inst and envio_status = 'aprovado' and grupo_recebido_em is null;
      if not found then raise exception 'Uma das anestesias já foi recebida, não está aprovada ou não é deste grupo.'; end if;
      v_itens := v_itens || jsonb_build_object('origem', v_origem, 'id', v_id);
    elsif v_origem = 'lancamento' then
      update public.lancamentos_pessoais set grupo_recebido_em = v_dia
       where id = v_id and institution_id = v_inst and envio_status = 'aprovado' and grupo_recebido_em is null;
      if not found then raise exception 'Um dos lançamentos dos médicos já foi recebido, não está aprovado ou não é deste grupo.'; end if;
      v_itens := v_itens || jsonb_build_object('origem', v_origem, 'id', v_id);
    elsif v_origem = 'grupo' then
      update public.lancamentos_do_grupo set situacao = 'recebido', recebido_em = v_dia, updated_at = now()
       where id = v_id and institution_id = v_inst and situacao = 'a_receber';
      if not found then raise exception 'Um dos lançamentos do grupo já foi recebido, foi cancelado ou não é deste grupo.'; end if;
      v_itens := v_itens || jsonb_build_object('origem', v_origem, 'id', v_id);
    elsif v_origem = 'atendimento' then
      select * into v_at from public.financeiro_atendimentos where id = v_id and institution_id = v_inst for update;
      if v_at.id is null then raise exception 'Atendimento não encontrado neste grupo.'; end if;
      if v_at.fechado_at is not null then raise exception 'Um dos atendimentos é de um período já fechado.'; end if;
      if v_at.status in ('glosa', 'cancelado') then raise exception 'Um dos atendimentos está glosado ou cancelado.'; end if;
      begin
        v_parte := round(coalesce((v_item->>'valor')::numeric, v_at.valor - v_at.recebido), 2);
      exception when others then raise exception 'Valor inválido para um dos atendimentos.';
      end;
      if v_parte <= 0 or v_parte > greatest(0, v_at.valor - v_at.recebido) then
        raise exception 'O valor de um dos atendimentos passa do que falta receber.';
      end if;
      insert into public.financeiro_pagamentos (institution_id, atendimento_id, valor, metodo, referencia, created_by, paid_at)
      values (v_inst, v_id, v_parte, v_metodo, left('Extrato: ' || coalesce(v_desc, ''), 300), v_eu,
              (v_dia + time '12:00') at time zone 'America/Sao_Paulo')
      returning id into v_pag;
      update public.financeiro_atendimentos
         set recebido = recebido + v_parte,
             status = case when recebido + v_parte >= valor and valor > 0 then 'pago' else status end,
             data_recebimento = v_dia, updated_at = now()
       where id = v_id;
      v_itens := v_itens || jsonb_build_object('origem', v_origem, 'id', v_id, 'valor', v_parte, 'pagamento_id', v_pag);
    else
      raise exception 'Origem de item inválida.';
    end if;
  end loop;

  perform set_config('avanest.envio', '', true);
  perform set_config('avanest.escrita_financeira', '', true);

  insert into public.conciliacoes_do_grupo (institution_id, data, valor, descricao, itens, created_by)
  values (v_inst, v_dia, v_valor, v_desc, v_itens, v_eu)
  returning id into v_conc;

  insert into public.auditoria (institution_id, actor_id, user_id, entidade, entidade_id, acao, detalhes)
  values (v_inst, v_eu, v_eu, 'conciliacao_do_grupo', v_conc, 'extrato_conciliado',
          jsonb_build_object('data', v_dia, 'valor', v_valor, 'itens', jsonb_array_length(v_itens)));
  return v_conc;
end; $$;

-- ── Desfazer ───────────────────────────────────────────────────────────────
-- Volta cada item a "a receber" e apaga o pagamento do atendimento, como o
-- estorno. Recusa o item que já entrou num fechamento de repasse ou já foi
-- repassado: o repasse se desfaz antes, no lugar dele.
create or replace function public.desfazer_conciliacao_do_grupo(p_id uuid, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_inst uuid := public.current_institution_id();
  v_eu uuid := auth.uid();
  v_c public.conciliacoes_do_grupo;
  v_item jsonb; v_origem text; v_id uuid; v_pag public.financeiro_pagamentos; v_at public.financeiro_atendimentos;
  v_recebido numeric(12, 2);
begin
  if v_eu is null or v_inst is null then raise exception 'Entre no sistema.'; end if;
  if not (public.current_has_permission('financeiro') and public.modulo_liberado('financeiro')) then
    raise exception 'Só o financeiro do grupo desfaz a conciliação.';
  end if;
  select * into v_c from public.conciliacoes_do_grupo where id = p_id and institution_id = v_inst for update;
  if v_c.id is null then raise exception 'Conciliação não encontrada neste grupo.'; end if;
  if v_c.desfeito_em is not null then raise exception 'Esta conciliação já foi desfeita.'; end if;

  perform set_config('avanest.envio', 'sim', true);
  perform set_config('avanest.escrita_financeira', 'sim', true);

  for v_item in select * from jsonb_array_elements(v_c.itens) loop
    v_origem := v_item->>'origem';
    v_id := (v_item->>'id')::uuid;
    if v_origem in ('producao', 'lancamento', 'grupo')
       and exists (select 1 from public.fechamento_de_repasse_itens f where f.origem = v_origem and f.item_id = v_id) then
      raise exception 'Um dos itens já está num fechamento de repasse. Desfaça o fechamento antes.';
    end if;
    if v_origem = 'producao' then
      update public.producao_do_dia set grupo_recebido_em = null
       where id = v_id and institution_id = v_inst and grupo_recebido_em = v_c.data and repassado_em is null;
      if not found then raise exception 'Uma das anestesias já foi repassada ou mudou depois da conciliação.'; end if;
    elsif v_origem = 'lancamento' then
      update public.lancamentos_pessoais set grupo_recebido_em = null
       where id = v_id and institution_id = v_inst and grupo_recebido_em = v_c.data and repassado_em is null;
      if not found then raise exception 'Um dos lançamentos dos médicos já foi repassado ou mudou depois da conciliação.'; end if;
    elsif v_origem = 'grupo' then
      update public.lancamentos_do_grupo set situacao = 'a_receber', recebido_em = null, updated_at = now()
       where id = v_id and institution_id = v_inst and situacao = 'recebido' and recebido_em = v_c.data and repasse_status <> 'pago';
      if not found then raise exception 'Um dos lançamentos do grupo já foi repassado ou mudou depois da conciliação.'; end if;
    elsif v_origem = 'atendimento' then
      -- No fechamento de repasse o atendimento aparece como 'consulta'.
      if exists (select 1 from public.fechamento_de_repasse_itens f where f.origem = 'consulta' and f.item_id = v_id) then
        raise exception 'Um dos atendimentos já está num fechamento de repasse. Desfaça o fechamento antes.';
      end if;
      select * into v_pag from public.financeiro_pagamentos
       where id = (v_item->>'pagamento_id')::uuid and institution_id = v_inst;
      if v_pag.id is null then raise exception 'O pagamento de um dos atendimentos já foi estornado.'; end if;
      select * into v_at from public.financeiro_atendimentos where id = v_pag.atendimento_id for update;
      if v_at.fechado_at is not null then raise exception 'Um dos atendimentos é de um período já fechado.'; end if;
      delete from public.financeiro_pagamentos where id = v_pag.id;
      v_recebido := greatest(0, coalesce(v_at.recebido, 0) - v_pag.valor);
      update public.financeiro_atendimentos
         set recebido = v_recebido,
             status = case when v_at.status in ('glosa', 'cancelado') then v_at.status
                           when v_recebido >= v_at.valor and v_at.valor > 0 then 'pago' else 'aguardando' end,
             data_recebimento = case when v_recebido > 0 then data_recebimento else null end,
             updated_at = now()
       where id = v_at.id;
    end if;
  end loop;

  perform set_config('avanest.envio', '', true);
  perform set_config('avanest.escrita_financeira', '', true);

  update public.conciliacoes_do_grupo
     set desfeito_em = now(), desfeito_por = v_eu, desfeito_motivo = nullif(left(trim(coalesce(p_motivo, '')), 300), '')
   where id = v_c.id;
  insert into public.auditoria (institution_id, actor_id, user_id, entidade, entidade_id, acao, detalhes)
  values (v_inst, v_eu, v_eu, 'conciliacao_do_grupo', v_c.id, 'conciliacao_desfeita',
          jsonb_build_object('data', v_c.data, 'valor', v_c.valor, 'motivo', p_motivo));
end; $$;

revoke all on function public.conciliar_extrato_do_grupo(jsonb) from public, anon;
revoke all on function public.desfazer_conciliacao_do_grupo(uuid, text) from public, anon;
grant execute on function public.conciliar_extrato_do_grupo(jsonb) to authenticated;
grant execute on function public.desfazer_conciliacao_do_grupo(uuid, text) to authenticated;

commit;
