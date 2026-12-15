-- Greenlight — dev seed for a FRESH Supabase project
--
-- Replaces supabase/migrations/0002_seed.sql + 0003_seed_update.sql.
-- Those files point created_by / actor_id / author_id at a real account
-- (01d90255-…) that only exists in the original project. Here every one of
-- those references points at a fictional marketing_lead seeded below:
--   lead@example.com  (id aaaaaaaa-0000-0000-0000-000000000005)
-- which is also the ADMIN that tests/e2e/invite-flow.spec.ts logs in as.
--
-- Order: 0001_init.sql → THIS FILE → 0004, 0005, 0006.
-- Skip 0002 and 0003 (0003 would duplicate comments/audit events and fail
-- on the missing account).
--
-- Password for every user: greenlight123
-- Safe to run more than once: every row has a fixed id + ON CONFLICT DO NOTHING.

begin;

-- ─────────────────────────────────────────
-- AUTH USERS
-- ─────────────────────────────────────────
-- Token columns set to '' (not NULL): GoTrue fails to log in users with
-- NULL tokens (see 0004_fix_auth_and_storage.sql).
insert into auth.users (
  id, instance_id, email, encrypted_password,
  email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data, aud, role,
  confirmation_token, recovery_token,
  email_change, email_change_token_new, email_change_token_current,
  phone_change, phone_change_token, reauthentication_token
)
select
  u.id, '00000000-0000-0000-0000-000000000000', u.email,
  extensions.crypt('greenlight123', extensions.gen_salt('bf')),
  now(), now(), now(),
  '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb,
  'authenticated', 'authenticated',
  '', '', '', '', '', '', '', ''
from (values
  ('aaaaaaaa-0000-0000-0000-000000000001'::uuid, 'jane@example.com'),
  ('aaaaaaaa-0000-0000-0000-000000000002'::uuid, 'priya@example.com'),
  ('aaaaaaaa-0000-0000-0000-000000000003'::uuid, 'david@example.com'),
  ('aaaaaaaa-0000-0000-0000-000000000004'::uuid, 'marco@example.com'),
  ('aaaaaaaa-0000-0000-0000-000000000005'::uuid, 'lead@example.com')
) as u(id, email)
on conflict (id) do nothing;

-- Email identities, so password sign-in works on current GoTrue versions.
insert into auth.identities (
  provider_id, user_id, identity_data, provider,
  last_sign_in_at, created_at, updated_at
)
select
  u.id::text, u.id,
  jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
  'email', now(), now(), now()
from auth.users u
where u.id in (
  'aaaaaaaa-0000-0000-0000-000000000001',
  'aaaaaaaa-0000-0000-0000-000000000002',
  'aaaaaaaa-0000-0000-0000-000000000003',
  'aaaaaaaa-0000-0000-0000-000000000004',
  'aaaaaaaa-0000-0000-0000-000000000005'
)
on conflict (provider_id, provider) do nothing;

-- ─────────────────────────────────────────
-- PUBLIC USERS (profiles)
-- ─────────────────────────────────────────
insert into public.users (id, full_name, email, role, reviewer_type) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Jane Morales', 'jane@example.com',  'reviewer',       'brand'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'Priya Shah',   'priya@example.com', 'reviewer',       'legal'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'David Okafor', 'david@example.com', 'reviewer',       'exec'),
  ('aaaaaaaa-0000-0000-0000-000000000004', 'Marco Ruiz',   'marco@example.com', 'creator',        null),
  ('aaaaaaaa-0000-0000-0000-000000000005', 'Morgan Lee',   'lead@example.com',  'marketing_lead', null)
on conflict (id) do nothing;

-- ─────────────────────────────────────────
-- APPROVAL PATHS + STEPS
-- ─────────────────────────────────────────
insert into public.approval_paths (id, name, description, applies_when, created_by) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 'Standard social',
   'Default path for social and email assets.', null,
   'aaaaaaaa-0000-0000-0000-000000000005'),
  ('bbbbbbbb-0000-0000-0000-000000000002', 'Promo with price claim',
   'For any asset that states a price, discount or offer.', '%, off, save, discount, free, deal',
   'aaaaaaaa-0000-0000-0000-000000000005')
on conflict (id) do nothing;

-- Standard social: Brand → Exec. Promo with price claim: Brand → Legal → Exec.
insert into public.approval_steps (approval_path_id, step_order, reviewer_type, sla_hours) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 1, 'brand', 24),
  ('bbbbbbbb-0000-0000-0000-000000000001', 2, 'exec',  48),
  ('bbbbbbbb-0000-0000-0000-000000000002', 1, 'brand', 24),
  ('bbbbbbbb-0000-0000-0000-000000000002', 2, 'legal', 48),
  ('bbbbbbbb-0000-0000-0000-000000000002', 3, 'exec',  24)
