import { GuiHelper, GuiFormField } from "./GuiHelper";
import GuiViewBase from "./GuiViewBase";
import { getCharacterAiCharacterSettings, saveSettings } from "@/utility/CharacterWrapper";
import { AiCharacterSettings } from "@/models/AiCharacterSettings";
import { isBcxLoaded } from "@/utility/BcxClient";

export class GuiAiCharacterSettingsView extends GuiViewBase {
    private shouldSaveSetting: boolean = false;
    private settings!: AiCharacterSettings;

    private INFO_TEXT = `
        Configure your <strong>OpenRouter</strong> connection, what the AI can see in the room, what actions it is allowed to take, and its pacing.<br>
        <br>
        Quick on/off controls, active persona switching, and the room whitelist live on the <strong>Dashboard</strong>; character prompts live under <strong>Personas</strong>.
    `;

    private STRINGS = {
        PAGE_TITLE: "AI Rules & Connection",
        INFO_TITLE: "Overview",
        CONNECTION_TITLE: "OpenRouter Connection",
        AWARENESS_TITLE: "Appearance Awareness",
        AWARE_OF_ITEMS_LABEL: "AI aware of items on characters (auto-enabled when item actions are on)",
        AWARE_OF_CLOTHES_LABEL: "AI aware of characters' clothes",
        ACTIONS_TITLE: "Allowed Actions",
        ALLOW_RESTRAIN_LABEL: "AI can equip, configure & lock restraints/items",
        ALLOW_REMOVE_ITEM_LABEL: "AI can unlock & remove restraints/items",
        ALLOW_POSE_LABEL: "AI can change poses",
        ALLOW_STRIP_LABEL: "AI can strip & restore clothes",
        ALLOW_DEVICES_LABEL: "AI can trigger shocks & change vibrators",
        ALLOW_ACTIVITIES_LABEL: "AI can perform physical activities (spank, pet, whip, etc.)",
        ALLOW_INTIMATE_LABEL: "AI can perform intimate/sexual activities",
        ALLOW_SELF_TARGET_LABEL: "AI can target itself (self-pose, self-strip, self-equip, attempt_escape)",
        ALLOW_WARDROBE_LABEL: "AI can switch its own outfit using named BC Wardrobe slots",
        ALLOW_DRESS_OUTFIT_LABEL: "[EXPERIMENTAL] AI can dress characters in styled outfits",
        ALLOW_BCX_LABEL: "[BCX] AI can inspect & manage BCX rules and curses (uses BCX API & permissions, max 10/round)",
        IDLE_TITLE: "Pacing: Follow-Up & Idle Behavior",
        FOLLOW_UP_ENABLED_LABEL: "Allow automatic follow-up turns for continuous actions (8s delay, max 10 beats)",
        IDLE_ENABLED_LABEL: "Allow AI to act on its own when the room is quiet",
        IDLE_INTERVAL_LABEL: "Idle interval (seconds)",
        IDLE_INTERVAL_DESC: "How long the room must stay quiet before the AI may take initiative (30-600s, capped at 2 consecutive idle turns).",
    };

    constructor(parent: HTMLDivElement, C: OtherCharacter | PlayerCharacter) {
        super(parent, C);

        const settings = getCharacterAiCharacterSettings(this.character);
        if (!settings) {
            GuiHelper.buildErrorPage(parent);
            return;
        }
        this.settings = settings;

        this.buildPage();
    }

    public update() {}

    public unload() {
        if (this.shouldSaveSetting) {
            saveSettings(this.character);
        }
    }

    public buildPage() {
        GuiHelper.createContentTitle(this.parent, this.STRINGS.PAGE_TITLE, true);

        const form = document.createElement("div");
        form.style.display = "flex";
        form.style.flexDirection = "column";
        form.style.gap = "0.9em";

        form.appendChild(GuiHelper.createInfoSection("info", this.STRINGS.INFO_TITLE, this.INFO_TEXT));

        GuiHelper.createContentTitle(form, this.STRINGS.CONNECTION_TITLE);
        form.appendChild(this.buildConnectionCard());

        GuiHelper.createContentTitle(form, this.STRINGS.AWARENESS_TITLE);
        form.appendChild(this.buildAwarenessCard());

        GuiHelper.createContentTitle(form, this.STRINGS.ACTIONS_TITLE);
        form.appendChild(this.buildActionsCard());

        GuiHelper.createContentTitle(form, this.STRINGS.IDLE_TITLE);
        form.appendChild(this.buildIdleCard());

        this.parent.appendChild(form);
    }

