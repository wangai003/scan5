import sys

with open("src/sdk/ai-guard-sdk.ts", "r") as f:
    content = f.read()

OLD = (
    "      privacyControls: config?.privacyControls ?? {\n"
    "        piiScrubbingEnabled: true,\n"
    "        secretScrubbingEnabled: true,\n"
    "        redactionToken: \"[REDACTED]\",\n"
    "        retention: {\n"
    "          maxEntries: 10_000,\n"
    "          maxAgeMs: 7 * 24 * 60 * 60 * 1000,\n"
    "        },\n"
    "        accessControl: {\n"
    "          enforceTenantIsolation: true,\n"
    "          allowCrossTenantReadForAdmins: true,\n"
    "          tenantRoles: {},\n"
    "        },\n"
    "        maxLoggedStringLength: 512,\n"
    "      },\n"
    "    };\n"
    "\n"
    "      auditSink: config?.auditSink ?? new NoopAuditSink(),\n"
    "    };\n"
    "    this.privacyControls = new PrivacyControls(this.config.privacyControls);\n"
    "    // Production startup assertion: tenant isolation MUST be enabled.\n"
    "    // Fail fast so misconfigured deployments never silently expose cross-tenant data.\n"
    "    const env = this.config.environment;\n"
    "    const isolation = this.config.privacyControls?.accessControl?.enforceTenantIsolation;\n"
    "    if (env === \"production\" && isolation !== true) {\n"
    "      throw new Error(\n"
    "        \"[ai-guard] Production startup failed: \" +\n"
    "          \"privacyControls.accessControl.enforceTenantIsolation must be true in production. \" +\n"
    "          \"Set it explicitly to silence this error.\"\n"
    "      );\n"
    "    }\n"
    "    this.enabled = this.config.enabled;\n"
    "\n"
    "    // Initialize with builtin dynamic rules\n"
    "    this.auditSink = this.config.auditSink;"
)

NEW = (
    "      privacyControls: config?.privacyControls ?? {\n"
    "        piiScrubbingEnabled: true,\n"
    "        secretScrubbingEnabled: true,\n"
    "        redactionToken: \"[REDACTED]\",\n"
    "        retention: {\n"
    "          maxEntries: 10_000,\n"
    "          maxAgeMs: 7 * 24 * 60 * 60 * 1000,\n"
    "        },\n"
    "        accessControl: {\n"
    "          enforceTenantIsolation: true,\n"
    "          allowCrossTenantReadForAdmins: true,\n"
    "          tenantRoles: {},\n"
    "        },\n"
    "        maxLoggedStringLength: 512,\n"
    "      },\n"
    "      auditSink: config?.auditSink ?? new NoopAuditSink(),\n"
    "    };\n"
    "\n"
    "    // Production startup assertion: tenant isolation MUST be enabled.\n"
    "    // Fail fast so a misconfigured deployment never silently exposes cross-tenant data.\n"
    "    const env = this.config.environment;\n"
    "    const isolation = this.config.privacyControls?.accessControl?.enforceTenantIsolation;\n"
    "    if (env === \"production\" && isolation !== true) {\n"
    "      throw new Error(\n"
    "        \"[ai-guard] Production startup failed: \" +\n"
    "          \"privacyControls.accessControl.enforceTenantIsolation must be true in production. \" +\n"
    "          \"Set it explicitly to silence this check.\"\n"
    "      );\n"
    "    }\n"
    "\n"
    "    this.privacyControls = new PrivacyControls(this.config.privacyControls);\n"
    "    this.enabled = this.config.enabled;\n"
    "    this.auditSink = this.config.auditSink;"
)

if OLD not in content:
    print("ERROR: OLD string not found", file=sys.stderr)
    sys.exit(1)

content = content.replace(OLD, NEW, 1)
with open("src/sdk/ai-guard-sdk.ts", "w") as f:
    f.write(content)
print("Done")
