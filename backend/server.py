"""
Ocean Hazard Analysis Backend
CNN image classification + NLP text severity analysis.
Connects to Supabase DB, runs both pipelines, updates results.
"""

import os
import io
import torch
import torch.nn as nn
from torchvision import models, transforms
from PIL import Image
import requests as http_requests
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from supabase import create_client, Client
from dotenv import load_dotenv

import nlp_service

load_dotenv()

# -------------------------
# Configuration
# -------------------------
SUPABASE_URL = os.getenv("SUPABASE_URL")
SUPABASE_KEY = os.getenv("SUPABASE_KEY")
MODEL_PATH = os.getenv("MODEL_PATH", "./hazard_classifier_small2.pth")
IMG_SIZE = 224
DEVICE = torch.device("cuda" if torch.cuda.is_available() else "cpu")
CLASS_NAMES = ["hazard", "non_hazard"]

# -------------------------
# Initialize Supabase
# -------------------------
supabase: Client = create_client(SUPABASE_URL, SUPABASE_KEY)

# -------------------------
# CNN Model
# -------------------------
cnn_model = None


def initialize_cnn(num_classes=2):
    model = models.resnet18(weights=None)
    num_ftrs = model.fc.in_features
    model.fc = nn.Sequential(
        nn.Linear(num_ftrs, 128),
        nn.ReLU(),
        nn.Dropout(0.4),
        nn.Linear(128, num_classes),
    )
    return model


def load_cnn():
    global cnn_model
    if os.path.exists(MODEL_PATH):
        cnn_model = initialize_cnn(num_classes=len(CLASS_NAMES))
        cnn_model.load_state_dict(torch.load(MODEL_PATH, map_location=DEVICE))
        cnn_model.to(DEVICE)
        cnn_model.eval()
        print(f"CNN model loaded from {MODEL_PATH}")
    else:
        print(f"WARNING: CNN model not found at {MODEL_PATH}")


img_transform = transforms.Compose([
    transforms.Resize((IMG_SIZE, IMG_SIZE)),
    transforms.ToTensor(),
    transforms.Normalize([0.485, 0.456, 0.406], [0.229, 0.224, 0.225]),
])


def classify_image(url: str) -> dict:
    """Download image from URL and classify with CNN."""
    if cnn_model is None:
        return {"error": "CNN model not loaded", "is_hazard": None, "confidence": 0}
    try:
        resp = http_requests.get(url, timeout=15)
        resp.raise_for_status()
        image = Image.open(io.BytesIO(resp.content)).convert("RGB")
        tensor = img_transform(image).unsqueeze(0).to(DEVICE)
        with torch.no_grad():
            outputs = cnn_model(tensor)
            probs = nn.functional.softmax(outputs, dim=1)
            confidence, predicted = torch.max(probs, 1)
            label = CLASS_NAMES[predicted[0]]
        return {
            "is_hazard": label == "hazard",
            "prediction": label,
            "confidence": round(confidence.item() * 100, 2),
        }
    except Exception as e:
        return {"error": str(e), "is_hazard": None, "confidence": 0}


# -------------------------
# FastAPI App
# -------------------------
app = FastAPI(title="Ocean Hazard Analysis API", version="2.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def startup():
    load_cnn()
    nlp_service.load_nlp_models()


# -------------------------
# Health
# -------------------------
@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "cnn_loaded": cnn_model is not None,
        "nlp_loaded": nlp_service.is_nlp_ready(),
        "device": str(DEVICE),
    }


