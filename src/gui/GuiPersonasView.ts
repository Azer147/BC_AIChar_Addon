import { GuiHelper, GuiFormField } from "./GuiHelper";
import GuiViewBase from "./GuiViewBase";
import { GuiMainView } from "./GuiMainView";
import { getCharacterAiCharacterSettings, saveSettings } from "@/utility/CharacterWrapper";
import { AiCharacterSettings, AiCharacterPersona, DefaultAiCharacterSettings } from "@/models/AiCharacterSettings";
import ModuleManager from "@/utility/ModuleManager";
import { AiCharacterModule } from "@/modules/AiCharacterModule";
import { getNamedPlayerWardrobeSlots } from "@/utility/ItemUtility";

export class GuiPersonasView extends GuiViewBase {
    private shouldSaveSetting: boolean = false;
    private settings!: AiCharacterSettings;
    private charactersSectionContainer?: HTMLElement;
    private editingCharacterId!: string;

    private STRINGS = {
        PAGE_TITLE: "Personas",
        SELECT_CHARACTER_LABEL: "Select Persona to Edit",
        CHARACTER_NAME_LABEL: "Name",
        CHARACTER_NICKNAME_TITLE_LABEL: "Persona Nickname",
        CHARACTER_NICKNAME_TITLE_DESC: "Optional nickname to wear while AI is ON with this persona (e.g. 'Mistress Aze'). Reverts to your original nickname when AI turns off or switches.",
        CHARACTER_WARDROBE_OUTFIT_LABEL: "Persona Outfit (Wardrobe)",
        CHARACTER_WARDROBE_OUTFIT_DESC: "Optional BC Wardrobe outfit to wear when this persona is active. Reverts to your original clothes when AI turns off or switches.",
        CHARACTER_PROMPT_LABEL: "Character Prompt",
        CHARACTER_PROMPT_DESC: "Describe who the AI should roleplay as and how it should behave.",
        BTN_SET_ACTIVE: "Set as Active Persona",
        BTN_IS_ACTIVE: "Currently Active ✓",
        BTN_ADD_CHARACTER: "Add Persona",
        BTN_DUPLICATE_CHARACTER: "Duplicate Persona",
        BTN_REMOVE_CHARACTER: "Remove Persona",
        BTN_RESET_PRESETS: "Reset Default Presets",
        CONFIRM_REMOVE_CHARACTER_TITLE: "Remove Persona?",
        CONFIRM_REMOVE_CHARACTER_DESC: "This will permanently delete this persona's saved prompt.",
        CONFIRM_RESET_PRESETS_TITLE: "Reset Default Presets?",
        CONFIRM_RESET_PRESETS_DESC: "This will restore all built-in presets to their latest defaults and add any missing ones. Your custom personas and nickname/outfit overrides will be kept.",
        ERROR_LAST_CHARACTER_TITLE: "Cannot Remove",
        ERROR_LAST_CHARACTER_DESC: "At least one persona must remain.",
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
            if (this.character.IsPlayer()) {
                ModuleManager.getModule<AiCharacterModule>("AiCharacterModule")?.syncPersonaOverrides();
            }
        }
    }

    public buildPage() {
        GuiHelper.createContentTitle(this.parent, this.STRINGS.PAGE_TITLE, true);

        const container = document.createElement("div");
        container.style.display = "flex";
        container.style.flexDirection = "column";
        container.style.gap = "0.9em";

        this.charactersSectionContainer = container;
        this.appendCharactersSection(container);
        this.parent.appendChild(container);
    }

    private showErrorDialog(title: string, description: string) {
        GuiHelper.showDialog(
            title,
            description,
            [{ label: "OK", onClick: () => {}, isPrimary: true }]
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

    private duplicateCharacter() {
        const current = this.getEditingCharacter();
        const copy: AiCharacterPersona = {
            ...current,
            id: this.generatePersonaId(),
            name: `${current.name} (Copy)`,
        };
        this.settings.characters.push(copy);
        this.editingCharacterId = copy.id;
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
                        if (this.settings.activeCharacterId === removedId) {
                            this.settings.activeCharacterId = this.settings.characters[0].id;
                            if (this.character.IsPlayer()) {
                                const ai = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
                                ai?.clearSessionHistory();
                                ai?.syncPersonaOverrides();
                            }
                            GuiMainView.refreshHeaderBadge(this.character);
                        }
                        this.editingCharacterId = this.settings.characters[0].id;
                        this.shouldSaveSetting = true;
                        this.rebuildCharactersSection();
                    },
                },
                { label: "NO", isPrimary: false, onClick: () => {} }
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
                                if (!existing.nicknameTitle && preset.nicknameTitle) {
                                    existing.nicknameTitle = preset.nicknameTitle;
                                }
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
                { label: "NO", isPrimary: false, onClick: () => {} }
            ]
        );
    }

    private rebuildCharactersSection() {
        if (!this.charactersSectionContainer) return;
        this.charactersSectionContainer.innerHTML = "";
        this.appendCharactersSection(this.charactersSectionContainer);
    }

    private appendCharactersSection(container: HTMLElement): void {
        const editingCharacter = this.getEditingCharacter();
        const isActive = editingCharacter.id === this.settings.activeCharacterId;

        const FIELD_SELECT: GuiFormField = {
            html_id: "aichar-ai-select-character",
            label: this.STRINGS.SELECT_CHARACTER_LABEL,
            type: "select",
            default_value: editingCharacter.id,
            options: this.settings.characters.map(c => ({
                value: c.id,
                label: c.id === this.settings.activeCharacterId ? `${c.name} (Active)` : c.name,
            })),
            onChange: (value: string) => {
                this.editingCharacterId = value;
                this.rebuildCharactersSection();
            }
        };

        const setActiveBtn = document.createElement("button");
        setActiveBtn.className = isActive ? "aichar-action-btn" : "aichar-main-btn";
        setActiveBtn.innerText = isActive ? this.STRINGS.BTN_IS_ACTIVE : this.STRINGS.BTN_SET_ACTIVE;
        setActiveBtn.disabled = isActive;
        setActiveBtn.style.alignSelf = "flex-end";
        setActiveBtn.onclick = () => {
            if (this.settings.activeCharacterId !== editingCharacter.id) {
                this.settings.activeCharacterId = editingCharacter.id;
                saveSettings(this.character);
                this.shouldSaveSetting = false;
                if (this.character.IsPlayer()) {
                    const ai = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
                    ai?.clearSessionHistory();
                    ai?.syncPersonaOverrides();
                }
                GuiMainView.refreshHeaderBadge(this.character);
                this.rebuildCharactersSection();
            }
        };

        const selectRow = GuiHelper.createTwoElemRow(GuiHelper.createFormField(FIELD_SELECT), setActiveBtn);
        selectRow.style.alignItems = "flex-end";
        container.appendChild(selectRow);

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

        const FIELD_NICKNAME_TITLE: GuiFormField = {
            html_id: "aichar-ai-character-nickname-title",
            label: this.STRINGS.CHARACTER_NICKNAME_TITLE_LABEL,
            description: this.STRINGS.CHARACTER_NICKNAME_TITLE_DESC,
            type: "text",
            max_length: 20,
            default_value: editingCharacter.nicknameTitle ?? "",
            onChange: (value: string) => {
                editingCharacter.nicknameTitle = value.trim();
                this.shouldSaveSetting = true;
                if (this.character.IsPlayer() && editingCharacter.id === this.settings.activeCharacterId && this.settings.enable) {
                    ModuleManager.getModule<AiCharacterModule>("AiCharacterModule")?.syncPersonaOverrides();
                }
            }
        };

        container.appendChild(GuiHelper.createTwoElemRow(
            GuiHelper.createFormField(FIELD_NAME),
            GuiHelper.createFormField(FIELD_NICKNAME_TITLE)
        ));

        if (this.character.IsPlayer()) {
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
        } else {
            const remoteOutfitNote = document.createElement("div");
            remoteOutfitNote.style.fontSize = "0.86em";
            remoteOutfitNote.style.color = "var(--aichar-text-muted)";
            const outfitLabel = editingCharacter.wardrobeOutfit?.trim() || "No changes";
            remoteOutfitNote.innerText = `Persona Outfit (Wardrobe): ${outfitLabel} (editable locally by player only)`;
            container.appendChild(remoteOutfitNote);
        }

        const FIELD_PROMPT: GuiFormField = {
            html_id: "aichar-ai-character-prompt",
            label: this.STRINGS.CHARACTER_PROMPT_LABEL,
            description: this.STRINGS.CHARACTER_PROMPT_DESC,
            type: "textarea",
            rows: 18,
            default_value: editingCharacter.characterPrompt,
            onChange: (value: string) => {
                editingCharacter.characterPrompt = value;
                this.shouldSaveSetting = true;
            }
        };
        container.appendChild(GuiHelper.createFormField(FIELD_PROMPT));

        const addBtn = document.createElement("button");
        addBtn.className = "aichar-main-btn";
        addBtn.innerText = this.STRINGS.BTN_ADD_CHARACTER;
        addBtn.onclick = () => this.addCharacter();

        const dupBtn = document.createElement("button");
        dupBtn.className = "aichar-action-btn";
        dupBtn.innerText = this.STRINGS.BTN_DUPLICATE_CHARACTER;
        dupBtn.onclick = () => this.duplicateCharacter();

        const removeBtn = document.createElement("button");
        removeBtn.className = "aichar-action-btn";
        removeBtn.innerText = this.STRINGS.BTN_REMOVE_CHARACTER;
        removeBtn.onclick = () => this.removeCharacter();

        const resetPresetsBtn = document.createElement("button");
        resetPresetsBtn.className = "aichar-action-btn";
        resetPresetsBtn.innerText = this.STRINGS.BTN_RESET_PRESETS;
        resetPresetsBtn.onclick = () => this.resetDefaultPresets();

        container.appendChild(GuiHelper.createTwoElemRow(addBtn, dupBtn));
        container.appendChild(GuiHelper.createTwoElemRow(removeBtn, resetPresetsBtn));
    }
}
