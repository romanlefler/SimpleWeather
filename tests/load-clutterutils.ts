import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createContext, SourceTextModule, SyntheticModule } from "node:vm";

const source = readFileSync(new URL("../dist/build/clutterutils.js", import.meta.url), "utf8");

export async function loadClutterUtils(gi: Record<string, unknown>, display?: unknown) {
    const context = createContext({ global: { display } });
    const module = new SourceTextModule(source, { context });
    await module.link(specifier => {
        assert.ok(Object.hasOwn(gi, specifier), `Unexpected import: ${specifier}`);
        return new SyntheticModule(["default"], function() {
            this.setExport("default", gi[specifier]);
        }, { context });
    });
    await module.evaluate();
    return module.namespace;
}
