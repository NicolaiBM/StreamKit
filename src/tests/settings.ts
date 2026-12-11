
import { platformConfig } from "../config";
import type {
    SettingsData,
    SettingsDefinition,
} from "../sdk";

export interface TestSettings extends SettingsData {
    readonly text: string;
    readonly number: number;
    readonly boolean: boolean;
    readonly empty: null;
    readonly object: {
        readonly nested: string;
    };
    readonly array: readonly number[];
}

export const testSettings: SettingsDefinition<TestSettings> = {
    version: 1,

    defaults: {
        text: "",
        number: 0,
        boolean: false,
        empty: null,
        object: {
            nested: "",
        },
        array: [],
    },

    validate(value: unknown): TestSettings {
        if (
            typeof value !== "object" ||
            value === null ||
            !("text" in value) ||
            typeof value.text !== "string" ||
            !("number" in value) ||
            typeof value.number !== "number" ||
            !Number.isFinite(value.number) ||
            !("boolean" in value) ||
            typeof value.boolean !== "boolean" ||
            !("empty" in value) ||
            value.empty !== null ||
            !("object" in value) ||
            typeof value.object !== "object" ||
            value.object === null ||
            !("nested" in value.object) ||
            typeof value.object.nested !== "string" ||
            !("array" in value) ||
            !Array.isArray(value.array) ||
            !value.array.every(
                (item: unknown): item is number =>
                    typeof item === "number" &&
                    Number.isFinite(item),
            )
        ) {
            throw new Error("Invalid test settings");
        }

        return {
            text: value.text,
            number: value.number,
            boolean: value.boolean,
            empty: value.empty,
            object: {
                nested: value.object.nested,
            },
            array: [...value.array],
        };
    },
};

export async function runSettingsTest8H(): Promise<void> {
    const key = `${platformConfig.namespace}.tests.storage`;

    console.info(
        "[Platform] Test 8H - Requesting lock:",
        new Date().toISOString(),
    );

    await navigator.locks.request(key, async () => {
        console.info(
            "[Platform] Test 8H - Lock acquired:",
            new Date().toISOString(),
        );

        const previous = await GM.getValue(key, 0);

        if (typeof previous !== "number") {
            throw new Error("Invalid test value");
        }

        console.info(
            "[Platform] Test 8H - Value read:",
            previous,
        );

        await new Promise<void>((resolve) => {
            setTimeout(resolve, 10000);
        });

        await GM.setValue(key, previous + 1);

        console.info(
            "[Platform] Test 8H - Write completed:",
            new Date().toISOString(),
            previous + 1,
        );

        console.info(
            "[Platform] Test 8H - Releasing lock:",
            new Date().toISOString(),
        );
    });

    console.info(
        "[Platform] Test 8H - Lock completed:",
        new Date().toISOString(),
    );
}