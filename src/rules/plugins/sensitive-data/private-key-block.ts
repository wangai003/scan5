import { clampConfidence, isLikelyExampleText, runRegex } from "../../helpers";
import type { SecurityRule } from "../../types";

const PATTERN = /-----BEGIN (RSA|EC|DSA|OPENSSH|PGP) PRIVATE KEY-----/g;

export const privateKeyBlockRule: SecurityRule = {
  id: "sensitive-data-private-key-block",
  name: "Private Key Block",
  description: "Detects embedded private key blocks that should never appear in source files.",
  category: "sensitive-data",
  severity: "critical",
  requiresAnyTerms: ["private key", "begin", "rsa", "openssh", "pgp"],
  fixSuggestion:
    "Remove private keys from source control, rotate compromised keys, and load secrets from a secure vault.",
  detect(context) {
    const raw = runRegex(PATTERN, context);
    return raw
      .map((match) => {
        const line = context.getLineFromOffset(match.start).text;
        if (isLikelyExampleText(line)) {
          return null;
        }
        return {
          ...match,
          confidence: clampConfidence(0.97),
        };
      })
      .filter((value): value is NonNullable<typeof value> => value !== null);
  },
};
