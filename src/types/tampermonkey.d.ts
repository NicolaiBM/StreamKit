export {};

declare global {
    const GM: {
        getValue(key: string, defaultValue?: unknown): Promise<unknown>;
        setValue(key: string, value: unknown): Promise<void>;
        deleteValue(key: string): Promise<void>;

        registerMenuCommand(
            name: string,
            callback: () => void
        ): Promise<number>;

        xmlHttpRequest(details: {
            method: "GET" | "POST";
            url: string;
            headers?: Record<string, string>;
            data?: string;
            timeout?: number;
            anonymous?: boolean;
        }): Promise<{
            status: number;
            responseText: string;
        }>;
    };
}