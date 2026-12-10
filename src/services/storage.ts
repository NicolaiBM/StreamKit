export type StorageValue =
    | string
    | number
    | boolean
    | null
    | readonly StorageValue[]
    | { readonly [key: string]: StorageValue };

export function readValue(key: string): Promise<unknown> {
    return GM.getValue(key);
}

export function writeValue(
    key: string,
    value: StorageValue,
): Promise<void> {
    return GM.setValue(key, value);
}

export function deleteValue(key: string): Promise<void> {
    return GM.deleteValue(key);
}