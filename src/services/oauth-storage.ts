import { platformConfig } from "../config";
import { deleteValue } from "./storage";

export const tokenStorageKey =
    `${platformConfig.namespace}.oauth.tokens`;

export const pendingAuthorizationKey =
    `${platformConfig.namespace}.oauth.pending`;

const twitchDataPrefix =
    `${platformConfig.namespace}.twitch.`;

export async function clearAuthorizationData(): Promise<void> {
    await deleteValue(tokenStorageKey);
    await deleteValue(pendingAuthorizationKey);

    const keys = await GM.listValues();

    for (const key of keys) {
        if (key.startsWith(twitchDataPrefix)) {
            await deleteValue(key);
        }
    }
}