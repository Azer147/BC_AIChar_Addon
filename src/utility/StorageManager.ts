import { allInternalfields, CoreSettings, DefaultCoreSettings, PublicCoreSettings } from "@/models/CoreSettings";
import { GeneralSettings } from "@/models/GeneralSettings";
import { isCharHaveRemoteAccessOnTarget, RemoteAccessSettings } from "@/models/RemoteAccessSettings";
import { AiCharacterSettings, DefaultAiCharacterSettings } from "@/models/AiCharacterSettings";
import { getAICharVersion } from "..";

export default class StorageManager {
    private static globalSettings: CoreSettings = DefaultCoreSettings;
    static getGlobalEnable(): boolean {
        return StorageManager.globalSettings.Enable;
    }
    static setGlobalEnable(value: boolean) {
        StorageManager.globalSettings.Enable = value;
    }
    static getGeneralSettings(): GeneralSettings {
        return StorageManager.globalSettings.GeneralModule;
    }
    static getRemoteAccessSettings(): RemoteAccessSettings {
        return StorageManager.globalSettings.RemoteAccessSettings;
    }
    static getAiCharacterSettings(): AiCharacterSettings {
        return StorageManager.globalSettings.AiCharacterModule;
    }

    private static deepClone<T>(value: T): T {
        return JSON.parse(JSON.stringify(value)) as T;
    }

    // Returns a deep-cloned settings object safe to broadcast to other room characters.
    // Deliberately strips OpenRouter `apiKey` and player-local `personaBackup`.
    static getPublicSettings(): PublicCoreSettings {
        const aiCopy = StorageManager.deepClone(this.getAiCharacterSettings());
        aiCopy.apiKey = "";
        aiCopy.personaBackup = StorageManager.deepClone(DefaultAiCharacterSettings.personaBackup);

        const publicSettings: PublicCoreSettings = {
            Enable: this.getGlobalEnable(),
            Version: getAICharVersion(),
            GeneralModule: StorageManager.deepClone(this.getGeneralSettings()),
            RemoteAccessSettings: StorageManager.deepClone(this.getRemoteAccessSettings()),
            AiCharacterModule: aiCopy,
        };
        return publicSettings;
    }

    private static getLocalApiKeyStorageKey(): string {
        const memberId = typeof Player !== "undefined" && Player?.MemberNumber !== undefined
            ? String(Player.MemberNumber)
            : "default";
        return `aichar_openrouter_api_key_${memberId}`;
    }

    private static loadLocalApiKey(): string {
        try {
            if (typeof window !== "undefined" && window.localStorage) {
                return (window.localStorage.getItem(StorageManager.getLocalApiKeyStorageKey()) ?? "").trim();
            }
        } catch (err) {
            console.warn("AIChar: Failed to read local API key from localStorage:", err);
        }
        return "";
    }

    private static saveLocalApiKey(apiKey: string): void {
        try {
            if (typeof window !== "undefined" && window.localStorage) {
                const key = StorageManager.getLocalApiKeyStorageKey();
                const trimmed = (apiKey || "").trim();
                if (trimmed) {
                    window.localStorage.setItem(key, trimmed);
                } else {
                    window.localStorage.removeItem(key);
                }
            }
        } catch (err) {
            console.warn("AIChar: Failed to save local API key to localStorage:", err);
        }
    }

    // Save Player settings (API key stays strictly in local browser storage, never sent to BC server)
    static saveSettings() {
        const currentApiKey = Player.AIChar?.AiCharacterModule?.apiKey ?? "";
        StorageManager.saveLocalApiKey(currentApiKey);

        const cloudPayload = StorageManager.deepClone(Player.AIChar);
        if (cloudPayload?.AiCharacterModule) {
            cloudPayload.AiCharacterModule.apiKey = "";
        }
        Player.ExtensionSettings.AIChar = LZString.compressToBase64(JSON.stringify(cloudPayload));
        ServerPlayerExtensionSettingsSync("AIChar");
    }

