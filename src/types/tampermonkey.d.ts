export {};

declare global {
    const GM: {
        getValue(key: string, defaultValue?: unknown): Promise<unknown>;
        setValue(key: string, value: unknown): Promise<void>;
        deleteValue(key: string): Promise<void>;
        registerMenuCommand(name: string, callback: () => void): Promise<number>;
    };
}