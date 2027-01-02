-- A trava: dinheiro de plantão, e dados da assinatura, deixam de ser legíveis
-- direto nas tabelas (01/01/2027, decisão do dono). É a SEGUNDA de duas
-- migrações: só se aplica com o site que usa escala_visivel já no ar.
-- Nenhum dado é alterado. A volta está em supabase/reversao.

-- 1. PLANTÕES. Valor, pagamento, nota, vencimento e a situação (que diz se foi
--    faturado ou pago) só saem por escala_visivel, que esconde os dos colegas.
--    Vale para qualquer papel, inclusive quem monta a escala. Lançar, mudar e
--    apagar continuam como eram.
revoke select on table public.plantoes from public, anon, authenticated;
grant select (id, institution_id, perfil_id, local_id, modelo_id, data, hora_inicio, hora_fim, horas,
              aberto_para_troca, observacoes, created_by, created_at, updated_at, privado, local_texto,
              confirmado_em, confirmado_por, natureza)
  on table public.plantoes to authenticated;

-- 2. ORGANIZAÇÃO. Preço contratado, e os códigos da assinatura no meio de
--    pagamento, são lidos só pelo servidor. O Pix já saía por função própria.
revoke select on table public.instituicoes from public, anon, authenticated;
grant select (id, nome, cnpj, telefone, email, status, created_at, updated_at, tipo, plano, plano_codigo,
              assinatura_ate, max_profissionais, termos_aceitos_em, termos_aceitos_por, termos_versao,
              logo_url, cancelada_em, modulos, whatsapp_automatico)
  on table public.instituicoes to authenticated;

-- 3. AUDITORIA. Um acerto antigo anotou o valor de plantões de cada pessoa no
--    histórico, que o administrador lê. O registro continua guardado; só deixa
--    de ser mostrado.
drop policy if exists sem_valor_de_plantao on public.auditoria;
create policy sem_valor_de_plantao on public.auditoria as restrictive for select to authenticated
  using (not (coalesce(entidade, '') = 'plantao' and coalesce(detalhes, '{}'::jsonb) ? 'valor'));
