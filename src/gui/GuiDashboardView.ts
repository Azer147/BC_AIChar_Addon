import { GuiHelper, GuiFormField } from "./GuiHelper";
import GuiViewBase from "./GuiViewBase";
import { GuiMainView } from "./GuiMainView";
import { AiCharacterSettings } from "@/models/AiCharacterSettings";
import { getCharacterAiCharacterSettings, saveSettings } from "@/utility/CharacterWrapper";
import ModuleManager from "@/utility/ModuleManager";
import { AiCharacterModule } from "@/modules/AiCharacterModule";
import { getNameOrNickname } from "@/utility/utility";
import { isBcxLoaded } from "@/utility/BcxClient";

export default class GuiDashboardView extends GuiViewBase {
    private settings?: AiCharacterSettings;
    private statusDisplay?: HTMLPreElement;
    private personaPreviewElem?: HTMLDivElement;
    private allowedPlayersContainer?: HTMLDivElement;
    private missingConfigBanner?: HTMLDivElement;

    constructor(parent: HTMLDivElement, C: OtherCharacter | PlayerCharacter) {
        super(parent, C);

        this.settings = getCharacterAiCharacterSettings(this.character);
        this.buildDashboardPage();
        this.update();
    }

    public update() {
        const isLocal = this.character.IsPlayer();

        if (this.missingConfigBanner && this.settings) {
            const missingSetup = isLocal
                ? (!this.settings.apiKey || !this.settings.model)
                : !this.settings.model;
            this.missingConfigBanner.style.display = missingSetup ? "flex" : "none";
        }

        if (this.statusDisplay) {
            if (!isLocal) {
                if (!this.settings) {
                    this.statusDisplay.innerText = "Remote AI settings not available.";
                } else {
                    const active = this.settings.characters.find(c => c.id === this.settings!.activeCharacterId);
                    const lines = [
                        `Target:    ${getNameOrNickname(this.character)} (#${this.character.MemberNumber}) [Remote]`,
                        `State:     ${this.settings.enable ? "Enabled" : "Paused / Disabled"}`,
                        `Persona:   ${active?.name ?? this.settings.activeCharacterId}`,
                        `Model:     ${this.settings.model || "(Not set)"}`,
                        `Idle:      ${this.settings.idleEnabled ? `On (${this.settings.idleIntervalSeconds}s)` : "Off"} | Follow-Ups: ${this.settings.followUpEnabled !== false ? "On" : "Off"}`,
                    ];
                    this.statusDisplay.innerText = lines.join("\n");
                }
            } else {
                const ai = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
                if (!ai) {
                    this.statusDisplay.innerText = "AiCharacterModule not loaded.";
                } else {
                    const s = ai.getDebugStatus();
                    const stateLabel = !s.enabled
                        ? "Paused / Disabled"
                        : s.isGenerating
                            ? "Thinking / Generating..."
                            : s.hasPendingFollowUp
                                ? `Follow-Up scheduled (${s.consecutiveFollowUps}/${s.maxConsecutiveFollowUps})`
                                : s.pendingCount > 0
                                    ? `Debouncing (${s.pendingCount} queued)`
                                    : "Ready / Listening";
                    const totalCachePct = s.totalPromptTokens > 0
                        ? Math.round((s.totalCachedTokens / s.totalPromptTokens) * 100)
                        : 0;
                    const idleLabel = s.idleEnabled
                        ? `On (${s.idleSecondsElapsed}s / ${s.idleIntervalSeconds}s)`
                        : "Off";

                    const bcxStatus = isBcxLoaded()
                        ? (this.settings?.allowedActions.bcx ? "Loaded (AI Control ON)" : "Loaded (AI Control OFF)")
                        : "Not detected";
                    const lines = [
                        `State:     ${stateLabel}`,
                        `Room:      ${s.roomName ?? "(Not in room)"} (${s.actionableTargetCount} other player${s.actionableTargetCount === 1 ? "" : "s"})`,
                        `Memory:    ${s.historyLength} msgs in context | ${s.sessionTurns} turns logged`,
                        `Idle:      ${idleLabel} | Follow-Ups: ${s.followUpEnabled ? "On" : "Off"} (${s.consecutiveFollowUps}/${s.maxConsecutiveFollowUps})`,
                        `BCX:       ${bcxStatus}`,
                        `Tokens:    in ${s.totalPromptTokens} (${totalCachePct}% cached) | out ${s.totalCompletionTokens}`,
                    ];
                    this.statusDisplay.innerText = lines.join("\n");
                }
            }
        }

        this.updatePersonaPreview();
    }

