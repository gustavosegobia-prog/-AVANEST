-- METAS FINANCEIRAS PESSOAIS (12/12/2026).
--
-- Financeiro, fase 3, seção 13 do prompt do financeiro: um módulo opcional de
-- metas de cada médico. Uma meta por tipo e período:
--   producao_bruta   — produção realizada (pela data do trabalho);
--   producao_liquida — produção realizada menos as despesas do período;
--   horas            — horas de plantão realizadas;
--   valor_por_hora   — produção de plantão dividida pelas horas;
--   limite_despesas  — o máximo de despesas no período.
-- Período: mensal (vale para cada mês) ou anual.
--
-- Só o dono lê e mexe, como as regras de pagamento (202612120001). A conta do
-- progresso e o simulador de plantões são da tela (lib/metas-financeiras.ts):
-- nada aqui cria plantão.

create table if not exists public.metas_pessoais (
  id uuid primary key default gen_random_uuid(),
  institution_id uuid not null references public.instituicoes(id) on delete cascade,
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  tipo text not null check (tipo in ('producao_bruta', 'producao_liquida', 'horas', 'valor_por_hora', 'limite_despesas')),
  periodo text not null check (periodo in ('mensal', 'anual')),
  valor numeric(12, 2) not null check (valor > 0 and valor <= 100000000),
  ativo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint metas_pessoais_uma_por_tipo unique (perfil_id, tipo, periodo)
);

create index if not exists metas_pessoais_dono_idx on public.metas_pessoais (perfil_id, institution_id) where ativo;

alter table public.metas_pessoais enable row level security;

drop policy if exists metas_pessoais_do_dono on public.metas_pessoais;
create policy metas_pessoais_do_dono on public.metas_pessoais
  for all to authenticated
  using (perfil_id = (select auth.uid()) and institution_id = (select public.current_institution_id()))
  with check (perfil_id = (select auth.uid()) and institution_id = (select public.current_institution_id()));

revoke all on public.metas_pessoais from anon;
grant select, insert, update, delete on public.metas_pessoais to authenticated;

create or replace function public.meta_pessoal_atualizada_em()
returns trigger language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end; $$;
revoke all on function public.meta_pessoal_atualizada_em() from public, anon, authenticated;

drop trigger if exists meta_pessoal_atualizada_em on public.metas_pessoais;
create trigger meta_pessoal_atualizada_em
  before update on public.metas_pessoais
  for each row execute function public.meta_pessoal_atualizada_em();
