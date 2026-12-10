import { startNavigation } from "./services/navigation";

function main(): void {
    console.info("[StreamKit] Initialized");

    startNavigation((url) => {
        console.info("[StreamKit] Navigation:", url.href);
    });
}

main();