# -------------------------
# Reports
# -------------------------
@app.get("/api/reports")
def get_reports():
    try:
        resp = supabase.table("reports").select("*").order("created_at", desc=True).execute()
        return {"reports": resp.data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# -------------------------
# Analysis Summary
# -------------------------
@app.get("/api/analysis/summary")
def get_analysis_summary():
    try:
        resp = supabase.table("reports").select("*").execute()
        reports = resp.data
        total = len(reports)

        return {
            "total_reports": total,
            "verified_hazard": sum(1 for r in reports if r.get("isverified") is True),
            "verified_not_hazard": sum(1 for r in reports if r.get("isverified") is False),
            "pending_verification": sum(1 for r in reports if r.get("isverified") is None),
            "reports_with_images": sum(1 for r in reports if r.get("image_url")),
            "severity_distribution": _count_field(reports, "severity", "unclassified"),
            "hazard_type_distribution": _count_field(reports, "hazard_type", "unknown"),
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


def _count_field(reports, field, default):
    counts = {}
    for r in reports:
        val = r.get(field) or default
        counts[val] = counts.get(val, 0) + 1
    return counts


# -------------------------
# Combined CNN + NLP Analysis
# -------------------------
@app.post("/api/analysis/run")
def run_full_analysis():
    """Run both CNN (images) and NLP (text) on all reports. Updates Supabase."""
    try:
        resp = supabase.table("reports").select("id, image_url, description, isverified, severity").execute()
        reports = resp.data
        results = []

        for report in reports:
            rid = report.get("id")
            image_url = report.get("image_url")
            description = report.get("description") or ""
            update_payload = {}
            result_entry = {"id": rid}

            # --- CNN: classify image ---
            if image_url and cnn_model is not None:
                cnn_result = classify_image(image_url)
                result_entry["cnn"] = cnn_result
                if cnn_result.get("is_hazard") is not None:
                    update_payload["isverified"] = cnn_result["is_hazard"]
            elif image_url:
                result_entry["cnn"] = {"skipped": True, "reason": "CNN model not loaded"}
            else:
                result_entry["cnn"] = {"skipped": True, "reason": "no image"}

            # --- NLP: classify text ---
            if description.strip() and nlp_service.is_nlp_ready():
                nlp_result = nlp_service.classify_severity(description)
                result_entry["nlp"] = nlp_result
                if nlp_result.get("severity") and nlp_result["severity"] != "Not an ocean hazard":
                    update_payload["severity"] = nlp_result["severity"]
                    if nlp_result.get("severity_score"):
                        update_payload["severity_score"] = nlp_result["severity_score"]
            elif description.strip():
                result_entry["nlp"] = {"skipped": True, "reason": "NLP models not loaded"}
            else:
                result_entry["nlp"] = {"skipped": True, "reason": "no description"}

            # --- Update Supabase ---
            if update_payload and rid:
                supabase.table("reports").update(update_payload).eq("id", rid).execute()
                result_entry["updated"] = True
            else:
                result_entry["updated"] = False

            results.append(result_entry)

        cnn_classified = sum(1 for r in results if r.get("cnn", {}).get("is_hazard") is not None)
        nlp_classified = sum(1 for r in results if r.get("nlp", {}).get("is_hazard") is not None)
        hazards_cnn = sum(1 for r in results if r.get("cnn", {}).get("is_hazard") is True)

        return {
            "message": f"Analysis complete. CNN: {cnn_classified}, NLP: {nlp_classified} reports classified.",
            "total_processed": len(reports),
            "cnn_classified": cnn_classified,
            "nlp_classified": nlp_classified,
            "hazards_detected_cnn": hazards_cnn,
            "results": results,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# -------------------------
# Single Report Analysis
# -------------------------
@app.post("/api/analysis/report/{report_id}")
def analyze_single_report(report_id: int):
    """Run both CNN + NLP on a single report."""
    try:
        resp = supabase.table("reports").select("*").eq("id", report_id).execute()
        if not resp.data:
            raise HTTPException(status_code=404, detail="Report not found")

        report = resp.data[0]
        image_url = report.get("image_url")
        description = report.get("description") or ""
        update_payload = {}

        # CNN
        cnn_result = None
        if image_url and cnn_model is not None:
            cnn_result = classify_image(image_url)
            if cnn_result.get("is_hazard") is not None:
                update_payload["isverified"] = cnn_result["is_hazard"]

        # NLP
        nlp_result = None
        if description.strip() and nlp_service.is_nlp_ready():
            nlp_result = nlp_service.classify_severity(description)
            if nlp_result.get("severity") and nlp_result["severity"] != "Not an ocean hazard":
                update_payload["severity"] = nlp_result["severity"]
                if nlp_result.get("severity_score"):
                    update_payload["severity_score"] = nlp_result["severity_score"]

        if update_payload:
            supabase.table("reports").update(update_payload).eq("id", report_id).execute()

        return {
            "report_id": report_id,
            "cnn": cnn_result,
            "nlp": nlp_result,
            "updated_fields": list(update_payload.keys()),
        }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# -------------------------
# NLP-only endpoint
# -------------------------
@app.post("/api/analysis/nlp/classify")
def classify_text_endpoint(payload: dict):
    """Classify arbitrary text with NLP pipeline."""
    if not nlp_service.is_nlp_ready():
        raise HTTPException(status_code=503, detail="NLP models not loaded")

    text = payload.get("text", "")
    if not text.strip():
        raise HTTPException(status_code=400, detail="No text provided")

    result = nlp_service.classify_severity(text)
    return result


# -------------------------
# Supabase DB Webhook Handler
# -------------------------
@app.post("/api/webhook/report-created")
async def webhook_report_created(payload: dict):
    """
    Called by Supabase Database Webhook on INSERT to reports table.
    Payload format: { type: "INSERT", table: "reports", record: {...}, ... }
    Automatically runs CNN + NLP on the new report.
    """
    try:
        record = payload.get("record") or {}
        report_id = record.get("id")

        if not report_id:
            return {"status": "skipped", "reason": "no report id in payload"}

        # Run analysis on the new report
        result = analyze_single_report(report_id)
        return {"status": "analyzed", "report_id": report_id, "result": result}

    except Exception as e:
        # Don't fail the webhook - log and return success
        print(f"Webhook analysis error for report: {e}")
        return {"status": "error", "error": str(e)}


if __name__ == "__main__":
    import uvicorn
    port = int(os.getenv("PORT", 8000))
    uvicorn.run(app, host="0.0.0.0", port=port)
