import { ModuleBase } from "./ModuleBase";
import StorageManager from "@/utility/StorageManager";
import { BC_SDK } from "..";
import { CoreSettings } from "@/models/CoreSettings";
import { GuiMainView } from "@/gui/GuiMainView";
import { ChatColor, getNameOrNicknameByMemberNumber, sendLocalMessage } from "@/utility/utility";
import ModuleManager from "@/utility/ModuleManager";
import type { AiCharacterModule } from "./AiCharacterModule";

export interface AICharDataRequest<T = any> {
    reqId: number;
    resolve: (data: T) => void;
    reject: (reason?: string) => void;
    timeoutId: ReturnType<typeof setTimeout>;
}

export interface MsgSyncSettings {
    type: "sync_settings";
    settings: any;
    reply: boolean;
    req_id?: number;
    target?: number;
}

export interface MsgApplySetting {
    type: "apply_settings";
    target: number;
    newSettings: any;
    //reply: boolean;
    //req_id?: number;
}

export interface MsgRequestSettings {
    type: "request_settings";
    target: number;
    reply: boolean;
    req_id?: number; // Mandatory for requests
}

export type AICharMessage = MsgSyncSettings | MsgRequestSettings | MsgApplySetting;

/**
 * Remote Access & Communication with other Character AIChar's Addon
 *
 * Disclaimer: This solution is heavily Copied / Inspired from BCX and LSCG.
 */
export class RemoteModule extends ModuleBase {
    private static nextUid = 1;
    private static activeRequestList = new Map<number, AICharDataRequest>();

    constructor() {
        super("RemoteModule", "Remote", "Manages AIChar network communication and data syncing.");
        this.load();
    }

    load(): void {
        // Send AIChar Settings to other ChatRoomCharacters when entering a room
        this.hook.push(BC_SDK.hookFunction('ChatRoomSync', 10, (args, next) => {
            // Try to not overload the server with everything going on when entering ChatRoom
            setTimeout(() => {
                RemoteModule.boradcastAICharSettings(true);
            }, 5000);
            return next(args);
        }));

        // Receive AIChar Data packets
        this.hook.push(BC_SDK.hookFunction('ChatRoomMessage', 10, (args, next) => {
            this.receiveAICharData(args[0]);
            next(args);
        }));
    }


/**
 * ====================
 * Public API to send AIChar request/commands to other Characters
 *
 * This allow to have requests return the data requested through promise
 * ====================
 */

    public static requestCharacterAICharSettings(targetMemberNumber: number): Promise<OtherCharacter> {
        let id = this.getUid();
        let promise = this.createNewRequest(id);
        RemoteModule.sendData({
            req_id: id,
            type: "request_settings",
            target: targetMemberNumber,
            reply: true
        }, targetMemberNumber);
        return promise;
    }

    public static boradcastAICharSettings(replyRequested: boolean, req_id?: number) {
        const publicSettings = StorageManager.getPublicSettings();
        RemoteModule.sendData({
            req_id: req_id,
            type: "sync_settings",
            target: undefined,
            settings: publicSettings,
            reply: replyRequested
        }, null);
    }

    public static requestApplyOtherCharacterSettings(targetMemberNumber: number, setting: CoreSettings) {
        //let id = this.getUid();
        //let promise = this.createNewRequest(id);
        RemoteModule.sendData({
            //req_id: id,
            type: "apply_settings",
            target: targetMemberNumber,
            newSettings: setting
            //reply: true
        }, targetMemberNumber);
        //return promise;
    }

/**
 * ====================
 * Request related functions (internal)
 *
 * This allow to have requests return the data requested through promise
 * ====================
 */

    private static getUid(): number {
        let ret = this.nextUid;
        this.nextUid += 1;
        return ret;
    }

