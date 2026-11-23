import { GuiHelper, GuiFormField } from "./GuiHelper";
import GuiViewBase from "./GuiViewBase";
import { getCharacterGeneralSettings, getCharacterAiCharacterSettings, saveSettings } from "@/utility/CharacterWrapper";
import StorageManager from "@/utility/StorageManager";
import { GuiMainView } from "./GuiMainView";
import { GeneralSettings } from "@/models/GeneralSettings";
import { AiCharacterSettings } from "@/models/AiCharacterSettings";
import { getNameOrNickname } from "@/utility/utility";
import ModuleManager from "@/utility/ModuleManager";
import { AiCharacterModule } from "@/modules/AiCharacterModule";

export class GuiGeneralSettingsView extends GuiViewBase {
    private shouldSaveSetting: boolean = false;
    private generalSettings!: GeneralSettings;
    // Player-only: the AI connection is never synced to/from other characters, so this stays undefined for OtherCharacter.
    private aiCharacterSettings?: AiCharacterSettings;

    private STRINGS = {
        PAGE_TITLE: "General Settings",

        SECTION_ADVANCED: "Advanced Options",

        DIALOG_CONFIRM_TITLE: "Are You Sure ?",
        DIALOG_RESET_DESC: "This will reset all your settings to default.",

        AI_CHARACTER_ENABLE_LABEL: "Enable AI Character Control",
        ACTIVE_CHARACTER_LABEL: "Active Character",
        ALLOWED_PLAYERS_TITLE: "Allowed Players",
        ALLOWED_PLAYERS_DESC: "If this list is empty, the AI reacts to everyone. If not empty, only messages from players on this list are forwarded to the AI.",
        BTN_ADD: "Add",
        BTN_REMOVE: "Remove",
        ERROR_ADD_TITLE: "Cannot Add Player",
        ERROR_ALREADY_EXIST: "This player is already in the list.",
        ERROR_CANNOT_FIND_CHAR: "Cannot find Character (can happen if Character left the room)",
    };

    constructor(parent: HTMLDivElement, C: OtherCharacter | PlayerCharacter) {
        super(parent, C);

        // Check first if we have anything we need
        const generalSettings = getCharacterGeneralSettings(this.character);
        if (!generalSettings) {
            // Build error page
            GuiHelper.buildErrorPage(parent);
            return;
        }
        this.generalSettings = generalSettings;
        this.aiCharacterSettings = getCharacterAiCharacterSettings(this.character);

        this.buildGeneralPage();
    }

    public update() {}

    public unload() {
        if (this.shouldSaveSetting) {
            saveSettings(this.character);
        }
    }

    public buildGeneralPage() {
        GuiHelper.createContentTitle(this.parent, this.STRINGS.PAGE_TITLE, true);

        const form = document.createElement("div");
        form.style.display = "flex";
        form.style.flexDirection = "column";
        form.style.gap = "0.9em";

        // AI Character enable/active-character + General Settings (Player only)
        if (this.character.IsPlayer() && this.aiCharacterSettings) {
            form.appendChild(this.buildAiCharacterEnableCard(this.aiCharacterSettings));
        }

        if (this.character.IsPlayer()) {
            const generalCard = this.buildGeneralCard();
            form.appendChild(generalCard);
        }

        if (this.character.IsPlayer() && this.aiCharacterSettings) {
            GuiHelper.createContentTitle(form, this.STRINGS.ALLOWED_PLAYERS_TITLE);
            this.appendAllowedPlayersSection(form, this.aiCharacterSettings);
        }

        GuiHelper.createContentTitle(form, this.STRINGS.SECTION_ADVANCED, false);

        // Only show Gui/Emergency for Player
        if (this.character.IsPlayer()) {
            const guiCard = this.buildGuiCard();
            const emergencyCard = this.buildEmergencyCard();
            form.appendChild(guiCard);
            form.appendChild(emergencyCard);
        }

        this.parent.appendChild(form);
    }

