export type SettingsValue =
    | string
    | number
    | boolean
    | null
    | readonly SettingsValue[]
    | { readonly [key: string]: SettingsValue };

export type SettingsData = Readonly<Record<string, SettingsValue>>;

export interface SettingsDefinition<T extends SettingsData> {
    readonly version: number;
    readonly defaults: T;

    validate(value: unknown): T;

    migrate?(
        value: unknown,
        fromVersion: number,
    ): unknown;
}

export interface ModuleSettings<T extends SettingsData> {
    get(): T;

    subscribe(
        listener: (settings: T) => void,
    ): () => void;
}