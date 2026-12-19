-- CONCILIAÇÃO DO GRUPO, AJUSTE (17/12/2026, revisão do PR #252).
--
-- O desfazer recusava o item que já estava num fechamento de repasse, mas não
-- a avaliação com o repasse avulso já pago (repasse_status = 'pago', sem
-- fechamento). Apagar o pagamento dela deixaria um repasse pago sobre dinheiro
-- que "não entrou". Agora recusa, como faz com o lançamento do grupo.
-- Só troca a função; nada mais muda.

begin;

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
      -- O repasse avulso (sem fechamento) já pago também trava: o médico
      -- recebeu sobre este dinheiro (revisão do PR #252).
      if v_at.repasse_status = 'pago' then
        raise exception 'O repasse de um dos atendimentos já foi pago. Desfaça o repasse antes.';
      end if;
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

revoke all on function public.desfazer_conciliacao_do_grupo(uuid, text) from public, anon;
grant execute on function public.desfazer_conciliacao_do_grupo(uuid, text) to authenticated;

commit;
