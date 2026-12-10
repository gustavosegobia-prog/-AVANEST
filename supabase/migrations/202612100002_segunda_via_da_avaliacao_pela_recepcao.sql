-- SEGUNDA VIA PELA RECEPÇÃO: SÓ A AVALIAÇÃO PRÉ-ANESTÉSICA (10/12/2026).
--
-- Pedido do dono: "Secretária é só a segunda via da ficha pré-anestésica; o
-- médico, com acesso à ficha pré-anestésica e à ficha anestésica."
--
-- 1. A recepção passa a LER a avaliação pré-anestésica CONCLUÍDA e VIGENTE da
--    própria organização, para imprimir de novo (Avaliação, Termo de
--    consentimento, Orientações). Só ler: criar, editar e excluir continuam
--    só com médico, administrador e dono (regra_de_criacao, regra_de_edicao e
--    regra_de_exclusao não mudam). Rascunho e versão antiga continuam fechados.
--    A tela inicial da recepção não carrega avaliações (app/dashboard/page.tsx,
--    leAvaliacoes): o conteúdo clínico só chega ao navegador dela quando ela
--    abre uma avaliação para imprimir. Cada impressão vai para a auditoria
--    ("segunda_via_avaliacao_impressa").
--
-- 2. A recepção DEIXA de ler e imprimir a ficha anestésica da cirurgia, que
--    ela tinha desde 27/11/2026 (202611270001). A leitura da ficha e das
--    linhas dela volta a ser só do acesso clínico (pode_evolucao), e
--    pode_segunda_via passa a responder "não" (a página de impressão e o
--    registro na auditoria a consultam). Médico, administrador e dono não
--    perdem nada: o acesso deles vem de pode_evolucao.
--
-- RECUPERAÇÃO (desfaz tudo, sem tocar em dado nenhum):
--   drop policy if exists avaliacoes_segunda_via_recepcao on public.avaliacoes;
--   drop function if exists public.pode_segunda_via_da_avaliacao(uuid);
--   alter policy evolucao_le on public.evolucoes_anestesicas
--     using (public.pode_evolucao(institution_id)
--            or (status = 'encerrada' and public.pode_segunda_via(institution_id)));
--   alter policy registro_le on public.evolucao_registros
--     using (public.pode_evolucao(institution_id)
--            or (public.pode_segunda_via(institution_id) and public.ficha_encerrada(evolucao_id)));
--   create or replace function public.pode_segunda_via(p_institution_id uuid)
--   returns boolean language sql stable security definer set search_path to 'public' as $$
--     select p_institution_id is not null
--        and p_institution_id = public.current_institution_id()
--        and public.current_has_permission('recepcao')
--        and public.evolucao_liberada();
--   $$;

begin;

-- 1. A avaliação pré-anestésica concluída, só para ler e imprimir.
create or replace function public.pode_segunda_via_da_avaliacao(p_institution_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  select p_institution_id is not null
     and p_institution_id = public.current_institution_id()
     and public.current_has_permission('recepcao');
$$;

revoke all on function public.pode_segunda_via_da_avaliacao(uuid) from public, anon;
grant execute on function public.pode_segunda_via_da_avaliacao(uuid) to authenticated;

drop policy if exists avaliacoes_segunda_via_recepcao on public.avaliacoes;
create policy avaliacoes_segunda_via_recepcao on public.avaliacoes
  for select to authenticated
  using (
    status = 'concluida'
    and versao_vigente is true
    and institution_id = (select public.current_institution_id())
    and (select public.current_has_permission('recepcao'))
  );

-- 2. A ficha anestésica da cirurgia volta a ser só do acesso clínico.
alter policy evolucao_le on public.evolucoes_anestesicas
  using (public.pode_evolucao(institution_id));

alter policy registro_le on public.evolucao_registros
  using (public.pode_evolucao(institution_id));

create or replace function public.pode_segunda_via(p_institution_id uuid)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $$
  -- Desde 10/12/2026 a recepção não imprime a ficha anestésica: só a
  -- avaliação pré-anestésica (pode_segunda_via_da_avaliacao).
  select false;
$$;

commit;
