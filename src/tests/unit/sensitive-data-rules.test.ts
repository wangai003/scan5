import test from "node:test";
import assert from "node:assert/strict";
import { detect } from "../helpers/test-helpers";

test("private key rule detects private key markers", () => {
  const matches = detect(
    "sensitive-data-private-key-block",
    "const key = '-----BEGIN RSA PRIVATE KEY-----';"
  );
  assert.ok(matches.length >= 1);
});

test("private key rule suppresses example fixtures", () => {
  const matches = detect(
    "sensitive-data-private-key-block",
    "const sample = 'example -----BEGIN RSA PRIVATE KEY-----';"
  );
  assert.equal(matches.length, 0);
});

test("plaintext password rule detects hardcoded secrets", () => {
  const matches = detect(
    "sensitive-data-plaintext-password-assignment",
    "const creds = password='supersecret123';"
  );
  assert.ok(matches.length >= 1);
});

test("plaintext password rule ignores environment variable usage", () => {
  const matches = detect(
    "sensitive-data-plaintext-password-assignment",
    "const password = process.env.DB_PASSWORD;"
  );
  assert.equal(matches.length, 0);
});
