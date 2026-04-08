"""
NLP Service for Ocean Hazard Text Classification
Extracted from nlp.ipynb - classifies report descriptions for
hazard detection, severity, and location extraction.
"""

import re
import html
import os
import logging

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

# -------------------------
# Lazy-loaded models (loaded on first use)
# -------------------------
_embed_model = None
_classifier = None
_literal_clf = None
_nlp_spacy = None
_hazard_embeddings = None
_template_embeddings = None
_models_loaded = False

# -------------------------
# Hazard keywords
# -------------------------
OCEAN_HAZARD_KEYWORDS = [
    "ocean hazard", "marine hazard", "coastal hazard", "sea hazard",
    "abnormal sea", "abnormal ocean", "abnormal tide", "dangerous sea", "rough sea",
    "tsunami", "tidal wave", "seismic sea wave", "submarine earthquake",
    "tsunami alert", "tsunami warning", "tsunami surge", "tsunami waves",
    "storm surge", "hurricane surge", "cyclone surge", "typhoon surge", "surge flood",
    "coastal flooding", "coastal inundation", "coastal submersion", "flooded coast",
    "high tide flood", "marine flooding", "ocean flooding", "seawater intrusion",
    "high waves", "rogue wave", "monster wave", "ocean swell", "sea swell",
    "dangerous waves", "huge waves", "wave inundation", "storm waves",
    "coastal current", "rip current", "rip tide", "undertow", "longshore current",
    "dangerous current", "fast-moving current", "marine current",
    "king tide", "strong tide", "spring tide", "tidal bore", "rising tide",
    "coastal erosion", "shoreline erosion", "beach erosion",
    "sea level rise", "rising sea",
    "floating debris", "marine debris", "navigation hazard",
    "marine warning", "ocean alert", "coastal alert", "beach hazard statement",
    "rip current warning", "tsunami watch", "storm surge watch", "high surf advisory",
    "beach closed", "swimming prohibited", "evacuation order", "life-threatening waves",
    "drowning risk", "hazardous beach conditions",
    "crazy waves", "killer wave", "ocean acting weird", "sea looks angry", "strange tide",
    "waves pulling people", "water rushing in", "freak wave",
]

HAZARD_CONCEPTS = [
    "There is a tsunami warning",
    "Storm surge expected on the coast",
    "Dangerous rip currents reported",
    "High tide flooding near beaches",
    "Waves are extremely rough",
    "Alerta de tsunami en la costa",
    "May babala ng tsunami",
    "सुनामी की चेतावनी जारी की गई है",
    "Alerte de vague géante",
    "津波警報が発令されました",
]

SEVERITY_TEMPLATES = {
    "High severity ocean hazard": [
        "Tsunami caused widespread coastal destruction",
        "Storm surge flooded entire coastal towns",
        "Abnormally high waves damaged infrastructure and caused fatalities",
    ],
    "Medium severity ocean hazard": [
        "Storm surge expected to cause moderate flooding",
        "Tsunami warning issued after offshore earthquake",
        "Strong rip currents along beaches with injury reports",
    ],
    "Low severity ocean hazard": [
        "High tide and coastal current advisory issued",
        "Waves expected to be higher than usual, swimming not advised",
        "Minor coastal flooding expected due to sea level anomaly",
    ],
}

NEGATION_WORDS = ["no", "not", "without", "sin", "kein", "无", "不要", "pas", "aucun"]

URL_PATTERN = re.compile(r"https?://\S+")
_hazard_pattern = r"|".join([re.escape(k) for k in OCEAN_HAZARD_KEYWORDS])
_negation_pattern = r"\b(" + r"|".join(NEGATION_WORDS) + r")\s+(" + _hazard_pattern + r")\b"
NEGATION_PATTERNS = re.compile(_negation_pattern, flags=re.IGNORECASE)


def load_nlp_models():
    """Load all NLP models. Call once at startup."""
    global _embed_model, _classifier, _literal_clf, _nlp_spacy
    global _hazard_embeddings, _template_embeddings, _models_loaded

    if _models_loaded:
        return True

    try:
        from sentence_transformers import SentenceTransformer
        from transformers import pipeline

        logger.info("Loading sentence-transformers model...")
        _embed_model = SentenceTransformer("sentence-transformers/paraphrase-multilingual-MiniLM-L12-v2")

        logger.info("Loading zero-shot classifier...")
        _classifier = pipeline("zero-shot-classification", model="joeddav/xlm-roberta-large-xnli")

        logger.info("Loading spacy model...")
        import spacy
        try:
            _nlp_spacy = spacy.load("en_core_web_sm")
        except OSError:
            logger.warning("spacy en_core_web_sm not found. Location extraction disabled.")
            _nlp_spacy = None

        # Optional: load literal/figurative classifier
        literal_clf_path = os.getenv("LITERAL_CLF_PATH", "./literal_figurative_clf.pkl")
        if os.path.exists(literal_clf_path):
            import joblib
            _literal_clf = joblib.load(literal_clf_path)
            logger.info(f"Loaded literal/figurative classifier from {literal_clf_path}")
        else:
            _literal_clf = None
            logger.info("Literal/figurative classifier not found (optional). Skipping.")

        # Pre-compute embeddings
        logger.info("Computing hazard concept embeddings...")
        _hazard_embeddings = _embed_model.encode(HAZARD_CONCEPTS, convert_to_tensor=True)

        _template_embeddings = {}
        for sev, sents in SEVERITY_TEMPLATES.items():
            _template_embeddings[sev] = _embed_model.encode(sents, convert_to_tensor=True)

        _models_loaded = True
        logger.info("All NLP models loaded successfully.")
        return True

    except Exception as e:
        logger.error(f"Failed to load NLP models: {e}")
        _models_loaded = False
        return False


