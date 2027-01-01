-- Só quem faz plantão assume um plantão.
--
-- aceitar_troca não conferia o papel de quem aceitava. A oferta "ao grupo"
-- chegava também à recepção e ao financeiro, com o botão "Assumir", e a
-- recepcionista virava a dona de um plantão de anestesia (verificação de
-- 01/01/2027).
--
-- É a função de hoje com uma conferência a mais. A marca "fora da escala" NÃO
-- impede: há médico com ela que recebe plantão. Nenhum dado muda.
create or replace function public.aceitar_troca(p_troca_id uuid)
returns void
language plpgsql security definer set search_path to 'public'
as $function$
declare v_troca public.trocas_plantao%rowtype; v_plantao public.plantoes%rowtype; v_antigo uuid;
begin
  if not exists (
    select 1 from public.perfis p
     where p.id = auth.uid() and p.status = 'ativo'
       and (p.role in ('owner', 'admin', 'medico') or p.atuacao_medica is true)
  ) then
    raise exception 'Só quem faz plantão pode assumir um plantão';
  end if;

  select * into v_troca from public.trocas_plantao
   where id = p_troca_id and institution_id = public.current_institution_id()
   for update;
  if not found then raise exception 'Troca não encontrada'; end if;

  if v_troca.status <> 'pendente' then raise exception 'Esta troca já foi respondida'; end if;
  if v_troca.solicitante_id = auth.uid() then
    raise exception 'Você não pode aceitar a própria troca';
  end if;
  if v_troca.destinatario_id is not null and v_troca.destinatario_id <> auth.uid() then
    raise exception 'Esta troca foi oferecida a outro profissional';
  end if;

  select * into v_plantao from public.plantoes where id = v_troca.plantao_id;
  if not found then raise exception 'O plantão desta troca não existe mais'; end if;

  if exists (
    select 1 from public.plantoes p
     where p.perfil_id = auth.uid()
       and p.data = v_plantao.data
       and p.hora_inicio = v_plantao.hora_inicio
       and p.situacao <> 'cancelado'
  ) then
    raise exception 'Você já tem um plantão nesse dia e horário';
  end if;

  v_antigo := v_plantao.perfil_id;

  update public.plantoes
     set perfil_id = auth.uid(), aberto_para_troca = false, updated_at = now()
   where id = v_troca.plantao_id;

  update public.trocas_plantao
     set status = 'aceita', respondido_por = auth.uid(), respondido_em = now()
   where id = p_troca_id;

  update public.trocas_plantao
     set status = 'cancelada', respondido_em = now()
   where plantao_id = v_troca.plantao_id and status = 'pendente' and id <> p_troca_id;

  insert into public.auditoria (institution_id, actor_id, entidade, entidade_id, acao, detalhes)
  values (v_troca.institution_id, auth.uid(), 'plantao', v_troca.plantao_id, 'troca_aceita',
          jsonb_build_object('de', v_antigo, 'para', auth.uid(), 'troca', p_troca_id));
end;
$function$;
