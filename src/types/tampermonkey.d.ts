export {};

declare global {
    const GM: {
        getValue(key: string, defaultValue?: unknown): Promise<unknown>;

        setValue(key: string, value: unknown): Promise<void>;

        deleteValue(key: string): Promise<void>;

        listValues(): Promise<string[]>;

        addValueChangeListener(
            key: string,
            callback: (
                key: string,
                oldValue: unknown,
                newValue: unknown,
                remote: boolean,
            ) => void,
        ): Promise<number>;

        removeValueChangeListener(
            listenerId: number,
        ): Promise<void>;

        registerMenuCommand(
            name: string,
            callback: () => void,
        ): Promise<number>;

        xmlHttpRequest(details: {
            method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
            url: string;
            headers?: Record<string, string>;
            data?: string;
            timeout?: number;
            anonymous?: boolean;
            redirect?: "follow" | "error" | "manual";
        }): Promise<{
            status: number;
            statusText: string;
            responseText: string;
            responseHeaders: string;
            finalUrl: string;
        }> & {
            abort(): void;
        };
    };
}