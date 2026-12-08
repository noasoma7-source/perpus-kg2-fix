import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: corsHeaders });
  }

  if (request.method !== "POST") {
    return new Response(JSON.stringify({ error: "Metode tidak didukung" }), {
      status: 405,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const authHeader = request.headers.get("Authorization");
  if (!authHeader) {
    return new Response(JSON.stringify({ error: "Autentikasi diperlukan" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
  const adminClient = createClient(supabaseUrl, serviceRoleKey);
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } }
  });

  const accessToken = authHeader.replace(/^Bearer\s+/i, "");
  const { data: callerData, error: callerError } = await callerClient.auth.getUser(accessToken);
  if (callerError || !callerData.user) {
    return new Response(JSON.stringify({ error: "Autentikasi diperlukan atau sudah kedaluwarsa" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const { data: callerProfile, error: callerProfileError } = await callerClient
    .from("profiles")
    .select("role,active")
    .eq("user_id", callerData.user.id)
    .maybeSingle();
  if (callerProfileError) {
    return new Response(JSON.stringify({ error: `Gagal memeriksa profil admin: ${callerProfileError.message}` }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  if (!callerProfile) {
    return new Response(JSON.stringify({ error: "Profil akun login tidak ditemukan. Silakan keluar lalu masuk kembali." }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  if (callerProfile.role !== "admin") {
    return new Response(JSON.stringify({ error: `Akun login memiliki peran "${callerProfile.role}", bukan admin.` }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  if (!callerProfile.active) {
    return new Response(JSON.stringify({ error: "Akun admin belum aktif. Aktifkan akun admin terlebih dahulu." }), {
      status: 403,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: "Data permintaan tidak valid" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const role = body.role;
  if (!["guru", "siswa"].includes(role)) {
    return new Response(JSON.stringify({ error: "Peran akun tidak valid" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  if (!body.email || !body.password || !body.name || !body.identifier) {
    return new Response(JSON.stringify({ error: "Nama, identitas, email, dan kata sandi wajib diisi" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const { data, error } = await adminClient.auth.admin.createUser({
    email: body.email,
    password: body.password,
    email_confirm: true,
    user_metadata: { role, name: body.name, identifier: body.identifier }
  });
  if (error) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  const { error: profileUpdateError } = await adminClient
    .from("profiles")
    .upsert({
      user_id: data.user!.id,
      role,
      name: body.name,
      email: body.email,
      identifier: body.identifier,
      active: true,
      approval_status: "approved",
    });
  if (profileUpdateError) {
    await adminClient.auth.admin.deleteUser(data.user!.id);
    return new Response(JSON.stringify({ error: `Akun dibuat tetapi profil gagal disimpan: ${profileUpdateError.message}` }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  return new Response(JSON.stringify({ user: data.user }), {
    status: 200,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
