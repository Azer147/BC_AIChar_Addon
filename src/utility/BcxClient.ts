/**
 * Read/write wrapper around Bondage Club Extended (BCX)'s official ModAPI (`window.bcx.getModApi("AIChar")`).
 * Never reads or mutates `ExtensionSettings.BCX` directly so all BCX permissions, limits, and syncs are respected.
 */

export const MAX_BCX_CHANGES_PER_ROUND = 10;

interface BcxRuleStateGeneric {
    readonly rule: string;
    readonly ruleDefinition?: { name?: string; shortDescription?: string };
    readonly condition?: { active?: boolean; timer?: number | null; timerRemove?: boolean };
    readonly inEffect: boolean;
    readonly isEnforced: boolean;
    readonly isLogged: boolean;
    readonly customData?: Record<string, any>;
}

interface BcxCurseInfo {
    readonly active: boolean;
    readonly group: AssetGroupName;
    readonly asset: Asset | null;
    readonly curseProperty: boolean;
}

interface BcxConditionsCategoryPublicData {
    access_normal: boolean;
    access_limited: boolean;
    access_configure: boolean;
    access_changeLimits: boolean;
    conditions: Record<string, {
        active: boolean;
        favorite: boolean;
        timer: number | null;
        timerRemove: boolean;
        requirements: any;
        addedBy?: number;
        data: {
            enforce?: boolean;
            log?: boolean;
            customData?: Record<string, any>;
            curseProperties?: boolean;
            itemRemove?: boolean;
            Name?: string;
            [key: string]: any;
        } | null;
    }>;
}

interface BcxModApi {
    readonly modName: string;
    getRuleState(rule: string): BcxRuleStateGeneric | null;
    getCurseInfo(group: AssetGroupName): BcxCurseInfo | null;
    getCharacterRole(target: number): string;
    sendQuery(type: string, data: any, target: number | "Player", timeout?: number): Promise<any>;
    on?(event: string, listener: (data: any) => void): () => void;
}

const BCX_ACCESS_LEVEL_NAMES: Record<number, string> = {
    0: "self",
    1: "clubowner",
    2: "owner",
    3: "lover",
    4: "mistress",
    5: "whitelist",
    6: "friend",
    7: "public",
};

interface CachedOtherBcxSummary {
    updatedAt: number;
    myRoleLabel: string;
    rulesEditable: boolean;
    cursesEditable: boolean;
    activeRules: string[];
    activeCurses: string[];
}

const OTHER_BCX_CACHE_TTL_MS = 60_000;
const otherBcxCache = new Map<number, CachedOtherBcxSummary>();
const pendingOtherBcxFetches = new Set<number>();
let subscribedToBcxEvents = false;

interface BcxConsoleGlobal {
    readonly version?: string;
    getCharacterVersion?(target?: number): string | null;
    getModApi?(mod: string): BcxModApi;
}

