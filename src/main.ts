import { startNavigation } from "./services/navigation";
import { loadSettings } from "./services/settings";
import { ModuleManager } from "./services/module-manager";
import { OAuthSessionManager } from "./services/oauth-session";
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

    const settings = await loadSettings();
    const moduleManager = new ModuleManager();
    const oauthSession = new OAuthSessionManager();

    await GM.registerMenuCommand("Authorize StreamKit", () => {
        startAuthorization().catch(() => {
            console.error("[StreamKit] OAuth authorization failed");
        });
    });

    await oauthSession.start();

    console.info("[StreamKit] Initialized");

    startNavigation((context) => {
        if (settings.debugLogging) {
            console.info("[StreamKit] Navigation:", context);
        }

        moduleManager.update(context);
    });
}

main().catch((error: unknown) => {
    console.error("[StreamKit] Initialization failed:", error);
});