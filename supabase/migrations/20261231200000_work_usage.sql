-- מונה הבקשות החודשי של הצינתוקים (הגנת עלות), נגיש למנהל בלבד
create or replace function public.admin_only_entity(e text) returns boolean language sql immutable as $$
  select e in ('CallSession','PhoneLog','SttState','CoachProfile','IncomingFax',
               'WorkSeeker','WorkJob','WorkPayment','WorkRing','WorkUsage')
$$;
