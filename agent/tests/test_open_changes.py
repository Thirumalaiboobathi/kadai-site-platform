import sys, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent.parent))
from policy import blocking_change_branches

pr = lambda ref, *labels: {"head": {"ref": ref}, "labels": [{"name": l} for l in labels]}


def test_an_open_change_blocks_a_new_one():
    assert blocking_change_branches([pr("change/pongal-1")]) == ["change/pongal-1"]


def test_preview_test_pull_requests_do_not_block_the_real_shop():
    assert blocking_change_branches([pr("change/x-1", "preview-test")]) == []


def test_other_pull_requests_are_ignored():
    assert blocking_change_branches([pr("ci-setup"), pr("kadai/undo-6"), pr("readme")]) == []


def test_mixed_list_only_reports_the_real_change():
    assert blocking_change_branches([pr("change/a", "preview-test"), pr("change/b"), pr("other")]) == ["change/b"]


def test_empty_and_odd_input_is_safe():
    assert blocking_change_branches(None) == [] and blocking_change_branches([{}, {"head": None}]) == []
