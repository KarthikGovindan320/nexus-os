import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const extDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../extension");

describe("Chrome Extension (Manifest V3)", () => {
  it("has a valid manifest.json with required MV3 fields and referenced files", () => {
    const manifestPath = path.join(extDir, "manifest.json");
    assert.ok(existsSync(manifestPath), "extension/manifest.json should exist");

    const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as {
      manifest_version: number;
      name: string;
      version: string;
      background?: { service_worker?: string };
      action?: { default_popup?: string };
      content_scripts?: { js?: string[] }[];
      icons?: Record<string, string>;
    };

    assert.equal(manifest.manifest_version, 3);
    assert.ok(manifest.name.length > 0);
    assert.ok(manifest.version.length > 0);

    if (manifest.background?.service_worker) {
      assert.ok(existsSync(path.join(extDir, manifest.background.service_worker)));
    }
    if (manifest.action?.default_popup) {
      assert.ok(existsSync(path.join(extDir, manifest.action.default_popup)));
    }
    for (const cs of manifest.content_scripts || []) {
      for (const file of cs.js || []) {
        assert.ok(existsSync(path.join(extDir, file)), `missing content script ${file}`);
      }
    }
    for (const iconPath of Object.values(manifest.icons || {})) {
      assert.ok(existsSync(path.join(extDir, iconPath)), `missing icon ${iconPath}`);
    }
  });

  it("passes Node syntax validation for all extension scripts", () => {
    const scripts = ["background.js", "content.js", "offscreen.js", "popup.js"];
    for (const file of scripts) {
      const fullPath = path.join(extDir, file);
      assert.ok(existsSync(fullPath), `missing ${file}`);
      execFileSync(process.execPath, ["--check", fullPath], { stdio: "pipe" });
    }
  });
});
