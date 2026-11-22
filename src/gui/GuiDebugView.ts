import { GuiHelper, GuiFormField } from "./GuiHelper";
import { addRandomRestrain } from "@/utility/ItemUtility";
import GuiViewBase from "./GuiViewBase";
import ModuleManager from "@/utility/ModuleManager";
import { AiCharacterModule } from "@/modules/AiCharacterModule";
import { downloadTextFile } from "@/utility/utility";

export class GuiDebugView extends GuiViewBase {
    private lastPromptDisplay?: HTMLPreElement;
    private lastActionLogDisplay?: HTMLPreElement;
    private lastRawResponseDisplay?: HTMLPreElement;
    private sessionStatsDisplay?: HTMLSpanElement;

    private STRINGS = {
        PAGE_TITLE: "Debug Page",
        ADD_RANDOM_ITEM: "Equip Random Item",
        TEST_RANDOM_ITEM: "Equip 10 Random Item",
        LAST_PROMPT_TITLE: "Show Last Request/Prompt",
        LAST_PROMPT_PLACEHOLDER: "No request sent to the AI model yet.",
        LAST_ACTION_LOG_TITLE: "Show Last Tool Call(s)",
        LAST_ACTION_LOG_PLACEHOLDER: "No tool call made by the AI yet.",
        LAST_RAW_RESPONSE_TITLE: "Show Last Raw AI Response",
        LAST_RAW_RESPONSE_PLACEHOLDER: "No response received from the AI model yet.",
        SESSION_EXPORTER_TITLE: "Session History & File Exporter",
        EXPORT_JSON_BTN: "Export History (JSON)",
        EXPORT_MD_BTN: "Export Transcript (Markdown)",
        CLEAR_HISTORY_BTN: "Clear AI History",
    };

    constructor(parent: HTMLDivElement, C: OtherCharacter | PlayerCharacter) {
        super(parent, C);

        this.buildDebugPage();
    }

    public update() {
        const aiCharacterModule = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
        if (this.lastPromptDisplay) {
            this.lastPromptDisplay.innerText = aiCharacterModule?.getLastPrompt() ?? this.STRINGS.LAST_PROMPT_PLACEHOLDER;
        }
        if (this.lastActionLogDisplay) {
            this.lastActionLogDisplay.innerText = aiCharacterModule?.getLastActionLog() ?? this.STRINGS.LAST_ACTION_LOG_PLACEHOLDER;
        }
        if (this.lastRawResponseDisplay) {
            this.lastRawResponseDisplay.innerText = aiCharacterModule?.getLastRawResponse() ?? this.STRINGS.LAST_RAW_RESPONSE_PLACEHOLDER;
        }
        if (this.sessionStatsDisplay) {
            const historyCount = aiCharacterModule?.getSessionHistory().length ?? 0;
            this.sessionStatsDisplay.innerText = `${historyCount} turn${historyCount === 1 ? "" : "s"} recorded`;
        }
    }

    public unload() {
    }

