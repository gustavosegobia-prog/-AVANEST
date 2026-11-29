-- Cada impressão da ficha anestésica na auditoria (29/11/2026).
--
-- O dono do AVANEST quis saber se a assinante nova imprimiu a ficha, e o
-- sistema não sabia dizer: só a segunda via pela recepção era registrada.
-- Agora a página de impressão registra toda vez que abre — quem imprimiu,
-- qual ficha e quando, sem nada do conteúdo (só a situação e a versão da
-- ficha), como a Política de Privacidade promete: uso com contagens e datas.
--
--   médico, administrador, proprietário (pode_evolucao) → ficha_impressa
--   recepção, só a ficha encerrada (pode_segunda_via)   → segunda_via_impressa
--   ninguém mais registra nada.
--
-- Validado no banco real antes de aplicar, numa transação desfeita: o médico
-- registrou a impressão da encerrada e da aberta; a recepção, só a segunda
-- via da encerrada; o anônimo nem executa (42501).

create or replace function public.registrar_impressao_da_ficha(p_evolucao_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ficha public.evolucoes_anestesicas;
  v_acao text;
begin
  select * into v_ficha from public.evolucoes_anestesicas where id = p_evolucao_id;
  if v_ficha.id is null then
    return;
  end if;
  if public.pode_evolucao(v_ficha.institution_id) then
    v_acao := 'ficha_impressa';
  elsif v_ficha.status = 'encerrada' and public.pode_segunda_via(v_ficha.institution_id) then
    v_acao := 'segunda_via_impressa';
  else
    return;
  end if;
  insert into public.auditoria(institution_id, actor_id, user_id, entidade, entidade_id, acao, detalhes)
  values (v_ficha.institution_id, auth.uid(), auth.uid(), 'evolucao_anestesica', v_ficha.id, v_acao,
    jsonb_build_object('status', v_ficha.status, 'versao', v_ficha.versao));
end;
$$;

revoke all on function public.registrar_impressao_da_ficha(uuid) from public, anon;
grant execute on function public.registrar_impressao_da_ficha(uuid) to authenticated;
