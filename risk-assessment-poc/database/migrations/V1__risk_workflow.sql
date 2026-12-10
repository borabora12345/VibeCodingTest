create table app_user (
    username text primary key,
    display_name text not null,
    market text not null,
    role text not null
);

create index app_user_group on app_user (market, role, username);

create table product (
    id uuid primary key,
    market text not null,
    parent_id uuid references product(id),
    requester text not null references app_user(username),
    status text not null default 'DRAFT' check (status in (
        'DRAFT', 'MANAGER_REVIEW', 'DECLINED', 'SCOPING', 'ASSESSMENTS', 'READY_FOR_LAUNCH', 'LAUNCHED'
    )),
    revision integer not null default 0,
    details jsonb not null default '{}',
    scope_answers jsonb not null default '{}',
    inherited jsonb not null default '{}',
    matched_rules jsonb not null default '[]',
    intake_revision integer,
    updated_at timestamptz not null default now()
);

create index product_market_queue on product (market, updated_at desc);
create index product_parent on product (parent_id);

create table assessment (
    id uuid primary key,
    product_id uuid not null references product(id),
    type_id text not null,
    template_version integer not null,
    status text not null check (status in ('REQUESTER', 'OWNERS', 'MANAGER', 'APPROVED')),
    answers jsonb not null,
    source_assessment_id uuid references assessment(id),
    submitted_revision integer,
    unique (product_id, type_id)
);

create table owner_section (
    assessment_id uuid not null references assessment(id),
    owner_role text not null,
    status text not null check (status in ('REQUESTER', 'PENDING', 'CHALLENGED', 'APPROVED', 'SKIPPED')),
    submitted_revision integer,
    primary key (assessment_id, owner_role)
);

create table shared_draft (
    product_id uuid not null references product(id),
    work_key text not null,
    owner_role text not null,
    revision integer not null check (revision > 0),
    contents jsonb not null,
    updated_by text not null references app_user(username),
    updated_at timestamptz not null default now(),
    primary key (product_id, work_key)
);

create table workflow_event (
    id bigint generated always as identity primary key,
    product_id uuid not null references product(id),
    assessment_id uuid references assessment(id),
    owner_role text,
    event_type text not null,
    actor text not null references app_user(username),
    actor_role text not null,
    revision integer not null,
    reviewed_revision integer,
    payload jsonb not null default '{}',
    occurred_at timestamptz not null default now()
);

create index workflow_event_product on workflow_event (product_id, id);

create table workflow_command (
    product_id uuid not null references product(id),
    request_id uuid not null,
    actor text not null references app_user(username),
    fingerprint text not null,
    primary key (product_id, request_id)
);