    public unload() {}

    public buildDashboardPage() {
        GuiHelper.createContentTitle(this.parent, "Dashboard", true);

        if (!this.settings) {
            GuiHelper.buildErrorPage(this.parent);
            return;
        }

        const form = document.createElement("div");
        form.style.display = "flex";
        form.style.flexDirection = "column";
        form.style.gap = "1em";

        // 1. Setup reminder if API Key or Model missing
        this.missingConfigBanner = this.buildMissingConfigBanner();
        form.appendChild(this.missingConfigBanner);

        // 2. Live Status Banner
        form.appendChild(this.buildStatusCard());

        // 3. Scene Controls (Enable AI, Active Persona, Quick Actions)
        GuiHelper.createContentTitle(form, "Scene Controls");
        form.appendChild(this.buildControlsCard(this.settings));

        // 4. Quick Permissions
        GuiHelper.createContentTitle(form, "Quick Action Permissions");
        form.appendChild(this.buildQuickPermissionsCard(this.settings));

        // 5. Room Players & Allowed Players Quick Picker
        GuiHelper.createContentTitle(form, "Room & Allowed Players");
        form.appendChild(this.buildAllowedPlayersCard(this.settings));

        this.parent.appendChild(form);
    }

    private buildMissingConfigBanner(): HTMLDivElement {
        const banner = document.createElement("div");
        banner.className = "aichar-feature-card is-enabled";
        banner.style.padding = "0.8em 1em";
        banner.style.borderColor = "var(--aichar-warn)";
        banner.style.background = "rgba(255, 193, 7, 0.1)";
        banner.style.display = "none";
        banner.style.justifyContent = "space-between";
        banner.style.alignItems = "center";
        banner.style.gap = "0.8em";

        const msg = document.createElement("span");
        msg.innerText = this.character.IsPlayer()
            ? "OpenRouter API Key (stored in this browser only) or Model ID is not configured yet."
            : "Model ID is not configured yet for this character.";
        msg.style.fontSize = "0.92em";

        const goBtn = document.createElement("button");
        goBtn.className = "aichar-main-btn";
        goBtn.style.flex = "none";
        goBtn.style.padding = "0.35em 0.8em";
        goBtn.innerText = "Configure Connection";
        goBtn.onclick = () => GuiMainView.navigateTo(this.character, "AI Rules & Connection");

        banner.appendChild(msg);
        banner.appendChild(goBtn);
        return banner;
    }

    private buildStatusCard(): HTMLElement {
        const card = document.createElement("div");
        card.className = "aichar-feature-card is-enabled";
        card.style.padding = "0.8em 1em";

        const pre = document.createElement("pre");
        pre.style.margin = "0";
        pre.style.whiteSpace = "pre-wrap";
        pre.style.fontSize = "0.9em";
        pre.style.lineHeight = "1.45";
        pre.innerText = "Loading status...";
        this.statusDisplay = pre;

        card.appendChild(pre);
        return card;
    }

