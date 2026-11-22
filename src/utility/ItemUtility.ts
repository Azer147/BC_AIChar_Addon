import StorageManager from "./StorageManager";
import { CloneAndRandomizeList } from "./utility";


	// From AssetGroupItemName
	export const restraintSlotList: AssetGroupItemName[] = [
		'ItemHands', 'ItemArms','ItemBoots','ItemBreast','ItemButt','ItemFeet','ItemHead','ItemHood',
		'ItemLegs','ItemMouth','ItemMouth2','ItemMouth3','ItemNeck','ItemNeckAccessories','ItemNeckRestraints',
		'ItemNipples','ItemNipplesPiercings','ItemNose','ItemPelvis','ItemTorso','ItemTorso2','ItemVulva','ItemVulvaPiercings'
	];
	// Excluded: 'ItemEars', 'ItemDevices', 'ItemAddon'

	/*
	// Dump asset list for restraintSlotList
	let itemList = [];
	for (let i = 0; i < restraintSlotList.length; i++) {
		let slot = restraintSlotList[i];
		for (let j = 0; j < Asset.length; j++) {
			let asset = Asset[j];
			if (asset.Group.Name == slot) {
				itemList.push(asset);
			}
		}
	}

	for (let i = 0; i < itemList.length; i++) {
        console.log("{\n\tName: " + itemList[i].Name + ",\n\tGroup: " + itemList[i].Group.Name + ",\n\tFetish: " + itemList[i].Fetish + ",\n\tDescription: " + itemList[i].Description + ",\n}");
	}
	*/

	// FetishName
	/*
	"Bondage" | "Gagged" | "Blindness" | "Deafness" | "Chastity" | "Exhibitionist" | "Masochism" |
	"Sadism" | "Rope" | "Latex" | "Leather" | "Metal" | "Tape" | "Nylon" | "Lingerie" | "Pet" |
	"Pony" | "ABDL" | "Forniphilia"
	;
	// only these good enough (others are too limited)
	"Gagged" | "Rope" | "Latex" | "Leather" | "Metal" | "Tape" | "Nylon" | "Lingerie" | "Pet"
	*/

	// themed restraints idea, but that would need re-building my own asset name list for each theme, so yeah nah
	// "metal" | "leather" | "latex" | "rope" | "cloth" | "wood" | "Cyber" | "Prison" | "Pet" | "Doll" | "Medical" | "Generic"



const shockDeviceItemNameList: string[] = [
    "AutoShockCollar",
    "PetSuitShockCollar",
    "CollarAutoShockUnit",
    "CollarShockUnit",
    "TechnoCollar",
    //"PrisonLockdownSuit",
    //"LoveChastityBelt",
    "ModularChastityBelt",
    "SciFiPleasurePanties",
    "ForbiddenChastityBra",
    "ForbiddenChastityBelt",
    "ObedienceBelt",
    "FuturisticTrainingBelt",
    "FuturisticVibrator",
    "ShockDildo",
    "ShockPlug",
    "ShockClamps",
];

// Curated subset of EffectName - lets an AI-driven action pick a restraint by intent (e.g. "gag them",
// "make them chaste") without needing to know which body slot/asset actually produces that effect.
// Excludes arousal/sex-toy effects (Vibrating, Egged, ...), lock-mechanic flags (UnlockMetalPadlock, ...),
// and map/VR/script flags - those aren't meaningful "restrain a character" intents.
export const curatedEffectList: EffectName[] = [
    "Block", "CuffedArms", "CuffedLegs", "CuffedFeet", "Shackled", "IsChained", "Tethered", "Suspended", "Mounted",
    "GagLight", "GagNormal", "GagHeavy", "GagTotal",
    "BlindNormal", "BlindTotal",
    "DeafNormal", "DeafTotal",
    "Chaste", "Leash", "CrotchRope",
];

// Main function
export function addRandomShockDevice(C: Character, push: boolean, ignoreRequirement: boolean = true): Item | undefined {
    const shockAssetList: Asset[] = [];

    // get all ShockDevice
    for (const item of Asset) {
        if (shockDeviceItemNameList.includes(item.Name)) {
            if (checkCanAddItemAsset(C, item)) {
                shockAssetList.push(item);
            }
        }
    }

    const randList = CloneAndRandomizeList(shockAssetList);
    for (const selectedItem of randList) {
        const slot = selectedItem.Group.Name;

        if (!InventoryGet(C, slot)) {
            if (!ignoreRequirement && InventoryGroupIsBlocked(C, slot as AssetGroupItemName)) {
                continue;
            }

            // Equip an item from itemList
            let addedItem = CharacterAppearanceSetItem(C, slot, selectedItem, undefined, undefined);

            addedItem = addedItem ?? InventoryGet(C, slot);
            if (addedItem) {
                // Randomize Extended item (InventoryWearRandom only support ExtendedArchetype.TYPED)
                randomizeExtendedItem(C, addedItem);
                //console.log("Added restraint: " + addedItem.Asset.Name + " in slot: " + slot);

                if (push) {
                    ChatRoomCharacterUpdate(C);
                }
                return addedItem;
            }
        }
    }
    return undefined;
}

// Main function
export function isShockItem(item: Item): boolean {
    // For Shock item, usage of Effects "TriggerShock" and "ReceiveShock" seems inconsistent
    // So in addition we check the following:
    // Because most use CopyConfig with CollarShockUnit (seen in Female3DCGExtended.js)
    // Most item should have Item.Property.ShockLevel
    // Ohter specific item (found by looking which item use PropertyShockPublishAction with ExtendedItemCustomClick)
    // ForbiddenChastityBelt
    // ObedienceBelt
    // FuturisticVibrator (although this one don't have trigger shock button, only voice command)
    // Final Note: Some echo's item are probably missing as a result.
    return item.Property?.ShockLevel != undefined
    || item.Asset.Effect?.includes("TriggerShock") || item.Asset.Effect?.includes("ReceiveShock")
    || item.Asset.AllowEffect?.includes("TriggerShock") || item.Asset.AllowEffect?.includes("ReceiveShock")
    || shockDeviceItemNameList.includes(item.Asset.Name);
}


