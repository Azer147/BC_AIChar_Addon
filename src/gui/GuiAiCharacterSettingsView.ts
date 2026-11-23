import { GuiHelper, GuiFormField } from "./GuiHelper";
import GuiViewBase from "./GuiViewBase";
import { getCharacterAiCharacterSettings, saveSettings } from "@/utility/CharacterWrapper";
import { AiCharacterSettings, AiCharacterPersona, DefaultAiCharacterSettings } from "@/models/AiCharacterSettings";
import ModuleManager from "@/utility/ModuleManager";
import { AiCharacterModule } from "@/modules/AiCharacterModule";
import { getNamedPlayerWardrobeSlots } from "@/utility/ItemUtility";

export class GuiAiCharacterSettingsView extends GuiViewBase {
    private shouldSaveSetting: boolean = false;
    private settings!: AiCharacterSettings;
    private charactersSectionContainer?: HTMLElement;
    // Which persona is shown/edited on this page - independent from settings.activeCharacterId (set in General Settings).
    private editingCharacterId!: string;

    private INFO_TEXT = `
        Connects this character to an AI model through <strong>OpenRouter</strong> (openrouter.ai). Once enabled, the AI will read chat directed at the character (whispers, or messages mentioning the character's name) and reply in character.<br>
        <br>
        - <strong>Characters:</strong> Save multiple personas, each with their own prompt describing who the AI should roleplay as and how it should behave. They share the same API Key and Model.<br>
        - Enabling the AI, the API Key/Model, and picking which character is active is done from <strong>General Settings</strong>.<br>
    `;

    private STRINGS = {
        PAGE_TITLE: "AI Character",
        INFO_TITLE: "How This Works",
        AWARENESS_TITLE: "Appearance Awareness",
        AWARE_OF_ITEMS_LABEL: "AI aware of items on characters",
        AWARE_OF_CLOTHES_LABEL: "AI aware of characters' clothes",
        ACTIONS_TITLE: "Allowed Actions",
        ALLOW_RESTRAIN_LABEL: "AI can equip & lock restraints/items",
        ALLOW_REMOVE_ITEM_LABEL: "AI can unlock & remove restraints/items",
        ALLOW_POSE_LABEL: "AI can change poses",
        ALLOW_STRIP_LABEL: "AI can strip clothes",
        ALLOW_DEVICES_LABEL: "AI can trigger shocks & change vibrators",
        ALLOW_ACTIVITIES_LABEL: "AI can perform physical activities (spank, pet, whip, etc.)",
        ALLOW_INTIMATE_LABEL: "AI can perform intimate/sexual activities",
        ALLOW_SELF_TARGET_LABEL: "AI can target itself (self-pose, self-strip, self-equip)",
        ALLOW_WARDROBE_LABEL: "AI can switch its own outfit using named BC Wardrobe slots",
        ALLOW_DRESS_OUTFIT_LABEL: "[EXPERIMENTAL] AI can dress characters in styled outfits",
        IDLE_TITLE: "Pacing: Follow-Up & Idle Behavior",
        FOLLOW_UP_ENABLED_LABEL: "Allow automatic follow-up turns for continuous actions (intimate acts, multi-step bondage)",
        IDLE_ENABLED_LABEL: "Allow AI to act on its own when the room is quiet",
        IDLE_INTERVAL_LABEL: "Idle interval (seconds)",
        IDLE_INTERVAL_DESC: "How long the room must stay quiet before the AI may take initiative (30-600s, capped at 2 consecutive idle turns).",
        CHARACTERS_TITLE: "Characters",
        SELECT_CHARACTER_LABEL: "Select Character",
        CHARACTER_NAME_LABEL: "Name",
        CHARACTER_NICKNAME_TITLE_LABEL: "Nickname Title",
        CHARACTER_NICKNAME_TITLE_DESC: "Optional prefix added before your original nickname/Name while AI is on with this persona (e.g. 'Mistress' -> 'Mistress Aze'). Reverts when AI turns off or switches.",
        CHARACTER_WARDROBE_OUTFIT_LABEL: "Persona Outfit (Wardrobe)",
        CHARACTER_WARDROBE_OUTFIT_DESC: "Optional BC Wardrobe outfit to wear when this persona is active. Reverts to your original clothes when AI turns off or switches.",
        CHARACTER_PROMPT_LABEL: "Character Prompt",
        CHARACTER_PROMPT_DESC: "Describe who the AI should roleplay as and how it should behave.",
        BTN_ADD_CHARACTER: "Add Character",
        BTN_REMOVE_CHARACTER: "Remove Character",
        BTN_RESET_PRESETS: "Reset Default Presets",
        CONFIRM_REMOVE_CHARACTER_TITLE: "Remove Character?",
        CONFIRM_REMOVE_CHARACTER_DESC: "This will permanently delete this character's saved prompt.",
        CONFIRM_RESET_PRESETS_TITLE: "Reset Default Presets?",
        CONFIRM_RESET_PRESETS_DESC: "This will restore all built-in presets to their latest defaults and add any missing ones. Your custom characters will be kept.",
        ERROR_LAST_CHARACTER_TITLE: "Cannot Remove",
        ERROR_LAST_CHARACTER_DESC: "At least one character must remain.",
    };

