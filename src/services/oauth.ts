import { readValue, writeValue, deleteValue } from "./storage";
import {
    tokenStorageKey,
    pendingAuthorizationKey,
} from "./oauth-storage";
import { platformConfig } from "../config";

export const twitchOAuthConfig = {
    clientId: "bdrzy7iw332ygdn2ird28wverthwbp",
    redirectUri: platformConfig.oauthRedirectUri,
    authorizationUrl: "https://id.twitch.tv/oauth2/authorize",
    tokenUrl: "https://id.twitch.tv/oauth2/token",
    validationUrl: "https://id.twitch.tv/oauth2/validate",
    revocationUrl: "https://id.twitch.tv/oauth2/revoke",
    scopes: ["user:write:chat"],
} as const;

const authorizationLifetime = 10 * 60 * 1000;

interface PendingAuthorization {
    readonly state: string;
    readonly verifier: string;
    readonly createdAt: number;
}

interface TokenResponse {
    readonly access_token: string;
    readonly refresh_token: string;
    readonly expires_in: number;
    readonly scope: string[];
    readonly token_type: string;
}

function encodeBase64Url(bytes: Uint8Array): string {
    return btoa(String.fromCharCode(...bytes))
        .replace(/\+/g, "-")
        .replace(/\//g, "_")
        .replace(/=+$/, "");
}

function generateRandomValue(): string {
    const bytes = crypto.getRandomValues(new Uint8Array(32));

    return encodeBase64Url(bytes);
}

async function generateCodeChallenge(
    verifier: string,
): Promise<string> {
    const encoded = new TextEncoder().encode(verifier);
    const hash = await crypto.subtle.digest("SHA-256", encoded);

    return encodeBase64Url(new Uint8Array(hash));
}

function isPendingAuthorization(
    value: unknown,
): value is PendingAuthorization {
    return (
        typeof value === "object" &&
        value !== null &&
        "state" in value &&
        typeof value.state === "string" &&
        "verifier" in value &&
        typeof value.verifier === "string" &&
        "createdAt" in value &&
        typeof value.createdAt === "number" &&
        Number.isFinite(value.createdAt)
    );
}

function isTokenResponse(value: unknown): value is TokenResponse {
    return (
        typeof value === "object" &&
        value !== null &&
        "access_token" in value &&
        typeof value.access_token === "string" &&
        value.access_token.length > 0 &&
        "refresh_token" in value &&
        typeof value.refresh_token === "string" &&
        value.refresh_token.length > 0 &&
        "expires_in" in value &&
        typeof value.expires_in === "number" &&
        Number.isFinite(value.expires_in) &&
        value.expires_in > 0 &&
        "scope" in value &&
        Array.isArray(value.scope) &&
        value.scope.every(
            (scope: unknown) => typeof scope === "string",
        ) &&
        "token_type" in value &&
        typeof value.token_type === "string" &&
        value.token_type.toLowerCase() === "bearer"
    );
}

async function exchangeAuthorizationCode(
    code: string,
    verifier: string,
): Promise<void> {
    const data = new URLSearchParams({
        client_id: twitchOAuthConfig.clientId,
        code,
        code_verifier: verifier,
        grant_type: "authorization_code",
        redirect_uri: twitchOAuthConfig.redirectUri,
    });

    const requestedAt = Date.now();

    const response = await GM.xmlHttpRequest({
        method: "POST",
        url: twitchOAuthConfig.tokenUrl,
        headers: {
            "Content-Type": "application/x-www-form-urlencoded",
        },
        data: data.toString(),
        timeout: 15000,
        anonymous: true,
    }).catch(() => {
        throw new Error("OAuth token request failed");
    });

    if (response.status !== 200) {
        throw new Error(
            `OAuth token exchange failed: HTTP ${String(response.status)}`,
        );
    }

    let result: unknown;

    try {
        result = JSON.parse(response.responseText);
    } catch {
        throw new Error("Invalid OAuth response format");
    }

    if (!isTokenResponse(result)) {
        throw new Error("Invalid OAuth token response");
    }

    const hasRequiredScopes = twitchOAuthConfig.scopes.every(
        (scope) => result.scope.includes(scope),
    );

    if (!hasRequiredScopes) {
        throw new Error("Required OAuth permissions missing");
    }

    await writeValue(tokenStorageKey, {
        accessToken: result.access_token,
        refreshToken: result.refresh_token,
        expiresAt: requestedAt + result.expires_in * 1000,
        scopes: result.scope,
    });

    console.info("[Platform] OAuth tokens stored");
}

export function isOAuthCallback(): boolean {
    const currentUrl = new URL(window.location.href);
    const redirectUrl = new URL(twitchOAuthConfig.redirectUri);

    return currentUrl.origin === redirectUrl.origin &&
        currentUrl.pathname === redirectUrl.pathname;
}

export async function startAuthorization(): Promise<void> {
    const state = generateRandomValue();
    const verifier = generateRandomValue();
    const challenge = await generateCodeChallenge(verifier);

    await writeValue(pendingAuthorizationKey, {
        state,
        verifier,
        createdAt: Date.now(),
    });

    const url = new URL(twitchOAuthConfig.authorizationUrl);

    url.search = new URLSearchParams({
        client_id: twitchOAuthConfig.clientId,
        redirect_uri: twitchOAuthConfig.redirectUri,
        response_type: "code",
        scope: twitchOAuthConfig.scopes.join(" "),
        state,
        code_challenge: challenge,
        code_challenge_method: "S256",
    }).toString();

    window.location.assign(url.href);
}

export async function handleOAuthCallback(): Promise<void> {
    const url = new URL(window.location.href);
    const code = url.searchParams.get("code");
    const state = url.searchParams.get("state");
    const error = url.searchParams.get("error");

    window.history.replaceState(
        null,
        "",
        twitchOAuthConfig.redirectUri,
    );

    const pending = await readValue(pendingAuthorizationKey);

    if (!isPendingAuthorization(pending)) {
        throw new Error("No pending OAuth authorization");
    }

    if (state !== pending.state) {
        throw new Error("Invalid OAuth state");
    }

    await deleteValue(pendingAuthorizationKey);

    const age = Date.now() - pending.createdAt;

    if (age < 0 || age > authorizationLifetime) {
        throw new Error("OAuth authorization expired");
    }

    if (error !== null) {
        throw new Error("OAuth authorization rejected");
    }

    if (code === null || code.length === 0) {
        throw new Error("Missing OAuth authorization code");
    }

    await exchangeAuthorizationCode(code, pending.verifier);

    console.info("[Platform] OAuth authorization completed");

    window.location.replace("https://www.twitch.tv/");
}