    public buildDebugPage() {
        GuiHelper.createContentTitle(this.parent, this.STRINGS.PAGE_TITLE, true);

        const form = document.createElement("div");
        form.style.display = "flex";
        form.style.flexDirection = "column";
        form.style.gap = "1.5em";

        // Random item test
        GuiHelper.createContentTitle(form, "Random Items Test");

        const addRandomBtn = document.createElement("button");
        addRandomBtn.className = "aichar-main-btn";
        addRandomBtn.innerText = this.STRINGS.ADD_RANDOM_ITEM;
        addRandomBtn.onclick = () => {
            addRandomRestrain(Player, 1, true, undefined, true);
        };

        const testRandomBtn = document.createElement("button");
        testRandomBtn.className = "aichar-main-btn";
        testRandomBtn.innerText = this.STRINGS.TEST_RANDOM_ITEM;
        testRandomBtn.onclick = () => {
            addRandomRestrain(Player, 10, true, undefined, true);
        };
        const randomItemRow = GuiHelper.createTwoElemRow(addRandomBtn, testRandomBtn);
        form.appendChild(randomItemRow);

        // Session History & Local File Exporters
        GuiHelper.createContentTitle(form, this.STRINGS.SESSION_EXPORTER_TITLE);

        const sessionCard = document.createElement("div");
        sessionCard.className = "aichar-feature-card is-enabled";
        sessionCard.style.padding = "1em";
        sessionCard.style.display = "flex";
        sessionCard.style.flexDirection = "column";
        sessionCard.style.gap = "0.8em";

        const statsRow = document.createElement("div");
        statsRow.style.display = "flex";
        statsRow.style.justifyContent = "space-between";
        statsRow.style.alignItems = "center";

        const statsLabel = document.createElement("span");
        statsLabel.style.fontWeight = "bold";
        statsLabel.innerText = "Recorded Session Turns:";

        this.sessionStatsDisplay = document.createElement("span");
        this.sessionStatsDisplay.style.color = "var(--aichar-primary, #60a5fa)";
        this.sessionStatsDisplay.style.fontWeight = "bold";
        this.sessionStatsDisplay.innerText = "0 turns";

        statsRow.appendChild(statsLabel);
        statsRow.appendChild(this.sessionStatsDisplay);
        sessionCard.appendChild(statsRow);

        const desc = document.createElement("div");
        desc.style.fontSize = "0.9em";
        desc.style.color = "var(--aichar-text-muted, #94a3b8)";
        desc.innerText = "Export the complete roleplay conversation history, prompts, tool calls, and outcomes to your local disk, or reset memory.";
        sessionCard.appendChild(desc);

        const exportJsonBtn = document.createElement("button");
        exportJsonBtn.className = "aichar-main-btn";
        exportJsonBtn.innerText = this.STRINGS.EXPORT_JSON_BTN;
        exportJsonBtn.onclick = () => {
            const aiCharacterModule = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
            if (!aiCharacterModule) return;
            const content = aiCharacterModule.exportSessionLogAsJson();
            const dateStr = new Date().toISOString().replace(/[:.]/g, "-");
            downloadTextFile(`bc_ai_session_${dateStr}.json`, content, "application/json");
        };

        const exportMdBtn = document.createElement("button");
        exportMdBtn.className = "aichar-main-btn";
        exportMdBtn.innerText = this.STRINGS.EXPORT_MD_BTN;
        exportMdBtn.onclick = () => {
            const aiCharacterModule = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
            if (!aiCharacterModule) return;
            const content = aiCharacterModule.exportSessionLogAsMarkdown();
            const dateStr = new Date().toISOString().replace(/[:.]/g, "-");
            downloadTextFile(`bc_ai_transcript_${dateStr}.md`, content, "text/markdown");
        };

        const clearBtn = document.createElement("button");
        clearBtn.className = "aichar-main-btn";
        clearBtn.innerText = this.STRINGS.CLEAR_HISTORY_BTN;
        clearBtn.style.background = "#7f1d1d";
        clearBtn.style.borderColor = "#991b1b";
        clearBtn.onclick = () => {
            if (confirm("Are you sure you want to clear all session history and reset the AI's conversation memory?")) {
                const aiCharacterModule = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
                aiCharacterModule?.clearSessionHistory();
                this.update();
            }
        };

        const exportButtonsRow = GuiHelper.createTwoElemRow(exportJsonBtn, exportMdBtn);
        sessionCard.appendChild(exportButtonsRow);
        sessionCard.appendChild(clearBtn);

        form.appendChild(sessionCard);

        // AI Character debug
        GuiHelper.createContentTitle(form, "AI Character");
        form.appendChild(this.buildLogCard("aichar-debug-last-prompt-title", this.STRINGS.LAST_PROMPT_TITLE, this.STRINGS.LAST_PROMPT_PLACEHOLDER, pre => this.lastPromptDisplay = pre));
        form.appendChild(this.buildLogCard("aichar-debug-last-action-log-title", this.STRINGS.LAST_ACTION_LOG_TITLE, this.STRINGS.LAST_ACTION_LOG_PLACEHOLDER, pre => this.lastActionLogDisplay = pre));
        form.appendChild(this.buildLogCard("aichar-debug-last-raw-response-title", this.STRINGS.LAST_RAW_RESPONSE_TITLE, this.STRINGS.LAST_RAW_RESPONSE_PLACEHOLDER, pre => this.lastRawResponseDisplay = pre));

        this.parent.appendChild(form);
    }

    private buildLogCard(htmlId: string, title: string, placeholder: string, onCreated: (pre: HTMLPreElement) => void): HTMLElement {
        const FIELD_TITLE: GuiFormField = {
            html_id: htmlId,
            label: title,
            type: "display-text",
            default_value: false
        };

        const featureTuple = GuiHelper.createFeatureToggleCard(FIELD_TITLE, true);
        const card = featureTuple.card;
        const content = featureTuple.contentArea;

        const pre = document.createElement("pre");
        pre.style.whiteSpace = "pre-wrap";
        pre.style.wordBreak = "break-word";
        pre.style.maxHeight = "20em";
        pre.style.overflowY = "auto";
        pre.style.margin = "0";
        pre.style.fontSize = "0.9em";
        pre.innerText = placeholder;
        onCreated(pre);
        content.appendChild(pre);

        return card;
    }

}
