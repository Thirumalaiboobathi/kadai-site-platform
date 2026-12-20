import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
from textclean import strip_thinking

def test_block():
    assert strip_thinking("<thinking>secret plan</thinking>Done!") == "Done!"
def test_multiline_and_case():
    assert strip_thinking("<THINKING>\nx\ny\n</Thinking>\n\nOffer added.") == "Offer added."
def test_unclosed():
    assert strip_thinking("Hi <thinking>never closed...") == "Hi"
def test_stray_and_response_tags():
    assert strip_thinking("</thinking><response>Ok</response>") == "Ok"
def test_none_and_plain():
    assert strip_thinking(None) == "" and strip_thinking("வணக்கம்") == "வணக்கம்"
def test_spaced_tag():
    assert strip_thinking("< thinking >x</ thinking >Y") == "Y"
