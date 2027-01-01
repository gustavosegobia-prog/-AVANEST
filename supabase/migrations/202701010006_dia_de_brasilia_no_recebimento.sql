-- O recebimento entra no dia de Brasília.
--
-- `current_date` é o dia do banco, que roda no horário de Greenwich: depois
-- das 21h já é amanhã. R$ 450 recebidos em 31/12 às 21h30 iam para janeiro, e
-- para o ano seguinte (verificação de 01/01/2027).
--
-- São as duas funções de hoje, só com a data trocada. O que já está gravado
-- não muda.
create or replace function public.receber_particular(
  p_patient_id uuid, p_valor numeric, p_metodo text, p_referencia text default null
) returns uuid
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_ator public.perfis;
  v_paciente public.pacientes;
  v_atendimento_id uuid;
  v_hoje date := (now() at time zone 'America/Sao_Paulo')::date;
begin
  select * into v_ator from public.perfis
   where id = auth.uid() and status = 'ativo';
  if v_ator.id is null then
    raise exception 'Sessão inválida';
  end if;

  -- Quem cadastra paciente pode registrar o que ele pagou. Não é o mesmo que
  -- ver o Financeiro: registrar um recibo do balcão é parte de receber a
  -- pessoa, e ler o faturamento do serviço não é.
  if not (public.current_has_permission('recepcao')
          or public.current_has_permission('medico')) then
    raise exception 'Sem permissão para registrar recebimento';
  end if;

  -- A organização que não contratou o Financeiro não acumula dado nele.
  if not public.modulo_liberado('financeiro') then
    raise exception 'Esta organização não contratou o módulo financeiro';
  end if;

  select * into v_paciente from public.pacientes
   where id = p_patient_id and institution_id = v_ator.institution_id;
  if v_paciente.id is null then
    raise exception 'Paciente não encontrado nesta organização';
  end if;

  if coalesce(p_valor, 0) <= 0 then
    raise exception 'Informe o valor recebido';
  end if;
  if p_metodo not in ('PIX','Dinheiro','Cartão','Transferência','Outro') then
    raise exception 'Forma de pagamento inválida';
  end if;

  -- `avaliacao_id` fica NULO de propósito: a avaliação ainda não aconteceu. É
  -- essa linha que a rota de faturar vai ENCONTRAR e completar quando o médico
  -- concluir — em vez de criar uma segunda, que contaria o mesmo paciente duas
  -- vezes no mês.
  insert into public.financeiro_atendimentos (
    institution_id, patient_id, avaliacao_id, medico_id,
    convenio, hospital, valor, recebido, status,
    data_recebimento, periodo, observacoes
  ) values (
    v_ator.institution_id, p_patient_id, null, null,
    'Particular', nullif(trim(coalesce(v_paciente.hospital, '')), ''),
    p_valor, p_valor, 'pago',
    v_hoje, to_char(v_hoje, 'YYYY-MM'),
    'Recebido na recepção, no cadastro do paciente.'
  )
  returning id into v_atendimento_id;

  insert into public.financeiro_pagamentos (
    institution_id, atendimento_id, valor, metodo, referencia, created_by
  ) values (
    v_ator.institution_id, v_atendimento_id, p_valor, p_metodo,
    nullif(trim(coalesce(p_referencia, '')), ''), v_ator.id
  );

  insert into public.auditoria (institution_id, actor_id, entidade, entidade_id, acao, detalhes)
  values (
    v_ator.institution_id, v_ator.id, 'financeiro_atendimento', v_atendimento_id,
    'recebimento_particular_na_recepcao',
    jsonb_build_object('valor', p_valor, 'metodo', p_metodo, 'paciente', v_paciente.nome)
  );

  return v_atendimento_id;
end;
$function$;

create or replace function public.registrar_pagamento_financeiro(
  p_atendimento_id uuid, p_valor numeric, p_metodo text, p_referencia text default null
) returns public.financeiro_atendimentos
language plpgsql set search_path to 'public'
as $function$
declare
  v_item public.financeiro_atendimentos;
  v_saldo numeric;
begin
  perform set_config('avanest.escrita_financeira', 'sim', true);
  if p_valor is null or p_valor <= 0 then
    raise exception 'Valor de pagamento inválido';
  end if;

  select * into v_item
  from public.financeiro_atendimentos
  where id = p_atendimento_id
  for update;

  if v_item.id is null then
    raise exception 'Atendimento não encontrado ou sem permissão';
  end if;

  if v_item.fechado_at is not null then
    raise exception 'Período financeiro já fechado';
  end if;

  v_saldo := greatest(0, v_item.valor - v_item.recebido);
  if p_valor > v_saldo then
    raise exception 'Pagamento maior que o saldo';
  end if;

  insert into public.financeiro_pagamentos(
    institution_id, atendimento_id, valor, metodo, referencia, created_by
  ) values (
    v_item.institution_id, v_item.id, p_valor, p_metodo, p_referencia, auth.uid()
  );

  update public.financeiro_atendimentos
  set recebido = recebido + p_valor,
      status = case when recebido + p_valor >= valor and valor > 0 then 'pago' else status end,
      data_recebimento = (now() at time zone 'America/Sao_Paulo')::date,
      updated_at = now()
  where id = v_item.id
  returning * into v_item;

  insert into public.auditoria(institution_id, actor_id, entidade, entidade_id, acao, detalhes)
  values (
    v_item.institution_id, auth.uid(), 'financeiro_atendimento', v_item.id, 'pagamento_registrado',
    jsonb_build_object('valor', p_valor, 'metodo', p_metodo)
  );

  return v_item;
end;
$function$;
