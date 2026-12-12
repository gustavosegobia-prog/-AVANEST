-- E-MAIL E CELULAR SÓ PARA A PRÓPRIA PESSOA (12/12/2026).
--
-- Decisão do dono, depois da revisão de segurança da fase 1 do prompt mestre:
-- os colegas da organização continuam lendo as colunas de perfis uns dos
-- outros (nome, CRM, função, cor na escala — a escala e a ficha precisam
-- disso), mas o e-mail e o celular de cada um ficam só para a própria pessoa.
-- Nem quem administra lê: o convite é reenviado pelo servidor, que tira o
-- e-mail da conta (app/api/admin/users/reenviar).
--
-- COMO: a regra de linha (RLS) decide QUAIS linhas; quais COLUNAS cada papel
-- lê é privilégio de coluna. Tira-se o SELECT da tabela inteira e devolve-se
-- coluna por coluna, menos email e celular. O servidor (service_role) e as
-- funções security definer continuam lendo tudo: os e-mails de aviso, o
-- relatório diário e o WhatsApp não mudam. A própria pessoa tem o e-mail no
-- login (auth) e grava o celular por definir_meu_celular.
--
-- COLUNA NOVA EM PERFIS daqui para a frente precisa de
--   grant select (coluna) on table public.perfis to anon, authenticated;
-- na mesma migração, ou ninguém a lê pela sessão. O teste
-- lib/perfis-contato.test.ts confere isso em cada migração nova.

-- 1. As duas funções do financeiro do grupo que liam a linha inteira do perfil
--    (select *) com o papel de quem chama. Passam a ler só as quatro colunas que
--    usam; o resto do corpo fica igual.
create or replace function public.estornar_pagamento_financeiro(p_pagamento_id uuid)
 returns financeiro_atendimentos
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_eu record;
  v_pag public.financeiro_pagamentos;
  v_item public.financeiro_atendimentos;
  v_paciente text;
  v_recebido numeric;
begin
  perform set_config('avanest.escrita_financeira', 'sim', true);
  select id, institution_id, status, role into v_eu from public.perfis where id = auth.uid();
  if v_eu.id is null or v_eu.status <> 'ativo' then
    raise exception 'Sem permissão';
  end if;

  if v_eu.role not in ('admin','owner') then
    raise exception 'Só administrador ou proprietário pode estornar pagamento';
  end if;

  select * into v_pag from public.financeiro_pagamentos
   where id = p_pagamento_id and institution_id = v_eu.institution_id;
  if v_pag.id is null then
    raise exception 'Pagamento não encontrado nesta organização';
  end if;

  select * into v_item from public.financeiro_atendimentos
   where id = v_pag.atendimento_id
   for update;
  if v_item.id is null then
    raise exception 'Lançamento não encontrado nesta organização';
  end if;

  if v_item.fechado_at is not null then
    raise exception 'Este período já foi fechado e não pode mais ser alterado';
  end if;

  select nome into v_paciente from public.pacientes where id = v_item.patient_id;

  insert into public.auditoria(institution_id, actor_id, entidade, entidade_id, acao, detalhes)
  values (v_eu.institution_id, v_eu.id, 'financeiro_atendimento', v_item.id, 'pagamento_estornado',
    jsonb_build_object(
      'paciente', coalesce(v_paciente, '(paciente removido)'),
      'convenio', v_item.convenio,
      'valor', v_pag.valor,
      'metodo', v_pag.metodo,
      'periodo', v_item.periodo));

  delete from public.financeiro_pagamentos where id = v_pag.id;

  v_recebido := greatest(0, coalesce(v_item.recebido, 0) - v_pag.valor);

  update public.financeiro_atendimentos
     set recebido = v_recebido,
         status = case
           when v_item.status in ('glosa','cancelado') then v_item.status
           when v_recebido >= v_item.valor and v_item.valor > 0 then 'pago'
           else 'aguardando'
         end,
         data_recebimento = case when v_recebido > 0 then v_item.data_recebimento else null end,
         updated_at = now()
   where id = v_item.id
  returning * into v_item;

  return v_item;
end;
$function$;

create or replace function public.excluir_lancamento_financeiro(p_atendimento_id uuid)
 returns void
 language plpgsql
 set search_path to 'public'
as $function$
declare
  v_row public.financeiro_atendimentos;
  v_paciente text;
  v_eu record;
begin
  perform set_config('avanest.escrita_financeira', 'sim', true);
  select id, institution_id, status, role into v_eu from public.perfis where id = auth.uid();
  if v_eu.id is null or v_eu.status <> 'ativo' then
    raise exception 'Sem permissão';
  end if;

  -- Só quem administra. Excluir lançamento é diferente de corrigir valor: some
  -- do fechamento do mês, e quem confere a conta depois não tem como saber que
  -- existiu. A recepção lança e corrige; apagar é de quem responde pelo caixa.
  if v_eu.role not in ('admin','owner') then
    raise exception 'Só administrador ou proprietário pode excluir lançamento';
  end if;

  select * into v_row from public.financeiro_atendimentos
   where id = p_atendimento_id and institution_id = v_eu.institution_id;
  if v_row.id is null then
    raise exception 'Lançamento não encontrado nesta organização';
  end if;

  -- Período conferido é período fechado. Apagar uma linha de um mês já
  -- conferido muda um número que alguém já assinou.
  if v_row.fechado_at is not null then
    raise exception 'Este período já foi fechado e não pode mais ser alterado';
  end if;

  -- Dinheiro que entrou é história. Se há pagamento lançado ou valor recebido,
  -- o caminho é estornar o pagamento primeiro — e essa é outra decisão, com
  -- outro rastro.
  if coalesce(v_row.recebido, 0) > 0
     or exists (select 1 from public.financeiro_pagamentos p where p.atendimento_id = v_row.id) then
    raise exception 'Este lançamento tem pagamento registrado. Estorne o pagamento antes de excluir.';
  end if;

  select nome into v_paciente from public.pacientes where id = v_row.patient_id;

  insert into public.auditoria(institution_id, actor_id, entidade, entidade_id, acao, detalhes)
  values (v_eu.institution_id, v_eu.id, 'financeiro_atendimento', v_row.id, 'excluido',
    jsonb_build_object(
      'paciente', coalesce(v_paciente, '(paciente removido)'),
      'convenio', v_row.convenio,
      'valor', v_row.valor,
      'periodo', v_row.periodo,
      'nota_fiscal', v_row.nota_fiscal));

  delete from public.financeiro_atendimentos where id = p_atendimento_id;
end;
$function$;

-- 2. Privilégio de coluna: tudo menos email e celular.
revoke select on table public.perfis from anon, authenticated;

do $$
declare
  v_colunas text;
begin
  select string_agg(format('%I', column_name), ', ' order by ordinal_position) into v_colunas
    from information_schema.columns
   where table_schema = 'public' and table_name = 'perfis'
     and column_name not in ('email', 'celular');
  execute format('grant select (%s) on table public.perfis to anon, authenticated', v_colunas);
end $$;

comment on column public.perfis.email is
  'Login da pessoa. Só o servidor (service_role) e funções security definer leem; a sessão não (202612120006).';
comment on column public.perfis.celular is
  'Celular da pessoa, gravado por definir_meu_celular. Só o servidor (service_role) e funções security definer leem; a sessão não (202612120006).';
