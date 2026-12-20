import test from "node:test";
import assert from "node:assert/strict";
import { plainText } from "./plain.ts";

test("markdown link becomes its text", () => assert.equal(plainText("See it [here](https://x.app/pr-3)."), "See it here."));
test("bold, code, heading", () => assert.equal(plainText("## Done\n**Offer** added in `offers.json`"), "Done\nOffer added in offers.json"));
test("null", () => assert.equal(plainText(null), ""));
