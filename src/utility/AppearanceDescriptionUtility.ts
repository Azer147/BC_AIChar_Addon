/**
 * Builds a compact, token-conscious text summary of what a character is currently wearing,
 * their physical capabilities (speech/gag level, arm binding, mobility, vision), and restraint status,
 * to feed the AI so it doesn't contradict the room's actual state and roleplays mechanics accurately.
 */
import { AiCharacterSettings } from "@/models/AiCharacterSettings";
import { getExtendedItemDisplaySummary, ITEM_CATEGORIES, ItemCategoryName, isShockItem, isVibratorItem } from "@/utility/ItemUtility";
import { getNameOrNickname, isBodyPart, isItem, isCharacterNakedAdv } from "@/utility/utility";
import { getCharacterBcxRoomSummary, isBcxLoaded } from "@/utility/BcxClient";

// Structural clothing groups that matter for physical description.
const AWARE_CLOTHING_GROUPS: AssetGroupName[] = ["Cloth", "ClothLower", "Bra", "Panties", "Shoes"];

const PRONOUN_LABELS: Record<CharacterPronouns, string> = {
    SheHer: "she/her",
    HeHim: "he/him",
    TheyThem: "they/them",
    ItIt: "it/it",
};

const FRIENDLY_SLOT_NAMES: Partial<Record<AssetGroupName, string>> = {
    ItemMouth: "Mouth",
    ItemMouth2: "Mouth (Layer 2)",
    ItemMouth3: "Mouth (Layer 3)",
    ItemArms: "Arms",
    ItemHands: "Hands",
    ItemHandheld: "Handheld",
    ItemLegs: "Legs",
    ItemFeet: "Feet",
    ItemBoots: "Boots",
    ItemNeck: "Neck",
    ItemNeckRestraints: "Neck Restraints",
    ItemNeckAccessories: "Neck Accessories",
    ItemHead: "Head/Eyes",
    ItemHood: "Hood",
    ItemEars: "Ears",
    ItemNose: "Nose",
    ItemPelvis: "Pelvis/Chastity",
    ItemTorso: "Torso",
    ItemTorso2: "Harness/Torso 2",
    ItemBreast: "Breasts",
    ItemVulva: "Vulva",
    ItemVulvaPiercings: "Piercings",
    ItemButt: "Butt",
    Cloth: "Outfit",
    ClothLower: "Bottom",
    Bra: "Bra",
    Panties: "Panties",
    Shoes: "Shoes",
};

function describeHairColor(C: Character): string | undefined {
    const hairItem = C.Appearance.find(A => A.Asset?.Group.Name === "HairFront")
        ?? C.Appearance.find(A => A.Asset?.Group.Name === "HairBack");
    if (!hairItem || !hairItem.Color) return undefined;

    const color = Array.isArray(hairItem.Color) ? hairItem.Color[0] : hairItem.Color;
    if (!color || typeof color !== "string" || color === "Default") return undefined;
    return color;
}

/**
 * Summarizes the character's detailed posture from pose mapping, full body poses,
 * and specific stance states.
 */
