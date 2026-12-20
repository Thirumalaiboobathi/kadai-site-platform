import test from "node:test";
import assert from "node:assert/strict";
import { stripThinking } from "./thinking.ts";

test("removes a block", () => assert.equal(stripThinking("<thinking>plan</thinking>Done!"), "Done!"));
test("multiline, any case", () => assert.equal(stripThinking("<THINKING>\nx\n</Thinking>\n\nOffer added."), "Offer added."));
test("unclosed block is dropped to the end", () => assert.equal(stripThinking("Hi <thinking>never closed"), "Hi"));
test("stray tags", () => assert.equal(stripThinking("</thinking><response>Ok</response>"), "Ok"));
test("null and Tamil text", () => { assert.equal(stripThinking(null), ""); assert.equal(stripThinking("வணக்கம்"), "வணக்கம்"); });
