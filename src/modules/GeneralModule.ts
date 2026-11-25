import { GeneralSettings } from "@/models/GeneralSettings";
import { ModuleBase } from "./ModuleBase";
import StorageManager from "@/utility/StorageManager";
import { GuiMainView } from "@/gui/GuiMainView";
import { RemoteModule } from "./RemoteModule";
import ModuleManager from "@/utility/ModuleManager";
import { AiCharacterModule } from "./AiCharacterModule";
import { ChatColor, sendLocalMessage } from "@/utility/utility";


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
            Description: ": Toggle UI overlay, or use subcommands: on | off | pause | clear | persona [name] | idle <on|off> | [PlayerName]",
            Action: (args, msg, parsed) => {
                if (parsed.length === 0) {
                    GuiMainView.toggleUi(Player);
                    return;
                }

                const sub = parsed[0].toLowerCase();
                const aiSettings = StorageManager.getAiCharacterSettings();
                const aiModule = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");

                if (sub === "on") {
                    aiSettings.enable = true;
                    StorageManager.saveSettings();
                    aiModule?.syncPersonaOverrides();
                    sendLocalMessage("AIChar: AI enabled.", ChatColor.Green);
                    return;
                }

                if (sub === "off" || sub === "pause") {
                    aiSettings.enable = false;
                    StorageManager.saveSettings();
                    aiModule?.syncPersonaOverrides();
                    sendLocalMessage("AIChar: AI paused/disabled.", ChatColor.Yellow);
                    return;
                }

                if (sub === "clear") {
                    aiModule?.clearSessionHistory();
                    sendLocalMessage("AIChar: AI conversation history cleared.", ChatColor.Green);
                    return;
                }

                if (sub === "idle") {
                    const arg = parsed[1]?.toLowerCase();
                    if (arg === "on") {
                        aiSettings.idleEnabled = true;
                        StorageManager.saveSettings();
                        sendLocalMessage(`AIChar: Idle ticks enabled (${aiSettings.idleIntervalSeconds}s).`, ChatColor.Green);
                    } else if (arg === "off") {
                        aiSettings.idleEnabled = false;
                        StorageManager.saveSettings();
                        sendLocalMessage("AIChar: Idle ticks disabled.", ChatColor.Yellow);
                    } else {
                        sendLocalMessage(`AIChar: Idle ticks are currently ${aiSettings.idleEnabled ? "ON" : "OFF"} (${aiSettings.idleIntervalSeconds}s). Use '/aichar idle on' or '/aichar idle off'.`, ChatColor.Blue);
                    }
                    return;
                }

                if (sub === "persona" || sub === "char") {
                    const query = parsed.slice(1).join(" ").trim().toLowerCase();
                    if (!query) {
                        const active = aiSettings.characters.find(c => c.id === aiSettings.activeCharacterId);
                        const list = aiSettings.characters.map(c => c.id === aiSettings.activeCharacterId ? `[${c.name}]` : c.name).join(", ");
                        sendLocalMessage(`AIChar: Active persona is "${active?.name ?? aiSettings.activeCharacterId}". Available: ${list}`, ChatColor.Blue);
                        return;
                    }
                    const match =
                        aiSettings.characters.find(c => c.id.toLowerCase() === query || c.name.toLowerCase() === query) ??
                        aiSettings.characters.find(c => c.name.toLowerCase().includes(query) || c.id.toLowerCase().includes(query));
                    if (!match) {
                        const list = aiSettings.characters.map(c => c.name).join(", ");
                        sendLocalMessage(`AIChar: Persona "${query}" not found. Available: ${list}`, ChatColor.Red);
                        return;
                    }
                    if (aiSettings.activeCharacterId !== match.id) {
                        aiSettings.activeCharacterId = match.id;
                        StorageManager.saveSettings();
                        aiModule?.clearSessionHistory();
                        aiModule?.syncPersonaOverrides();
                    }
                    sendLocalMessage(`AIChar: Switched active persona to "${match.name}" (history cleared).`, ChatColor.Green);
                    return;
                }

                // Fallback: open remote access UI for named player
                const targetQuery = parsed.join(" ").trim().toLowerCase();
                const C: OtherCharacter | undefined = ChatRoomCharacter.find(c =>
                    c.Name.toLowerCase() === targetQuery ||
                    (c.Nickname && c.Nickname.toLowerCase() === targetQuery) ||
                    c.Name.toLowerCase() === sub
                ) as OtherCharacter;
                if (C && C.MemberNumber) {
                    if (!C.IsPlayer()) {
                        GuiMainView.toggleUi(C);
                        RemoteModule.requestCharacterAICharSettings(C.MemberNumber).then(() => {
                        }).catch(() => {});
                    } else {
                        GuiMainView.toggleUi(Player);
                    }
                } else {
                    sendLocalMessage(`AIChar: Unknown subcommand or player "${parsed[0]}". Try: /aichar [on|off|pause|clear|persona|idle]`, ChatColor.Yellow);
                }
            }
        }, {
            Tag: 'aichar-reset',
            Description: ": Reset AI Character Mod Addon to default settings",
            Action: () => {
                StorageManager.resetSettings();
            }
        }]);
    }


    unload(): void {
        super.unload();
    }
}
