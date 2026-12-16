import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";

export function testGeneratedLint(projectDir) {
  const projectRequire = createRequire(path.join(projectDir, "package.json"));
  const YAML = projectRequire("yaml");
  const contractPath = path.join(projectDir, "specs/openapi/api.yaml");
  const original = fs.readFileSync(contractPath, "utf8");
  const configPath = path.join(projectDir, "audit-profiles.json");
  const config = fs.readFileSync(configPath, "utf8");
  const invoke = (script, profile, expected) => {
    const result = spawnSync(process.execPath, [path.join(projectDir, "scripts", script), profile], {
      cwd: projectDir, encoding: "utf8", timeout: 90000
    });
    assert.equal(result.status, expected, `${script} ${profile}: ${result.stderr}\n${result.stdout}`);
    return script === "run-api-lint.js" ? JSON.parse(result.stdout) :
      JSON.parse(fs.readFileSync(path.join(projectDir, `specs/audit/design-audit.${profile}.json`), "utf8"));
  };
  const parity = (profile, lint) => {
    if (!process.env.SPECTRAL_CLI_PATH) return;
    const baseline = spawnSync(process.execPath, [process.env.SPECTRAL_CLI_PATH, "lint", "--ruleset",
      path.join(projectDir, `openlint/${profile}.yaml`), contractPath, "--format", "json", "--quiet"], {
      cwd: projectDir, encoding: "utf8", timeout: 90000
    });
    assert([0, 1].includes(baseline.status), baseline.stderr);
    const key = finding => JSON.stringify([finding.ruleId ?? String(finding.code),
      typeof finding.severity === "number" ? ["error", "warning", "info", "hint"][finding.severity] : finding.severity, finding.path]);
    assert.deepEqual(lint.findings.map(key).sort(), JSON.parse(baseline.stdout).map(key).sort(), `Rule parity: ${profile}`);
  };
  try {
    for (let repeat = 0; repeat < 2; repeat++) {
      for (const profile of ["read-only", "full-crud"]) {
        const lint = invoke("run-api-lint.js", profile, 0);
        assert.equal(lint.status, "pass");
        assert.equal(lint.version, "1.3.0");
        parity(profile, lint);
        const report = invoke("run-design-audit.js", profile, 0);
        assert.equal(report.lint.status, "pass");
        assert(report.stageSummary.some(stage => stage.id === "strategy"));
        for (const file of [`specs/audit/design-audit.${profile}.md`, `docs/api/audit/design-audit.${profile}.html`, `reports/junit/design-audit.${profile}.xml`]) {
          assert(fs.statSync(path.join(projectDir, file)).size > 0);
        }
      }
    }
    for (const method of ["post", "put", "patch", "delete"]) {
      const contract = YAML.parse(original);
      contract.paths["/items"][method] = {
        summary: "Write items", description: "Test write operation", tags: ["catalog"], operationId: `${method}Items`,
        responses: { "204": { description: "Success" } }
      };
      fs.writeFileSync(contractPath, YAML.stringify(contract));
      const restricted = invoke("run-api-lint.js", "read-only", 1);
      assert(restricted.findings.some(f => f.ruleId === `no-${method}-operations` && f.severity === "error"));
      parity("read-only", restricted);
      const unrestricted = invoke("run-api-lint.js", "full-crud", 0);
      parity("full-crud", unrestricted);
      assert.equal(invoke("run-design-audit.js", "read-only", 1).lint.status, "gap");
    }
    const badServer = YAML.parse(original);
    badServer.servers[0].url = "/unversioned";
    fs.writeFileSync(contractPath, YAML.stringify(badServer));
    for (const profile of ["read-only", "full-crud"]) {
      const lint = invoke("run-api-lint.js", profile, 1);
      assert(lint.findings.some(f => f.ruleId === "versioned-server-path"));
      parity(profile, lint);
    }
    const badSchema = YAML.parse(original);
    badSchema.info.version = 123;
    fs.writeFileSync(contractPath, YAML.stringify(badSchema));
    const schemaLint = invoke("run-api-lint.js", "read-only", 1);
    assert(schemaLint.errors > 0, "Inherited OpenAPI validation must stay active");
    parity("read-only", schemaLint);

    fs.writeFileSync(contractPath, original);
    const profiles = JSON.parse(config);
    profiles.profiles.organisation = { ruleset: "./openlint/organisation.yaml", coverageProfile: "read-only" };
    fs.writeFileSync(configPath, JSON.stringify(profiles));
    const customPath = path.join(projectDir, "openlint/organisation.yaml");
    fs.writeFileSync(customPath, 'extends: ["./read-only.yaml"]\nrules:\n  organisation-contact:\n    severity: error\n    given: $.info\n    then:\n      field: contact\n      function: truthy\n');
    assert(invoke("run-api-lint.js", "organisation", 1).findings.some(f => f.ruleId === "organisation-contact"));
    const organisationReport = invoke("run-design-audit.js", "organisation", 1);
    assert.equal(organisationReport.lint.status, "gap");
    assert(organisationReport.stages.flatMap(stage => stage.items).length > 0, "Custom profiles must retain method coverage");
    const withContact = YAML.parse(original);
    withContact.info.contact = { name: "API team" };
    fs.writeFileSync(contractPath, YAML.stringify(withContact));
    invoke("run-api-lint.js", "organisation", 0);
    invoke("run-design-audit.js", "organisation", 0);
    fs.writeFileSync(customPath, "rules: [invalid");
    assert.equal(invoke("run-design-audit.js", "organisation", 1).lint.status, "error");
    fs.rmSync(customPath);
    assert.equal(invoke("run-design-audit.js", "organisation", 1).lint.status, "error");
    fs.writeFileSync(contractPath, "openapi: [malformed");
    assert.equal(invoke("run-design-audit.js", "read-only", 1).lint.status, "error");
    console.log("Generated project OpenLint compatibility, profiles, failure reports and repeatability passed.");
  } finally {
    fs.writeFileSync(contractPath, original);
    fs.writeFileSync(configPath, config);
  }
}