export const BCX_KNOWN_RULES: { id: string; desc: string }[] = [
    // Speech & Emotes
    { id: "speech_ban_words", desc: "Forbid saying certain words in chat (bannedWords: string[])" },
    { id: "speech_ban_words_in_emotes", desc: "Forbid saying certain words in emotes (bannedWords: string[])" },
    { id: "speech_mandatory_words", desc: "Require at least one mandatory word in chat (mandatoryWords: string[])" },
    { id: "speech_mandatory_words_in_emotes", desc: "Require at least one mandatory word in emotes (mandatoryWords: string[])" },
    { id: "speech_forbid_emotes", desc: "Forbid using emotes" },
    { id: "speech_limit_emotes", desc: "Limit emote usage" },
    { id: "speech_forbid_open_talking", desc: "Forbid talking openly in chat" },
    { id: "speech_limit_open_talking", desc: "Limit open talking in chat" },
    { id: "speech_block_ooc", desc: "Block OOC ((...)) messages" },
    { id: "speech_block_gagged_ooc", desc: "Block OOC messages while gagged" },
    { id: "speech_doll_talk", desc: "Enforce short, simple doll-like speech" },
    { id: "speech_specific_sound", desc: "Allow only specific sounds/words when speaking" },
    { id: "speech_using_honorifics", desc: "Require addressing superiors with honorifics" },
    { id: "speech_greet_order", desc: "Require greeting superiors on entry" },
    { id: "speech_replace_spoken_words", desc: "Replace spoken words" },
    { id: "speech_force_retype", desc: "Force retyping when violating speech rules" },
    { id: "speech_block_antigarble", desc: "Block anti-garble features" },
    { id: "speech_restrict_whisper_send", desc: "Restrict sending whispers" },
    { id: "speech_restrict_whisper_receive", desc: "Restrict receiving whispers" },
    { id: "speech_restrict_beep_send", desc: "Restrict sending beeps" },
    { id: "speech_restrict_beep_receive", desc: "Restrict receiving beeps" },
    { id: "speech_alter_faltering", desc: "Alter speech with faltering/stuttering" },
    { id: "speech_partial_hearing", desc: "Partially restrict hearing" },
    { id: "speech_garble_while_talking", desc: "Garble speech while talking" },
    { id: "greet_room_order", desc: "Greet room members in order" },
    { id: "greet_new_guests", desc: "Greet new guests entering room" },
    { id: "farewell_on_slow_leave", desc: "Say farewell before leaving room" },
    // Restraints, Locks & Actions
    { id: "block_freeing_self", desc: "Forbid freeing/unlocking self" },
    { id: "block_freeing_others", desc: "Forbid freeing/unlocking others" },
    { id: "block_tying_self", desc: "Forbid tying self" },
    { id: "block_tying_others", desc: "Forbid tying others" },
    { id: "block_keyuse_self", desc: "Forbid using keys on self" },
    { id: "block_keyuse_others", desc: "Forbid using keys on others" },
    { id: "block_lockpicking_self", desc: "Forbid lockpicking self" },
    { id: "block_lockpicking_others", desc: "Forbid lockpicking others" },
    { id: "block_lockuse_self", desc: "Forbid using padlocks on self" },
    { id: "block_lockuse_others", desc: "Forbid using padlocks on others" },
    { id: "block_remoteuse_self", desc: "Forbid remote control on self" },
    { id: "block_remoteuse_others", desc: "Forbid remote control on others" },
    { id: "block_wardrobe_access_self", desc: "Forbid changing own wardrobe" },
    { id: "block_wardrobe_access_others", desc: "Forbid changing others' wardrobe" },
    { id: "block_restrict_allowed_poses", desc: "Restrict allowed body poses" },
    { id: "block_activities", desc: "Block BC activities" },
    { id: "block_action", desc: "Block BC actions" },
    { id: "block_antiblind", desc: "Block anti-blind accessibility" },
    { id: "block_leaving_room", desc: "Prevent leaving the current room" },
    { id: "block_entering_rooms", desc: "Restrict entering rooms" },
    { id: "block_creating_rooms", desc: "Forbid creating rooms" },
    { id: "block_blacklisting", desc: "Forbid blacklisting characters" },
    { id: "block_whitelisting", desc: "Forbid whitelisting characters" },
    { id: "block_difficulty_change", desc: "Forbid changing BC difficulty" },
    { id: "block_mainhall_maidrescue", desc: "Forbid mainhall maid rescue" },
    { id: "block_BCX_permissions", desc: "Block editing own BCX permissions" },
    { id: "block_curses_self_by_others", desc: "Block others cursing self" },
    { id: "block_rules_self_by_others", desc: "Block others adding rules to self" },
    { id: "block_room_admin_UI", desc: "Block room admin UI" },
    { id: "block_using_ggts", desc: "Block GGTS" },
    { id: "block_club_slave_work", desc: "Block club slave work" },
    { id: "block_using_unowned_items", desc: "Forbid using unowned items" },
    { id: "block_changing_emoticon", desc: "Forbid changing emoticon" },
    { id: "block_ui_icons_names", desc: "Hide UI icons/names" },
    { id: "block_BCX_access_to_others", desc: "Block BCX access to others" },
    // Sensory, Arousal & Altering
    { id: "alt_restrict_hearing", desc: "Restrict hearing" },
    { id: "alt_restrict_sight", desc: "Restrict sight" },
    { id: "alt_eyes_fullblind", desc: "Make closed eyes fully blind" },
    { id: "alt_field_of_vision", desc: "Alter field of vision" },
    { id: "alt_blindfolds_fullblind", desc: "Make blindfolds fully blind" },
    { id: "alt_always_slow", desc: "Force slow room leaving" },
    { id: "alt_set_leave_slowing", desc: "Slow down leaving room" },
    { id: "alt_control_orgasms", desc: "Control/forbid orgasms" },
    { id: "alt_secret_orgasms", desc: "Hide orgasm progress/state" },
    { id: "alt_room_admin_transfer", desc: "Auto-transfer room admin" },
    { id: "alt_room_admin_limit", desc: "Limit room admin rights" },
    { id: "alt_set_profile_description", desc: "Control profile description" },
    { id: "alt_set_nickname", desc: "Lock/control nickname" },
    { id: "alt_force_suitcase_game", desc: "Force suitcase game" },
    { id: "alt_hearing_whitelist", desc: "Hearing whitelist" },
    { id: "alt_seeing_whitelist", desc: "Seeing whitelist" },
    { id: "alt_restrict_leashability", desc: "Restrict leashability" },
    { id: "alt_hide_friends", desc: "Hide online friends" },
    { id: "alt_forced_summoning", desc: "Allow forced summoning" },
    { id: "alt_allow_changing_appearance", desc: "Allow changing appearance" },
    // Settings & Other
    { id: "setting_forbid_safeword", desc: "Disable BC safeword" },
    { id: "setting_forbid_lockpicking", desc: "Disable lockpicking" },
    { id: "setting_forbid_SP_rooms", desc: "Forbid single-player rooms" },
    { id: "setting_item_permission", desc: "Enforce BC item permission setting" },
    { id: "setting_arousal_meter", desc: "Control arousal meter setting" },
    { id: "setting_block_vibe_modes", desc: "Block vibrator mode changes" },
    { id: "setting_arousal_stutter", desc: "Arousal speech stutter" },
    { id: "setting_show_afk", desc: "Show AFK indicator" },
    { id: "other_forbid_afk", desc: "Forbid going AFK" },
    { id: "other_track_time", desc: "Track time spent" },
    { id: "other_constant_reminder", desc: "Show constant reminder" },
    { id: "other_log_money", desc: "Log money changes" },
    { id: "other_track_BCX_activation", desc: "Track BCX activation" },
    { id: "rc_club_owner", desc: "Club owner relationship condition" },
    { id: "rc_lover_new", desc: "Lover relationship condition" },
    { id: "rc_lover_leave", desc: "Lover leave condition" },
    { id: "rc_sub_new", desc: "Sub relationship condition" },
    { id: "rc_sub_leave", desc: "Sub leave condition" },
];