    private buildAiCharacterEnableCard(aiCharacterSettings: AiCharacterSettings) {
        const FIELD_ENABLE: GuiFormField = {
            html_id: "aichar-ai-enable",
            label: this.STRINGS.AI_CHARACTER_ENABLE_LABEL,
            type: "checkbox",
            default_value: aiCharacterSettings.enable,
            onChange: (value: boolean) => {
                aiCharacterSettings.enable = value;
                this.shouldSaveSetting = true;
                ModuleManager.getModule<AiCharacterModule>("AiCharacterModule")?.syncPersonaOverrides();
            }
        };
        const FIELD_API_KEY: GuiFormField = {
            html_id: "aichar-ai-apikey",
            label: "OpenRouter API Key",
            description: "Create one at openrouter.ai/keys. Stored locally only.",
            type: "text",
            default_value: aiCharacterSettings.apiKey,
            onChange: (value: string) => {
                aiCharacterSettings.apiKey = value.trim();
                this.shouldSaveSetting = true;
            }
        };
        const FIELD_MODEL: GuiFormField = {
            html_id: "aichar-ai-model",
            label: "Model ID",
            description: "OpenRouter model id, e.g. anthropic/claude-sonnet-4.5. See openrouter.ai/models.",
            type: "text",
            default_value: aiCharacterSettings.model,
            onChange: (value: string) => {
                aiCharacterSettings.model = value.trim();
                this.shouldSaveSetting = true;
            }
        };
        const FIELD_ACTIVE_CHARACTER: GuiFormField = {
            html_id: "aichar-ai-active-character",
            label: this.STRINGS.ACTIVE_CHARACTER_LABEL,
            type: "select",
            default_value: aiCharacterSettings.activeCharacterId,
            options: aiCharacterSettings.characters.map(c => ({ value: c.id, label: c.name })),
            onChange: (value: string) => {
                if (aiCharacterSettings.activeCharacterId !== value) {
                    aiCharacterSettings.activeCharacterId = value;
                    this.shouldSaveSetting = true;
                    const ai = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
                    ai?.clearSessionHistory();
                    ai?.syncPersonaOverrides();
                }
            }
        };

        const featureTuple = GuiHelper.createFeatureToggleCard(FIELD_ENABLE, true);
        const card = featureTuple.card;
        const content = featureTuple.contentArea;

        content.appendChild(GuiHelper.createFormField(FIELD_API_KEY));
        content.appendChild(GuiHelper.createFormField(FIELD_MODEL));

        content.appendChild(GuiHelper.createFormField(FIELD_ACTIVE_CHARACTER));

        return card;
    }

    private showErrorDialog(title: string, description: string) {
        GuiHelper.showDialog(
            title,
            description,
            [
                {
                    label: "OK",
                    onClick: () => {},
                    isPrimary: true,
                }
            ]
        );
    }

    private addAllowedPlayer(aiCharacterSettings: AiCharacterSettings, memberNumberStr: string) {
        const memberNumber = parseInt(memberNumberStr);
        const C = ChatRoomGetCharacter(memberNumber) as OtherCharacter;
        if (!C) {
            this.showErrorDialog(this.STRINGS.ERROR_ADD_TITLE, this.STRINGS.ERROR_CANNOT_FIND_CHAR);
            return;
        }

        if (aiCharacterSettings.allowedPlayers.some(p => p.memberNumber === memberNumber)) {
            this.showErrorDialog(this.STRINGS.ERROR_ADD_TITLE, this.STRINGS.ERROR_ALREADY_EXIST);
            return;
        }

        aiCharacterSettings.allowedPlayers.push({ memberNumber: memberNumber, memberName: getNameOrNickname(C) });
        this.shouldSaveSetting = true;
    }

    private removeAllowedPlayer(aiCharacterSettings: AiCharacterSettings, memberNumber: number) {
        const index = aiCharacterSettings.allowedPlayers.findIndex(p => p.memberNumber === memberNumber);
        if (index !== -1) {
            aiCharacterSettings.allowedPlayers.splice(index, 1);
            this.shouldSaveSetting = true;
        }
    }

    private updateAllowedPlayersList(aiCharacterSettings: AiCharacterSettings, listElem: HTMLElement) {
        listElem.innerHTML = "";

        for (const player of aiCharacterSettings.allowedPlayers) {
            const text = `${player.memberName} (${player.memberNumber})`;
            const textElem = document.createElement("div");
            textElem.innerText = text;
            textElem.style.alignContent = "center";

            const removeBtn = document.createElement("button");
            removeBtn.className = "aichar-action-btn";
            removeBtn.innerText = this.STRINGS.BTN_REMOVE;
            removeBtn.style.marginTop = "0.3em";
            removeBtn.style.marginBottom = "0.3em";
            removeBtn.style.flex = "none";
            removeBtn.onclick = () => {
                this.removeAllowedPlayer(aiCharacterSettings, player.memberNumber);
                this.updateAllowedPlayersList(aiCharacterSettings, listElem);
            };

            const row = GuiHelper.createTwoElemRow(textElem, removeBtn);
            row.style.borderBottom = "1px solid var(--aichar-border)";
            listElem.appendChild(row);
        }
    }

