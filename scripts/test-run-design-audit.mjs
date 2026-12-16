import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { tmpdir } from "node:os";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { runDesignAudit } from "../packages/create-apiops/template/scripts/run-design-audit.js";
import { normalizeFindings, runApiLint } from "../packages/create-apiops/template/scripts/run-api-lint.js";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const tempRoot = mkdtempSync(join(tmpdir(), "run-design-audit-test-"));
const keepResults = process.argv.includes("--keep-results");
const write = (file, text) => { mkdirSync(dirname(file), { recursive: true }); writeFileSync(file, text); };
const diagnostic = { code: "sample", severity: 0, message: "Invalid contract", path: ["info"], source: "api.yaml" };
try {
  cpSync(join(repoRoot, "packages/create-apiops/template"), tempRoot, { recursive: true });
  write(join(tempRoot, "specs/audit/api-audit-checklist.json"), readFileSync(join(repoRoot, "src/snippets/api-audit-checklist.json")));
  const fakePackage = join(tempRoot, "node_modules/openlint");
  write(join(fakePackage, "package.json"), JSON.stringify({ name: "openlint", version: "test", bin: { openlint: "cli.cjs" } }));
  const fakeCli = join(fakePackage, "cli.cjs");
  write(fakeCli, "console.log('[]');");
  const { report, paths } = runDesignAudit({ rootDir: tempRoot, profile: "read-only" });
  assert.equal(report.lint.status, "pass");
  assert.equal(report.profile, "read-only");
  for (const file of Object.values(paths).filter(Boolean)) assert(existsSync(file), `Expected report ${file}`);
  assert(report.stages.some(stage => stage.id === "strategy"));
  assert(report.stages.some(stage => stage.id === "design"));
  assert(report.stageSummary.length > 0);
  assert(report.stages.flatMap(stage => stage.items).some(item => Array.isArray(item.producedByStation)));
  assert(report.stages.flatMap(stage => stage.items).some(item => Array.isArray(item.actualEvidenceFound)));
  assert(readFileSync(paths.reportMarkdownPath,"utf8").includes("## Lifecycle Summary"));
  assert(readFileSync(paths.reportHtmlPath,"utf8").includes("stage-summary"));
  assert(readFileSync(paths.reportJUnitPath,"utf8").includes('testsuite name="Strategy"'));
  assert.equal(normalizeFindings(JSON.stringify([diagnostic]))[0].severity, "error");
  for (const output of ["", "garbage", "[] trailing", "{}", "null", "[null]", '[{"severity":0}]', JSON.stringify([{...diagnostic, severity: 9}])]) {
    assert.throws(() => normalizeFindings(output), undefined, `Must reject ${output}`);
  }
  for (const result of [
    {status: null, error: new Error("ENOENT")},
    {status: null, signal: "SIGTERM", stdout: "[]"},
    {status: 0, stdout: ""},
    {status: 0, stdout: "{}"},
    {status: 0, stdout: "[]", stderr: "Unexpected runtime error"},
    {status: 0, stdout: "[] trailing"},
    {status: 2, stdout: "[]", stderr: "invalid ruleset"},
    {status: 1, stdout: "[]"},
    {status: null, error: new Error("ETIMEDOUT")}
  ]) {
    const lint = runApiLint(tempRoot, "read-only", () => result);
    assert.equal(lint.status, "error");
    assert(lint.executionError);
  }
  assert.equal(runApiLint(tempRoot,"read-only", () => ({status:0, stdout:JSON.stringify([diagnostic])})).status,"gap");
  assert.equal(runApiLint(tempRoot,"read-only", () => ({status:0, stdout:JSON.stringify([{...diagnostic,severity:1}])})).status,"pass");
  assert.equal(runApiLint(tempRoot,"unknown").status,"error");
  assert.equal(runApiLint(tempRoot,"../escape").status,"error");
  for (const body of ["console.log('{}');", "console.log('[]'); process.exit(2);", "console.log('');"]) {
    write(fakeCli, body);
    const failed = runDesignAudit({ rootDir: tempRoot, profile: "full-crud" });
    assert.equal(failed.report.lint.status,"error");
    assert(readFileSync(failed.paths.reportJUnitPath,"utf8").includes('name="API lint" tests="1" failures="1"'));
    assert(readFileSync(failed.paths.reportMarkdownPath,"utf8").includes("Execution error:"));
  }
  write(fakeCli, `console.log(${JSON.stringify(JSON.stringify([diagnostic]))}); process.exit(1);`);
  const cli = spawnSync(process.execPath,[join(repoRoot,"packages/create-apiops/template/scripts/run-design-audit.js"),"read-only"],{cwd:tempRoot, encoding:"utf8"});
  assert.equal(cli.status,1,cli.stderr);
  assert.equal(JSON.parse(readFileSync(paths.reportJsonPath,"utf8")).lint.status,"gap");
  rmSync(fakeCli);
  assert.equal(runDesignAudit({rootDir:tempRoot,profile:"read-only"}).report.lint.status,"error");
  rmSync(join(tempRoot,"specs/openapi/api.yaml"));
  assert.equal(runApiLint(tempRoot,"read-only").status,"error");
  assert.equal(runDesignAudit({rootDir:tempRoot,profile:"read-only"}).report.lint.status,"error");
  write(join(tempRoot,"specs/openapi/api.yaml"),"openapi: [malformed");
  assert.equal(runDesignAudit({rootDir:tempRoot,profile:"read-only"}).report.lint.status,"error");
  console.log("Audit report and fail-closed regression tests passed.");
  if (keepResults) console.log(`Preserved reports at ${tempRoot}`);
} finally {
  if (!keepResults) rmSync(tempRoot,{recursive:true,force:true});
}