    private buildConnectionCard(): HTMLElement {
        const FIELD_TITLE: GuiFormField = {
            html_id: "aichar-ai-connection-title",
            label: this.STRINGS.CONNECTION_TITLE,
            type: "display-text",
            default_value: false
        };

        const featureTuple = GuiHelper.createFeatureToggleCard(FIELD_TITLE, true);
        const card = featureTuple.card;
        const content = featureTuple.contentArea;

        if (this.character.IsPlayer()) {
            // Masked API key input with Show/Hide toggle button
            const apiWrapper = document.createElement("div");
            apiWrapper.className = "aichar-form-group";

            const apiLabel = document.createElement("label");
            apiLabel.className = "aichar-form-label";
            apiLabel.innerText = "OpenRouter API Key";
            apiLabel.appendChild(GuiHelper.createTooltip("Create one at openrouter.ai/keys. Stored strictly in this browser's localStorage (never sent to the Bondage Club server or shared with players)."));

            const apiRow = document.createElement("div");
            apiRow.style.display = "flex";
            apiRow.style.gap = "0.5em";
            apiRow.style.alignItems = "center";

            const apiInput = document.createElement("input");
            apiInput.id = "aichar-ai-apikey";
            apiInput.className = "aichar-form-input";
            apiInput.type = "password";
            apiInput.value = this.settings.apiKey;
            apiInput.style.flex = "1";
            apiInput.addEventListener("change", () => {
                this.settings.apiKey = apiInput.value.trim();
                saveSettings(this.character);
            });

            const toggleBtn = document.createElement("button");
            toggleBtn.className = "aichar-action-btn";
            toggleBtn.type = "button";
            toggleBtn.style.flex = "none";
            toggleBtn.innerText = "Show";
            toggleBtn.onclick = () => {
                if (apiInput.type === "password") {
                    apiInput.type = "text";
                    toggleBtn.innerText = "Hide";
                } else {
                    apiInput.type = "password";
                    toggleBtn.innerText = "Show";
                }
            };

            apiRow.appendChild(apiInput);
            apiRow.appendChild(toggleBtn);
            apiWrapper.appendChild(apiLabel);
            apiWrapper.appendChild(apiRow);
            content.appendChild(apiWrapper);
        } else {
            const remoteKeyNote = document.createElement("div");
            remoteKeyNote.style.fontSize = "0.88em";
            remoteKeyNote.style.color = "var(--aichar-text-muted)";
            remoteKeyNote.innerText = `OpenRouter API Key is stored privately by ${this.character.Name} and is never shared or editable remotely.`;
            content.appendChild(remoteKeyNote);
        }

        const FIELD_MODEL: GuiFormField = {
            html_id: "aichar-ai-model",
            label: "Model ID",
            description: "OpenRouter model id, e.g. deepseek/deepseek-v3.2 or anthropic/claude-sonnet-4.5. See openrouter.ai/models.",
            type: "text",
            default_value: this.settings.model,
            onChange: (value: string) => {
                this.settings.model = value.trim();
                this.shouldSaveSetting = true;
            }
        };
        content.appendChild(GuiHelper.createFormField(FIELD_MODEL));

        return card;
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

        const makeField = (html_id: string, label: string, val: boolean, setter: (v: boolean) => void): GuiFormField => ({
            html_id,
            label,
            type: "checkbox",
            default_value: val,
            onChange: (value: boolean) => {
                setter(value);
                this.shouldSaveSetting = true;
            }
        });

        const featureTuple = GuiHelper.createFeatureToggleCard(FIELD_TITLE, true);
        const card = featureTuple.card;
        const content = featureTuple.contentArea;

        content.appendChild(GuiHelper.createFormField(makeField("aichar-ai-allow-restrain", this.STRINGS.ALLOW_RESTRAIN_LABEL, this.settings.allowedActions.restrain, v => this.settings.allowedActions.restrain = v)));
        content.appendChild(GuiHelper.createFormField(makeField("aichar-ai-allow-remove-item", this.STRINGS.ALLOW_REMOVE_ITEM_LABEL, this.settings.allowedActions.removeItem, v => this.settings.allowedActions.removeItem = v)));
        content.appendChild(GuiHelper.createFormField(makeField("aichar-ai-allow-pose", this.STRINGS.ALLOW_POSE_LABEL, this.settings.allowedActions.pose, v => this.settings.allowedActions.pose = v)));
        content.appendChild(GuiHelper.createFormField(makeField("aichar-ai-allow-strip", this.STRINGS.ALLOW_STRIP_LABEL, this.settings.allowedActions.strip, v => this.settings.allowedActions.strip = v)));
        content.appendChild(GuiHelper.createFormField(makeField("aichar-ai-allow-devices", this.STRINGS.ALLOW_DEVICES_LABEL, this.settings.allowedActions.devices, v => this.settings.allowedActions.devices = v)));
        content.appendChild(GuiHelper.createFormField(makeField("aichar-ai-allow-activities", this.STRINGS.ALLOW_ACTIVITIES_LABEL, this.settings.allowedActions.activities, v => this.settings.allowedActions.activities = v)));
        content.appendChild(GuiHelper.createFormField(makeField("aichar-ai-allow-intimate", this.STRINGS.ALLOW_INTIMATE_LABEL, this.settings.allowedActions.intimate, v => this.settings.allowedActions.intimate = v)));
        content.appendChild(GuiHelper.createFormField(makeField("aichar-ai-allow-self-target", this.STRINGS.ALLOW_SELF_TARGET_LABEL, this.settings.allowedActions.selfTarget, v => this.settings.allowedActions.selfTarget = v)));
        content.appendChild(GuiHelper.createFormField(makeField("aichar-ai-allow-wardrobe", this.STRINGS.ALLOW_WARDROBE_LABEL, this.settings.allowedActions.wardrobe, v => this.settings.allowedActions.wardrobe = v)));
        content.appendChild(GuiHelper.createFormField(makeField("aichar-ai-allow-dress-outfit", this.STRINGS.ALLOW_DRESS_OUTFIT_LABEL, this.settings.allowedActions.dressOutfit, v => this.settings.allowedActions.dressOutfit = v)));
        content.appendChild(GuiHelper.createFormField({
            html_id: "aichar-ai-allow-bcx",
            label: this.STRINGS.ALLOW_BCX_LABEL,
            type: "checkbox",
            disable: this.character.IsPlayer() && !isBcxLoaded(),
            default_value: this.settings.allowedActions.bcx === true,
            onChange: (value: boolean) => {
                this.settings.allowedActions.bcx = value;
                this.shouldSaveSetting = true;
            }
        }));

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
}
