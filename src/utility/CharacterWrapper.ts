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
// Player-only: the AI connection (API key/model/prompt) is never synced to or from other characters.
export function getCharacterAiCharacterSettings(C: OtherCharacter | PlayerCharacter): AiCharacterSettings | undefined {
    if (C.IsPlayer()) return StorageManager.getAiCharacterSettings();
    return undefined;
}
export function saveSettings(C: OtherCharacter | PlayerCharacter) {
    if (C.IsPlayer()) {
        StorageManager.saveSettings();
    }
    else if (C.AIChar && C.MemberNumber) {
        RemoteModule.requestApplyOtherCharacterSettings(C.MemberNumber, C.AIChar);
    }
}

export function isCharacterHaveEchoItem(C: any): boolean {
    if (C && C.ECHO_INFO2 && C.ECHO_INFO2.服装拓展) {
        return true;
    }
    return false;
}