    // Load Player settings
    static loadSettings() {
        let parsedData: any = {};
        if (Player.ExtensionSettings != undefined && Player.ExtensionSettings.AIChar != undefined) {
            const parsed = LZString.decompressFromBase64(Player.ExtensionSettings.AIChar);
            if (parsed) {
                parsedData = JSON.parse(parsed);
            }
        }

        const legacyCloudApiKey = typeof parsedData?.AiCharacterModule?.apiKey === "string"
            ? parsedData.AiCharacterModule.apiKey.trim()
            : "";

        parsedData = StorageManager.newVersionMigration(parsedData);
        StorageManager.globalSettings = StorageManager.cleanSavedData(parsedData);

        const localApiKey = StorageManager.loadLocalApiKey();
        if (localApiKey) {
            StorageManager.globalSettings.AiCharacterModule.apiKey = localApiKey;
        } else if (legacyCloudApiKey) {
            // Migrate legacy cloud key into localStorage; saveSettings() below strips it from ExtensionSettings.
            StorageManager.globalSettings.AiCharacterModule.apiKey = legacyCloudApiKey;
            StorageManager.saveLocalApiKey(legacyCloudApiKey);
        }

        Player.AIChar = StorageManager.globalSettings;
        StorageManager.saveSettings(); // Save immediately to clean up any old/corrupted data and scrub legacy server key
    }

    static resetSettings() {
        // Merge Default Settings in globalSettings, without changing any reference to avoud broken modules
        StorageManager.mergeSettings(StorageManager.globalSettings, StorageManager.buildDefaultSettings(), []);
        //StorageManager.globalSettings = StorageManager.cleanSavedData({});

        StorageManager.saveSettings();
    }

    // Specifics data migration on new version (if any necessary)
    private static newVersionMigration(parsedData: any) {
        if ("Version" in parsedData && StorageManager.cmpVersion(getAICharVersion(), parsedData["Version"]) > 0) {
            // New Version
            // TODO: Display new version dialog or Beep ?
        }
        // Always save the new version
        parsedData["Version"] = getAICharVersion();
        return parsedData;
    }

    // return a Deep copy of the default settings
    private static buildDefaultSettings(): CoreSettings {
        return JSON.parse(JSON.stringify(DefaultCoreSettings)) as CoreSettings;
    }

    // Makes savedData (parsed json) conform to the structure of defaults, removing unknown properties and filling missing ones with default values
    // Note: This will create a new CoreSettings object, not suitable for existing settings.
    public static cleanSavedData(savedData: any): CoreSettings {
        // buildDefaultSettings make a deep copy of default
        const baseSettings = StorageManager.buildDefaultSettings();
        // using baseSettings as a base object, we apply savedData to it without changing any reference.
        StorageManager.mergeSettings(baseSettings, savedData);

        // Ensure default character personas (such as Tester) exist in the characters list
        if (Array.isArray(baseSettings.AiCharacterModule?.characters)) {
            for (const defChar of DefaultAiCharacterSettings.characters) {
                const existing = baseSettings.AiCharacterModule.characters.find(c => c.id === defChar.id);
                if (!existing) {
                    baseSettings.AiCharacterModule.characters.push({ ...defChar });
                } else if (defChar.id === "tester" && existing.characterPrompt.includes("Tool Interactions Reference")) {
                    existing.characterPrompt = defChar.characterPrompt;
                }
            }
        }

        return baseSettings;
    }

