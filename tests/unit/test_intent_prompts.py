from prompts import INTENT_CLASSIFIER_PROMPT, SHOPASSIST_SYSTEM_PROMPT


def test_catalog_recommendations_are_explicitly_database_queries():
    prompt = INTENT_CLASSIFIER_PROMPT
    assert 'to "database_query"' in prompt
    assert "Need suggestions for shoes for sporting" in prompt
    assert 'category "Shoes"' in prompt
    assert "price_lt=null" in prompt
    assert "Never use web search" in prompt


def test_main_llm_is_limited_to_general_advice_and_concise_complete_replies():
    assert 'Use "main_llm" only for general shopping knowledge' in INTENT_CLASSIFIER_PROMPT
    assert "under 100 words" in SHOPASSIST_SYSTEM_PROMPT
    assert "Never claim that you searched the web" in SHOPASSIST_SYSTEM_PROMPT