export function getDetailedPoseDescriptions(C: Character): string[] {
    const poses: string[] = [];

    // Full-body / ground poses take precedence
    const fullPose = C.PoseMapping?.BodyFull;
    const poseArray = Array.isArray(C.Pose) ? C.Pose : [];

    if (fullPose === "Hogtied" || poseArray.includes("Hogtied") || poseArray.includes("Hogtie" as any)) {
        poses.push("Hogtied (wrists and ankles bound together behind back on the floor)");
    } else if (fullPose === "AllFours" || poseArray.includes("AllFours")) {
        poses.push("On all fours (hands and knees on the ground)");
    } else {
        // Lower body posture
        const lowerPose = C.PoseMapping?.BodyLower;
        if (lowerPose === "KneelingSpread" || poseArray.includes("KneelingSpread")) {
            poses.push("Kneeling (knees spread wide)");
        } else if (lowerPose === "Kneel" || poseArray.includes("Kneel") || (typeof C.IsKneeling === "function" && C.IsKneeling())) {
            poses.push("Kneeling on the ground");
        } else if (lowerPose === "LegsOpen" || lowerPose === "Spread" || poseArray.includes("LegsOpen") || poseArray.includes("Spread")) {
            poses.push("Standing with legs spread wide");
        } else if (lowerPose === "LegsClosed" || poseArray.includes("LegsClosed")) {
            poses.push("Standing with legs pressed tightly together");
        } else if (typeof C.IsStanding === "function" && C.IsStanding()) {
            poses.push("Standing upright");
        }
    }

    // Upper body posture
    const upperPose = C.PoseMapping?.BodyUpper;
    if (upperPose === "BackBoxTie" || poseArray.includes("BackBoxTie")) {
        poses.push("Arms tied in a box tie behind back");
    } else if (upperPose === "BackCuffs" || poseArray.includes("BackCuffs")) {
        poses.push("Hands cuffed behind back");
    } else if (upperPose === "BackElbowTouch" || poseArray.includes("BackElbowTouch")) {
        poses.push("Elbows bound touching behind back");
    } else if (upperPose === "OverTheHead" || poseArray.includes("OverTheHead")) {
        poses.push("Arms raised overhead");
    } else if (upperPose === "Yoked" || poseArray.includes("Yoked")) {
        poses.push("Arms outstretched horizontally (yoked)");
    }

    // Hands posture
    const handsPose = C.PoseMapping?.BodyHands;
    if (handsPose === "TapedHands" || poseArray.includes("TapedHands")) {
        poses.push("Hands taped together");
    }

    return poses;
}

/**
 * Summarizes the character's current arousal progress and orgasm counts if active.
 */
export function getArousalDescription(C: Character): string | undefined {
    const arousal = C.ArousalSettings;
    if (!arousal || arousal.Active === "Inactive") return undefined;

    const parts: string[] = [];

    if (arousal.OrgasmStage === 1) {
        parts.push("Climaxing / peak arousal in progress");
    } else if (arousal.OrgasmStage === 2) {
        parts.push("Recovering post-climax");
    } else if (typeof arousal.Progress === "number") {
        if (arousal.Progress >= 90) {
            parts.push(`Arousal: ${arousal.Progress}% (Edged / on the brink of climax)`);
        } else if (arousal.Progress >= 65) {
            parts.push(`Arousal: ${arousal.Progress}% (High)`);
        } else if (arousal.Progress >= 35) {
            parts.push(`Arousal: ${arousal.Progress}% (Moderate)`);
        } else if (arousal.Progress >= 15) {
            parts.push(`Arousal: ${arousal.Progress}% (Mild)`);
        } else {
            parts.push(`Arousal: ${arousal.Progress}% (Calm)`);
        }
    }

    if (typeof arousal.OrgasmCount === "number" && arousal.OrgasmCount > 0) {
        parts.push(`Orgasm count: ${arousal.OrgasmCount}`);
    }

    return parts.length > 0 ? parts.join(", ") : undefined;
}

/**
 * Extracts active vibration intensity or mode from an item's properties.
 */
export function describeItemVibratorState(item: Item): string | undefined {
    const prop = item.Property || {};

    const intensityLabels: Record<number, string> = {
        0: "Low",
        1: "Medium",
        2: "High",
        3: "Maximum",
    };

    if (typeof prop.Intensity === "number") {
        if (prop.Intensity >= 0) {
            const level = intensityLabels[prop.Intensity] ?? `Level ${prop.Intensity}`;
            const mode = prop.Mode && prop.Mode !== "Off" ? `, ${prop.Mode} mode` : "";
            return `Vibrating: ${level}${mode}`;
        } else if (prop.Intensity === -1) {
            return "Vibrator turned off";
        }
    }

    if (prop.Mode && prop.Mode !== "Off") {
        return `Vibrating: ${prop.Mode} mode`;
    }

    if (isVibratorItem(item)) {
        return "Vibrator: Off";
    }

    return undefined;
}

/**
 * Summarizes the character's functional gameplay capabilities derived from BC's native
 * effects, gag levels, and pose state.
 */
