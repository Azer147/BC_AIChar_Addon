import { GuiHelper, GuiFormField } from "./GuiHelper";
import { addRandomRestrain } from "@/utility/ItemUtility";
import GuiViewBase from "./GuiViewBase";
import ModuleManager from "@/utility/ModuleManager";
import { AiCharacterModule } from "@/modules/AiCharacterModule";
import { downloadTextFile } from "@/utility/utility";

export class GuiDebugView extends GuiViewBase {
    private statusDisplay?: HTMLPreElement;
    private triggerLogDisplay?: HTMLPreElement;
    private liveRoomStateDisplay?: HTMLPreElement;
    private lastPromptDisplay?: HTMLPreElement;
    private lastActionLogDisplay?: HTMLPreElement;
    private lastRawResponseDisplay?: HTMLPreElement;
    private sessionStatsDisplay?: HTMLSpanElement;

    private STRINGS = {
        PAGE_TITLE: "Debug Page",
        LIVE_STATUS_TITLE: "Live AI Status & Token Metrics",
        QUICK_TEST_TITLE: "Quick Test Console",
        SIMULATE_PLACEHOLDER: "Type a test message (e.g. 'bind my arms and gag me in leather')...",
        SIMULATE_BTN: "Send Simulated Message",
        FORCE_IDLE_BTN: "Force Idle Tick",
        TRIGGER_LOG_TITLE: "Recent Trigger Decisions (Last 15)",
        TRIGGER_LOG_PLACEHOLDER: "No trigger events recorded yet.",
        LIVE_ROOM_STATE_TITLE: "Live [CURRENT ROOM STATE] Preview",
        ADD_RANDOM_ITEM: "Equip Random Item",
        TEST_RANDOM_ITEM: "Equip 10 Random Items",
        LAST_PROMPT_TITLE: "Last Request / Prompt",
        LAST_PROMPT_PLACEHOLDER: "No request sent to the AI model yet.",
        LAST_ACTION_LOG_TITLE: "Last Tool Call(s) & Outcomes",
        LAST_ACTION_LOG_PLACEHOLDER: "No tool call made by the AI yet.",
        LAST_RAW_RESPONSE_TITLE: "Last Raw OpenRouter Response",
        LAST_RAW_RESPONSE_PLACEHOLDER: "No response received from the AI model yet.",
        SESSION_EXPORTER_TITLE: "Session History & File Exporter",
        EXPORT_JSON_BTN: "Export History (JSON)",
        EXPORT_MD_BTN: "Export Transcript (Markdown)",
        CLEAR_HISTORY_BTN: "Clear AI History",
    };

    constructor(parent: HTMLDivElement, C: OtherCharacter | PlayerCharacter) {
        super(parent, C);

        this.buildDebugPage();
        this.update();
    }

