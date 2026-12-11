import { twitchOAuthConfig } from "./oauth";
import type {
    OAuthSession,
    OAuthSessionManager,
} from "./oauth-session";
import { readValue, writeValue } from "./storage";
import { platformConfig } from "../config";

const apiBaseUrl = "https://api.twitch.tv/helix/";
const requestTimeout = 15000;
const chatWindow = 30000;
const chatLimit = 20;
const channelInterval = 1000;

type ApiBucket = "general" | "chat";

interface ApiRequest {
    readonly method: "GET" | "POST";
    readonly endpoint: string;
    readonly query?: URLSearchParams;
    readonly body?: string;
    readonly broadcasterId?: string;
}

interface ApiResponse {
    readonly status: number;
    readonly responseText: string;
    readonly responseHeaders: string;
    readonly finalUrl: string;
}

export interface TwitchUser {
    readonly id: string;
    readonly login: string;
    readonly displayName: string;
}

export interface TwitchStream {
    readonly id: string;
    readonly userId: string;
    readonly userLogin: string;
    readonly title: string;
    readonly startedAt: string;
}

export type ChatMessageResult =
    | {
        readonly sent: true;
        readonly messageId: string;
    }
    | {
        readonly sent: false;
        readonly reason: string;
        readonly message: string;
    };

export type ApiErrorCode =
    | "unauthorized"
    | "forbidden"
    | "rate_limited"
    | "network_error"
    | "invalid_request"
    | "invalid_response"
    | "service_unavailable"
    | "not_found"
    | "cancelled"
    | "http_error";

export class ApiError extends Error {
    constructor(
        public readonly code: ApiErrorCode,
        public readonly status: number | null = null,
        public readonly retryAt: number | null = null,
    ) {
        super(`Twitch API: ${code}`);

        this.name = "ApiError";
    }
}

function checkCancellation(signal?: AbortSignal): void {
    if (signal?.aborted) {
        throw new ApiError("cancelled");
    }
}

function delay(
    milliseconds: number,
    signal?: AbortSignal,
): Promise<void> {
    checkCancellation(signal);

    return new Promise((resolve, reject) => {
        function cancel(): void {
            window.clearTimeout(timer);

            signal?.removeEventListener("abort", cancel);

            reject(new ApiError("cancelled"));
        }

        const timer = window.setTimeout(() => {
            signal?.removeEventListener("abort", cancel);

            resolve();
        }, milliseconds);

        signal?.addEventListener("abort", cancel, {
            once: true,
        });
    });
}

function isRecord(
    value: unknown,
): value is Record<string, unknown> {
    return typeof value === "object" &&
        value !== null &&
        !Array.isArray(value);
}

function isNonEmptyString(
    value: unknown,
): value is string {
    return typeof value === "string" &&
        value.length > 0;
}

function isTimestamp(value: unknown): value is number {
    return typeof value === "number" &&
        Number.isFinite(value) &&
        value >= 0;
}

function normalizeLogin(login: string): string {
    const normalized = login.trim().toLowerCase();

    if (!/^[a-z0-9_]{1,25}$/.test(normalized)) {
        throw new ApiError("invalid_request");
    }

    return normalized;
}

function parseHeaders(rawHeaders: string): Headers {
    const headers = new Headers();

    for (const line of rawHeaders.split(/\r?\n/)) {
        const separator = line.indexOf(":");

        if (separator <= 0) {
            continue;
        }

        headers.append(
            line.slice(0, separator).trim(),
            line.slice(separator + 1).trim(),
        );
    }

    return headers;
}

function readNumericHeader(
    headers: Headers,
    name: string,
): number | null {
    const value = headers.get(name);

    if (value === null || value.trim() === "") {
        return null;
    }

    const number = Number(value);

    return Number.isFinite(number) && number >= 0
        ? number
        : null;
}

function createRequestUrl(request: ApiRequest): URL {
    if (!/^[a-z0-9_-]+(?:\/[a-z0-9_-]+)*$/.test(
        request.endpoint,
    )) {
        throw new ApiError("invalid_request");
    }

    const url = new URL(request.endpoint, apiBaseUrl);

    if (request.query !== undefined) {
        url.search = request.query.toString();
    }

    return url;
}

function parseResponse(response: ApiResponse): unknown {
    if (response.status === 204) {
        return null;
    }

    try {
        return JSON.parse(response.responseText) as unknown;
    } catch {
        throw new ApiError(
            "invalid_response",
            response.status,
        );
    }
}

function readData(value: unknown): unknown[] {
    if (
        !isRecord(value) ||
        !Array.isArray(value["data"])
    ) {
        throw new ApiError("invalid_response");
    }

    return value["data"] as unknown[];
}

