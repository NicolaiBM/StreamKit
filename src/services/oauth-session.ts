import { twitchOAuthConfig } from "./oauth";
import { readValue, writeValue } from "./storage";
import {
    tokenStorageKey,
    clearAuthorizationData,
} from "./oauth-storage";

const sessionLock = "streamkit.oauth.session";
const validationInterval = 60 * 60 * 1000;
const requestTimeout = 15000;

interface StoredTokens {
    readonly accessToken: string;
    readonly refreshToken: string;
    readonly expiresAt: number;
    readonly scopes: string[];
}

interface ValidatedToken {
    readonly client_id: string;
    readonly user_id: string;
    readonly login: string;
    readonly scopes: string[];
    readonly expires_in: number;
}

interface RefreshResponse {
    readonly access_token: string;
    readonly refresh_token: string;
    readonly expires_in: number;
    readonly scope: string[];
    readonly token_type: string;
}

export interface OAuthSession {
    readonly accessToken: string;
    readonly userId: string;
    readonly login: string;
    readonly expiresAt: number;
    readonly scopes: readonly string[];
}

function isStringArray(value: unknown): value is string[] {
    return Array.isArray(value) &&
        value.every((item: unknown) => typeof item === "string");
}

function isNonEmptyString(value: unknown): value is string {
    return typeof value === "string" && value.length > 0;
}

function isPositiveNumber(value: unknown): value is number {
    return typeof value === "number" &&
        Number.isFinite(value) &&
        value > 0;
}

function isStoredTokens(value: unknown): value is StoredTokens {
    return (
        typeof value === "object" &&
        value !== null &&
        "accessToken" in value &&
        isNonEmptyString(value.accessToken) &&
        "refreshToken" in value &&
        isNonEmptyString(value.refreshToken) &&
        "expiresAt" in value &&
        isPositiveNumber(value.expiresAt) &&
        "scopes" in value &&
        isStringArray(value.scopes)
    );
}

function isValidatedToken(value: unknown): value is ValidatedToken {
    return (
        typeof value === "object" &&
        value !== null &&
        "client_id" in value &&
        isNonEmptyString(value.client_id) &&
        "user_id" in value &&
        isNonEmptyString(value.user_id) &&
        "login" in value &&
        isNonEmptyString(value.login) &&
        "scopes" in value &&
        isStringArray(value.scopes) &&
        "expires_in" in value &&
        isPositiveNumber(value.expires_in)
    );
}

function isRefreshResponse(value: unknown): value is RefreshResponse {
    return (
        typeof value === "object" &&
        value !== null &&
        "access_token" in value &&
        isNonEmptyString(value.access_token) &&
        "refresh_token" in value &&
        isNonEmptyString(value.refresh_token) &&
        "expires_in" in value &&
        isPositiveNumber(value.expires_in) &&
        "scope" in value &&
        isStringArray(value.scope) &&
        "token_type" in value &&
        typeof value.token_type === "string" &&
        value.token_type.toLowerCase() === "bearer"
    );
}

function hasRequiredScopes(scopes: readonly string[]): boolean {
    return twitchOAuthConfig.scopes.every(
        (scope) => scopes.includes(scope),
    );
}

function parseResponse(responseText: string): unknown {
    try {
        return JSON.parse(responseText) as unknown;
    } catch {
        throw new Error("Invalid OAuth response format");
    }
}

async function loadTokens(): Promise<StoredTokens | null> {
    const value = await readValue(tokenStorageKey);

    return isStoredTokens(value) ? value : null;
}

async function refreshTokens(
    tokens: StoredTokens,
): Promise<StoredTokens | null> {
    const data = new URLSearchParams({
        client_id: twitchOAuthConfig.clientId,
        grant_type: "refresh_token",
        refresh_token: tokens.refreshToken,
    });

    const requestedAt = Date.now();

    const response = await GM.xmlHttpRequest({
        method: "POST",
        url: twitchOAuthConfig.tokenUrl,
        headers: {
            "Content-Type": "application/x-www-form-urlencoded",
        },
        data: data.toString(),
        timeout: requestTimeout,
        anonymous: true,
    }).catch(() => {
        throw new Error("OAuth refresh request failed");
    });

    if (response.status === 400 || response.status === 401) {
        await clearAuthorizationData();

        console.warn("[StreamKit] Reauthorization required");

        return null;
    }

    if (response.status !== 200) {
        throw new Error(
            `OAuth refresh failed: HTTP ${String(response.status)}`,
        );
    }

    const result = parseResponse(response.responseText);

    if (!isRefreshResponse(result)) {
        throw new Error("Invalid OAuth refresh response");
    }

    if (!hasRequiredScopes(result.scope)) {
        await clearAuthorizationData();
        return null;
    }

    const refreshedTokens: StoredTokens = {
        accessToken: result.access_token,
        refreshToken: result.refresh_token,
        expiresAt: requestedAt + result.expires_in * 1000,
        scopes: result.scope,
    };

    await writeValue(tokenStorageKey, {
        ...refreshedTokens,
    });

    console.info("[StreamKit] OAuth tokens refreshed");

    return refreshedTokens;
}