// Main function
// Equip nbToAdd number of random item.
// Deatils: because InventoryWearRandom() have too much restrictions, everything has been re-done.
// It allow the following:
//  - Enable item from others addons (ex: Echo's items)
//  - Can equip item blocked by another item (ex: can equip vibe if a chastity belt is worn and closed)
//  - Randomize extended items options
//  - Effects filter: Allow to equip only items that add the specified effect like "Block" (bind arm) or "chaste", regardless of the slot
//  - For effects filter, can detect if the effect desired is only available in an extended items options, and apply it.
//  - Better random items selection
// @param slotList: will only try to use these slot (default to restraintSlotList)
// @param effects: will only use item that match this Effect list (empty => everything allowed)
// @param fetish: will only use item that match this fetish list (empty => everything allowed)
// @return list of added items
// TODO: issue: 2 item that block each other can be applied, resulting in an item that cannot be removed
//      ex: item1 on slot1 block access to slot2 and item2 on slot2 block access to slot1
// TODO: Global settings to exclude ABDL fetish, cuz for chaste effect, almost half of the items eligible are diapers.
export function addRandomRestrain(C: Character, nbToAdd: number, push: boolean, slotList: AssetGroupItemName[] = restraintSlotList, ignoreRequirement: boolean = false, effects: EffectName[] = [], fetish: FetishName[] = []): Item[] {
    //console.log("AIChar: addRandomRestrain: nbToAdd=" + nbToAdd + " slotList=", slotList, " effects=", effects, " fetish=", fetish)
    if (slotList.length <= 0) {
        slotList = restraintSlotList;
    }

    // Build available itemList for all slot
    let itemList: Asset[] = [];
    for (let i = 0; i < slotList.length; i++) {
        let slot = slotList[i];

        // Check no item on that slot already
        if (InventoryGet(C, slot)) continue;
        // Check if slot is not blocked by another item
        if (!ignoreRequirement && InventoryGroupIsBlocked(C, slot)) continue;

        let itemListForSlot = getItemListByGroup(C, slot, effects, fetish);
        if (itemListForSlot.length > 0) {
            itemList = itemList.concat(itemListForSlot);
        }
    }
    //console.log("AIChar: DEBUG: addRandomRestrain: itemList: ", itemList);


    // Randomize item list and apply one by one until nbToAdd is reached
    let addedItemList: Item[] = [];
    let randItemList = CloneAndRandomizeList(itemList);
    for (let i = 0; i < randItemList.length && addedItemList.length < nbToAdd; i++) {
        let selectedItem = randItemList[i];
        let selectedSlot = selectedItem.Group.Name as AssetGroupItemName;
        // Need to re-check everytime to take previous equiped item into account
        if (!InventoryGet(C, selectedSlot)) {
            let addedItem: Item | null = null;

            // Check if slot is blocked by another item
            // Note: ignored with IgnorePrerequisites in InventoryGetRandom()
            // Note: not blocked by clothes
            // Note: Need to re-check everytime to take previous equiped item into account
            if (!ignoreRequirement && InventoryGroupIsBlocked(C, selectedSlot as AssetGroupItemName)) {
                continue;
            }
            // This check/ignore if a worn items is blocking this option, to prevent a state where you can't remove items (blocked)
            if (checkImpossibleOption(C, selectedSlot, selectedItem.Block)) {
                continue;
            }

            // Equip an item from itemList
            addedItem = CharacterAppearanceSetItem(C, selectedSlot, selectedItem, undefined, undefined);

            // Sometimes InventoryWearRandom() retrun null even if an item was equiped, so we do InventoryGet again
            // Update: changed InventoryWearRandom for CharacterAppearanceSetItem, not sure comment above is still true
            addedItem = addedItem ?? InventoryGet(C, selectedSlot);
            if (addedItem) {
                // Randomize Extended item (InventoryWearRandom only support ExtendedArchetype.TYPED)
                // Note: Sometimes effects needed can be onlt applied as part of an option of the extended item
                randomizeExtendedItem(C, addedItem, effects);
                //console.log("Added restraint: " + addedItem.Asset.Name + " in slot: " + selectedSlot);
                addedItemList.push(addedItem);
            }
            /*else {
                console.log("Failed to add restraint in slot: " + slot + " item: " + item + " character slot: " + C.Appearance.find(a => a.Asset.Group.Name == slot)?.Asset.Name);
            }*/
        }
        /*else {
            console.log("Slot: " + slot + " is already occupied by item: " + InventoryGet(C, slot)?.Asset.Name);
        }*/
    }

    if (push) {
        ChatRoomCharacterUpdate(C);
    }
    return addedItemList;
}

// Per-effect variant of addRandomRestrain(): each entry in effectsList is an independent request,
// satisfied by equipping (at most) one item somewhere in slotList that has that effect - as opposed to
// addRandomRestrain()'s effects filter, which just narrows one shared candidate pool for a batch of nbToAdd.
// This is what lets an AI-driven action say "gag them, and make them chaste" without knowing which slot
// (ItemMouth vs ItemPelvis) actually achieves each effect.
export function addRandomRestrainByEffects(C: Character, effectsList: EffectName[], push: boolean, ignoreRequirement: boolean = false, slotList: AssetGroupItemName[] = restraintSlotList): Item[] {
    const addedItemList: Item[] = [];

    for (const effect of effectsList) {
        let itemList: Asset[] = [];
        for (const slot of slotList) {
            if (InventoryGet(C, slot)) continue;
            if (!ignoreRequirement && InventoryGroupIsBlocked(C, slot)) continue;
            itemList = itemList.concat(getItemListByGroup(C, slot, [effect], []));
        }
        if (itemList.length === 0) continue; // nothing currently available/free grants this effect

        for (const selectedItem of CloneAndRandomizeList(itemList)) {
            const selectedSlot = selectedItem.Group.Name as AssetGroupItemName;
            if (InventoryGet(C, selectedSlot)) continue;
            if (!ignoreRequirement && InventoryGroupIsBlocked(C, selectedSlot)) continue;
            if (checkImpossibleOption(C, selectedSlot, selectedItem.Block)) continue;

            let addedItem: Item | null = CharacterAppearanceSetItem(C, selectedSlot, selectedItem, undefined, undefined);
            addedItem = addedItem ?? InventoryGet(C, selectedSlot);
            if (addedItem) {
                randomizeExtendedItem(C, addedItem, [effect]);
                addedItemList.push(addedItem);
                break; // this effect is satisfied, move on to the next requested effect
            }
        }
    }

    if (push) {
        ChatRoomCharacterUpdate(C);
    }
    return addedItemList;
}

// Main function (helper for addRandomRestrain())
// Get a list of available and equipable for groupName (character slot)
// @param effects: Filter only item that have one of the Effect
// @param fetish:  Filter only item that have one of the Fetish
export function getItemListByGroup(C: Character, groupName: AssetGroupName, effects: EffectName[] = [], fetish: FetishName[] = []): Asset[] {
    let excludedFetish: FetishName[] = [];
    if (StorageManager.getGeneralSettings().excludeRandomABDL) {
        excludedFetish.push("ABDL");
    }

    let itemList: Asset[] = [];
    for (let i = 0; i < Asset.length; i++) {
        let item: Asset = Asset[i];
        if (item.Group.Name == groupName) {
            if (!checkCanAddItemAsset(C, item)) continue;

            let effectMatch: boolean = false;
            if (effects.length > 0) {
                if (item.Effect && item.Effect.length > 0 && item.Effect.some(itemEffect => effects.includes(itemEffect))) {
                    effectMatch = true;
                }
                // Also consider Effect of Extended item options
                if (item.AllowEffect && item.AllowEffect.length > 0 && item.AllowEffect.some(itemAllowEffect => effects.includes(itemAllowEffect))) {
                    effectMatch = true;
                }
            } else {
                effectMatch = true;
            }

            let fetishMatch: boolean = false;
            if (fetish.length > 0) {
                if (item.Fetish && item.Fetish.length > 0 && item.Fetish.some(itemFetish => fetish.includes(itemFetish))) {
                    fetishMatch = true;
                }
            } else {
                fetishMatch = true;
            }

            // Ignore Excluded Fetish
            if (excludedFetish.length > 0 && item.Fetish && item.Fetish.length > 0) {
                if (item.Fetish.some(itemFetish => excludedFetish.includes(itemFetish))) {
                    continue;
                }
            }

            if (effectMatch && fetishMatch) {
                itemList.push(item);
                //console.log("AIChar: DEBUG: getItemListByGroup: item.Name=" + item.Name + " item.Effect=", item.Effect, " item.AllowEffect=", item.AllowEffect)
            }
        }
    }
    //console.log("AIChar: DEBUG: getItemListByGroup: itemList=", itemList);
    return itemList;
}

