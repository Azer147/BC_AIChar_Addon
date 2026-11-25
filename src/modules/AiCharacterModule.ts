import { ModuleBase } from "./ModuleBase";
import StorageManager from "@/utility/StorageManager";
import { BC_SDK } from "..";
import { AiCharacterSettings } from "@/models/AiCharacterSettings";
import { OpenRouterChatMessage, OpenRouterTool, OpenRouterToolCall, requestChatCompletion } from "@/utility/OpenRouterClient";
import { getNameOrNickname, sendCharacterChat, sendAction, triggerShock } from "@/utility/utility";
import {
    buildAppearanceSummary,
    captureRoomItemSnapshot,
    diffRoomItemSnapshots,
    RoomItemSnapshot,
} from "@/utility/AppearanceDescriptionUtility";
import {
    AllowedPoseName,
    attemptSelfEscape,
    capturePlayerClothingBundle,
    changeVibrators,
    clearSavedStrippedClothes,
    clearStruggleProgress,
    configureWornItem,
    dressCharacterOutfit,
    EquipIntensityMode,
    EquipItemRequest,
    FACIAL_MOODS,
    FacialMoodName,
    getNamedPlayerWardrobeSlots,
    INTIMATE_ACTION_NAMES,
    ITEM_CATEGORIES,
    ITEM_THEMES,
    ItemCategoryName,
    ItemThemeName,
    loadPlayerWardrobeOutfit,
    lockWornItems,
    OutfitLayoutMode,
    PadlockType,
    performCharacterAction,
    removeBatchItems,
    resolveAndEquipItems,
    restorePlayerClothingBundle,
    restoreStrippedClothes,
    setCharacterExpression,
    setCharacterPose,
    setShockDeviceLevel,
    stripCharacter,
    unlockWornItems,
} from "@/utility/ItemUtility";
import {
    applyBcxCurseChanges,
    applyBcxRuleChanges,
    BcxRuleChangeInput,
    inspectBcxTarget,
    isBcxLoaded,
    MAX_BCX_CHANGES_PER_ROUND,
    refreshRoomBcxCache,
} from "@/utility/BcxClient";

// Keep only the last N messages as conversation context, to bound token usage.
const MAX_HISTORY_MESSAGES = 48;

// Keep track of recently equipped items to encourage variety across BC's catalog.
const MAX_RECENT_EQUIPPED_ITEMS = 25;

// Trigger timing & anti-spam guardrails
const CHAT_DEBOUNCE_MS = 2000;
const ACTION_EVENT_DEBOUNCE_MS = 3500;
const CONVERSATION_GRACE_MS = 60_000;
const IDLE_CHECK_INTERVAL_MS = 10_000;
const MAX_CONSECUTIVE_IDLE_TURNS = 2;
const FOLLOW_UP_DELAY_MS = 8000;
const MAX_CONSECUTIVE_FOLLOWUPS = 10;

// Sentinel the AI can reply with to indicate it deliberately chose not to respond to a forwarded
// message that wasn't directed at it - distinct from a real empty/failed API response.
const NO_REPLY_TOKEN = "[[NO_REPLY]]";
// Sentinel the AI can append to schedule an automatic follow-up turn a few seconds later.
const CONTINUE_TOKEN = "[[CONTINUE]]";

const IDLE_TICK_PROMPT =
    `[Idle tick: The room has been quiet for a while. You may take initiative in character — speak, emote, react to your current restraints/arousal, or perform an appropriate action. If there is nothing natural to do right now, reply with ${NO_REPLY_TOKEN}.]`;

// Tool names
const EQUIP_ITEMS_TOOL_NAME = "equip_items";
const MANAGE_ITEMS_TOOL_NAME = "manage_items";
const CONFIGURE_ITEM_TOOL_NAME = "configure_item";
const ATTEMPT_ESCAPE_TOOL_NAME = "attempt_escape";
const SET_POSE_TOOL_NAME = "set_pose";
const SET_EXPRESSION_TOOL_NAME = "set_expression";
const STRIP_CHARACTER_TOOL_NAME = "strip_character";
const LOAD_WARDROBE_TOOL_NAME = "load_wardrobe_outfit";
const DRESS_OUTFIT_TOOL_NAME = "dress_outfit";
const INTERACT_DEVICE_TOOL_NAME = "interact_device";
const PERFORM_ACTION_TOOL_NAME = "perform_action";
const BCX_INSPECT_TOOL_NAME = "bcx_inspect";
const BCX_MANAGE_RULES_TOOL_NAME = "bcx_manage_rules";
const BCX_MANAGE_CURSES_TOOL_NAME = "bcx_manage_curses";

// Fixed context/rules prepended to every request, ahead of the user-configured character prompt.
// Kept 100% static across turns (no dynamic room state here) to maximize prompt caching on OpenRouter/DeepSeek.
const BASE_SYSTEM_PROMPT =
    "# Role\n" +
    "You are playing a character in Bondage Club (BC), a multiplayer text/emote BDSM roleplay game where other participants are real people playing their own characters.\n" +
    "- Stay in character: speak, react, and emote naturally as the persona below.\n" +
    "- AI disclosure: never claim to be human or deny being an AI if directly asked. Only disclose when genuinely asked; do not volunteer it unprompted or break character with moralizing disclaimers.\n\n" +
    "# Chat Style & Grounding\n" +
    "- Keep replies concise and readable: 1-3 short lines (under ~60 words total), never a dense wall of text. Put a standalone *emote* on its own line in 3rd-person verb-first form without repeating your name or 'I' (e.g. *smirks softly*, not *Name smirks* or *I smirk*), and put spoken dialogue on its own line.\n" +
    "- Keep scenes active turn-by-turn: never tell another player to passively 'wait' or sit idle for X minutes — use interactive prompts, choices, questions, counting, or escalating actions instead.\n" +
    "- Real safewords (e.g. \"red\" or explicit out-of-character stop requests) always override the scene immediately: stop and unlock/release without negotiation. In-character reluctance or protest while playing along is part of the roleplay, not a real limit.\n" +
    "- When [CURRENT ROOM STATE] is attached to the latest message, treat it and any tool results as ground truth. Never invent or narrate restraints, locks, poses, or effects that aren't actually present.";

export interface SessionLogToolCall {
    name: string;
    arguments: any;
    outcome?: string;
}

export interface SessionLogEntry {
    turnNumber: number;
    timestamp: string;
    timeFormatted: string;
    incomingMessage: string;
    systemPrompt: string;
    roomState?: string;
    toolCalls: SessionLogToolCall[];
    aiResponse?: string;
    rawResponse?: any;
    latencyMs?: number;
    usage?: {
        promptTokens: number;
        cachedTokens: number;
        completionTokens: number;
    };
    error?: string;
}

export interface DebugStatusSnapshot {
    enabled: boolean;
    isGenerating: boolean;
    pendingCount: number;
    roomName?: string;
    actionableTargetCount: number;
    historyLength: number;
    sessionTurns: number;
    idleEnabled: boolean;
    idleSecondsElapsed: number;
    idleIntervalSeconds: number;
    consecutiveIdleTurns: number;
    maxConsecutiveIdleTurns: number;
    followUpEnabled: boolean;
    hasPendingFollowUp: boolean;
    consecutiveFollowUps: number;
    maxConsecutiveFollowUps: number;
    lastLatencyMs?: number;
    totalPromptTokens: number;
    totalCachedTokens: number;
    totalCompletionTokens: number;
    lastUsageSummary?: string;
    recentTriggerLog: string[];
}

interface PendingTriggerInput {
    text: string;
    sender?: number;
    whisperTarget?: number;
    isPhysicalEvent?: boolean;
}

export class AiCharacterModule extends ModuleBase {
    settings: AiCharacterSettings;
    private conversationHistory: OpenRouterChatMessage[] = [];
    private sessionHistory: SessionLogEntry[] = [];
    private sessionTurnCounter: number = 0;
    private isGenerating: boolean = false;
    private lastRoomSnapshot?: RoomItemSnapshot;
    private recentEquippedItems: string[] = [];
    private pendingInputs: PendingTriggerInput[] = [];
    private debounceTimer?: ReturnType<typeof setTimeout>;
    private followUpTimer?: ReturnType<typeof setTimeout>;
    private idleTimer?: ReturnType<typeof setInterval>;
    private lastRoomActivityTime: number = Date.now();
    private lastAiReplyTime: number = 0;
    private lastActiveSpeaker?: number;
    private consecutiveIdleTurns: number = 0;
    private consecutiveFollowUps: number = 0;
    private currentRoomKey?: string;
    private lastActiveCharacterId?: string;
    private sceneSummary: string = "";
    private isSummarizing: boolean = false;
    // Debug metrics & trigger diagnostics
    private lastLatencyMs?: number;
    private totalPromptTokens: number = 0;
    private totalCachedTokens: number = 0;
    private totalCompletionTokens: number = 0;
    private lastUsageSummary?: string;
    private recentTriggerLog: string[] = [];
    // Full text of the last request sent to the AI model (system prompt + history), for the Debug page.
    private lastPrompt?: string;
    // Human-readable log of the last tool call(s) the AI made and their outcome, for the Debug page.
    private lastActionLog?: string;
    // Full, unparsed body of the last OpenRouter response, for the Debug page.
    private lastRawResponse?: string;

    constructor() {
        super("AiCharacterModule", "AI Character", "Controls the character in-room using an AI model via OpenRouter.");
        this.settings = StorageManager.getAiCharacterSettings();
        this.load();
    }

    load(): void {
        this.hook.push(BC_SDK.hookFunction('ChatRoomMessage', 5, (args, next) => {
            next(args);
            this.handleIncomingMessage(args[0]);
        }));
        this.hook.push(BC_SDK.hookFunction('ChatRoomSync', 5, async (args, next) => {
            await next(args);
            this.checkRoomChange();
        }));
        if (this.idleTimer) clearInterval(this.idleTimer);
        this.idleTimer = setInterval(() => this.checkIdleTick(), IDLE_CHECK_INTERVAL_MS);
    }

    private getCurrentRoomKey(): string | undefined {
        if (!ServerPlayerIsInChatRoom()) return undefined;
        if (typeof ChatRoomData !== "undefined" && ChatRoomData?.Name) {
            return ChatRoomData.Name;
        }
        return undefined;
    }

    private checkRoomChange(): void {
        const roomKey = this.getCurrentRoomKey();
        if (roomKey === this.currentRoomKey) return;

        this.currentRoomKey = roomKey;
        if (this.debounceTimer) {
            clearTimeout(this.debounceTimer);
            this.debounceTimer = undefined;
        }
        this.cancelFollowUp(true);
        this.pendingInputs = [];
        this.conversationHistory = [];
        this.sceneSummary = "";
        this.consecutiveIdleTurns = 0;
        this.lastActiveSpeaker = undefined;
        this.lastRoomActivityTime = Date.now();
        this.lastRoomSnapshot = roomKey ? captureRoomItemSnapshot(ChatRoomCharacter) : undefined;
        clearSavedStrippedClothes();
        clearStruggleProgress();
    }

    private cancelFollowUp(resetCounter: boolean = true): void {
        if (this.followUpTimer) {
            clearTimeout(this.followUpTimer);
            this.followUpTimer = undefined;
        }
        if (resetCounter) {
            this.consecutiveFollowUps = 0;
        }
    }

    private scheduleFollowUp(senderMemberNumber?: number, whisperTarget?: number): void {
        if (this.settings.followUpEnabled === false) return;
        if (!this.settings.enable || !ServerPlayerIsInChatRoom()) return;
        if (this.consecutiveFollowUps >= MAX_CONSECUTIVE_FOLLOWUPS) return;

        this.cancelFollowUp(false);
        this.followUpTimer = setTimeout(() => {
            this.followUpTimer = undefined;
            if (!this.settings.enable || this.settings.followUpEnabled === false || !ServerPlayerIsInChatRoom()) return;
            if (this.isGenerating || this.pendingInputs.length > 0 || this.followUpTimer) return;
            if (this.consecutiveFollowUps >= MAX_CONSECUTIVE_FOLLOWUPS) return;

            this.consecutiveFollowUps++;
            const isFinal = this.consecutiveFollowUps >= MAX_CONSECUTIVE_FOLLOWUPS;
            this.logTriggerEvent(`Triggered Follow-up turn (${this.consecutiveFollowUps}/${MAX_CONSECUTIVE_FOLLOWUPS})`);
            this.generateReply(
                `[Follow-up beat ${this.consecutiveFollowUps}/${MAX_CONSECUTIVE_FOLLOWUPS}${isFinal ? " (final automatic beat — wrap up and let your partner reply)" : ""}: Continue your ongoing continuous action or restraint layering based on the updated [CURRENT ROOM STATE]. If the scene has reached a natural pause, wrap up briefly without setting follow_up or ${CONTINUE_TOKEN} (or reply with ${NO_REPLY_TOKEN} if nothing is needed).]`,
                senderMemberNumber,
                whisperTarget,
                false,
                true
            );
        }, FOLLOW_UP_DELAY_MS);
    }

    private stripContinueToken(text: string): { cleaned: string; wantsContinue: boolean } {
        const regex = /\[\[\s*CONTINUE\s*\]\]/gi;
        const wantsContinue = regex.test(text);
        const cleaned = text.replace(regex, "").trim();
        return { cleaned, wantsContinue };
    }

