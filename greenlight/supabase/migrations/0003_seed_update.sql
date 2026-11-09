-- Update email domain + add more test data
-- Run after 0002_seed.sql

-- Update emails in auth.users
update auth.users set email = 'jane@greenlight.com'  where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update auth.users set email = 'priya@greenlight.com' where id = 'aaaaaaaa-0000-0000-0000-000000000002';
update auth.users set email = 'david@greenlight.com' where id = 'aaaaaaaa-0000-0000-0000-000000000003';
update auth.users set email = 'marco@greenlight.com' where id = 'aaaaaaaa-0000-0000-0000-000000000004';

-- Update emails in public.users
update public.users set email = 'jane@greenlight.com'  where id = 'aaaaaaaa-0000-0000-0000-000000000001';
update public.users set email = 'priya@greenlight.com' where id = 'aaaaaaaa-0000-0000-0000-000000000002';
update public.users set email = 'david@greenlight.com' where id = 'aaaaaaaa-0000-0000-0000-000000000003';
update public.users set email = 'marco@greenlight.com' where id = 'aaaaaaaa-0000-0000-0000-000000000004';

-- Update Eduardo's email too if needed
update public.users set email = 'eduardo@greenlight.com'
  where id = '01d90255-1e87-47c5-9438-2068836f4cb4';

-- ─────────────────────────────────────────
-- MORE ASSETS — varied states and deadlines
-- ─────────────────────────────────────────

-- Asset 5: at risk (2 days to launch, in review)
insert into public.assets (id, campaign_id, name, channel, has_price_claim, approval_path_id, status, submitted_by, launch_date)
values ('dddddddd-0000-0000-0000-000000000005',
  'cccccccc-0000-0000-0000-000000000001',
  'BF_Web_Banner_Hero_v1', 'web', false,
  'bbbbbbbb-0000-0000-0000-000000000001', 'in_review',
  'aaaaaaaa-0000-0000-0000-000000000004',
  (current_date + interval '2 days')::date)
on conflict (id) do nothing;

insert into public.asset_versions (id, asset_id, version_num, file_url, file_name, file_type, is_current, uploaded_by)
values ('eeeeeeee-0000-0000-0000-000000000005',
  'dddddddd-0000-0000-0000-000000000005',
  1, 'https://placehold.co/1200x400/0f0f0f/ffffff?text=Web+Banner', 'BF_Web_Banner_Hero_v1.png', 'image/png', true,
  'aaaaaaaa-0000-0000-0000-000000000004')
on conflict (id) do nothing;

insert into public.approval_instances (id, asset_id, approval_path_id, current_step, status)
values ('ffffffff-0000-0000-0000-000000000005',
  'dddddddd-0000-0000-0000-000000000005',
  'bbbbbbbb-0000-0000-0000-000000000001', 1, 'in_progress')
on conflict (id) do nothing;

-- Asset 6: price claim, exec step (Brand + Legal already approved)
insert into public.assets (id, campaign_id, name, channel, has_price_claim, approval_path_id, status, submitted_by, launch_date)
values ('dddddddd-0000-0000-0000-000000000006',
  'cccccccc-0000-0000-0000-000000000001',
  'BF_Email_50off_Flash_v2', 'email', true,
  'bbbbbbbb-0000-0000-0000-000000000002', 'in_review',
  'aaaaaaaa-0000-0000-0000-000000000004', '2026-11-28')
on conflict (id) do nothing;

insert into public.asset_versions (id, asset_id, version_num, file_url, file_name, file_type, is_current, uploaded_by)
values ('eeeeeeee-0000-0000-0000-000000000006',
  'dddddddd-0000-0000-0000-000000000006',
  2, 'https://placehold.co/600x400/dc2626/ffffff?text=50%25+Off+Flash', 'BF_Email_50off_Flash_v2.png', 'image/png', true,
  'aaaaaaaa-0000-0000-0000-000000000004')
on conflict (id) do nothing;

insert into public.approval_instances (id, asset_id, approval_path_id, current_step, status)
values ('ffffffff-0000-0000-0000-000000000006',
  'dddddddd-0000-0000-0000-000000000006',
  'bbbbbbbb-0000-0000-0000-000000000002', 3, 'in_progress')
on conflict (id) do nothing;

insert into public.step_decisions (approval_instance_id, step_order, asset_version_id, reviewer_id, decision, comment)
values
  ('ffffffff-0000-0000-0000-000000000006', 1, 'eeeeeeee-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000001', 'approved', 'Looks on-brand.'),
  ('ffffffff-0000-0000-0000-000000000006', 2, 'eeeeeeee-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000002', 'approved', 'Disclaimer added, claims verified.')
