import type { SettingsData } from "../sdk";

export interface StoredSettings<T extends SettingsData>
    extends SettingsData
{
    readonly version: number;
    readonly revision: number;
    readonly values: T;
}