import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

export function parseFixture(provider: string, fixtureName = provider): Record<string, unknown> {
    const runner = fileURLToPath(new URL("./gjs/parse-provider.js", import.meta.url));
    const fixture = fileURLToPath(new URL(`./fixtures/${fixtureName}.json`, import.meta.url));
    const result = spawnSync("gjs", [ "-m", runner, provider, fixture ], {
        encoding: "utf8",
        env: { ...process.env, TZ: "UTC" }
    });

    assert.equal(result.status, 0, result.stderr || result.stdout);
    const lines = result.stdout.trim().split("\n");
    return JSON.parse(lines.at(-1)!);
}

function runAirQuality(source: string, arg: string): Record<string, unknown> | null {
    const runner = fileURLToPath(new URL("./gjs/parse-air-quality.js", import.meta.url));
    const result = spawnSync("gjs", [ "-m", runner, source, arg ], { encoding: "utf8" });

    assert.equal(result.status, 0, result.stderr || result.stdout);
    const lines = result.stdout.trim().split("\n");
    return JSON.parse(lines.at(-1)!);
}

export function parseAirQualityFixture(provider: string, fixtureName: string): Record<string, unknown> | null {
    return runAirQuality(provider, fileURLToPath(new URL(`./fixtures/${fixtureName}.json`, import.meta.url)));
}

export function airQualityFromConcentrations(ugm3: Record<string, number | null>): Record<string, unknown> | null {
    return runAirQuality("ugm3", JSON.stringify(ugm3));
}
