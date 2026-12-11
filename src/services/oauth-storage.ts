import { deleteValue } from "./storage";

export const tokenStorageKey = "streamkit.oauth.tokens";
export const pendingAuthorizationKey = "streamkit.oauth.pending";

const twitchDataPrefix = "streamkit.twitch.";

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