export function getCharacterCapabilities(C: Character): string[] {
    const caps: string[] = [];

    // Speech & Gag level
    let gagLevel = 0;
    if (typeof SpeechGetGagLevel === "function") {
        gagLevel = SpeechGetGagLevel(C, ["ItemMouth", "ItemMouth2", "ItemMouth3"]);
    } else if (C.Effect) {
        if (C.Effect.includes("GagTotal") || C.Effect.includes("GagHeavy")) gagLevel = 6;
        else if (C.Effect.includes("GagNormal")) gagLevel = 4;
        else if (C.Effect.includes("GagLight")) gagLevel = 2;
    }

    if (gagLevel >= 6) {
        caps.push("Speech: Heavily gagged (completely prevented from speaking; mumbling/grunts only)");
    } else if (gagLevel >= 3) {
        caps.push("Speech: Moderately gagged (words garbled to mumbles)");
    } else if (gagLevel >= 1) {
        caps.push("Speech: Lightly muffled (words strained but understandable)");
    }

    // Arms & Hands
    if (C.Effect?.includes("Block")) {
        caps.push("Arms: Strictly bound behind back (completely helpless; cannot use hands or resist)");
    } else if (C.Effect?.includes("CuffedArms")) {
        caps.push("Arms: Cuffed together (limited movement; cannot interact)");
    }
    const handsItem = InventoryGet(C, "ItemHands");
    if (handsItem && !C.Effect?.includes("Block")) {
        caps.push(`Hands: Enclosed/Restricted (${handsItem.Asset.Description || handsItem.Asset.Name})`);
    }

    // Mobility
    const isSuspended = (typeof C.IsSuspended === "function" && C.IsSuspended()) || C.Effect?.includes("Suspended");
    if (isSuspended) {
        caps.push("Mobility: Suspended in the air (completely immobile)");
    } else if (C.Effect?.includes("Mounted")) {
        caps.push("Mobility: Mounted/Secured to furniture");
    } else if (C.Effect?.includes("Freeze") || C.Effect?.includes("Prone")) {
        caps.push("Mobility: Immobilized on floor (cannot walk)");
    } else if (C.Effect?.includes("Slow") || InventoryGet(C, "ItemLegs") || InventoryGet(C, "ItemFeet")) {
        caps.push("Mobility: Restricted (legs/feet bound; can only shuffle slowly)");
    }

    // Detailed Pose / Posture
    const poses = getDetailedPoseDescriptions(C);
    if (poses.length > 0) {
        caps.push(`Posture: ${poses.join("; ")}`);
    }

    // Senses
    if (C.Effect?.includes("BlindTotal")) {
        caps.push("Vision: Completely blind (blindfolded)");
    } else if (C.Effect?.includes("BlindNormal") || C.Effect?.includes("BlindLight")) {
        caps.push("Vision: Blindfolded / Impaired vision");
    }
    if (C.Effect?.includes("DeafTotal")) {
        caps.push("Hearing: Completely deaf (earmuffs/plugs)");
    } else if (C.Effect?.includes("DeafNormal") || C.Effect?.includes("DeafLight")) {
        caps.push("Hearing: Muffled / Impaired hearing");
    }

    // Active Vibrator Stimulation
    const vibratingItems: string[] = [];
    for (const item of C.Appearance) {
        const vibe = describeItemVibratorState(item);
        if (vibe && !vibe.toLowerCase().includes("off")) {
            vibratingItems.push(`${item.Asset.Description || item.Asset.Name} (${vibe})`);
        }
    }
    if (vibratingItems.length > 0) {
        caps.push(`Stimulation: Active vibrations from ${vibratingItems.join(", ")}`);
    }

    // Control & Devices
    if (C.Effect?.includes("Chaste")) {
        caps.push("Chastity: Chaste (access denied / locked)");
    }
    if (C.Effect?.includes("Leash") || C.Effect?.includes("Tethered") || C.Effect?.includes("IsChained")) {
        caps.push("Leash/Chain: Tethered / On a leash");
    }

    return caps;
}

const SHOCK_LEVEL_LABELS: Record<number, string> = {
    0: "Low",
    1: "Medium",
    2: "High",
};

