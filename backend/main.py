from dotenv import load_dotenv
import os
import json
import re
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from openai import OpenAI

# ───────────────────────────────────────────
# Load API Key
# ───────────────────────────────────────────
load_dotenv()
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY")

app = FastAPI()

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

client = OpenAI(api_key=OPENAI_API_KEY)

@app.get("/")
def root():
    return {"message": "server running"}

@app.get("/ai-test")
async def ai_test():
    try:
        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[{"role": "user", "content": "Say hi from FastAPI!"}]
        )
        return {"reply": response.choices[0].message.content}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ───────────────────────────────────────────
# Request Body Model
# ───────────────────────────────────────────
class TestRequest(BaseModel):
    difficulty: str   # elementary | junior | senior


# ───────────────────────────────────────────
# Main Test Generator
# ───────────────────────────────────────────
@app.post("/api/generate_test")
async def generate_test(req: TestRequest):

    level_prompts = {
        "elementary": "Generate VERY easy English grammar questions for Japanese elementary school students. Use simple vocabulary. Avoid tricky grammar.",
        "junior": "Generate English grammar questions for Japanese junior high school students (CEFR A1–A2).",
        "senior": "Generate English grammar questions for Japanese high school students (CEFR B1). Avoid too difficult grammar."
    }

    difficulty_prompt = level_prompts.get(req.difficulty, level_prompts["junior"])

    try:
        # ───────────────────────────────────────────────
        # GPT に JSON ONLY を強制して依頼
        # ───────────────────────────────────────────────
        response = client.chat.completions.create(
            model="gpt-4o-mini",
            messages=[
                {
                    "role": "system",
                    "content":
                        difficulty_prompt +
                        " Return ONLY JSON like this: "
                        "{\"questions\": [{"
                        "\"text\": \"...\", "
                        "\"choices\": [\"...\"], "
                        "\"correct_answer\": \"...\", "
                        "\"explanation\": \"Explain briefly in Japanese why this is the correct answer.\", "
                        "\"grammar_tag\": \"one of: be_verb, present_simple, past_simple, present_perfect, future, passive, preposition, article\""
                        "}]}."
                        " Do NOT include ``` blocks."
                        " The grammar_tag MUST be the most relevant grammar point for the question."
                        " Choices MUST be meaningful English words or phrases — NEVER just A, B, C, D."
                },


                {
                    "role": "user",
                    "content": "Generate 5 multiple-choice grammar questions. JSON only."
                }
            ]
        )

        raw = response.choices[0].message.content.strip()
        print("\nRAW GPT OUTPUT:\n", raw, "\n")

        # JSON抽出
        match = re.search(r"\{.*\}", raw, re.S)
        if not match:
            raise ValueError("JSON not found in GPT output")

        json_str = match.group(0)
        data = json.loads(json_str)

        # ルートがリストで返る場合への対応
        if isinstance(data, list):
            data = {"questions": data}

        questions = data.get("questions", [])

        # ───────────────────────────────────────────────
        # 不正な選択肢（A/B/C/D のみ）を除外
        # ───────────────────────────────────────────────
        cleaned = []
        for q in questions:
            choices = q.get("choices", [])
            # ４つ全部が A/B/C/D のとき削除
            if all(isinstance(c, str) and c.strip() in ["A", "B", "C", "D"] for c in choices):
                continue
            cleaned.append(q)

        # 最大5問に制限
        cleaned = cleaned[:5]

        return {"questions": cleaned}

    except Exception as e:
        print("🔥 ERROR:", e)
        raise HTTPException(status_code=500, detail=str(e))