let cachedModApi: BcxModApi | undefined;

function getBcxGlobal(): BcxConsoleGlobal | undefined {
    const g = typeof globalThis !== "undefined" ? (globalThis as any) : undefined;
    const w = typeof window !== "undefined" ? (window as any) : undefined;
    return (w?.bcx ?? w?.unsafeWindow?.bcx ?? g?.bcx) as BcxConsoleGlobal | undefined;
}

export function isBcxLoaded(): boolean {
    const bcx = getBcxGlobal();
    return !!bcx && typeof bcx.getModApi === "function";
}

export function getBcxModApi(): BcxModApi | undefined {
    if (!isBcxLoaded()) {
        cachedModApi = undefined;
        subscribedToBcxEvents = false;
        return undefined;
    }
    if (cachedModApi) return cachedModApi;
    const bcx = getBcxGlobal();
    if (!bcx || typeof bcx.getModApi !== "function") return undefined;
    try {
        cachedModApi = bcx.getModApi("AIChar");
        if (!subscribedToBcxEvents && typeof cachedModApi.on === "function") {
            subscribedToBcxEvents = true;
            cachedModApi.on("somethingChanged", (ev: any) => {
                if (typeof ev?.sender === "number") {
                    otherBcxCache.delete(ev.sender);
                }
            });
        }
        return cachedModApi;
    } catch (err) {
        console.warn("AIChar: Failed to acquire BCX ModAPI:", err);
        return undefined;
    }
}

export function hasBcxOnTarget(target: Character): boolean {
    if (!isBcxLoaded()) return false;
    if (target.IsPlayer()) return true;
    const bcx = getBcxGlobal();
    if (!bcx || typeof bcx.getCharacterVersion !== "function" || target.MemberNumber === undefined) return false;
    return bcx.getCharacterVersion(target.MemberNumber) !== null;
}

function getBcxTargetArg(target: Character): number | "Player" {
    return target.IsPlayer() ? "Player" : target.MemberNumber!;
}

/**
 * Synchronous BCX cursed slots for `Player` via ModAPI (used by `isCharacterNakedAdv` and room state).
 */
export function getPlayerBcxCursedSlots(): AssetGroupName[] {
    const api = getBcxModApi();
    if (!api || typeof AssetGroup === "undefined") return [];
    const cursed: AssetGroupName[] = [];
    for (const group of AssetGroup) {
        if (!group?.Name) continue;
        try {
            const info = api.getCurseInfo(group.Name as AssetGroupName);
            if (info?.active) {
                cursed.push(group.Name as AssetGroupName);
            }
        } catch {
            // Ignore unsupported groups
        }
    }
    return cursed;
}

/**
 * Synchronous BCX active rule IDs for `Player` via ModAPI.
 */
export function getPlayerBcxActiveRuleIds(): string[] {
    const api = getBcxModApi();
    if (!api) return [];
    const active: string[] = [];
    for (const r of BCX_KNOWN_RULES) {
        try {
            const state = api.getRuleState(r.id);
            if (state?.inEffect) {
                active.push(r.id);
            }
        } catch {
            // Ignore unknown rules in older BCX versions
        }
    }
    return active;
}

/**
 * Compact synchronous BCX summary for `Player` to include in `[CURRENT ROOM STATE]`.
 */
export function getPlayerBcxRoomSummary(): string[] {
    const api = getBcxModApi();
    if (!api) return [];

    const lines: string[] = [];

    if (typeof AssetGroup !== "undefined") {
        const cursedEntries: string[] = [];
        for (const group of AssetGroup) {
            if (!group?.Name) continue;
            try {
                const info = api.getCurseInfo(group.Name as AssetGroupName);
                if (info?.active) {
                    const assetLabel = info.asset ? (info.asset.Description || info.asset.Name) : "cursed empty";
                    cursedEntries.push(`${group.Name} (${assetLabel})`);
                }
            } catch {
                // Ignore unsupported groups
            }
        }
        if (cursedEntries.length > 0) {
            lines.push(`BCX Active Curses: ${cursedEntries.join(", ")}`);
        }
    }

    const activeRules: string[] = [];
    for (const r of BCX_KNOWN_RULES) {
        try {
            const state = api.getRuleState(r.id);
            if (!state?.inEffect) continue;
            const flags: string[] = [];
            if (state.isEnforced) flags.push("Enforced");
            else if (state.isLogged) flags.push("Logged");
            if (state.customData) {
                if (Array.isArray(state.customData.bannedWords) && state.customData.bannedWords.length > 0) {
                    flags.push(`banned=${state.customData.bannedWords.join(",")}`);
                }
                if (Array.isArray(state.customData.mandatoryWords) && state.customData.mandatoryWords.length > 0) {
                    flags.push(`mandatory=${state.customData.mandatoryWords.join(",")}`);
                }
            }
            activeRules.push(flags.length > 0 ? `${r.id} [${flags.join("; ")}]` : r.id);
        } catch {
            // Ignore unknown rules
        }
    }
    if (activeRules.length > 0) {
        lines.push(`BCX Active Rules: ${activeRules.join(", ")}`);
    }

    return lines;
}

