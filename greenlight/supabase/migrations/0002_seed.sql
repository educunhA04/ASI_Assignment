-- Greenlight seed data
-- Password for all test users: greenlight123
-- Run AFTER 0001_init.sql

-- ─────────────────────────────────────────
-- AUTH USERS
-- ─────────────────────────────────────────
insert into auth.users (
  id, instance_id, email, encrypted_password,
  email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data, aud, role,
  confirmation_token, recovery_token
) values
  (
    'aaaaaaaa-0000-0000-0000-000000000001',
    '00000000-0000-0000-0000-000000000000',
    'jane@greenlight.com',
    crypt('greenlight123', gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}', '{}',
    'authenticated', 'authenticated', '', ''
  ),
  (
    'aaaaaaaa-0000-0000-0000-000000000002',
    '00000000-0000-0000-0000-000000000000',
    'priya@greenlight.com',
    crypt('greenlight123', gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}', '{}',
    'authenticated', 'authenticated', '', ''
  ),
  (
    'aaaaaaaa-0000-0000-0000-000000000003',
    '00000000-0000-0000-0000-000000000000',
    'david@greenlight.com',
    crypt('greenlight123', gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}', '{}',
    'authenticated', 'authenticated', '', ''
  ),
  (
    'aaaaaaaa-0000-0000-0000-000000000004',
    '00000000-0000-0000-0000-000000000000',
    'marco@greenlight.com',
    crypt('greenlight123', gen_salt('bf')),
    now(), now(), now(),
    '{"provider":"email","providers":["email"]}', '{}',
    'authenticated', 'authenticated', '', ''
  )
on conflict (id) do nothing;

-- ─────────────────────────────────────────
-- PUBLIC USERS (profiles)
-- ─────────────────────────────────────────
-- Eduardo is already in public.users (marketing_lead)
-- Now add the rest:
insert into public.users (id, full_name, email, role, reviewer_type) values
  ('aaaaaaaa-0000-0000-0000-000000000001', 'Jane Morales',  'jane@greenlight.com',  'reviewer', 'brand'),
  ('aaaaaaaa-0000-0000-0000-000000000002', 'Priya Shah',    'priya@greenlight.com', 'reviewer', 'legal'),
  ('aaaaaaaa-0000-0000-0000-000000000003', 'David Okafor',  'david@greenlight.com', 'reviewer', 'exec'),
  ('aaaaaaaa-0000-0000-0000-000000000004', 'Marco Ruiz',    'marco@greenlight.com', 'creator',  null)
on conflict (id) do nothing;

-- ─────────────────────────────────────────
-- APPROVAL PATHS
-- ─────────────────────────────────────────
insert into public.approval_paths (id, name, description, applies_when, created_by) values
  (
    'bbbbbbbb-0000-0000-0000-000000000001',
    'Standard social',
    'Default path for social and email assets.',
    null,
    '01d90255-1e87-47c5-9438-2068836f4cb4'  -- Eduardo
  ),
  (
    'bbbbbbbb-0000-0000-0000-000000000002',
    'Promo with price claim',
    'For any asset that states a price, discount or offer.',
    '%, off, save, discount, free, deal',
    '01d90255-1e87-47c5-9438-2068836f4cb4'
  )
on conflict (id) do nothing;

-- Steps for "Standard social": Brand → Exec
insert into public.approval_steps (approval_path_id, step_order, reviewer_type, sla_hours) values
  ('bbbbbbbb-0000-0000-0000-000000000001', 1, 'brand', 24),
  ('bbbbbbbb-0000-0000-0000-000000000001', 2, 'exec',  48)
on conflict (approval_path_id, step_order) do nothing;

-- Steps for "Promo with price claim": Brand → Legal → Exec
insert into public.approval_steps (approval_path_id, step_order, reviewer_type, sla_hours) values
  ('bbbbbbbb-0000-0000-0000-000000000002', 1, 'brand', 24),
  ('bbbbbbbb-0000-0000-0000-000000000002', 2, 'legal', 48),
  ('bbbbbbbb-0000-0000-0000-000000000002', 3, 'exec',  24)
on conflict (approval_path_id, step_order) do nothing;

