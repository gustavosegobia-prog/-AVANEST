-- O e-mail das Atualizações científicas entra nas preferências de aviso.
--
-- salvar_preferencias_de_aviso grava só as chaves que conhece e SUBSTITUI o que
-- estava guardado. Sem a chave nova, quem parou de receber o e-mail da edição
-- voltaria a receber ao mexer em qualquer outra preferência.
--
-- Só a lista de chaves muda. Nenhum dado é alterado.
create or replace function public.salvar_preferencias_de_aviso(p_preferencias jsonb)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_limpo jsonb := '{}'::jsonb;
  v_chave text;
begin
  if auth.uid() is null then raise exception 'Sessão inválida'; end if;
  if p_preferencias is null or jsonb_typeof(p_preferencias) <> 'object' then
    raise exception 'Preferências inválidas';
  end if;

  foreach v_chave in array array[
    'escala_publicada','lembrete_plantao','plantao_alterado',
    'plantao_cancelado','plantao_trocado','email_atualizacao','som','vibracao'
  ] loop
    if jsonb_typeof(p_preferencias -> v_chave) = 'boolean' then
      v_limpo := v_limpo || jsonb_build_object(v_chave, p_preferencias -> v_chave);
    end if;
  end loop;

  update public.perfis set preferencias_aviso = v_limpo, updated_at = now()
   where id = auth.uid();

  return v_limpo;
end;
$function$;