function summarizeRemoteRules(rulesData: BcxConditionsCategoryPublicData): string[] {
    const active: string[] = [];
    for (const [id, c] of Object.entries(rulesData.conditions || {})) {
        if (!c?.active) continue;
        if (typeof c.timer === "number" && c.timer <= Date.now()) continue;
        const flags: string[] = [];
        if (c.data?.enforce) flags.push("Enforced");
        else if (c.data?.log) flags.push("Logged");
        if (c.data?.customData) {
            if (Array.isArray(c.data.customData.bannedWords) && c.data.customData.bannedWords.length > 0) {
                flags.push(`banned=${c.data.customData.bannedWords.join(",")}`);
            }
            if (Array.isArray(c.data.customData.mandatoryWords) && c.data.customData.mandatoryWords.length > 0) {
                flags.push(`mandatory=${c.data.customData.mandatoryWords.join(",")}`);
            }
        }
        active.push(flags.length > 0 ? `${id} [${flags.join("; ")}]` : id);
    }
    return active;
}

function summarizeRemoteCurses(cursesData: BcxConditionsCategoryPublicData): string[] {
    const active: string[] = [];
    for (const [group, c] of Object.entries(cursesData.conditions || {})) {
        if (!c?.active) continue;
        if (typeof c.timer === "number" && c.timer <= Date.now()) continue;
        const label = c.data?.Name ? c.data.Name : "cursed empty";
        active.push(`${group} (${label})`);
    }
    return active;
}

/**
 * Refreshes cached BCX permissions, active rules, and active curses for other characters in the room
 * so `[CURRENT ROOM STATE]` can show accurate BCX editability and active state on Turn 1.
 */
export async function refreshRoomBcxCache(targets: Character[], timeoutMs: number = 2500): Promise<void> {
    const api = getBcxModApi();
    if (!api) return;
    const now = Date.now();

    const toFetch = targets.filter(C => {
        if (C.IsPlayer() || C.MemberNumber === undefined || !hasBcxOnTarget(C)) return false;
        if (pendingOtherBcxFetches.has(C.MemberNumber)) return false;
        const cached = otherBcxCache.get(C.MemberNumber);
        return !cached || (now - cached.updatedAt) > OTHER_BCX_CACHE_TTL_MS;
    });

    if (toFetch.length === 0) return;

    await Promise.allSettled(toFetch.map(async C => {
        const memNum = C.MemberNumber!;
        pendingOtherBcxFetches.add(memNum);
        try {
            const [roleRes, rulesRes, cursesRes] = await Promise.allSettled([
                api.sendQuery("myAccessLevel", undefined, memNum, timeoutMs),
                api.sendQuery("conditionsGet", "rules", memNum, timeoutMs),
                api.sendQuery("conditionsGet", "curses", memNum, timeoutMs),
            ]);

            const roleNum = roleRes.status === "fulfilled" && typeof roleRes.value === "number" ? roleRes.value : undefined;
            const myRoleLabel = roleNum !== undefined ? (BCX_ACCESS_LEVEL_NAMES[roleNum] ?? String(roleNum)) : "unknown";

            const rulesData = rulesRes.status === "fulfilled" ? (rulesRes.value as BcxConditionsCategoryPublicData) : undefined;
            const cursesData = cursesRes.status === "fulfilled" ? (cursesRes.value as BcxConditionsCategoryPublicData) : undefined;

            otherBcxCache.set(memNum, {
                updatedAt: Date.now(),
                myRoleLabel,
                rulesEditable: !!rulesData?.access_normal,
                cursesEditable: !!cursesData?.access_normal,
                activeRules: rulesData ? summarizeRemoteRules(rulesData) : [],
                activeCurses: cursesData ? summarizeRemoteCurses(cursesData) : [],
            });
        } finally {
            pendingOtherBcxFetches.delete(memNum);
        }
    }));
}

/**
 * Synchronous BCX room-state lines for ANY character `C` (Player or OtherCharacter).
 */