    private updatePersonaPreview() {
        if (!this.personaPreviewElem || !this.settings) return;
        const active = this.settings.characters.find(c => c.id === this.settings!.activeCharacterId);
        if (!active) {
            this.personaPreviewElem.innerText = "";
            return;
        }
        const nick = active.nicknameTitle?.trim() ? `"${active.nicknameTitle.trim()}"` : "Unchanged";
        const outfit = active.wardrobeOutfit?.trim() ? `"${active.wardrobeOutfit.trim()}"` : "No changes";
        this.personaPreviewElem.innerText = `Persona overrides when AI is ON — Nickname: ${nick} | Outfit: ${outfit}`;
    }

    private buildControlsCard(settings: AiCharacterSettings): HTMLElement {
        const card = document.createElement("div");
        card.className = "aichar-feature-card is-enabled";
        card.style.padding = "1em";
        card.style.display = "flex";
        card.style.flexDirection = "column";
        card.style.gap = "0.8em";

        const FIELD_ENABLE: GuiFormField = {
            html_id: "aichar-dash-enable",
            label: "Enable AI Character Control",
            type: "checkbox",
            default_value: settings.enable,
            onChange: (value: boolean) => {
                settings.enable = value;
                saveSettings(this.character);
                if (this.character.IsPlayer()) {
                    ModuleManager.getModule<AiCharacterModule>("AiCharacterModule")?.syncPersonaOverrides();
                }
                GuiMainView.refreshHeaderBadge(this.character);
                this.update();
            }
        };

        const FIELD_PERSONA: GuiFormField = {
            html_id: "aichar-dash-active-persona",
            label: "Active Persona",
            type: "select",
            default_value: settings.activeCharacterId,
            options: settings.characters.map(c => ({ value: c.id, label: c.name })),
            onChange: (value: string) => {
                if (settings.activeCharacterId !== value) {
                    settings.activeCharacterId = value;
                    saveSettings(this.character);
                    if (this.character.IsPlayer()) {
                        const ai = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
                        ai?.clearSessionHistory();
                        ai?.syncPersonaOverrides();
                    }
                    GuiMainView.refreshHeaderBadge(this.character);
                    this.update();
                }
            }
        };

        card.appendChild(GuiHelper.createFormField(FIELD_ENABLE));
        card.appendChild(GuiHelper.createFormField(FIELD_PERSONA));

        const preview = document.createElement("div");
        preview.style.fontSize = "0.85em";
        preview.style.color = "var(--aichar-text-muted)";
        this.personaPreviewElem = preview;
        this.updatePersonaPreview();
        card.appendChild(preview);

        const personasBtn = document.createElement("button");
        personasBtn.className = "aichar-action-btn";
        personasBtn.innerText = "Edit Personas";
        personasBtn.onclick = () => GuiMainView.navigateTo(this.character, "Personas");

        if (this.character.IsPlayer()) {
            const clearBtn = document.createElement("button");
            clearBtn.className = "aichar-action-btn";
            clearBtn.innerText = "Clear Memory";
            clearBtn.onclick = () => {
                ModuleManager.getModule<AiCharacterModule>("AiCharacterModule")?.clearSessionHistory();
                this.update();
            };

            const idleBtn = document.createElement("button");
            idleBtn.className = "aichar-main-btn";
            idleBtn.innerText = "Force Idle Tick";
            idleBtn.onclick = () => {
                ModuleManager.getModule<AiCharacterModule>("AiCharacterModule")?.debugTriggerIdleTick();
                this.update();
            };

            const debugBtn = document.createElement("button");
            debugBtn.className = "aichar-action-btn";
            debugBtn.innerText = "Open Debug";
            debugBtn.onclick = () => GuiMainView.navigateTo(this.character, "Debug");

            card.appendChild(GuiHelper.createTwoElemRow(clearBtn, idleBtn));
            card.appendChild(GuiHelper.createTwoElemRow(personasBtn, debugBtn));
        } else {
            const rulesBtn = document.createElement("button");
            rulesBtn.className = "aichar-action-btn";
            rulesBtn.innerText = "AI Rules & Model";
            rulesBtn.onclick = () => GuiMainView.navigateTo(this.character, "AI Rules & Connection");
            card.appendChild(GuiHelper.createTwoElemRow(personasBtn, rulesBtn));
        }

        return card;
    }

