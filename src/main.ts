import { startNavigation } from "./services/navigation";
import { loadSettings } from "./services/settings";
import { ModuleManager } from "./services/module-manager";

async function main(): Promise<void> {
    const settings = await loadSettings();
    const moduleManager = new ModuleManager();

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