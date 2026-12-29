import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

function displayDetails(weather : object, details : [ string, boolean ][]) : string[] {
    const runner = fileURLToPath(new URL("./gjs/details.js", import.meta.url));
    const result = spawnSync("gjs", [ "-m", runner, JSON.stringify(weather), JSON.stringify(details) ],
        { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return JSON.parse(result.stdout.trim().split("\n").at(-1)!);
}

test("unavailable details show an em dash", () => {
    assert.deepStrictEqual(
        displayDetails({ gusts: null, uvIndex: null, pressure: null }, [
            [ "gusts", true ],
            [ "uvIndex", true ],
            [ "pressure", false ]
        ]),
        [ "\u2014", "\u2014", "Pressure: \u2014" ]
    );
});

test("available details still show their value", () => {
    assert.deepStrictEqual(
        displayDetails({ uvIndex: 6.6 }, [ [ "uvIndex", true ], [ "uvIndex", false ] ]),
        [ "7", "UV High: 7" ]
    );
});