    private buildQuickPermissionsCard(settings: AiCharacterSettings): HTMLElement {
        const card = document.createElement("div");
        card.className = "aichar-feature-card is-enabled";
        card.style.padding = "0.9em 1em";
        card.style.display = "flex";
        card.style.flexDirection = "column";
        card.style.gap = "0.6em";

        const makeToggle = (id: string, label: string, initial: boolean, setter: (v: boolean) => void) =>
            GuiHelper.createFormField({
                html_id: id,
                label,
                type: "checkbox",
                default_value: initial,
                onChange: (value: boolean) => {
                    setter(value);
                    saveSettings(this.character);
                }
            });

        card.appendChild(GuiHelper.createTwoElemRow(
            makeToggle("aichar-dash-restrain", "Equip & Lock Restraints", settings.allowedActions.restrain, v => settings.allowedActions.restrain = v),
            makeToggle("aichar-dash-remove", "Unlock & Remove Items", settings.allowedActions.removeItem, v => settings.allowedActions.removeItem = v)
        ));
        card.appendChild(GuiHelper.createTwoElemRow(
            makeToggle("aichar-dash-intimate", "Intimate / Sexual Acts", settings.allowedActions.intimate !== false, v => settings.allowedActions.intimate = v),
            makeToggle("aichar-dash-self", "Self-Targeting", settings.allowedActions.selfTarget !== false, v => settings.allowedActions.selfTarget = v)
        ));
        card.appendChild(GuiHelper.createTwoElemRow(
            makeToggle("aichar-dash-followup", "Follow-Up Turns (8s)", settings.followUpEnabled !== false, v => settings.followUpEnabled = v),
            makeToggle("aichar-dash-idle", "Autonomous Idle Ticks", settings.idleEnabled, v => settings.idleEnabled = v)
        ));

        const bcxAvailable = !this.character.IsPlayer() || isBcxLoaded();
        card.appendChild(GuiHelper.createTwoElemRow(
            GuiHelper.createFormField({
                html_id: "aichar-dash-bcx",
                label: bcxAvailable ? "BCX Rules & Curses" : "BCX Rules & Curses (BCX not detected)",
                type: "checkbox",
                disable: !bcxAvailable,
                default_value: settings.allowedActions.bcx === true,
                onChange: (value: boolean) => {
                    settings.allowedActions.bcx = value;
                    saveSettings(this.character);
                    this.update();
                }
            }),
            undefined
        ));

        return card;
    }

    private buildAllowedPlayersCard(settings: AiCharacterSettings): HTMLElement {
        const card = document.createElement("div");
        card.className = "aichar-feature-card is-enabled";
        card.style.padding = "1em";
        card.style.display = "flex";
        card.style.flexDirection = "column";
        card.style.gap = "0.7em";

        const container = document.createElement("div");
        container.style.display = "flex";
        container.style.flexDirection = "column";
        container.style.gap = "0.5em";
        this.allowedPlayersContainer = container;
        card.appendChild(container);

        this.renderAllowedPlayersPicker(settings);
        return card;
    }