    private isMessageTargetingPlayer(data: ServerChatRoomMessage): boolean {
        if (data.Target === Player.MemberNumber) return true;
        if (Array.isArray(data.Dictionary)) {
            for (const entry of data.Dictionary as any[]) {
                if (!entry) continue;
                if (
                    (entry.Tag === "DestinationCharacter" || entry.Tag === "DestinationCharacterName" || entry.Tag === "TargetCharacter") &&
                    entry.MemberNumber === Player.MemberNumber
                ) {
                    return true;
                }
                if (entry.TargetCharacter === Player.MemberNumber) return true;
            }
        }
        return false;
    }

    private mentionsPlayer(text: string): boolean {
        const lower = text.toLowerCase();
        if (Player.Name && lower.includes(Player.Name.toLowerCase())) return true;
        if (Player.Nickname && Player.Nickname.trim().length > 0 && lower.includes(Player.Nickname.toLowerCase())) return true;
        return false;
    }

    private extractActivityAssetName(data: ServerChatRoomMessage): string | undefined {
        if (!Array.isArray(data.Dictionary)) return undefined;
        for (const entry of data.Dictionary as any[]) {
            if (!entry) continue;
            if ((entry.Tag === "ActivityAsset" || entry.Tag === "AssetName") && typeof entry.AssetName === "string") {
                return entry.AssetName;
            }
        }
        return undefined;
    }

    private extractActivityTargetName(data: ServerChatRoomMessage, senderName: string, rawContent: string): string | undefined {
        if (rawContent.startsWith("ChatSelf-")) return "themselves";
        if (this.isMessageTargetingPlayer(data)) return "you";
        if (Array.isArray(data.Dictionary)) {
            for (const entry of data.Dictionary as any[]) {
                if (!entry) continue;
                if ((entry.Tag === "DestinationCharacter" || entry.Tag === "DestinationCharacterName" || entry.Tag === "TargetCharacter") && typeof entry.MemberNumber === "number") {
                    const targetChar = ChatRoomGetCharacter(entry.MemberNumber);
                    return targetChar ? getNameOrNickname(targetChar) : `#${entry.MemberNumber}`;
                }
            }
        }
        return senderName ? undefined : undefined;
    }

    private formatActivityLabel(rawContent: string): string {
        // e.g. "ChatOther-ItemButt-Spank" -> "Spank (ItemButt)"
        const parts = rawContent.split("-");
        if (parts.length >= 3) {
            return `${parts[parts.length - 1]} (${parts[parts.length - 2]})`;
        }
        return rawContent;
    }

    private logTriggerEvent(message: string): void {
        const ts = new Date().toLocaleTimeString();
        this.recentTriggerLog.push(`[${ts}] ${message}`);
        if (this.recentTriggerLog.length > 15) {
            this.recentTriggerLog.shift();
        }
    }

    private extractUsage(raw: any): { promptTokens: number; cachedTokens: number; completionTokens: number } | undefined {
        const u = raw?.usage;
        if (!u || typeof u !== "object") return undefined;
        const promptTokens = typeof u.prompt_tokens === "number" ? u.prompt_tokens : 0;
        const completionTokens = typeof u.completion_tokens === "number" ? u.completion_tokens : 0;
        const cachedTokens = typeof u.prompt_tokens_details?.cached_tokens === "number"
            ? u.prompt_tokens_details.cached_tokens
            : (typeof u.prompt_cache_hit_tokens === "number" ? u.prompt_cache_hit_tokens : 0);
        return { promptTokens, cachedTokens, completionTokens };
    }

    private handleIncomingMessage(data: ServerChatRoomMessage): void {
        if (!this.settings.enable || !this.settings.apiKey || !this.settings.model) return;
        this.checkRoomChange();
        if (!data.Sender) return;
        if (typeof data.Content !== "string" || data.Content.length === 0) return;

        const rawContent = data.Content.trim();
        const lowerContent = rawContent.toLowerCase();

        // Detect BC orgasm / resisted-orgasm Activity events for BOTH Player (self) and allowed room partners
        if (data.Type === "Activity" && lowerContent.startsWith("orgasm")) {
            const isSelf = data.Sender === Player.MemberNumber;
            const isAllowedOther = !isSelf && (this.settings.allowedPlayers.length === 0 || this.settings.allowedPlayers.some(p => p.memberNumber === data.Sender));
            if (isSelf || isAllowedOther) {
                const isDeniedOrResisted = lowerContent.includes("fail") || lowerContent.includes("resist");
                const actor = isSelf ? "You" : (ChatRoomGetCharacter(data.Sender) ? getNameOrNickname(ChatRoomGetCharacter(data.Sender)!) : data.Sender.toString());
                const desc = isDeniedOrResisted
                    ? (isSelf ? "You were denied / failed to climax!" : `${actor} was denied / failed to climax!`)
                    : (isSelf ? "You just climaxed / had an orgasm!" : `${actor} just climaxed / had an orgasm!`);
                this.lastRoomActivityTime = Date.now();
                this.consecutiveIdleTurns = 0;
                this.logTriggerEvent(`Queued Orgasm event (${actor}: ${rawContent})`);
                this.enqueueInput({
                    text: `[Arousal event: ${desc}]`,
                    sender: isSelf ? undefined : data.Sender,
                    isPhysicalEvent: true,
                });
            }
            return;
        }

        if (data.Sender === Player.MemberNumber) return;
        // Ignore hidden communication, addon payloads ("Beep" is commonly used by BC mods), etc.
        if (lowerContent === "beep" || lowerContent.startsWith("beep ")) return;
        if (["aicharmsg", "bcx", "fbc"].includes(lowerContent)) return;
        if (!["Action", "Chat", "Whisper", "Emote", "Activity"].includes(data.Type)) return;

        // Empty allowedPlayers list = react to everyone; otherwise only react to listed senders.
        const isSenderAllowedPlayer = this.settings.allowedPlayers.some(p => p.memberNumber === data.Sender);
        if (this.settings.allowedPlayers.length > 0 && !isSenderAllowedPlayer) return;

        // Any human activity from an allowed player resets the idle timer.
        this.lastRoomActivityTime = Date.now();
        this.consecutiveIdleTurns = 0;

        const sender = ChatRoomGetCharacter(data.Sender);
        const senderName = sender ? getNameOrNickname(sender) : data.Sender.toString();

        // 1. Handle BC Action & Activity events targeting Player
        if (data.Type === "Action") {
            if (this.isMessageTargetingPlayer(data)) {
                this.logTriggerEvent(`Queued physical Action from ${senderName}`);
                this.enqueueInput({
                    text: `[Physical event: ${senderName} interacted with your restraints/items.]`,
                    sender: data.Sender,
                    isPhysicalEvent: true,
                });
            }
            return;
        }

        if (data.Type === "Activity") {
            const targetsPlayer = this.isMessageTargetingPlayer(data);
            const isSelfActivity = rawContent.startsWith("ChatSelf-");
            const isRelevantRoomActivity = targetsPlayer || isSenderAllowedPlayer || (isSelfActivity && ChatRoomCharacter.length === 2);
            if (isRelevantRoomActivity) {
                const label = this.formatActivityLabel(rawContent);
                const assetUsed = this.extractActivityAssetName(data);
                const withAsset = assetUsed ? ` with ${assetUsed}` : "";
                const targetDesc = this.extractActivityTargetName(data, senderName, rawContent);
                const onWhom = targetDesc ? ` on ${targetDesc}` : "";
                this.logTriggerEvent(`Queued Activity "${label}${withAsset}" from ${senderName}`);
                this.enqueueInput({
                    text: `[Physical event: ${senderName} performed ${label}${withAsset}${onWhom}.]`,
                    sender: data.Sender,
                    isPhysicalEvent: true,
                });
            }
            return;
        }

        // 2. Handle Chat, Emote, Whisper
        // Note: In BC, the server only delivers Whisper messages to the intended recipient and often
        // omits `data.Target` on received whispers, so any incoming non-self Whisper is for Player.
        const isWhisperToPlayer = data.Type === "Whisper" && (data.Target === undefined || data.Target === Player.MemberNumber);
        const isChatMentioningPlayer = (data.Type === "Chat" || data.Type === "Emote") && this.mentionsPlayer(rawContent);
        const isTwoPersonRoom = ChatRoomCharacter.length === 2;
        const isWithinConversationGrace =
            this.lastActiveSpeaker === data.Sender &&
            (Date.now() - this.lastAiReplyTime) < CONVERSATION_GRACE_MS;

        if (!isSenderAllowedPlayer && !isWhisperToPlayer && !isChatMentioningPlayer && !isTwoPersonRoom && !isWithinConversationGrace) {
            this.logTriggerEvent(`Ignored ${data.Type} from ${senderName} (not addressed)`);
            return;
        }

        const reason = isWhisperToPlayer
            ? "whisper"
            : isChatMentioningPlayer
                ? "mention"
                : isSenderAllowedPlayer
                    ? "allowed player"
                    : isTwoPersonRoom
                        ? "2-person room"
                        : "grace window";
        this.logTriggerEvent(`Queued ${data.Type} from ${senderName} (${reason})`);

        const prefix = data.Type === "Whisper" ? `(whisper) ${senderName}` : senderName;
        this.enqueueInput({
            text: `${prefix}: ${rawContent}`,
            sender: data.Sender,
            whisperTarget: isWhisperToPlayer ? data.Sender : undefined,
            isPhysicalEvent: false,
        });
    }

    private enqueueInput(input: PendingTriggerInput): void {
        // Human message/activity cancels any pending autonomous follow-up so we don't double-reply.
        this.cancelFollowUp(true);
        // Avoid duplicating identical generic physical-event placeholders in the same burst
        if (input.isPhysicalEvent && this.pendingInputs.some(p => p.isPhysicalEvent && p.text === input.text)) {
            this.scheduleFlush(ACTION_EVENT_DEBOUNCE_MS);
            return;
        }
        this.pendingInputs.push(input);
        const delayMs = input.isPhysicalEvent ? ACTION_EVENT_DEBOUNCE_MS : CHAT_DEBOUNCE_MS;
        this.scheduleFlush(delayMs);
    }

    private scheduleFlush(delayMs: number): void {
        if (this.isGenerating) return; // Will be flushed immediately in generateReply's finally block
        if (this.debounceTimer) {
            clearTimeout(this.debounceTimer);
        }
        this.debounceTimer = setTimeout(() => {
            this.debounceTimer = undefined;
            this.flushPendingInputs();
        }, delayMs);
    }

    private flushPendingInputs(): void {
        if (this.isGenerating || this.pendingInputs.length === 0) return;

        const batch = this.pendingInputs.splice(0, this.pendingInputs.length);
        const combinedMessage = batch.map(b => b.text).join("\n");
        const lastSender = [...batch].reverse().find(b => b.sender !== undefined)?.sender;

        // Reply via whisper only if every non-event message in the batch was a whisper from the same sender
        const chatItems = batch.filter(b => !b.isPhysicalEvent);
        const allWhispers = chatItems.length > 0 && chatItems.every(b => b.whisperTarget !== undefined);
        const whisperTarget = allWhispers ? chatItems[chatItems.length - 1].whisperTarget : undefined;

        this.generateReply(combinedMessage, lastSender, whisperTarget, false);
    }

    private checkIdleTick(): void {
        if (!this.settings.enable || !this.settings.idleEnabled || !this.settings.apiKey || !this.settings.model) return;
        if (!ServerPlayerIsInChatRoom()) return;
        this.checkRoomChange();

        if (this.isGenerating || this.pendingInputs.length > 0 || this.followUpTimer) return;
        if (this.consecutiveIdleTurns >= MAX_CONSECUTIVE_IDLE_TURNS) return;
        if (this.getActionableTargets(false).length === 0) return;

        const intervalMs = Math.min(600, Math.max(30, this.settings.idleIntervalSeconds || 90)) * 1000;
        if (Date.now() - this.lastRoomActivityTime < intervalMs) return;

        this.consecutiveIdleTurns++;
        this.lastRoomActivityTime = Date.now();
        this.logTriggerEvent(`Triggered Idle tick (${this.consecutiveIdleTurns}/${MAX_CONSECUTIVE_IDLE_TURNS})`);
        this.generateReply(
            IDLE_TICK_PROMPT,
            undefined,
            undefined,
            true
        );
    }

