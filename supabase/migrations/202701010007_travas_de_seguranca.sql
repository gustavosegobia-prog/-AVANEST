-- Quatro travas da verificação de segurança de 01/01/2027. Nenhum dado muda.

-- 1. A conta de cada pessoa e a da organização só mudam pelos caminhos certos.
--    O navegador podia escrever QUALQUER coluna de perfis e de instituicoes
--    (a regra só exigia ser responsável ou administrador): dava para trocar o
--    e-mail de aviso de um colega, ou a chave Pix, sem passar pela função que
--    audita. As telas só gravam direto o que está liberado abaixo; o resto já
--    vai por função ou pelo servidor.
revoke insert, update, delete on table public.perfis from anon, authenticated;
grant update (escalista) on table public.perfis to authenticated;
revoke insert, update, delete on table public.instituicoes from anon, authenticated;
grant update (nome, telefone, email, updated_at) on table public.instituicoes to authenticated;

-- 2. Avaliação, paciente, agendamento e documento não se apagam direto.
--    Apagar passa pela rota do sistema, que confere e deixa registro. Nenhuma
--    tela apagava por fora dela.
revoke delete on table public.avaliacoes, public.pacientes, public.agendamentos, public.documentos from anon, authenticated;

-- 3. Convite usado ou vencido não mostra mais o e-mail do convidado a quem tem
--    o link (a correção de 202608210001, que nunca chegou à produção).
create or replace function public.convite_info(p_token text)
returns table (organizacao text, papel text, email text, valido boolean)
language sql security definer set search_path to 'public'
as $function$
  select i.nome, c.role,
         case when c.status = 'pendente' and c.expires_at > now() then c.email end,
         (c.status = 'pendente' and c.expires_at > now())
  from public.convites c join public.instituicoes i on i.id = c.institution_id
  where c.token = p_token;
$function$;

-- 4. Quem ligou o código de verificação só abre anexos depois de digitá-lo. A
--    tranca valia para os dados e não para os arquivos. Quem não ligou o
--    código não percebe diferença.
drop policy if exists exige_duas_etapas on storage.objects;
create policy exige_duas_etapas on storage.objects as restrictive for all to authenticated
  using ((select public.sessao_cumpre_duas_etapas()))
  with check ((select public.sessao_cumpre_duas_etapas()));
