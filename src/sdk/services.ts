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

export interface TwitchService {
    getCurrentUser(signal?: AbortSignal): Promise<TwitchUser>;

    getUser(
        login: string,
        signal?: AbortSignal,
    ): Promise<TwitchUser | null>;

    getStream(
        login: string,
        signal?: AbortSignal,
    ): Promise<TwitchStream | null>;

    sendChatMessage(
        login: string,
        message: string,
        signal?: AbortSignal,
    ): Promise<ChatMessageResult>;
}