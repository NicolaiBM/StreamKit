import type { SettingsValue } from "./settings";

export interface ModuleStorage {
    read(key: string): Promise<unknown>;

    write(
        key: string,
        value: SettingsValue,
    ): Promise<void>;

    delete(key: string): Promise<void>;

    subscribe(
        key: string,
        listener: (value: unknown) => void,
    ): Promise<() => Promise<void>>;
}