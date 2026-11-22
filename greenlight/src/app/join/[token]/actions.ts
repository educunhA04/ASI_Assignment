"use server";

import { createClient } from "@/lib/supabase/server";
import { redirect } from "next/navigation";

export async function joinAction(token: string, formData: FormData) {
  const full_name = formData.get("full_name") as string;
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;

  const supabase = await createClient();

  const { error: signUpError } = await supabase.auth.signUp({ email, password });
  if (signUpError) {
    return { error: signUpError.message };
  }

  const { error: acceptError } = await supabase.rpc("accept_invite", {
    p_invite_id: token,
    p_full_name: full_name,
  });
  if (acceptError) {
    return { error: acceptError.message };
  }

  redirect("/dashboard");
}
