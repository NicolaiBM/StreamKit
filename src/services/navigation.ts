export interface NavigationContext {
    readonly url: string;
    readonly channel: string | null;
}

const reservedPaths = new Set([
    "directory",
    "downloads",
    "inventory",
    "settings",
    "subscriptions",
    "videos",
    "wallet",
    "search",
    "drops",
    "turbo",
    "friends",
    "following",
    "moderator",
]);

function identifyChannel(url: URL): string | null {
    const match = /^\/([a-zA-Z0-9_]{1,25})\/?$/.exec(url.pathname);
    const channel = match?.[1]?.toLowerCase();

    if (channel === undefined || reservedPaths.has(channel)) {
        return null;
    }

    return channel;
}

function createContext(url: URL): NavigationContext {
    return {
        url: url.href,
        channel: identifyChannel(url),
    };
}

export function startNavigation(
    onNavigate: (context: NavigationContext) => void,
): void {
    let currentUrl = window.location.href;

    function checkNavigation(): void {
        const nextUrl = window.location.href;

        if (nextUrl === currentUrl) {
            return;
        }

        currentUrl = nextUrl;
        onNavigate(createContext(new URL(currentUrl)));
    }

    window.navigation.addEventListener(
        "currententrychange",
        checkNavigation,
    );

    onNavigate(createContext(new URL(currentUrl)));
}