function parseUser(value: unknown): TwitchUser {
    if (
        !isRecord(value) ||
        !isNonEmptyString(value["id"]) ||
        !isNonEmptyString(value["login"]) ||
        !isNonEmptyString(value["display_name"])
    ) {
        throw new ApiError("invalid_response");
    }

    return {
        id: value["id"],
        login: value["login"],
        displayName: value["display_name"],
    };
}

function parseStream(value: unknown): TwitchStream {
    if (
        !isRecord(value) ||
        !isNonEmptyString(value["id"]) ||
        !isNonEmptyString(value["user_id"]) ||
        !isNonEmptyString(value["user_login"]) ||
        typeof value["title"] !== "string" ||
        !isNonEmptyString(value["started_at"]) ||
        !Number.isFinite(Date.parse(value["started_at"]))
    ) {
        throw new ApiError("invalid_response");
    }

    return {
        id: value["id"],
        userId: value["user_id"],
        userLogin: value["user_login"],
        title: value["title"],
        startedAt: value["started_at"],
    };
}

function parseChatResult(
    value: unknown,
): ChatMessageResult {
    const data = readData(value);

    if (data.length !== 1) {
        throw new ApiError("invalid_response");
    }

    const result = data[0];

    if (
        !isRecord(result) ||
        typeof result["is_sent"] !== "boolean"
    ) {
        throw new ApiError("invalid_response");
    }

    if (result["is_sent"]) {
        if (!isNonEmptyString(result["message_id"])) {
            throw new ApiError("invalid_response");
        }

        return {
            sent: true,
            messageId: result["message_id"],
        };
    }

    const reason = result["drop_reason"];

    if (
        !isRecord(reason) ||
        !isNonEmptyString(reason["code"]) ||
        typeof reason["message"] !== "string"
    ) {
        throw new ApiError("invalid_response");
    }

    return {
        sent: false,
        reason: reason["code"],
        message: reason["message"],
    };
}

function getBucket(request: ApiRequest): ApiBucket {
    return request.endpoint === "chat/messages"
        ? "chat"
        : "general";
}

function rateLimitKey(
    userId: string,
    bucket: ApiBucket,
): string {
    return `${platformConfig.namespace}.twitch.api.rate-limit.${userId}.${bucket}`;
}

function requestLock(
    userId: string,
    bucket: ApiBucket,
): string {
    return `${platformConfig.namespace}.api.request.${userId}.${bucket}`;
}

async function checkRateLimit(
    userId: string,
    bucket: ApiBucket,
): Promise<void> {
    const value = await readValue(
        rateLimitKey(userId, bucket),
    );

    if (isTimestamp(value) && value > Date.now()) {
        throw new ApiError(
            "rate_limited",
            null,
            value,
        );
    }
}

async function updateRateLimit(
    userId: string,
    bucket: ApiBucket,
    response: ApiResponse,
): Promise<void> {
    const headers = parseHeaders(response.responseHeaders);

    const remaining = readNumericHeader(
        headers,
        "Ratelimit-Remaining",
    );

    const reset = readNumericHeader(
        headers,
        "Ratelimit-Reset",
    );

    const retryAfter = readNumericHeader(
        headers,
        "Retry-After",
    );

    if (response.status !== 429 && remaining !== 0) {
        return;
    }

    const now = Date.now();

    const resetAt = reset === null
        ? 0
        : reset * 1000;

    const retryAt = retryAfter === null
        ? 0
        : now + retryAfter * 1000;

    const blockedUntil = Math.max(
        resetAt,
        retryAt,
        now + (response.status === 429 ? 60000 : 1000),
    );

    const key = rateLimitKey(userId, bucket);
    const existing = await readValue(key);

    await writeValue(
        key,
        isTimestamp(existing)
            ? Math.max(existing, blockedUntil)
            : blockedUntil,
    );
}

interface ChatAttempt {
    readonly timestamp: number;
    readonly broadcasterId: string;
}

function isChatAttempt(
    value: unknown,
): value is ChatAttempt {
    return isRecord(value) &&
        isTimestamp(value["timestamp"]) &&
        isNonEmptyString(value["broadcasterId"]);
}

async function reserveChatAttempt(
    userId: string,
    broadcasterId: string,
    signal?: AbortSignal,
): Promise<void> {
    const key = `${platformConfig.namespace}.twitch.chat.attempts.${userId}`;
    const stored = await readValue(key);
    const now = Date.now();

    const attempts = Array.isArray(stored)
        ? stored.filter(isChatAttempt).filter(
            (attempt) =>
                attempt.timestamp > now - chatWindow,
        )
        : [];

    if (attempts.length >= chatLimit) {
        const oldest = Math.min(
            ...attempts.map(
                (attempt) => attempt.timestamp,
            ),
        );

        throw new ApiError(
            "rate_limited",
            null,
            oldest + chatWindow,
        );
    }

    const latest = Math.max(
        0,
        ...attempts
            .filter(
                (attempt) =>
                    attempt.broadcasterId === broadcasterId,
            )
            .map(
                (attempt) => attempt.timestamp,
            ),
    );

    if (latest + channelInterval > now) {
        throw new ApiError(
            "rate_limited",
            null,
            latest + channelInterval,
        );
    }

    checkCancellation(signal);

    attempts.push({
        timestamp: now,
        broadcasterId,
    });

    await writeValue(
        key,
        attempts.map((attempt) => ({
            timestamp: attempt.timestamp,
            broadcasterId: attempt.broadcasterId,
        })),
    );
}

