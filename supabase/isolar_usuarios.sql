-- Isola os dados por usuário. Rodar uma vez no SQL Editor do Supabase.
-- ANTES DE RODAR: troque SEU_EMAIL_AQUI pelo e-mail do dono dos dados atuais.

begin;

alter table cash_categories    add column if not exists user_id uuid references auth.users default auth.uid();
alter table cash_expenses      add column if not exists user_id uuid references auth.users default auth.uid();
alter table cash_monthly_plans add column if not exists user_id uuid references auth.users default auth.uid();

-- Registros existentes passam a pertencer ao dono
do $$
declare
  dono uuid;
begin
  select id into dono from auth.users where lower(email) = lower('SEU_EMAIL_AQUI');
  if dono is null then
    raise exception 'E-mail não encontrado em auth.users. Nada foi alterado.';
  end if;

  update cash_categories    set user_id = dono where user_id is null;
  update cash_expenses      set user_id = dono where user_id is null;
  update cash_monthly_plans set user_id = dono where user_id is null;
end $$;

alter table cash_categories    alter column user_id set not null;
alter table cash_expenses      alter column user_id set not null;
alter table cash_monthly_plans alter column user_id set not null;

-- Remove TODAS as policies antigas: uma única policy aberta que sobre mantém o vazamento
do $$
declare
  p record;
begin
  for p in
    select tablename, policyname from pg_policies
    where schemaname = 'public'
      and tablename in ('cash_categories', 'cash_expenses', 'cash_monthly_plans')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

alter table cash_categories    enable row level security;
alter table cash_expenses      enable row level security;
alter table cash_monthly_plans enable row level security;

create policy "dono" on cash_categories for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create policy "dono" on cash_expenses for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and (category_id is null or exists (
      select 1 from cash_categories c
      where c.id = cash_expenses.category_id and c.user_id = auth.uid()
    ))
  );

create policy "dono" on cash_monthly_plans for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from cash_categories c
      where c.id = cash_monthly_plans.category_id and c.user_id = auth.uid()
    )
  );

create index if not exists cash_expenses_user_date_idx on cash_expenses (user_id, expense_date desc);

commit;

-- Conferência: deve listar apenas 3 linhas, todas com a policy "dono"
select tablename, policyname, qual
from pg_policies
where tablename like 'cash\_%'
order by tablename;
