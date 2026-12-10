
import { readValue, writeValue } from "./storage";

const settingsKey = "streamkit.settings";

export interface Settings {
    readonly debugLogging: boolean;
}

const defaultSettings: Settings = {
    debugLogging: false,
};

function validateSettings(value: unknown): Settings {
    if (typeof value !== "object" || value === null) {
        return { ...defaultSettings };
    }

    return {
        debugLogging:
            "debugLogging" in value &&
            typeof value.debugLogging === "boolean"
                ? value.debugLogging
                : defaultSettings.debugLogging,
    };
}

export async function loadSettings(): Promise<Settings> {
    const value = await readValue(settingsKey);
    return validateSettings(value);
}

export function saveSettings(settings: Settings): Promise<void> {
    return writeValue(settingsKey, {
        debugLogging: settings.debugLogging,
    });
}
