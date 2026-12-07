-- WHATSAPP AUTOMÁTICO (07/12/2026), etapa 1.
--
-- "Consulta agendada, já puxa automaticamente." Um número de WhatsApp do
-- AVANEST manda ao paciente, em nome do grupo: ao agendar, a data, a hora e o
-- link do questionário; na véspera, o lembrete com "Confirmo" e "Preciso
-- remarcar". A resposta entra na agenda sozinha.
--
-- QUEM MANDA É O SERVIDOR (app/api/whatsapp/processar, de 10 em 10 minutos),
-- com a chave de serviço; quem recebe a resposta é o webhook
-- (app/api/whatsapp/webhook). A equipe só lê. Cada grupo decide se liga
-- (instituicoes.whatsapp_automatico, desligado por padrão), e o paciente que
-- responder PARAR não recebe mais (pacientes.whatsapp_parou_em).

alter table public.instituicoes add column if not exists whatsapp_automatico boolean not null default false;
alter table public.pacientes add column if not exists whatsapp_parou_em timestamptz;
-- O paciente pediu pelo WhatsApp para remarcar: a recepção vê e resolve.
alter table public.agendamentos add column if not exists remarcar_pedido_em timestamptz;

create table if not exists public.whatsapp_mensagens (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.instituicoes(id) on delete cascade,
  agendamento_id uuid references public.agendamentos(id) on delete set null,
  patient_id uuid references public.pacientes(id) on delete set null,
  tipo text not null check (tipo in ('confirmacao', 'lembrete')),
  -- Só os dígitos, com o 55: o número para onde foi.
  telefone text not null,
  status text not null default 'enviando'
    check (status in ('enviando', 'enviada', 'entregue', 'lida', 'falhou')),
  wa_message_id text unique,
  erro text,
  resposta text check (resposta in ('confirmou', 'remarcar')),
  respondida_em timestamptz,
  -- A resposta automática a quem escreveu em vez de tocar num botão: uma a
  -- cada 12 horas por número, para não responder cada mensagem.
  resposta_automatica_em timestamptz,
  criada_em timestamptz not null default now(),
  atualizada_em timestamptz not null default now()
);

comment on table public.whatsapp_mensagens is
  'As mensagens automáticas de WhatsApp de cada consulta: uma de cada tipo, o que aconteceu com ela e a resposta do paciente.';

-- Uma de cada tipo por consulta: é a trava contra mandar duas vezes, mesmo
-- com duas execuções ao mesmo tempo.
create unique index if not exists whatsapp_mensagens_uma_por_tipo
  on public.whatsapp_mensagens (agendamento_id, tipo) where agendamento_id is not null;
create index if not exists whatsapp_mensagens_da_organizacao
  on public.whatsapp_mensagens (institution_id, criada_em desc);
create index if not exists whatsapp_mensagens_do_paciente
  on public.whatsapp_mensagens (patient_id);

alter table public.whatsapp_mensagens enable row level security;
revoke all on public.whatsapp_mensagens from anon, authenticated;
grant select on public.whatsapp_mensagens to authenticated;

drop policy if exists whatsapp_mensagens_equipe_le on public.whatsapp_mensagens;
create policy whatsapp_mensagens_equipe_le on public.whatsapp_mensagens
  for select to authenticated
  using (institution_id = (select public.current_institution_id())
         and ((select public.current_has_permission('recepcao')) or (select public.current_has_permission('medico'))));

-- ── Ligar e desligar: o dono ou o administrador da organização ────────────
create or replace function public.ligar_whatsapp_automatico(p_ligado boolean)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inst uuid := public.current_institution_id();
begin
  if v_inst is null or public.current_app_role() not in ('owner', 'admin') then
    raise exception 'Só o dono ou o administrador liga o WhatsApp automático.';
  end if;
  update public.instituicoes set whatsapp_automatico = coalesce(p_ligado, false) where id = v_inst;
  insert into public.auditoria (institution_id, actor_id, entidade, entidade_id, acao, detalhes)
  values (v_inst, auth.uid(), 'instituicao', v_inst,
          case when p_ligado then 'whatsapp_automatico_ligado' else 'whatsapp_automatico_desligado' end, '{}'::jsonb);
  return coalesce(p_ligado, false);
end;
$$;

revoke all on function public.ligar_whatsapp_automatico(boolean) from public, anon;
grant execute on function public.ligar_whatsapp_automatico(boolean) to authenticated;

-- ── A resposta do paciente (os botões): só o servidor chama ───────────────
-- "Confirmo" leva a consulta de agendada a confirmada (a regra de transição
-- da agenda vale aqui também). "Preciso remarcar" não mexe na situação: marca
-- o pedido, e a recepção decide a nova data.
create or replace function public.whatsapp_resposta(p_mensagem uuid, p_resposta text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_m public.whatsapp_mensagens;
begin
  if p_resposta not in ('confirmou', 'remarcar') then return 'resposta_invalida'; end if;
  select * into v_m from public.whatsapp_mensagens where id = p_mensagem for update;
  if v_m.id is null or v_m.agendamento_id is null then return 'nao_encontrada'; end if;

  if p_resposta = 'confirmou' then
    update public.agendamentos a set status = 'confirmado'
     where a.id = v_m.agendamento_id and a.status = 'agendado'
       and a.data >= (now() at time zone 'America/Sao_Paulo')::date;
    update public.agendamentos a set remarcar_pedido_em = null
     where a.id = v_m.agendamento_id and a.remarcar_pedido_em is not null;
  else
    update public.agendamentos a set remarcar_pedido_em = now()
     where a.id = v_m.agendamento_id and a.status in ('agendado', 'confirmado');
  end if;

  update public.whatsapp_mensagens
     set resposta = p_resposta, respondida_em = now(), atualizada_em = now()
   where id = v_m.id;
  insert into public.auditoria (institution_id, actor_id, entidade, entidade_id, acao, detalhes)
  values (v_m.institution_id, null, 'agendamento', v_m.agendamento_id, 'whatsapp_' || p_resposta,
          jsonb_build_object('mensagem', v_m.id, 'tipo', v_m.tipo));
  return 'ok';
end;
$$;

revoke all on function public.whatsapp_resposta(uuid, text) from public, anon, authenticated;
grant execute on function public.whatsapp_resposta(uuid, text) to service_role;

-- ── PARAR: o paciente não quer mais receber ───────────────────────────────
-- O número chega do WhatsApp; o cadastro guarda do jeito que foi digitado.
-- Compara pelos últimos dígitos (DDD + número, com e sem o nono dígito).
create or replace function public.whatsapp_parar(p_nacionais text[])
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n integer;
begin
  update public.pacientes p set whatsapp_parou_em = now()
   where p.whatsapp_parou_em is null
     and p.telefone is not null
     and (right(regexp_replace(p.telefone, '\D', '', 'g'), 11) = any (p_nacionais)
          or right(regexp_replace(p.telefone, '\D', '', 'g'), 10) = any (p_nacionais));
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.whatsapp_parar(text[]) from public, anon, authenticated;
grant execute on function public.whatsapp_parar(text[]) to service_role;
