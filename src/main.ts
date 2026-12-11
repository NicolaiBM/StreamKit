import { startNavigation } from "./services/navigation";
import { loadSettings } from "./services/settings";
import { ModuleManager } from "./services/module-manager";
import { OAuthSessionManager } from "./services/oauth-session";
import { ApiService } from "./services/api";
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
    const api = new ApiService(oauthSession);

    await GM.registerMenuCommand("Authorize StreamKit", () => {
        startAuthorization().catch(() => {
            console.error("[StreamKit] OAuth authorization failed");
        });
    });

    await GM.registerMenuCommand("Test API Service", () => {
        async function testApi(): Promise<void> {
            console.info("[StreamKit] API test started");

            const result = await api.sendChatMessage(
                "itshiggsly",
                "Hey Higgsly! Hope you're having a great stream!",
            );

            console.info("[StreamKit] Chat result:", result);
            console.info("[StreamKit] API test completed");
        }

        testApi().catch((error: unknown) => {
            console.error("[StreamKit] API test failed:", error);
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