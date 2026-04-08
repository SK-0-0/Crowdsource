import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const { data: reports, error } = await supabase
      .from("reports")
      .select("*");

    if (error) {
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const total = reports?.length || 0;
    const verifiedHazard = reports?.filter(
      (r: any) => r.isverified === true
    ).length || 0;
    const verifiedNotHazard = reports?.filter(
      (r: any) => r.isverified === false
    ).length || 0;
    const pending = reports?.filter(
      (r: any) => r.isverified === null
    ).length || 0;
    const withImages = reports?.filter(
      (r: any) => r.image_url
    ).length || 0;

    // Severity distribution
    const severityCounts: Record<string, number> = {};
    reports?.forEach((r: any) => {
      const sev = r.severity || "unclassified";
      severityCounts[sev] = (severityCounts[sev] || 0) + 1;
    });

    // Hazard type distribution
    const hazardTypeCounts: Record<string, number> = {};
    reports?.forEach((r: any) => {
      const ht = r.hazard_type || "unknown";
      hazardTypeCounts[ht] = (hazardTypeCounts[ht] || 0) + 1;
    });

    const summary = {
      total_reports: total,
      verified_hazard: verifiedHazard,
      verified_not_hazard: verifiedNotHazard,
      pending_verification: pending,
      reports_with_images: withImages,
      severity_distribution: severityCounts,
      hazard_type_distribution: hazardTypeCounts,
    };

    return new Response(JSON.stringify(summary), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: (err as Error).message }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
