-- EXCLUIR UMA PESSOA DE VEZ: CADASTRO, LOGIN E PLANTÕES (10/12/2026).
--
-- Pedido do dono: "Quero excluir um acesso da equipe, excluir total do site"
-- — "tem que colocar um botão e excluir". Até aqui só saía quem não tinha
-- registro nenhum (excluir_usuario, que deixava o login para trás) ou o
-- cadastro SEM conta que só tinha plantões (excluir_cadastro_com_plantoes).
--
-- excluir_pessoa apaga, numa operação só (ou sai tudo, ou nada):
--   * os plantões da pessoa (a lista vai inteira para a auditoria);
--   * os convites pendentes que ela mandou;
--   * o cadastro (perfis);
--   * o login (auth.users), e com ele o que o próprio Supabase apaga junto:
--     sessões, mensagens dela no chat da equipe e chamados de suporte.
-- O que fica: a auditoria. O registro que a própria pessoa gerou continua lá,
-- só sem a ligação com o cadastro (user_id vazio, como o actor_id já fica
-- pela regra do banco); o registro desta exclusão guarda nome e e-mail.
-- Pacientes do mapa cirúrgico com ela ficam sem anestesista (já era assim).
--
-- O que IMPEDE (aí só desativar): prontuário (avaliações, fichas
-- anestésicas e o resto de perfil_tem_clinico), produção, trocas,
-- atendimentos faturados, consultas como médico e lançamentos do grupo ou
-- pessoais. Apagar esses deixaria prontuário e cobrança sem autor. Também não
-- sai: o próprio usuário, o proprietário e o super administrador. Só
-- proprietário ou administrador da mesma organização exclui, e plantão só
-- sai com quem monta a escala (pode_montar_escala).
--
-- RECUPERAÇÃO (desfaz as funções; o que já foi excluído não volta):
--   drop function if exists public.excluir_pessoa(uuid);
--   drop function if exists public.o_que_sai_com_a_pessoa(uuid);

begin;

-- O que sai, e o que impede, antes do toque. Só números e datas.
create or replace function public.o_que_sai_com_a_pessoa(p_perfil_id uuid)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
as $$
declare
  v_ator public.perfis;
  v_alvo public.perfis;
begin
  select * into v_ator from public.perfis where id = auth.uid() and status = 'ativo';
  select * into v_alvo from public.perfis where id = p_perfil_id;
  if v_ator.id is null or v_alvo.id is null
     or v_ator.institution_id <> v_alvo.institution_id
     or v_ator.role not in ('admin', 'owner') then
    raise exception 'Sem permissão';
  end if;
  return jsonb_build_object(
    'plantoes', (select count(*) from public.plantoes where perfil_id = p_perfil_id),
    'primeiro_plantao', (select min(data) from public.plantoes where perfil_id = p_perfil_id),
    'ultimo_plantao', (select max(data) from public.plantoes where perfil_id = p_perfil_id),
    'pacientes_no_mapa', (select count(*) from public.centro_casos where anestesista_id = p_perfil_id),
    -- O registro de auditoria da própria pessoa não impede: ele fica.
    'prontuario', public.perfil_tem_clinico(p_perfil_id)
      - (select count(*)::integer from public.auditoria where user_id = p_perfil_id)
      + (select count(*)::integer from public.evolucoes_anestesicas where created_by = p_perfil_id or encerrada_por = p_perfil_id)
      + (select count(*)::integer from public.evolucao_registros where created_by = p_perfil_id),
    'outros', public.perfil_tem_escala(p_perfil_id)
      - (select count(*)::integer from public.plantoes where perfil_id = p_perfil_id)
      + (select count(*)::integer from public.agendamentos where medico_id = p_perfil_id)
      + (select count(*)::integer from public.lancamentos_do_grupo where medico_id = p_perfil_id)
      + (select count(*)::integer from public.lancamentos_pessoais where perfil_id = p_perfil_id),
    'mensagens', (select count(*) from public.sala_mensagens where autor_id = p_perfil_id),
    'tem_login', not coalesce(v_alvo.sem_acesso, false),
    'proprio', v_alvo.id = auth.uid(),
    'proprietario', v_alvo.role = 'owner' or coalesce(v_alvo.super_admin, false),
    'monta_escala', public.pode_montar_escala()
  );
