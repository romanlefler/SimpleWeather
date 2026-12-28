import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { fileURLToPath } from "node:url";

function displayCountdowns(offsetsMin : number[]) : string[] {
    const runner = fileURLToPath(new URL("./gjs/countdown.js", import.meta.url));
    const result = spawnSync("gjs", [ "-m", runner, JSON.stringify(offsetsMin) ], { encoding: "utf8" });
    assert.equal(result.status, 0, result.stderr || result.stdout);
    return JSON.parse(result.stdout.trim().split("\n").at(-1)!);
}

test("countdown shows minutes, hours, then days", () => {
    const HOUR = 60;
    const DAY = 24 * HOUR;
    assert.deepStrictEqual(
        displayCountdowns([ -5, 0, 1, 59, HOUR, 23 * HOUR + 59, DAY, 2 * DAY + 12 * HOUR, 25 * DAY ]),
        [ "Now", "Now", "1 min", "59 min", "1 h", "23 h", "1 d", "2 d", "25 d" ]
    );
});

test("countdown hours don't wrap around after 60", () => {
    // These were 0 h when hours were shown modulo 60
    assert.deepStrictEqual(displayCountdowns([ 60 * 60 ]), [ "2 d" ]);
});
