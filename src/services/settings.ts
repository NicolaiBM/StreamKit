import type {
    SettingsData,
    SettingsDefinition,
    ModuleSettings,
} from "../sdk";

import type { StoredSettings } from "../types/settings";

import {
    readValue,
    writeValue,
    subscribeToValue,
    unsubscribeFromValue,
} from "./storage";

export class SettingsService<T extends SettingsData>
    implements ModuleSettings<T>
{
    private current: StoredSettings<T> | null = null;

    private listenerId: number | null = null;

    private readonly listeners = new Set<
        (settings: T) => void
    >();

    constructor(
        private readonly key: string,
        private readonly definition: SettingsDefinition<T>,
    ) {}

    private decode(value: unknown): StoredSettings<T> {
        if (value === undefined) {
            return {
                version: this.definition.version,
                revision: 0,
                values: this.definition.validate(
                    structuredClone(this.definition.defaults),
                ),
            };
        }

        if (
            typeof value === "object" &&
            value !== null &&
            "version" in value &&
            "revision" in value &&
            "values" in value
        ) {
            const { version, revision, values } = value;

            if (
                typeof version !== "number" ||
                !Number.isSafeInteger(version) ||
                version < 1 ||
                typeof revision !== "number" ||
                !Number.isSafeInteger(revision) ||
                revision < 0
            ) {
                throw new Error("Invalid settings metadata");
            }

            if (version > this.definition.version) {
                throw new Error(
                    "Unsupported settings version",
                );
            }

            let migratedValues: unknown = values;

            if (version < this.definition.version) {
                if (this.definition.migrate === undefined) {
                    throw new Error(
                        "Settings migration unavailable",
                    );
                }

                migratedValues = this.definition.migrate(
                    values,
                    version,
                );
            }

            return {
                version: this.definition.version,
                revision,
                values: this.definition.validate(
                    migratedValues,
                ),
            };
        }

        return {
            version: this.definition.version,
            revision: 0,
            values: this.definition.validate(value),
        };
    }

    private requireCurrent(): StoredSettings<T> {
        if (this.current === null) {
            throw new Error("Settings not initialized");
        }

        return this.current;
    }

    private notify(): void {
        for (const listener of this.listeners) {
            try {
                listener(this.get());
            } catch (error: unknown) {
                console.error(
                    "[Platform] Settings listener failed:",
                    error,
                );
            }
        }
    }

    private async reload(): Promise<void> {
        await navigator.locks.request(
            this.key,
            async () => {
                const value = await readValue(this.key);

                this.current = this.decode(value);
            },
        );

        this.notify();
    }

    async start(): Promise<void> {
        if (this.listenerId !== null) {
            return;
        }

        this.listenerId = await subscribeToValue(
            this.key,
            (_key, _oldValue, _newValue, remote) => {
                if (remote) {
                    this.reload().catch((error: unknown) => {
                        console.error(
                            "[Platform] Settings reload failed:",
                            error,
                        );
                    });
                }
            },
        );

        try {
            await this.reload();
        } catch (error: unknown) {
            await this.stop();
            throw error;
        }
    }

    async stop(): Promise<void> {
        if (this.listenerId !== null) {
            await unsubscribeFromValue(this.listenerId);
            this.listenerId = null;
        }

        this.listeners.clear();
        this.current = null;
    }

    get(): T {
        return structuredClone(
            this.requireCurrent().values,
        );
    }

    getRevision(): number {
        return this.requireCurrent().revision;
    }

    getDefaults(): T {
        return structuredClone(
            this.definition.defaults,
        );
    }

    subscribe(
        listener: (settings: T) => void,
    ): () => void {
        this.listeners.add(listener);

        return () => {
            this.listeners.delete(listener);
        };
    }

    async save(
        values: T,
        expectedRevision: number,
    ): Promise<void> {
        this.requireCurrent();

        const validated = this.definition.validate(
            structuredClone(values),
        );

        const result = await navigator.locks.request(
            this.key,
            async () => {
                try {

console.info(
    "[Platform] Test 8F - Lock acquired:",
    new Date().toISOString(),
);

const stored = this.decode(
    await readValue(this.key),
);

console.info(
    "[Platform] Test 8F - Stored revision:",
    stored.revision,
);

console.info(
    "[Platform] Test 8F - Expected revision:",
    expectedRevision,
);

await new Promise<void>((resolve) => {
    setTimeout(resolve, 5000);
});
                    if (stored.revision !== expectedRevision) {
                        throw new Error(
                            "Settings revision conflict",
                        );
                    }

                    const next: StoredSettings<T> = {
                        version: this.definition.version,
                        revision: stored.revision + 1,
                        values: validated,
                    };

                    await writeValue(this.key, {
                        version: next.version,
                        revision: next.revision,
                        values: next.values,
                    });
console.info(
    "[Platform] Test 8F - Write completed:",
    new Date().toISOString(),
    next.revision,
);
                    this.current = next;

                    return { success: true } as const;
                } catch (error: unknown) {
                    return {
                        success: false,
                        error,
                    } as const;
                }
                finally {
    console.info(
        "[Platform] Test 8F - Releasing lock:",
        new Date().toISOString(),
    );
}
            },
        );

        if (!result.success) {
            throw result.error;
        }

        this.notify();
    }
}