async function validateToken(
    tokens: StoredTokens,
): Promise<OAuthSession | null> {
    const requestedAt = Date.now();

    const response = await GM.xmlHttpRequest({
        method: "GET",
        url: twitchOAuthConfig.validationUrl,
        headers: {
            Authorization: `OAuth ${tokens.accessToken}`,
        },
        timeout: requestTimeout,
        anonymous: true,
    }).catch(() => {
        throw new Error("OAuth validation request failed");
    });

    if (response.status === 401) {
        return null;
    }

    if (response.status !== 200) {
        throw new Error(
            `OAuth validation failed: HTTP ${String(response.status)}`,
        );
    }

    const result = parseResponse(response.responseText);

    if (!isValidatedToken(result)) {
        throw new Error("Invalid OAuth validation response");
    }

    if (result.client_id !== twitchOAuthConfig.clientId) {
        await clearAuthorizationData();
        throw new Error("OAuth Client ID mismatch");
    }

    if (!hasRequiredScopes(result.scopes)) {
        await clearAuthorizationData();
        throw new Error("Required OAuth permissions missing");
    }

    return {
        accessToken: tokens.accessToken,
        userId: result.user_id,
        login: result.login,
        expiresAt: requestedAt + result.expires_in * 1000,
        scopes: result.scopes,
    };
}

export class OAuthSessionManager {
    private session: OAuthSession | null = null;
    private validatedAt = 0;
    private validationTimer: number | null = null;
    private storageListener: number | null = null;
    private running = false;
    private sessionGeneration = 0;
    private validationTask: Promise<void> | null = null;

    private invalidateSession(): void {
        this.session = null;
        this.validatedAt = 0;
        this.sessionGeneration++;
    }

    private async performValidation(): Promise<void> {
        this.invalidateSession();

        const generation = this.sessionGeneration;

        try {
            await navigator.locks.request(sessionLock, async () => {
                if (
                    !this.running ||
                    generation !== this.sessionGeneration
                ) {
                    return;
                }

                const tokens = await loadTokens();

                if (tokens === null) {
                    return;
                }

                let session = await validateToken(tokens);

                if (session === null) {
                    if (Date.now() < tokens.expiresAt) {
                        await clearAuthorizationData();

                        console.warn(
                            "[StreamKit] OAuth authorization invalidated",
                        );

                        return;
                    }

                    const refreshedTokens = await refreshTokens(tokens);

                    if (refreshedTokens === null) {
                        return;
                    }

                    session = await validateToken(refreshedTokens);

                    if (session === null) {
                        await clearAuthorizationData();
                        return;
                    }
                }

                const currentTokens = await loadTokens();

                if (
                    generation !== this.sessionGeneration ||
                    currentTokens?.accessToken !== session.accessToken
                ) {
                    return;
                }

                this.session = session;
                this.validatedAt = Date.now();

                console.info("[StreamKit] OAuth session validated");
            });
        } catch {
            this.invalidateSession();

            console.warn("[StreamKit] OAuth session unavailable");
        }
    }

    validate(): Promise<void> {
        if (!this.running) {
            return Promise.resolve();
        }

        if (this.validationTask !== null) {
            return this.validationTask;
        }

        this.validationTask = this.performValidation().finally(() => {
            this.validationTask = null;
        });

        return this.validationTask;
    }

    async start(): Promise<void> {
        if (this.running) {
            return;
        }

        this.running = true;

        try {
            this.storageListener = await GM.addValueChangeListener(
                tokenStorageKey,
                (_key, _oldValue, newValue, remote) => {
                    if (!isStoredTokens(newValue)) {
                        this.invalidateSession();

                        console.info(
                            "[StreamKit] OAuth session cleared",
                        );

                        return;
                    }

                    if (remote) {
                        this.invalidateSession();

                        void this.validate();
                    }
                },
            );

            await this.validate();

            this.validationTimer = window.setInterval(() => {
                void this.validate();
            }, validationInterval);
        } catch {
            await this.stop();

            console.warn("[StreamKit] OAuth session unavailable");
        }
    }

    async stop(): Promise<void> {
        this.running = false;
        this.invalidateSession();

        if (this.validationTimer !== null) {
            window.clearInterval(this.validationTimer);
            this.validationTimer = null;
        }

        if (this.storageListener !== null) {
            const listener = this.storageListener;
            this.storageListener = null;

            await GM.removeValueChangeListener(listener);
        }

        if (this.validationTask !== null) {
            await this.validationTask;
        }
    }

    async getSession(): Promise<OAuthSession | null> {
        if (!this.running) {
            return null;
        }

        try {
            const tokens = await loadTokens();

            if (tokens === null) {
                this.invalidateSession();
                return null;
            }

            if (
                this.session?.accessToken !== tokens.accessToken ||
                Date.now() >= this.session.expiresAt ||
                Date.now() - this.validatedAt >= validationInterval
            ) {
                await this.validate();
            }

            return this.session;
        } catch {
            this.invalidateSession();
            return null;
        }
    }
}