import type { SettingsData } from "../sdk/settings";

export interface StoredSettings<T extends SettingsData> {
    readonly version: number;
    readonly revision: number;
    readonly values: T;
}