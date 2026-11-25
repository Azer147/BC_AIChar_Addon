import { GeneralSettings } from "@/models/GeneralSettings";
import StorageManager from "./StorageManager";
import { RemoteModule } from "@/modules/RemoteModule";
import { RemoteAccessSettings } from "@/models/RemoteAccessSettings";
import { AiCharacterSettings } from "@/models/AiCharacterSettings";

/**
 * Wrappers to handle most Character access between PlayerCharacter and OhterCharacter
 * This is mainly needed for Gui*Views that should work for both PlayerCharacter and OtherCharacter
 */

/**
 * Settings Wrapper
 */
export function getCharacterGeneralSettings(C: OtherCharacter | PlayerCharacter): GeneralSettings | undefined {
    if (C.IsPlayer()) return StorageManager.getGeneralSettings();
    if (C.AIChar && C.AIChar.GeneralModule) return C.AIChar.GeneralModule;
    return undefined;
}
export function getCharacterRemoteAccessSettings(C: OtherCharacter | PlayerCharacter): RemoteAccessSettings | undefined {
    if (C.IsPlayer()) return StorageManager.getRemoteAccessSettings();
    if (C.AIChar && C.AIChar.RemoteAccessSettings) return C.AIChar.RemoteAccessSettings;
    return undefined;
}
// Returns local Player AI settings, or the synced sanitized AI settings of another character.
export function getCharacterAiCharacterSettings(C: OtherCharacter | PlayerCharacter): AiCharacterSettings | undefined {
    if (C.IsPlayer()) return StorageManager.getAiCharacterSettings();
    if (C.AIChar && C.AIChar.AiCharacterModule) return C.AIChar.AiCharacterModule;
    return undefined;
}
export function saveSettings(C: OtherCharacter | PlayerCharacter) {
    if (C.IsPlayer()) {
        StorageManager.saveSettings();
    }
    else if (C.AIChar && C.MemberNumber) {
        // Strip private local-only fields before pushing changes to another character
        const sanitized = JSON.parse(JSON.stringify(C.AIChar)) as any;
        if (sanitized?.AiCharacterModule) {
            delete sanitized.AiCharacterModule.apiKey;
            delete sanitized.AiCharacterModule.personaBackup;
        }
        RemoteModule.requestApplyOtherCharacterSettings(C.MemberNumber, sanitized);
    }
}

export function isCharacterHaveEchoItem(C: any): boolean {
    if (C && C.ECHO_INFO2 && C.ECHO_INFO2.服装拓展) {
        return true;
    }
    return false;
}