    constructor(parent: HTMLDivElement, C: OtherCharacter | PlayerCharacter) {
        super(parent, C);

        const settings = getCharacterAiCharacterSettings(this.character);
        if (!settings) {
            GuiHelper.buildErrorPage(parent);
            return;
        }
        this.settings = settings;
        this.editingCharacterId = settings.activeCharacterId;

        this.buildPage();
    }

    public update() {}

    public unload() {
        if (this.shouldSaveSetting) {
            saveSettings(this.character);
            ModuleManager.getModule<AiCharacterModule>("AiCharacterModule")?.syncPersonaOverrides();
        }
    }

    public buildPage() {
        GuiHelper.createContentTitle(this.parent, this.STRINGS.PAGE_TITLE, true);

        const form = document.createElement("div");
        form.style.display = "flex";
        form.style.flexDirection = "column";
        form.style.gap = "0.9em";

        const infoSection = GuiHelper.createInfoSection("info", this.STRINGS.INFO_TITLE, this.INFO_TEXT);
        form.appendChild(infoSection);

        GuiHelper.createContentTitle(form, this.STRINGS.AWARENESS_TITLE);
        form.appendChild(this.buildAwarenessCard());

        GuiHelper.createContentTitle(form, this.STRINGS.ACTIONS_TITLE);
        form.appendChild(this.buildActionsCard());

        GuiHelper.createContentTitle(form, this.STRINGS.IDLE_TITLE);
        form.appendChild(this.buildIdleCard());

        GuiHelper.createContentTitle(form, this.STRINGS.CHARACTERS_TITLE);
        const charactersSection = document.createElement("div");
        charactersSection.style.display = "flex";
        charactersSection.style.flexDirection = "column";
        charactersSection.style.gap = "0.9em";
        form.appendChild(charactersSection);
        this.appendCharactersSection(charactersSection);

        this.parent.appendChild(form);
    }

    private buildAwarenessCard(): HTMLElement {
        const FIELD_TITLE: GuiFormField = {
            html_id: "aichar-ai-awareness-title",
            label: this.STRINGS.AWARENESS_TITLE,
            type: "display-text",
            default_value: false
        };
        const FIELD_AWARE_ITEMS: GuiFormField = {
            html_id: "aichar-ai-aware-items",
            label: this.STRINGS.AWARE_OF_ITEMS_LABEL,
            type: "checkbox",
            default_value: this.settings.awareOfItems,
            onChange: (value: boolean) => {
                this.settings.awareOfItems = value;
                this.shouldSaveSetting = true;
            }
        };
        const FIELD_AWARE_CLOTHES: GuiFormField = {
            html_id: "aichar-ai-aware-clothes",
            label: this.STRINGS.AWARE_OF_CLOTHES_LABEL,
            type: "checkbox",
            default_value: this.settings.awareOfClothes,
            onChange: (value: boolean) => {
                this.settings.awareOfClothes = value;
                this.shouldSaveSetting = true;
            }
        };

        const featureTuple = GuiHelper.createFeatureToggleCard(FIELD_TITLE, true);
        const card = featureTuple.card;
        const content = featureTuple.contentArea;

        content.appendChild(GuiHelper.createFormField(FIELD_AWARE_ITEMS));
        content.appendChild(GuiHelper.createFormField(FIELD_AWARE_CLOTHES));

        return card;
    }

