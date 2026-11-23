import { GuiHelper, GuiFormField } from "./GuiHelper";
import GuiViewBase from "./GuiViewBase";
import { getCharacterGeneralSettings, saveSettings } from "@/utility/CharacterWrapper";
import StorageManager from "@/utility/StorageManager";
import { GuiMainView } from "./GuiMainView";
import { GeneralSettings } from "@/models/GeneralSettings";
import ModuleManager from "@/utility/ModuleManager";
import { AiCharacterModule } from "@/modules/AiCharacterModule";

export class GuiGeneralSettingsView extends GuiViewBase {
    private shouldSaveSetting: boolean = false;
    private generalSettings!: GeneralSettings;

    private STRINGS = {
        PAGE_TITLE: "General Settings",
        SECTION_ADVANCED: "Advanced Options",
        DIALOG_CONFIRM_TITLE: "Are You Sure ?",
        DIALOG_RESET_DESC: "This will reset all your settings to default.",
    };

    constructor(parent: HTMLDivElement, C: OtherCharacter | PlayerCharacter) {
        super(parent, C);

        const generalSettings = getCharacterGeneralSettings(this.character);
        if (!generalSettings) {
            GuiHelper.buildErrorPage(parent);
            return;
        }
        this.generalSettings = generalSettings;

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

        if (this.character.IsPlayer()) {
            form.appendChild(this.buildGeneralCard());
        } else {
            const remoteNote = document.createElement("p");
            remoteNote.style.color = "var(--aichar-text-muted)";
            remoteNote.innerText = `Viewing remote addon settings for ${this.character.Name}. Use Remote Access Settings to configure permissions if granted.`;
            form.appendChild(remoteNote);
        }

        if (this.character.IsPlayer()) {
            GuiHelper.createContentTitle(form, this.STRINGS.SECTION_ADVANCED, false);
            form.appendChild(this.buildGuiCard());
            form.appendChild(this.buildEmergencyCard());
        }

        this.parent.appendChild(form);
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
            label: "Prevent Random ABDL Items (Recommended)",
            description: "Exclude ABDL Items for features that equip Random Items.",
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
        mainContent.appendChild(GuiHelper.createFormField(FIELD_EXCL_ABDL));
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
        mainContent.appendChild(GuiHelper.createFormField(FIELD_TEXT_SIZE));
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
                const ai = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
                if (ai) {
                    ai.settings.enable = false;
                    ai.syncPersonaOverrides();
                    ai.clearSessionHistory();
                }
                StorageManager.resetSettings();
                GuiMainView.doFullUpdate(this.character);
            });
        });

        mainContent.appendChild(GuiHelper.createTwoElemRow(resetBtn, undefined));
        return mainCard;
    }

    showConfirmDialog(title: string, description: string, onConfirmed: () => void) {
        GuiHelper.showDialog(
            title,
            description,
            [
                { label: "YES", onClick: () => { onConfirmed(); }, isPrimary: true },
                { label: "NO", onClick: () => {}, isPrimary: false }
            ]
        );
    }
}
