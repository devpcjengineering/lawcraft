-- รายชื่อทนายความที่ใช้ระบบ (แสดงบนหน้าแรกของเว็บ): เจ้าของบัญชีกดยินยอมเอง → ผู้ดูแลอนุมัติ → จึงแสดงต่อสาธารณะ ; ถอนชื่อเองได้ทุกเมื่อ (ลบแถว)
-- ไม่ดึงข้อมูลจากคดีหรือสมุดรายชื่อของผู้ใช้ และเปิดเผยเฉพาะชื่อกับเลขใบอนุญาต
--
--   การกระทำ                                   anon   เจ้าของแถว   ผู้ใช้อื่น   admin
--   list_lawyers() (ชื่อ+เลข ที่อนุมัติแล้ว)       ได้    ได้          ได้        ได้
--   SELECT ตาราง                               —      แถวตนเอง     —          ทุกแถว
--   INSERT / แก้ชื่อหรือเลข                      —      แถวตนเอง (กลับเป็นรออนุมัติ)  —   เฉพาะแถวตนเอง
--   เปลี่ยน status                              —      —            —          ได้
--   DELETE                                     —      แถวตนเอง     —          ได้
-- รันซ้ำได้

create table if not exists public.lawyer_profiles (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 4 and 120),
  license text not null check (char_length(btrim(license)) between 2 and 30 and license ~ '[0-9๐-๙]'),
  consent boolean not null check (consent = true),
  consent_at timestamptz not null default now(),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  owner_email text default (auth.jwt() ->> 'email'),
  updated_at timestamptz not null default now()
);
create index if not exists lawyer_profiles_status_idx on public.lawyer_profiles (status);

-- ผู้ใช้อนุมัติตัวเองไม่ได้ และแก้ชื่อ/เลขหลังอนุมัติแล้วต้องรออนุมัติใหม่ ; ผู้ดูแลเปลี่ยนได้เฉพาะสถานะของคนอื่น (แก้ข้อมูลที่เจ้าของยินยอมไว้ไม่ได้)
create or replace function public.lawyer_profiles_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  adm boolean;
begin
  if me is null then return new; end if; -- SQL editor
  adm := public.is_admin();
  new.updated_at := now();
  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.consent_at := now();
    new.owner_email := auth.jwt() ->> 'email';
    return new;
  end if;
  new.user_id := old.user_id;
  new.owner_email := old.owner_email;
  if old.user_id <> me then
    new.name := old.name; new.license := old.license; new.consent := old.consent; new.consent_at := old.consent_at;
    return new;
  end if;
  if new.name is distinct from old.name or new.license is distinct from old.license then
    new.status := 'pending';
    new.consent_at := now();
  elsif not adm then
    new.status := case when old.status = 'rejected' then 'pending' else old.status end;
    new.consent_at := old.consent_at;
  end if;
  return new;
end;
$$;
drop trigger if exists lawyer_profiles_guard on public.lawyer_profiles;
create trigger lawyer_profiles_guard before insert or update on public.lawyer_profiles for each row execute function public.lawyer_profiles_guard();

alter table public.lawyer_profiles enable row level security;
drop policy if exists lawyer_profiles_select on public.lawyer_profiles;
drop policy if exists lawyer_profiles_insert on public.lawyer_profiles;
drop policy if exists lawyer_profiles_update on public.lawyer_profiles;
drop policy if exists lawyer_profiles_delete on public.lawyer_profiles;
create policy lawyer_profiles_select on public.lawyer_profiles for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());
create policy lawyer_profiles_insert on public.lawyer_profiles for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy lawyer_profiles_update on public.lawyer_profiles for update to authenticated
  using (user_id = (select auth.uid()) or public.is_admin())
  with check (user_id = (select auth.uid()) or public.is_admin());
create policy lawyer_profiles_delete on public.lawyer_profiles for delete to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

revoke all on public.lawyer_profiles from anon, public;
grant select, insert, update, delete on public.lawyer_profiles to authenticated;

-- ทางเดียวที่สาธารณะอ่านได้: ชื่อกับเลขใบอนุญาตของรายการที่อนุมัติแล้ว (ไม่มีอีเมลและ user_id)
create or replace function public.list_lawyers()
returns table (name text, license text)
language sql
stable
security definer
set search_path = ''
as $$
  select btrim(p.name), btrim(p.license)
  from public.lawyer_profiles p
  where p.status = 'approved' and p.consent
  order by p.name
  limit 1000;
$$;
revoke all on function public.list_lawyers() from public;
grant execute on function public.list_lawyers() to anon, authenticated;

notify pgrst, 'reload schema';
