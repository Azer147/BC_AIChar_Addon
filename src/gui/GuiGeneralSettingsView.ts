import { GuiHelper, GuiFormField } from "./GuiHelper";
import GuiViewBase from "./GuiViewBase";
import { getCharacterGeneralSettings, saveSettings } from "@/utility/CharacterWrapper";
import StorageManager from "@/utility/StorageManager";
import { GuiMainView } from "./GuiMainView";
import { GeneralSettings } from "@/models/GeneralSettings";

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

        // Check first if we have anything we need
        const generalSettings = getCharacterGeneralSettings(this.character);
        if (!generalSettings) {
            // Build error page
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

        // General Settings (Player only)
        if (this.character.IsPlayer()) {
            const generalCard = this.buildGeneralCard();
            form.appendChild(generalCard);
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
