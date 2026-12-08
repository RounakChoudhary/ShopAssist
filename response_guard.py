def complete_response_text(choice) -> str | None:
    """Return a complete model answer, never a token-limit-truncated fragment."""
    if getattr(choice, "finish_reason", None) == "length":
        return None
    message = getattr(choice, "message", None)
    content = getattr(message, "content", None)
    if not isinstance(content, str) or not content.strip():
        return None
    return content.strip()
