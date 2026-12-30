import assert from "node:assert/strict";
import test from "node:test";
import { loadClutterUtils } from "./load-clutterutils.ts";

const Orientation = { HORIZONTAL: 0, VERTICAL: 1 };
type BoxProps = { orientation?: number; vertical?: boolean };

for(const [ name, supported ] of [
    [ "legacy", [ "vertical" ] ],
    [ "transitional", [ "vertical", "orientation" ] ],
    [ "modern", [ "orientation" ] ]
] as const) {
    test(`box orientation supports both axes on ${name} GNOME Shell`, async () => {
        class BoxLayout {
            readonly isVertical: boolean;

            constructor(props: BoxProps) {
                for(const property of Object.keys(props)) {
                    assert.ok((supported as readonly string[]).includes(property),
                        `Unsupported BoxLayout property: ${property}`);
                }
                this.isVertical = "orientation" in props
                    ? props.orientation === Orientation.VERTICAL
                    : props.vertical === true;
            }
        }
        for(const property of supported) {
            Object.defineProperty(BoxLayout.prototype, property, { value: 0 });
        }

        const gi: Record<string, unknown> = {
            "gi://Clutter": { Orientation },
            "gi://Meta": {},
            "gi://St": { BoxLayout }
        };
        const { boxOrientation } = await loadClutterUtils(gi) as {
            boxOrientation: (orientation: number) => BoxProps;
        };

        for(const orientation of Object.values(Orientation)) {
            const props = boxOrientation(orientation);
            const expected = name === "legacy"
                ? { vertical: orientation === Orientation.VERTICAL }
                : { orientation };
            assert.deepStrictEqual({ ...props }, expected);
            assert.equal(new BoxLayout(props).isVertical, orientation === Orientation.VERTICAL);
        }
    });
}
