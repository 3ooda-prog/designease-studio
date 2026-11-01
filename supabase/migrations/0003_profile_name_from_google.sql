alter table public.profiles add column avatar_url text;
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as
$$ begin
  insert into profiles (id, full_name, avatar_url)
  values (new.id, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'), new.raw_user_meta_data->>'avatar_url');
  return new;
end $$;
revoke execute on function private.handle_new_user() from public, anon, authenticated;
