-- FINANCEIRO EM DOIS AMBIENTES, ETAPA 2: M2, M3 e M4 (09/12/2026).
-- docs/financeiro-dois-ambientes.md. Autorizado pelo dono: "Pode seguir com
-- M2, M3 e M4 ... preservando os registros e valores existentes."
--
-- M2. lancamentos_pessoais: o que o médico cadastra à mão (avaliação, consulta,
--     sobreaviso, honorário, outra receita). Só o dono lê, até enviar ao grupo.
-- M3. O envio ao grupo item a item, em `producao_do_dia` e nos lançamentos
--     pessoais: enviado → aprovado ou devolvido (com motivo); e, separados da
--     aprovação, o recebimento pelo grupo e o repasse ao médico. Cada passo
--     vai para a auditoria. Os campos do grupo só mudam pelas funções daqui.
-- M4. lancamentos_do_grupo: o lançamento coletivo cadastrado pelo administrador.
--
-- Nada é apagado e nenhum valor muda. A produção já enviada continua enviada
-- (status "enviado", à espera de aprovação); a da conta individual, onde quem
-- anota é quem fatura, fica aprovada.

-- ── M3 na produção ──────────────────────────────────────────────────────────
begin;

alter table public.producao_do_dia
  add column if not exists envio_status text not null default 'nao_enviado',
  add column if not exists aprovado_em timestamptz,
  add column if not exists aprovado_por uuid references public.perfis(id) on delete set null,
  add column if not exists devolvido_em timestamptz,
  add column if not exists devolvido_por uuid references public.perfis(id) on delete set null,
  add column if not exists devolvido_motivo text,
  add column if not exists grupo_recebido_em date,
  add column if not exists repassado_em date,
  add column if not exists repasse_valor numeric(12,2);

alter table public.producao_do_dia drop constraint if exists producao_do_dia_envio_status_check;
alter table public.producao_do_dia add constraint producao_do_dia_envio_status_check
  check (envio_status in ('nao_enviado', 'enviado', 'aprovado', 'devolvido'));

-- O que já existia, ANTES de ligar a proteção abaixo: a produção enviada
-- antes fica "enviado" (aguarda aprovação); na conta individual, aprovada.
update public.producao_do_dia set envio_status = 'enviado'
 where enviado_em is not null and envio_status = 'nao_enviado';
update public.producao_do_dia pr set envio_status = 'aprovado', aprovado_em = coalesce(pr.aprovado_em, pr.enviado_em)
  from public.instituicoes i
 where i.id = pr.institution_id and i.tipo = 'individual' and pr.enviado_em is not null and pr.envio_status = 'enviado';