export function checkCanAddItemAsset(C: Character, item: Asset): boolean {
    // Check item is applicable/usable
    if (!item.Wear) return false;
    //if (!item.Random) return false;
    if (!item.Enable) return false;
    if (item.OwnerOnly) return false;

    // Check Player permission
    if (InventoryIsPermissionBlocked(C, item.Name, item.Group.Name) || InventoryIsPermissionLimited(C, item.Name, item.Group.Name)) {
        return false;
    }

    // Check item prerequisites
    if (!checkItemAllow(C, item)) return false;

    return true;
}

// Partial InventoryAllow
export function checkItemAllow(C: Character, item: Asset) {
    for (const prereq of item.Prerequisite) {
        let msg = checkPartialItemPrerequisites(C, prereq, item);
        if (msg != "") {
            //console.log("AIChar: DEBUG: checkItemAllow => false: ", msg);
            return false;
        }
    }
    return true;
}

// Copied from InventoryPrerequisiteMessage
// We doing this cause we want to apply most restriction, but still allow items to be equip if it's block by another item
//      ex: Able to equip vibes if chastity belt is worn and closed
export function checkPartialItemPrerequisites(C: Character, Prerequisite: AssetPrerequisite, asset: Asset | undefined): string {
    // Basic prerequisites that can apply to many items
    switch (Prerequisite) {
        case "NoItemFeet": return (InventoryGet(C, "ItemFeet") != null) ? "MustFreeFeetFirst" : "";
        case "NoItemArms": return (InventoryGet(C, "ItemArms") != null) ? "MustFreeArmsFirst" : "";
        case "NoItemLegs": return (InventoryGet(C, "ItemLegs") != null) ? "MustFreeLegsFirst" : "";
        case "NoItemHands": return (InventoryGet(C, "ItemHands") != null) ? "MustFreeHandsFirst" : "";
        /*case "NotKneeling": {
            return (
                PoseAllKneeling.some(p => C.PoseMapping.BodyLower === p)
                && !PoseAllStanding.some(p => PoseAvailable(C, "BodyLower", p))
            ) ? "MustStandUpFirst" : "";
        }*/
        case "NotMounted": return C.Effect.includes("Mounted") ? "CannotBeUsedWhenMounted" : "";
        case "NotSuspended": return C.IsSuspended() ? "RemoveSuspensionForItem" : "";
        case "NotLifted": return C.Effect.includes("Lifted") ? "RemoveSuspensionForItem" : "";
        case "NotChaste": return C.Effect.includes("Chaste") ? "RemoveChastityFirst" : "";
        case "NotChained": return C.Effect.includes("IsChained") ? "RemoveChainForItem" : "";
        case "Collared": return (InventoryGet(C, "ItemNeck") == null) ? "MustCollaredFirst" : "";
        case "CannotBeSuited": return InventoryIsItemInList(C, "ItemArms", ["FullLatexSuit"]) ? "CannotBeSuited" : "";
        case "CannotHaveWand": return InventoryIsItemInList(C, "ItemVulva", ["WandBelt", "HempRopeBelt"]) ? "CannotHaveWand" : "";
        case "OnBed": return !C.Effect.includes("OnBed") ? "MustBeOnBed" : "";
        case "CuffedArms": return  !C.Effect.includes("CuffedArms") ? "MustBeArmCuffedFirst" : "";
        case "CuffedLegs": return !C.Effect.includes("CuffedFeet") ? "MustBeFeetCuffedFirst" : "";
        case "CuffedFeet": return !C.Effect.includes("CuffedFeet") ? "MustBeFeetCuffedFirst" : "";
        case "CuffedArmsOrEmpty": return (InventoryGet(C, "ItemArms") != null && !C.Effect.includes("CuffedArms")) ? "MustFreeArmsFirst" : "";
        case "CuffedLegsOrEmpty": return (InventoryGet(C, "ItemLegs") != null && !C.Effect.includes("CuffedLegs")) ? "MustFreeLegsFirst" : "";
        case "CuffedFeetOrEmpty": return (InventoryGet(C, "ItemFeet") != null && !C.Effect.includes("CuffedFeet")) ? "MustFreeFeetFirst" : "";
        //case "NoOuterClothes": return InventoryHasItemInAnyGroup(C, ["Cloth", "ClothLower"]) ? "RemoveClothesForItem" : "";
        //case "NoClothLower": return InventoryHasItemInAnyGroup(C, ["ClothLower"]) ? "RemoveClothesForItem" : "";
        case "NoMaidTray": return InventoryIsItemInList(C, "ItemMisc", ["WoodenMaidTray", "WoodenMaidTrayFull"]) ? "CannotBeUsedWhileServingDrinks" : "";
        case "CanBeCeilingTethered": return InventoryHasItemInAnyGroup(C, ["ItemArms", "ItemTorso", "ItemTorso2", "ItemPelvis"]) ? "" : "AddItemsToUse";

        // Checks for body
		case "HasBreasts": return !InventoryIsItemInList(C, "BodyUpper", ["XLarge", "Large", "Normal", "Small"]) ? "MustHaveBreasts" : "";
		case "HasFlatChest": return !InventoryIsItemInList(C, "BodyUpper", ["FlatSmall", "FlatMedium"]) ? "MustHaveFlatChest" : "";

		// Checks for genitalia
		case "HasVagina": return !InventoryIsItemInList(C, "Pussy", ["Pussy1", "Pussy2", "Pussy3"]) ? "MustHaveVagina" : "";
		case "HasPenis": return !InventoryIsItemInList(C, "Pussy", ["Penis"]) ? "MustHavePenis" : "";
		case "CanHaveErection": {
			if (!InventoryIsItemInList(C, "Pussy", ["Penis"]))
				return "MustHavePenis";
			if (C.HasEffect("Chaste"))
				return "CantHaveErection";
			return "";
		}
		case "CanBeLimp": {
			if (!InventoryIsItemInList(C, "Pussy", ["Penis"]))
				return "MustHavePenis";
			if (C.HasEffect("ForcedErection"))
				return "CantBeLimp";
			return "";
		}

		// Checks for chastity cages, in case of penis protruding items.
		case "NoChastityCage": return InventoryIsItemInList(C, "ItemVulva", ["TechnoChastityCage", "PlasticChastityCage1", "PlasticChastityCage2", "FlatChastityCage", "ChastityPouch", "Ballspreader"]) ? "MustRemoveChastityCage" : "";
		case  "NoErection": return C.HasEffect("ForcedErection") ? "MustNotHaveForcedErection" : "";

        // Ensure crotch is empty
		case "VulvaEmpty": return (InventoryGet(C, "ItemVulva") != null) ? "MustFreeVulvaFirst" : "";
		case "ClitEmpty": return ((InventoryGet(C, "ItemVulvaPiercings") != null)) ? "MustFreeClitFirst" : "";
		case "ButtEmpty": return ((InventoryGet(C, "ItemButt") != null)) ? "MustFreeButtFirst" : "";

        // Layered Gags, prevent gags from being equipped over other gags they are incompatible with
		case "GagUnique": return InventoryPrerequisiteConflicts.GagPrerequisite(C, ["GagFlat", "GagCorset", "GagUnique"], asset);
		case "GagCorset": return InventoryPrerequisiteConflicts.GagPrerequisite(C, ["GagCorset"], asset);

		// There's something in the mouth that's too large to allow that item on
		case "NotProtrudingFromMouth": return InventoryPrerequisiteConflicts.GagEffect(C, ["ProtrudingMouth"], asset, { errMessage: "CannotBeUsedOverGag" });

        case "NeedsNippleRings": return !InventoryIsItemInList(C, "ItemNipplesPiercings", ["RoundPiercing"]) ? "NeedsNippleRings" : "";
		case "CanAttachMittens": return !CharacterHasItemWithAttribute(C, "CanAttachMittens") ? "CantAttachMittens" : "";
		case "NeedsChestHarness": return !CharacterHasItemWithAttribute(C, "IsChestHarness") ? "NeedsChestHarness" : "";
		case "NeedsHipHarness": return !CharacterHasItemWithAttribute(C, "IsHipHarness") ? "NeedsHipHarness" : "";

		// Returns no message, indicating that all prerequisites are fine
		case "GagFlat": return "";
        default: return "";
    }
}

