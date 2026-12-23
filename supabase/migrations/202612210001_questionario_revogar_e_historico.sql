-- QUESTIONÁRIO: REVOGAR O LINK E O HISTÓRICO DOS ENVIOS (21/12/2026, prompt
-- mestre §6, "experiência da recepção").
--
-- REVOGAR VENCE O LINK NA HORA, E NÃO CANCELA O QUESTIONÁRIO. O médico lê o
-- questionário "enviado" com respostas parciais (o paciente parou no meio,
-- migração 202611110001); se a revogação mudasse a situação para "cancelado",
-- o que o paciente já respondeu sumiria da avaliação. Com o prazo vencido, o
-- link não abre nem aceita resposta (questionario_publico, salvar_parte e
-- responder já recusam o vencido), e as respostas que chegaram continuam onde
-- estavam. Reenviar depois cria um link novo: criar_questionario só reaproveita
-- o que ainda está no prazo.
--
-- O HISTÓRICO É SÓ DE DATAS: preparado, enviado, aberto, parte salva,
-- respondido, revogado, e quem fez. Nenhuma resposta passa por ele, como na
-- situação da agenda.

alter table public.questionarios_pre add column if not exists revogado_em timestamptz;
alter table public.questionarios_pre add column if not exists revogado_por uuid references public.perfis(id) on delete set null;

create or replace function public.revogar_questionario(p_patient_id uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inst uuid := public.current_institution_id();
  v_n integer;
begin
  if v_inst is null or not (public.current_has_permission('recepcao') or public.current_has_permission('medico')) then
    raise exception 'Sem permissão';
  end if;
  with revogados as (
    update public.questionarios_pre q
       set expires_at = now(), revogado_em = now(), revogado_por = auth.uid()
     where q.institution_id = v_inst and q.patient_id = p_patient_id
       and q.status = 'enviado' and q.expires_at > now()
    returning q.id, q.patient_id, q.agendamento_id
  ), registro as (
    insert into public.auditoria (institution_id, actor_id, entidade, entidade_id, acao, detalhes)
    select v_inst, auth.uid(), 'questionario_pre', r.id, 'questionario_revogado',
           jsonb_build_object('paciente', r.patient_id, 'agendamento', r.agendamento_id)
      from revogados r
    returning 1
  )
  select count(*) into v_n from revogados;
  return v_n;
end;
$$;

revoke all on function public.revogar_questionario(uuid) from public, anon;
grant execute on function public.revogar_questionario(uuid) to authenticated;

-- A situação da agenda ganha "revogado". Igual à de 202611110001 no resto.
create or replace function public.situacao_dos_questionarios(p_patient_ids uuid[])
returns table (patient_id uuid, agendamento_id uuid, situacao text, enviado_em timestamptz,
               respondido_em timestamptz, expires_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select distinct on (q.patient_id)
    q.patient_id, q.agendamento_id,
    case when q.status = 'respondido' then 'respondido'
         when q.status = 'cancelado' then 'cancelado'
         when q.revogado_em is not null then 'revogado'
         when coalesce(q.parte, 0) > 0 then 'incompleto'
         when q.expires_at <= now() then 'vencido'
         when q.aberto_em is not null then 'aberto'
         else 'enviado' end,
    q.enviado_em, q.respondido_em, q.expires_at
  from public.questionarios_pre q
  where q.institution_id = public.current_institution_id()
    and (public.current_has_permission('recepcao') or public.current_has_permission('medico'))
    and q.patient_id = any(p_patient_ids)
    and (q.enviado_em is not null or q.status <> 'enviado')
  order by q.patient_id, q.created_at desc;
$$;

-- O histórico de um paciente: os 20 mais recentes, só datas e nomes.
create or replace function public.historico_dos_questionarios(p_patient_id uuid)
returns table (id uuid, criado_em timestamptz, enviado_em timestamptz, aberto_em timestamptz, salvo_em timestamptz,
               respondido_em timestamptz, expires_at timestamptz, revogado_em timestamptz, situacao text,
               criado_por text, revogado_por text)
language sql
stable
security definer
set search_path = public
as $$
  select q.id, q.created_at, q.enviado_em, q.aberto_em, q.salvo_em, q.respondido_em, q.expires_at, q.revogado_em,
    case when q.status = 'respondido' then 'respondido'
         when q.status = 'cancelado' then 'cancelado'
         when q.revogado_em is not null then 'revogado'
         when coalesce(q.parte, 0) > 0 then 'incompleto'
         when q.expires_at <= now() then 'vencido'
         when q.aberto_em is not null then 'aberto'
         when q.enviado_em is null then 'preparado'
         else 'enviado' end,
    (select p.nome from public.perfis p where p.id = q.created_by),
    (select p.nome from public.perfis p where p.id = q.revogado_por)
  from public.questionarios_pre q
  where q.institution_id = public.current_institution_id()
    and (public.current_has_permission('recepcao') or public.current_has_permission('medico'))
    and q.patient_id = p_patient_id
  order by q.created_at desc
  limit 20;
$$;

revoke all on function public.historico_dos_questionarios(uuid) from public, anon;
grant execute on function public.historico_dos_questionarios(uuid) to authenticated;