export function getCharacterBcxRoomSummary(C: Character, bcxControlEnabled: boolean): string[] {
    if (!isBcxLoaded()) return [];

    if (C.IsPlayer()) {
        const details = getPlayerBcxRoomSummary();
        if (details.length > 0) {
            return bcxControlEnabled ? ["BCX: Loaded", ...details] : details;
        }
        return bcxControlEnabled ? ["BCX: Loaded (no active BCX rules or curses)"] : [];
    }

    if (!bcxControlEnabled) {
        return [];
    }

    if (!hasBcxOnTarget(C)) {
        return ["BCX: Not installed"];
    }

    const memNum = C.MemberNumber;
    const cached = memNum !== undefined ? otherBcxCache.get(memNum) : undefined;
    if (!cached) {
        // Trigger background warm-up for future previews when BCX control is enabled
        void refreshRoomBcxCache([C]);
        return ["BCX: Installed (call bcx_inspect to check permissions and rules)"];
    }

    const lines: string[] = [
        `BCX: Installed (Your BCX role: ${cached.myRoleLabel}; Rules editable: ${cached.rulesEditable ? "yes" : "no"}; Curses editable: ${cached.cursesEditable ? "yes" : "no"})`,
    ];
    if (cached.activeCurses.length > 0) {
        lines.push(`BCX Active Curses: ${cached.activeCurses.join(", ")}`);
    }
    if (cached.activeRules.length > 0) {
        lines.push(`BCX Active Rules: ${cached.activeRules.join(", ")}`);
    }
    return lines;
}

function resolveBcxRuleId(input: string): { ruleId?: string; candidates?: string[] } {
    const clean = input.trim().toLowerCase();
    if (!clean) return {};
    const exact = BCX_KNOWN_RULES.find(r => r.id.toLowerCase() === clean);
    if (exact) return { ruleId: exact.id };
    const normalized = clean.replace(/[\s-]+/g, "_");
    const normExact = BCX_KNOWN_RULES.find(r => r.id.toLowerCase() === normalized);
    if (normExact) return { ruleId: normExact.id };

    const idMatches = BCX_KNOWN_RULES.filter(r => r.id.toLowerCase().includes(normalized));
    if (idMatches.length === 1) {
        return { ruleId: idMatches[0].id };
    }
    if (idMatches.length > 1) {
        return { candidates: idMatches.slice(0, 6).map(r => r.id) };
    }

    const descMatches = BCX_KNOWN_RULES.filter(r => r.desc.toLowerCase().includes(clean));
    if (descMatches.length > 0) {
        return { candidates: descMatches.slice(0, 6).map(r => r.id) };
    }
    return {};
}

export async function inspectBcxTarget(
    target: Character,
    category: "all" | "rules" | "curses" | "available_rules",
    filter?: string
): Promise<{ success: boolean; summary: string }> {
    const api = getBcxModApi();
    if (!api) {
        return { success: false, summary: "BCX is not loaded in this browser." };
    }

    if (category === "available_rules") {
        const q = (filter || "").trim().toLowerCase();
        const matches = q
            ? BCX_KNOWN_RULES.filter(r => r.id.toLowerCase().includes(q) || r.desc.toLowerCase().includes(q))
            : BCX_KNOWN_RULES;
        const shown = matches.slice(0, 40).map(r => `- ${r.id}: ${r.desc}`);
        const extra = matches.length > 40 ? `\n(...and ${matches.length - 40} more; pass a \`filter\` keyword to narrow)` : "";
        return {
            success: true,
            summary: `Available BCX rule IDs${q ? ` matching "${filter}"` : ""}:\n${shown.join("\n")}${extra}`,
        };
    }

    if (!hasBcxOnTarget(target)) {
        return { success: false, summary: `${target.Name} does not appear to have BCX loaded in this room.` };
    }

    const bcxTarget = getBcxTargetArg(target);
    const parts: string[] = [];

    if (!target.IsPlayer() && target.MemberNumber !== undefined) {
        try {
            const roleLevel = await api.sendQuery("myAccessLevel", undefined, bcxTarget, 4000);
            const roleLabel = typeof roleLevel === "number" ? (BCX_ACCESS_LEVEL_NAMES[roleLevel] ?? String(roleLevel)) : String(roleLevel);
            parts.push(`Your BCX role on ${target.Name}: ${roleLabel}`);
        } catch {
            // Ignore
        }
    }

    if (category === "all" || category === "rules") {
        try {
            const rulesData = await api.sendQuery("conditionsGet", "rules", bcxTarget) as BcxConditionsCategoryPublicData;
            const entries = Object.entries(rulesData.conditions || {});
            const q = (filter || "").trim().toLowerCase();
            const filtered = q
                ? entries.filter(([id]) => id.toLowerCase().includes(q))
                : entries;
            if (filtered.length === 0) {
                parts.push(`BCX Rules (editable=${rulesData.access_normal}): none configured.`);
            } else {
                const lines = filtered.map(([id, c]) => {
                    const flags: string[] = [c.active ? "ACTIVE" : "inactive"];
                    if (c.data?.enforce) flags.push("enforced");
                    if (c.data?.log) flags.push("logged");
                    if (c.timer) flags.push(`${Math.max(1, Math.ceil((c.timer - Date.now()) / 60000))}m left`);
                    if (c.data?.customData && Object.keys(c.data.customData).length > 0) {
                        flags.push(`customData=${JSON.stringify(c.data.customData)}`);
                    }
                    return `- ${id} [${flags.join(", ")}]`;
                });
                parts.push(`BCX Rules (access=${rulesData.access_normal}, configure=${rulesData.access_configure}):\n${lines.join("\n")}`);
            }
        } catch (err: any) {
            parts.push(`Failed to query BCX rules: ${err?.message || "no permission or timeout"}`);
        }
    }

    if (category === "all" || category === "curses") {
        try {
            const cursesData = await api.sendQuery("conditionsGet", "curses", bcxTarget) as BcxConditionsCategoryPublicData;
            const entries = Object.entries(cursesData.conditions || {});
            if (entries.length === 0) {
                parts.push(`BCX Curses (editable=${cursesData.access_normal}): none configured.`);
            } else {
                const lines = entries.map(([group, c]) => {
                    const flags: string[] = [c.active ? "ACTIVE" : "inactive"];
                    if (c.data?.Name) flags.push(`item=${c.data.Name}`);
                    else flags.push("empty-slot");
                    if (c.data?.curseProperties) flags.push("curseProperties=true");
                    if (c.timer) flags.push(`${Math.max(1, Math.ceil((c.timer - Date.now()) / 60000))}m left`);
                    return `- ${group} [${flags.join(", ")}]`;
                });
                parts.push(`BCX Curses (access=${cursesData.access_normal}):\n${lines.join("\n")}`);
            }
        } catch (err: any) {
            parts.push(`Failed to query BCX curses: ${err?.message || "no permission or timeout"}`);
        }
    }

    return { success: true, summary: parts.join("\n\n") };
}