    // Apply settings received from an external sender, enforcing RemoteAccessSettings permissions
    // and keeping private local fields (apiKey, personaBackup, GeneralModule) untouched.
    public static applyExternalSettingsToPlayer(
        sender: number,
        newSettings: CoreSettings
    ): { applied: boolean; aiChanged: boolean; activePersonaChanged: boolean } {
        const remoteAccessSettings = StorageManager.getRemoteAccessSettings();
        if (!remoteAccessSettings?.enable) {
            return { applied: false, aiChanged: false, activePersonaChanged: false };
        }

        const ignoredKeys: string[] = [...allInternalfields, "GeneralModule"];
        const canEditRemote = isCharHaveRemoteAccessOnTarget(sender, Player, remoteAccessSettings.remoteAccessSettingsPermission);
        const canEditAi = isCharHaveRemoteAccessOnTarget(sender, Player, remoteAccessSettings.aiSettingsPermission);

        if (!canEditRemote) {
            ignoredKeys.push("RemoteAccessSettings");
        }
        if (!canEditAi) {
            ignoredKeys.push("AiCharacterModule");
        }

        if (!canEditRemote && !canEditAi) {
            return { applied: false, aiChanged: false, activePersonaChanged: false };
        }

        const ai = StorageManager.globalSettings.AiCharacterModule;
        const prevActiveCharId = ai.activeCharacterId;

        StorageManager.mergeSettings(StorageManager.globalSettings, newSettings, ignoredKeys);

        if (canEditAi) {
            // Sanitize characters list & enforce invariants so remote input can never corrupt state
            if (!Array.isArray(ai.characters) || ai.characters.length === 0) {
                ai.characters = StorageManager.deepClone(DefaultAiCharacterSettings.characters);
            } else {
                const cleaned = ai.characters
                    .filter(c => c && typeof c === "object" && typeof c.id === "string" && c.id.trim().length > 0)
                    .map(c => ({
                        id: c.id.trim(),
                        name: typeof c.name === "string" && c.name.trim() ? c.name.trim() : "Persona",
                        characterPrompt: typeof c.characterPrompt === "string" ? c.characterPrompt : "",
                        nicknameTitle: typeof c.nicknameTitle === "string" ? c.nicknameTitle.slice(0, 20).trim() : "",
                        wardrobeOutfit: typeof c.wardrobeOutfit === "string" ? c.wardrobeOutfit : "",
                    }));
                ai.characters = cleaned.length > 0
                    ? cleaned
                    : StorageManager.deepClone(DefaultAiCharacterSettings.characters);
            }

            if (!ai.characters.some(c => c.id === ai.activeCharacterId)) {
                ai.activeCharacterId = ai.characters[0].id;
            }
            ai.idleIntervalSeconds = Math.min(600, Math.max(30, Math.round(Number(ai.idleIntervalSeconds) || 90)));
        }

        StorageManager.saveSettings();
        return {
            applied: true,
            aiChanged: canEditAi,
            activePersonaChanged: canEditAi && prevActiveCharId !== ai.activeCharacterId,
        };
    }

    // Apply newData to target, without changing any reference.
    public static mergeSettings<T extends Record<string, any>>(target: T, newData: any, ignoredKeys: string[] = []): void {
        if (!newData || typeof newData !== "object") {
            return;
        }

        for (const key in target) {
            if (Object.prototype.hasOwnProperty.call(target, key)) {
                const targetValue = target[key];
                const newValue = newData[key];

                // ignore empty property
                if (newValue === null || newValue === undefined) {
                    continue;
                }
                // ignore ignoredKeys
                if (ignoredKeys && ignoredKeys.length > 0 && ignoredKeys.includes(key)) {
                    continue;
                }

                // If the target property is a nested object, recursively mutate it
                if (typeof targetValue === "object" && targetValue !== null && !Array.isArray(targetValue)) {
                    StorageManager.mergeSettings(targetValue, newValue, ignoredKeys);
                }
                // Array value: must also be an array
                else if (Array.isArray(targetValue)) {
                    if (Array.isArray(newValue)) {
                        target[key] = newValue as any;
                    }
                }
                // Primitive value
                else {
                    if (newValue !== undefined && typeof newValue === typeof targetValue) {
                        target[key] = newValue;
                    }
                }
            }
        }
    }

    // Shamelessly copied from stackoverflow
    // Return 1 if a > b
    // Return -1 if a < b
    // Return 0 if equal
    private static cmpVersion(a, b) {
        var i, cmp, len;
        a = (a + '').split('.');
        b = (b + '').split('.');
        len = Math.max(a.length, b.length);
        for( i = 0; i < len; i++ ) {
            if( a[i] === undefined ) {
                a[i] = '0';
            }
            if( b[i] === undefined ) {
                b[i] = '0';
            }
            cmp = parseInt(a[i], 10) - parseInt(b[i], 10);
            if( cmp !== 0 ) {
                return (cmp < 0 ? -1 : 1);
            }
        }
        return 0;
    }
}