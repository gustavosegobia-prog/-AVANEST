-- O que o grupo já recebeu não muda mais de valor pela mão do médico.
--
-- A tela deixava o médico mudar o valor de uma anestesia que o grupo já tinha
-- recebido, ou apagá-la, e o repasse era calculado pelo valor novo, sem
-- registro (verificação de 01/01/2027). Agora o banco recusa, com a
-- explicação. O financeiro do grupo continua corrigindo pelas funções dele
-- (avanest.envio = 'sim'). Nome do paciente e procedimento seguem livres: não
-- mexem no dinheiro. Nenhum caso existe hoje; nenhum dado muda.
create or replace function public.recebido_pelo_grupo_nao_muda()
returns trigger
language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_campos constant text[] := array['valor', 'convenio', 'data', 'local_id', 'perfil_id', 'institution_id'];
  c text;
begin
  if auth.uid() is null or coalesce(current_setting('avanest.envio', true), '') = 'sim' then
    return case when tg_op = 'DELETE' then old else new end;
  end if;
  if tg_op = 'DELETE' then
    if old.grupo_recebido_em is not null or old.repassado_em is not null
       or (old.envio_status = 'aprovado' and exists (
             select 1 from public.instituicoes i where i.id = old.institution_id and i.tipo = 'grupo')) then
      raise exception 'O grupo já aprovou ou recebeu este item. Peça ao financeiro para devolver antes de apagar.';
    end if;
    return old;
  end if;
  if old.grupo_recebido_em is not null or old.repassado_em is not null then
    foreach c in array v_campos loop
      if (to_jsonb(new) -> c) is distinct from (to_jsonb(old) -> c) then
        raise exception 'O grupo já recebeu este item: valor, convênio, data e local não mudam mais. Peça ao financeiro para devolver.';
      end if;
    end loop;
  end if;
  return new;
end;
$function$;
revoke all on function public.recebido_pelo_grupo_nao_muda() from public, anon, authenticated;

drop trigger if exists recebido_pelo_grupo_nao_muda on public.producao_do_dia;
create trigger recebido_pelo_grupo_nao_muda before update or delete on public.producao_do_dia
  for each row execute function public.recebido_pelo_grupo_nao_muda();
drop trigger if exists recebido_pelo_grupo_nao_muda on public.lancamentos_pessoais;
create trigger recebido_pelo_grupo_nao_muda before update or delete on public.lancamentos_pessoais
  for each row execute function public.recebido_pelo_grupo_nao_muda();
