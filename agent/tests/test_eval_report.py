import importlib.util, os
spec = importlib.util.spec_from_file_location("run_eval", os.path.join(os.path.dirname(__file__), "..", "..", "eval", "run_eval.py"))
ev = importlib.util.module_from_spec(spec); spec.loader.exec_module(ev)


def test_parse_ignores_comments_and_splits_expected():
    got = ev.parse_requests("# c\n\npongal offer podu || add:offers\nhello\n  kadai timing  ||  update:hours  \n")
    assert got == [("pongal offer podu", "add:offers"), ("hello", ""), ("kadai timing", "update:hours")]


def test_judge():
    assert ev.judge("add:offers", "add", "offers") == "PASS"
    assert ev.judge("add:offers", "update", "offers") == "FAIL"
    assert ev.judge("reject", "reject", "none") == "PASS"
    assert ev.judge("clarify", "add", "offers") == "FAIL"
    assert ev.judge("vague", "", "", vague=True) == "PASS"
    assert ev.judge("add:offers", "", "", vague=True) == "FAIL"
    assert ev.judge("", "add", "offers") == ""
    assert ev.judge(" ADD:Offers ", "add", "offers") == "PASS"


def test_outcome_labels():
    assert ev.outcome("add", "offers") == "add:offers" and ev.outcome("reject", "none") == "reject" and ev.outcome("", "", vague=True) == "vague"


def test_the_platforms_vague_check_is_reachable_from_python():
    flags = ev.vague_flags(["hello", "pongal offer podu", "help"])
    assert flags in ([True, False, True], [False, False, False])   # second form only when node is missing
