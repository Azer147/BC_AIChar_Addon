import { getAICharVersion } from "..";
import { DefaultGeneralSettings, GeneralInternalfields, GeneralSettings } from "./GeneralSettings";
import { DefaultRemoteAccessSettings, RemoteAccessSettings } from "./RemoteAccessSettings";

export interface CoreSettings {
    Enable: boolean;
    Version: string;
    GeneralModule: GeneralSettings;
    RemoteAccessSettings: RemoteAccessSettings;
}

export const DefaultCoreSettings: CoreSettings = {
    Enable: true,
    Version: getAICharVersion(),
    GeneralModule: DefaultGeneralSettings,
    RemoteAccessSettings: DefaultRemoteAccessSettings,
}

// Internal fields that should not be externally modified
// Needed mainly to prevent remote settings change (apply_settings) to change/apply these (which are likely outdated)
export const allInternalfields = GeneralInternalfields;