function describeItemLine(item: Item): string {
    const slot = item.Asset.Group.Name;
    let line = `[${slot}] ${item.Asset.Description || item.Asset.Name}`;
    if (item.Asset.Group.IsRestraint) line += " [Restraint]";
    if (isShockItem(item)) {
        const lvl = typeof item.Property?.ShockLevel === "number" ? SHOCK_LEVEL_LABELS[item.Property.ShockLevel] : undefined;
        line += lvl ? ` [Shockable: ${lvl}]` : " [Shockable]";
    }

    const vibe = describeItemVibratorState(item);
    if (vibe) {
        line += ` [${vibe}]`;
    }

    const extConfig = getExtendedItemDisplaySummary(item);
    if (extConfig) {
        line += ` [Config: ${extConfig}]`;
    }

    if (item.Property?.LockedBy) {
        const lockType = item.Property.LockedBy;
        const lockedBy = item.Property.LockMemberName ? ` by ${item.Property.LockMemberName}` : "";
        if (lockType === "TimerPadlock" && typeof item.Property.RemoveTimer === "number") {
            const now = typeof CurrentTime === "number" ? CurrentTime : Date.now();
            const minsLeft = Math.max(0, Math.ceil((item.Property.RemoveTimer - now) / 60000));
            line += ` [Locked: TimerPadlock${lockedBy}, ${minsLeft} min left]`;
        } else if (lockType === "PasswordPadlock") {
            const hint = item.Property.Hint ? ` - Hint: "${item.Property.Hint}"` : "";
            line += ` [Locked: PasswordPadlock${lockedBy}${hint}]`;
        } else {
            line += ` [Locked: ${lockType}${lockedBy}]`;
        }
    }
    return line;
}

function describeObserverBrief(C: Character): string {
    const name = getNameOrNickname(C);
    const memberNum = C.MemberNumber !== undefined ? ` (#${C.MemberNumber})` : "";
    const pronoun = PRONOUN_LABELS[C.GetPronouns()] ?? "she/her";

    const traits: string[] = [];
    traits.push(isCharacterNakedAdv(C) ? "Naked" : "Dressed");

    if (C.Effect?.includes("Block")) {
        traits.push("arms strictly bound");
    } else if (C.Effect?.includes("CuffedArms")) {
        traits.push("cuffed");
    }

    if (C.Effect?.includes("GagTotal") || C.Effect?.includes("GagHeavy") || (typeof SpeechGetGagLevel === "function" && SpeechGetGagLevel(C, ["ItemMouth", "ItemMouth2", "ItemMouth3"]) >= 4)) {
        traits.push("gagged");
    }

    const poses = getDetailedPoseDescriptions(C);
    if (poses.length > 0) {
        traits.push(poses[0]);
    } else if (typeof C.IsStanding === "function" && C.IsStanding()) {
        traits.push("standing nearby");
    }

    return `- ${name}${memberNum} (${pronoun}): ${traits.join(", ")}`;
}