def is_nlp_ready() -> bool:
    return _models_loaded


def clean_text(text: str) -> tuple:
    """Clean text for analysis."""
    text = html.unescape(text)
    text = re.sub(r"^RT\s+@[\w_]+:\s*", "", text, flags=re.IGNORECASE)
    urls = URL_PATTERN.findall(text)
    text = URL_PATTERN.sub(" ", text)
    mentions = re.findall(r"@\w+", text)
    text = re.sub(r"@\w+", " ", text)
    text = re.sub(r"(?!#)[^\w\s']", " ", text)
    text = re.sub(r"\s+", " ", text).strip()
    return text.lower(), {"has_url": bool(urls), "mentions": len(mentions)}


def is_ocean_hazard(text: str, sem_threshold: float = 0.35) -> tuple:
    """Check if text is about an ocean hazard using keywords + semantic similarity."""
    from sentence_transformers import util

    text_clean, meta = clean_text(text)

    if NEGATION_PATTERNS.search(text_clean):
        return False, {"reason": "negation_detected"}

    keyword_match = any(
        re.search(r"\b" + re.escape(kw) + r"\b", text_clean)
        for kw in OCEAN_HAZARD_KEYWORDS
    )

    text_emb_np = _embed_model.encode([text_clean], convert_to_numpy=True)
    sem_sim = util.cos_sim(text_emb_np, _hazard_embeddings).max().item()
    sem_match = sem_sim >= sem_threshold

    if not (keyword_match or sem_match):
        return False, {
            "reason": "no_match",
            "semantic_sim": round(sem_sim, 2),
        }

    # Optional literal/figurative check
    if _literal_clf is not None:
        pca_object = _literal_clf["pca"]
        model_object = _literal_clf["model"]
        text_emb_transformed = pca_object.transform(text_emb_np)
        literal_prob = model_object.predict_proba(text_emb_transformed)[0][1]
        if literal_prob < 0.5:
            return False, {"reason": "figurative_detected", "literal_prob": round(literal_prob, 2)}

    return True, {
        "reason": "hazard_detected",
        "keyword_match": keyword_match,
        "semantic_sim": round(sem_sim, 2),
    }


def classify_severity(text: str, zero_shot_threshold: float = 0.55, sim_threshold: float = 0.4) -> dict:
    """
    Classify a single text for ocean hazard severity.
    Returns: {is_hazard, severity, severity_score, location, method, details}
    """
    from sentence_transformers import util

    if not _models_loaded:
        return {
            "is_hazard": False,
            "severity": "unclassified",
            "severity_score": 0.0,
            "location": None,
            "method": None,
            "error": "NLP models not loaded",
        }

    # Step 1: Check if it's an ocean hazard
    hazard_detected, details = is_ocean_hazard(text, sem_threshold=sim_threshold)

    if not hazard_detected:
        return {
            "is_hazard": False,
            "severity": "Not an ocean hazard",
            "severity_score": 0.0,
            "location": extract_location(text),
            "method": None,
            "details": details,
        }

    # Step 2: Zero-shot severity classification
    candidate_labels = [
        "Low severity ocean hazard",
        "Medium severity ocean hazard",
        "High severity ocean hazard",
    ]
    zs = _classifier(text, candidate_labels)
    best_label = zs["labels"][0]
    best_score = zs["scores"][0]

    severity_label = "Unclassified"
    severity_score = 0.0
    method = None

    if best_score >= zero_shot_threshold:
        severity_label = best_label
        severity_score = round(best_score * 100, 2)
        method = "zero-shot"
    else:
        # Fallback: semantic similarity with templates
        text_emb = _embed_model.encode(text, convert_to_tensor=True)
        best_sim, best_sim_label = -1, None
        for sev, emb in _template_embeddings.items():
            sim = util.cos_sim(text_emb, emb).max().item()
            if sim > best_sim:
                best_sim = sim
                best_sim_label = sev
        if best_sim >= sim_threshold:
            severity_label = best_sim_label
            severity_score = round(best_sim * 100, 2)
            method = "semantic-similarity"
        else:
            # Final fallback: sentiment
            try:
                from textblob import TextBlob
                polarity = TextBlob(text).sentiment.polarity
                severity_score = round(abs(polarity) * 10, 2)
                method = "sentiment-fallback"
            except Exception:
                severity_score = 5.0
                method = "default-fallback"

    return {
        "is_hazard": True,
        "severity": severity_label,
        "severity_score": severity_score,
        "location": extract_location(text),
        "method": method,
        "details": details,
    }


def extract_location(text: str) -> str | None:
    """Extract geographic location from text using spacy NER."""
    if _nlp_spacy is None:
        return None
    try:
        doc = _nlp_spacy(text)
        locations = [ent.text for ent in doc.ents if ent.label_ in ["GPE", "LOC"]]
        return ", ".join(locations) if locations else None
    except Exception:
        return None


def classify_batch(texts: list[str]) -> list[dict]:
    """Classify a batch of texts."""
    return [classify_severity(text) for text in texts]
