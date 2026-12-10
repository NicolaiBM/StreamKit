export function startNavigation(
    onNavigate: (url: URL) => void,
): void {
    let currentUrl = window.location.href;

    function checkNavigation(): void {
        const nextUrl = window.location.href;

        if (nextUrl === currentUrl) {
            return;
        }

        currentUrl = nextUrl;
        onNavigate(new URL(currentUrl));
    }

    window.navigation.addEventListener(
        "currententrychange",
        checkNavigation,
    );

    onNavigate(new URL(currentUrl));
}