on conflict (approval_path_id, step_order) do nothing;

-- ─────────────────────────────────────────
-- CAMPAIGNS
-- ─────────────────────────────────────────
insert into public.campaigns (id, name, description, launch_date, status, created_by) values
  ('cccccccc-0000-0000-0000-000000000001', 'Black Friday 2026',
   'Main Black Friday campaign. All channels.', '2026-11-28', 'active',
   'aaaaaaaa-0000-0000-0000-000000000005'),
  ('cccccccc-0000-0000-0000-000000000002', 'Holiday Gift Guide',
   'December gift guide for email and social.', '2026-12-05', 'active',
   'aaaaaaaa-0000-0000-0000-000000000005')
on conflict (id) do nothing;

-- ─────────────────────────────────────────
-- ASSETS
-- ─────────────────────────────────────────
insert into public.assets (id, campaign_id, name, channel, has_price_claim, approval_path_id, status, submitted_by, launch_date) values
  -- 1: in review at Brand
  ('dddddddd-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001',
   'BF_Hero_Instagram_v1', 'social', false, 'bbbbbbbb-0000-0000-0000-000000000001', 'in_review',
   'aaaaaaaa-0000-0000-0000-000000000004', '2026-11-28'),
  -- 2: price claim, in review at Legal
  ('dddddddd-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000001',
   'BF_Paid_40off_Meta_v3', 'paid', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'in_review',
   'aaaaaaaa-0000-0000-0000-000000000004', '2026-11-25'),
  -- 3: changes requested
  ('dddddddd-0000-0000-0000-000000000003', 'cccccccc-0000-0000-0000-000000000001',
   'BF_Email_Header_v1', 'email', false, 'bbbbbbbb-0000-0000-0000-000000000001', 'changes_requested',
   'aaaaaaaa-0000-0000-0000-000000000004', '2026-11-26'),
  -- 4: fully approved
  ('dddddddd-0000-0000-0000-000000000004', 'cccccccc-0000-0000-0000-000000000002',
   'HGG_Social_Cover_v2', 'social', false, 'bbbbbbbb-0000-0000-0000-000000000001', 'approved',
   'aaaaaaaa-0000-0000-0000-000000000004', '2026-12-05'),
  -- 5: at risk (launches 2 days after the seed runs), in review
  ('dddddddd-0000-0000-0000-000000000005', 'cccccccc-0000-0000-0000-000000000001',
   'BF_Web_Banner_Hero_v1', 'web', false, 'bbbbbbbb-0000-0000-0000-000000000001', 'in_review',
   'aaaaaaaa-0000-0000-0000-000000000004', (current_date + interval '2 days')::date),
  -- 6: price claim, at Exec (Brand + Legal approved)
  ('dddddddd-0000-0000-0000-000000000006', 'cccccccc-0000-0000-0000-000000000001',
   'BF_Email_50off_Flash_v2', 'email', true, 'bbbbbbbb-0000-0000-0000-000000000002', 'in_review',
   'aaaaaaaa-0000-0000-0000-000000000004', '2026-11-28'),
  -- 7: Holiday campaign, in review at Brand
  ('dddddddd-0000-0000-0000-000000000007', 'cccccccc-0000-0000-0000-000000000002',
   'HGG_Email_Newsletter_v1', 'email', false, 'bbbbbbbb-0000-0000-0000-000000000001', 'in_review',
   'aaaaaaaa-0000-0000-0000-000000000004', '2026-12-05'),
  -- 8: draft, not submitted
  ('dddddddd-0000-0000-0000-000000000008', 'cccccccc-0000-0000-0000-000000000001',
   'BF_InStore_Signage_v1', 'in-store', false, null, 'draft',
   'aaaaaaaa-0000-0000-0000-000000000004', '2026-11-25')
on conflict (id) do nothing;