export interface BcxRuleChangeInput {
    rule: string;
    enforce?: boolean;
    log?: boolean;
    timer_minutes?: number;
    words?: string[];
    custom_data?: Record<string, any>;
}

export async function applyBcxRuleChanges(
    target: Character,
    action: "enable" | "disable" | "remove",
    rules: BcxRuleChangeInput[],
    budgetRemaining: number
): Promise<{ applied: string[]; failed: string[]; changesUsed: number; truncated: boolean }> {
    const api = getBcxModApi();
    if (!api) {
        return { applied: [], failed: ["BCX is not loaded."], changesUsed: 0, truncated: false };
    }
    if (!hasBcxOnTarget(target)) {
        return { applied: [], failed: [`${target.Name} does not have BCX loaded.`], changesUsed: 0, truncated: false };
    }
    if (budgetRemaining <= 0) {
        return {
            applied: [],
            failed: [`Per-round limit of ${MAX_BCX_CHANGES_PER_ROUND} BCX rule/item changes reached.`],
            changesUsed: 0,
            truncated: true,
        };
    }

    const bcxTarget = getBcxTargetArg(target);
    const truncated = rules.length > budgetRemaining;
    const slice = rules.slice(0, budgetRemaining);

    let rulesCategoryData: BcxConditionsCategoryPublicData | undefined;
    try {
        rulesCategoryData = await api.sendQuery("conditionsGet", "rules", bcxTarget);
    } catch (err: any) {
        return {
            applied: [],
            failed: [`Cannot access BCX rules on ${target.Name}: ${err?.message || "permission denied or timeout"}`],
            changesUsed: 0,
            truncated,
        };
    }

    const applied: string[] = [];
    const failed: string[] = [];
    let changesUsed = 0;

    for (const req of slice) {
        const resolved = resolveBcxRuleId(req.rule);
        const ruleId = resolved.ruleId;
        if (!ruleId) {
            if (resolved.candidates && resolved.candidates.length > 0) {
                failed.push(`Ambiguous BCX rule "${req.rule}". Specify exact ID: ${resolved.candidates.join(", ")}.`);
            } else {
                failed.push(`Unknown BCX rule "${req.rule}" (use bcx_inspect category='available_rules' to see valid IDs).`);
            }
            continue;
        }

        if (action === "remove") {
            try {
                const ok = await api.sendQuery("ruleDelete", ruleId, bcxTarget);
                if (ok) {
                    applied.push(`removed ${ruleId}`);
                    changesUsed++;
                } else {
                    failed.push(`BCX denied removing rule ${ruleId} (check BCX permissions).`);
                }
            } catch (err: any) {
                failed.push(`Failed removing ${ruleId}: ${err?.message || "error"}`);
            }
            continue;
        }

        // enable or disable
        try {
            let existing = rulesCategoryData?.conditions?.[ruleId];
            if (!existing) {
                if (action === "disable") {
                    failed.push(`Rule ${ruleId} is not configured on ${target.Name}.`);
                    continue;
                }
                const created = await api.sendQuery("ruleCreate", ruleId, bcxTarget);
                if (!created) {
                    failed.push(`BCX denied creating rule ${ruleId} (check BCX permissions/limits).`);
                    continue;
                }
                rulesCategoryData = await api.sendQuery("conditionsGet", "rules", bcxTarget);
                existing = rulesCategoryData?.conditions?.[ruleId];
            }

            if (!existing) {
                failed.push(`Rule ${ruleId} could not be loaded after creation.`);
                continue;
            }

            const nextData = JSON.parse(JSON.stringify(existing)) as BcxConditionsCategoryPublicData["conditions"][string];
            nextData.active = action === "enable";

            if (typeof req.timer_minutes === "number" && req.timer_minutes > 0) {
                nextData.timer = Date.now() + Math.min(1440, Math.max(1, req.timer_minutes)) * 60_000;
            }
            if (nextData.data) {
                if (typeof req.enforce === "boolean" && "enforce" in nextData.data) {
                    nextData.data.enforce = req.enforce;
                }
                if (typeof req.log === "boolean" && "log" in nextData.data) {
                    nextData.data.log = req.log;
                }

                if (nextData.data.customData) {
                    if (Array.isArray(req.words)) {
                        const cleanWords = req.words
                            .map(w => String(w).replace(/[^\p{L} *]/gu, "").replace(/\s+/g, " ").trim())
                            .filter(Boolean);
                        if (req.words.length > 0 && cleanWords.length === 0) {
                            failed.push(`Invalid words for ${ruleId}: BCX allows only letters, spaces, and '*' (no digits or punctuation).`);
                            continue;
                        }
                        if ("bannedWords" in nextData.data.customData) {
                            nextData.data.customData.bannedWords = cleanWords;
                        } else if ("mandatoryWords" in nextData.data.customData) {
                            nextData.data.customData.mandatoryWords = cleanWords;
                        }
                    }
                    if (req.custom_data && typeof req.custom_data === "object") {
                        for (const [k, v] of Object.entries(req.custom_data)) {
                            if (k in nextData.data.customData) {
                                nextData.data.customData[k] = v;
                            }
                        }
                    }
                }
            }

            const ok = await api.sendQuery("conditionUpdate", {
                category: "rules",
                condition: ruleId,
                data: nextData,
            }, bcxTarget);

            if (ok) {
                applied.push(`${action === "enable" ? "enabled" : "disabled"} ${ruleId}`);
                changesUsed++;
            } else {
                failed.push(`BCX denied updating rule ${ruleId} (check BCX permissions/limits).`);
            }
        } catch (err: any) {
            failed.push(`Failed updating ${ruleId}: ${err?.message || "error"}`);
        }
    }

    if (!target.IsPlayer() && target.MemberNumber !== undefined && changesUsed > 0) {
        otherBcxCache.delete(target.MemberNumber);
    }
    return { applied, failed, changesUsed, truncated };
}

