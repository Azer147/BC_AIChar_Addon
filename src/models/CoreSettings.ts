import { getAICharVersion } from "..";
import { AiCharacterInternalfields, AiCharacterSettings, DefaultAiCharacterSettings } from "./AiCharacterSettings";
import { DefaultGeneralSettings, GeneralInternalfields, GeneralSettings } from "./GeneralSettings";
import { DefaultRemoteAccessSettings, RemoteAccessSettings } from "./RemoteAccessSettings";

export interface CoreSettings {
    Enable: boolean;
    Version: string;
    GeneralModule: GeneralSettings;
    RemoteAccessSettings: RemoteAccessSettings;
    AiCharacterModule: AiCharacterSettings;
}

// The subset of CoreSettings that is safe to broadcast to other characters in the room.
// AiCharacterModule (API key, model, prompt) is deliberately excluded - see RemoteModule.boradcastAtbSettings.
export type PublicCoreSettings = Omit<CoreSettings, "AiCharacterModule">;

export const DefaultCoreSettings: CoreSettings = {
    Enable: true,
    Version: getAICharVersion(),
    GeneralModule: DefaultGeneralSettings,
    RemoteAccessSettings: DefaultRemoteAccessSettings,
    AiCharacterModule: DefaultAiCharacterSettings,
}

// Internal fields that should not be externally modified
// Needed mainly to prevent remote settings change (apply_settings) to change/apply these (which are likely outdated)
export const allInternalfields = GeneralInternalfields.concat(AiCharacterInternalfields);
