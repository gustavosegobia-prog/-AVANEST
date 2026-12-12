-- DATA MANUAL E CONTRATUAL SÓ MUDAM À MÃO (12/12/2026).
--
-- Correção de 202612120001 apontada na revisão do PR #241: uma regra marcada
-- como contratual gravava com fonte 'contratual', e a condição antiga só
-- protegia contra a fonte 'regra'. Se a pessoa digitasse uma data em outra aba
-- entre a revisão e o "Confirmar", o lote passava por cima dela.
--
-- Agora o lote só troca uma data que já existe quando ela veio de regra, ou
-- quando a data nova é digitada pela pessoa (fonte 'manual'). Data manual ou
-- contratual nunca é trocada por uma data calculada, contratual ou não.

create or replace function public.definir_vencimentos(p_itens jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_eu uuid := auth.uid();
  v_inst uuid := public.current_institution_id();
  v_item jsonb;
  v_origem text; v_id uuid; v_venc date; v_fonte text;
  v_n integer;
  v_alterados integer := 0; v_preservados integer := 0; v_ignorados integer := 0;
  v_existe boolean;
begin
  if v_eu is null or v_inst is null then raise exception 'Entre no sistema.'; end if;
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' then raise exception 'Lista de vencimentos inválida.'; end if;
  if jsonb_array_length(p_itens) > 2000 then raise exception 'No máximo 2000 vencimentos por vez.'; end if;

  for v_item in select value from jsonb_array_elements(p_itens) loop
    v_origem := v_item->>'origem';
    v_fonte := v_item->>'fonte';
    begin
      v_id := (v_item->>'id')::uuid;
      v_venc := nullif(v_item->>'vencimento', '')::date;
    exception when others then
      raise exception 'Vencimento inválido na lista.';
    end;
    if v_origem is null or v_origem not in ('plantao', 'producao', 'lancamento') then
      raise exception 'Origem inválida na lista.';
    end if;
    if v_fonte is null or v_fonte not in ('manual', 'regra', 'contratual') then
      raise exception 'Tipo de vencimento inválido na lista.';
    end if;
    if v_venc is null and v_fonte <> 'manual' then
      raise exception 'Só se apaga um vencimento à mão.';
    end if;
    if v_venc is not null and (v_venc < date '2000-01-01' or v_venc > date '2100-12-31') then
      raise exception 'Vencimento fora do intervalo aceito.';
    end if;

    if v_origem = 'plantao' then
      update public.plantoes
         set vencimento = v_venc,
             vencimento_origem = case when v_venc is null then null else v_fonte end,
             updated_at = now()
       where id = v_id and perfil_id = v_eu and institution_id = v_inst and natureza = 'plantao'
         and (v_fonte = 'manual' or vencimento is null or vencimento_origem = 'regra');
      get diagnostics v_n = row_count;
      if v_n = 0 then
        select exists (select 1 from public.plantoes
                        where id = v_id and perfil_id = v_eu and institution_id = v_inst and natureza = 'plantao')
          into v_existe;
      end if;
    elsif v_origem = 'producao' then
      update public.producao_do_dia
         set vencimento = v_venc,
             vencimento_origem = case when v_venc is null then null else v_fonte end
       where id = v_id and perfil_id = v_eu and institution_id = v_inst
         and (v_fonte = 'manual' or vencimento is null or vencimento_origem = 'regra');
      get diagnostics v_n = row_count;
      if v_n = 0 then
        select exists (select 1 from public.producao_do_dia
                        where id = v_id and perfil_id = v_eu and institution_id = v_inst)
          into v_existe;
      end if;
    else
      update public.lancamentos_pessoais
         set vencimento = v_venc,
             vencimento_origem = case when v_venc is null then null else v_fonte end
       where id = v_id and perfil_id = v_eu and institution_id = v_inst
         and (v_fonte = 'manual' or vencimento is null or vencimento_origem = 'regra');
      get diagnostics v_n = row_count;
      if v_n = 0 then
        select exists (select 1 from public.lancamentos_pessoais
                        where id = v_id and perfil_id = v_eu and institution_id = v_inst)
          into v_existe;
      end if;
    end if;

    if v_n > 0 then v_alterados := v_alterados + 1;
    elsif v_existe then v_preservados := v_preservados + 1;
    else v_ignorados := v_ignorados + 1;
    end if;
  end loop;

  if v_alterados > 0 then
    insert into public.auditoria (institution_id, actor_id, user_id, tabela, entidade, acao, detalhes)
    values (v_inst, v_eu, v_eu, 'vencimentos', 'vencimentos', 'vencimentos_definidos',
            jsonb_build_object('alterados', v_alterados, 'preservados', v_preservados, 'ignorados', v_ignorados,
                               'itens', p_itens));
  end if;

  return jsonb_build_object('alterados', v_alterados, 'preservados', v_preservados, 'ignorados', v_ignorados);
end; $$;

revoke all on function public.definir_vencimentos(jsonb) from public, anon;
grant execute on function public.definir_vencimentos(jsonb) to authenticated;
