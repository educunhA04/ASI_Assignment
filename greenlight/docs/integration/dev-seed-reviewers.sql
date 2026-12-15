-- Dev seed: fictional reviewers for the Trilho document-review path
-- (Peer → Career Service → Mentor). NOT a migration: run it by hand in the
-- SQL editor of the development project, after 0007 and 0008.
-- Password for all three: greenlight123. Safe to run more than once.

insert into auth.users (
  id, instance_id, email, encrypted_password,
  email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data, aud, role,
  confirmation_token, recovery_token,
  email_change, email_change_token_new, email_change_token_current,
  phone_change, phone_change_token, reauthentication_token
) values
  ('aaaaaaaa-7777-0000-0000-000000000001', '00000000-0000-0000-0000-000000000000',
   'peer.reviewer@example.com', crypt('greenlight123', gen_salt('bf')),
   now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}',
   'authenticated', 'authenticated', '', '', '', '', '', '', '', ''),
  ('aaaaaaaa-7777-0000-0000-000000000002', '00000000-0000-0000-0000-000000000000',
   'career.service@example.com', crypt('greenlight123', gen_salt('bf')),
   now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}',
   'authenticated', 'authenticated', '', '', '', '', '', '', '', ''),
  ('aaaaaaaa-7777-0000-0000-000000000003', '00000000-0000-0000-0000-000000000000',
   'mentor.reviewer@example.com', crypt('greenlight123', gen_salt('bf')),
   now(), now(), now(), '{"provider":"email","providers":["email"]}', '{}',
   'authenticated', 'authenticated', '', '', '', '', '', '', '', '')
on conflict (id) do nothing;

-- Email sign-in needs an identity row per user.
insert into auth.identities (id, user_id, provider_id, provider, identity_data, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, 'email',
       jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
       now(), now(), now()
from auth.users u
where u.id in (
  'aaaaaaaa-7777-0000-0000-000000000001',
  'aaaaaaaa-7777-0000-0000-000000000002',
  'aaaaaaaa-7777-0000-0000-000000000003'
)
on conflict (provider_id, provider) do nothing;

insert into public.users (id, full_name, email, role, reviewer_type) values
  ('aaaaaaaa-7777-0000-0000-000000000001', 'Pat Peer (fictional)',           'peer.reviewer@example.com',   'reviewer', 'peer'),
  ('aaaaaaaa-7777-0000-0000-000000000002', 'Casey Career Service (fictional)', 'career.service@example.com', 'reviewer', 'career_service'),
  ('aaaaaaaa-7777-0000-0000-000000000003', 'Morgan Mentor (fictional)',      'mentor.reviewer@example.com', 'reviewer', 'mentor')
on conflict (id) do update
  set full_name     = excluded.full_name,
      role          = excluded.role,
      reviewer_type = excluded.reviewer_type;
