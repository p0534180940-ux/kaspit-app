-- מתגי היכולות החדשות (UserSettings.data->features) נקבעים רק בדף הניהול.
-- משתמש רגיל יכול לעדכן את ההגדרות שלו כרגיל, אבל שינוי במתגים שלו נשאר כמו שהיה.
-- פונקציות השרת (בלי משתמש מחובר) ומנהלים לא מושפעים.
create or replace function public.keep_feature_flags() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.entity <> 'UserSettings' or auth.uid() is null or public.is_admin() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.data := new.data - 'features';
  elsif (new.data -> 'features') is distinct from (old.data -> 'features') then
    if old.data ? 'features' then
      new.data := jsonb_set(new.data, '{features}', old.data -> 'features');
    else
      new.data := new.data - 'features';
    end if;
  end if;
  return new;
end $$;

drop trigger if exists records_keep_features on public.records;
create trigger records_keep_features before insert or update on public.records
  for each row execute function public.keep_feature_flags();