    private buildActionsCard(): HTMLElement {
        const FIELD_TITLE: GuiFormField = {
            html_id: "aichar-ai-actions-title",
            label: this.STRINGS.ACTIONS_TITLE,
            type: "display-text",
            default_value: false
        };
        const FIELD_ALLOW_RESTRAIN: GuiFormField = {
            html_id: "aichar-ai-allow-restrain",
            label: this.STRINGS.ALLOW_RESTRAIN_LABEL,
            type: "checkbox",
            default_value: this.settings.allowedActions.restrain,
            onChange: (value: boolean) => {
                this.settings.allowedActions.restrain = value;
                this.shouldSaveSetting = true;
            }
        };
        const FIELD_ALLOW_REMOVE_ITEM: GuiFormField = {
            html_id: "aichar-ai-allow-remove-item",
            label: this.STRINGS.ALLOW_REMOVE_ITEM_LABEL,
            type: "checkbox",
            default_value: this.settings.allowedActions.removeItem,
            onChange: (value: boolean) => {
                this.settings.allowedActions.removeItem = value;
                this.shouldSaveSetting = true;
            }
        };
        const FIELD_ALLOW_POSE: GuiFormField = {
            html_id: "aichar-ai-allow-pose",
            label: this.STRINGS.ALLOW_POSE_LABEL,
            type: "checkbox",
            default_value: this.settings.allowedActions.pose,
            onChange: (value: boolean) => {
                this.settings.allowedActions.pose = value;
                this.shouldSaveSetting = true;
            }
        };
        const FIELD_ALLOW_STRIP: GuiFormField = {
            html_id: "aichar-ai-allow-strip",
            label: this.STRINGS.ALLOW_STRIP_LABEL,
            type: "checkbox",
            default_value: this.settings.allowedActions.strip,
            onChange: (value: boolean) => {
                this.settings.allowedActions.strip = value;
                this.shouldSaveSetting = true;
            }
        };
        const FIELD_ALLOW_DEVICES: GuiFormField = {
            html_id: "aichar-ai-allow-devices",
            label: this.STRINGS.ALLOW_DEVICES_LABEL,
            type: "checkbox",
            default_value: this.settings.allowedActions.devices,
            onChange: (value: boolean) => {
                this.settings.allowedActions.devices = value;
                this.shouldSaveSetting = true;
            }
        };
        const FIELD_ALLOW_ACTIVITIES: GuiFormField = {
            html_id: "aichar-ai-allow-activities",
            label: this.STRINGS.ALLOW_ACTIVITIES_LABEL,
            type: "checkbox",
            default_value: this.settings.allowedActions.activities,
            onChange: (value: boolean) => {
                this.settings.allowedActions.activities = value;
                this.shouldSaveSetting = true;
            }
        };
        const FIELD_ALLOW_INTIMATE: GuiFormField = {
            html_id: "aichar-ai-allow-intimate",
            label: this.STRINGS.ALLOW_INTIMATE_LABEL,
            type: "checkbox",
            default_value: this.settings.allowedActions.intimate,
            onChange: (value: boolean) => {
                this.settings.allowedActions.intimate = value;
                this.shouldSaveSetting = true;
            }
        };
        const FIELD_ALLOW_SELF_TARGET: GuiFormField = {
            html_id: "aichar-ai-allow-self-target",
            label: this.STRINGS.ALLOW_SELF_TARGET_LABEL,
            type: "checkbox",
            default_value: this.settings.allowedActions.selfTarget,
            onChange: (value: boolean) => {
                this.settings.allowedActions.selfTarget = value;
                this.shouldSaveSetting = true;
            }
        };
        const FIELD_ALLOW_WARDROBE: GuiFormField = {
            html_id: "aichar-ai-allow-wardrobe",
            label: this.STRINGS.ALLOW_WARDROBE_LABEL,
            type: "checkbox",
            default_value: this.settings.allowedActions.wardrobe,
            onChange: (value: boolean) => {
                this.settings.allowedActions.wardrobe = value;
                this.shouldSaveSetting = true;
            }
        };
        const FIELD_ALLOW_DRESS_OUTFIT: GuiFormField = {
            html_id: "aichar-ai-allow-dress-outfit",
            label: this.STRINGS.ALLOW_DRESS_OUTFIT_LABEL,
            type: "checkbox",
            default_value: this.settings.allowedActions.dressOutfit,
            onChange: (value: boolean) => {
                this.settings.allowedActions.dressOutfit = value;
                this.shouldSaveSetting = true;
            }
        };

        const featureTuple = GuiHelper.createFeatureToggleCard(FIELD_TITLE, true);
        const card = featureTuple.card;
        const content = featureTuple.contentArea;

        content.appendChild(GuiHelper.createFormField(FIELD_ALLOW_RESTRAIN));
        content.appendChild(GuiHelper.createFormField(FIELD_ALLOW_REMOVE_ITEM));
        content.appendChild(GuiHelper.createFormField(FIELD_ALLOW_POSE));
        content.appendChild(GuiHelper.createFormField(FIELD_ALLOW_STRIP));
        content.appendChild(GuiHelper.createFormField(FIELD_ALLOW_DEVICES));
        content.appendChild(GuiHelper.createFormField(FIELD_ALLOW_ACTIVITIES));
        content.appendChild(GuiHelper.createFormField(FIELD_ALLOW_INTIMATE));
        content.appendChild(GuiHelper.createFormField(FIELD_ALLOW_SELF_TARGET));
        content.appendChild(GuiHelper.createFormField(FIELD_ALLOW_WARDROBE));
        content.appendChild(GuiHelper.createFormField(FIELD_ALLOW_DRESS_OUTFIT));

        return card;
    }