    private static createNewRequest<T = any>(id: number, timeoutMs: number = 2500): Promise<T> {
        return new Promise((resolve, reject) => {
            const timeoutId = setTimeout(() => {
                if (RemoteModule.activeRequestList.has(id)) {
                    console.warn(`AIChar: DEBUG: request id=${id} rejected because of timeout.`);
                    RemoteModule.activeRequestList.delete(id);
                    reject(new Error("Request timed out"));
                }
            }, timeoutMs);

            let reqInfo: AICharDataRequest<T> = {
                reqId: id,
                resolve: resolve,
                reject: reject,
                timeoutId: timeoutId,
            };
            RemoteModule.activeRequestList.set(id, reqInfo);
        });
    }

    private static resolveRequest(id: number | undefined, data: any) {
        if (id && RemoteModule.activeRequestList.has(id)) {
            let reqInfo = RemoteModule.activeRequestList.get(id);
            clearTimeout(reqInfo?.timeoutId);
            RemoteModule.activeRequestList.delete(id);
            reqInfo?.resolve(data);
        }
    }


/**
 * ====================
 * Data Receivers & handlers (internal)
 *
 * receiveAICharData() receive all data from other characters AIChar addon
 * sendData() is the lowest level function to send data
 * ====================
 */

    private receiveAICharData(data: ServerChatRoomMessage) {
        if (!!data.Sender && data.Sender != Player.MemberNumber && data.Type == "Hidden" && data.Content == "AICharMsg" && !!data.Dictionary && !!data.Dictionary[0]) {
            let C = ChatRoomGetCharacter(data.Sender) as OtherCharacter;
            var msg = (data.Dictionary[0] as any).data as AICharMessage;

            const remoteAccessSettings = StorageManager.getRemoteAccessSettings();

            // playerIsTarget is also true if target not specified
            const playerIsTarget = (!msg.target || msg.target == Player.MemberNumber);
            //console.log(`AIChar: DEBUG: receiveAICharData from sender=${data.Sender} Player.MemberNumber=${Player.MemberNumber} to target=${msg.target} playerIsTarget=${playerIsTarget} msg.type=${msg.type}`);
            if (playerIsTarget) {
                switch (msg.type) {
                    case "sync_settings":
                        this.syncSettings(C, msg);
                        break;
                    case "request_settings":
                        // Send back setting with the same req_id
                        // TODO: send back only to req sender ?
                        RemoteModule.boradcastAICharSettings(false, msg.req_id);
                        break;
                    case "apply_settings": {
                        const result = StorageManager.applyExternalSettingsToPlayer(data.Sender, msg.newSettings);
                        if (result.applied) {
                            if (result.aiChanged) {
                                const ai = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
                                if (result.activePersonaChanged) {
                                    ai?.clearSessionHistory();
                                }
                                ai?.syncPersonaOverrides();
                            }
                            GuiMainView.doFullUpdate(Player);
                            RemoteModule.boradcastAICharSettings(false);
                            sendLocalMessage("AI Character Mod Settings have been updated by " + getNameOrNicknameByMemberNumber(data.Sender), ChatColor.Orange);
                        }
                        break;
                    }
                }
            }
        }
    }

    private syncSettings(Sender: OtherCharacter | null, msg: MsgSyncSettings) {
        if (!Sender) return;

        if (!Sender.AIChar) {
            Sender.AIChar = StorageManager.cleanSavedData(msg.settings);
        } else {
            // merge settings, so we don't destroy settings reference used.
            StorageManager.mergeSettings(Sender.AIChar, msg.settings);
        }
        CharacterLoadCanvas(Sender);

        if (msg.reply) {
            RemoteModule.boradcastAICharSettings(false);
        }
        if (msg.req_id) {
            RemoteModule.resolveRequest(msg.req_id, Sender);
        }
        // Ensure Gui stays up-to-date if showing for this Character
        GuiMainView.doFullUpdate(Sender);
    }


    private static sendData(data: AICharMessage, Target: number | null = null) {
        if (!ServerPlayerIsInChatRoom()) return;

        ServerSend("ChatRoomChat", {
            Content: "AICharMsg",
            Type: "Hidden",
            Target,
            Dictionary: [{ data }],
        } as any);
    }
}