    public update() {
        const ai = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");

        if (this.statusDisplay) {
            if (!ai) {
                this.statusDisplay.innerText = "AiCharacterModule not loaded.";
            } else {
                const s = ai.getDebugStatus();
                const stateLabel = !s.enabled
                    ? "Disabled"
                    : s.isGenerating
                        ? "Generating response..."
                        : s.pendingCount > 0
                            ? `Debouncing (${s.pendingCount} queued)`
                            : "Ready / Listening";
                const idleLabel = s.idleEnabled
                    ? `Enabled (${s.idleSecondsElapsed}s / ${s.idleIntervalSeconds}s, consecutive: ${s.consecutiveIdleTurns}/${s.maxConsecutiveIdleTurns})`
                    : "Off";
                const followUpLabel = !s.followUpEnabled
                    ? "Off"
                    : s.hasPendingFollowUp
                        ? `Scheduled (${s.consecutiveFollowUps}/${s.maxConsecutiveFollowUps})`
                        : `Ready (${s.consecutiveFollowUps}/${s.maxConsecutiveFollowUps})`;
                const totalCachePct = s.totalPromptTokens > 0
                    ? Math.round((s.totalCachedTokens / s.totalPromptTokens) * 100)
                    : 0;

                const lines = [
                    `Status:          ${stateLabel}`,
                    `Room:            ${s.roomName ?? "(Not in room)"} (${s.actionableTargetCount} actionable other player${s.actionableTargetCount === 1 ? "" : "s"})`,
                    `Memory:          ${s.historyLength} messages in context | ${s.sessionTurns} turns logged`,
                    `Follow-Ups:      ${followUpLabel}`,
                    `Idle Ticks:      ${idleLabel}`,
                    `Last Turn:       ${s.lastUsageSummary ?? "No turns yet"}`,
                    `Session Tokens:  in ${s.totalPromptTokens} (${s.totalCachedTokens} cached, ${totalCachePct}%) | out ${s.totalCompletionTokens}`,
                ];
                this.statusDisplay.innerText = lines.join("\n");
            }
        }

        if (this.triggerLogDisplay) {
            const events = ai?.getDebugStatus().recentTriggerLog ?? [];
            this.triggerLogDisplay.innerText = events.length > 0
                ? [...events].reverse().join("\n")
                : this.STRINGS.TRIGGER_LOG_PLACEHOLDER;
        }

        if (this.liveRoomStateDisplay) {
            this.liveRoomStateDisplay.innerText = ai?.getLiveRoomStatePreview() ?? "(AiCharacterModule not loaded)";
        }

        if (this.lastPromptDisplay) {
            this.lastPromptDisplay.innerText = ai?.getLastPrompt() ?? this.STRINGS.LAST_PROMPT_PLACEHOLDER;
        }
        if (this.lastActionLogDisplay) {
            this.lastActionLogDisplay.innerText = ai?.getLastActionLog() ?? this.STRINGS.LAST_ACTION_LOG_PLACEHOLDER;
        }
        if (this.lastRawResponseDisplay) {
            this.lastRawResponseDisplay.innerText = ai?.getLastRawResponse() ?? this.STRINGS.LAST_RAW_RESPONSE_PLACEHOLDER;
        }
        if (this.sessionStatsDisplay) {
            const historyCount = ai?.getSessionHistory().length ?? 0;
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
        form.style.gap = "1.2em";

        // 1. Live Status & Token/Cache Metrics
        GuiHelper.createContentTitle(form, this.STRINGS.LIVE_STATUS_TITLE);
        form.appendChild(this.buildLogCard(
            "aichar-debug-live-status",
            this.STRINGS.LIVE_STATUS_TITLE,
            "Loading status...",
            pre => {
                pre.style.maxHeight = "12em";
                this.statusDisplay = pre;
            },
            false
        ));

        // 2. Quick Test Console
        GuiHelper.createContentTitle(form, this.STRINGS.QUICK_TEST_TITLE);
        form.appendChild(this.buildQuickTestCard());

        // 3. Trigger Decisions & Live Room State
        GuiHelper.createContentTitle(form, "Triggers & Room Awareness");
        form.appendChild(this.buildLogCard(
            "aichar-debug-trigger-log",
            this.STRINGS.TRIGGER_LOG_TITLE,
            this.STRINGS.TRIGGER_LOG_PLACEHOLDER,
            pre => {
                pre.style.maxHeight = "12em";
                this.triggerLogDisplay = pre;
            },
            true
        ));
        form.appendChild(this.buildLogCard(
            "aichar-debug-live-room-state",
            this.STRINGS.LIVE_ROOM_STATE_TITLE,
            "Loading...",
            pre => this.liveRoomStateDisplay = pre,
            true
        ));

        // 4. Session History & Local File Exporters
        GuiHelper.createContentTitle(form, this.STRINGS.SESSION_EXPORTER_TITLE);
        form.appendChild(this.buildSessionExporterCard());

        // 5. Last Turn Logs (Prompt, Tool Calls, Raw Response)
        GuiHelper.createContentTitle(form, "Last Turn Inspection");
        form.appendChild(this.buildLogCard("aichar-debug-last-action-log-title", this.STRINGS.LAST_ACTION_LOG_TITLE, this.STRINGS.LAST_ACTION_LOG_PLACEHOLDER, pre => this.lastActionLogDisplay = pre, true));
        form.appendChild(this.buildLogCard("aichar-debug-last-prompt-title", this.STRINGS.LAST_PROMPT_TITLE, this.STRINGS.LAST_PROMPT_PLACEHOLDER, pre => this.lastPromptDisplay = pre, true));
        form.appendChild(this.buildLogCard("aichar-debug-last-raw-response-title", this.STRINGS.LAST_RAW_RESPONSE_TITLE, this.STRINGS.LAST_RAW_RESPONSE_PLACEHOLDER, pre => this.lastRawResponseDisplay = pre, true));

        // 6. Random item test
        GuiHelper.createContentTitle(form, "Random Items Test");
        const addRandomBtn = document.createElement("button");
        addRandomBtn.className = "aichar-main-btn";
        addRandomBtn.innerText = this.STRINGS.ADD_RANDOM_ITEM;
        addRandomBtn.onclick = () => {
            addRandomRestrain(Player, 1, true, undefined, true);
            this.update();
        };

        const testRandomBtn = document.createElement("button");
        testRandomBtn.className = "aichar-main-btn";
        testRandomBtn.innerText = this.STRINGS.TEST_RANDOM_ITEM;
        testRandomBtn.onclick = () => {
            addRandomRestrain(Player, 10, true, undefined, true);
            this.update();
        };
        form.appendChild(GuiHelper.createTwoElemRow(addRandomBtn, testRandomBtn));

        this.parent.appendChild(form);
    }

    private buildQuickTestCard(): HTMLElement {
        const card = document.createElement("div");
        card.className = "aichar-feature-card is-enabled";
        card.style.padding = "1em";
        card.style.display = "flex";
        card.style.flexDirection = "column";
        card.style.gap = "0.7em";

        const input = document.createElement("input");
        input.type = "text";
        input.className = "aichar-input";
        input.placeholder = this.STRINGS.SIMULATE_PLACEHOLDER;
        input.style.width = "100%";
        input.style.boxSizing = "border-box";
        card.appendChild(input);

        const triggerSimulate = () => {
            const text = input.value.trim();
            if (!text) return;
            const ai = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
            ai?.debugSimulateMessage(text);
            input.value = "";
            this.update();
        };

        input.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
                e.preventDefault();
                triggerSimulate();
            }
        });

        const simBtn = document.createElement("button");
        simBtn.className = "aichar-main-btn";
        simBtn.innerText = this.STRINGS.SIMULATE_BTN;
        simBtn.onclick = triggerSimulate;

        const idleBtn = document.createElement("button");
        idleBtn.className = "aichar-main-btn";
        idleBtn.innerText = this.STRINGS.FORCE_IDLE_BTN;
        idleBtn.onclick = () => {
            const ai = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
            ai?.debugTriggerIdleTick();
            this.update();
        };

        card.appendChild(GuiHelper.createTwoElemRow(simBtn, idleBtn));
        return card;
    }

    private buildSessionExporterCard(): HTMLElement {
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
        desc.innerText = "Export the complete roleplay conversation history, prompts, tool calls, token usage, and outcomes to disk, or reset memory.";
        sessionCard.appendChild(desc);

        const exportJsonBtn = document.createElement("button");
        exportJsonBtn.className = "aichar-main-btn";
        exportJsonBtn.innerText = this.STRINGS.EXPORT_JSON_BTN;
        exportJsonBtn.onclick = () => {
            const ai = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
            if (!ai) return;
            const content = ai.exportSessionLogAsJson();
            const dateStr = new Date().toISOString().replace(/[:.]/g, "-");
            downloadTextFile(`bc_ai_session_${dateStr}.json`, content, "application/json");
        };

        const exportMdBtn = document.createElement("button");
        exportMdBtn.className = "aichar-main-btn";
        exportMdBtn.innerText = this.STRINGS.EXPORT_MD_BTN;
        exportMdBtn.onclick = () => {
            const ai = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
            if (!ai) return;
            const content = ai.exportSessionLogAsMarkdown();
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
                const ai = ModuleManager.getModule<AiCharacterModule>("AiCharacterModule");
                ai?.clearSessionHistory();
                this.update();
            }
        };

        sessionCard.appendChild(GuiHelper.createTwoElemRow(exportJsonBtn, exportMdBtn));
        sessionCard.appendChild(clearBtn);
        return sessionCard;
    }

    private buildLogCard(
        htmlId: string,
        title: string,
        placeholder: string,
        onCreated: (pre: HTMLPreElement) => void,
        includeCopyButton: boolean = true
    ): HTMLElement {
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
        pre.style.fontSize = "0.88em";
        pre.innerText = placeholder;
        onCreated(pre);

        if (includeCopyButton) {
            const copyRow = document.createElement("div");
            copyRow.style.display = "flex";
            copyRow.style.justifyContent = "flex-end";
            copyRow.style.marginBottom = "0.4em";

            const copyBtn = document.createElement("button");
            copyBtn.className = "aichar-main-btn";
            copyBtn.style.padding = "0.25em 0.7em";
            copyBtn.style.fontSize = "0.8em";
            copyBtn.innerText = "Copy";
            copyBtn.onclick = () => {
                if (navigator.clipboard?.writeText) {
                    navigator.clipboard.writeText(pre.innerText).then(() => {
                        copyBtn.innerText = "Copied!";
                        setTimeout(() => { copyBtn.innerText = "Copy"; }, 1200);
                    }).catch(() => {});
                }
            };
            copyRow.appendChild(copyBtn);
            content.appendChild(copyRow);
        }

        content.appendChild(pre);
        return card;
    }
}