    private buildIdleCard(): HTMLElement {
        const FIELD_FOLLOW_UP: GuiFormField = {
            html_id: "aichar-ai-follow-up-enabled",
            label: this.STRINGS.FOLLOW_UP_ENABLED_LABEL,
            type: "checkbox",
            default_value: this.settings.followUpEnabled !== false,
            onChange: (value: boolean) => {
                this.settings.followUpEnabled = value;
                this.shouldSaveSetting = true;
            }
        };
        const FIELD_IDLE_ENABLED: GuiFormField = {
            html_id: "aichar-ai-idle-enabled",
            label: this.STRINGS.IDLE_ENABLED_LABEL,
            type: "checkbox",
            default_value: this.settings.idleEnabled,
            onChange: (value: boolean) => {
                this.settings.idleEnabled = value;
                this.shouldSaveSetting = true;
            }
        };
        const FIELD_IDLE_INTERVAL: GuiFormField = {
            html_id: "aichar-ai-idle-interval",
            label: this.STRINGS.IDLE_INTERVAL_LABEL,
            description: this.STRINGS.IDLE_INTERVAL_DESC,
            type: "number",
            min_value: 30,
            max_value: 600,
            default_value: this.settings.idleIntervalSeconds,
            onChange: (value: number) => {
                this.settings.idleIntervalSeconds = Math.min(600, Math.max(30, Math.round(value || 90)));
                this.shouldSaveSetting = true;
            }
        };

        const followUpCard = document.createElement("div");
        followUpCard.className = "aichar-feature-card is-enabled";
        followUpCard.style.padding = "0.8em 1em";
        followUpCard.appendChild(GuiHelper.createFormField(FIELD_FOLLOW_UP));

        const featureTuple = GuiHelper.createFeatureToggleCard(FIELD_IDLE_ENABLED, this.settings.idleEnabled);
        const idleCard = featureTuple.card;
        const content = featureTuple.contentArea;

        content.appendChild(GuiHelper.createFormField(FIELD_IDLE_INTERVAL));

        const wrapper = document.createElement("div");
        wrapper.style.display = "flex";
        wrapper.style.flexDirection = "column";
        wrapper.style.gap = "0.7em";
        wrapper.appendChild(followUpCard);
        wrapper.appendChild(idleCard);

        return wrapper;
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

    private getEditingCharacter(): AiCharacterPersona {
        return this.settings.characters.find(c => c.id === this.editingCharacterId) ?? this.settings.characters[0];
    }

    private generatePersonaId(): string {
        return `persona-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
    }

    private addCharacter() {
        const persona: AiCharacterPersona = {
            id: this.generatePersonaId(),
            name: `Character ${this.settings.characters.length + 1}`,
            characterPrompt: "",
        };
        this.settings.characters.push(persona);
        this.editingCharacterId = persona.id;
        this.shouldSaveSetting = true;
        this.rebuildCharactersSection();
    }

    private removeCharacter() {
        if (this.settings.characters.length <= 1) {
            this.showErrorDialog(this.STRINGS.ERROR_LAST_CHARACTER_TITLE, this.STRINGS.ERROR_LAST_CHARACTER_DESC);
            return;
        }

        GuiHelper.showDialog(
            this.STRINGS.CONFIRM_REMOVE_CHARACTER_TITLE,
            this.STRINGS.CONFIRM_REMOVE_CHARACTER_DESC,
            [
                {
                    label: "YES",
                    isPrimary: true,
                    onClick: () => {
                        const removedId = this.editingCharacterId;
                        const index = this.settings.characters.findIndex(c => c.id === removedId);
                        if (index !== -1) {
                            this.settings.characters.splice(index, 1);
                        }
                        // If the removed persona was the active one, fall back to whatever remains and clear AI history.
                        if (this.settings.activeCharacterId === removedId) {
                            this.settings.activeCharacterId = this.settings.characters[0].id;
                            const ai = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
                            ai?.clearSessionHistory();
                            ai?.syncPersonaOverrides();
                        }
                        this.editingCharacterId = this.settings.characters[0].id;
                        this.shouldSaveSetting = true;
                        this.rebuildCharactersSection();
                    },
                },
                {
                    label: "NO",
                    isPrimary: false,
                    onClick: () => {},
                }
            ]
        );
    }

    private resetDefaultPresets() {
        GuiHelper.showDialog(
            this.STRINGS.CONFIRM_RESET_PRESETS_TITLE,
            this.STRINGS.CONFIRM_RESET_PRESETS_DESC,
            [
                {
                    label: "YES",
                    isPrimary: true,
                    onClick: () => {
                        for (const preset of DefaultAiCharacterSettings.characters) {
                            const existing = this.settings.characters.find(c => c.id === preset.id);
                            if (existing) {
                                existing.name = preset.name;
                                existing.characterPrompt = preset.characterPrompt;
                            } else {
                                this.settings.characters.push({ ...preset });
                            }
                        }
                        if (!this.settings.characters.some(c => c.id === this.editingCharacterId)) {
                            this.editingCharacterId = this.settings.characters[0].id;
                        }
                        this.shouldSaveSetting = true;
                        this.rebuildCharactersSection();
                    },
                },
                {
                    label: "NO",
                    isPrimary: false,
                    onClick: () => {},
                }
            ]
        );
    }

    private rebuildCharactersSection() {
        if (!this.charactersSectionContainer) return;
        this.charactersSectionContainer.innerHTML = "";
        this.appendCharactersSection(this.charactersSectionContainer);
    }

    private appendCharactersSection(container: HTMLElement): void {
        this.charactersSectionContainer = container;

        const editingCharacter = this.getEditingCharacter();

        const FIELD_SELECT: GuiFormField = {
            html_id: "aichar-ai-select-character",
            label: this.STRINGS.SELECT_CHARACTER_LABEL,
            type: "select",
            default_value: editingCharacter.id,
            options: this.settings.characters.map(c => ({ value: c.id, label: c.name })),
            onChange: (value: string) => {
                this.editingCharacterId = value;
                this.rebuildCharactersSection();
            }
        };
        container.appendChild(GuiHelper.createFormField(FIELD_SELECT));

        const FIELD_NAME: GuiFormField = {
            html_id: "aichar-ai-character-name",
            label: this.STRINGS.CHARACTER_NAME_LABEL,
            type: "text",
            default_value: editingCharacter.name,
            onChange: (value: string) => {
                editingCharacter.name = value.trim() || editingCharacter.name;
                this.shouldSaveSetting = true;
                this.rebuildCharactersSection();
            }
        };
        container.appendChild(GuiHelper.createFormField(FIELD_NAME));

        const FIELD_NICKNAME_TITLE: GuiFormField = {
            html_id: "aichar-ai-character-nickname-title",
            label: this.STRINGS.CHARACTER_NICKNAME_TITLE_LABEL,
            description: this.STRINGS.CHARACTER_NICKNAME_TITLE_DESC,
            type: "text",
            max_length: 16,
            default_value: editingCharacter.nicknameTitle ?? "",
            onChange: (value: string) => {
                editingCharacter.nicknameTitle = value.trim();
                this.shouldSaveSetting = true;
                if (editingCharacter.id === this.settings.activeCharacterId && this.settings.enable) {
                    ModuleManager.getModule<AiCharacterModule>("AiCharacterModule")?.syncPersonaOverrides();
                }
            }
        };
        container.appendChild(GuiHelper.createFormField(FIELD_NICKNAME_TITLE));

        const wardrobeSlots = getNamedPlayerWardrobeSlots();
        const currentOutfit = editingCharacter.wardrobeOutfit ?? "";
        const outfitStillExists = currentOutfit !== "" && wardrobeSlots.some(s => s.name === currentOutfit);
        if (currentOutfit !== "" && !outfitStillExists) {
            editingCharacter.wardrobeOutfit = "";
            this.shouldSaveSetting = true;
        }
        const outfitOptions = [
            { value: "", label: "No changes" },
            ...wardrobeSlots.map(s => ({ value: s.name, label: s.name })),
        ];
        const FIELD_WARDROBE_OUTFIT: GuiFormField = {
            html_id: "aichar-ai-character-wardrobe-outfit",
            label: this.STRINGS.CHARACTER_WARDROBE_OUTFIT_LABEL,
            description: this.STRINGS.CHARACTER_WARDROBE_OUTFIT_DESC,
            type: "select",
            default_value: outfitStillExists ? currentOutfit : "",
            options: outfitOptions,
            onChange: (value: string) => {
                editingCharacter.wardrobeOutfit = value;
                this.shouldSaveSetting = true;
                if (editingCharacter.id === this.settings.activeCharacterId && this.settings.enable) {
                    ModuleManager.getModule<AiCharacterModule>("AiCharacterModule")?.syncPersonaOverrides();
                }
            }
        };
        container.appendChild(GuiHelper.createFormField(FIELD_WARDROBE_OUTFIT));

        const FIELD_PROMPT: GuiFormField = {
            html_id: "aichar-ai-character-prompt",
            label: this.STRINGS.CHARACTER_PROMPT_LABEL,
            description: this.STRINGS.CHARACTER_PROMPT_DESC,
            type: "textarea",
            rows: 20,
            default_value: editingCharacter.characterPrompt,
            onChange: (value: string) => {
                editingCharacter.characterPrompt = value;
                this.shouldSaveSetting = true;
            }
        };
        container.appendChild(GuiHelper.createFormField(FIELD_PROMPT));

        const addBtn = document.createElement("button");
        addBtn.className = "aichar-main-btn";
        addBtn.style.flex = "none";
        addBtn.innerText = this.STRINGS.BTN_ADD_CHARACTER;
        addBtn.onclick = () => this.addCharacter();

        const removeBtn = document.createElement("button");
        removeBtn.className = "aichar-action-btn";
        removeBtn.style.flex = "none";
        removeBtn.innerText = this.STRINGS.BTN_REMOVE_CHARACTER;
        removeBtn.onclick = () => this.removeCharacter();

        const resetPresetsBtn = document.createElement("button");
        resetPresetsBtn.className = "aichar-action-btn";
        resetPresetsBtn.style.flex = "none";
        resetPresetsBtn.innerText = this.STRINGS.BTN_RESET_PRESETS;
        resetPresetsBtn.onclick = () => this.resetDefaultPresets();

        container.append(addBtn, removeBtn, resetPresetsBtn);
    }
}
