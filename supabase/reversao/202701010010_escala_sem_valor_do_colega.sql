-- Volta da 202701010010. Só depois da volta da 0011, e com o site anterior no ar:
-- o site novo lê a escala por escala_visivel.
drop trigger if exists a_valor_do_colega_na_escala on public.plantoes;
drop trigger if exists zz_valor_do_novo_dono on public.plantoes;
drop function if exists public.valor_do_colega_na_escala();
drop function if exists public.valor_do_novo_dono();
drop function if exists public.ultimo_valor_da_pessoa(uuid, uuid, uuid, text, uuid);
drop function if exists public.local_normalizado(text);
drop function if exists public.copiar_plantoes(jsonb);
drop function if exists public.repetir_valor_nos_plantoes(uuid[], numeric);
drop function if exists public.escala_visivel(date, date, uuid[], boolean);