-- ─────────────────────────────────────────
-- ASSET VERSIONS
-- ─────────────────────────────────────────
insert into public.asset_versions (id, asset_id, version_num, file_url, file_name, file_type, is_current, uploaded_by) values
  ('eeeeeeee-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001', 1,
   'https://placehold.co/1080x1080/111827/ffffff?text=BF+Hero+v1', 'BF_Hero_Instagram_v1.png', 'image/png', true,
   'aaaaaaaa-0000-0000-0000-000000000004'),
  ('eeeeeeee-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000002', 3,
   'https://placehold.co/1080x1080/dc2626/ffffff?text=40%25+off+v3', 'BF_Paid_40off_Meta_v3.png', 'image/png', true,
   'aaaaaaaa-0000-0000-0000-000000000004'),
  ('eeeeeeee-0000-0000-0000-000000000003', 'dddddddd-0000-0000-0000-000000000003', 1,
   'https://placehold.co/600x200/f9fafb/374151?text=Email+Header', 'BF_Email_Header_v1.png', 'image/png', true,
   'aaaaaaaa-0000-0000-0000-000000000004'),
  ('eeeeeeee-0000-0000-0000-000000000004', 'dddddddd-0000-0000-0000-000000000004', 2,
   'https://placehold.co/1080x1080/16a34a/ffffff?text=Gift+Guide+v2', 'HGG_Social_Cover_v2.png', 'image/png', true,
   'aaaaaaaa-0000-0000-0000-000000000004'),
  ('eeeeeeee-0000-0000-0000-000000000005', 'dddddddd-0000-0000-0000-000000000005', 1,
   'https://placehold.co/1200x400/0f0f0f/ffffff?text=Web+Banner', 'BF_Web_Banner_Hero_v1.png', 'image/png', true,
   'aaaaaaaa-0000-0000-0000-000000000004'),
  ('eeeeeeee-0000-0000-0000-000000000006', 'dddddddd-0000-0000-0000-000000000006', 2,
   'https://placehold.co/600x400/dc2626/ffffff?text=50%25+Off+Flash', 'BF_Email_50off_Flash_v2.png', 'image/png', true,
   'aaaaaaaa-0000-0000-0000-000000000004'),
  ('eeeeeeee-0000-0000-0000-000000000007', 'dddddddd-0000-0000-0000-000000000007', 1,
   'https://placehold.co/600x800/16a34a/ffffff?text=Holiday+Newsletter', 'HGG_Email_Newsletter_v1.png', 'image/png', true,
   'aaaaaaaa-0000-0000-0000-000000000004'),
  ('eeeeeeee-0000-0000-0000-000000000008', 'dddddddd-0000-0000-0000-000000000008', 1,
   'https://placehold.co/800x1200/27272a/ffffff?text=In-Store+Signage', 'BF_InStore_Signage_v1.png', 'image/png', true,
   'aaaaaaaa-0000-0000-0000-000000000004')
on conflict (id) do nothing;

-- ─────────────────────────────────────────
-- APPROVAL INSTANCES (asset 8 is a draft: none)
-- ─────────────────────────────────────────
insert into public.approval_instances (id, asset_id, approval_path_id, current_step, status, completed_at) values
  ('ffffffff-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000001', 1, 'in_progress',       null),
  ('ffffffff-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000002', 'bbbbbbbb-0000-0000-0000-000000000002', 2, 'in_progress',       null),
  ('ffffffff-0000-0000-0000-000000000003', 'dddddddd-0000-0000-0000-000000000003', 'bbbbbbbb-0000-0000-0000-000000000001', 1, 'changes_requested', null),
  ('ffffffff-0000-0000-0000-000000000004', 'dddddddd-0000-0000-0000-000000000004', 'bbbbbbbb-0000-0000-0000-000000000001', 2, 'approved',          now()),
  ('ffffffff-0000-0000-0000-000000000005', 'dddddddd-0000-0000-0000-000000000005', 'bbbbbbbb-0000-0000-0000-000000000001', 1, 'in_progress',       null),
  ('ffffffff-0000-0000-0000-000000000006', 'dddddddd-0000-0000-0000-000000000006', 'bbbbbbbb-0000-0000-0000-000000000002', 3, 'in_progress',       null),
  ('ffffffff-0000-0000-0000-000000000007', 'dddddddd-0000-0000-0000-000000000007', 'bbbbbbbb-0000-0000-0000-000000000001', 1, 'in_progress',       null)
on conflict (id) do nothing;

-- ─────────────────────────────────────────
-- STEP DECISIONS
-- Fixed ids (the originals had none, so re-running duplicated them).
-- ─────────────────────────────────────────
insert into public.step_decisions (id, approval_instance_id, step_order, asset_version_id, reviewer_id, decision, comment) values
  ('10000000-0000-0000-0000-000000000001', 'ffffffff-0000-0000-0000-000000000002', 1, 'eeeeeeee-0000-0000-0000-000000000002',
   'aaaaaaaa-0000-0000-0000-000000000001', 'approved', 'Brand colours look good.'),
  ('10000000-0000-0000-0000-000000000002', 'ffffffff-0000-0000-0000-000000000003', 1, 'eeeeeeee-0000-0000-0000-000000000003',
   'aaaaaaaa-0000-0000-0000-000000000001', 'changes_requested', 'Font size too small on mobile. Please increase to 18px min.'),
  ('10000000-0000-0000-0000-000000000003', 'ffffffff-0000-0000-0000-000000000006', 1, 'eeeeeeee-0000-0000-0000-000000000006',
   'aaaaaaaa-0000-0000-0000-000000000001', 'approved', 'Looks on-brand.'),
  ('10000000-0000-0000-0000-000000000004', 'ffffffff-0000-0000-0000-000000000006', 2, 'eeeeeeee-0000-0000-0000-000000000006',
   'aaaaaaaa-0000-0000-0000-000000000002', 'approved', 'Disclaimer added, claims verified.')