-- ─────────────────────────────────────────
-- CAMPAIGNS
-- ─────────────────────────────────────────
insert into public.campaigns (id, name, description, launch_date, status, created_by) values
  (
    'cccccccc-0000-0000-0000-000000000001',
    'Black Friday 2026',
    'Main Black Friday campaign. All channels.',
    '2026-11-28',
    'active',
    '01d90255-1e87-47c5-9438-2068836f4cb4'
  ),
  (
    'cccccccc-0000-0000-0000-000000000002',
    'Holiday Gift Guide',
    'December gift guide for email and social.',
    '2026-12-05',
    'active',
    '01d90255-1e87-47c5-9438-2068836f4cb4'
  )
on conflict (id) do nothing;

-- ─────────────────────────────────────────
-- ASSETS + VERSIONS + APPROVAL INSTANCES
-- ─────────────────────────────────────────

-- Asset 1: in review (Brand step), no price claim
insert into public.assets (id, campaign_id, name, channel, has_price_claim, approval_path_id, status, submitted_by, launch_date)
values ('dddddddd-0000-0000-0000-000000000001', 'cccccccc-0000-0000-0000-000000000001',
  'BF_Hero_Instagram_v1', 'social', false,
  'bbbbbbbb-0000-0000-0000-000000000001', 'in_review',
  'aaaaaaaa-0000-0000-0000-000000000004', '2026-11-28')
on conflict (id) do nothing;

insert into public.asset_versions (id, asset_id, version_num, file_url, file_name, file_type, is_current, uploaded_by)
values ('eeeeeeee-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001',
  1, 'https://placehold.co/1080x1080/111827/ffffff?text=BF+Hero+v1', 'BF_Hero_Instagram_v1.png', 'image/png', true,
  'aaaaaaaa-0000-0000-0000-000000000004')
on conflict (id) do nothing;

insert into public.approval_instances (id, asset_id, approval_path_id, current_step, status)
values ('ffffffff-0000-0000-0000-000000000001', 'dddddddd-0000-0000-0000-000000000001',
  'bbbbbbbb-0000-0000-0000-000000000001', 1, 'in_progress')
on conflict (id) do nothing;

-- Asset 2: price claim, in review at Legal (step 2)
insert into public.assets (id, campaign_id, name, channel, has_price_claim, approval_path_id, status, submitted_by, launch_date)
values ('dddddddd-0000-0000-0000-000000000002', 'cccccccc-0000-0000-0000-000000000001',
  'BF_Paid_40off_Meta_v3', 'paid', true,
  'bbbbbbbb-0000-0000-0000-000000000002', 'in_review',
  'aaaaaaaa-0000-0000-0000-000000000004', '2026-11-25')
on conflict (id) do nothing;

insert into public.asset_versions (id, asset_id, version_num, file_url, file_name, file_type, is_current, uploaded_by)
values ('eeeeeeee-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000002',
  3, 'https://placehold.co/1080x1080/dc2626/ffffff?text=40%25+off+v3', 'BF_Paid_40off_Meta_v3.png', 'image/png', true,
  'aaaaaaaa-0000-0000-0000-000000000004')
on conflict (id) do nothing;

insert into public.approval_instances (id, asset_id, approval_path_id, current_step, status)
values ('ffffffff-0000-0000-0000-000000000002', 'dddddddd-0000-0000-0000-000000000002',
  'bbbbbbbb-0000-0000-0000-000000000002', 2, 'in_progress')
on conflict (id) do nothing;

-- Step 1 (Brand) already approved for asset 2
insert into public.step_decisions (approval_instance_id, step_order, asset_version_id, reviewer_id, decision, comment)
values ('ffffffff-0000-0000-0000-000000000002', 1, 'eeeeeeee-0000-0000-0000-000000000002',
  'aaaaaaaa-0000-0000-0000-000000000001', 'approved', 'Brand colours look good.')
on conflict (id) do nothing;

-- Asset 3: changes requested
insert into public.assets (id, campaign_id, name, channel, has_price_claim, approval_path_id, status, submitted_by, launch_date)
values ('dddddddd-0000-0000-0000-000000000003', 'cccccccc-0000-0000-0000-000000000001',
  'BF_Email_Header_v1', 'email', false,
  'bbbbbbbb-0000-0000-0000-000000000001', 'changes_requested',
  'aaaaaaaa-0000-0000-0000-000000000004', '2026-11-26')
