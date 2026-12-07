from pathlib import Path

from rag.loader import get_policy_files


def test_get_policy_files_reads_top_level_markdown_only(tmp_path):
    (tmp_path / "policy.md").write_text("# Policy", encoding="utf-8")
    (tmp_path / "notes.txt").write_text("Text source", encoding="utf-8")
    draft_folder = tmp_path / "drafts"
    draft_folder.mkdir()
    (draft_folder / "draft.md").write_text("# Draft", encoding="utf-8")

    assert get_policy_files(tmp_path) == [tmp_path / "policy.md"]
