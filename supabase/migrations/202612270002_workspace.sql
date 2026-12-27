begin;
create function public.blackbox_read() returns jsonb
language sql stable security invoker set search_path = '' as $$
select jsonb_build_object(
 'revision', s.revision,
 'profiles', coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'display_name',p.display_name) order by p.display_name) from public.profiles p where p.school_id=s.id),'[]'::jsonb),
 'agents', coalesce((select jsonb_agg(to_jsonb(a)-'school_id' order by a.created desc) from public.agents a where a.school_id=s.id),'[]'::jsonb),
 'tasks', coalesce((select jsonb_agg((to_jsonb(t)-'school_id'-'details') || t.details order by t.created desc) from public.tasks t where t.school_id=s.id),'[]'::jsonb),
 'events', coalesce((select jsonb_agg(to_jsonb(e)-'school_id' order by e.created desc) from public.activity e where e.school_id=s.id),'[]'::jsonb)
) from public.school s where s.id='blackbox';
$$;
create function public.blackbox_save(expected bigint, agents_delta jsonb, tasks_delta jsonb, events_delta jsonb)
returns bigint language plpgsql security invoker set search_path = '' as $$
declare new_revision bigint;
begin
 update public.school set revision=revision+1
 where id='blackbox' and revision=expected returning revision into new_revision;
 if not found then
   raise sqlstate 'PT409' using message='Workspace changed';
 end if;

 insert into public.agents as current_agent (id,school_id,owner_id,name,instructions,skills,provider,available,created)
 select id,'blackbox',owner_id,name,instructions,skills,provider,available,created
 from jsonb_populate_recordset(null::public.agents,agents_delta)
 on conflict (id) do update set name=excluded.name, instructions=excluded.instructions,
 skills=excluded.skills,provider=excluded.provider,available=excluded.available
 where current_agent.school_id='blackbox' and current_agent.owner_id=excluded.owner_id;

 insert into public.tasks as current_task(id,school_id,created,title,status,details)
 select entry->>'id','blackbox',(entry->>'created')::timestamptz,entry->>'title',entry->>'status',
 entry-'id'-'created'-'title'-'status'-'matches' from jsonb_array_elements(tasks_delta) entry
 on conflict(id) do update set status=excluded.status,details=excluded.details
 where current_task.school_id='blackbox';

 insert into public.activity(id,school_id,created,message,task)
 select id,'blackbox',created,message,task from jsonb_populate_recordset(null::public.activity,events_delta);
 return new_revision;
end;
$$;
revoke execute on function public.blackbox_read(), public.blackbox_save(bigint,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.blackbox_read(), public.blackbox_save(bigint,jsonb,jsonb,jsonb) to service_role;
commit;