on conflict (id) do nothing;

insert into public.asset_versions (id, asset_id, version_num, file_url, file_name, file_type, is_current, uploaded_by)
values ('eeeeeeee-0000-0000-0000-000000000003', 'dddddddd-0000-0000-0000-000000000003',
  1, 'https://placehold.co/600x200/f9fafb/374151?text=Email+Header', 'BF_Email_Header_v1.png', 'image/png', true,
  'aaaaaaaa-0000-0000-0000-000000000004')
on conflict (id) do nothing;

insert into public.approval_instances (id, asset_id, approval_path_id, current_step, status)
values ('ffffffff-0000-0000-0000-000000000003', 'dddddddd-0000-0000-0000-000000000003',
  'bbbbbbbb-0000-0000-0000-000000000001', 1, 'changes_requested')
on conflict (id) do nothing;

insert into public.step_decisions (approval_instance_id, step_order, asset_version_id, reviewer_id, decision, comment)
values ('ffffffff-0000-0000-0000-000000000003', 1, 'eeeeeeee-0000-0000-0000-000000000003',
  'aaaaaaaa-0000-0000-0000-000000000001', 'changes_requested', 'Font size too small on mobile. Please increase to 18px min.')
on conflict (id) do nothing;

-- Asset 4: fully approved
insert into public.assets (id, campaign_id, name, channel, has_price_claim, approval_path_id, status, submitted_by, launch_date)
values ('dddddddd-0000-0000-0000-000000000004', 'cccccccc-0000-0000-0000-000000000002',
  'HGG_Social_Cover_v2', 'social', false,
  'bbbbbbbb-0000-0000-0000-000000000001', 'approved',
  'aaaaaaaa-0000-0000-0000-000000000004', '2026-12-05')
on conflict (id) do nothing;

insert into public.asset_versions (id, asset_id, version_num, file_url, file_name, file_type, is_current, uploaded_by)
values ('eeeeeeee-0000-0000-0000-000000000004', 'dddddddd-0000-0000-0000-000000000004',
  2, 'https://placehold.co/1080x1080/16a34a/ffffff?text=Gift+Guide+v2', 'HGG_Social_Cover_v2.png', 'image/png', true,
  'aaaaaaaa-0000-0000-0000-000000000004')
on conflict (id) do nothing;

insert into public.approval_instances (id, asset_id, approval_path_id, current_step, status, completed_at)
values ('ffffffff-0000-0000-0000-000000000004', 'dddddddd-0000-0000-0000-000000000004',
  'bbbbbbbb-0000-0000-0000-000000000001', 2, 'approved', now())
on conflict (id) do nothing;

-- ─────────────────────────────────────────
-- AUDIT EVENTS
-- ─────────────────────────────────────────
insert into public.audit_events (asset_id, asset_version_id, actor_id, action, metadata) values
  ('dddddddd-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000004', 'submitted',  '{"file_name":"BF_Hero_Instagram_v1.png"}'),
  ('dddddddd-0000-0000-0000-000000000001', 'eeeeeeee-0000-0000-0000-000000000001', '01d90255-1e87-47c5-9438-2068836f4cb4', 'routed',      '{"path_name":"Standard social"}'),
  ('dddddddd-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000004', 'submitted',  '{"file_name":"BF_Paid_40off_Meta_v3.png"}'),
  ('dddddddd-0000-0000-0000-000000000002', 'eeeeeeee-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000001', 'approved_step', '{"step_order":1,"comment":"Brand colours look good."}'),
  ('dddddddd-0000-0000-0000-000000000003', 'eeeeeeee-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000004', 'submitted',  '{"file_name":"BF_Email_Header_v1.png"}'),
  ('dddddddd-0000-0000-0000-000000000003', 'eeeeeeee-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001', 'changes_requested', '{"step_order":1,"comment":"Font size too small."}'),
  ('dddddddd-0000-0000-0000-000000000004', 'eeeeeeee-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000004', 'submitted',  '{"file_name":"HGG_Social_Cover_v2.png"}'),
  ('dddddddd-0000-0000-0000-000000000004', 'eeeeeeee-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000001', 'approved_step',   '{"step_order":1}'),
  ('dddddddd-0000-0000-0000-000000000004', 'eeeeeeee-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000003', 'fully_approved',   '{}');
