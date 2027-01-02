-- Volta da 202701010011: reabre a leitura direta das tabelas. Nenhum dado muda.
grant select on table public.plantoes to anon, authenticated;
grant select on table public.instituicoes to anon, authenticated;
drop policy if exists sem_valor_de_plantao on public.auditoria;
