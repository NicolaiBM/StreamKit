import { startNavigation } from "./services/navigation";

function main(): void {
    console.info("[StreamKit] Initialized");

    startNavigation((context) => {
        console.info("[StreamKit] Navigation:", context);
    });
}

main();