    private renderAllowedPlayersPicker(settings: AiCharacterSettings) {
        if (!this.allowedPlayersContainer) return;
        this.allowedPlayersContainer.innerHTML = "";

        const modeDesc = document.createElement("div");
        modeDesc.style.fontSize = "0.88em";
        modeDesc.style.color = "var(--aichar-text-muted)";
        modeDesc.innerText = settings.allowedPlayers.length === 0
            ? "Currently reacting to EVERYONE in the room (addressing AI by name, whisper, or 2-person room). Add players below to restrict to a whitelist:"
            : `Whitelist active (${settings.allowedPlayers.length} player${settings.allowedPlayers.length === 1 ? "" : "s"}): only listed players are forwarded to the AI.`;
        this.allowedPlayersContainer.appendChild(modeDesc);

        const roomOthers = (typeof ChatRoomCharacter !== "undefined" ? ChatRoomCharacter : [])
            .filter(C => C.MemberNumber !== undefined && C.MemberNumber !== this.character.MemberNumber);

        if (roomOthers.length === 0) {
            const emptyRoom = document.createElement("div");
            emptyRoom.style.fontSize = "0.88em";
            emptyRoom.style.color = "var(--aichar-text-muted)";
            emptyRoom.innerText = "No other players currently in the room.";
            this.allowedPlayersContainer.appendChild(emptyRoom);
        } else {
            for (const C of roomOthers) {
                const memNum = C.MemberNumber!;
                const isAllowed = settings.allowedPlayers.some(p => p.memberNumber === memNum);

                const label = document.createElement("div");
                label.style.alignContent = "center";
                label.innerText = `${getNameOrNickname(C)} (#${memNum})`;

                const btn = document.createElement("button");
                btn.className = isAllowed ? "aichar-main-btn" : "aichar-action-btn";
                btn.style.flex = "none";
                btn.style.padding = "0.3em 0.8em";
                btn.innerText = isAllowed ? "Allowed ✓" : "Allow";
                btn.onclick = () => {
                    if (isAllowed) {
                        const idx = settings.allowedPlayers.findIndex(p => p.memberNumber === memNum);
                        if (idx !== -1) settings.allowedPlayers.splice(idx, 1);
                    } else {
                        settings.allowedPlayers.push({ memberNumber: memNum, memberName: getNameOrNickname(C) });
                    }
                    saveSettings(this.character);
                    this.renderAllowedPlayersPicker(settings);
                };

                const row = GuiHelper.createTwoElemRow(label, btn);
                row.style.borderBottom = "1px solid var(--aichar-border)";
                row.style.paddingBottom = "0.35em";
                this.allowedPlayersContainer.appendChild(row);
            }
        }

        // Show any whitelisted players not currently in the room
        const offlineAllowed = settings.allowedPlayers.filter(
            p => !roomOthers.some(c => c.MemberNumber === p.memberNumber)
        );
        for (const p of offlineAllowed) {
            const label = document.createElement("div");
            label.style.alignContent = "center";
            label.style.color = "var(--aichar-text-muted)";
            label.innerText = `${p.memberName} (#${p.memberNumber}) [Not in room]`;

            const removeBtn = document.createElement("button");
            removeBtn.className = "aichar-action-btn";
            removeBtn.style.flex = "none";
            removeBtn.style.padding = "0.3em 0.8em";
            removeBtn.innerText = "Remove";
            removeBtn.onclick = () => {
                const idx = settings.allowedPlayers.findIndex(x => x.memberNumber === p.memberNumber);
                if (idx !== -1) settings.allowedPlayers.splice(idx, 1);
                saveSettings(this.character);
                this.renderAllowedPlayersPicker(settings);
            };

            const row = GuiHelper.createTwoElemRow(label, removeBtn);
            row.style.borderBottom = "1px solid var(--aichar-border)";
            row.style.paddingBottom = "0.35em";
            this.allowedPlayersContainer.appendChild(row);
        }

        if (settings.allowedPlayers.length > 0) {
            const clearAllBtn = document.createElement("button");
            clearAllBtn.className = "aichar-action-btn";
            clearAllBtn.style.marginTop = "0.3em";
            clearAllBtn.innerText = "Clear Whitelist (React to Everyone)";
            clearAllBtn.onclick = () => {
                settings.allowedPlayers = [];
                saveSettings(this.character);
                this.renderAllowedPlayersPicker(settings);
            };
            this.allowedPlayersContainer.appendChild(clearAllBtn);
        }
    }
}
