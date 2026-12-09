-- DESPESAS: A PESSOAL É SÓ DO DONO (09/12/2026).
--
-- Reestruturação do Financeiro em dois ambientes (docs/financeiro-dois-ambientes.md),
-- item 11: "administradores não poderão acessar lançamentos particulares de
-- outros médicos". A regra anterior (202609300008) deixava quem tem o
-- financeiro da clínica ler TODAS as despesas da organização, inclusive as que
-- cada médico lança em Meu financeiro.
--
-- Agora cada despesa diz de onde é:
--   escopo 'pessoal' → só o dono (perfil_id) lê e mexe, em qualquer
--                       organização, contratada ou não com o módulo Financeiro;
--   escopo 'grupo'   → só quem tem o financeiro da clínica, com o módulo.
-- Antes desta migração havia 0 despesas lançadas; a linha que marca as antigas
-- "minhas" como pessoais fica para o caso de alguma ter entrado no meio.
-- O `on delete set null` de perfil_id continua: a pessoal sem dono fica
-- invisível para todos (escopo 'pessoal' e perfil nulo não casa com ninguém).

alter table public.despesas
  add column if not exists escopo text not null default 'grupo';

alter table public.despesas drop constraint if exists despesas_escopo_check;
alter table public.despesas
  add constraint despesas_escopo_check check (escopo in ('pessoal', 'grupo'));

update public.despesas set escopo = 'pessoal' where perfil_id is not null and escopo = 'grupo';

drop policy if exists despesas_do_servico on public.despesas;
drop policy if exists "despesas_do_servico" on public.despesas;
drop policy if exists despesas_pessoais on public.despesas;
drop policy if exists despesas_do_grupo on public.despesas;

create policy despesas_pessoais on public.despesas
  for all to authenticated
  using (
    escopo = 'pessoal'
    and perfil_id = (select auth.uid())
    and institution_id = (select public.current_institution_id())
  )
  with check (
    escopo = 'pessoal'
    and perfil_id = (select auth.uid())
    and institution_id = (select public.current_institution_id())
  );

create policy despesas_do_grupo on public.despesas
  for all to authenticated
  using (
    escopo = 'grupo'
    and institution_id = (select public.current_institution_id())
    and (select public.modulo_liberado('financeiro'))
    and (select public.current_has_permission('financeiro'))
  )
  with check (
    escopo = 'grupo'
    and institution_id = (select public.current_institution_id())
    and (select public.modulo_liberado('financeiro'))
    and (select public.current_has_permission('financeiro'))
  );

create index if not exists despesas_escopo_idx
  on public.despesas (institution_id, escopo, data desc);