// This check/ignore if a worn items is blocking this option, to prevent a state where you can't remove items (blocked)
// Details: So, InventoryGroupIsBlocked will check if any items blocks the selectedSlot.
//      The issue with InventoryGroupIsBlocked is, we still want to be able to equip an item on a blocked slot/group when ignoreRequirement=true.
//      Example: If Player Wear a Closed Chastity Belt, we still want to be able to add vibrator/plug/peircing, which would be blocked by InventoryGroupIsBlocked.
//      And now that's why this check is needed, to prevent an impossible to remove state.
//      The trick is we only check if 2 items are blocking each other, this is enough to prevent an impossible state while allowing everything else.
//      Thanks for reading.
export function checkImpossibleOption(C: Character, itemGroup: AssetGroupItemName, block: readonly AssetGroupItemName[] | undefined) {
    return C.Appearance.some((wornItem) => {
            if (wornItem.Asset.Block?.includes(itemGroup) && block?.includes(wornItem.Asset.Group.Name)) {
                //console.warn("AIChar: DEBUG: Item blocked by another item: itemGroup=" + itemGroup + " Blocked by=" + wornItem.Asset.Name);
                return true;
            }
            return false;
        });
}

// Removes whatever item currently occupies `group` on C, if any. Refuses to remove a locked item unless
// the caller (Player) is actually allowed to unlock it - InventoryRemove itself does not check locks, so
// this is what stops an AI-driven action from bypassing BC's lock enforcement.
export function removeItemFromGroup(C: Character, group: AssetGroupItemName, push: boolean): Item | undefined {
    const item = InventoryGet(C, group);
    if (!item) return undefined;

    if (item.Property?.LockedBy && !DialogCanUnlock(C, item)) {
        return undefined;
    }

    InventoryRemove(C, group, false);
    if (push) {
        ChatRoomCharacterUpdate(C);
    }
    return item;
}

/*
***** Functions to change item's properties (i.e. other options not indentified in data's options) *****
*/

// For randomize extended item
// ModularItemDataLookup[`${item.Asset.Group.Name}${item.Asset.Name}`];
// This contains all possible value in "moodule" as well as applied effect "Effect"
// module[0].Options[0].Property.Effect // Effect applied
// module[0].Options[0].Property.Block  // slot Blocked
// module[0].Options[0].Property.TypeRecord // internal variables

// Main function (also helper for addRandomRestrain())
export function randomizeExtendedItem(C: Character, item: Item, effects: EffectName[] = []) {
    switch (item.Asset.Archetype) {
        case ExtendedArchetype.TYPED:
            return randomizeExtTypedItem(C, item, effects);
        case ExtendedArchetype.MODULAR:
            return randomizeExtModularItem(C, item, effects);
        case ExtendedArchetype.VIBRATING:
            return randomizeExtVibratorItem(C, item, effects);
    }
    return false;
}

// Helper for randomizeExtendedItem()
export function randomizeExtTypedItem(C: Character, item: Item, effects: EffectName[] = []): boolean {
    // Mostly copied from TypedItemSetRandomOption implementation
    const typedData = TypedItemDataLookup[`${item.Asset.Group.Name}${item.Asset.Name}`];
    //console.log("AIChar: randomizeExtTypedItem: typedData: ", typedData);

    // Handle special properties if any
    changeEditableProperty(C, item, typedData);

    // Avoid limited options
    let typedAvailableOptions = typedData.options.filter(o => {
        //return (InventoryCheckLimitedPermission(C, item, `${typedData.name}${o.Property.TypeRecord[typedData.name]}`));
        return (!InventoryBlockedOrLimited(C, item, `${typedData.name}${o.Property.TypeRecord[typedData.name]}`));
    });

    // filter to only includes effects if needed
    if (effects.length > 0) {
        typedAvailableOptions = typedAvailableOptions.filter(o => {
            if (o.Property.Effect && o.Property.Effect.length > 0) {
                return o.Property.Effect.some(item => effects.includes(item));
            } else {
                return false;
            }
        });
    }

    // This check/filter if a worn item is blocking this option, to prevent a state where you can't remove items (blocked)
    typedAvailableOptions = typedAvailableOptions.filter(o => {
        if (checkImpossibleOption(C, item.Asset.Group.Name as AssetGroupItemName, o.Property.Block)) {
            return false;
        }
        return true;
    });

    if (typedAvailableOptions.length === 0) {
        return false;
    }
    //console.log("AIChar: randomizeExtTypedItem: availableOptions: ", typedAvailableOptions);

    // Select next item option
    let typedPreviousOption = TypedItemFindPreviousOption(typedData, item);

    let typedNewOption = CommonRandomItemFromList(typedPreviousOption, typedAvailableOptions);
    if (!typedNewOption) {
        return false;
    }

    // Update item
    ExtendedItemSetOption(typedData, C, item, typedNewOption, typedPreviousOption, false, false);
    return true;
}

// Helper for randomizeExtendedItem()
export function randomizeExtVibratorItem(C: Character, item: Item, effects: EffectName[] = []): boolean {
    const vibratorData = VibratorModeDataLookup[`${item.Asset.Group.Name}${item.Asset.Name}`];
    //console.log("AIChar: randomizeExtVibratorItem: VIBRATING: vibratorData: ", vibratorData);

    // Handle additional properties if any
    changeEditableProperty(C, item, vibratorData);

    // Avoid limited options
    let vibratorAvailableOptions = vibratorData.options.filter(o => {
        return (!InventoryBlockedOrLimited(C, item, `${vibratorData.name}${o.Property.TypeRecord[vibratorData.name]}`));
    });
    // filter to only includes effects if needed
    if (effects.length > 0) {
        vibratorAvailableOptions = vibratorAvailableOptions.filter(o => {
            if (o.Property.Effect && o.Property.Effect.length > 0) {
                return o.Property.Effect.some(item => effects.includes(item));
            } else {
                return false;
            }
        });
    }

    // This check/filter if a worn item is blocking this option, to prevent a state where you can't remove items (blocked)
    vibratorAvailableOptions = vibratorAvailableOptions.filter(o => {
        if (checkImpossibleOption(C, item.Asset.Group.Name as AssetGroupItemName, o.Property.Block)) {
            return false;
        }
        return true;
    });

    if (vibratorAvailableOptions.length === 0) {
        return false;
    }
    //console.log("AIChar: randomizeExtVibratorItem: availableOptions: ", vibratorAvailableOptions);

    let vibratorOptionIndex = Math.floor(Math.random() * vibratorAvailableOptions.length);
    let vibratorNewOption = vibratorAvailableOptions[vibratorOptionIndex].Name;
    if (!vibratorNewOption) {
        return false;
    }

    // Update item
    //console.log("AIChar: randomizeExtVibratorItem: VIBRATING: vibratorNewOption: ", vibratorNewOption);
    VibratorModeSetOptionByName(C, item, vibratorNewOption);
    return true;
}

