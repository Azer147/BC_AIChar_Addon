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

    // Deliberately excludes AiCharacterModule (API key, model, prompt) - never broadcast that to the room.
    static getPublicSettings(): PublicCoreSettings {
        const publicSettings: PublicCoreSettings = {
            Enable: this.getGlobalEnable(),
            Version: getAICharVersion(),
            GeneralModule: this.getGeneralSettings(),
            RemoteAccessSettings: this.getRemoteAccessSettings()
        }
        return publicSettings;
    }

    // Save Player settings
    static saveSettings() {
        Player.ExtensionSettings.AIChar = LZString.compressToBase64(JSON.stringify(Player.AIChar));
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

        parsedData = StorageManager.newVersionMigration(parsedData);
        StorageManager.globalSettings = StorageManager.cleanSavedData(parsedData);

        Player.AIChar = StorageManager.globalSettings;
        StorageManager.saveSettings(); // Save immediately to clean up any old/corrupted data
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

    // Apply settings received, use mergeSettings
    // Also prevent applying internal settings that shouldn't modified from an external source
    public static applyExternalSettingsToPlayer(sender: number, newSettings: CoreSettings) {
        // Ignore all internal fields that shouldn't be changed
        const ignoredKeys = Object.assign([], allInternalfields);

        // Ignore everything sender does not have access based on RemoteAccessSettings
        const remoteAccessSettings = StorageManager.getRemoteAccessSettings();
        if (remoteAccessSettings) {
            if (!isCharHaveRemoteAccessOnTarget(sender, Player, remoteAccessSettings.remoteAccessSettingsPermission)) {
                ignoredKeys.push("RemoteAccessSettings");
            }

            // TODO
            /*if (!isCharHaveRemoteAccessOnTarget(sender, Player, remoteAccessSettings.harshSettingsPermission)) {
                ignoredKeys.push("");
            }
            if (!isCharHaveRemoteAccessOnTarget(sender, Player, remoteAccessSettings.lockSettingsPermission)) {
                ignoredKeys.push("");
            }
            if (!isCharHaveRemoteAccessOnTarget(sender, Player, remoteAccessSettings.fullLockSettingsPermission)) {
                ignoredKeys.push("");
            }*/
        }

        StorageManager.mergeSettings(StorageManager.globalSettings, newSettings, allInternalfields);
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
                    console.log("AIChar: DEBUG: mergeSettings: ignoring key: ", key);
                    continue;
                }

                // If the target property is a nested object, recursively mutate it
                if (typeof targetValue === "object" && targetValue !== null && !Array.isArray(targetValue)) {
                    StorageManager.mergeSettings(targetValue, newValue, ignoredKeys);
                }
                // Primitive value or Array
                else {
                    // Only apply if the saved value exists and matches the expected type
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