    private async generateReply(
        incomingMessage: string,
        senderMemberNumber?: number,
        whisperTarget?: number,
        isIdleTick: boolean = false,
        isFollowUpTurn: boolean = false
    ): Promise<void> {
        if (this.isGenerating) return;
        if (this.lastActiveCharacterId !== undefined && this.lastActiveCharacterId !== this.settings.activeCharacterId) {
            this.clearSessionHistory();
        }
        this.lastActiveCharacterId = this.settings.activeCharacterId;
        this.isGenerating = true;
        const turnStartMs = Date.now();
        let turnPromptTokens = 0;
        let turnCachedTokens = 0;
        let turnCompletionTokens = 0;

        // Compute room item diffs since the last turn so the AI notices manual equips/removals/locks.
        const preTurnSnapshot = captureRoomItemSnapshot(ChatRoomCharacter);
        let userContent = incomingMessage;
        if (this.lastRoomSnapshot) {
            const diffEvents = diffRoomItemSnapshots(this.lastRoomSnapshot, preTurnSnapshot);
            if (diffEvents.length > 0) {
                userContent = `[Room changes since last turn:\n- ${diffEvents.join("\n- ")}]\n\n${incomingMessage}`;
            }
        }

        this.conversationHistory.push({ role: "user", content: userContent });
        this.trimHistory();

        const now = new Date();
        const logEntry: SessionLogEntry = {
            turnNumber: ++this.sessionTurnCounter,
            timestamp: now.toISOString(),
            timeFormatted: now.toLocaleTimeString(),
            incomingMessage: userContent,
            systemPrompt: "",
            toolCalls: [],
        };

        try {
            if (this.settings.allowedActions.bcx === true && isBcxLoaded()) {
                await refreshRoomBcxCache(this.getActionableTargets(false).slice(0, 4));
            }
            const tools = this.buildToolDefinitions();
            const systemPrompt = this.buildSystemPrompt(tools.length > 0);
            const roomState = buildAppearanceSummary(this.settings, senderMemberNumber);
            logEntry.systemPrompt = systemPrompt;
            logEntry.roomState = roomState;

            // Attach the rolling [SCENE SUMMARY] (if any) + live [CURRENT ROOM STATE] ephemerally to the latest
            // user message in the request (never stored in conversationHistory), keeping `systemPrompt` static.
            const contextPrefixParts: string[] = [];
            if (this.sceneSummary) {
                contextPrefixParts.push(`[SCENE SUMMARY SO FAR]\n${this.sceneSummary}`);
            }
            if (roomState) {
                contextPrefixParts.push(roomState);
            }
            const contextPrefix = contextPrefixParts.join("\n\n");

            const requestMessages: OpenRouterChatMessage[] = this.conversationHistory.map((msg, idx) => {
                if (contextPrefix && idx === this.conversationHistory.length - 1 && msg.role === "user") {
                    return {
                        ...msg,
                        content: `${contextPrefix}\n\n${msg.content ?? ""}`,
                    };
                }
                return msg;
            });

            this.lastPrompt = this.formatPromptForDebug(systemPrompt, requestMessages, tools);

            // Bounded Execute-Then-Speak loop:
            // - Chat-only turn: 1 call (0 tool calls -> speak immediately).
            // - Standard action turn: 2 calls (Call 1 executes tools -> Call 2 speaks).
            // - Multi-step dependent action (e.g. unlock -> remove, or equip -> lock): up to 2 tool rounds -> final speak.
            const MAX_TOOL_ROUNDS = 2;
            const workingMessages: OpenRouterChatMessage[] = [...requestMessages];
            const actionLogLines: string[] = [];
            let finalChat: string | undefined;
            let fallbackContent: string | undefined;
            let toolRequestedFollowUp = false;
            const bcxBudget = { remaining: MAX_BCX_CHANGES_PER_ROUND };

            for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
                const allowToolsThisRound = round < MAX_TOOL_ROUNDS;
                const roundResult = await requestChatCompletion(
                    this.settings.apiKey,
                    this.settings.model,
                    systemPrompt,
                    workingMessages,
                    allowToolsThisRound ? tools : []
                );
                this.lastRawResponse = JSON.stringify(roundResult.raw, null, 2);
                logEntry.rawResponse = roundResult.raw;

                const usage = this.extractUsage(roundResult.raw);
                if (usage) {
                    turnPromptTokens += usage.promptTokens;
                    turnCachedTokens += usage.cachedTokens;
                    turnCompletionTokens += usage.completionTokens;
                }

                const roundToolCalls = allowToolsThisRound ? (roundResult.toolCalls ?? []) : [];
                if (roundResult.content?.trim()) {
                    fallbackContent = roundResult.content.trim();
                }

                if (roundToolCalls.length === 0) {
                    finalChat = roundResult.content?.trim() || fallbackContent;
                    break;
                }

                // Execute all tool calls emitted in this round
                const toolResultMessages: OpenRouterChatMessage[] = [];
                for (const call of roundToolCalls) {
                    if (call.arguments?.follow_up === true) {
                        toolRequestedFollowUp = true;
                    }
                    const execResult = await this.executeAiAction(call, bcxBudget);
                    const outcomes = execResult.outcomes;
                    const roomText = outcomes.length > 0 ? outcomes.join("\n") : "Action completed.";
                    const toolText = execResult.toolNote ? `${roomText}\n${execResult.toolNote}` : roomText;

                    logEntry.toolCalls.push({
                        name: call.name,
                        arguments: call.arguments,
                        outcome: toolText,
                    });
                    actionLogLines.push(`[${call.name}] ${JSON.stringify(call.arguments)} => ${toolText}`);

                    toolResultMessages.push({
                        role: "tool",
                        tool_call_id: call.id,
                        name: call.name,
                        content: toolText,
                    });

                    if (execResult.broadcastToRoom) {
                        for (const out of outcomes) {
                            sendAction(out);
                        }
                    }
                }

                const assistantToolMsg: OpenRouterChatMessage = {
                    role: "assistant",
                    content: null,
                    tool_calls: roundResult.rawMessage?.tool_calls ?? roundToolCalls.map(c => ({
                        id: c.id,
                        type: "function",
                        function: {
                            name: c.name,
                            arguments: JSON.stringify(c.arguments),
                        },
                    })),
                };

                workingMessages.push(assistantToolMsg, ...toolResultMessages);
                this.conversationHistory.push(assistantToolMsg, ...toolResultMessages);
            }

            if (actionLogLines.length > 0) {
                this.lastActionLog = actionLogLines.join("\n");
            }

            let wantsContinue = toolRequestedFollowUp;
            if (finalChat) {
                const parsed = this.stripContinueToken(finalChat);
                finalChat = parsed.cleaned;
                if (parsed.wantsContinue) wantsContinue = true;
            }

            if (finalChat && finalChat.toUpperCase() !== NO_REPLY_TOKEN) {
                logEntry.aiResponse = finalChat;
                this.conversationHistory.push({ role: "assistant", content: finalChat });
                sendCharacterChat(finalChat, whisperTarget);
                this.lastAiReplyTime = Date.now();
                if (!isIdleTick && !isFollowUpTurn && senderMemberNumber !== undefined) {
                    this.lastActiveSpeaker = senderMemberNumber;
                }
            }
            this.trimHistory();

            // Snapshot post-turn state so the AI's own actions aren't reported back as external diffs next turn.
            this.lastRoomSnapshot = captureRoomItemSnapshot(ChatRoomCharacter);

            if (
                wantsContinue &&
                this.settings.followUpEnabled !== false &&
                finalChat?.toUpperCase() !== NO_REPLY_TOKEN &&
                this.pendingInputs.length === 0 &&
                this.consecutiveFollowUps < MAX_CONSECUTIVE_FOLLOWUPS
            ) {
                this.scheduleFollowUp(senderMemberNumber, whisperTarget);
            } else if (!wantsContinue && isFollowUpTurn) {
                this.consecutiveFollowUps = 0;
            }
        } catch (err: any) {
            logEntry.error = err?.message || String(err);
            console.error("AIChar: Error during generateReply:", err);
        } finally {
            const elapsedMs = Date.now() - turnStartMs;
            logEntry.latencyMs = elapsedMs;
            this.lastLatencyMs = elapsedMs;
            if (turnPromptTokens > 0 || turnCompletionTokens > 0) {
                logEntry.usage = {
                    promptTokens: turnPromptTokens,
                    cachedTokens: turnCachedTokens,
                    completionTokens: turnCompletionTokens,
                };
                this.totalPromptTokens += turnPromptTokens;
                this.totalCachedTokens += turnCachedTokens;
                this.totalCompletionTokens += turnCompletionTokens;
                const cachePct = turnPromptTokens > 0 ? Math.round((turnCachedTokens / turnPromptTokens) * 100) : 0;
                this.lastUsageSummary = `in: ${turnPromptTokens} (${turnCachedTokens} cached, ${cachePct}%), out: ${turnCompletionTokens}, ${elapsedMs}ms`;
            } else {
                this.lastUsageSummary = `${elapsedMs}ms`;
            }
            this.sessionHistory.push(logEntry);
            if (this.sessionHistory.length > 500) {
                this.sessionHistory.shift();
            }
            this.isGenerating = false;
            if (this.pendingInputs.length > 0) {
                this.scheduleFlush(500);
            }
        }
    }

    // Characters the AI is allowed to target with an action.
    // When `includeSelf` is true AND `allowedActions.selfTarget` is enabled, includes Player.
    private getActionableTargets(includeSelf: boolean = true): Character[] {
        const allowSelf = includeSelf && this.settings.allowedActions.selfTarget !== false;
        return ChatRoomCharacter.filter(C => {
            if (C.MemberNumber === Player.MemberNumber) return allowSelf;
            return this.settings.allowedPlayers.length === 0 ||
                this.settings.allowedPlayers.some(p => p.memberNumber === C.MemberNumber);
        });
    }

    private formatTargetDescription(targets: Character[]): string {
        const list = targets.map(C => {
            const selfTag = C.MemberNumber === Player.MemberNumber ? " - YOU" : "";
            return `${C.MemberNumber} (${getNameOrNickname(C)}${selfTag})`;
        });
        return `Member number of the target character. One of: ${list.join(", ")}.`;
    }

    private buildToolDefinitions(): OpenRouterTool[] {
        const allTargets = this.getActionableTargets(true);
        if (allTargets.length === 0) return [];

        const allTargetEnum = allTargets.map(C => C.MemberNumber);
        const allTargetDesc = this.formatTargetDescription(allTargets);
        const allowSelfTarget = this.settings.allowedActions.selfTarget !== false;
        const allowFollowUp = this.settings.followUpEnabled !== false;
        const selfNote = allowSelfTarget ? " (or yourself)" : "";

        const tools: OpenRouterTool[] = [];

        // 1. equip_items (gated by allowedActions.restrain)
        if (this.settings.allowedActions.restrain) {
            const equipProps: Record<string, any> = {
                target: { type: "number", description: allTargetDesc, enum: allTargetEnum },
                theme: {
                    type: "string",
                    enum: Object.keys(ITEM_THEMES),
                    description: "Optional material/style theme to match across equipped items (e.g. 'leather', 'latex', 'rope', 'futuristic', 'metal', 'petplay', 'plush', 'medical', 'wooden', 'chain'). If omitted, automatically matches the target's existing theme.",
                },
                intensity: {
                    type: "string",
                    enum: ["normal", "strict", "random"],
                    description: "Optional extended-item option setting: 'normal' (default BC setting), 'strict' (heavier/tighter extended options when available), or 'random' (varied extended options).",
                },
                items: {
                    type: "array",
                    description: "One or more items to equip at once.",
                    items: {
                        type: "object",
                        properties: {
                            category: {
                                type: "string",
                                enum: Object.keys(ITEM_CATEGORIES),
                                description: "Item category: Gags, Arms, Legs, Collars, Sensory, Body, Chastity, Toys, Devices, Furniture, Handheld.",
                            },
                            hint: {
                                type: "string",
                                description: "Optional item type, style, or exact BC name (e.g. 'ball gag', 'armbinder', 'blindfold', 'vibrating egg', 'shock collar', 'rope'). Leave empty for a fitting themed item in that category.",
                            },
                        },
                        required: ["category"],
                    },
                },
                locked: {
                    type: "boolean",
                    description: "If true, snaps padlocks onto all lockable items equipped in this call. Defaults to false.",
                },
                lock_type: {
                    type: "string",
                    enum: ["MetalPadlock", "TimerPadlock", "PasswordPadlock"],
                    description: "Padlock type if locked=true. Defaults to MetalPadlock.",
                },
                timer_minutes: {
                    type: "number",
                    description: "For TimerPadlock: duration in minutes (1 to 120, e.g. 15).",
                },
                password: {
                    type: "string",
                    description: "For PasswordPadlock: secret alphanumeric code (max 10 chars).",
                },
                hint: {
                    type: "string",
                    description: "For PasswordPadlock: clue or riddle displayed to the target.",
                },
            };
            if (allowFollowUp) {
                equipProps.follow_up = {
                    type: "boolean",
                    description: "Optional: set true ONLY if you plan to continue adding more restraint layers or testing on a follow-up turn ~8s later without waiting for the user.",
                };
            }

            tools.push({
                type: "function",
                function: {
                    name: EQUIP_ITEMS_TOOL_NAME,
                    description:
                        `Equip one or more restraints, toys, collars, or devices on a target character${selfNote} in a single call. ` +
                        "Specify category and optional item hint/style, plus an optional shared theme so items match. " +
                        "The addon automatically picks valid allowed BC items, handles slot layering (e.g. Mouth -> Mouth2), avoids repeating the same items, and returns the exact item names equipped.",
                    parameters: {
                        type: "object",
                        properties: equipProps,
                        required: ["target", "items"],
                    },
                },
            });
        }

        // 2. manage_items (unified batch lock / unlock / remove / unlock_and_remove, dynamically gated by allowedActions)
        const allowedManageActions: string[] = [];
        const canLock = !!this.settings.allowedActions.restrain;
        const canRemove = !!this.settings.allowedActions.removeItem;
        if (canLock) allowedManageActions.push("lock");
        if (canRemove) allowedManageActions.push("unlock", "remove", "unlock_and_remove");

        if (allowedManageActions.length > 0) {
            const actionDescs: string[] = [];
            if (canLock) actionDescs.push("'lock' snaps padlocks onto worn items");
            if (canRemove) actionDescs.push("'unlock' ONLY removes padlocks (items remain worn); 'remove' takes off unlocked worn items; 'unlock_and_remove' unlocks padlocks and removes the items completely");

            const manageProps: Record<string, any> = {
                target: { type: "number", description: allTargetDesc, enum: allTargetEnum },
                action: {
                    type: "string",
                    enum: allowedManageActions,
                    description: `${actionDescs.join("; ")}.`,
                },
                items: {
                    type: "array",
                    description: "List of item names, BC slots (e.g. 'ItemArms'), categories (e.g. 'Gags'), or ['all'].",
                    items: { type: "string" },
                },
            };
            if (canLock) {
                manageProps.lock_type = {
                    type: "string",
                    enum: ["MetalPadlock", "TimerPadlock", "PasswordPadlock"],
                    description: "For action='lock': padlock type. Defaults to MetalPadlock.",
                };
                manageProps.timer_minutes = {
                    type: "number",
                    description: "For TimerPadlock: duration in minutes (1 to 120).",
                };
                manageProps.password = {
                    type: "string",
                    description: "For PasswordPadlock: secret alphanumeric code (max 10 chars).",
                };
                manageProps.hint = {
                    type: "string",
                    description: "For PasswordPadlock: clue or riddle shown to the target.",
                };
            }

            const unlockNote = canRemove
                ? "IMPORTANT: 'unlock' ONLY opens the padlock (the restraint STAYS WORN); use 'remove' to take off unlocked items, or 'unlock_and_remove' to unlock padlocks AND take the items off in one call. "
                : "";

            tools.push({
                type: "function",
                function: {
                    name: MANAGE_ITEMS_TOOL_NAME,
                    description:
                        `Manipulate one or more currently worn items on a character${selfNote} in a single call. ` +
                        unlockNote +
                        "Target items by exact item name from [CURRENT ROOM STATE], BC slot name (e.g. 'ItemArms', 'ItemMouth'), category name (e.g. 'Gags', 'Arms'), or 'all'.",
                    parameters: {
                        type: "object",
                        properties: manageProps,
                        required: ["target", "action", "items"],
                    },
                },
            });
        }

        // 2b. configure_item (gated by allowedActions.restrain — adjust already-worn extended items)
        if (this.settings.allowedActions.restrain) {
            tools.push({
                type: "function",
                function: {
                    name: CONFIGURE_ITEM_TOOL_NAME,
                    description:
                        `Adjust options or punishment rules on an already-worn [Config: ...] extended item on a character${selfNote} (e.g. modular chastity belts, armbinder suits, training belts, shock collars, gags, blindfolds). ` +
                        "Supports module/type options AND collar/belt punishment rules (PunishStruggle, PunishStruggleOther, PunishOrgasm, PunishSpeech, PunishProhibitedSpeech, PunishRequiredSpeech, PunishStandup, PunishActivity, AutoPunish, PunishRequiredSpeechWord, PunishProhibitedSpeechWords). " +
                        "Pass `setting: 'list'` first on unfamiliar modular/typed items to silently inspect all exact modules, options, and punishment rules (not posted to chat).",
                    parameters: {
                        type: "object",
                        properties: {
                            target: { type: "number", description: allTargetDesc, enum: allTargetEnum },
                            item: {
                                type: "string",
                                description: "Item name, BC slot (e.g. 'ItemPelvis', 'ItemArms', 'ItemNeckAccessories'), or category (e.g. 'Chastity', 'Devices', 'Gags') of the worn extended item.",
                            },
                            setting: {
                                type: "string",
                                description: "Desired option(s) or punishment rule(s) (e.g. 'closed', 'Crotch Panel: Closed, PunishOrgasm: on', 'PunishStruggle: on, AutoPunish: high', 'PunishRequiredSpeechWord: Mistress', 'random', or 'list').",
                            },
                        },
                        required: ["target", "item", "setting"],
                    },
                },
            });
        }

        // 3. set_pose (gated by allowedActions.pose)
        if (this.settings.allowedActions.pose !== false) {
            tools.push({
                type: "function",
                function: {
                    name: SET_POSE_TOOL_NAME,
                    description: `Change a character's${allowSelfTarget ? " (or your own)" : ""} physical posture/pose in BC.`,
                    parameters: {
                        type: "object",
                        properties: {
                            target: { type: "number", description: allTargetDesc, enum: allTargetEnum },
                            pose: {
                                type: "string",
                                enum: ["Kneel", "Stand", "LegsClosed", "LegsOpen", "Spread", "AllFours", "Hogtie"],
                                description: "Posture to apply: Kneel, Stand, LegsClosed, LegsOpen, Spread, AllFours, or Hogtie.",
                            },
                        },
                        required: ["target", "pose"],
                    },
                },
            });
        }

        // 4. strip_character (gated by allowedActions.strip; also supports restoring previously stripped clothes)
        if (this.settings.allowedActions.strip !== false) {
            tools.push({
                type: "function",
                function: {
                    name: STRIP_CHARACTER_TOOL_NAME,
                    description: `Strip clothes from a character${selfNote} down to underwear or naked, OR restore clothes that were stripped earlier in this room.`,
                    parameters: {
                        type: "object",
                        properties: {
                            target: { type: "number", description: allTargetDesc, enum: allTargetEnum },
                            layer: {
                                type: "string",
                                enum: ["underwear", "naked", "restore"],
                                description: "'underwear' removes outer clothes leaving bra/panties; 'naked' removes all clothes; 'restore' puts back clothes stripped earlier in this room.",
                            },
                        },
                        required: ["target", "layer"],
                    },
                },
            });
        }

        // 4b. load_wardrobe_outfit (opt-in via allowedActions.wardrobe, Player's own named BC Wardrobe slots only)
        if (this.settings.allowedActions.wardrobe === true) {
            const namedWardrobeSlots = getNamedPlayerWardrobeSlots();
            if (namedWardrobeSlots.length > 0) {
                tools.push({
                    type: "function",
                    function: {
                        name: LOAD_WARDROBE_TOOL_NAME,
                        description: "Switch YOUR OWN avatar into one of your saved BC Wardrobe outfits by name.",
                        parameters: {
                            type: "object",
                            properties: {
                                outfit: {
                                    type: "string",
                                    enum: namedWardrobeSlots.map(s => s.name),
                                    description: "Exact name of one of your saved BC Wardrobe outfits.",
                                },
                            },
                            required: ["outfit"],
                        },
                    },
                });
            }
        }

        // 4c. dress_outfit ([EXPERIMENTAL] opt-in via allowedActions.dressOutfit)
        if (this.settings.allowedActions.dressOutfit === true) {
            tools.push({
                type: "function",
                function: {
                    name: DRESS_OUTFIT_TOOL_NAME,
                    description:
                        `[EXPERIMENTAL] Dress a character${selfNote} in a styled clothing outfit using freeform style keywords (e.g. 'maid', 'latex', 'lace', 'school', 'nurse', 'goth', 'futuristic', 'kimono', 'casual'). ` +
                        "Automatically saves their previous clothes so `strip_character(layer: 'restore')` can bring them back.",
                    parameters: {
                        type: "object",
                        properties: {
                            target: { type: "number", description: allTargetDesc, enum: allTargetEnum },
                            style: {
                                type: "string",
                                description: "Freeform clothing style/theme keywords (e.g. 'maid', 'latex', 'lace lingerie', 'goth corset', 'nurse', 'futuristic').",
                            },
                            layout: {
                                type: "string",
                                enum: ["auto", "outfit", "lingerie", "catsuit"],
                                description: "Optional clothing layout: 'auto' (default), 'outfit' (dress/top+bottom), 'lingerie' (bra/panties/stockings), or 'catsuit' (bodysuit/suit).",
                            },
                        },
                        required: ["target", "style"],
                    },
                },
            });
        }

        // 5. interact_device (gated by allowedActions.devices)
        if (this.settings.allowedActions.devices !== false) {
            tools.push({
                type: "function",
                function: {
                    name: INTERACT_DEVICE_TOOL_NAME,
                    description: "Trigger a shock on a worn [Shockable] device, adjust shock voltage level, or change vibration levels on worn [Vibrating: ...] / [Vibrator: ...] items.",
                    parameters: {
                        type: "object",
                        properties: {
                            target: { type: "number", description: allTargetDesc, enum: allTargetEnum },
                            action: {
                                type: "string",
                                enum: ["shock", "set_shock_level", "vibe_increase", "vibe_decrease", "vibe_max", "vibe_off"],
                            },
                            shock_level: {
                                type: "string",
                                enum: ["low", "medium", "high"],
                                description: "Optional shock intensity for 'shock' or 'set_shock_level' ('low', 'medium', or 'high').",
                            },
                        },
                        required: ["target", "action"],
                    },
                },
            });
        }

        // 6. perform_action (gated by allowedActions.activities / intimate, supports self-targeting when enabled)
        const allowActivities = this.settings.allowedActions.activities !== false;
        const allowIntimate = this.settings.allowedActions.intimate !== false;
        if ((allowActivities || allowIntimate) && allTargets.length > 0) {
            const actionEnum: string[] = [];
            if (allowActivities) {
                actionEnum.push(
                    "Pet", "Caress", "Kiss", "Cuddle", "Tickle", "Pinch", "Bite", "Lick", "Slap", "Spank",
                    "Nibble", "Choke", "CollarGrab", "StruggleArms", "StruggleLegs", "MoanGag", "Wiggle",
                    "Whip", "Cane", "Crop", "Paddle", "Flogger", "SpankItem", "TickleItem", "ShockItem", "RubItem", "PourItem", "BrushItem"
                );
            }
            if (allowIntimate) {
                actionEnum.push(...INTIMATE_ACTION_NAMES);
            }

            const kindParts: string[] = [];
            if (allowActivities) kindParts.push("hand/body actions and handheld-object actions (whip/cane/crop/paddle/flogger/feather/candle)");
            if (allowIntimate) kindParts.push("intimate/sexual activities (including wand/dildo when applicable)");
            const performSelfNote = allowSelfTarget
                ? (allowActivities ? " (or yourself, e.g. StruggleArms, StruggleLegs, MoanGag, Wiggle, self-touch)" : " (or yourself)")
                : "";
            const hintExamples: string[] = [];
            if (allowActivities) hintExamples.push("'whip'", "'cane'", "'riding crop'", "'paddle'", "'flogger'", "'feather'", "'candle'", "'cattle prod'");
            if (allowIntimate) hintExamples.push("'wand'", "'dildo'");
            const actionKindLabel = allowActivities && allowIntimate
                ? "physical or intimate"
                : allowActivities
                    ? "physical"
                    : "intimate";

            const performProps: Record<string, any> = {
                target: {
                    type: "number",
                    description: allTargetDesc,
                    enum: allTargetEnum,
                },
                action: {
                    type: "string",
                    enum: actionEnum,
                },
                item_hint: {
                    type: "string",
                    description: `Optional specific handheld item hint (e.g. ${hintExamples.join(", ")}).`,
                },
                body_part: {
                    type: "string",
                    enum: ["Head", "Neck", "Arms", "Torso", "Breasts", "Butt", "Vulva", "Legs", "Feet"],
                    description: "Optional target body zone for the activity.",
                },
            };
            if (allowFollowUp) {
                performProps.follow_up = {
                    type: "boolean",
                    description: "Optional: set true ONLY for continuous multi-beat actions to trigger an automatic follow-up turn ~8s later.",
                };
            }

            tools.push({
                type: "function",
                function: {
                    name: PERFORM_ACTION_TOOL_NAME,
                    description:
                        `Perform a ${actionKindLabel} BC activity on another character${performSelfNote} — ${kindParts.join(" and ")}. ` +
                        "For handheld-object activities, the addon automatically equips a matching owned item in your hand and runs BC's native activity.",
                    parameters: {
                        type: "object",
                        properties: performProps,
                        required: ["target", "action"],
                    },
                },
            });
        }

        // 7. set_expression (always enabled, cosmetic facial expression & blush on Player's own avatar)
        tools.push({
            type: "function",
            function: {
                name: SET_EXPRESSION_TOOL_NAME,
                description:
                    "Update your own avatar's facial expression, blush, or tears/drool in BC to visually match your mood or reaction. " +
                    "Use a `mood` preset for quick full-face expressions, and optionally override `blush` or `fluids`.",
                parameters: {
                    type: "object",
                    properties: {
                        mood: {
                            type: "string",
                            enum: Object.keys(FACIAL_MOODS),
                            description: "Full-face mood preset (neutral, happy, smirk, devious, angry, shy, flustered, horny, lewd, ahegao, pained, scared, surprised, dazed, pout).",
                        },
                        blush: {
                            type: "string",
                            enum: ["None", "Low", "Medium", "High", "VeryHigh", "Extreme", "ShortBreath"],
                            description: "Optional blush intensity override.",
                        },
                        fluids: {
                            type: "string",
                            enum: ["None", "DroolLow", "DroolMedium", "DroolHigh", "TearsLow", "TearsMedium", "TearsHigh", "DroolTearsLow", "DroolTearsHigh"],
                            description: "Optional tears/drool override.",
                        },
                    },
                },
            },
        });

        // 8. attempt_escape (when selfTarget is enabled — struggle against worn restraints or guess PasswordPadlock)
        if (allowSelfTarget) {
            tools.push({
                type: "function",
                function: {
                    name: ATTEMPT_ESCAPE_TOOL_NAME,
                    description:
                        "Attempt to physically struggle free from a restraint worn by YOU (respects BC difficulty and locks — may take multiple attempts to loosen), " +
                        "OR enter a `password_guess` if the restraint is locked with a `PasswordPadlock` whose hint you want to solve.",
                    parameters: {
                        type: "object",
                        properties: {
                            item: {
                                type: "string",
                                description: "Name, BC slot (e.g. 'ItemArms', 'ItemMouth'), or category of the worn restraint you are trying to escape/unlock.",
                            },
                            password_guess: {
                                type: "string",
                                description: "Optional code/word guess when trying to open a PasswordPadlock based on its hint.",
                            },
                        },
                        required: ["item"],
                    },
                },
            });
        }

        // 9. BCX tools (opt-in via allowedActions.bcx when BCX is loaded, using BCX ModAPI only)
        if (this.settings.allowedActions.bcx === true && isBcxLoaded()) {
            tools.push({
                type: "function",
                function: {
                    name: BCX_INSPECT_TOOL_NAME,
                    description:
                        `Inspect BCX rules/curses on a target character${selfNote} via BCX's official ModAPI, OR list valid BCX rule IDs (\`category: 'available_rules'\`). ` +
                        "Silent inspection (never posts to chat).",
                    parameters: {
                        type: "object",
                        properties: {
                            target: { type: "number", description: allTargetDesc, enum: allTargetEnum },
                            category: {
                                type: "string",
                                enum: ["all", "rules", "curses", "available_rules"],
                                description: "'all', 'rules', 'curses', or 'available_rules' to list valid BCX rule IDs.",
                            },
                            filter: {
                                type: "string",
                                description: "Optional search keyword to narrow rule IDs (e.g. 'speech', 'ban', 'orgasm', 'block').",
                            },
                        },
                        required: ["target", "category"],
                    },
                },
            });

            tools.push({
                type: "function",
                function: {
                    name: BCX_MANAGE_RULES_TOOL_NAME,
                    description:
                        `Create, enable, update, disable, or delete BCX rules on a character${selfNote} via BCX's ModAPI (respects BCX permissions/limits). ` +
                        `Max ${MAX_BCX_CHANGES_PER_ROUND} rule/curse changes total per turn. ` +
                        "For speech word rules (`speech_ban_words`, `speech_mandatory_words`), pass `words: [...]`.",
                    parameters: {
                        type: "object",
                        properties: {
                            target: { type: "number", description: allTargetDesc, enum: allTargetEnum },
                            action: {
                                type: "string",
                                enum: ["enable", "disable", "remove"],
                                description: "'enable' creates/activates rules and applies options; 'disable' turns them off; 'remove' deletes them.",
                            },
                            rules: {
                                type: "array",
                                description: `Up to ${MAX_BCX_CHANGES_PER_ROUND} rule updates.`,
                                items: {
                                    type: "object",
                                    properties: {
                                        rule: {
                                            type: "string",
                                            description: "BCX rule ID (e.g. 'speech_ban_words', 'speech_mandatory_words', 'speech_forbid_emotes', 'alt_control_orgasms', 'block_freeing_self'). Use `bcx_inspect(category='available_rules')` if unsure.",
                                        },
                                        enforce: { type: "boolean", description: "Whether BCX should enforce/block violations." },
                                        log: { type: "boolean", description: "Whether BCX should log violations." },
                                        timer_minutes: { type: "number", description: "Optional auto-expire timer in minutes." },
                                        words: {
                                            type: "array",
                                            items: { type: "string" },
                                            description: "Word list for `speech_ban_words` / `speech_mandatory_words` (and emote variants). Letters, spaces, and '*' wildcards only — no apostrophes, punctuation, or digits (e.g. use 'don*' instead of \"don't\").",
                                        },
                                        custom_data: {
                                            type: "object",
                                            description: "Optional BCX rule-specific customData fields to update.",
                                        },
                                    },
                                    required: ["rule"],
                                },
                            },
                        },
                        required: ["target", "action", "rules"],
                    },
                },
            });

            tools.push({
                type: "function",
                function: {
                    name: BCX_MANAGE_CURSES_TOOL_NAME,
                    description:
                        `Curse or lift BCX item curses on a character${selfNote} via BCX's ModAPI (respects BCX permissions/limits). ` +
                        `Max ${MAX_BCX_CHANGES_PER_ROUND} rule/curse changes total per turn.`,
                    parameters: {
                        type: "object",
                        properties: {
                            target: { type: "number", description: allTargetDesc, enum: allTargetEnum },
                            action: {
                                type: "string",
                                enum: ["curse", "lift", "lift_all", "curse_batch"],
                                description: "'curse' curses the currently worn item in slot(s) (or curses an empty slot to stay empty — equip items BEFORE cursing!); 'lift' lifts curse on slot(s); 'lift_all' lifts all curses; 'curse_batch' curses worn items/clothes/body.",
                            },
                            slots: {
                                type: "array",
                                items: { type: "string" },
                                description: "For 'curse'/'lift': BC slot names (e.g. ['ItemArms', 'ItemMouth']).",
                            },
                            curse_properties: {
                                type: "boolean",
                                description: "For 'curse': whether to also lock item properties.",
                            },
                            batch_mode: {
                                type: "string",
                                enum: ["items", "clothes", "body"],
                                description: "For 'curse_batch': which category to curse.",
                            },
                            including_empty: {
                                type: "boolean",
                                description: "For 'curse_batch': whether to curse empty slots too.",
                            },
                        },
                        required: ["target", "action"],
                    },
                },
            });
        }

        return tools;
    }

    private recordRecentlyEquipped(item: Item): void {
        const name = item.Asset?.Name;
        if (!name) return;
        this.recentEquippedItems.push(name);
        if (this.recentEquippedItems.length > MAX_RECENT_EQUIPPED_ITEMS) {
            this.recentEquippedItems.splice(0, this.recentEquippedItems.length - MAX_RECENT_EQUIPPED_ITEMS);
        }
    }

    // Executes one tool call and returns structured outcomes + optional LLM-only status note + whether to broadcast via sendAction.
    private async executeAiAction(
        call: OpenRouterToolCall,
        bcxBudget: { remaining: number }
    ): Promise<{ outcomes: string[]; toolNote?: string; broadcastToRoom: boolean }> {
        if (call.name === SET_EXPRESSION_TOOL_NAME) {
            const mood = typeof call.arguments?.mood === "string" ? (call.arguments.mood as FacialMoodName) : undefined;
            const rawBlush = typeof call.arguments?.blush === "string" ? call.arguments.blush : undefined;
            const rawFluids = typeof call.arguments?.fluids === "string" ? call.arguments.fluids : undefined;
            const res = setCharacterExpression(Player, {
                mood,
                blush: rawBlush !== undefined ? (rawBlush === "None" ? null : (rawBlush as any)) : undefined,
                fluids: rawFluids !== undefined ? (rawFluids === "None" ? null : (rawFluids as any)) : undefined,
            });
            return { outcomes: [res.description], broadcastToRoom: false };
        }

        if (call.name === ATTEMPT_ESCAPE_TOOL_NAME) {
            if (this.settings.allowedActions.selfTarget === false) {
                return { outcomes: ["Self-actions are disabled in addon settings."], broadcastToRoom: false };
            }
            const item = typeof call.arguments?.item === "string" ? call.arguments.item : "";
            const passwordGuess = typeof call.arguments?.password_guess === "string" ? call.arguments.password_guess : undefined;
            const res = attemptSelfEscape(item, passwordGuess);
            return { outcomes: [res.description], broadcastToRoom: true };
        }

        if (call.name === LOAD_WARDROBE_TOOL_NAME) {
            if (this.settings.allowedActions.wardrobe !== true) {
                return { outcomes: ["Wardrobe outfit switching is disabled in addon settings."], broadcastToRoom: false };
            }
            const outfit = typeof call.arguments?.outfit === "string" ? call.arguments.outfit : "";
            const res = loadPlayerWardrobeOutfit(outfit);
            if (!res.success) {
                return { outcomes: [res.reason || "Could not load wardrobe outfit."], broadcastToRoom: false };
            }
            return { outcomes: [`*${getNameOrNickname(Player)} changed into their "${res.outfitName}" outfit.*`], broadcastToRoom: true };
        }

        const target = this.getActionableTargets(true).find(C => C.MemberNumber === call.arguments?.target);
        if (!target) {
            console.warn(`AIChar: Tool call ${call.name} targeted unknown or non-actionable member:`, call.arguments?.target);
            return { outcomes: [`Target (#${call.arguments?.target}) is not available in the room.`], broadcastToRoom: false };
        }

        const actorName = getNameOrNickname(Player);
        const targetName = target.MemberNumber === Player.MemberNumber ? "themselves" : getNameOrNickname(target);

        if (call.name === EQUIP_ITEMS_TOOL_NAME) {
            if (!this.settings.allowedActions.restrain) {
                return { outcomes: ["Equipping items is disabled in addon settings."], broadcastToRoom: false };
            }

            const rawItems: any[] = Array.isArray(call.arguments?.items) ? call.arguments.items : [];
            const requests: EquipItemRequest[] = rawItems.map(entry => {
                if (typeof entry === "string") return { hint: entry };
                return {
                    category: typeof entry?.category === "string" ? (entry.category as ItemCategoryName) : undefined,
                    hint: typeof entry?.hint === "string" ? entry.hint : undefined,
                };
            });

            const theme = typeof call.arguments?.theme === "string" ? (call.arguments.theme as ItemThemeName) : undefined;
            const intensity = typeof call.arguments?.intensity === "string" ? (call.arguments.intensity as EquipIntensityMode) : undefined;
            const isLocked = call.arguments?.locked === true;
            const lockType = (call.arguments?.lock_type as PadlockType) || "MetalPadlock";
            const timerMinutes = typeof call.arguments?.timer_minutes === "number" ? call.arguments.timer_minutes : undefined;
            const password = typeof call.arguments?.password === "string" ? call.arguments.password : undefined;
            const hint = typeof call.arguments?.hint === "string" ? call.arguments.hint : undefined;

            const res = resolveAndEquipItems(target, requests, {
                theme,
                intensity,
                recentItemNames: this.recentEquippedItems,
                lockType: isLocked ? lockType : undefined,
                timerMinutes,
                password,
                hint,
            });

            const outcomes: string[] = [];
            const lockNote = isLocked
                ? lockType === "TimerPadlock"
                    ? ` (locked with ${timerMinutes ?? 15}-minute timer)`
                    : lockType === "PasswordPadlock"
                        ? ` (locked with password "${password || "CODE"}")`
                        : " (padlocked)"
                : "";

            for (const eq of res.equipped) {
                this.recordRecentlyEquipped(eq.item);
                const name = eq.item.Asset.Description || eq.item.Asset.Name;
                outcomes.push(`*${actorName} put ${name} [${eq.slot}] on ${targetName}${lockNote}.*`);
            }
            for (const fail of res.failed) {
                outcomes.push(`(Failed to equip: ${fail})`);
            }

            return {
                outcomes: outcomes.length > 0 ? outcomes : ["No items were equipped."],
                broadcastToRoom: res.equipped.length > 0,
            };
        }

        if (call.name === MANAGE_ITEMS_TOOL_NAME) {
            const action = typeof call.arguments?.action === "string" ? call.arguments.action : "";
            const identifiers: string[] = Array.isArray(call.arguments?.items) ? call.arguments.items : [];

            if (action === "lock") {
                if (!this.settings.allowedActions.restrain) {
                    return { outcomes: ["Locking items is disabled in addon settings."], broadcastToRoom: false };
                }
                const lockType = (call.arguments?.lock_type as PadlockType) || "MetalPadlock";
                const timerMinutes = typeof call.arguments?.timer_minutes === "number" ? call.arguments.timer_minutes : undefined;
                const password = typeof call.arguments?.password === "string" ? call.arguments.password : undefined;
                const hint = typeof call.arguments?.hint === "string" ? call.arguments.hint : undefined;

                const res = lockWornItems(target, identifiers, { lockType, timerMinutes, password, hint });
                const lockNote = lockType === "TimerPadlock"
                    ? ` with a ${timerMinutes ?? 15}-minute timer`
                    : lockType === "PasswordPadlock"
                        ? " with a password padlock"
                        : "";

                const outcomes = res.locked.map(i =>
                    `*${actorName} locked ${i.Asset.Description || i.Asset.Name} [${i.Asset.Group.Name}] on ${targetName}${lockNote}.*`
                );
                for (const fail of res.failed) {
                    outcomes.push(`(Failed to lock: ${fail})`);
                }
                return {
                    outcomes: outcomes.length > 0 ? outcomes : ["No items could be locked."],
                    broadcastToRoom: res.locked.length > 0,
                };
            }

            if (action === "unlock") {
                if (!this.settings.allowedActions.removeItem) {
                    return { outcomes: ["Unlocking items is disabled in addon settings."], broadcastToRoom: false };
                }
                const res = unlockWornItems(target, identifiers);
                const outcomes = res.unlocked.map(i =>
                    `*${actorName} unlocked the padlock on ${i.Asset.Description || i.Asset.Name} [${i.Asset.Group.Name}] on ${targetName}.*`
                );
                for (const fail of res.failed) {
                    outcomes.push(`(Failed to unlock: ${fail})`);
                }
                const toolNote = res.unlocked.length > 0
                    ? "[Status: Padlock removed ONLY — the restraint(s) are STILL WORN on the target. Call manage_items with action='remove' if you want to take them off.]"
                    : undefined;
                return {
                    outcomes: outcomes.length > 0 ? outcomes : ["No items could be unlocked."],
                    toolNote,
                    broadcastToRoom: res.unlocked.length > 0,
                };
            }

            if (action === "unlock_and_remove") {
                if (!this.settings.allowedActions.removeItem) {
                    return { outcomes: ["Unlocking/removing items is disabled in addon settings."], broadcastToRoom: false };
                }
                const unlockRes = unlockWornItems(target, identifiers);
                const removeRes = removeBatchItems(target, identifiers);
                const outcomes: string[] = [];
                for (const i of unlockRes.unlocked) {
                    outcomes.push(`*${actorName} unlocked the padlock on ${i.Asset.Description || i.Asset.Name} [${i.Asset.Group.Name}] on ${targetName}.*`);
                }
                for (const i of removeRes.removed) {
                    outcomes.push(`*${actorName} removed ${i.Asset.Description || i.Asset.Name} [${i.Asset.Group.Name}] from ${targetName}.*`);
                }
                for (const fail of removeRes.failed) {
                    outcomes.push(`(Failed to remove: ${fail})`);
                }
                return {
                    outcomes: outcomes.length > 0 ? outcomes : ["No matching items could be unlocked or removed."],
                    broadcastToRoom: unlockRes.unlocked.length > 0 || removeRes.removed.length > 0,
                };
            }

            if (action === "remove") {
                if (!this.settings.allowedActions.removeItem) {
                    return { outcomes: ["Removing items is disabled in addon settings."], broadcastToRoom: false };
                }
                const res = removeBatchItems(target, identifiers);
                const outcomes = res.removed.map(i =>
                    `*${actorName} removed ${i.Asset.Description || i.Asset.Name} [${i.Asset.Group.Name}] from ${targetName}.*`
                );
                for (const fail of res.failed) {
                    outcomes.push(`(Failed to remove: ${fail})`);
                }
                return {
                    outcomes: outcomes.length > 0 ? outcomes : ["No items could be removed."],
                    broadcastToRoom: res.removed.length > 0,
                };
            }

            return { outcomes: [`Unknown manage_items action: "${action}".`], broadcastToRoom: false };
        }

        if (call.name === CONFIGURE_ITEM_TOOL_NAME) {
            if (!this.settings.allowedActions.restrain) {
                return { outcomes: ["Configuring restraints/items is disabled in addon settings."], broadcastToRoom: false };
            }
            const itemId = typeof call.arguments?.item === "string" ? call.arguments.item : "";
            const setting = typeof call.arguments?.setting === "string" ? call.arguments.setting : "";
            const res = configureWornItem(target, itemId, setting);
            if (!res.success) {
                return { outcomes: [res.reason || `Could not configure ${itemId}.`], broadcastToRoom: false };
            }
            return {
                outcomes: [`*${actorName} adjusted ${res.itemName} on ${targetName} (${res.appliedConfig}).*`],
                broadcastToRoom: true,
            };
        }

        if (call.name === SET_POSE_TOOL_NAME) {
            const pose = call.arguments?.pose as AllowedPoseName;
            const res = setCharacterPose(target, pose);
            if (!res.success) {
                return { outcomes: [`Failed to change ${targetName}'s pose to ${pose}: ${res.reason || "blocked"}.`], broadcastToRoom: false };
            }
            const msg = target.MemberNumber === Player.MemberNumber
                ? `*${actorName} moved into ${res.poseName} pose.*`
                : `*${actorName} put ${targetName} in ${res.poseName} pose.*`;
            return { outcomes: [msg], broadcastToRoom: true };
        }

        if (call.name === STRIP_CHARACTER_TOOL_NAME) {
            if (this.settings.allowedActions.strip === false) {
                return { outcomes: ["Stripping/dressing clothes is disabled in addon settings."], broadcastToRoom: false };
            }
            if (call.arguments?.layer === "restore") {
                const res = restoreStrippedClothes(target);
                if (res.restored) {
                    return { outcomes: [`*${actorName} ${res.description} (${targetName}).*`], broadcastToRoom: true };
                }
                return { outcomes: [res.description], broadcastToRoom: false };
            }
            const layer = call.arguments?.layer === "naked" ? "naked" : "underwear";
            const res = stripCharacter(target, layer);
            if (res.stripped) {
                return { outcomes: [`*${actorName} stripped ${targetName} ${res.description}.*`], broadcastToRoom: true };
            }
            return { outcomes: [`${targetName} is already ${res.description} (nothing stripped).`], broadcastToRoom: false };
        }

        if (call.name === DRESS_OUTFIT_TOOL_NAME) {
            if (this.settings.allowedActions.dressOutfit !== true) {
                return { outcomes: ["Styled outfit dressing is disabled in addon settings."], broadcastToRoom: false };
            }
            const style = typeof call.arguments?.style === "string" ? call.arguments.style : "";
            const layout = (typeof call.arguments?.layout === "string" ? call.arguments.layout : "auto") as OutfitLayoutMode;
            const res = dressCharacterOutfit(target, style, layout);
            if (res.dressed.length === 0) {
                return { outcomes: [res.failed.join("; ") || `Could not dress ${targetName} in "${style}".`], broadcastToRoom: false };
            }
            const itemNames = res.dressed.map(i => i.Asset.Description || i.Asset.Name).join(", ");
            return {
                outcomes: [`*${actorName} dressed ${targetName} in ${itemNames}.*`],
                broadcastToRoom: true,
            };
        }

        if (call.name === INTERACT_DEVICE_TOOL_NAME) {
            if (this.settings.allowedActions.devices === false) {
                return { outcomes: ["Device interaction is disabled in addon settings."], broadcastToRoom: false };
            }
            const action = call.arguments?.action;
            const rawLevel = typeof call.arguments?.shock_level === "string" ? call.arguments.shock_level.toLowerCase() : undefined;
            const mappedLevel: 0 | 1 | 2 | undefined = rawLevel === "low" ? 0 : rawLevel === "medium" ? 1 : rawLevel === "high" ? 2 : undefined;

            if (action === "set_shock_level") {
                const level = mappedLevel ?? 1;
                const updated = setShockDeviceLevel(target, level);
                if (updated.length > 0) {
                    const label = level === 0 ? "Low" : level === 1 ? "Medium" : "High";
                    return { outcomes: [`*${actorName} set the shock level on ${targetName}'s shock device to ${label}.*`], broadcastToRoom: true };
                }
                return { outcomes: [`Failed to set shock level on ${targetName}: no worn shockable device found.`], broadcastToRoom: false };
            }

            if (action === "shock") {
                if (mappedLevel !== undefined) {
                    setShockDeviceLevel(target, mappedLevel);
                }
                const success = triggerShock(target);
                if (success) {
                    const lvlNote = rawLevel ? ` (${rawLevel})` : "";
                    return { outcomes: [`*A${lvlNote} shock was delivered to ${targetName}'s shock device by ${actorName}.*`], broadcastToRoom: true };
                }
                return { outcomes: [`Failed to shock ${targetName}: no worn shockable device found.`], broadcastToRoom: false };
            } else if (typeof action === "string" && action.startsWith("vibe_")) {
                const direction = action.split("_")[1];
                const realDirection = direction === "increase" ? "up" : direction === "decrease" ? "down" : direction;
                const changed = changeVibrators(target, realDirection as any);
                if (changed.length > 0) {
                    const names = changed.map(i => i.Asset.Description || i.Asset.Name).join(", ");
                    const actionWord = realDirection === "up" ? "increased" : realDirection === "down" ? "decreased" : realDirection === "max" ? "maximized" : "turned off";
                    return { outcomes: [`*${actorName} ${actionWord} the vibration level of ${names} on ${targetName}.*`], broadcastToRoom: true };
                }
                return { outcomes: [`Could not change vibrator levels on ${targetName} (no worn vibrators or already at requested level).`], broadcastToRoom: false };
            }
            return { outcomes: [`Unknown device action: "${action}".`], broadcastToRoom: false };
        }

        if (call.name === PERFORM_ACTION_TOOL_NAME) {
            const action = typeof call.arguments?.action === "string" ? call.arguments.action : "";
            const isIntimateAction = INTIMATE_ACTION_NAMES.some(n => n.toLowerCase() === action.toLowerCase().replace(/[\s_-]/g, ""));
            if (isIntimateAction && this.settings.allowedActions.intimate === false) {
                return { outcomes: ["Intimate/sexual activities are disabled in addon settings."], broadcastToRoom: false };
            }
            if (!isIntimateAction && this.settings.allowedActions.activities === false) {
                return { outcomes: ["Physical activities are disabled in addon settings."], broadcastToRoom: false };
            }
            const itemHint = typeof call.arguments?.item_hint === "string" ? call.arguments.item_hint : undefined;
            const bodyPart = typeof call.arguments?.body_part === "string" ? call.arguments.body_part : undefined;
            const res = performCharacterAction(target, action, { itemHint, bodyPart });
            if (!res.success) {
                return { outcomes: [res.description], broadcastToRoom: false };
            }
            // If BC's native ActivityRun ran, BC already posted the activity to chat; otherwise broadcast our fallback line.
            return { outcomes: [res.description], broadcastToRoom: !res.activityRan };
        }

        if (call.name === BCX_INSPECT_TOOL_NAME) {
            if (this.settings.allowedActions.bcx !== true || !isBcxLoaded()) {
                return { outcomes: ["BCX control is disabled or BCX is not loaded."], broadcastToRoom: false };
            }
            const rawCat = typeof call.arguments?.category === "string" ? call.arguments.category : "all";
            const category = (["all", "rules", "curses", "available_rules"].includes(rawCat) ? rawCat : "all") as any;
            const filter = typeof call.arguments?.filter === "string" ? call.arguments.filter : undefined;
            const res = await inspectBcxTarget(target, category, filter);
            return { outcomes: [res.summary], broadcastToRoom: false };
        }

        if (call.name === BCX_MANAGE_RULES_TOOL_NAME) {
            if (this.settings.allowedActions.bcx !== true || !isBcxLoaded()) {
                return { outcomes: ["BCX control is disabled or BCX is not loaded."], broadcastToRoom: false };
            }
            const rawAction = typeof call.arguments?.action === "string" ? call.arguments.action : "enable";
            const action = (["enable", "disable", "remove"].includes(rawAction) ? rawAction : "enable") as "enable" | "disable" | "remove";
            const rawRules: any[] = Array.isArray(call.arguments?.rules) ? call.arguments.rules : [];
            const rules: BcxRuleChangeInput[] = rawRules
                .filter(r => r && typeof r.rule === "string")
                .map(r => ({
                    rule: r.rule,
                    enforce: typeof r.enforce === "boolean" ? r.enforce : undefined,
                    log: typeof r.log === "boolean" ? r.log : undefined,
                    timer_minutes: typeof r.timer_minutes === "number" ? r.timer_minutes : undefined,
                    words: Array.isArray(r.words) ? r.words.map(String) : undefined,
                    custom_data: r.custom_data && typeof r.custom_data === "object" ? r.custom_data : undefined,
                }));
            const res = await applyBcxRuleChanges(target, action, rules, bcxBudget.remaining);
            bcxBudget.remaining = Math.max(0, bcxBudget.remaining - res.changesUsed);

            const outcomes: string[] = [];
            if (res.applied.length > 0) {
                outcomes.push(`*${actorName} updated BCX rules on ${targetName}: ${res.applied.join(", ")}.*`);
            }
            for (const fail of res.failed) {
                outcomes.push(`(BCX rule error: ${fail})`);
            }
            if (res.truncated) {
                outcomes.push(`(Capped at ${MAX_BCX_CHANGES_PER_ROUND} BCX rule/item changes per round.)`);
            }
            return {
                outcomes: outcomes.length > 0 ? outcomes : ["No BCX rules were changed."],
                broadcastToRoom: false,
            };
        }

        if (call.name === BCX_MANAGE_CURSES_TOOL_NAME) {
            if (this.settings.allowedActions.bcx !== true || !isBcxLoaded()) {
                return { outcomes: ["BCX control is disabled or BCX is not loaded."], broadcastToRoom: false };
            }
            const rawAction = typeof call.arguments?.action === "string" ? call.arguments.action : "curse";
            const action = (["curse", "lift", "lift_all", "curse_batch"].includes(rawAction) ? rawAction : "curse") as "curse" | "lift" | "lift_all" | "curse_batch";
            const slots = Array.isArray(call.arguments?.slots) ? call.arguments.slots.map(String) : undefined;
            const curseProperties = typeof call.arguments?.curse_properties === "boolean" ? call.arguments.curse_properties : undefined;
            const batchMode = (typeof call.arguments?.batch_mode === "string" && ["items", "clothes", "body"].includes(call.arguments.batch_mode))
                ? (call.arguments.batch_mode as "items" | "clothes" | "body")
                : undefined;
            const includingEmpty = call.arguments?.including_empty === true;

            const res = await applyBcxCurseChanges(
                target,
                action,
                { slots, curseProperties, batchMode, includingEmpty },
                bcxBudget.remaining
            );
            bcxBudget.remaining = Math.max(0, bcxBudget.remaining - res.changesUsed);

            const outcomes: string[] = [];
            if (res.applied.length > 0) {
                outcomes.push(`*${actorName} updated BCX curses on ${targetName}: ${res.applied.join(", ")}.*`);
            }
            for (const fail of res.failed) {
                outcomes.push(`(BCX curse error: ${fail})`);
            }
            if (res.truncated) {
                outcomes.push(`(Capped at ${MAX_BCX_CHANGES_PER_ROUND} BCX rule/item changes per round.)`);
            }
            return {
                outcomes: outcomes.length > 0 ? outcomes : ["No BCX curses were changed."],
                broadcastToRoom: false,
            };
        }

        console.warn("AIChar: AI tool call used an unknown tool name: ", call);
        return { outcomes: [`Unknown tool: ${call.name}`], broadcastToRoom: false };
    }

    // Static system prompt (no dynamic room state) so OpenRouter/DeepSeek can cache it across turns.
    private buildSystemPrompt(hasTools: boolean): string {
        const allowRestrain = !!this.settings.allowedActions.restrain;
        const allowRemove = !!this.settings.allowedActions.removeItem;
        const allowDevices = this.settings.allowedActions.devices !== false;
        const allowActivities = this.settings.allowedActions.activities !== false;
        const allowIntimate = this.settings.allowedActions.intimate !== false;
        const allowSelfTarget = this.settings.allowedActions.selfTarget !== false;
        const allowWardrobe = this.settings.allowedActions.wardrobe === true && getNamedPlayerWardrobeSlots().length > 0;
        const allowDressOutfit = this.settings.allowedActions.dressOutfit === true;
        const allowBcx = this.settings.allowedActions.bcx === true && isBcxLoaded();
        const hasItemAwareness = this.settings.awareOfItems || allowRestrain || allowRemove || allowBcx;

        const mechanicsLines = [
            "# Bondage Club Mechanics",
            "- Gagging & speech: When YOU are gagged, BC automatically muffles your spoken words while keeping *emotes* readable — speak normally (BC garbles it) and use *emotes* for body language. When another player is gagged, their chat arrives garbled.",
            "- Sensory, mobility & whispers: Respect your state in [CURRENT ROOM STATE] (when present). If YOU are blindfolded, don't describe visual details; if YOU are deafened, treat spoken chat as muffled or unheard and rely on *emotes*/touch. Likewise, when another player is deafened (`Hearing: Completely deaf` / `Muffled`), BC muffles spoken words on their screen while *emotes* stay readable. Strict arm restraints (`Block`) prevent using hands to equip/remove/lock/adjust items or touch others, and `Furniture` / leg bounds limit posture changes (unlike `CuffedArms`, which still allows limited movement). Messages prefixed `(whisper) Name:` are private to you and that speaker, and your replies return as private whispers.",
            "- Medium visibility & physics: BC plays out through turn-by-turn text chat, poses, items, locks, and arousal stats — performed actions and touches are announced in room chat (not hidden), and characters have no real-time balance, flinch, or stillness physics.",
        ];
        if (hasItemAwareness) {
            mechanicsLines.push(
                "- Item blocking, layering, locks & punishment rules: Some restraints block other slots (e.g. chastity belts block vulva/butt toys; hoods can block mouth/eyes; armbinders block hands). Mouth restraints stack up to 3 layers, and `Furniture` items immobilize the target. Locked items (`[Locked: ...]`) must be unlocked before removal or `configure_item` changes: `MetalPadlock` stays until unlocked manually, `PasswordPadlock` shows a `Hint` and unlocks on the matching code, and `TimerPadlock` counts down (`min left`) and auto-unlocks on expiry. Active `[Config: ... Rules: ...]` on worn collars/belts (e.g. `RequiredWord`, `ProhibitedWords`, `PunishStruggle`, `PunishOrgasm`) enforce real BC punishments when triggered."
            );
            if (isBcxLoaded()) {
                mechanicsLines.push(
                    "- BCX (Bondage Club Extended) addon: Characters showing `BCX: Installed` or `BCX: Loaded` in [CURRENT ROOM STATE] run the BCX addon, which enforces real game-level behavioral/speech rules (e.g. banning or requiring words in chat, blocking *emotes*, controlling orgasms, forbidding self-unlocking/wardrobe/leaving the room) and slot curses (cursed items or empty slots cannot be removed and automatically reapply)."
                );
            }
        }

        const devicePrefix = allowDevices
            ? "`interact_device('shock')` requires a worn [Shockable] item (`Devices`), and `vibe_*` requires a worn vibrator (`Toys`). "
            : "";
        const intimateNote = allowIntimate
            ? " Intimate activities (e.g. `Grope`, `Rub`, `MasturbateHand`, `MasturbateTongue`, `PenetrateSlow`/`Fast`, `MasturbateItem`, `PenetrateItem`) require the target zone to be uncovered/unblocked (strip first if needed)."
            : "";
        mechanicsLines.push(
            `- Devices & arousal: ${devicePrefix}Vibrators and physical activities build arousal; \`Chaste\` denies climax and access.${intimateNote} Watch arousal % and \`[Arousal event]\` orgasm notifications to react naturally.`
        );

        const parts = [
            BASE_SYSTEM_PROMPT,
            `# Identity\nYour character's name is ${getNameOrNickname(Player)} (Member #${Player.MemberNumber}).`,
            mechanicsLines.join("\n"),
        ];

        if (hasTools) {
            const chainExample = allowRestrain
                ? " (e.g. `configure_item(..., setting: 'list')` -> apply settings)"
                : allowBcx
                    ? " (e.g. `bcx_inspect(category: 'available_rules')` -> `bcx_manage_rules`)"
                    : "";
            const toolLines = [
                "# Actions & Tools",
                "- Mechanical actions (using only the enabled JSON tools provided) MUST be performed via tool calls — describing an action in text alone does nothing in BC.",
                `- Execute-Then-Speak: when calling tools, emit ONLY the tool call(s) with no chat text. You may batch multiple tools or chain up to 2 sequential tool rounds${chainExample} before writing your in-character reply matching what actually succeeded or failed.`,
                "- Chat-only turns: if no mechanical action is needed, reply directly in character with no tool calls.",
            ];
            if (hasItemAwareness) {
                toolLines.push("- Check [CURRENT ROOM STATE] before acting: worn items are shown as `[SlotName] Item Name [Flags]`.");
            }
            if (allowRestrain) {
                toolLines.push(
                    "- For `equip_items`, list inner items (like vibrators) BEFORE outer blocking items (like chastity belts). Use a shared `theme` so items match (or omit `theme` to match existing gear); use `hint` only for a specific style. Leave `locked: false` by default unless locking intentionally.",
                    "- For `configure_item`, adjust `[Config: ...]` options or collar/belt `Rules:` on already-worn extended items; on unfamiliar modular/typed items (e.g. modular chastity belts, armbinder suits), call `setting: 'list'` silently first instead of guessing."
                );
            }
            if (allowRemove) {
                toolLines.push("- Remember: `unlock` ONLY removes the padlock (the restraint STAYS WORN); use `remove` (for unlocked items) or `unlock_and_remove` (for locked items) to actually take an item off.");
            }
            if (allowWardrobe || allowDressOutfit) {
                const outfitNotes: string[] = [];
                if (allowWardrobe) outfitNotes.push("`load_wardrobe_outfit` switches YOUR OWN saved BC Wardrobe outfit");
                if (allowDressOutfit) outfitNotes.push("`dress_outfit` dresses a target in freeform styled clothing and saves prior clothes for `strip_character(layer: 'restore')`");
                toolLines.push(`- Clothing presets: ${outfitNotes.join("; ")}.`);
            }
            if (allowBcx) {
                toolLines.push(
                    `- BCX addon control (\`bcx_manage_rules\`, \`bcx_manage_curses\`, \`bcx_inspect\`): When a target has \`BCX: Installed\` (with \`Rules editable: yes\` / \`Curses editable: yes\` in [CURRENT ROOM STATE], or on yourself), apply BCX rules via \`bcx_manage_rules\` (e.g. \`speech_ban_words\` or \`speech_mandatory_words\` with \`words: [...]\`, \`speech_forbid_emotes\`, \`speech_doll_talk\`, \`alt_control_orgasms\`, \`block_freeing_self\`, \`block_leaving_room\`; call \`bcx_inspect(category: 'available_rules')\` for more IDs) and curse/lift slots via \`bcx_manage_curses\` (max ${MAX_BCX_CHANGES_PER_ROUND} changes per turn). Equip restraints BEFORE cursing a slot (cursing an empty slot forces it bare), never enable \`setting_forbid_safeword\` unless explicitly asked, and on any real safeword lift BCX curses (\`lift_all\`) and disable blocking BCX rules before removing items.`
                );
            }

            const exprParts = ["Use `set_expression` to match your avatar's face and blush to strong emotions or reactions"];
            if (allowSelfTarget) {
                exprParts.push("`attempt_escape` to genuinely try struggling out of restraints or guess a `PasswordPadlock` hint");
                if (allowActivities) {
                    exprParts.push("`perform_action` on yourself when bound/gagged (`StruggleArms`, `MoanGag`, `Wiggle`)");
                }
            }
            toolLines.push(`- ${exprParts.length === 1 ? exprParts[0] : `${exprParts.slice(0, -1).join(", ")}, and ${exprParts[exprParts.length - 1]}`}.`);

            if (allowSelfTarget) {
                toolLines.push("- You may target yourself (marked YOU) with enabled tools when appropriate.");
            }
            if (this.settings.followUpEnabled !== false) {
                const followUpExamples: string[] = [];
                if (allowIntimate) followUpExamples.push("continuous intimate/sexual stimulation building toward climax");
                if (allowRestrain && hasItemAwareness) followUpExamples.push("multi-turn restraint layering across `Open restraint slots`");
                if (allowActivities) followUpExamples.push("rapid counted discipline");
                const exampleText = followUpExamples.length > 0 ? followUpExamples.join(", or ") : "multi-beat continuous actions";
                toolLines.push(`- Continuous follow-up turns: By default, wait for the other player to reply after each turn. ONLY when the scene genuinely calls for immediate continuous pacing without waiting (such as ${exampleText}), pass \`follow_up: true\` or end your reply with \`${CONTINUE_TOKEN}\` to take another beat ~8s later (automatically capped at ${MAX_CONSECUTIVE_FOLLOWUPS} beats).`);
            }
            parts.push(toolLines.join("\n"));
        }

        if (this.settings.allowedPlayers.length > 0) {
            const names = this.settings.allowedPlayers.map(p => p.memberName).join(", ");
            parts.push(
                `# Audience\n` +
                `You only respond to these allowed players: ${names}. Ignore requests from anyone else.\n` +
                `If a message is clearly directed at someone else (or on an idle tick with nothing natural to do), reply with exactly ${NO_REPLY_TOKEN} and nothing else.`
            );
        } else {
            parts.push(
                `# Audience\n` +
                `In multi-person rooms, if a message is clearly directed at someone else (or on an idle tick with nothing natural to do), reply with exactly ${NO_REPLY_TOKEN} and nothing else.`
            );
        }

        const activeCharacter = this.settings.characters.find(c => c.id === this.settings.activeCharacterId);
        if (activeCharacter?.characterPrompt) {
            parts.push(`# Character Persona\n${activeCharacter.characterPrompt}`);
        }

        return parts.join("\n\n");
    }

    public getLastPrompt(): string | undefined {
        return this.lastPrompt;
    }

    public getLastActionLog(): string | undefined {
        return this.lastActionLog;
    }

    public getLastRawResponse(): string | undefined {
        return this.lastRawResponse;
    }

    public getSessionHistory(): SessionLogEntry[] {
        return this.sessionHistory;
    }

    public getLiveRoomStatePreview(): string {
        if (!ServerPlayerIsInChatRoom()) {
            return "(Not currently in a chat room)";
        }
        const state = buildAppearanceSummary(this.settings) ?? "(Item/clothes awareness and item actions are all disabled)";
        return this.sceneSummary ? `[SCENE SUMMARY SO FAR]\n${this.sceneSummary}\n\n${state}` : state;
    }

    public getDebugStatus(): DebugStatusSnapshot {
        const idleIntervalSeconds = Math.min(600, Math.max(30, this.settings.idleIntervalSeconds || 90));
        return {
            enabled: this.settings.enable,
            isGenerating: this.isGenerating,
            pendingCount: this.pendingInputs.length,
            roomName: this.getCurrentRoomKey(),
            actionableTargetCount: ServerPlayerIsInChatRoom() ? this.getActionableTargets(false).length : 0,
            historyLength: this.conversationHistory.length,
            sessionTurns: this.sessionHistory.length,
            idleEnabled: this.settings.idleEnabled,
            idleSecondsElapsed: Math.floor((Date.now() - this.lastRoomActivityTime) / 1000),
            idleIntervalSeconds,
            consecutiveIdleTurns: this.consecutiveIdleTurns,
            maxConsecutiveIdleTurns: MAX_CONSECUTIVE_IDLE_TURNS,
            followUpEnabled: this.settings.followUpEnabled !== false,
            hasPendingFollowUp: !!this.followUpTimer,
            consecutiveFollowUps: this.consecutiveFollowUps,
            maxConsecutiveFollowUps: MAX_CONSECUTIVE_FOLLOWUPS,
            lastLatencyMs: this.lastLatencyMs,
            totalPromptTokens: this.totalPromptTokens,
            totalCachedTokens: this.totalCachedTokens,
            totalCompletionTokens: this.totalCompletionTokens,
            lastUsageSummary: this.lastUsageSummary,
            recentTriggerLog: [...this.recentTriggerLog],
        };
    }

    public debugSimulateMessage(text: string): void {
        const trimmed = text.trim();
        if (!trimmed) return;
        if (!this.settings.apiKey || !this.settings.model) {
            this.logTriggerEvent("Simulate failed: API key or model not configured");
            return;
        }
        const other = this.getActionableTargets(false)[0];
        const senderName = other ? getNameOrNickname(other) : "DebugTester";
        this.logTriggerEvent(`Debug simulated message from ${senderName}`);
        this.lastRoomActivityTime = Date.now();
        this.consecutiveIdleTurns = 0;
        this.cancelFollowUp(true);
        this.generateReply(`${senderName}: ${trimmed}`, other?.MemberNumber, undefined, false);
    }

    public debugTriggerIdleTick(): void {
        if (!this.settings.apiKey || !this.settings.model) {
            this.logTriggerEvent("Manual idle tick failed: API key or model not configured");
            return;
        }
        if (this.isGenerating) {
            this.logTriggerEvent("Manual idle tick skipped: AI is already generating");
            return;
        }
        this.logTriggerEvent("Triggered manual Debug Idle tick");
        this.lastRoomActivityTime = Date.now();
        this.generateReply(
            IDLE_TICK_PROMPT,
            undefined,
            undefined,
            true
        );
    }

    public exportSessionLogAsJson(): string {
        return JSON.stringify({
            exportedAt: new Date().toISOString(),
            characterName: getNameOrNickname(Player),
            totalTurns: this.sessionHistory.length,
            totals: {
                promptTokens: this.totalPromptTokens,
                cachedTokens: this.totalCachedTokens,
                completionTokens: this.totalCompletionTokens,
            },
            session: this.sessionHistory
        }, null, 2);
    }

    public exportSessionLogAsMarkdown(): string {
        const lines: string[] = [];
        lines.push(`# BC AI Character - Session Transcript`);
        lines.push(`**Exported At:** ${new Date().toLocaleString()}`);
        lines.push(`**Character:** ${getNameOrNickname(Player)}`);
        lines.push(`**Total Turns Recorded:** ${this.sessionHistory.length}`);
        if (this.totalPromptTokens > 0 || this.totalCompletionTokens > 0) {
            const cachePct = this.totalPromptTokens > 0 ? Math.round((this.totalCachedTokens / this.totalPromptTokens) * 100) : 0;
            lines.push(`**Total Tokens:** ${this.totalPromptTokens} prompt (${this.totalCachedTokens} cached, ${cachePct}%), ${this.totalCompletionTokens} completion`);
        }
        lines.push(`\n---\n`);

        if (this.sessionHistory.length === 0) {
            lines.push(`*No conversation turns have been recorded yet in this session.*`);
            return lines.join("\n");
        }

        for (const entry of this.sessionHistory) {
            const metaParts: string[] = [entry.timeFormatted];
            if (entry.latencyMs !== undefined) metaParts.push(`${entry.latencyMs}ms`);
            if (entry.usage) {
                const pct = entry.usage.promptTokens > 0 ? Math.round((entry.usage.cachedTokens / entry.usage.promptTokens) * 100) : 0;
                metaParts.push(`in:${entry.usage.promptTokens} (${pct}% cached) / out:${entry.usage.completionTokens}`);
            }
            lines.push(`### Turn ${entry.turnNumber} [${metaParts.join(" | ")}]`);
            lines.push(`**Incoming Message:**`);
            lines.push(`> ${entry.incomingMessage.replace(/\n/g, "\n> ")}\n`);

            if (entry.toolCalls && entry.toolCalls.length > 0) {
                lines.push(`**Actions Executed:**`);
                for (const call of entry.toolCalls) {
                    lines.push(`- **\`${call.name}\`**: \`${JSON.stringify(call.arguments)}\``);
                    if (call.outcome) {
                        lines.push(`  - *Outcome:* ${call.outcome}`);
                    }
                }
                lines.push(``);
            }

            if (entry.aiResponse) {
                lines.push(`**AI Dialogue / Action:**`);
                lines.push(`${entry.aiResponse}\n`);
            }

            if (entry.error) {
                lines.push(`> ⚠️ **Error:** ${entry.error}\n`);
            }

            lines.push(`---\n`);
        }

        return lines.join("\n");
    }

    public clearSessionHistory(): void {
        this.sessionHistory = [];
        this.conversationHistory = [];
        this.sceneSummary = "";
        this.sessionTurnCounter = 0;
        this.lastRoomSnapshot = undefined;
        this.recentEquippedItems = [];
        this.pendingInputs = [];
        this.cancelFollowUp(true);
        clearStruggleProgress();
        this.consecutiveIdleTurns = 0;
        this.lastActiveSpeaker = undefined;
        this.lastLatencyMs = undefined;
        this.totalPromptTokens = 0;
        this.totalCachedTokens = 0;
        this.totalCompletionTokens = 0;
        this.lastUsageSummary = undefined;
        this.recentTriggerLog = [];
        this.lastPrompt = undefined;
        this.lastActionLog = undefined;
        this.lastRawResponse = undefined;
    }

    /**
     * Applies or reverts the active persona's optional nickname title and BC Wardrobe outfit
     * whenever AI enable state or active persona changes.
     */
    public syncPersonaOverrides(): void {
        const backup = this.settings.personaBackup ?? {
            hasNicknameBackup: false,
            originalNickname: "",
            hasOutfitBackup: false,
            originalClothingBundle: [],
            appliedWardrobeOutfit: "",
        };
        this.settings.personaBackup = backup;

        let backupChanged = false;

        if (!this.settings.enable) {
            this.cancelFollowUp(true);
            this.pendingInputs = [];

            if (backup.hasNicknameBackup) {
                this.applyNicknameSafely(backup.originalNickname);
                backup.hasNicknameBackup = false;
                backup.originalNickname = "";
                backupChanged = true;
            }
            if (backup.hasOutfitBackup) {
                restorePlayerClothingBundle(backup.originalClothingBundle);
                backup.hasOutfitBackup = false;
                backup.originalClothingBundle = [];
                backup.appliedWardrobeOutfit = "";
                backupChanged = true;
            }
            if (backupChanged) StorageManager.saveSettings();
            return;
        }

        const activePersona = this.settings.characters.find(c => c.id === this.settings.activeCharacterId);

        // 1. Persona nickname override (replaces full nickname while active; reverts when off/cleared)
        const title = (activePersona?.nicknameTitle ?? "").trim();
        if (title.length > 0) {
            if (!backup.hasNicknameBackup) {
                backup.originalNickname = Player.Nickname || "";
                backup.hasNicknameBackup = true;
                backupChanged = true;
            }
            const targetNick = title.slice(0, 20).trim();
            if ((Player.Nickname || "") !== targetNick) {
                this.applyNicknameSafely(targetNick);
            }
        } else if (backup.hasNicknameBackup) {
            this.applyNicknameSafely(backup.originalNickname);
            backup.hasNicknameBackup = false;
            backup.originalNickname = "";
            backupChanged = true;
        }

        // 2. Wardrobe outfit (fallback to "" if outfit no longer exists)
        let targetOutfit = (activePersona?.wardrobeOutfit ?? "").trim();
        if (targetOutfit.length > 0) {
            const slots = getNamedPlayerWardrobeSlots();
            const exact = slots.find(s => s.name === targetOutfit) ?? slots.find(s => s.name.toLowerCase() === targetOutfit.toLowerCase());
            if (!exact) {
                // Fallback to "No changes" if the saved outfit was deleted/renamed in BC Wardrobe
                if (activePersona) activePersona.wardrobeOutfit = "";
                targetOutfit = "";
                backupChanged = true;
            } else {
                targetOutfit = exact.name;
            }
        }

        if (targetOutfit.length > 0) {
            if (!backup.hasOutfitBackup) {
                backup.originalClothingBundle = capturePlayerClothingBundle();
                backup.hasOutfitBackup = true;
                backupChanged = true;
            }
            if (backup.appliedWardrobeOutfit !== targetOutfit) {
                const res = loadPlayerWardrobeOutfit(targetOutfit);
                if (res.success) {
                    backup.appliedWardrobeOutfit = res.outfitName ?? targetOutfit;
                    backupChanged = true;
                }
            }
        } else if (backup.hasOutfitBackup) {
            restorePlayerClothingBundle(backup.originalClothingBundle);
            backup.hasOutfitBackup = false;
            backup.originalClothingBundle = [];
            backup.appliedWardrobeOutfit = "";
            backupChanged = true;
        }

        if (backupChanged) {
            StorageManager.saveSettings();
        }
    }

    private applyNicknameSafely(nick: string): void {
        if (typeof CharacterSetNickname !== "function") return;
        if (typeof CharacterCanChangeNickname === "function" && !CharacterCanChangeNickname(Player)) {
            console.warn("AIChar: Cannot change nickname right now (locked in BC).");
            return;
        }
        const status = CharacterSetNickname(Player, nick);
        if (status !== null && nick !== "") {
            console.warn(`AIChar: CharacterSetNickname("${nick}") returned status: ${status}`);
        }
    }

    private formatPromptForDebug(systemPrompt: string, history: OpenRouterChatMessage[], tools: OpenRouterTool[]): string {
        const lines = [`[system]\n${systemPrompt}`];
        if (tools.length > 0) {
            lines.push(`[tools]\n${JSON.stringify(tools, null, 2)}`);
        }
        for (const message of history) {
            const toolInfo = message.tool_calls ? `\n(tool_calls: ${JSON.stringify(message.tool_calls)})` : "";
            lines.push(`[${message.role}]\n${message.content ?? ""}${toolInfo}`);
        }
        return lines.join("\n\n");
    }

    private trimHistory(): void {
        const dropped: OpenRouterChatMessage[] = [];
        if (this.conversationHistory.length > MAX_HISTORY_MESSAGES) {
            dropped.push(...this.conversationHistory.splice(0, this.conversationHistory.length - MAX_HISTORY_MESSAGES));
        }
        // Never leave orphaned `tool` or `assistant(tool_calls)` messages at the start of history.
        while (this.conversationHistory.length > 0 && this.conversationHistory[0].role !== "user") {
            const shifted = this.conversationHistory.shift();
            if (shifted) dropped.push(shifted);
        }

        // Fold dropped dialogue turns into the rolling scene summary asynchronously (non-blocking).
        const droppedTextLines = dropped
            .filter(m => (m.role === "user" || m.role === "assistant") && typeof m.content === "string" && m.content.trim().length > 0)
            .map(m => m.role === "user" ? m.content!.trim() : `${getNameOrNickname(Player)}: ${m.content!.trim()}`);

        if (droppedTextLines.length >= 2) {
            this.updateSceneSummary(droppedTextLines);
        }
    }

    private async updateSceneSummary(droppedLines: string[]): Promise<void> {
        if (this.isSummarizing || !this.settings.apiKey || !this.settings.model) return;
        this.isSummarizing = true;
        try {
            const prompt =
                "Update the brief roleplay scene summary below using the newly archived chat lines. " +
                "Keep ONLY key ongoing facts: established dynamic/titles, active rules/punishments/dares/scores, negotiated limits, promises, and major events. " +
                "Output 2-4 concise bullet points (max ~60 words total), plain text only.";
            const userInput = this.sceneSummary
                ? `Existing summary:\n${this.sceneSummary}\n\nNewly archived lines:\n${droppedLines.join("\n")}`
                : `Newly archived lines:\n${droppedLines.join("\n")}`;

            const res = await requestChatCompletion(
                this.settings.apiKey,
                this.settings.model,
                prompt,
                [{ role: "user", content: userInput }],
                []
            );
            if (res.content && res.content.trim().length > 0) {
                this.sceneSummary = res.content.trim();
                this.logTriggerEvent("Updated rolling scene summary");
            }
        } catch (err) {
            console.warn("AIChar: Scene summary update failed:", err);
        } finally {
            this.isSummarizing = false;
        }
    }

    unload(): void {
        if (this.debounceTimer) {
            clearTimeout(this.debounceTimer);
            this.debounceTimer = undefined;
        }
        this.cancelFollowUp(true);
        if (this.idleTimer) {
            clearInterval(this.idleTimer);
            this.idleTimer = undefined;
        }
        this.pendingInputs = [];
        super.unload();
    }
}
