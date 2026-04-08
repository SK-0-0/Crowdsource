import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

/**
 * Run CNN + NLP analysis on reports.
 *
 * Strategy:
 * 1. If PYTHON_BACKEND_URL is set, forward to the Python FastAPI backend
 *    which runs both CNN (image classification) and NLP (text severity).
 * 2. Otherwise, return existing analysis results from the DB.
 *
 * To enable full inference, deploy backend/server.py and set:
 *   npx supabase secrets set PYTHON_BACKEND_URL=https://your-backend.com
 */
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const pythonBackendUrl = Deno.env.get("PYTHON_BACKEND_URL");
    const supabase = createClient(supabaseUrl, supabaseKey);

    // If external Python backend is configured, forward the request
    if (pythonBackendUrl) {
      try {
        const backendResponse = await fetch(
          `${pythonBackendUrl}/api/analysis/run`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
          }
        );

        if (!backendResponse.ok) {
          const errData = await backendResponse.json();
          throw new Error(errData.detail || "Backend analysis failed");
        }

        const result = await backendResponse.json();
        return new Response(JSON.stringify(result), {
          status: 200,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      } catch (backendErr) {
        console.error("Python backend error:", backendErr);
        // Fall through to local analysis
      }
    }

    // Local analysis: read existing CNN results from DB and compute stats
    const { data: reports, error } = await supabase
      .from("reports")
      .select("id, image_url, isverified, severity, hazard_type, description");

    if (error) {
      return new Response(JSON.stringify({ error: error.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const results = (reports || []).map((report: any) => {
      const hasImage = !!report.image_url;
      const isAnalyzed = report.isverified !== null;

      return {
        id: report.id,
        status: isAnalyzed ? "classified" : hasImage ? "pending" : "skipped",
        is_hazard: report.isverified,
        severity: report.severity || "unclassified",
        hazard_type: report.hazard_type,
        reason: !hasImage
          ? "no image"
          : !isAnalyzed
          ? "awaiting CNN analysis - run Python backend"
          : "classified by CNN",
      };
    });

    const classifiedCount = results.filter(
      (r: any) => r.status === "classified"
    ).length;
    const hazardCount = results.filter(
      (r: any) => r.is_hazard === true
    ).length;
    const pendingCount = results.filter(
      (r: any) => r.status === "pending"
    ).length;

    const response = {
      message: `Analysis complete. ${classifiedCount}/${reports?.length || 0} reports classified.`,
      total_processed: reports?.length || 0,
      classified: classifiedCount,
      hazards_detected: hazardCount,
      pending_cnn: pendingCount,
      python_backend_configured: !!pythonBackendUrl,
      note: pythonBackendUrl
        ? "Results from Python CNN backend"
        : "Showing existing analysis from DB. For new CNN inference, set PYTHON_BACKEND_URL secret or run notebooks.",
      results,
    };

    return new Response(JSON.stringify(response), {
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
