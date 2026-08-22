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
    aicharBtn: { x: number, y: number, w: number, h: number, label: string } =
        { x: 955, y: 500, w: 45, h: 45, label: "AIChar" };
    aicharRemoteBtn: { x: number, y: number, w: number, h: number, label: string } =
        { x: 90, y: 130, w: 60, h: 60, label: "AIChar" };

    constructor() {
        super("GeneralModule", "General", "Manages general settings and behaviors.");
        this.settings = StorageManager.getGeneralSettings();
        this.load();
    }

    isEnabled(): boolean {
        return StorageManager.getGlobalEnable();
    }

    load(): void {
        // Draw AIChar button
        this.hook.push(BC_SDK.hookFunction('ChatRoomTopMenuSync', 0, (args, next) => {
            next(args);

            if (this.settings.addChatRoomBtn && window.CurrentScreen == "ChatRoom") {
                DrawButton(this.aicharBtn.x, this.aicharBtn.y, this.aicharBtn.w, this.aicharBtn.h, this.aicharBtn.label, "White", "", "");
            }
        }));
        // Click AIChar button
        this.hook.push(BC_SDK.hookFunction('ChatRoomClick', 0, (args, next) => {
            if (this.settings.addChatRoomBtn == true) {
                if (MouseIn(this.aicharBtn.x, this.aicharBtn.y, this.aicharBtn.w, this.aicharBtn.h)) {
                    GuiMainView.toggleUi(Player);
                    return;
                }
            }
            next(args);
        }));
        // Draw Remote AIChar button
        this.hook.push(BC_SDK.hookFunction('InformationSheetRun', 10, (args, next) => {
            next(args);

            if ((<any>window).bcx?.inBcxSubscreen() || (<any>window).LSCG_REMOTE_WINDOW_OPEN) {
                return;
            }

            if (this.settings.addChatRoomBtn && window.CurrentScreen == "InformationSheet") {
                const C = InformationSheetSelection as OtherCharacter | PlayerCharacter;
                if (!C.IsPlayer() && C.AIChar) {
                    DrawButton(this.aicharRemoteBtn.x, this.aicharRemoteBtn.y, this.aicharRemoteBtn.w, this.aicharRemoteBtn.h, this.aicharRemoteBtn.label, "White", "", "");
                }
            }
        }));
        // Click Remote AIChar button
        this.hook.push(BC_SDK.hookFunction('InformationSheetClick', 1, (args, next) => {
            if ((<any>window).bcx?.inBcxSubscreen() || (<any>window).LSCG_REMOTE_WINDOW_OPEN) {
                next(args);
                return;
            }

            if (this.settings.addChatRoomBtn == true) {
                if (MouseIn(this.aicharRemoteBtn.x, this.aicharRemoteBtn.y, this.aicharRemoteBtn.w, this.aicharRemoteBtn.h)) {
                    const C = InformationSheetSelection as OtherCharacter | PlayerCharacter;
                    if (C && C.MemberNumber) {
                        InformationSheetExit();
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
                    return;
                }
            }
            next(args);
        }));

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