import type {
    SettingsData,
    SettingsDefinition,
} from "../sdk";

export interface PlatformSettings extends SettingsData {
    readonly debugLogging: boolean;
}

export const platformSettings: SettingsDefinition<PlatformSettings> = {
    version: 1,

    defaults: {
        debugLogging: false,
    },

    validate(value: unknown): PlatformSettings {
        if (
            typeof value !== "object" ||
            value === null ||
            !("debugLogging" in value) ||
            typeof value.debugLogging !== "boolean"
        ) {
            throw new Error("Invalid Platform settings");
        }

        return {
            debugLogging: value.debugLogging,
        };
    },
};