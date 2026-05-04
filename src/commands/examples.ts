export function printExamples(): void {
  const examples = [
    "AI Guard examples",
    "",
    "Quick local scan:",
    "  ai-guard scan ./src",
    "",
    "Generate HTML audit report:",
    "  ai-guard scan ./src --html reports/scan-report.html",
    "",
    "Scan only a subdirectory:",
    "  ai-guard scan ./repo --subdir packages/security",
    "",
    "Scan a public GitHub repository:",
    "  ai-guard scan https://github.com/owner/repo",
    "",
    "Scan specific branch and subdirectory on GitHub:",
    "  ai-guard scan https://github.com/owner/repo --ref main --subdir src",
    "",
    "Sign in with GitHub and scan from your repo list:",
    "  ai-guard auth login",
    "  ai-guard scan-github",
    "",
    "Use a custom token environment variable for private repos:",
    "  ai-guard scan https://github.com/owner/private-repo --github-token-env TEAM_GH_TOKEN",
    "",
    "Enable verbose diagnostics:",
    "  ai-guard --verbose scan ./src",
  ];

  process.stdout.write(`${examples.join("\n")}\n`);
}

export function printQuickstart(): void {
  const lines = [
    "AI Guard quickstart (<60 seconds)",
    "",
    "1) Install dependencies:",
    "   npm install",
    "",
    "2) Build the CLI:",
    "   npm run build",
    "",
    "3) Run your first scan:",
    "   node dist/cli.js scan ./src",
    "",
    "Optional: generate a professional HTML report:",
    "   node dist/cli.js scan ./src --html reports/scan-report.html",
    "",
    "Need more usage examples?",
    "   node dist/cli.js examples",
  ];

  process.stdout.write(`${lines.join("\n")}\n`);
}
