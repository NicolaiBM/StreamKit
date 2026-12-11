import type { NavigationContext } from "./navigation";
import type { TwitchService } from "./services";
import type {
    SettingsData,
    SettingsDefinition,
    ModuleSettings,
} from "./settings";
import type { ModuleStorage } from "./storage";

export interface ModuleContext<T extends SettingsData> {
    readonly navigation: NavigationContext;
    readonly twitch: TwitchService;
    readonly storage: ModuleStorage;
    readonly settings: ModuleSettings<T>;
    readonly signal: AbortSignal;
}

export interface Module<T extends SettingsData> {
    readonly id: string;
    readonly name: string;
    readonly version: string;
    readonly sdkVersion: string;
    readonly settings: SettingsDefinition<T>;

    shouldActivate(
        context: NavigationContext,
    ): boolean;

    activate(
        context: ModuleContext<T>,
    ): void | Promise<void>;

    deactivate(): void | Promise<void>;
}