on conflict (id) do nothing;

-- ─────────────────────────────────────────
-- COMMENTS
-- ─────────────────────────────────────────
insert into public.comments (id, asset_version_id, author_id, body) values
  ('20000000-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001',
   'Font size too small on mobile. Please increase headline to at least 18px.'),
  ('20000000-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000004',
   'Got it, will update and resubmit by EOD.'),
  ('20000000-0000-0000-0000-000000000003', 'eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000005',
   'Waiting on Brand — this needs to clear by Thursday at the latest.')
on conflict (id) do nothing;

-- ─────────────────────────────────────────
-- AUDIT EVENTS
-- ─────────────────────────────────────────
insert into public.audit_events (id, asset_id, asset_version_id, actor_id, action, metadata) values
  ('30000000-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000004', 'submitted',         '{"file_name":"BF_Hero_Instagram_v1.png"}'),
  ('30000000-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000005', 'routed',            '{"path_name":"Standard social"}'),
  ('30000000-0000-0000-0000-000000000003', 'dddddddd-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000004', 'submitted',         '{"file_name":"BF_Paid_40off_Meta_v3.png"}'),
  ('30000000-0000-0000-0000-000000000004', 'dddddddd-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'approved_step',     '{"step_order":1,"comment":"Brand colours look good."}'),
  ('30000000-0000-0000-0000-000000000005', 'dddddddd-0000-0000-0000-000000000003', 'eeeeeeee-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000004', 'submitted',         '{"file_name":"BF_Email_Header_v1.png"}'),
  ('30000000-0000-0000-0000-000000000006', 'dddddddd-0000-0000-0000-000000000003', 'eeeeeeee-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'changes_requested', '{"step_order":1,"comment":"Font size too small."}'),
  ('30000000-0000-0000-0000-000000000007', 'dddddddd-0000-0000-0000-000000000004', 'eeeeeeee-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000004', 'submitted',         '{"file_name":"HGG_Social_Cover_v2.png"}'),
  ('30000000-0000-0000-0000-000000000008', 'dddddddd-0000-0000-0000-000000000004', 'eeeeeeee-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'approved_step',     '{"step_order":1}'),
  ('30000000-0000-0000-0000-000000000009', 'dddddddd-0000-0000-0000-000000000004', 'eeeeeeee-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000003', 'fully_approved',    '{}'),
  ('30000000-0000-0000-0000-000000000010', 'dddddddd-0000-0000-0000-000000000005', 'eeeeeeee-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000004', 'submitted',         '{"file_name":"BF_Web_Banner_Hero_v1.png"}'),
  ('30000000-0000-0000-0000-000000000011', 'dddddddd-0000-0000-0000-000000000005', 'eeeeeeee-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000005', 'routed',            '{"path_name":"Standard social"}'),
  ('30000000-0000-0000-0000-000000000012', 'dddddddd-0000-0000-0000-000000000006', 'eeeeeeee-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000004', 'submitted',         '{"file_name":"BF_Email_50off_Flash_v2.png"}'),
  ('30000000-0000-0000-0000-000000000013', 'dddddddd-0000-0000-0000-000000000006', 'eeeeeeee-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000001', 'approved_step',     '{"step_order":1}'),
  ('30000000-0000-0000-0000-000000000014', 'dddddddd-0000-0000-0000-000000000006', 'eeeeeeee-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000002', 'approved_step',     '{"step_order":2,"comment":"Disclaimer added."}'),
  ('30000000-0000-0000-0000-000000000015', 'dddddddd-0000-0000-0000-000000000007', 'eeeeeeee-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000004', 'submitted',         '{"file_name":"HGG_Email_Newsletter_v1.png"}'),
  ('30000000-0000-0000-0000-000000000016', 'dddddddd-0000-0000-0000-000000000007', 'eeeeeeee-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000005', 'routed',            '{"path_name":"Standard social"}')
on conflict (id) do nothing;

commit;
