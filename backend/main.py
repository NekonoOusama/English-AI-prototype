from dotenv import load_dotenv
import os
import json
import re
import uuid
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from openai import OpenAI

# ───────────────────────────────────────────
# Load API Key
# ───────────────────────────────────────────
load_dotenv()
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")

if not OPENAI_API_KEY:
    raise RuntimeError("OPENAI_API_KEY not set")

client = OpenAI(api_key=OPENAI_API_KEY)

# ───────────────────────────────────────────
# App Setup
# ───────────────────────────────────────────
app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ───────────────────────────────────────────
# Constants
# ───────────────────────────────────────────
ALLOWED_TAGS = {
    "be_verb",
    "present_simple",
    "past_simple",
    "present_perfect",
    "future",
    "passive",
    "preposition",
    "article",
}

LEVEL_PROMPTS = {
    "elementary": "Generate VERY easy English grammar questions for Japanese elementary school students. Use simple vocabulary.",
    "junior": "Generate English grammar questions for Japanese junior high school students (CEFR A1–A2).",
    "senior": "Generate English grammar questions for Japanese high school students (CEFR B1). Avoid too difficult grammar."
}

# ───────────────────────────────────────────
# Request Models
# ───────────────────────────────────────────
class TestRequest(BaseModel):
    difficulty: str
    grammar_tag: str | None = None

class ReviewRequest(BaseModel):
    difficulty: str
    grammar_tag: str
    base_examples: list[str]  # 間違えた問題の text を渡す

# ───────────────────────────────────────────
# Root
# ───────────────────────────────────────────
@app.get("/")
def root():
    return {"message": "server running"}

# ───────────────────────────────────────────
# Normal Test Generator (STEP1)
# ───────────────────────────────────────────
@app.post("/api/generate_test")
async def generate_test(req: TestRequest):
    try:
        base_prompt = LEVEL_PROMPTS.get(req.difficulty, LEVEL_PROMPTS["junior"])

        if req.grammar_tag and req.grammar_tag in ALLOWED_TAGS:
            base_prompt += f" Focus ONLY on {req.grammar_tag} grammar."

        system_prompt = (
            base_prompt +
            " Return ONLY JSON in this format: "
            "{\"questions\": [{"
            "\"text\": \"...\", "
            "\"choices\": [\"...\"], "
            "\"correct_answer\": \"...\", "
            "\"explanation\": \"文法ポイント：〜。この文では〜だから、この形になります。\", "
            "\"grammar_tag\": \"one of: be_verb, present_simple, past_simple, present_perfect, future, passive, preposition, article\""
            "}]}."
            " Do NOT include ``` blocks."
            " The explanation MUST match the grammar_tag exactly."
            " Choices must be meaningful English words or phrases."
        )

        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": "Generate 5 multiple-choice grammar questions. JSON only."}
            ]
        )

        raw = response.choices[0].message.content.strip()
        match = re.search(r"\{.*\}", raw, re.S)
        if not match:
            raise ValueError("JSON not found")

        data = json.loads(match.group(0))
        questions = data.get("questions", [])

        return {"questions": _clean_questions(questions)}

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ───────────────────────────────────────────
# Review Test Generator (STEP2)
# ───────────────────────────────────────────
@app.post("/api/generate_review")
async def generate_review(req: ReviewRequest):
    try:
        if req.grammar_tag not in ALLOWED_TAGS:
            raise ValueError("Invalid grammar_tag")

        base_prompt = LEVEL_PROMPTS.get(req.difficulty, LEVEL_PROMPTS["junior"])

        examples_text = "\n".join(
            f"- {t}" for t in req.base_examples[:5]
        )

        system_prompt = (
            base_prompt +
            f" Focus ONLY on {req.grammar_tag} grammar."
            " Generate NEW questions similar in structure to the examples below,"
            " but do NOT reuse the same sentences or answers.\n\n"
            f"Examples:\n{examples_text}\n\n"
            " Return ONLY JSON in this format: "
            "{\"questions\": [{"
            "\"text\": \"...\", "
            "\"choices\": [\"...\"], "
            "\"correct_answer\": \"...\", "
            "\"explanation\": \"文法ポイント：〜。この文では〜だから、この形になります。\", "
            "\"grammar_tag\": \"one of: be_verb, present_simple, past_simple, present_perfect, future, passive, preposition, article\""
            "}]}."
            " Do NOT include ``` blocks."
            " The explanation MUST match the grammar_tag exactly."
        )

        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": "Generate 5 NEW grammar questions. JSON only."}
            ]
        )

        raw = response.choices[0].message.content.strip()
        match = re.search(r"\{.*\}", raw, re.S)
        if not match:
            raise ValueError("JSON not found")

        data = json.loads(match.group(0))
        questions = data.get("questions", [])

        return {"questions": _clean_questions(questions)}

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))

# ───────────────────────────────────────────
# Helpers
# ───────────────────────────────────────────
def _clean_questions(questions):
    cleaned = []

    for q in questions:
        choices = q.get("choices", [])
        if all(isinstance(c, str) and c.strip() in ["A", "B", "C", "D"] for c in choices):
            continue

        tag = q.get("grammar_tag")
        if tag not in ALLOWED_TAGS:
            q["grammar_tag"] = "unknown"

        q["id"] = str(uuid.uuid4())
        cleaned.append(q)

    return cleaned[:5] or [_fallback_question()]

def _fallback_question():
    return {
        "id": str(uuid.uuid4()),
        "text": "She is a student.",
        "choices": [
            "She is a student.",
            "She are a student.",
            "She am a student.",
            "She be a student."
        ],
        "correct_answer": "She is a student.",
        "explanation": "文法ポイント：be動詞。主語が三人称単数なので is を使います。",
        "grammar_tag": "be_verb"
    }
