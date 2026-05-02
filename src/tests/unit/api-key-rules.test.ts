import test from "node:test";
import assert from "node:assert/strict";
import { detect } from "../helpers/test-helpers";

test("openai key rule detects leaked keys", () => {
  const matches = detect(
    "api-key-leak-openai-key-pattern",
    "const apiKey = 'sk-abcdefghijklmnopqrstuvwxyzABCDE';"
  );
  assert.ok(matches.length >= 1);
});

test("openai key rule suppresses masked values", () => {
  const matches = detect(
    "api-key-leak-openai-key-pattern",
    "const apiKey = 'sk-abcdefghijklmnopqrstuvwxyzABCDE redacted';"
  );
  assert.equal(matches.length, 0);
});

test("aws access key rule detects contextual aws keys", () => {
  const matches = detect(
    "api-key-leak-aws-access-key-pattern",
    "const awsAccessKey = 'AKIA1234567890ABCDEF';"
  );
  assert.ok(matches.length >= 1);
});

test("aws access key rule ignores uncontextualized tokens", () => {
  const matches = detect(
    "api-key-leak-aws-access-key-pattern",
    "const id = 'AKIA1234567890ABCDEF';"
  );
  assert.equal(matches.length, 0);
});
