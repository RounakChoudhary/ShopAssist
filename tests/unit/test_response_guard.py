from types import SimpleNamespace

from response_guard import complete_response_text


def test_returns_trimmed_complete_answer_when_model_stops_normally():
    choice = SimpleNamespace(
        finish_reason="stop",
        message=SimpleNamespace(content="  Concise answer.  "),
    )

    assert complete_response_text(choice) == "Concise answer."


def test_rejects_token_limit_truncated_answer():
    choice = SimpleNamespace(
        finish_reason="length",
        message=SimpleNamespace(content="This sentence was cut off"),
    )

    assert complete_response_text(choice) is None


def test_rejects_empty_or_missing_model_text():
    assert complete_response_text(SimpleNamespace(finish_reason="stop", message=None)) is None
    assert complete_response_text(
        SimpleNamespace(finish_reason="stop", message=SimpleNamespace(content="  "))
    ) is None
