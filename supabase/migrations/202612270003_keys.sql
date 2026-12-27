begin;
alter table public.agents add column if not exists key_cipher text;
alter table public.agents drop constraint if exists agents_provider_check, add constraint agents_provider_check check (provider in ('Gemini','Groq','Grok'));
do $$ declare src text; begin
select pg_get_functiondef('public.blackbox_save(bigint,jsonb,jsonb,jsonb)'::regprocedure) into src;
if position('key_cipher' in src)=0 then
src:=replace(src,'skills,provider,available,created','skills,provider,available,created,key_cipher');
src:=replace(src,'available=excluded.available','available=excluded.available,key_cipher=excluded.key_cipher');
if position('key_cipher=excluded.key_cipher' in src)=0 then raise exception 'unexpected function'; end if;
execute src;
end if;
end $$;
commit;