export class ApiService {
    private readonly pendingReads =
        new Map<string, Promise<unknown>>();

    constructor(
        private readonly oauthSession: OAuthSessionManager,
    ) {}

    private async requireSession(
        signal?: AbortSignal,
    ): Promise<OAuthSession> {
        checkCancellation(signal);

        const session = await this.oauthSession.getSession();

        checkCancellation(signal);

        if (session === null) {
            throw new ApiError("unauthorized");
        }

        return session;
    }

    private async execute(
        request: ApiRequest,
        session: OAuthSession,
        signal?: AbortSignal,
    ): Promise<ApiResponse> {
        checkCancellation(signal);

        const url = createRequestUrl(request);

        const headers: Record<string, string> = {
            Authorization: `Bearer ${session.accessToken}`,
            "Client-Id": twitchOAuthConfig.clientId,
            Accept: "application/json",
        };

        if (request.body !== undefined) {
            headers["Content-Type"] = "application/json";
        }

        if (request.broadcasterId !== undefined) {
            await reserveChatAttempt(
                session.userId,
                request.broadcasterId,
                signal,
            );
        }

        checkCancellation(signal);

        const task = GM.xmlHttpRequest({
            method: request.method,
            url: url.href,
            headers,
            timeout: requestTimeout,
            anonymous: true,
            redirect: "error",
            ...(request.body !== undefined
                ? { data: request.body }
                : {}),
        });

        let rejectCancellation!: (reason: ApiError) => void;

        const cancellation = new Promise<never>(
            (_resolve, reject) => {
                rejectCancellation = reject;
            },
        );

        const cancel = (): void => {
            rejectCancellation(new ApiError("cancelled"));

            try {
                task.abort();
            } catch {
                console.warn("[Platform] HTTP abort failed");
            }
        };

        const pending = Promise.race([
            task,
            cancellation,
        ]);

        let response: ApiResponse;

        try {
            signal?.addEventListener("abort", cancel, {
                once: true,
            });

            if (signal?.aborted) {
                cancel();
            }

            response = await pending;
        } catch {
            checkCancellation(signal);

            throw new ApiError("network_error");
        } finally {
            signal?.removeEventListener("abort", cancel);
        }

        if (
            new URL(response.finalUrl).origin !==
            new URL(apiBaseUrl).origin
        ) {
            throw new ApiError("invalid_response");
        }

        await updateRateLimit(
            session.userId,
            getBucket(request),
            response,
        );

        checkCancellation(signal);

        return response;
    }

    private async performRequest(
        request: ApiRequest,
        initialSession: OAuthSession,
        signal?: AbortSignal,
    ): Promise<unknown> {
        const bucket = getBucket(request);

        checkCancellation(signal);

        try {
            const result = await navigator.locks.request(
                requestLock(initialSession.userId, bucket),
                signal === undefined ? {} : { signal },
                async () => {
                    try {
                        let session =
                            await this.requireSession(signal);

                        if (
                            session.userId !== initialSession.userId
                        ) {
                            throw new ApiError("unauthorized");
                        }

                        let recovered = false;
                        let retried = false;

                        for (;;) {
                            checkCancellation(signal);

                            await checkRateLimit(
                                session.userId,
                                bucket,
                            );

                            const response = await this.execute(
                                request,
                                session,
                                signal,
                            );

                            if (
                                response.status >= 200 &&
                                response.status < 300
                            ) {
                                return {
                                    success: true as const,
                                    value: parseResponse(response),
                                };
                            }

                            if (
                                response.status === 401 &&
                                !recovered
                            ) {
                                recovered = true;

                                const replacement =
                                    await this.oauthSession
                                        .recoverSession(
                                            session.accessToken,
                                        );

                                checkCancellation(signal);

                                if (
                                    replacement?.userId !==
                                    session.userId
                                ) {
                                    throw new ApiError(
                                        "unauthorized",
                                        401,
                                    );
                                }

                                session = replacement;

                                if (request.method === "POST") {
                                    throw new ApiError(
                                        "unauthorized",
                                        401,
                                    );
                                }

                                continue;
                            }

                            if (
                                response.status === 503 &&
                                request.method === "GET" &&
                                !retried
                            ) {
                                retried = true;

                                await delay(1000, signal);

                                const current =
                                    await this.requireSession(signal);

                                if (
                                    current.userId !== session.userId
                                ) {
                                    throw new ApiError("unauthorized");
                                }

                                session = current;

                                continue;
                            }

                            switch (response.status) {
                                case 400:
                                case 422:
                                    throw new ApiError(
                                        "invalid_request",
                                        response.status,
                                    );

                                case 401:
                                    throw new ApiError(
                                        "unauthorized",
                                        401,
                                    );

                                case 403:
                                    throw new ApiError(
                                        "forbidden",
                                        403,
                                    );

                                case 404:
                                    throw new ApiError(
                                        "not_found",
                                        404,
                                    );

                                case 429: {
                                    const retryAt = await readValue(
                                        rateLimitKey(
                                            session.userId,
                                            bucket,
                                        ),
                                    );

                                    throw new ApiError(
                                        "rate_limited",
                                        429,
                                        isTimestamp(retryAt)
                                            ? retryAt
                                            : null,
                                    );
                                }

                                case 503:
                                    throw new ApiError(
                                        "service_unavailable",
                                        503,
                                    );

                                default:
                                    throw new ApiError(
                                        "http_error",
                                        response.status,
                                    );
                            }
                        }
                    } catch (error: unknown) {
                        return {
                            success: false as const,
                            error,
                        };
                    }
                },
            );

            if (!result.success) {
                throw result.error;
            }

            return result.value;
        } catch (error: unknown) {
            checkCancellation(signal);

            throw error;
        }
    }

