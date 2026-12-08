import json

from fastapi import HTTPException
from config import client, LLM_MODEL
from prompts import INTENT_CLASSIFIER_PROMPT
from session_store import trim_history

VALID_INTENTS = {
    "greetings",
    "database_query",
    "policy_query",
    "main_llm",
    "irrelevant",
}


async def classify_intent(user_message: str, conversation_history: list[dict] | None = None) -> dict:
    """Classify intent; fail closed instead of silently routing errors to the LLM."""
    raw_content = None
    try:
        trimmed = trim_history(conversation_history, max_turns=2)
        messages = [
            {"role": "system", "content": INTENT_CLASSIFIER_PROMPT},
            *trimmed,
            {"role": "user", "content": user_message},
        ]

        guard_response = await client.chat.completions.create(
            model=LLM_MODEL,
            messages=messages,
            temperature=0.2,
            max_tokens=240,
            response_format={"type": "json_object"},
        )
        raw_content = guard_response.choices[0].message.content
        guard_data = json.loads(raw_content)
    except json.JSONDecodeError as exc:
        print(f"[DEV WARNING] Gatekeeper returned invalid JSON: {exc} | Content: {raw_content}")
        raise HTTPException(
            status_code=502,
            detail="Intent classification returned an invalid response. Please retry.",
        ) from exc
    except HTTPException:
        raise
    except Exception as exc:
        print(f"[DEV ERROR] Gatekeeper system-level failure: {type(exc).__name__}: {exc}")
        raise HTTPException(
            status_code=502,
            detail="Intent classification is temporarily unavailable. Please retry.",
        ) from exc

    if not isinstance(guard_data, dict) or guard_data.get("intent") not in VALID_INTENTS:
        print(f"[DEV WARNING] Gatekeeper returned an unsupported intent: {guard_data!r}")
        raise HTTPException(
            status_code=502,
            detail="Intent classification returned an unsupported response. Please retry.",
        )

        VALID_INTENTS = {
            "greetings",
            "database_query",
            "policy_query",
            "main_llm",
            "irrelevant"
        }

        if guard_data.get("intent") not in VALID_INTENTS:
            guard_data["intent"] = "main_llm"
            guard_data["confidence"] = "low"

        return guard_data

    except json.JSONDecodeError as json_err:
        print(f"[DEV WARNING] Gatekeeper JSON broken: {str(json_err)} | Content: {raw_content}")
        return {"intent": "main_llm", "confidence": "low", "reason": "JSON decode failure"}

    except Exception as e:
        print(f"[DEV ERROR] Gatekeeper system level crash: {str(e)}")
        return {"intent": "main_llm", "confidence": "low", "reason": "Upstream service failure"}
