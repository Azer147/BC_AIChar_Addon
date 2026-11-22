/**
 * Builds a compact, token-conscious text summary of what a character is currently wearing,
 * their physical capabilities (speech/gag level, arm binding, mobility, vision), and restraint status,
 * to feed the AI so it doesn't contradict the room's actual state and roleplays mechanics accurately.
 */
import { AiCharacterSettings } from "@/models/AiCharacterSettings";
import { getNameOrNickname, isBodyPart, isItem, isCharacterNakedAdv } from "@/utility/utility";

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

    const isVibrator = prop.Effect?.includes("Vibrating") || item.Asset?.Effect?.includes("Vibrating");
    if (isVibrator) {
        if (typeof prop.Intensity !== "number") {
            return "Vibrator turned off";
        }
        return "Vibrating";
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
        if (vibe && !vibe.includes("turned off")) {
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

function describeItemLine(item: Item): string {
    const slotName = FRIENDLY_SLOT_NAMES[item.Asset.Group.Name] ?? item.Asset.Group.Name;
    let line = `${slotName}: ${item.Asset.Description || item.Asset.Name}`;
    if (item.Asset.Group.IsRestraint) line += " [Restraint]";

    const vibe = describeItemVibratorState(item);
    if (vibe) {
        line += ` [${vibe}]`;
    }

    if (item.Property?.LockedBy) {
        const lockType = item.Property.LockedBy;
        const lockedBy = item.Property.LockMemberName ? ` by ${item.Property.LockMemberName}` : "";
        if (lockType === "TimerPadlock" && typeof item.Property.RemoveTimer === "number") {
            const now = typeof CurrentTime === "number" ? CurrentTime : Date.now();
            const minsLeft = Math.max(0, Math.ceil((item.Property.RemoveTimer - now) / 60000));
            line += ` [Timer Padlock${lockedBy}: ${minsLeft} min left]`;
        } else if (lockType === "PasswordPadlock") {
            const hint = item.Property.Hint ? ` - Hint: "${item.Property.Hint}"` : "";
            line += ` [Password Padlock${lockedBy}${hint}]`;
        } else {
            line += ` [${lockType}${lockedBy}]`;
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
export function describeCharacterAppearance(C: Character, awareOfItems: boolean, awareOfClothes: boolean): string | undefined {
    if (!awareOfItems && !awareOfClothes) return undefined;

    const lines: string[] = [];

    if (awareOfClothes) {
        lines.push(isCharacterNakedAdv(C) ? "Naked" : "Dressed");

        const hairColor = describeHairColor(C);
        if (hairColor) lines.push(`Hair color: ${hairColor}`);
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

    if (lines.length === 0) return undefined;

    const pronounLabel = PRONOUN_LABELS[C.GetPronouns()] ?? "she/her";
    const memberId = C.MemberNumber !== undefined ? ` [Member #${C.MemberNumber}]` : "";
    return `${getNameOrNickname(C)} (${pronounLabel})${memberId}:\n${lines.join("\n")}`;
}

// Returns undefined if both awareness flags are off (zero token cost - opt-in feature).
export function buildAppearanceSummary(settings: AiCharacterSettings): string | undefined {
    if (!settings.awareOfItems && !settings.awareOfClothes) return undefined;

    const characters: Character[] = [Player];
    const observerCandidates: Character[] = [];

    for (const C of ChatRoomCharacter) {
        if (C.MemberNumber === Player.MemberNumber) continue;
        if (settings.allowedPlayers.length > 0 && !settings.allowedPlayers.some(p => p.memberNumber === C.MemberNumber)) {
            observerCandidates.push(C);
        } else {
            characters.push(C);
        }
    }

    // If allowedPlayers is empty, but there are many people in room (>4 total),
    // keep the first 3 characters as primary and treat the rest as observers to bound token usage.
    let primaryCharacters = characters;
    let observers = observerCandidates;
    if (settings.allowedPlayers.length === 0 && characters.length > 4) {
        primaryCharacters = characters.slice(0, 4);
        observers = [...characters.slice(4), ...observerCandidates];
    }

    const blocks = primaryCharacters
        .map(C => describeCharacterAppearance(C, settings.awareOfItems, settings.awareOfClothes))
        .filter((block): block is string => block !== undefined);

    if (blocks.length === 0 && observers.length === 0) return undefined;

    const summaryParts: string[] = [];
    if (blocks.length > 0) {
        summaryParts.push(blocks.join("\n\n"));
    }

    if (observers.length > 0) {
        const observerLines = observers.map(C => describeObserverBrief(C));
        summaryParts.push(`Other characters present in room (observers / bystanders):\n${observerLines.join("\n")}`);
    }

    return `Current room status and appearance:\n${summaryParts.join("\n\n")}`;
}