end;
$$;

revoke all on function public.o_que_sai_com_a_pessoa(uuid) from public, anon;
grant execute on function public.o_que_sai_com_a_pessoa(uuid) to authenticated;

create or replace function public.excluir_pessoa(p_perfil_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_ator public.perfis;
  v_alvo public.perfis;
  v_sai jsonb;
  v_lista jsonb;
begin
  select * into v_ator from public.perfis where id = auth.uid() and status = 'ativo';
  select * into v_alvo from public.perfis where id = p_perfil_id;
  if v_ator.id is null or v_alvo.id is null
     or v_ator.institution_id <> v_alvo.institution_id
     or v_ator.role not in ('admin', 'owner') then
    raise exception 'Sem permissão';
  end if;
  if v_alvo.id = auth.uid() then
    raise exception 'Você não pode excluir o próprio cadastro.';
  end if;
  if v_alvo.role = 'owner' or coalesce(v_alvo.super_admin, false) then
    raise exception 'O proprietário não pode ser excluído. Transfira a propriedade antes.';
  end if;

  v_sai := public.o_que_sai_com_a_pessoa(p_perfil_id);
  if (v_sai->>'prontuario')::integer > 0 then
    raise exception 'Este cadastro tem % registro(s) no prontuário (avaliações ou fichas) e não pode ser excluído: o prontuário precisa do autor. Use Desativar.', v_sai->>'prontuario';
  end if;
  if (v_sai->>'outros')::integer > 0 then
    raise exception 'Este cadastro tem % registro(s) de produção, trocas, consultas ou faturamento. Apagar deixaria cobrança sem médico: use Desativar.', v_sai->>'outros';
  end if;
  if (v_sai->>'plantoes')::integer > 0 and not public.pode_montar_escala() then
    raise exception 'Só quem monta a escala pode apagar os plantões de alguém.';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', p.id, 'data', p.data, 'inicio', p.hora_inicio, 'fim', p.hora_fim, 'situacao', p.situacao,
           'local_id', p.local_id, 'local_texto', p.local_texto) order by p.data, p.hora_inicio), '[]'::jsonb)
    into v_lista from public.plantoes p where p.perfil_id = p_perfil_id;

  insert into public.auditoria (institution_id, actor_id, entidade, entidade_id, acao, detalhes)
  values (v_ator.institution_id, auth.uid(), 'perfil', p_perfil_id, 'pessoa_excluida',
    jsonb_build_object('nome', v_alvo.nome, 'email', v_alvo.email, 'role', v_alvo.role,
                       'tinha_login', (v_sai->>'tem_login')::boolean, 'plantoes', v_lista,
                       'pacientes_do_mapa_sem_anestesista', (v_sai->>'pacientes_no_mapa')::integer,
                       'mensagens_do_chat', (v_sai->>'mensagens')::integer));

  begin
    -- O registro que ela mesma gerou fica, sem a ligação com o cadastro.
    update public.auditoria set user_id = null where user_id = p_perfil_id;
    delete from public.plantoes where perfil_id = p_perfil_id;
    delete from public.convites where invited_by = p_perfil_id and status = 'pendente';
    delete from public.perfis where id = p_perfil_id;
    delete from auth.users where id = p_perfil_id;
  exception when foreign_key_violation then
    raise exception 'Este cadastro ainda está ligado a outros registros do sistema e não pode ser excluído. Use Desativar. (%)', sqlerrm;
  end;

  return jsonb_build_object('plantoes', (v_sai->>'plantoes')::integer,
                            'pacientes_no_mapa', (v_sai->>'pacientes_no_mapa')::integer,
                            'login', (v_sai->>'tem_login')::boolean);
end;
$$;

revoke all on function public.excluir_pessoa(uuid) from public, anon;
grant execute on function public.excluir_pessoa(uuid) to authenticated;

commit;