    private async request(
        request: ApiRequest,
        signal?: AbortSignal,
        expectedUserId?: string,
    ): Promise<unknown> {
        const session = await this.requireSession(signal);

        if (
            expectedUserId !== undefined &&
            session.userId !== expectedUserId
        ) {
            throw new ApiError("unauthorized");
        }

        if (
            request.method !== "GET" ||
            signal !== undefined
        ) {
            return this.performRequest(
                request,
                session,
                signal,
            );
        }

        const url = createRequestUrl(request);
        const key = `${session.userId}:${url.href}`;

        const pending = this.pendingReads.get(key);

        if (pending !== undefined) {
            return pending;
        }

        const task = this.performRequest(
            request,
            session,
        ).finally(() => {
            this.pendingReads.delete(key);
        });

        this.pendingReads.set(key, task);

        return task;
    }

    async getUser(
        login: string,
        signal?: AbortSignal,
    ): Promise<TwitchUser | null> {
        const normalized = normalizeLogin(login);

        const response = await this.request({
            method: "GET",
            endpoint: "users",
            query: new URLSearchParams({
                login: normalized,
            }),
        }, signal);

        const data = readData(response);

        if (data.length === 0) {
            return null;
        }

        if (data.length !== 1) {
            throw new ApiError("invalid_response");
        }

        const user = parseUser(data[0]);

        if (user.login !== normalized) {
            throw new ApiError("invalid_response");
        }

        return user;
    }

    async getCurrentUser(
        signal?: AbortSignal,
    ): Promise<TwitchUser> {
        const session = await this.requireSession(signal);

        const response = await this.request({
            method: "GET",
            endpoint: "users",
        }, signal, session.userId);

        const data = readData(response);

        if (data.length !== 1) {
            throw new ApiError("invalid_response");
        }

        const user = parseUser(data[0]);

        if (user.id !== session.userId) {
            throw new ApiError("invalid_response");
        }

        return user;
    }

    async getStream(
        login: string,
        signal?: AbortSignal,
    ): Promise<TwitchStream | null> {
        const normalized = normalizeLogin(login);

        const response = await this.request({
            method: "GET",
            endpoint: "streams",
            query: new URLSearchParams({
                user_login: normalized,
                type: "live",
            }),
        }, signal);

        const data = readData(response);

        if (data.length === 0) {
            return null;
        }

        if (data.length !== 1) {
            throw new ApiError("invalid_response");
        }

        const stream = parseStream(data[0]);

        if (stream.userLogin !== normalized) {
            throw new ApiError("invalid_response");
        }

        return stream;
    }

    async sendChatMessage(
        login: string,
        message: string,
        signal?: AbortSignal,
    ): Promise<ChatMessageResult> {
        checkCancellation(signal);

        if (
            message.trim().length === 0 ||
            message.length > 500
        ) {
            throw new ApiError("invalid_request");
        }

        const session = await this.requireSession(signal);
        const user = await this.getUser(login, signal);

        if (user === null) {
            throw new ApiError("not_found");
        }

        const response = await this.request({
            method: "POST",
            endpoint: "chat/messages",
            broadcasterId: user.id,
            body: JSON.stringify({
                broadcaster_id: user.id,
                sender_id: session.userId,
                message,
            }),
        }, signal, session.userId);

        return parseChatResult(response);
    }
}
