import { GeneralSettings } from "@/models/GeneralSettings";
import { ModuleBase } from "./ModuleBase";
import StorageManager from "@/utility/StorageManager";
import { BC_SDK } from "..";
import { GuiMainView } from "@/gui/GuiMainView";
import { RemoteModule } from "./RemoteModule";


export class GeneralModule extends ModuleBase {
    TICK_PERIOD_MS: number = 800; // 0.8sec
    lastTick: number = 0;

    settings: GeneralSettings;

    constructor() {
        super("GeneralModule", "General", "Manages general settings and behaviors.");
        this.settings = StorageManager.getGeneralSettings();
        this.load();
    }

    isEnabled(): boolean {
        return StorageManager.getGlobalEnable();
    }

    load(): void {
        // Register commands for AIChar
        CommandCombine([{
            Tag: 'aichar',
            Description: ": Toggle AI Character Mod UI Overlay. You can use optional argument [PlayerName] to use Remote Access on another Player.",
            Action: (args, msg, parsed) => {
                if (parsed.length > 0) {
                    const C: OtherCharacter | undefined = ChatRoomCharacter.find(c => c.Name.toLowerCase() == parsed[0].toLowerCase()) as OtherCharacter;
                    if (C && C.MemberNumber) {
                        if (!C.IsPlayer()) {
                            GuiMainView.toggleUi(C);
                            RemoteModule.requestCharacterAICharSettings(C.MemberNumber).then((char: OtherCharacter) => {
                            }).catch(() => {
                                //console.warn("AIChar: After requestCharacterAICharSettings: Rejected!");
                            });
                        } else {
                            GuiMainView.toggleUi(Player);
                        }
                    }
                } else {
                    GuiMainView.toggleUi(Player);
                }
            }
        }, {
            Tag: 'aichar-reset',
            Description: ": Reset AI Character Mod Addon to default settings",
            Action: (args, msg, parsed) => {
                // TODO: add arg account name to confirm reset ?
                StorageManager.resetSettings();
            }
        }]);
    }


    unload(): void {
        super.unload();
    }
}