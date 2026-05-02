import test from "node:test";
import assert from "node:assert/strict";
import { detect } from "../helpers/test-helpers";

test("innerHTML rule detects unsanitized ai output assignment", () => {
  const matches = detect(
    "unsafe-output-innerhtml-ai-output",
    "element.innerHTML = modelResponse;"
  );
  assert.ok(matches.length >= 1);
});

test("innerHTML rule suppresses sanitized content", () => {
  const matches = detect(
    "unsafe-output-innerhtml-ai-output",
    "element.innerHTML = DOMPurify.sanitize(modelResponse);"
  );
  assert.equal(matches.length, 0);
});

test("dynamic execution rule detects model-controlled eval", () => {
  const matches = detect(
    "unsafe-output-dynamic-exec-ai-output",
    "eval(modelResponse);"
  );
  assert.ok(matches.length >= 1);
});

test("dynamic execution rule ignores non-ai eval", () => {
  const matches = detect(
    "unsafe-output-dynamic-exec-ai-output",
    "eval(userInput);"
  );
  assert.equal(matches.length, 0);
});
