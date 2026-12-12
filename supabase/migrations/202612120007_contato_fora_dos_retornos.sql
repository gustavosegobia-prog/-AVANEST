-- E-MAIL E CELULAR FORA DO RETORNO DAS FUNÇÕES DE ADMINISTRAÇÃO (12/12/2026).
--
-- Achado da revisão automática do PR #246, depois da 202612120006: o SELECT de
-- email e celular saiu da sessão, mas duas funções security definer que quem
-- administra chama devolvem a LINHA INTEIRA do colega (returns perfis) — e a
-- linha leva o e-mail e o celular. A tela não usa o retorno (só o erro), mas
-- quem chamasse a função direto leria os dois.
--
-- Correção: quando a linha devolvida não é a de quem chama, email e celular
-- voltam nulos. O tipo de retorno fica o mesmo (create or replace basta) e o
-- resto do corpo não muda.

create or replace function public.admin_atualizar_perfil(p_perfil_id uuid, p_role text, p_status text, p_nome text, p_crm text default null::text, p_rqe text default null::text, p_permissoes text[] default null::text[], p_atuacao_medica boolean default null::boolean, p_manter_legado boolean default true)
 returns perfis
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_actor public.perfis;
  v_target public.perfis;
  v_antes public.perfis;
  v_editaveis constant text[] := array['recepcao', 'medico', 'financeiro'];
  v_areas text[];
  v_legado text[];
  v_permissoes text[];
  v_outros_donos integer;
begin
  select * into v_actor from public.perfis where id = auth.uid() and status = 'ativo';
  select * into v_target from public.perfis where id = p_perfil_id;

  if v_actor.id is null or v_target.id is null
     or v_actor.institution_id <> v_target.institution_id
     or v_actor.role not in ('admin', 'owner') then
    raise exception 'Sem permissão';
  end if;

  if p_role not in ('recepcao', 'medico', 'financeiro', 'admin', 'owner', 'centro')
     or p_status not in ('ativo', 'inativo') then
    raise exception 'Perfil ou status inválido';
  end if;

  if coalesce(trim(p_nome), '') = '' then
    raise exception 'O nome não pode ficar vazio.';
  end if;

  if (v_target.role = 'owner' or p_role = 'owner') and v_actor.role <> 'owner' then
    raise exception 'Somente o proprietário pode alterar proprietário';
  end if;

  if p_perfil_id = auth.uid() and p_status <> 'ativo' then
    raise exception 'Você não pode desativar o próprio acesso';
  end if;

  if v_target.role = 'owner' and v_target.status = 'ativo'
     and (p_role <> 'owner' or p_status <> 'ativo') then
    select count(*) into v_outros_donos
      from public.perfis
     where institution_id = v_target.institution_id
       and role = 'owner' and status = 'ativo' and id <> v_target.id;
    if v_outros_donos = 0 then
      raise exception 'A organização ficaria sem proprietário ativo. Torne outra pessoa proprietária antes de mudar esta.';
    end if;
  end if;

  if v_target.sem_acesso and p_role <> 'medico' then
    raise exception 'Este profissional não tem conta de acesso. A função dele continua sendo a da área médica; para dar outra função, ele precisa de uma conta.';
  end if;

  v_areas := array(
    select distinct x from unnest(coalesce(p_permissoes, v_target.permissoes, '{}')) as x
     where x = any(v_editaveis) and x <> p_role
     order by 1);
  v_legado := case when p_manter_legado then array(
    select distinct x from unnest(coalesce(v_target.permissoes, '{}')) as x
     where x <> all(v_editaveis)
     order by 1) else '{}' end;
  v_permissoes := v_areas || v_legado;

  v_antes := v_target;

  perform set_config('avanest.admin_perfil', 'sim', true);
  update public.perfis
     set role = p_role,
         status = p_status,
         nome = trim(p_nome),
         crm = nullif(trim(coalesce(p_crm, '')), ''),
         rqe = nullif(trim(coalesce(p_rqe, '')), ''),
         permissoes = v_permissoes,
         atuacao_medica = coalesce(p_atuacao_medica, atuacao_medica),
         updated_at = now()
   where id = p_perfil_id
  returning * into v_target;
  perform set_config('avanest.admin_perfil', '', true);

  insert into public.auditoria (
    institution_id, actor_id, entidade, entidade_id, acao, detalhes, dados_anteriores, dados_novos
  ) values (
    v_actor.institution_id, auth.uid(), 'perfil', v_target.id, 'perfil_atualizado',
    jsonb_build_object('nome', v_target.nome, 'role', p_role, 'status', p_status, 'permissoes', v_permissoes),
    jsonb_build_object('nome', v_antes.nome, 'role', v_antes.role, 'status', v_antes.status,
      'permissoes', v_antes.permissoes, 'crm', v_antes.crm, 'rqe', v_antes.rqe,
      'atuacao_medica', v_antes.atuacao_medica),
    jsonb_build_object('nome', v_target.nome, 'role', v_target.role, 'status', v_target.status,
      'permissoes', v_target.permissoes, 'crm', v_target.crm, 'rqe', v_target.rqe,
      'atuacao_medica', v_target.atuacao_medica)
  );

  -- O e-mail e o celular são só da própria pessoa (202612120006).
  if v_target.id is distinct from auth.uid() then
    v_target.email := null;
    v_target.celular := null;
  end if;
  return v_target;
end;
$function$;

create or replace function public.definir_na_escala(p_perfil_id uuid, p_na_escala boolean)
 returns perfis
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
declare
  v_ator public.perfis; v_alvo public.perfis; v_resultado public.perfis;
begin
  select * into v_ator from public.perfis where id = auth.uid() and status = 'ativo';
  select * into v_alvo from public.perfis where id = p_perfil_id;

  if v_ator.id is null or v_alvo.id is null
     or v_ator.institution_id <> v_alvo.institution_id
     or v_ator.role not in ('admin','owner') then
    raise exception 'Sem permissão';
  end if;

  if p_na_escala and v_alvo.role in ('recepcao','financeiro','centro') then
    raise exception 'Recepção, financeiro e centro cirúrgico não entram na escala';
  end if;

  update public.perfis
     set na_escala = p_na_escala, updated_at = now()
   where id = p_perfil_id
  returning * into v_resultado;

  insert into public.auditoria (institution_id, actor_id, entidade, entidade_id, acao, detalhes)
  values (v_ator.institution_id, auth.uid(), 'perfil', p_perfil_id,
          case when p_na_escala then 'entrou_na_escala' else 'saiu_da_escala' end,
          jsonb_build_object('nome', v_alvo.nome));

  -- O e-mail e o celular são só da própria pessoa (202612120006).
  if v_resultado.id is distinct from auth.uid() then
    v_resultado.email := null;
    v_resultado.celular := null;
  end if;
  return v_resultado;
end;
$function$;
