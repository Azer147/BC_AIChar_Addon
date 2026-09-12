/**
 * Builds a compact, token-conscious text summary of what a character is currently wearing,
 * to feed the AI so it doesn't contradict the room's actual state. Feature-specific to
 * AiCharacterModule (not a generic BC helper), kept separate to keep that module short.
 */
import { AiCharacterSettings } from "@/models/AiCharacterSettings";
import { getNameOrNickname, isBodyPart, isItem, isCharacterNakedAdv } from "@/utility/utility";

// Deliberately excludes accessories (hats, glasses, jewelry, hair accessories, etc.) - only the
// structural clothing groups that matter for a physical description, to keep token cost down.
const AWARE_CLOTHING_GROUPS: AssetGroupName[] = ["Cloth", "ClothLower", "Bra", "Panties", "Shoes"];

const PRONOUN_LABELS: Record<CharacterPronouns, string> = {
    SheHer: "she/her",
    HeHim: "he/him",
    TheyThem: "they/them",
    ItIt: "it/it",
};

function describeHairColor(C: Character): string | undefined {
    const hairItem = C.Appearance.find(A => A.Asset?.Group.Name === "HairFront")
        ?? C.Appearance.find(A => A.Asset?.Group.Name === "HairBack");
    if (!hairItem || !hairItem.Color) return undefined;

    const color = Array.isArray(hairItem.Color) ? hairItem.Color[0] : hairItem.Color;
    if (!color || typeof color !== "string" || color === "Default") return undefined;
    return color;
}

function describeItemLine(item: Item): string {
    let line = `${item.Asset.Group.Name}: ${item.Asset.Name}`;
    if (item.Asset.Group.IsRestraint) line += " [Restraint]";
    if (item.Property?.LockedBy) {
        line += item.Property.LockMemberName ? ` (locked by ${item.Property.LockMemberName})` : " (locked)";
    }
    return line;
}

// Returns undefined if there's nothing to say for this character (both flags off, or no matching data).
export function describeCharacterAppearance(C: Character, awareOfItems: boolean, awareOfClothes: boolean): string | undefined {
    if (!awareOfItems && !awareOfClothes) return undefined;

    const lines: string[] = [];

    if (awareOfClothes) {
        lines.push(isCharacterNakedAdv(C) ? "Naked" : "Not naked");

        const hairColor = describeHairColor(C);
        if (hairColor) lines.push(`Hair color: ${hairColor}`);
    }

    for (const item of C.Appearance) {
        if (!item.Asset || isBodyPart(item)) continue;

        const matchesClothes = awareOfClothes && AWARE_CLOTHING_GROUPS.includes(item.Asset.Group.Name);
        const matchesItem = awareOfItems && isItem(item);
        if (matchesClothes || matchesItem) {
            lines.push(describeItemLine(item));
        }
    }

    if (lines.length === 0) return undefined;

    const pronounLabel = PRONOUN_LABELS[C.GetPronouns()];
    return `${getNameOrNickname(C)} (${pronounLabel}):\n${lines.map(l => `- ${l}`).join("\n")}`;
}

// Returns undefined if both awareness flags are off (zero token cost - opt-in feature).
export function buildAppearanceSummary(settings: AiCharacterSettings): string | undefined {
    if (!settings.awareOfItems && !settings.awareOfClothes) return undefined;

    const characters: Character[] = [Player];
    for (const C of ChatRoomCharacter) {
        if (C.MemberNumber === Player.MemberNumber) continue;
        if (settings.allowedPlayers.length > 0 && !settings.allowedPlayers.some(p => p.memberNumber === C.MemberNumber)) continue;
        characters.push(C);
    }

    const blocks = characters
        .map(C => describeCharacterAppearance(C, settings.awareOfItems, settings.awareOfClothes))
        .filter((block): block is string => block !== undefined);

    if (blocks.length === 0) return undefined;

    return `Current appearance in the room:\n${blocks.join("\n\n")}`;
}