// Helper for randomizeExtendedItem()
export function randomizeExtModularItem(C: Character, item: Item, effects: EffectName[] = []): boolean {
    let ret = false;
    const modularData = ModularItemDataLookup[`${item.Asset.Group.Name}${item.Asset.Name}`];
    //console.log("AIChar: randomizeExtModularItem: modularData: ", modularData);

    // Handle special properties that can be changed
    if (geEditablePropertyInBaseline(modularData.baselineProperty).length > 0) {
        changeEditableProperty(C, item, modularData);
    }

    let randModuleList = modularData.modules;
    // If we need to force an effect, do a first pass until an effect is applied
    // Then we can rnadomize other modules freely
    let moduleToSkip: number = -1;
    if (effects.length > 0) {
        // Needed to prevent that always the same module/option is choosen for an effect
        randModuleList = CloneAndRandomizeList(randModuleList);

        for (let i = 0; i < randModuleList.length; i++) {
            let modularModule = randModuleList[i];
            if (!modularModule) {
                console.warn("AIChar: Couldn't find modularModule with randModuleList.length=", randModuleList.length, " i=", i);
                continue;
            }
            if (randomizeModuleOption(C, item, modularData, modularModule, i, effects)) {
                moduleToSkip = i; // Save index to skip later and leave the loop
                break;
            }
        }
    }

    // Randomize everything without effects
    for (let i = 0; i < randModuleList.length; i++) {
        if (moduleToSkip == i) { // Skip if module already handled
            continue;
        }

        let modularModule = randModuleList[i];
        if (!modularModule) {
            console.warn("AIChar: Couldn't find modularModule with randModuleList.length=", randModuleList.length, " i=", i);
            continue;
        }
        randomizeModuleOption(C, item, modularData, modularModule, i, []);
    }
    return ret;
}

// Helper for randomizeExtModularItem()
// if effects is not empty, will only select an option that include this effect
export function randomizeModuleOption(C: Character, item: Item, modularData: ModularItemData, modularModule: ModularItemModule, moduleIndex: number, effects: EffectName[] = []): boolean {
    // get previous option
    let itemTypeRecord: TypeRecord | undefined | null = item.Property?.TypeRecord;
    if (!itemTypeRecord)
        itemTypeRecord = null;
    let modularCurrentModuleValues = ModularItemParseCurrent(modularData, itemTypeRecord/*DialogFocusItem.Property.TypeRecord*/);
    let modularPreviousOption = modularModule.Options[modularCurrentModuleValues[moduleIndex]];
    if (!modularPreviousOption) {
        console.warn("AIChar: randomizeModuleOption: Couldn't find modularPreviousOption with modularCurrentModuleValues=", modularCurrentModuleValues, " and moduleIndex=", moduleIndex);
        return false;
    }

    // Avoid limited options
    let moduleAvailableOptions = modularModule.Options.filter(o => {
        //return (InventoryCheckLimitedPermission(C, item, o.Name));
        return (!InventoryBlockedOrLimited(C, item, o.Name));
    });
    // filter to only includes effects if needed
    if (effects.length > 0) {
        moduleAvailableOptions = moduleAvailableOptions.filter(o => {
            if (o.Property.Effect && o.Property.Effect.length > 0) {
                return o.Property.Effect.some(item => effects.includes(item));
            } else {
                return false;
            }
        });
    }

    // This check/filter if a worn item is blocking this option, to prevent a state where you can't remove items (blocked)
    moduleAvailableOptions = moduleAvailableOptions.filter(o => {
        if (checkImpossibleOption(C, item.Asset.Group.Name as AssetGroupItemName, o.Property.Block)) {
            return false;
        }
        return true;
    });

    if (moduleAvailableOptions.length === 0) {
        return false;
    }
    //console.log("AIChar: randomizeModuleOption: availableOptions: ", moduleAvailableOptions);

    // select a random option
    let randomIndex = Math.floor(Math.random() * moduleAvailableOptions.length);
    let modularNewOption = moduleAvailableOptions[randomIndex];
    if (!modularNewOption) {
        console.warn("AIChar: randomizeModuleOption: Couldn't find modularNewOption with moduleAvailableOptions.length=", moduleAvailableOptions.length, " randomIndex=", randomIndex);
        return false;
    }
    //console.log("AIChar: randomizeModuleOption: modularNewOption: ", modularNewOption);

    // set new option
    ExtendedItemSetOption(modularData, C, item, modularNewOption, modularPreviousOption, true, true);
    return true;
}


