-- REVISÃO DE SEGURANÇA, FASE 1 DO PROMPT MESTRE (12/12/2026).
--
-- Duas brechas pequenas achadas na revisão das regras de acesso
-- (AVANEST_EVOLUCAO.md, "Revisão de segurança"):
--
-- 1. AUDITORIA COM AUTOR FORJADO. A regra de gravação aceitava um registro
--    com `user_id` da própria pessoa e `actor_id` livre: alguém logado podia
--    gravar que um colega fez algo. Agora quem grava é sempre quem fez
--    (actor_id = a própria pessoa) e o user_id, quando vem, também é dela.
--    Tudo o que o app e as funções do banco gravam já segue isso (conferido:
--    0 de 5.371 registros dos últimos 30 dias fogem da regra).
--
-- 2. ficha_encerrada(id) respondia, para qualquer pessoa logada, se uma ficha
--    de QUALQUER organização estava encerrada. A regra que a usa (segunda via
--    pela recepção) já confere a organização; a função agora confere também,
--    e a chamada direta não diz nada de fora da própria organização.

drop policy if exists regra_de_criacao on public.auditoria;
create policy regra_de_criacao on public.auditoria
  for insert to authenticated
  with check (
    institution_id = (select public.current_institution_id())
    and actor_id = (select auth.uid())
    and (user_id is null or user_id = (select auth.uid()))
  );

create or replace function public.ficha_encerrada(p_evolucao_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.evolucoes_anestesicas e
                  where e.id = p_evolucao_id and e.status = 'encerrada'
                    and e.institution_id = public.current_institution_id());
$$;
revoke all on function public.ficha_encerrada(uuid) from public, anon;
grant execute on function public.ficha_encerrada(uuid) to authenticated;
