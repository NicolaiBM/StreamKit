import { twitchOAuthConfig } from "./oauth";
import { readValue, writeValue } from "./storage";
import {
    tokenStorageKey,
    clearAuthorizationData,
} from "./oauth-storage";
import { platformConfig } from "../config";

const sessionLock = `${platformConfig.namespace}.oauth.session`;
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

async function tokensUnchanged(tokens: StoredTokens): Promise<boolean> {
    const current = await loadTokens();

    return current?.accessToken === tokens.accessToken &&
        current.refreshToken === tokens.refreshToken;
}

async function clearIfCurrent(tokens: StoredTokens): Promise<void> {
    if (await tokensUnchanged(tokens)) {
        await clearAuthorizationData();
    }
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
        await clearIfCurrent(tokens);

        console.warn("[Platform] Reauthorization required");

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
        await clearIfCurrent(tokens);
        return null;
    }

    const refreshedTokens: StoredTokens = {
        accessToken: result.access_token,
        refreshToken: result.refresh_token,
        expiresAt: requestedAt + result.expires_in * 1000,
        scopes: result.scope,
    };

    if (!(await tokensUnchanged(tokens))) {
        return null;
    }

    await writeValue(tokenStorageKey, {
        ...refreshedTokens,
    });

    console.info("[Platform] OAuth tokens refreshed");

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
        await clearIfCurrent(tokens);
        throw new Error("OAuth Client ID mismatch");
    }

    if (!hasRequiredScopes(result.scopes)) {
        await clearIfCurrent(tokens);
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

export type OAuthSessionStatus =
    | "stopped"
    | "checking"
    | "unauthorized"
    | "unavailable"
    | "authorized";

export class OAuthSessionManager {
    private session: OAuthSession | null = null;
    private status: OAuthSessionStatus = "stopped";
    private validatedAt = 0;
    private validationTimer: number | null = null;
    private storageListener: number | null = null;
    private running = false;
    private sessionGeneration = 0;
    private queue: Promise<void> = Promise.resolve();

    getStatus(): OAuthSessionStatus {
        return this.status;
    }

    private invalidateSession(status: OAuthSessionStatus): void {
        this.session = null;
        this.validatedAt = 0;
        this.status = status;
        this.sessionGeneration++;
    }

    private async performValidation(
        rejectedToken?: string,
    ): Promise<void> {
        if (!this.running) {
            return;
        }

        this.invalidateSession("checking");

        const generation = this.sessionGeneration;

        try {
            await navigator.locks.request(sessionLock, async () => {
                if (generation !== this.sessionGeneration) {
                    return;
                }

                let tokens = await loadTokens();

                if (tokens === null) {
                    this.invalidateSession("unauthorized");
                    return;
                }

                let session = rejectedToken === tokens.accessToken
                    ? null
                    : await validateToken(tokens);

                if (session === null) {
                    if (
                        generation !== this.sessionGeneration ||
                        !(await tokensUnchanged(tokens))
                    ) {
                        return;
                    }

                    const refreshed = await refreshTokens(tokens);

                    if (refreshed === null) {
                        if (generation === this.sessionGeneration) {
                            this.invalidateSession("unauthorized");
                        }

                        return;
                    }

                    tokens = refreshed;

                    session = await validateToken(tokens);

                    if (session === null) {
                        await clearIfCurrent(tokens);
                        this.invalidateSession("unauthorized");
                        return;
                    }
                }

                const unchanged = await tokensUnchanged(tokens);

                if (
                    generation !== this.sessionGeneration ||
                    !unchanged
                ) {
                    return;
                }

                this.session = session;
                this.validatedAt = Date.now();
                this.status = "authorized";

                console.info("[Platform] OAuth session validated");
            });
        } catch {
            if (generation === this.sessionGeneration) {
                this.invalidateSession("unavailable");

                console.warn("[Platform] OAuth session unavailable");
            }
        }
    }

    private enqueueValidation(
        rejectedToken?: string,
    ): Promise<void> {
        if (!this.running) {
            return Promise.resolve();
        }

        this.queue = this.queue.then(() =>
            this.performValidation(rejectedToken),
        );

        return this.queue;
    }

    validate(): Promise<void> {
        return this.enqueueValidation();
    }

    async recoverSession(
        rejectedToken: string,
    ): Promise<OAuthSession | null> {
        await this.enqueueValidation(rejectedToken);

        return this.status === "authorized"
            ? this.getSession()
            : null;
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
                        this.invalidateSession("unauthorized");

                        console.info(
                            "[Platform] OAuth session cleared",
                        );

                        return;
                    }

                    if (remote) {
                        this.invalidateSession("checking");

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

            console.warn("[Platform] OAuth session unavailable");
        }
    }

    async stop(): Promise<void> {
        this.running = false;
        this.invalidateSession("stopped");

        if (this.validationTimer !== null) {
            window.clearInterval(this.validationTimer);
            this.validationTimer = null;
        }

        if (this.storageListener !== null) {
            const listener = this.storageListener;
            this.storageListener = null;

            await GM.removeValueChangeListener(listener);
        }

        await this.queue;
    }

    async getSession(): Promise<OAuthSession | null> {
        if (!this.running) {
            return null;
        }

        try {
            await this.queue;

            const tokens = await loadTokens();

            if (tokens === null) {
                this.invalidateSession("unauthorized");
                return null;
            }

            if (
                this.session?.accessToken !== tokens.accessToken ||
                Date.now() >= this.session.expiresAt ||
                Date.now() - this.validatedAt >= validationInterval
            ) {
                await this.validate();
            }

            const session = this.session;
            const current = await loadTokens();

            if (
                session === null ||
                current?.accessToken !== session.accessToken ||
                Date.now() >= session.expiresAt ||
                Date.now() - this.validatedAt >= validationInterval
            ) {
                return null;
            }

            return this.session === session ? session : null;
        } catch {
            this.invalidateSession("unavailable");
            return null;
        }
    }
}