// Returns undefined if there's nothing to say for this character (both flags off, or no matching data).
export function describeCharacterAppearance(
    C: Character,
    awareOfItems: boolean,
    awareOfClothes: boolean,
    bcxControlEnabled: boolean = false
): string | undefined {
    if (!awareOfItems && !awareOfClothes) return undefined;

    const lines: string[] = [];

    if (awareOfClothes) {
        lines.push(isCharacterNakedAdv(C) ? "Naked" : "Dressed");

        const hairColor = describeHairColor(C);
        if (hairColor) lines.push(`Hair color: ${hairColor}`);
    }

    // Ownership info (if owned)
    if (C.Ownership?.Name) {
        const stageLabel = C.Ownership.Stage === 1 ? "Owned by" : "On trial with";
        lines.push(`${stageLabel}: ${C.Ownership.Name}`);
    }

    // Arousal and orgasm state (if active for character)
    const arousalInfo = getArousalDescription(C);
    if (arousalInfo) {
        lines.push(arousalInfo);
    }

    if (awareOfItems) {
        const capabilities = getCharacterCapabilities(C);
        if (capabilities.length > 0) {
            lines.push("Physical Capabilities & Posture:");
            for (const cap of capabilities) {
                lines.push(`  * ${cap}`);
            }
        }
    }

    const itemLines: string[] = [];
    for (const item of C.Appearance) {
        if (!item.Asset || isBodyPart(item)) continue;

        const matchesClothes = awareOfClothes && AWARE_CLOTHING_GROUPS.includes(item.Asset.Group.Name);
        const matchesItem = awareOfItems && isItem(item);
        if (matchesClothes || matchesItem) {
            itemLines.push(describeItemLine(item));
        }
    }

    if (itemLines.length > 0) {
        lines.push("Worn Items:");
        for (const itemLine of itemLines) {
            lines.push(`  - ${itemLine}`);
        }
    }

    if (awareOfItems) {
        const bcxLines = getCharacterBcxRoomSummary(C, bcxControlEnabled);
        for (const bcxLine of bcxLines) {
            lines.push(bcxLine);
        }

        const openCategories: string[] = [];
        for (const catName of Object.keys(ITEM_CATEGORIES) as ItemCategoryName[]) {
            if (catName === "Handheld") continue;
            const cat = ITEM_CATEGORIES[catName];
            const slots = [...cat.primarySlots, ...cat.secondarySlots];
            const hasFree = slots.some(slot => !InventoryGet(C, slot) && !InventoryGroupIsBlocked(C, slot));
            if (hasFree) {
                openCategories.push(catName);
            }
        }
        if (openCategories.length > 0) {
            lines.push(`Open restraint slots: ${openCategories.join(", ")}`);
        }
    }

    if (lines.length === 0) return undefined;

    const pronounLabel = PRONOUN_LABELS[C.GetPronouns()] ?? "she/her";
    const memberId = C.MemberNumber !== undefined ? ` [Member #${C.MemberNumber}]` : "";
    return `${getNameOrNickname(C)} (${pronounLabel})${memberId}:\n${lines.join("\n")}`;
}

export interface RoomItemSnapshotEntry {
    name: string;
    items: Map<string, { desc: string; lockedBy?: string }>;
}

export type RoomItemSnapshot = Map<number, RoomItemSnapshotEntry>;

/**
 * Captures a lightweight snapshot of currently worn non-body items for all characters in the room.
 */
export function captureRoomItemSnapshot(characters: Character[]): RoomItemSnapshot {
    const snapshot: RoomItemSnapshot = new Map();
    for (const C of characters) {
        if (C.MemberNumber === undefined) continue;
        const items = new Map<string, { desc: string; lockedBy?: string }>();
        for (const item of C.Appearance) {
            if (!item.Asset || !isItem(item)) continue;
            items.set(item.Asset.Group.Name, {
                desc: item.Asset.Description || item.Asset.Name,
                lockedBy: item.Property?.LockedBy,
            });
        }
        snapshot.set(C.MemberNumber, { name: getNameOrNickname(C), items });
    }
    return snapshot;
}

/**
 * Computes concise human-readable room state diff lines between two snapshots
 * (equips, removals, swaps, lock/unlock changes).
 */
export function diffRoomItemSnapshots(prev: RoomItemSnapshot, next: RoomItemSnapshot): string[] {
    const events: string[] = [];
    for (const [memberNum, nextEntry] of next.entries()) {
        const prevEntry = prev.get(memberNum);
        if (!prevEntry) continue;

        for (const [slot, nextItem] of nextEntry.items.entries()) {
            const prevItem = prevEntry.items.get(slot);
            if (!prevItem) {
                const lockNote = nextItem.lockedBy ? ` [${nextItem.lockedBy}]` : "";
                events.push(`${nextEntry.name} is now wearing ${nextItem.desc} [${slot}]${lockNote}.`);
            } else if (prevItem.desc !== nextItem.desc) {
                const lockNote = nextItem.lockedBy ? ` [${nextItem.lockedBy}]` : "";
                events.push(`${nextEntry.name}'s [${slot}] changed from ${prevItem.desc} to ${nextItem.desc}${lockNote}.`);
            } else if (prevItem.lockedBy !== nextItem.lockedBy) {
                if (nextItem.lockedBy) {
                    events.push(`${nextItem.desc} [${slot}] on ${nextEntry.name} was locked (${nextItem.lockedBy}).`);
                } else {
                    events.push(`${nextItem.desc} [${slot}] on ${nextEntry.name} was unlocked.`);
                }
            }
        }

        for (const [slot, prevItem] of prevEntry.items.entries()) {
            if (!nextEntry.items.has(slot)) {
                events.push(`${prevItem.desc} [${slot}] was removed from ${nextEntry.name}.`);
            }
        }
    }
    return events;
}