// Helper for other randomizeExt*Item() func
// Change specific properties that are part of the options of an item
// This is based on itemData.baselineProperty that provide us all special proerties of an item
// change only one Property for now
export function changeEditableProperty(C: Character, item: Item, itemData: TypedItemData | ModularItemData | VibratingItemData): boolean {
    let newProperty: ItemProperties | undefined = CommonCloneDeep(item.Property);;
    let propertyChanged: boolean = false;
    if (!item.Property || !newProperty) {
        console.warn("AIChar: changeEditableProperty: item.Property or newProperty is undefined !");
        return false;
    }

    // Get all the item's property that we can modify
    // EditableProperty is our handcrafted list of specific properties that we can modifiy
    let existingProperty: string[] = geEditablePropertyInBaseline(itemData.baselineProperty);
    if (existingProperty.length <= 0) {
        return false;
    }

    let selectedProperty: string | undefined = undefined;
    let newValuestr: any = undefined;
    if (existingProperty.length > 0) {
        //console.log("AIChar: changeEditableProperty: existingProperty: ", existingProperty);
        let maxRandom = existingProperty.length;
        let propertyIndex = Math.floor(Math.random() * maxRandom);
        selectedProperty = existingProperty[propertyIndex];

        // References of the variable types of all editable properties
        //PunishActivity: [false, true],
        //PunishOrgasm: [false, true],
        //PunishStandup: [false, true],
        //PunishStruggle: [false, true],
        //PunishStruggleOther: [false, true],
        //AutoPunish: [0, 1, 2, 3],
        //PunishSpeech: [0, 1, 2, 3],
        //PunishProhibitedSpeech: [0, 1, 2, 3],
        //PunishRequiredSpeech: [0, 1, 2, 3],
        //TriggerValues: [""], // DISABLED for now
        //PunishProhibitedSpeechWords: [""], // DISABLED for now
        //PunishRequiredSpeechWord: [""] // DISABLED for now

        // boolean properties
        if (["PunishActivity", "PunishOrgasm", "PunishStandup", "PunishStruggle", "PunishStruggleOther"].includes(selectedProperty)) {
            if (selectedProperty in item.Property && getItemPropertyValueFromObject(item.Property, selectedProperty)) {
                newProperty = setItemPropertyValue(newProperty, selectedProperty, false);
                newValuestr = "false";
            }
            else {
                newProperty = setItemPropertyValue(newProperty, selectedProperty, true);
                newValuestr = "true";
            }
            propertyChanged = true;
        }
        // 0 | 1 | 2 | 3 properties
        else if (["AutoPunish", "PunishSpeech", "PunishProhibitedSpeech", "PunishRequiredSpeech"].includes(selectedProperty)) {
            let maxRandom = 4;
            let randNumber = Math.floor(Math.random() * maxRandom);
            newProperty = setItemPropertyValue(newProperty, selectedProperty, randNumber);
            newValuestr = randNumber.toString();
            // Special case when enabling the speech features (only used for the Futuristic Training belt afaik)
            // In that case we just make sure the default word list is included in the item's properties
            /*if (selectedProperty == "PunishProhibitedSpeech" &&  itemData.baselineProperty?.PunishProhibitedSpeechWords) {
                newProperty = this.setItemPropertyValue(newProperty, "PunishProhibitedSpeechWords", itemData.baselineProperty.PunishProhibitedSpeechWords);
            }
            else if (selectedProperty == "PunishRequiredSpeech" &&  itemData.baselineProperty?.PunishRequiredSpeechWord) {
                newProperty = this.setItemPropertyValue(newProperty, "PunishRequiredSpeechWord", itemData.baselineProperty.PunishRequiredSpeechWord);
            }*/
            propertyChanged = true;
        }
        /*else if (selectedProperty == "TriggerValues" &&  itemData.baselineProperty?.TriggerValues) {
            let newTriggerValues = this.randomizeTriggerValues(itemData.baselineProperty.TriggerValues);
            if (newTriggerValues) {
                newProperty = this.setItemPropertyValue(newProperty, "TriggerValues", newTriggerValues);
            }
            else {
                newProperty = this.setItemPropertyValue(newProperty, "TriggerValues", itemData.baselineProperty.TriggerValues);
            }
            newValuestr = "<hidden>";
            selectedProperty = "voice trigger words";
            propertyChanged = true;
        }*/
    }
    else {
        console.warn("AIChar: changeEditableProperty: existingProperty is empty: ", existingProperty);
    }

    if (propertyChanged) {
        // Update item
        ExtendedItemSetProperty(C, item, item.Property, newProperty, true, true);
        // Idk why but this AssetTextGet almost always fail to retreive the correct text.
        // And because the string to retreive the asset's text don't follow any logics, we probably cannot do better
        let propertyName = AssetTextGet(item.Asset.Name + selectedProperty) ?? selectedProperty;
        if (propertyName.includes("MISSING")) {
            propertyName = selectedProperty ?? "unknown property";
        }
        return true;
    }
    return false;
}

// return a list of properties applicable to this item
export function geEditablePropertyInBaseline(baselineProperty: PropertiesNoArray.Item | null | undefined): string[] {
    if (!baselineProperty) {
        return [];
    }
    // editableProperty are others options that are not part of an extended item's options such as chechbox / voice command trigger word
    let editableProperty = [
        "AutoPunish",
        "PunishActivity",
        "PunishOrgasm",
        "PunishSpeech",
        "PunishStandup",
        "PunishStruggle",
        "PunishStruggleOther",
    //    "TriggerValues",
        "PunishProhibitedSpeech",
        "PunishRequiredSpeech",
    //    "PunishProhibitedSpeechWords",
    //    "PunishRequiredSpeechWord"
    ]

    let existingProperty: string[] = [];
    if (baselineProperty) {
        for (let property of editableProperty) {
            if (property in baselineProperty) {
                existingProperty.push(property);
            }
        }
    }
    return existingProperty;
}

// Workaround to bypass TS custom type
export function getItemPropertyValueFromObject(obj: PropertiesNoArray | ItemProperties, property: string) {
    switch (property) {
        case "AutoPunish":
            return obj.AutoPunish;
        case "PunishActivity":
            return obj.PunishActivity;
        case "PunishOrgasm":
            return obj.PunishOrgasm;
        case "PunishSpeech":
            return obj.PunishSpeech;
        case "PunishStandup":
            return obj.PunishStandup;
        case "PunishStruggle":
            return obj.PunishStruggle;
        case "PunishStruggleOther":
            return obj.PunishStruggleOther;
        case "TriggerValues":
            return obj.TriggerValues;
        case "PunishProhibitedSpeech":
            return obj.PunishProhibitedSpeech;
        case "PunishRequiredSpeech":
            return obj.PunishRequiredSpeech;
        case "PunishProhibitedSpeechWords":
            return obj.PunishProhibitedSpeechWords;
        case "PunishRequiredSpeechWord":
            return obj.PunishRequiredSpeechWord;
        default:
            return undefined;
    };
}

// Workaround to bypass TS custom type
export function setItemPropertyValue(obj: ItemProperties, property: string, value: any) {
    switch (property) {
        case "AutoPunish":
            obj.AutoPunish = value;
            break;
        case "PunishActivity":
            obj.PunishActivity = value;
            break;
        case "PunishOrgasm":
            obj.PunishOrgasm = value;
            break;
        case "PunishSpeech":
            obj.PunishSpeech = value;
            break;
        case "PunishStandup":
            obj.PunishStandup = value;
            break;
        case "PunishStruggle":
            obj.PunishStruggle = value;
            break;
        case "PunishStruggleOther":
            obj.PunishStruggleOther = value;
            break;
        case "TriggerValues":
            obj.TriggerValues = value;
            break;
        case "PunishProhibitedSpeech":
            obj.PunishProhibitedSpeech = value;
            break;
        case "PunishRequiredSpeech":
            obj.PunishRequiredSpeech = value;
            break;
        case "PunishProhibitedSpeechWords":
            obj.PunishProhibitedSpeechWords = value;
            break;
        case "PunishRequiredSpeechWord":
            obj.PunishRequiredSpeechWord = value;
            break;
    };
    return obj;
}


export type PadlockType = "MetalPadlock" | "TimerPadlock" | "PasswordPadlock";
export type ItemCategoryName = "Gags" | "Arms" | "Legs" | "Collars" | "Sensory" | "Body" | "Chastity" | "Toys" | "Devices";
export type AllowedPoseName = "Kneel" | "Stand" | "LegsClosed" | "LegsOpen" | "Spread" | "AllFours" | "Hogtie";
export interface LockItemOptions {
    lockType?: PadlockType;
    timerMinutes?: number;
    password?: string;
    hint?: string;
}

export interface ItemCategoryDefinition {
    name: string;
    description: string;
    primarySlots: any[];
    secondarySlots: any[];
}