export async function applyBcxCurseChanges(
    target: Character,
    action: "curse" | "lift" | "lift_all" | "curse_batch",
    options: {
        slots?: string[];
        curseProperties?: boolean;
        batchMode?: "items" | "clothes" | "body";
        includingEmpty?: boolean;
    },
    budgetRemaining: number
): Promise<{ applied: string[]; failed: string[]; changesUsed: number; truncated: boolean }> {
    const api = getBcxModApi();
    if (!api) {
        return { applied: [], failed: ["BCX is not loaded."], changesUsed: 0, truncated: false };
    }
    if (!hasBcxOnTarget(target)) {
        return { applied: [], failed: [`${target.Name} does not have BCX loaded.`], changesUsed: 0, truncated: false };
    }
    if (budgetRemaining <= 0) {
        return {
            applied: [],
            failed: [`Per-round limit of ${MAX_BCX_CHANGES_PER_ROUND} BCX rule/item changes reached.`],
            changesUsed: 0,
            truncated: true,
        };
    }

    const bcxTarget = getBcxTargetArg(target);
    const applied: string[] = [];
    const failed: string[] = [];

    if (action === "lift_all") {
        let cursedSlots: string[] = [];
        try {
            const cursesData = await api.sendQuery("conditionsGet", "curses", bcxTarget) as BcxConditionsCategoryPublicData;
            cursedSlots = Object.keys(cursesData.conditions || {});
        } catch (err: any) {
            return { applied, failed: [`Cannot access BCX curses on ${target.Name}: ${err?.message || "permission denied or timeout"}`], changesUsed: 0, truncated: false };
        }
        if (cursedSlots.length === 0) {
            return { applied, failed: ["No BCX curses are currently configured."], changesUsed: 0, truncated: false };
        }
        if (cursedSlots.length <= budgetRemaining) {
            try {
                const ok = await api.sendQuery("curseLiftAll", undefined, bcxTarget);
                if (ok) {
                    if (!target.IsPlayer() && target.MemberNumber !== undefined) {
                        otherBcxCache.delete(target.MemberNumber);
                    }
                    applied.push(`lifted all ${cursedSlots.length} BCX curse(s)`);
                    return { applied, failed, changesUsed: cursedSlots.length, truncated: false };
                }
            } catch {
                // Fall back to per-slot lifting up to budgetRemaining
            }
        }
        const liftTruncated = cursedSlots.length > budgetRemaining;
        const liftSlice = cursedSlots.slice(0, budgetRemaining);
        let liftedCount = 0;
        for (const slot of liftSlice) {
            try {
                const ok = await api.sendQuery("curseLift", slot, bcxTarget);
                if (ok) {
                    applied.push(`lifted curse on ${slot}`);
                    liftedCount++;
                } else {
                    failed.push(`BCX denied lifting curse on ${slot}.`);
                }
            } catch (err: any) {
                failed.push(`Failed lifting curse on ${slot}: ${err?.message || "error"}`);
            }
        }
        if (!target.IsPlayer() && target.MemberNumber !== undefined && liftedCount > 0) {
            otherBcxCache.delete(target.MemberNumber);
        }
        return { applied, failed, changesUsed: liftedCount, truncated: liftTruncated };
    }

    if (action === "curse_batch") {
        const mode = options.batchMode || "items";
        const includingEmpty = options.includingEmpty === true;
        let alreadyCursed = new Set<string>();
        try {
            const cursesData = await api.sendQuery("conditionsGet", "curses", bcxTarget) as BcxConditionsCategoryPublicData;
            alreadyCursed = new Set(Object.keys(cursesData.conditions || {}));
        } catch (err: any) {
            return { applied, failed: [`Cannot access BCX curses on ${target.Name}: ${err?.message || "permission denied or timeout"}`], changesUsed: 0, truncated: false };
        }

        const allGroups = typeof AssetGroup !== "undefined" ? AssetGroup : [];
        const candidateSlots = allGroups
            .filter(g => {
                if (!g?.Name || alreadyCursed.has(g.Name)) return false;
                const hasItem = typeof InventoryGet === "function" ? !!InventoryGet(target, g.Name as AssetGroupName) : false;
                if (mode === "items") return g.Category === "Item" && (includingEmpty || hasItem);
                if (mode === "clothes") return g.Category === "Appearance" && !!g.Clothing && (includingEmpty || hasItem);
                return g.Category === "Appearance" && !g.Clothing && !!g.AllowCustomize && (includingEmpty || hasItem);
            })
            .map(g => g.Name);

        if (candidateSlots.length === 0) {
            return { applied, failed: [`No uncursed ${mode} slots to curse.`], changesUsed: 0, truncated: false };
        }
        if (candidateSlots.length <= budgetRemaining) {
            try {
                const ok = await api.sendQuery("curseBatch", { mode, includingEmpty }, bcxTarget);
                if (ok) {
                    if (!target.IsPlayer() && target.MemberNumber !== undefined) {
                        otherBcxCache.delete(target.MemberNumber);
                    }
                    applied.push(`batch-cursed ${candidateSlots.length} ${mode} slot(s)${includingEmpty ? " (including empty slots)" : ""}`);
                    return { applied, failed, changesUsed: candidateSlots.length, truncated: false };
                }
                return { applied, failed: [`BCX denied batch curse (${mode}).`], changesUsed: 0, truncated: false };
            } catch (err: any) {
                return { applied, failed: [`Failed batch curse: ${err?.message || "error"}`], changesUsed: 0, truncated: false };
            }
        }

        const batchSlice = candidateSlots.slice(0, budgetRemaining);
        let cursedCount = 0;
        for (const slot of batchSlice) {
            try {
                const ok = await api.sendQuery("curseItem", {
                    Group: slot,
                    curseProperties: options.curseProperties ?? null,
                }, bcxTarget);
                if (ok) {
                    applied.push(`cursed ${slot}`);
                    cursedCount++;
                } else {
                    failed.push(`BCX denied cursing ${slot}.`);
                }
            } catch (err: any) {
                failed.push(`Failed cursing ${slot}: ${err?.message || "error"}`);
            }
        }
        if (!target.IsPlayer() && target.MemberNumber !== undefined && cursedCount > 0) {
            otherBcxCache.delete(target.MemberNumber);
        }
        return { applied, failed, changesUsed: cursedCount, truncated: true };
    }

    const slots = (options.slots || []).map(s => s.trim()).filter(Boolean);
    if (slots.length === 0) {
        return { applied, failed: ["No slot names provided (e.g. 'ItemArms', 'ItemMouth')."], changesUsed: 0, truncated: false };
    }

    const truncated = slots.length > budgetRemaining;
    const slice = slots.slice(0, budgetRemaining);
    let changesUsed = 0;

    for (const slot of slice) {
        try {
            if (action === "curse") {
                const ok = await api.sendQuery("curseItem", {
                    Group: slot,
                    curseProperties: options.curseProperties ?? null,
                }, bcxTarget);
                if (ok) {
                    applied.push(`cursed ${slot}`);
                    changesUsed++;
                } else {
                    failed.push(`BCX denied cursing ${slot} (invalid slot or missing BCX permission).`);
                }
            } else {
                const ok = await api.sendQuery("curseLift", slot, bcxTarget);
                if (ok) {
                    applied.push(`lifted curse on ${slot}`);
                    changesUsed++;
                } else {
                    failed.push(`BCX denied lifting curse on ${slot}.`);
                }
            }
        } catch (err: any) {
            failed.push(`Failed ${action} on ${slot}: ${err?.message || "error"}`);
        }
    }

    if (!target.IsPlayer() && target.MemberNumber !== undefined && changesUsed > 0) {
        otherBcxCache.delete(target.MemberNumber);
    }
    return { applied, failed, changesUsed, truncated };
}
