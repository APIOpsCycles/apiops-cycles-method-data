import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const severities = ["error", "warning", "info", "hint"];

// Only this adapter knows the CLI's diagnostic representation.
export function normalizeFindings(output) {
  const findings = JSON.parse(output);
  if (!Array.isArray(findings)) throw new Error("Expected a JSON diagnostic array");
  return findings.map((finding) => {
    if (!finding || ![0, 1, 2, 3].includes(finding.severity) ||
        !["string", "number"].includes(typeof finding.code) ||
        typeof finding.message !== "string" || !Array.isArray(finding.path) ||
        !finding.path.every((part) => typeof part === "string" || Number.isInteger(part))) {
      throw new Error("Invalid lint diagnostic");
    }
    return {
      ruleId: String(finding.code),
      severity: severities[finding.severity],
      message: finding.message,
      path: finding.path,
      source: finding.source ?? null,
      range: finding.range ?? null
    };
  });
}

export function runApiLint(rootDir, profile, execute = spawnSync) {
  const result = {
    engine: "openlint", status: "error", exitCode: null,
    errors: 0, warnings: 0, findings: [], executionError: null
  };
  try {
    const config = JSON.parse(fs.readFileSync(path.join(rootDir, "audit-profiles.json"), "utf8"));
    if (!/^[a-z0-9][a-z0-9-]*$/.test(profile) ||
        !Object.hasOwn(config.profiles ?? {}, profile)) throw new Error(`Unknown audit profile: ${profile}`);
    const settings = config.profiles[profile];
    if (typeof settings.ruleset !== "string" || !settings.ruleset.trim()) throw new Error("Profile requires a ruleset path");
    result.coverageProfile = settings.coverageProfile ?? (profile === "full-crud" ? "full-crud" : "read-only");
    if (typeof result.coverageProfile !== "string" || !/^[a-z0-9][a-z0-9-]*$/.test(result.coverageProfile)) {
      throw new Error("Invalid coverageProfile");
    }
    const ruleset = path.resolve(rootDir, settings.ruleset);
    fs.accessSync(ruleset, fs.constants.R_OK);
    result.ruleset = path.relative(rootDir, ruleset);
    const documentPath = path.join(rootDir, "specs/openapi/api.yaml");
    fs.accessSync(documentPath, fs.constants.R_OK);
    const projectRequire = createRequire(path.join(rootDir, "package.json"));
    const packagePath = projectRequire.resolve("openlint/package.json");
    const pkg = JSON.parse(fs.readFileSync(packagePath, "utf8"));
    result.version = pkg.version;
    const binPath = typeof pkg.bin === "string" ? pkg.bin : pkg.bin?.openlint;
    if (typeof binPath !== "string") throw new Error("OpenLint package has no executable entry point");
    const executable = path.resolve(path.dirname(packagePath), binPath);
    fs.accessSync(executable, fs.constants.R_OK);
    // Invoke the JS entry point with Node: no shell or Windows .cmd wrapper.
    const processResult = execute(process.execPath, [executable, "lint", "--ruleset", ruleset,
      documentPath, "--format", "json", "--quiet", "--fail-severity", "error"], {
      cwd: rootDir, encoding: "utf8", shell: false, timeout: 60000, maxBuffer: 16 * 1024 * 1024
    });
    result.exitCode = Number.isInteger(processResult.status) ? processResult.status : null;
    if (processResult.error) throw processResult.error;
    if (processResult.stderr?.trim()) throw new Error(`Lint process stderr: ${processResult.stderr.trim()}`);
    if (processResult.signal || ![0, 1].includes(result.exitCode)) {
      throw new Error(`Lint process failed (exit=${result.exitCode}, signal=${processResult.signal ?? "none"}): ${processResult.stderr || ""}`);
    }
    result.findings = normalizeFindings(processResult.stdout);
    result.errors = result.findings.filter((finding) => finding.severity === "error").length;
    result.warnings = result.findings.filter((finding) => finding.severity === "warning").length;
    if (result.exitCode === 1 && result.errors === 0) {
      throw new Error(`Lint exited unsuccessfully without error diagnostics: ${processResult.stderr || ""}`);
    }
    result.status = result.exitCode === 0 && result.errors === 0 ? "pass" : "gap";
  } catch (error) {
    result.executionError = error instanceof Error ? error.message : String(error);
  }
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = runApiLint(process.cwd(), process.argv[2] || "read-only");
  console.log(JSON.stringify(result, null, 2));
  process.exitCode = result.status === "pass" ? 0 : 1;
}