-- ── M2 ──────────────────────────────────────────────────────────────────────
create table if not exists public.lancamentos_pessoais (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.instituicoes(id) on delete cascade,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  tipo text not null check (tipo in ('avaliacao', 'consulta', 'sobreaviso', 'honorario', 'outra_receita')),
  data date not null,
  local_id uuid references public.locais_atendimento(id) on delete set null,
  local_texto text,
  convenio text,
  descricao text,
  valor numeric(12,2) not null default 0 check (valor >= 0),
  vencimento date,
  situacao text not null default 'a_receber' check (situacao in ('a_receber', 'recebido', 'cancelado')),
  recebido_em date,
  observacoes text,
  enviado_em timestamptz,
  envio_status text not null default 'nao_enviado'
    check (envio_status in ('nao_enviado', 'enviado', 'aprovado', 'devolvido')),
  aprovado_em timestamptz,
  aprovado_por uuid references public.perfis(id) on delete set null,
  devolvido_em timestamptz,
  devolvido_por uuid references public.perfis(id) on delete set null,
  devolvido_motivo text,
  grupo_recebido_em date,
  repassado_em date,
  repasse_valor numeric(12,2),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists lancamentos_pessoais_dono_idx on public.lancamentos_pessoais (perfil_id, data desc);
create index if not exists lancamentos_pessoais_enviados_idx on public.lancamentos_pessoais (institution_id, data desc) where enviado_em is not null;

alter table public.lancamentos_pessoais enable row level security;

drop policy if exists lancamentos_pessoais_leitura on public.lancamentos_pessoais;
create policy lancamentos_pessoais_leitura on public.lancamentos_pessoais for select to authenticated
  using (
    (perfil_id = (select auth.uid()) and institution_id = (select public.current_institution_id()))
    or (institution_id = (select public.current_institution_id()) and enviado_em is not null
        and (select public.current_has_permission('financeiro')) and (select public.modulo_liberado('financeiro')))
  );
drop policy if exists lancamentos_pessoais_criacao on public.lancamentos_pessoais;
create policy lancamentos_pessoais_criacao on public.lancamentos_pessoais for insert to authenticated
  with check (perfil_id = (select auth.uid()) and institution_id = (select public.current_institution_id()));
drop policy if exists lancamentos_pessoais_edicao on public.lancamentos_pessoais;
create policy lancamentos_pessoais_edicao on public.lancamentos_pessoais for update to authenticated
  using (perfil_id = (select auth.uid()) and institution_id = (select public.current_institution_id()))
  with check (perfil_id = (select auth.uid()) and institution_id = (select public.current_institution_id()));
-- Apagar só o que nunca foi ao grupo; o que foi, se cancela (fica na história).
drop policy if exists lancamentos_pessoais_exclusao on public.lancamentos_pessoais;
create policy lancamentos_pessoais_exclusao on public.lancamentos_pessoais for delete to authenticated
  using (perfil_id = (select auth.uid()) and institution_id = (select public.current_institution_id())
         and enviado_em is null and envio_status = 'nao_enviado' and devolvido_em is null);

-- ── M4 ──────────────────────────────────────────────────────────────────────
create table if not exists public.lancamentos_do_grupo (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.instituicoes(id) on delete cascade,
  tipo text not null check (tipo in ('anestesia', 'avaliacao', 'consulta', 'sobreaviso', 'honorario', 'outra_receita')),
  data date not null,
  medico_id uuid references public.perfis(id) on delete set null,
  local_id uuid references public.locais_atendimento(id) on delete set null,
  local_texto text,
  convenio text,
  descricao text,
  valor numeric(12,2) not null default 0 check (valor >= 0),
  vencimento date,
  situacao text not null default 'a_receber' check (situacao in ('a_receber', 'recebido', 'cancelado')),
  recebido_em date,
  repasse_status text not null default 'sem_repasse' check (repasse_status in ('sem_repasse', 'pendente', 'pago')),
  repasse_valor numeric(12,2),
  repassado_em date,
  observacoes text,
  created_by uuid default auth.uid() references public.perfis(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists lancamentos_do_grupo_idx on public.lancamentos_do_grupo (institution_id, data desc);

alter table public.lancamentos_do_grupo enable row level security;
drop policy if exists lancamentos_do_grupo_financeiro on public.lancamentos_do_grupo;
create policy lancamentos_do_grupo_financeiro on public.lancamentos_do_grupo for select to authenticated
  using (institution_id = (select public.current_institution_id())
         and (select public.current_has_permission('financeiro')) and (select public.modulo_liberado('financeiro')));
drop policy if exists lancamentos_do_grupo_criacao on public.lancamentos_do_grupo;
create policy lancamentos_do_grupo_criacao on public.lancamentos_do_grupo for insert to authenticated
  with check (institution_id = (select public.current_institution_id())
              and (select public.current_has_permission('financeiro')) and (select public.modulo_liberado('financeiro')));
drop policy if exists lancamentos_do_grupo_edicao on public.lancamentos_do_grupo;
create policy lancamentos_do_grupo_edicao on public.lancamentos_do_grupo for update to authenticated
  using (institution_id = (select public.current_institution_id())
         and (select public.current_has_permission('financeiro')) and (select public.modulo_liberado('financeiro')))
  with check (institution_id = (select public.current_institution_id())
              and (select public.current_has_permission('financeiro')) and (select public.modulo_liberado('financeiro')));
-- Sem exclusão: o lançamento do grupo se cancela (situacao = 'cancelado').

-- ── Coerência do envio e proteção dos campos do grupo ───────────────────────
-- Vale para a produção e para os lançamentos pessoais. Fora das funções
-- abaixo (que ligam avanest.envio = 'sim'), o médico não muda aprovação,
-- devolução, recebimento pelo grupo nem repasse; e mudar o que foi aprovado
-- (valor, convênio, data...) devolve o item para conferência.
create or replace function public.envio_ao_grupo_coerente()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_pelo_fluxo boolean := coalesce(current_setting('avanest.envio', true), '') = 'sim';
  v_mudou_dado boolean := false;
begin
  if tg_op = 'INSERT' then
    if not v_pelo_fluxo then
      new.aprovado_em := null; new.aprovado_por := null;
      new.devolvido_em := null; new.devolvido_por := null; new.devolvido_motivo := null;
      new.grupo_recebido_em := null; new.repassado_em := null; new.repasse_valor := null;
      new.envio_status := case when new.enviado_em is null then 'nao_enviado' else 'enviado' end;
    end if;
    return new;
  end if;

  if not v_pelo_fluxo then
    if new.aprovado_em is distinct from old.aprovado_em or new.aprovado_por is distinct from old.aprovado_por
       or new.devolvido_em is distinct from old.devolvido_em or new.devolvido_por is distinct from old.devolvido_por
       or new.devolvido_motivo is distinct from old.devolvido_motivo
       or new.grupo_recebido_em is distinct from old.grupo_recebido_em
       or new.repassado_em is distinct from old.repassado_em or new.repasse_valor is distinct from old.repasse_valor then
      raise exception 'Aprovação, devolução, recebimento pelo grupo e repasse mudam pelo financeiro do grupo.';
    end if;
    if old.envio_status = 'aprovado' and new.enviado_em is null then
      raise exception 'Este lançamento já foi aprovado pelo grupo e não pode ser retirado.';
    end if;
    -- O status acompanha o envio: enviar (por qualquer caminho) é "enviado";
    -- retirar o que ainda não foi aprovado volta a "não enviado". O devolvido
    -- só volta a "enviado" quando é reenviado.
    if new.enviado_em is not null and old.enviado_em is null then
      new.envio_status := 'enviado';
    elsif new.enviado_em is null and old.envio_status = 'enviado' then
      new.envio_status := 'nao_enviado';
    else
      new.envio_status := old.envio_status;
    end if;
    -- Mudou o que o grupo aprovou: volta para conferência.
    if tg_table_name = 'producao_do_dia' then
      v_mudou_dado := (to_jsonb(new) ->> 'valor') is distinct from (to_jsonb(old) ->> 'valor')
        or (to_jsonb(new) ->> 'convenio') is distinct from (to_jsonb(old) ->> 'convenio')
        or (to_jsonb(new) ->> 'data') is distinct from (to_jsonb(old) ->> 'data')
        or (to_jsonb(new) ->> 'procedimento') is distinct from (to_jsonb(old) ->> 'procedimento')
        or (to_jsonb(new) ->> 'paciente') is distinct from (to_jsonb(old) ->> 'paciente')
        or (to_jsonb(new) ->> 'local_id') is distinct from (to_jsonb(old) ->> 'local_id');
    else
      v_mudou_dado := (to_jsonb(new) ->> 'valor') is distinct from (to_jsonb(old) ->> 'valor')
        or (to_jsonb(new) ->> 'convenio') is distinct from (to_jsonb(old) ->> 'convenio')
        or (to_jsonb(new) ->> 'data') is distinct from (to_jsonb(old) ->> 'data')
        or (to_jsonb(new) ->> 'tipo') is distinct from (to_jsonb(old) ->> 'tipo')
        or (to_jsonb(new) ->> 'descricao') is distinct from (to_jsonb(old) ->> 'descricao')
        or (to_jsonb(new) ->> 'local_id') is distinct from (to_jsonb(old) ->> 'local_id');
    end if;
    if old.envio_status = 'aprovado' and v_mudou_dado and new.grupo_recebido_em is null then
      new.envio_status := 'enviado';
      new.aprovado_em := null;
      new.aprovado_por := null;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.envio_ao_grupo_coerente() from public, anon, authenticated;

drop trigger if exists envio_ao_grupo_coerente on public.producao_do_dia;
create trigger envio_ao_grupo_coerente before insert or update on public.producao_do_dia
  for each row execute function public.envio_ao_grupo_coerente();
drop trigger if exists envio_ao_grupo_coerente on public.lancamentos_pessoais;
create trigger envio_ao_grupo_coerente before insert or update on public.lancamentos_pessoais
  for each row execute function public.envio_ao_grupo_coerente();

create or replace function public.lancamento_atualizado_em()
returns trigger language plpgsql set search_path = public as $$
begin new.updated_at := now(); return new; end; $$;
revoke all on function public.lancamento_atualizado_em() from public, anon, authenticated;
drop trigger if exists lancamento_atualizado_em on public.lancamentos_pessoais;
create trigger lancamento_atualizado_em before update on public.lancamentos_pessoais
  for each row execute function public.lancamento_atualizado_em();
drop trigger if exists lancamento_atualizado_em on public.lancamentos_do_grupo;
create trigger lancamento_atualizado_em before update on public.lancamentos_do_grupo
  for each row execute function public.lancamento_atualizado_em();

-- O lançamento do grupo na auditoria: quem criou, quem mudou e o quê.
create or replace function public.audita_lancamento_do_grupo()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.auditoria (institution_id, actor_id, user_id, tabela, entidade, entidade_id, registro_id,
                                acao, detalhes, dados_anteriores, dados_novos)
  values (new.institution_id, auth.uid(), auth.uid(), 'lancamentos_do_grupo', 'lancamento_do_grupo', new.id, new.id,
          case when tg_op = 'INSERT' then 'lancamento_do_grupo_criado' else 'lancamento_do_grupo_alterado' end,
          jsonb_build_object('tipo', new.tipo, 'valor', new.valor, 'situacao', new.situacao),
          case when tg_op = 'UPDATE' then to_jsonb(old) else null end, to_jsonb(new));
  return new;
end; $$;
revoke all on function public.audita_lancamento_do_grupo() from public, anon, authenticated;
drop trigger if exists audita_lancamento_do_grupo on public.lancamentos_do_grupo;
create trigger audita_lancamento_do_grupo after insert or update on public.lancamentos_do_grupo
  for each row execute function public.audita_lancamento_do_grupo();

-- A conta individual: quem anota é quem fatura, então a anotação nasce
-- enviada (202612070002) e também aprovada.
create or replace function public.producao_individual_vai_direto()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.enviado_em is null and exists (
    select 1 from public.instituicoes i
     where i.id = new.institution_id and i.tipo = 'individual'
  ) then
    new.enviado_em := now();
    new.envio_status := 'aprovado';
    new.aprovado_em := now();
  end if;
  return new;
end;
$$;
revoke all on function public.producao_individual_vai_direto() from public, anon, authenticated;


-- O envio do mês inteiro continua (Minha produção), mas não reenvia o que foi
-- devolvido para correção, e o "desfazer" não retira o que já foi aprovado.
create or replace function public.enviar_producao_ao_financeiro(p_mes text)
returns integer language plpgsql security definer set search_path = public as $$
declare v_primeiro date; v_ultimo date; v_quantas integer;
begin
  if p_mes !~ '^\d{4}-\d{2}$' then
    raise exception 'Mês inválido: use o formato AAAA-MM';
  end if;
  v_primeiro := to_date(p_mes || '-01', 'YYYY-MM-DD');
  v_ultimo := (v_primeiro + interval '1 month - 1 day')::date;
  update public.producao_do_dia
     set enviado_em = now()
   where perfil_id = auth.uid()
     and institution_id = public.current_institution_id()
     and data between v_primeiro and v_ultimo
     and enviado_em is null
     and envio_status <> 'devolvido';
  get diagnostics v_quantas = row_count;
  if v_quantas > 0 then
    insert into public.auditoria (institution_id, actor_id, entidade, entidade_id, acao, detalhes)
    values (public.current_institution_id(), auth.uid(), 'producao', null, 'producao_enviada',
            jsonb_build_object('mes', p_mes, 'itens', v_quantas));
  end if;
  return v_quantas;
end; $$;

create or replace function public.desfazer_envio_producao(p_mes text)
returns integer language plpgsql security definer set search_path = public as $$
declare v_primeiro date; v_quantas integer;
begin
  if p_mes !~ '^\d{4}-\d{2}$' then
    raise exception 'Mês inválido: use o formato AAAA-MM';
  end if;
  v_primeiro := to_date(p_mes || '-01', 'YYYY-MM-DD');
  update public.producao_do_dia
     set enviado_em = null
   where perfil_id = auth.uid()
     and institution_id = public.current_institution_id()
     and data between v_primeiro and (v_primeiro + interval '1 month - 1 day')::date
     and enviado_em is not null
     and envio_status = 'enviado';
  get diagnostics v_quantas = row_count;
  if v_quantas > 0 then
    insert into public.auditoria (institution_id, actor_id, entidade, entidade_id, acao, detalhes)
    values (public.current_institution_id(), auth.uid(), 'producao', null, 'envio_retirado',
            jsonb_build_object('mes', p_mes, 'itens', v_quantas));
  end if;
  return v_quantas;
end; $$;

create or replace function public.enviar_producao_sozinha(p_ate date)
returns integer language plpgsql security definer set search_path = public as $$
declare v_total integer;
begin
  if p_ate is null or p_ate >= (now() at time zone 'America/Sao_Paulo')::date then
    raise exception 'Data inválida: a rotina manda só até ontem.';
  end if;
  with enviados as (
    update public.producao_do_dia pr
       set enviado_em = now()
      from public.perfis pf
     where pf.id = pr.perfil_id
       and pf.institution_id = pr.institution_id
       and pf.status = 'ativo'
       and pf.producao_vai_sozinha
       and pr.enviado_em is null
       and pr.envio_status <> 'devolvido'
       and pr.data <= p_ate
    returning pr.institution_id, pr.perfil_id
  ), por_pessoa as (
    select institution_id, perfil_id, count(*)::integer as n from enviados group by 1, 2
  ), registro as (
    insert into public.auditoria (institution_id, actor_id, entidade, entidade_id, acao, detalhes)
    select institution_id, perfil_id, 'producao', null, 'producao_enviada',
           jsonb_build_object('automatico', true, 'ate', p_ate, 'itens', n)
      from por_pessoa
    returning 1
  )
  select coalesce(sum(n), 0)::integer into v_total from por_pessoa;
  return v_total;
end; $$;

-- A receita do grupo conta como recebida também o que o GRUPO recebeu.
create or replace function public.producao_do_periodo(p_de date, p_ate date)
returns table(id uuid, perfil_id uuid, data date, paciente text, convenio text, procedimento text, valor numeric, situacao text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.current_has_permission('financeiro') then
    raise exception 'Sem permissão para ver a produção enviada';
  end if;
  if p_de is null or p_ate is null or p_de > p_ate then
    raise exception 'Período inválido';
  end if;
  return query
    select pr.id, pr.perfil_id, pr.data, pr.paciente, pr.convenio,
           pr.procedimento, pr.valor,
           case when pr.grupo_recebido_em is not null then 'recebido' else pr.situacao end
      from public.producao_do_dia pr
     where pr.institution_id = public.current_institution_id()
       and pr.enviado_em is not null
       and pr.data between p_de and p_ate
     order by pr.data desc;
end; $$;

-- ── As funções do fluxo ─────────────────────────────────────────────────────
-- Do médico: enviar ao grupo o que escolher (um ou vários), e retirar o que
-- ainda não foi aprovado. A avaliação pré-anestésica cadastrada à mão não vai:
-- as do grupo entram sozinhas (financeiro_atendimentos), e mandar a mesma
-- avaliação duas vezes seria contar a receita em dobro.
create or replace function public.enviar_ao_grupo(p_producao uuid[] default '{}', p_lancamentos uuid[] default '{}')
returns integer language plpgsql security definer set search_path = public as $$
declare v_inst uuid := public.current_institution_id(); v_eu uuid := auth.uid(); v_a integer; v_b integer;
begin
  if v_eu is null then raise exception 'Entre no sistema.'; end if;
  perform set_config('avanest.envio', 'sim', true);
  update public.producao_do_dia
     set enviado_em = now(), envio_status = 'enviado'
   where id = any(coalesce(p_producao, '{}')) and perfil_id = v_eu and institution_id = v_inst
     and envio_status in ('nao_enviado', 'devolvido');
  get diagnostics v_a = row_count;
  update public.lancamentos_pessoais
     set enviado_em = now(), envio_status = 'enviado'
   where id = any(coalesce(p_lancamentos, '{}')) and perfil_id = v_eu and institution_id = v_inst
     and envio_status in ('nao_enviado', 'devolvido') and tipo <> 'avaliacao' and situacao <> 'cancelado';
  get diagnostics v_b = row_count;
  perform set_config('avanest.envio', '', true);
  if v_a + v_b > 0 then
    insert into public.auditoria (institution_id, actor_id, user_id, entidade, acao, detalhes)
    values (v_inst, v_eu, v_eu, 'envio_ao_grupo', 'enviado_ao_grupo',
            jsonb_build_object('producao', p_producao, 'lancamentos', p_lancamentos, 'itens', v_a + v_b));
  end if;
  return v_a + v_b;
end; $$;

create or replace function public.retirar_do_grupo(p_producao uuid[] default '{}', p_lancamentos uuid[] default '{}')
returns integer language plpgsql security definer set search_path = public as $$
declare v_inst uuid := public.current_institution_id(); v_eu uuid := auth.uid(); v_a integer; v_b integer;
begin
  if v_eu is null then raise exception 'Entre no sistema.'; end if;
  perform set_config('avanest.envio', 'sim', true);
  update public.producao_do_dia set enviado_em = null, envio_status = 'nao_enviado'
   where id = any(coalesce(p_producao, '{}')) and perfil_id = v_eu and institution_id = v_inst and envio_status = 'enviado';
  get diagnostics v_a = row_count;
  update public.lancamentos_pessoais set enviado_em = null, envio_status = 'nao_enviado'
   where id = any(coalesce(p_lancamentos, '{}')) and perfil_id = v_eu and institution_id = v_inst and envio_status = 'enviado';
  get diagnostics v_b = row_count;
  perform set_config('avanest.envio', '', true);
  if v_a + v_b > 0 then
    insert into public.auditoria (institution_id, actor_id, user_id, entidade, acao, detalhes)
    values (v_inst, v_eu, v_eu, 'envio_ao_grupo', 'envio_retirado',
            jsonb_build_object('producao', p_producao, 'lancamentos', p_lancamentos, 'itens', v_a + v_b));
  end if;
  return v_a + v_b;
end; $$;

-- Do financeiro do grupo: aprovar, devolver para correção (com motivo),
-- registrar o recebimento pelo grupo e o repasse ao médico (e desfazer os
-- dois). Só sobre o que foi enviado à própria organização.
create or replace function public.conferir_no_grupo(
  p_producao uuid[] default '{}', p_lancamentos uuid[] default '{}',
  p_acao text default null, p_motivo text default null, p_data date default null, p_valor numeric default null)
returns integer language plpgsql security definer set search_path = public as $$
declare
  v_inst uuid := public.current_institution_id(); v_eu uuid := auth.uid();
  v_dia date := coalesce(p_data, (now() at time zone 'America/Sao_Paulo')::date);
  v_a integer := 0; v_b integer := 0;
begin
  if not (public.current_has_permission('financeiro') and public.modulo_liberado('financeiro')) then
    raise exception 'Só o financeiro do grupo confere os envios.';
  end if;
  if p_acao not in ('aprovar', 'devolver', 'recebido', 'desfazer_recebido', 'repassado', 'desfazer_repasse') then
    raise exception 'Ação inválida.';
  end if;
  if p_acao = 'devolver' and length(trim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Escreva o motivo da devolução.';
  end if;
  perform set_config('avanest.envio', 'sim', true);
  if p_acao = 'aprovar' then
    update public.producao_do_dia set envio_status = 'aprovado', aprovado_em = now(), aprovado_por = v_eu
     where id = any(coalesce(p_producao, '{}')) and institution_id = v_inst and envio_status = 'enviado';
    get diagnostics v_a = row_count;
    update public.lancamentos_pessoais set envio_status = 'aprovado', aprovado_em = now(), aprovado_por = v_eu
     where id = any(coalesce(p_lancamentos, '{}')) and institution_id = v_inst and envio_status = 'enviado';
    get diagnostics v_b = row_count;
  elsif p_acao = 'devolver' then
    update public.producao_do_dia
       set envio_status = 'devolvido', enviado_em = null, aprovado_em = null, aprovado_por = null,
           devolvido_em = now(), devolvido_por = v_eu, devolvido_motivo = trim(p_motivo)
     where id = any(coalesce(p_producao, '{}')) and institution_id = v_inst
       and envio_status in ('enviado', 'aprovado') and grupo_recebido_em is null and repassado_em is null;
    get diagnostics v_a = row_count;
    update public.lancamentos_pessoais
       set envio_status = 'devolvido', enviado_em = null, aprovado_em = null, aprovado_por = null,
           devolvido_em = now(), devolvido_por = v_eu, devolvido_motivo = trim(p_motivo)
     where id = any(coalesce(p_lancamentos, '{}')) and institution_id = v_inst
       and envio_status in ('enviado', 'aprovado') and grupo_recebido_em is null and repassado_em is null;
    get diagnostics v_b = row_count;
  elsif p_acao in ('recebido', 'desfazer_recebido') then
    update public.producao_do_dia set grupo_recebido_em = case when p_acao = 'recebido' then v_dia else null end
     where id = any(coalesce(p_producao, '{}')) and institution_id = v_inst and envio_status = 'aprovado';
    get diagnostics v_a = row_count;
    update public.lancamentos_pessoais set grupo_recebido_em = case when p_acao = 'recebido' then v_dia else null end
     where id = any(coalesce(p_lancamentos, '{}')) and institution_id = v_inst and envio_status = 'aprovado';
    get diagnostics v_b = row_count;
  else
    update public.producao_do_dia
       set repassado_em = case when p_acao = 'repassado' then v_dia else null end,
           repasse_valor = case when p_acao = 'repassado' then coalesce(p_valor, valor) else null end
     where id = any(coalesce(p_producao, '{}')) and institution_id = v_inst and envio_status = 'aprovado';
    get diagnostics v_a = row_count;
    update public.lancamentos_pessoais
       set repassado_em = case when p_acao = 'repassado' then v_dia else null end,
           repasse_valor = case when p_acao = 'repassado' then coalesce(p_valor, valor) else null end
     where id = any(coalesce(p_lancamentos, '{}')) and institution_id = v_inst and envio_status = 'aprovado';
    get diagnostics v_b = row_count;
  end if;
  perform set_config('avanest.envio', '', true);
  if v_a + v_b > 0 then
    insert into public.auditoria (institution_id, actor_id, user_id, entidade, acao, detalhes)
    values (v_inst, v_eu, v_eu, 'envio_ao_grupo', 'grupo_' || p_acao,
            jsonb_build_object('producao', p_producao, 'lancamentos', p_lancamentos, 'itens', v_a + v_b,
                               'motivo', p_motivo, 'data', v_dia, 'valor', p_valor));
  end if;
  return v_a + v_b;
end; $$;

revoke all on function public.enviar_ao_grupo(uuid[], uuid[]) from public, anon;
revoke all on function public.retirar_do_grupo(uuid[], uuid[]) from public, anon;
revoke all on function public.conferir_no_grupo(uuid[], uuid[], text, text, date, numeric) from public, anon;
grant execute on function public.enviar_ao_grupo(uuid[], uuid[]) to authenticated;
grant execute on function public.retirar_do_grupo(uuid[], uuid[]) to authenticated;
grant execute on function public.conferir_no_grupo(uuid[], uuid[], text, text, date, numeric) to authenticated;

commit;
