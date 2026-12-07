import random
from fastapi import HTTPException
from config import client, GREETING_RESPONSES
from prompts import SHOPASSIST_SYSTEM_PROMPT
from query_builder import has_catalog_filter, normalize_filters, run_query
from rag.policy_service import answer_policy_query
from session_store import trim_history
from response_guard import complete_response_text

async def handle_routing(intent_data: dict, user_message: str, conversation_history: list[dict] | None = None) -> dict:
    intent = intent_data.get("intent")
    confidence = intent_data.get("confidence", "high")

    # if the gatekeeper has low confidence, we choose to route to the main_llm for ensuring that ambiguous queries receive accurate responses
    if confidence == "low" and intent not in {"main_llm", "database_query"}:
        print(f"[DEV LOG] Low confidence detected on '{intent}'. Falling back to main_llm execution.")
        intent = "main_llm"

    # Route 1: Irrelevant Refusal
    if intent == "irrelevant":
        return {
            "response": "I'm here to help you shop! I can't assist with that request, but I can help you find products, compare options, or answer questions about shopping."
        }

    # Route 2: Static Greetings
    elif intent == "greetings":
        return {"response": random.choice(GREETING_RESPONSES)}

    # Route 3: Policy RAG Search
    elif intent == "policy_query":
        print("[DEV LOG] Routing to Policy RAG Branch...")
        try:
            return await answer_policy_query(user_message)
        except Exception as policy_err:
            print(f"[DEV ERROR] Policy query failed: {str(policy_err)}")
            raise HTTPException(status_code=502, detail="Policy information service unavailable.")

    # Route 4: Database Search
    elif intent == "database_query":
        print("[DEV LOG] Routing directly to Database Branch...")
        raw_params = intent_data.get("filters")
        try:
            params = normalize_filters(raw_params)
            if not has_catalog_filter(params):
                return {"response": "I can only recommend items that I can verify in the product catalog. I couldn't identify a specific catalog match for that request—could you name the item or category you want?"}
            rows = run_query(params)
            print(f"params: {params}")

        except ValueError as filter_err:
            print(f"[DEV WARNING] Invalid database filters from classifier: {filter_err}")
            return {"response": "I couldn't interpret the product filters reliably. Could you restate the item, category, and any price range?"}
        except Exception as db_err:
            print(f"[DEV ERROR] Database query execution failed: {type(db_err).__name__}: {db_err}")
            raise HTTPException(status_code=503, detail="Product catalog is temporarily unavailable.")

        if not rows:
            return {"response": "I couldn't find any matching in-stock items in the product catalog, so I can't recommend that item as available. Want to try a different item or adjust the filters?"}

        # Format rows into a plain, scannable reply — no LLM call needed for this branch
        lines = []
        for row in rows:
            line = f"- {row['product_name']} ({row['category']}) — price {row['price']}"
            if row.get("stock_quantity") is not None:
                line += f", {row['stock_quantity']} in stock"
            if row.get("rating") is not None:
                line += f", {row['rating']}★ ({row.get('num_reviews', 0)} reviews)"
            lines.append(line)

        return {"response": "\n".join(lines)}

    # Route 5: Main Reasoning LLM Agent
    else:
        try:
            print("[DEV LOG] Invoking Main Shopping LLM Execution...")

            # only route that actually needs history — greetings/irrelevant/db
            # lookups don't benefit from it and we don't want to pay tokens for it
            recent_turns = trim_history(conversation_history, max_turns=6)

            messages = [
                {"role": "system", "content": SHOPASSIST_SYSTEM_PROMPT},
                *recent_turns,
                {"role": "user", "content": user_message},
            ]

            response = await client.chat.completions.create(
                model="llama-3.1-8b-instant",
                messages=messages,
                temperature=0.4,
                max_tokens=300
            )
            answer = complete_response_text(response.choices[0])
            if answer is None:
                print("[DEV WARNING] Main LLM response hit its output-token limit or was empty.")
                return {"response": "I couldn't fit a complete answer in this reply. Please narrow your question or ask me to focus on one detail."}
            return {"response": answer}

        except Exception as llm_err:
            print(f"[DEV ERROR] Main Shopping LLM API Call Failed: {str(llm_err)}")
            raise HTTPException(status_code=502, detail="Shopping intelligence layer down.")