export const ITEM_CATEGORIES: Record<ItemCategoryName, ItemCategoryDefinition> = {
    Gags: { name: "Gags", description: "Mouth restraints, gags", primarySlots: ["ItemMouth"], secondarySlots: ["ItemMouth2", "ItemMouth3"] },
    Arms: { name: "Arms", description: "Armbinders, cuffs, ropes", primarySlots: ["ItemArms"], secondarySlots: ["ItemHands"] },
    Legs: { name: "Legs", description: "Legbinders, ankle cuffs", primarySlots: ["ItemLegs"], secondarySlots: ["ItemFeet", "ItemBoots"] },
    Collars: { name: "Collars", description: "Collars and leashes", primarySlots: ["ItemNeck"], secondarySlots: ["ItemNeckRestraints", "ItemNeckAccessories"] },
    Sensory: { name: "Sensory", description: "Blindfolds, hoods, earmuffs", primarySlots: ["ItemHead"], secondarySlots: ["ItemHood", "ItemEars", "ItemNose"] },
    Body: { name: "Body", description: "Harnesses, corsets, belts", primarySlots: ["ItemTorso", "ItemPelvis"], secondarySlots: ["ItemBreast"] },
    Chastity: { name: "Chastity", description: "Chastity belts and bras", primarySlots: ["ItemPelvis", "ItemVulva", "ItemVulvaPiercings", "ItemBreast"], secondarySlots: [] },
    Toys: { name: "Toys", description: "Vibrators, plugs, dildos", primarySlots: ["ItemVulva", "ItemButt"], secondarySlots: ["ItemNipples", "ItemNipplesPiercings"] },
    Devices: { name: "Devices", description: "Shock collars, remote triggers", primarySlots: ["ItemNeckAccessories"], secondarySlots: [] },
};

function describeItemMechanicalEffects(asset: Asset, isLayer: boolean) { return ""; }

export function getAvailableItemsForCategories(target: Character, categoryNames: ItemCategoryName[]): string {
    const blocks: string[] = [];
    for (const catName of categoryNames) {
        const catDef = ITEM_CATEGORIES[catName];
        if (!catDef) continue;
        const catLines: string[] = [];
        const seenNames = new Set<string>();
        
        for (const slot of catDef.primarySlots) {
            const currentItem = InventoryGet(target, slot);
            if (currentItem) {
                catLines.push(`  * Slot ${slot} occupied: ${currentItem.Asset.Description || currentItem.Asset.Name}`);
            } else if (!InventoryGroupIsBlocked(target, slot)) {
                const available = getItemListByGroup(target, slot).sort(() => Math.random() - 0.5);
                for (const asset of available) {
                    const desc = asset.Description || asset.Name;
                    if (!seenNames.has(desc)) { seenNames.add(desc); catLines.push(`  - ${desc}`); }
                }
            }
        }
        
        for (const slot of catDef.secondarySlots) {
            if (!InventoryGroupIsBlocked(target, slot) && !InventoryGet(target, slot)) {
                const available = getItemListByGroup(target, slot).sort(() => Math.random() - 0.5);
                for (const asset of available) {
                    const desc = asset.Description || asset.Name;
                    if (!seenNames.has(desc)) { seenNames.add(desc); catLines.push(`  - ${desc}`); }
                }
            }
        }
        if (catLines.length > 0) blocks.push(`Category: ${catName}:\n` + catLines.join("\n"));
    }
    return blocks.length > 0 ? blocks.join("\n\n") : "No items available.";
}

export function equipBatchItems(target: Character, items: string[], options?: LockItemOptions): { equipped: Item[]; failed: string[] } {
    const locked = !!options?.lockType;
    const lockType = options?.lockType;
    const equipped: Item[] = [];
    const failed: string[] = [];
    
    for (const itemName of items) {
        const clean = itemName.trim().toLowerCase();
        let assetMatch: Asset | undefined;
        let groupMatch: AssetGroup | undefined;
        
        for (const G of AssetGroup) {
            if (!G.IsRestraint && !G.IsItem) continue;
            for (const A of Asset) {
                if (A.Group.Name === G.Name && (A.Name.toLowerCase() === clean || (A.Description && A.Description.toLowerCase() === clean))) {
                    if (InventoryAllow(target, A)) {
                        assetMatch = A;
                        groupMatch = G;
                        break;
                    }
                }
            }
            if (assetMatch) break;
        }
        
        if (assetMatch && groupMatch) {
            InventoryWear(target, assetMatch.Name, groupMatch.Name);
            const item = InventoryGet(target, groupMatch.Name);
            if (item) {
                if (locked && item.Asset.AllowLock) {
                    const lock = lockType || "MetalPadlock";
                    let member = Player.MemberNumber;
                    InventoryLock(target, item, lock, member as any);
                    if (lock === "TimerPadlock" && options?.timerMinutes) {
                        item.Property = item.Property || {};
                        item.Property.RemoveTimer = Math.round(CurrentTime + options.timerMinutes * 60000);
                    } else if (lock === "PasswordPadlock" && options?.password) {
                        item.Property = item.Property || {};
                        item.Property.Password = options.password.toUpperCase();
                        if (options.hint) item.Property.Hint = options.hint;
                    }
                }
                equipped.push(item);
            } else {
                failed.push(itemName);
            }
        } else {
            failed.push(itemName);
        }
    }
    if (equipped.length > 0) {
        CharacterRefresh(target);
        ChatRoomCharacterUpdate(target);
    }
    return { equipped, failed };
}

export function removeBatchItems(target: Character, itemsOrCategories: string[]): { removed: Item[]; failed: string[] } {
    const removed: Item[] = [];
    const failed: string[] = [];
    for (const identifier of itemsOrCategories) {
        const cleanLower = identifier.trim().toLowerCase();
        const catKey = (Object.keys(ITEM_CATEGORIES) as ItemCategoryName[]).find(k => k.toLowerCase() === cleanLower);
        if (catKey) {
            const cat = ITEM_CATEGORIES[catKey];
            const allSlots = cat.primarySlots.concat(cat.secondarySlots);
            for (const slot of allSlots) {
                const item = removeItemFromGroup(target, slot, false);
                if (item) removed.push(item);
            }
            continue;
        }
        let matched = false;
        for (const item of target.Appearance) {
            if (!item.Asset) continue;
            if (item.Asset.Name.toLowerCase() === cleanLower || (item.Asset.Description && item.Asset.Description.toLowerCase() === cleanLower)) {
                if (!item.Property?.LockedBy) {
                    removeItemFromGroup(target, item.Asset.Group.Name as any, false);
                    removed.push(item);
                    matched = true;
                }
            }
        }
        if (!matched) failed.push(identifier);
    }
    if (removed.length > 0) {
        CharacterRefresh(target);
        ChatRoomCharacterUpdate(target);
    }
    return { removed, failed };
}

export function lockWornItems(target: Character, itemsOrCategories: string[], options?: LockItemOptions): { locked: Item[]; failed: string[] } {
    const lockType = options?.lockType;
    const locked: Item[] = [];
    const failed: string[] = [];
    for (const identifier of itemsOrCategories) {
        const clean = identifier.trim().toLowerCase();
        for (const item of target.Appearance) {
            if (!item.Asset) continue;
            const matchesName = item.Asset.Name.toLowerCase() === clean || (item.Asset.Description && item.Asset.Description.toLowerCase() === clean);
            const catKey = (Object.keys(ITEM_CATEGORIES) as ItemCategoryName[]).find(k => k.toLowerCase() === clean);
            const matchesCategory = catKey && (ITEM_CATEGORIES[catKey].primarySlots.includes(item.Asset.Group.Name as any) || ITEM_CATEGORIES[catKey].secondarySlots.includes(item.Asset.Group.Name as any));
            if (matchesName || matchesCategory) {
                if (item.Asset.AllowLock && !item.Property?.LockedBy) {
                    const lock = lockType || "MetalPadlock";
                    InventoryLock(target, item, lock, Player.MemberNumber as any);
                    if (lock === "TimerPadlock" && options?.timerMinutes) {
                        item.Property = item.Property || {};
                        item.Property.RemoveTimer = Math.round(CurrentTime + options.timerMinutes * 60000);
                    }
                    locked.push(item);
                }
            }
        }
    }
    if (locked.length > 0) { CharacterRefresh(target); ChatRoomCharacterUpdate(target); }
    return { locked, failed };
}

