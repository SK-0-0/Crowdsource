#!/bin/bash
# Deploy Supabase Edge Functions
# Usage: bash deploy-functions.sh YOUR_SUPABASE_ACCESS_TOKEN

TOKEN=$1
PROJECT_REF="fqjoohzcvsvlfmjcucmq"

if [ -z "$TOKEN" ]; then
  echo "Usage: bash deploy-functions.sh YOUR_SUPABASE_ACCESS_TOKEN"
  echo ""
  echo "Get your token at: https://supabase.com/dashboard/account/tokens"
  exit 1
fi

echo "==> Logging in to Supabase..."
npx supabase login --token "$TOKEN"

echo "==> Linking project (ref: $PROJECT_REF)..."
npx supabase link --project-ref "$PROJECT_REF"

echo "==> Deploying get-reports function..."
npx supabase functions deploy get-reports --no-verify-jwt

echo "==> Deploying analysis-summary function..."
npx supabase functions deploy analysis-summary --no-verify-jwt

echo "==> Deploying run-analysis function..."
npx supabase functions deploy run-analysis --no-verify-jwt

echo ""
echo "=== Deployment Complete ==="
echo ""
echo "Your Edge Functions are now live at:"
echo "  GET  ${SUPABASE_URL:-https://$PROJECT_REF.supabase.co}/functions/v1/get-reports"
echo "  GET  ${SUPABASE_URL:-https://$PROJECT_REF.supabase.co}/functions/v1/analysis-summary"
echo "  POST ${SUPABASE_URL:-https://$PROJECT_REF.supabase.co}/functions/v1/run-analysis"
echo ""
echo "(Optional) To enable full CNN inference, set the Python backend URL:"
echo "  npx supabase secrets set PYTHON_BACKEND_URL=https://your-python-backend.com"
