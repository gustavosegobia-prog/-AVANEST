-- SALVAR ESTUDO (06/12/2026): o cliente marca os estudos das Atualizações
-- científicas que quer guardar e os acha depois em /atualizacoes?salvos=1,
-- em qualquer aparelho. Cada um vê e mexe só nos próprios.

create table if not exists public.estudos_salvos (
  perfil_id uuid not null references public.perfis(id) on delete cascade,
  edicao_id uuid not null references public.atualizacoes_cientificas(id) on delete cascade,
  -- A posição do estudo na edição (0, 1, 2…). A edição não muda depois de publicada.
  posicao smallint not null check (posicao between 0 and 49),
  salvo_em timestamptz not null default now(),
  primary key (perfil_id, edicao_id, posicao)
);

comment on table public.estudos_salvos is
  'Os estudos das Atualizações científicas que cada pessoa salvou para ler depois.';

-- A chave começa por perfil_id; a busca pela edição (apagar em cascata) tem o seu índice.
create index if not exists estudos_salvos_edicao on public.estudos_salvos (edicao_id);

alter table public.estudos_salvos enable row level security;

drop policy if exists "estudos_salvos_le_os_proprios" on public.estudos_salvos;
create policy "estudos_salvos_le_os_proprios" on public.estudos_salvos
  for select to authenticated using (perfil_id = (select auth.uid()));

-- Só salva estudo de edição publicada: a que espera o dono não existe para o cliente.
drop policy if exists "estudos_salvos_salva_os_proprios" on public.estudos_salvos;
create policy "estudos_salvos_salva_os_proprios" on public.estudos_salvos
  for insert to authenticated with check (
    perfil_id = (select auth.uid())
    and exists (
      select 1 from public.atualizacoes_cientificas a
      where a.id = edicao_id and a.status = 'publicada'
    )
  );

drop policy if exists "estudos_salvos_tira_os_proprios" on public.estudos_salvos;
create policy "estudos_salvos_tira_os_proprios" on public.estudos_salvos
  for delete to authenticated using (perfil_id = (select auth.uid()));

revoke all on public.estudos_salvos from anon;
grant select, insert, delete on public.estudos_salvos to authenticated;