on conflict (id) do nothing;

-- Asset 7: Holiday campaign, in review at Brand
insert into public.assets (id, campaign_id, name, channel, has_price_claim, approval_path_id, status, submitted_by, launch_date)
values ('dddddddd-0000-0000-0000-000000000007',
  'cccccccc-0000-0000-0000-000000000002',
  'HGG_Email_Newsletter_v1', 'email', false,
  'bbbbbbbb-0000-0000-0000-000000000001', 'in_review',
  'aaaaaaaa-0000-0000-0000-000000000004', '2026-12-05')
on conflict (id) do nothing;

insert into public.asset_versions (id, asset_id, version_num, file_url, file_name, file_type, is_current, uploaded_by)
values ('eeeeeeee-0000-0000-0000-000000000007',
  'dddddddd-0000-0000-0000-000000000007',
  1, 'https://placehold.co/600x800/16a34a/ffffff?text=Holiday+Newsletter', 'HGG_Email_Newsletter_v1.png', 'image/png', true,
  'aaaaaaaa-0000-0000-0000-000000000004')
on conflict (id) do nothing;

insert into public.approval_instances (id, asset_id, approval_path_id, current_step, status)
values ('ffffffff-0000-0000-0000-000000000007',
  'dddddddd-0000-0000-0000-000000000007',
  'bbbbbbbb-0000-0000-0000-000000000001', 1, 'in_progress')
on conflict (id) do nothing;

-- Asset 8: draft (not yet submitted for review)
insert into public.assets (id, campaign_id, name, channel, has_price_claim, approval_path_id, status, submitted_by, launch_date)
values ('dddddddd-0000-0000-0000-000000000008',
  'cccccccc-0000-0000-0000-000000000001',
  'BF_InStore_Signage_v1', 'in-store', false,
  null, 'draft',
  'aaaaaaaa-0000-0000-0000-000000000004', '2026-11-25')
on conflict (id) do nothing;

insert into public.asset_versions (id, asset_id, version_num, file_url, file_name, file_type, is_current, uploaded_by)
values ('eeeeeeee-0000-0000-0000-000000000008',
  'dddddddd-0000-0000-0000-000000000008',
  1, 'https://placehold.co/800x1200/27272a/ffffff?text=In-Store+Signage', 'BF_InStore_Signage_v1.png', 'image/png', true,
  'aaaaaaaa-0000-0000-0000-000000000004')
on conflict (id) do nothing;

-- Comments on asset 2 (the blocked one)
insert into public.comments (asset_version_id, author_id, body)
values
  ('eeeeeeee-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000001',
   'Font size too small on mobile. Please increase headline to at least 18px.'),
  ('eeeeeeee-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000004',
   'Got it, will update and resubmit by EOD.');

-- Comments on asset 1
insert into public.comments (asset_version_id, author_id, body)
values
  ('eeeeeeee-0000-0000-0000-000000000001', '01d90255-1e87-47c5-9438-2068836f4cb4',
   'Waiting on Brand — this needs to clear by Thursday at the latest.');

-- Audit events for new assets
insert into public.audit_events (asset_id, asset_version_id, actor_id, action, metadata)
values
  ('dddddddd-0000-0000-0000-000000000005', 'eeeeeeee-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000004', 'submitted', '{"file_name":"BF_Web_Banner_Hero_v1.png"}'),
  ('dddddddd-0000-0000-0000-000000000005', 'eeeeeeee-0000-0000-0000-000000000005', '01d90255-1e87-47c5-9438-2068836f4cb4', 'routed', '{"path_name":"Standard social"}'),
  ('dddddddd-0000-0000-0000-000000000006', 'eeeeeeee-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000004', 'submitted', '{"file_name":"BF_Email_50off_Flash_v2.png"}'),
  ('dddddddd-0000-0000-0000-000000000006', 'eeeeeeee-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000001', 'approved_step', '{"step_order":1}'),
  ('dddddddd-0000-0000-0000-000000000006', 'eeeeeeee-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000002', 'approved_step', '{"step_order":2,"comment":"Disclaimer added."}'),
  ('dddddddd-0000-0000-0000-000000000007', 'eeeeeeee-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000004', 'submitted', '{"file_name":"HGG_Email_Newsletter_v1.png"}'),
  ('dddddddd-0000-0000-0000-000000000007', 'eeeeeeee-0000-0000-0000-000000000007', '01d90255-1e87-47c5-9438-2068836f4cb4', 'routed', '{"path_name":"Standard social"}');
