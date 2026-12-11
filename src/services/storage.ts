export type StorageValue =
    | string
    | number
    | boolean
    | null
    | readonly StorageValue[]
    | { readonly [key: string]: StorageValue };

export type StorageChangeListener = (
    key: string,
    oldValue: unknown,
    newValue: unknown,
    remote: boolean,
) => void;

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

export function subscribeToValue(
    key: string,
    listener: StorageChangeListener,
): Promise<number> {
    return GM.addValueChangeListener(key, listener);
}

export function unsubscribeFromValue(
    listenerId: number,
): Promise<void> {
    return GM.removeValueChangeListener(listenerId);
}