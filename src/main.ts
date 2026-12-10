import { startNavigation } from "./services/navigation";
import { loadSettings } from "./services/settings";

async function main(): Promise<void> {
    const settings = await loadSettings();

    console.info("[StreamKit] Initialized");

    startNavigation((context) => {
        if (settings.debugLogging) {
            console.info("[StreamKit] Navigation:", context);
        }
    });
}

main().catch((error: unknown) => {
    console.error("[StreamKit] Initialization failed:", error);
});