export function unlockWornItems(target: Character, itemsOrCategories: string[]): { unlocked: Item[]; failed: string[] } {
    const unlocked: Item[] = [];
    const failed: string[] = [];
    for (const identifier of itemsOrCategories) {
        const clean = identifier.trim().toLowerCase();
        for (const item of target.Appearance) {
            if (!item.Asset) continue;
            const matchesName = item.Asset.Name.toLowerCase() === clean || (item.Asset.Description && item.Asset.Description.toLowerCase() === clean);
            const catKey = (Object.keys(ITEM_CATEGORIES) as ItemCategoryName[]).find(k => k.toLowerCase() === clean);
            const matchesCategory = catKey && (ITEM_CATEGORIES[catKey].primarySlots.includes(item.Asset.Group.Name as any) || ITEM_CATEGORIES[catKey].secondarySlots.includes(item.Asset.Group.Name as any));
            if (matchesName || matchesCategory) {
                if (item.Property?.LockedBy) {
                    InventoryUnlock(target, item.Asset.Group.Name as any);
                    unlocked.push(item);
                }
            }
        }
    }
    if (unlocked.length > 0) { CharacterRefresh(target); ChatRoomCharacterUpdate(target); }
    return { unlocked, failed };
}

export function setCharacterPose(target: Character, pose: AllowedPoseName): { success: boolean; poseName: string } {
    if (typeof CharacterSetActivePose === "function") {
        CharacterSetActivePose(target, pose as any);
        CharacterRefresh(target);
        ChatRoomCharacterUpdate(target);
    }
    return { success: true, poseName: pose };
}

export function stripCharacter(target: Character, layer: "underwear" | "naked"): { stripped: boolean; description: string } {
    if (layer === "naked") {
        CharacterNaked(target);
    } else {
        CharacterUnderwear(target, target.Appearance as any);
    }
    CharacterRefresh(target);
    ChatRoomCharacterUpdate(target);
    return { stripped: true, description: layer === "naked" ? "completely naked" : "to their underwear" };
}

export function changeVibrators(target: Character, direction: "up" | "down" | "max" | "off"): Item[] {
    const changed: Item[] = [];
    if (!target.Appearance) return changed;
    for (const item of target.Appearance) {
        const isVibrator = item.Asset.Effect?.includes("Vibrating") || (item.Property && typeof (item.Property as any).Intensity === "number");
        if (isVibrator) {
            if (!item.Property) item.Property = {};
            if (typeof (item.Property as any).Intensity !== "number") {
                (item.Property as any).Intensity = -1;
            }
            let current = (item.Property as any).Intensity as number;
            let changedThis = false;
            if (direction === "off" && current !== -1) { (item.Property as any).Intensity = -1; changedThis = true; }
            else if (direction === "max" && current !== 3) { (item.Property as any).Intensity = 3; changedThis = true; }
            else if (direction === "up" && current < 3) { (item.Property as any).Intensity = current === -1 ? 0 : current + 1; changedThis = true; }
            else if (direction === "down" && current > -1) { (item.Property as any).Intensity = current - 1; changedThis = true; }
            if (changedThis) {
                if ((item.Property as any).Intensity === -1) {
                    if (item.Property.Effect) {
                        const idx = item.Property.Effect.indexOf("Vibrating");
                        if (idx > -1) item.Property.Effect.splice(idx, 1);
                    }
                } else {
                    if (!item.Property.Effect) item.Property.Effect = [];
                    if (!item.Property.Effect.includes("Vibrating")) item.Property.Effect.push("Vibrating");
                }
                changed.push(item);
            }
        }
    }
    if (changed.length > 0) { CharacterRefresh(target); ChatRoomCharacterUpdate(target); }
    return changed;
}

export interface MainActionDefinition {
    name: string;
    bcActivity: string;
    defaultGroup: AssetGroupItemName;
    description: string;
    pastTense: string;
}

const MAIN_ACTIONS: Record<string, MainActionDefinition> = {
    pet: { name: "Pet", bcActivity: "Pet", defaultGroup: "ItemHead", description: "", pastTense: "petted" },
    caress: { name: "Caress", bcActivity: "Caress", defaultGroup: "ItemHead", description: "", pastTense: "caressed" },
    kiss: { name: "Kiss", bcActivity: "Kiss", defaultGroup: "ItemHead", description: "", pastTense: "kissed" },
    cuddle: { name: "Cuddle", bcActivity: "Cuddle", defaultGroup: "ItemArms", description: "", pastTense: "cuddled" },
    tickle: { name: "Tickle", bcActivity: "Tickle", defaultGroup: "ItemTorso", description: "", pastTense: "tickled" },
    pinch: { name: "Pinch", bcActivity: "Pinch", defaultGroup: "ItemBreast", description: "", pastTense: "pinched" },
    bite: { name: "Bite", bcActivity: "Bite", defaultGroup: "ItemNeck", description: "", pastTense: "bit" },
    lick: { name: "Lick", bcActivity: "Lick", defaultGroup: "ItemHead", description: "", pastTense: "licked" },
    slap: { name: "Slap", bcActivity: "Slap", defaultGroup: "ItemHead", description: "", pastTense: "slapped" },
    spank: { name: "Spank", bcActivity: "Spank", defaultGroup: "ItemButt", description: "", pastTense: "spanked" },
};

export function performCharacterAction(target: Character, actionName: string): { success: boolean; description: string; activityRan: boolean } {
    const key = actionName.toLowerCase().replace(/[\s_-]/g, "");
    const actionDef = MAIN_ACTIONS[key];
    if (!actionDef) return { success: false, description: `*Action "${actionName}" not recognized.*`, activityRan: false };
    
    let activityRan = false;
    if (typeof ActivityRun === "function" && typeof ActivityFemale3DCG !== "undefined") {
        const act = ActivityFemale3DCG.find((a: any) => a.Name === actionDef.bcActivity);
        if (act) {
            let targetGroupCandidate = actionDef.defaultGroup;
            if (act.Target && act.Target.length > 0 && !act.Target.includes(actionDef.defaultGroup as any)) {
                targetGroupCandidate = act.Target[0] as AssetGroupItemName;
            }
            const targetGroup = typeof AssetGroup !== "undefined" ? AssetGroup.find((g: any) => g.Name === targetGroupCandidate) : undefined;
            if (targetGroup) {
                try {
                    ActivityRun(Player, target, targetGroup as any, { Activity: act, Group: targetGroup.Name as any }, true);
                    activityRan = true;
                } catch (err) {}
            }
        }
    }
    const targetName = (target.Name || "the target");
    const actorName = (Player.Name || "Aze");
    if (!activityRan) {
        return { success: true, description: `*${actorName} ${actionDef.pastTense} ${targetName}.*`, activityRan: false };
    }
    return { success: true, description: `*${actorName} ${actionDef.pastTense} ${targetName}.*`, activityRan: true };
}