    private appendAllowedPlayersSection(container: HTMLElement, aiCharacterSettings: AiCharacterSettings): void {
        const desc = document.createElement("p");
        desc.style.color = "var(--aichar-text-muted)";
        desc.innerText = this.STRINGS.ALLOWED_PLAYERS_DESC;
        container.appendChild(desc);

        const FIELD_CHAR_SELECT: GuiFormField = {
            html_id: "aichar-ai-allowed-char-select",
            label: "Select Character in the Room to Add",
            type: "select",
            options: [],
        };

        const playerList = document.createElement("div");
        this.updateAllowedPlayersList(aiCharacterSettings, playerList);

        for (const C of ChatRoomCharacter) {
            if (C.MemberNumber && C.MemberNumber !== Player.MemberNumber) {
                FIELD_CHAR_SELECT.options?.push({ value: C.MemberNumber.toString(), label: C.Name });
            }
        }
        const charSelect = GuiHelper.createFormField(FIELD_CHAR_SELECT);

        const addBtn = document.createElement("button");
        addBtn.className = "aichar-main-btn";
        addBtn.style.flex = "none";
        addBtn.innerText = this.STRINGS.BTN_ADD;
        addBtn.onclick = () => {
            const memberNumStr = GuiHelper.getFormFieldValue(container, FIELD_CHAR_SELECT) as string;
            this.addAllowedPlayer(aiCharacterSettings, memberNumStr);
            this.updateAllowedPlayersList(aiCharacterSettings, playerList);
        };

        container.append(playerList);
        container.append(charSelect);
        container.append(addBtn);
    }

    private buildGeneralCard() {
        const FIELD_TITLE: GuiFormField = {
            html_id: "aichar-general-title",
            label: "General Options",
            type: "display-text",
            default_value: false
        };
        const FIELD_EXCL_ABDL: GuiFormField = {
            html_id: "aichar-exclude-rand-abdl",
            label: "Prevent Random ABDL Items (Recommanded)",
            description: "Exclude ABDL Items for features that equip Random Items. (Recommanded to avoid getting Diapers equipped instead of Chastity Belt, which can happen too often.)",
            type: "checkbox",
            default_value: this.generalSettings.excludeRandomABDL,
            onChange: (value: boolean) => {
                this.generalSettings.excludeRandomABDL = value;
                this.shouldSaveSetting = true;
            }
        };

        const featureTuple = GuiHelper.createFeatureToggleCard(FIELD_TITLE, true);
        const mainCard = featureTuple.card;
        const mainContent = featureTuple.contentArea;

        const exclAbdl = GuiHelper.createFormField(FIELD_EXCL_ABDL);

        const row = GuiHelper.createTwoElemRow(exclAbdl, undefined);
        mainContent.appendChild(row);

        return mainCard;
    }

    private buildGuiCard() {
        const FIELD_TITLE: GuiFormField = {
            html_id: "aichar-gui-title",
            label: "GUI Options",
            type: "display-text",
            default_value: false
        };
        const FIELD_TEXT_SIZE: GuiFormField = {
            html_id: "aichar-text-size",
            label: "UI Text Scale",
            type: "select",
            default_value: this.generalSettings.textScale.toString(),
            options: [
                { value: "0.7", label: "70% (Very Small)" },
                { value: "0.85", label: "85% (Small)" },
                { value: "1", label: "100% (Regular)" },
                { value: "1.15", label: "115% (Big)" },
                { value: "1.3", label: "130% (Very Big)" },
            ],
            onChange: (value: string) => {
                let val = parseFloat(value);
                if (val > 1.5) val = 1.5;
                if (val < 0.5) val = 0.5;
                this.generalSettings.textScale = val;
                this.shouldSaveSetting = true;
                GuiMainView.updateGuiTextSize();
            }
        };

        const featureTuple = GuiHelper.createFeatureToggleCard(FIELD_TITLE, true);
        const mainCard = featureTuple.card;
        const mainContent = featureTuple.contentArea;

       const textSize = GuiHelper.createFormField(FIELD_TEXT_SIZE);

        const row = GuiHelper.createTwoElemRow(textSize, undefined);
        mainContent.appendChild(row);

        return mainCard;
    }

    private buildEmergencyCard() {
        const FIELD_TITLE: GuiFormField = {
            html_id: "aichar-emergency-title",
            label: "Emergency Options",
            type: "display-text",
            default_value: false
        };

        const featureTuple = GuiHelper.createFeatureToggleCard(FIELD_TITLE, true);
        const mainCard = featureTuple.card;
        const mainContent = featureTuple.contentArea;

        const resetBtn = document.createElement("button");
        resetBtn.className = "aichar-main-btn";
        resetBtn.style.background = "var(--aichar-danger)";
        resetBtn.innerText = `RESET TO DEFAULT SETTINGS`;
        resetBtn.addEventListener("click", () => {
            this.showConfirmDialog(this.STRINGS.DIALOG_CONFIRM_TITLE, this.STRINGS.DIALOG_RESET_DESC, () => {
                StorageManager.resetSettings();
                GuiMainView.doFullUpdate(this.character); // Update the page with new default value
            });
        });

        const row = GuiHelper.createTwoElemRow(resetBtn, undefined);
        mainContent.appendChild(row);

        return mainCard;
    }

    // Helper
    showConfirmDialog(title: string, description: string, onConfirmed: () => void) {
        GuiHelper.showDialog(
            title,
            description,
            [
                {
                    label: "YES",
                    onClick: () => { onConfirmed(); },
                    isPrimary: true,
                },
                {
                    label: "NO",
                    onClick: () => {},
                    isPrimary: false,
                }
            ]
        );
    }
}
