import type {
    SettingsData,
    SettingsDefinition,
} from "../sdk";

export interface StreamKitSettings extends SettingsData {
    readonly debugLogging: boolean;
}

export const streamKitSettings: SettingsDefinition<StreamKitSettings> = {
    version: 1,

    defaults: {
        debugLogging: false,
    },

    validate(value: unknown): StreamKitSettings {
        if (
            typeof value !== "object" ||
            value === null ||
            !("debugLogging" in value) ||
            typeof value.debugLogging !== "boolean"
        ) {
            throw new Error("Invalid StreamKit settings");
        }

        return {
            debugLogging: value.debugLogging,
        };
    },
};