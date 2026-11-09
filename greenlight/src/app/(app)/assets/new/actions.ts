"use server";

import { createClient } from "@/lib/supabase/server";
import { routeAsset, detectPriceClaim } from "@/lib/approval-engine";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export async function submitAssetAction(formData: FormData) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { error: "Not authenticated" };

  const { data: profile } = await supabase.from("users").select("role").eq("id", user.id).single();
  if (profile?.role === "reviewer") return { error: "Reviewers cannot submit assets" };

  const name = formData.get("name") as string;
  const campaign_id = formData.get("campaign_id") as string;
  const channel = formData.get("channel") as string;
  const launch_date = formData.get("launch_date") as string || null;
  const file = formData.get("file") as File;

  if (!name || !campaign_id || !channel || !file?.size) {
    return { error: "Name, campaign, channel and file are required" };
  }

  const has_price_claim = detectPriceClaim(name);

  // Upload file to Supabase Storage
  const ext = file.name.split(".").pop();
  const filePath = `${user.id}/${Date.now()}.${ext}`;
  const { error: uploadError } = await supabase.storage
    .from("assets")
    .upload(filePath, file);

  if (uploadError) return { error: uploadError.message };

  const { data: { publicUrl } } = supabase.storage.from("assets").getPublicUrl(filePath);

  // Create asset
  const { data: asset, error: assetError } = await supabase
    .from("assets")
    .insert({
      name,
      campaign_id,
      channel,
      has_price_claim,
      submitted_by: user.id,
      launch_date: launch_date || null,
      status: "draft",
    })
    .select()
    .single();

  if (assetError) return { error: assetError.message };

  // Create first version
  const { data: version, error: versionError } = await supabase
    .from("asset_versions")
    .insert({
      asset_id: asset.id,
      version_num: 1,
      file_url: publicUrl,
      file_name: file.name,
      file_type: file.type,
      is_current: true,
      uploaded_by: user.id,
    })
    .select()
    .single();

  if (versionError) return { error: versionError.message };

  // Write audit event for submission
  await supabase.from("audit_events").insert({
    asset_id: asset.id,
    asset_version_id: version.id,
    actor_id: user.id,
    action: "submitted",
    metadata: { file_name: file.name },
  });

  // Route through approval engine
  await routeAsset(supabase, asset.id, name, channel, has_price_claim, user.id);

  revalidatePath("/dashboard");
  revalidatePath("/campaigns");
  redirect(`/assets/${asset.id}`);
}
