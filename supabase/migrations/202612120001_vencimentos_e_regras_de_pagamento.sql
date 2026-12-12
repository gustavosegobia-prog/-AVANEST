-- VENCIMENTOS E REGRAS DE PAGAMENTO (12/12/2026).
--
-- Financeiro, fase 3 (AVANEST_EVOLUCAO.md). Até aqui só o lançamento à mão
-- tinha vencimento; plantão e anestesia não tinham onde guardar a data em que
-- o dinheiro deve cair. Resultado: 54 recebimentos sem vencimento e a tela
-- dizendo "nada em atraso".
--
-- 1. `vencimento` + `vencimento_origem` em plantoes e producao_do_dia, e a
--    origem em lancamentos_pessoais. A origem diz de onde veio a data:
--      'contratual' — está no contrato com o hospital/convênio;
--      'manual'     — a pessoa digitou;
--      'regra'      — calculada por uma regra de pagamento dela.
--    A estimativa pelo histórico NÃO é gravada: é conta da tela, e nunca vira
--    atraso. Nenhuma linha existente é alterada aqui: o vencimento antigo do
--    lançamento à mão, sem origem, conta como 'manual' (a tela e a função
--    abaixo tratam assim).
--
-- 2. `regras_de_pagamento`: as regras de cada médico ("FUNDHOSPAR paga
--    plantão em 30 dias", "Unimed: dia 20 do mês seguinte"). Só o dono lê e
--    mexe, como as despesas pessoais (202612090001).
--
-- 3. `definir_vencimentos(p_itens)`: grava em lote o que a pessoa conferiu e
--    confirmou na tela. Só nos itens dela; data vinda de regra nunca passa por
--    cima de data manual ou contratual; registra na auditoria.

-- 1. As colunas -------------------------------------------------------------

alter table public.plantoes
  add column if not exists vencimento date,
  add column if not exists vencimento_origem text;

alter table public.producao_do_dia
  add column if not exists vencimento date,
  add column if not exists vencimento_origem text;

alter table public.lancamentos_pessoais
  add column if not exists vencimento_origem text;

alter table public.plantoes drop constraint if exists plantoes_vencimento_origem_check;
alter table public.plantoes add constraint plantoes_vencimento_origem_check
  check (vencimento_origem is null or (vencimento is not null and vencimento_origem in ('contratual', 'manual', 'regra')));

alter table public.producao_do_dia drop constraint if exists producao_vencimento_origem_check;
alter table public.producao_do_dia add constraint producao_vencimento_origem_check
  check (vencimento_origem is null or (vencimento is not null and vencimento_origem in ('contratual', 'manual', 'regra')));

alter table public.lancamentos_pessoais drop constraint if exists lancamentos_vencimento_origem_check;
alter table public.lancamentos_pessoais add constraint lancamentos_vencimento_origem_check
  check (vencimento_origem is null or (vencimento is not null and vencimento_origem in ('contratual', 'manual', 'regra')));

-- 2. As regras ----------------------------------------------------------------
--
-- Uma regra vale para o que casa com TODOS os critérios preenchidos (local,
-- pagador, convênio, tipo). Sem critério nenhum, é a regra padrão da pessoa.
-- Entre várias que casam, ganha a de maior `prioridade`; no empate, a mais
-- específica (pagador > convênio > hospital > tipo). A conta é da tela
-- (lib/regras-de-pagamento.ts), que mostra a data antes de gravar.
--
-- Modos:
--   mesmo_dia        — no dia do trabalho;
--   dias_corridos    — `dias` depois do trabalho;
--   dias_uteis       — `dias` úteis (seg. a sex.) depois do trabalho;
--   dia_fixo         — dia `dia_do_mes` do mês do trabalho + `meses_depois`;
--   apos_competencia — `dias` depois do último dia do mês do trabalho;
--   apos_nota        — `dias` depois da nota fiscal (sem nota, sem data).

create table if not exists public.regras_de_pagamento (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.instituicoes(id) on delete cascade,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  -- Local cadastrado OU nome digitado (como em plantoes.local_texto).
  -- Apagar o local apaga a regra: ela não pode virar uma regra mais larga.
  local_id uuid references public.locais_atendimento(id) on delete cascade,
  local_texto text check (local_texto is null or char_length(local_texto) between 1 and 160),
  pagador text check (pagador is null or char_length(pagador) between 1 and 160),
  convenio text check (convenio is null or char_length(convenio) between 1 and 160),
  tipo text check (tipo is null or tipo in ('plantao', 'procedimento', 'outro')),
  modo text not null check (modo in ('mesmo_dia', 'dias_corridos', 'dias_uteis', 'dia_fixo', 'apos_competencia', 'apos_nota')),
  dias smallint not null default 0 check (dias between 0 and 365),
  dia_do_mes smallint check (dia_do_mes between 1 and 31),
  meses_depois smallint not null default 1 check (meses_depois between 0 and 12),
  -- 'contratual' quando a regra é o que está no contrato; senão, 'regra'.
  contratual boolean not null default false,
  prioridade smallint not null default 0 check (prioridade between -100 and 100),
  ativo boolean not null default true,
  observacoes text check (observacoes is null or char_length(observacoes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint regras_de_pagamento_lugar_unico check (local_id is null or local_texto is null),
  constraint regras_de_pagamento_dia_fixo check (modo <> 'dia_fixo' or dia_do_mes is not null)
);

create index if not exists regras_de_pagamento_dono_idx
  on public.regras_de_pagamento (perfil_id, institution_id) where ativo;
create index if not exists regras_de_pagamento_local_idx
  on public.regras_de_pagamento (local_id) where local_id is not null;

alter table public.regras_de_pagamento enable row level security;

drop policy if exists regras_de_pagamento_do_dono on public.regras_de_pagamento;
create policy regras_de_pagamento_do_dono on public.regras_de_pagamento
  for all to authenticated
  using (
    perfil_id = (select auth.uid())
    and institution_id = (select public.current_institution_id())
  )
  with check (
    perfil_id = (select auth.uid())
    and institution_id = (select public.current_institution_id())
  );

revoke all on public.regras_de_pagamento from anon;
grant select, insert, update, delete on public.regras_de_pagamento to authenticated;

create or replace function public.regra_de_pagamento_atualizada_em()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end; $$;
revoke all on function public.regra_de_pagamento_atualizada_em() from public, anon, authenticated;

drop trigger if exists regra_de_pagamento_atualizada_em on public.regras_de_pagamento;
create trigger regra_de_pagamento_atualizada_em
  before update on public.regras_de_pagamento
  for each row execute function public.regra_de_pagamento_atualizada_em();

-- 3. A gravação em lote -------------------------------------------------------
--
-- p_itens: [{ "origem": "plantao"|"producao"|"lancamento", "id": uuid,
--             "vencimento": "AAAA-MM-DD" | null, "fonte": "manual"|"regra"|"contratual" }]
-- Devolve { alterados, preservados, ignorados }:
--   preservados — já tinham data manual/contratual e a nova vinha de regra;
--   ignorados   — não são da pessoa, não existem ou são anotação da agenda.
-- Limpar a data (vencimento null) só com fonte 'manual'.

create or replace function public.definir_vencimentos(p_itens jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_eu uuid := auth.uid();
  v_inst uuid := public.current_institution_id();
  v_item jsonb;
  v_origem text; v_id uuid; v_venc date; v_fonte text;
  v_n integer;
  v_alterados integer := 0; v_preservados integer := 0; v_ignorados integer := 0;
  v_existe boolean;
begin
  if v_eu is null or v_inst is null then raise exception 'Entre no sistema.'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then raise exception 'Lista de vencimentos inválida.'; end if;
  if jsonb_array_length(p_itens) > 2000 then raise exception 'No máximo 2000 vencimentos por vez.'; end if;

  for v_item in select value from jsonb_array_elements(p_itens) loop
    v_origem := v_item->>'origem';
    v_fonte := v_item->>'fonte';
    begin
      v_id := (v_item->>'id')::uuid;
      v_venc := nullif(v_item->>'vencimento', '')::date;
    exception when others then
      raise exception 'Vencimento inválido na lista.';
    end;
    if v_origem is null or v_origem not in ('plantao', 'producao', 'lancamento') then
      raise exception 'Origem inválida na lista.';
    end if;
    if v_fonte is null or v_fonte not in ('manual', 'regra', 'contratual') then
      raise exception 'Tipo de vencimento inválido na lista.';
    end if;
    if v_venc is null and v_fonte <> 'manual' then
      raise exception 'Só se apaga um vencimento à mão.';
    end if;
    if v_venc is not null and (v_venc < date '2000-01-01' or v_venc > date '2100-12-31') then
      raise exception 'Vencimento fora do intervalo aceito.';
    end if;

    if v_origem = 'plantao' then
      update public.plantoes
         set vencimento = v_venc,
             vencimento_origem = case when v_venc is null then null else v_fonte end,
             updated_at = now()
       where id = v_id and perfil_id = v_eu and institution_id = v_inst and natureza = 'plantao'
         and (v_fonte <> 'regra' or vencimento is null or vencimento_origem = 'regra');
      get diagnostics v_n = row_count;
      if v_n = 0 then
        select exists (select 1 from public.plantoes
                        where id = v_id and perfil_id = v_eu and institution_id = v_inst and natureza = 'plantao')
          into v_existe;
      end if;
    elsif v_origem = 'producao' then
      update public.producao_do_dia
         set vencimento = v_venc,
             vencimento_origem = case when v_venc is null then null else v_fonte end
       where id = v_id and perfil_id = v_eu and institution_id = v_inst
         and (v_fonte <> 'regra' or vencimento is null or vencimento_origem = 'regra');
      get diagnostics v_n = row_count;
      if v_n = 0 then
        select exists (select 1 from public.producao_do_dia
                        where id = v_id and perfil_id = v_eu and institution_id = v_inst)
          into v_existe;
      end if;
    else
      update public.lancamentos_pessoais
         set vencimento = v_venc,
             vencimento_origem = case when v_venc is null then null else v_fonte end
       where id = v_id and perfil_id = v_eu and institution_id = v_inst
         and (v_fonte <> 'regra' or vencimento is null or vencimento_origem = 'regra');
      get diagnostics v_n = row_count;
      if v_n = 0 then
        select exists (select 1 from public.lancamentos_pessoais
                        where id = v_id and perfil_id = v_eu and institution_id = v_inst)
          into v_existe;
      end if;
    end if;

    if v_n > 0 then v_alterados := v_alterados + 1;
    elsif v_existe then v_preservados := v_preservados + 1;
    else v_ignorados := v_ignorados + 1;
    end if;
  end loop;

  if v_alterados > 0 then
    insert into public.auditoria (institution_id, actor_id, user_id, tabela, entidade, acao, detalhes)
    values (v_inst, v_eu, v_eu, 'vencimentos', 'vencimentos', 'vencimentos_definidos',
            jsonb_build_object('alterados', v_alterados, 'preservados', v_preservados, 'ignorados', v_ignorados,
                               'itens', p_itens));
  end if;

  return jsonb_build_object('alterados', v_alterados, 'preservados', v_preservados, 'ignorados', v_ignorados);
end; $$;

revoke all on function public.definir_vencimentos(jsonb) from public, anon;
grant execute on function public.definir_vencimentos(jsonb) to authenticated;

-- O que ainda não venceu e o que já venceu, por pessoa: a lista de pendências
-- filtra por aqui.
create index if not exists plantoes_vencimento_idx
  on public.plantoes (perfil_id, vencimento) where vencimento is not null;
create index if not exists producao_vencimento_idx
  on public.producao_do_dia (perfil_id, vencimento) where vencimento is not null;
