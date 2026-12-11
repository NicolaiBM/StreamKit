import { startNavigation } from "./services/navigation";
import { SettingsService } from "./services/settings";
import { platformSettings } from "./settings/platform";
import { ModuleManager } from "./services/module-manager";
import { OAuthSessionManager } from "./services/oauth-session";
import { platformConfig } from "./config";
import { runSettingsTest8H } from "./tests/settings";

import {
    isOAuthCallback,
    startAuthorization,
    handleOAuthCallback,
} from "./services/oauth";

async function main(): Promise<void> {
    if (isOAuthCallback()) {
        await handleOAuthCallback();
        return;
    }

    const settings = new SettingsService(
        `${platformConfig.namespace}.settings`,
        platformSettings,
    );

    await settings.start();

    const moduleManager = new ModuleManager();
    const oauthSession = new OAuthSessionManager();

    await GM.registerMenuCommand(`Authorize ${platformConfig.name}`, () => {
        startAuthorization().catch(() => {
            console.error(
                "[Platform] OAuth authorization failed",
            );
        });
    });

await GM.registerMenuCommand("Settings Test 8G", () => {
    runSettingsTest8H().catch((error: unknown) => {
        console.error("[Platform] Test 8G - FAILED:", error);
    });
});

    await oauthSession.start();

    console.info("[Platform] Initialized");

    startNavigation((context) => {
        if (settings.get().debugLogging) {
            console.info(
                "[Platform] Navigation:",
                context,
            );
        }

        moduleManager.update(context);
    });
}

main().catch((error: unknown) => {
    console.error(
        "[Platform] Initialization failed:",
        error,
    );
});