// Returns undefined if both awareness flags AND item actions are off (zero token cost).
// When item actions (restrain/removeItem) are enabled, item awareness is automatically included
// so the AI always sees what is actually equipped before acting.
export function buildAppearanceSummary(settings: AiCharacterSettings, activeSpeakerMemberNumber?: number): string | undefined {
    const hasBcxAwareness = settings.allowedActions.bcx === true && isBcxLoaded();
    const hasItemActions = settings.allowedActions.restrain || settings.allowedActions.removeItem || hasBcxAwareness;
    const awareOfItems = settings.awareOfItems || hasItemActions;
    const awareOfClothes = settings.awareOfClothes;
    if (!awareOfItems && !awareOfClothes) return undefined;

    const characters: Character[] = [Player];
    const observerCandidates: Character[] = [];

    for (const C of ChatRoomCharacter) {
        if (C.MemberNumber === Player.MemberNumber) continue;
        const isActiveSpeaker = activeSpeakerMemberNumber !== undefined && C.MemberNumber === activeSpeakerMemberNumber;
        if (!isActiveSpeaker && settings.allowedPlayers.length > 0 && !settings.allowedPlayers.some(p => p.memberNumber === C.MemberNumber)) {
            observerCandidates.push(C);
        } else {
            characters.push(C);
        }
    }

    // If allowedPlayers is empty, but there are many people in room (>4 total),
    // keep Player + active speaker + first others (up to 4 total) as primary, rest as observers.
    let primaryCharacters = characters;
    let observers = observerCandidates;
    if (settings.allowedPlayers.length === 0 && characters.length > 4) {
        const prioritized: Character[] = [Player];
        if (activeSpeakerMemberNumber !== undefined) {
            const speaker = characters.find(C => C.MemberNumber === activeSpeakerMemberNumber && C.MemberNumber !== Player.MemberNumber);
            if (speaker) prioritized.push(speaker);
        }
        for (const C of characters) {
            if (prioritized.length >= 4) break;
            if (!prioritized.includes(C)) prioritized.push(C);
        }
        primaryCharacters = prioritized;
        observers = [...characters.filter(C => !prioritized.includes(C)), ...observerCandidates];
    }

    const blocks = primaryCharacters
        .map(C => describeCharacterAppearance(C, awareOfItems, awareOfClothes, hasBcxAwareness))
        .filter((block): block is string => block !== undefined);

    if (blocks.length === 0 && observers.length === 0) return undefined;

    const summaryParts: string[] = [];
    if (typeof ChatRoomData !== "undefined" && ChatRoomData?.Name) {
        const rawDesc = typeof ChatRoomData.Description === "string" ? ChatRoomData.Description.trim() : "";
        const shortDesc = rawDesc.length > 200 ? `${rawDesc.slice(0, 197)}...` : rawDesc;
        const roomLine = shortDesc ? `Room: ${ChatRoomData.Name} — ${shortDesc}` : `Room: ${ChatRoomData.Name}`;
        summaryParts.push(roomLine);
    }
    if (blocks.length > 0) {
        summaryParts.push(blocks.join("\n\n"));
    }

    if (observers.length > 0) {
        const observerLines = observers.map(C => describeObserverBrief(C));
        summaryParts.push(`Other characters present in room (observers / bystanders):\n${observerLines.join("\n")}`);
    }

    return `[CURRENT ROOM STATE - LIVE SNAPSHOT]\n${summaryParts.join("\n\n")}`;
}
