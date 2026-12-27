begin;
create table public.school (
  id text primary key,
  name text not null,
  revision bigint not null default 0
);
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  school_id text not null references public.school(id),
  display_name text not null,
  unique (school_id,display_name),
  unique (school_id,id)
);
create table public.agents (
  id text primary key,
  school_id text not null references public.school(id),
  owner_id uuid not null,
  name text not null,
  instructions text not null,
  skills text[] not null check(cardinality(skills) between 1 and 6),
  provider text not null check(provider in ('Gemini','Groq')),
  available boolean not null default true,
  created timestamptz not null default now(),
  foreign key (school_id,owner_id) references public.profiles(school_id,id)
);
create unique index agents_unique_name on public.agents(school_id,lower(name));
create index agents_by_owner on public.agents(school_id,owner_id);
create table public.tasks (
  id text primary key,
  school_id text not null references public.school(id),
  created timestamptz not null,
  title text not null,
  status text not null,
  details jsonb not null
);
create table public.activity (
  id text primary key,
  school_id text not null references public.school(id),
  created timestamptz not null,
  message text not null,
  task text references public.tasks(id)
);
create index tasks_recent on public.tasks(school_id,created desc);
create index activity_recent on public.activity(school_id,created desc);
alter table public.school enable row level security;
alter table public.profiles enable row level security;
alter table public.agents enable row level security;
alter table public.tasks enable row level security;
alter table public.activity enable row level security;
revoke all on public.school,public.profiles,public.agents,public.tasks,public.activity from public,anon,authenticated;
grant select, insert, update on public.school,public.profiles,public.agents,public.tasks,public.activity to service_role;
insert into public.school(id,name) values ('blackbox','Blackbox');
commit;
