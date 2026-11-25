import StorageManager from "./StorageManager";
import { CloneAndRandomizeList, isCharacterNakedAdv, isClothe, isCosplay, isItem, stripNakedCharacterAdv } from "./utility";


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
export type ItemCategoryName = "Gags" | "Arms" | "Legs" | "Collars" | "Sensory" | "Body" | "Chastity" | "Toys" | "Devices" | "Furniture" | "Handheld";
export type ItemThemeName = "leather" | "latex" | "rope" | "futuristic" | "metal" | "petplay" | "plush" | "medical" | "wooden" | "chain" | "bondage";
export type AllowedPoseName = "Kneel" | "Stand" | "LegsClosed" | "LegsOpen" | "Spread" | "AllFours" | "Hogtie";

export interface LockItemOptions {
    lockType?: PadlockType;
    timerMinutes?: number;
    password?: string;
    hint?: string;
}

export interface EquipItemRequest {
    category?: ItemCategoryName;
    hint?: string;
}

export type EquipIntensityMode = "normal" | "strict" | "random";

export interface ResolveEquipOptions extends LockItemOptions {
    theme?: ItemThemeName;
    recentItemNames?: string[];
    intensity?: EquipIntensityMode;
}

export interface ItemCategoryDefinition {
    name: string;
    description: string;
    primarySlots: AssetGroupItemName[];
    secondarySlots: AssetGroupItemName[];
}

export const ITEM_CATEGORIES: Record<ItemCategoryName, ItemCategoryDefinition> = {
    Gags: { name: "Gags", description: "Mouth restraints, gags", primarySlots: ["ItemMouth"], secondarySlots: ["ItemMouth2", "ItemMouth3"] },
    Arms: { name: "Arms", description: "Armbinders, cuffs, ropes", primarySlots: ["ItemArms"], secondarySlots: ["ItemHands"] },
    Legs: { name: "Legs", description: "Legbinders, ankle cuffs", primarySlots: ["ItemLegs"], secondarySlots: ["ItemFeet", "ItemBoots"] },
    Collars: { name: "Collars", description: "Collars and leashes", primarySlots: ["ItemNeck"], secondarySlots: ["ItemNeckRestraints", "ItemNeckAccessories"] },
    Sensory: { name: "Sensory", description: "Blindfolds, hoods, earmuffs", primarySlots: ["ItemHead"], secondarySlots: ["ItemHood", "ItemEars", "ItemNose"] },
    Body: { name: "Body", description: "Harnesses, corsets, belts", primarySlots: ["ItemTorso", "ItemPelvis"], secondarySlots: ["ItemTorso2", "ItemBreast"] },
    Chastity: { name: "Chastity", description: "Chastity belts and bras", primarySlots: ["ItemPelvis", "ItemVulva", "ItemVulvaPiercings", "ItemBreast"], secondarySlots: [] },
    Toys: { name: "Toys", description: "Vibrators, plugs, dildos", primarySlots: ["ItemVulva", "ItemButt"], secondarySlots: ["ItemNipples", "ItemNipplesPiercings"] },
    Devices: { name: "Devices", description: "Shock collars, remote triggers", primarySlots: ["ItemNeckAccessories"], secondarySlots: ["ItemDevices"] },
    Furniture: { name: "Furniture", description: "Cages, crosses, kennels, furniture devices", primarySlots: ["ItemDevices"], secondarySlots: [] },
    Handheld: { name: "Handheld", description: "Whips, canes, crops, paddles, feathers, wands, candles, handheld props", primarySlots: ["ItemHandheld"], secondarySlots: [] },
};

export interface ItemThemeDefinition {
    keywords: string[];
    fetishes?: FetishName[];
}

export const ITEM_THEMES: Record<ItemThemeName, ItemThemeDefinition> = {
    leather: { keywords: ["leather", "strap", "belt", "buckle", "harness", "corset", "armbinder"] },
    latex: { keywords: ["latex", "rubber", "catsuit", "glossy", "inflatable", "hood", "gasmask"], fetishes: ["Latex"] },
    rope: { keywords: ["rope", "hemp", "shibari", "knot", "cord", "twine", "hogtie"], fetishes: ["Rope"] },
    futuristic: { keywords: ["futuristic", "cyber", "scifi", "sci-fi", "tech", "visor", "electronic", "laser", "android"] },
    metal: { keywords: ["metal", "steel", "iron", "heavy", "cuff", "shackle", "manacle", "bar", "cage"], fetishes: ["Metal"] },
    petplay: { keywords: ["pet", "puppy", "kitty", "pony", "leash", "collar", "muzzle", "paw", "tail", "kennel", "bit"], fetishes: ["Pet"] },
    plush: { keywords: ["plush", "fluffy", "soft", "mitt", "bunny", "cute", "padded"] },
    medical: { keywords: ["medical", "strait", "hospital", "clinic", "surgical", "nurse", "table", "drip", "speculum"] },
    wooden: { keywords: ["wood", "wooden", "stock", "yoke", "pillory", "cross", "horse", "frame"] },
    chain: { keywords: ["chain", "chained", "shackle", "padlock", "spreader"] },
    bondage: { keywords: ["bondage", "restraint", "binder", "gag", "blindfold", "cuff"] },
};

const FRIENDLY_SLOT_ALIASES: Record<string, AssetGroupItemName[]> = {
    mouth: ["ItemMouth", "ItemMouth2", "ItemMouth3"],
    "mouth (layer 2)": ["ItemMouth2"],
    "mouth (layer 3)": ["ItemMouth3"],
    arms: ["ItemArms"],
    hands: ["ItemHands"],
    legs: ["ItemLegs"],
    feet: ["ItemFeet"],
    boots: ["ItemBoots"],
    neck: ["ItemNeck"],
    "neck restraints": ["ItemNeckRestraints"],
    "neck accessories": ["ItemNeckAccessories"],
    "head/eyes": ["ItemHead"],
    head: ["ItemHead"],
    eyes: ["ItemHead"],
    hood: ["ItemHood"],
    ears: ["ItemEars"],
    nose: ["ItemNose"],
    "pelvis/chastity": ["ItemPelvis"],
    pelvis: ["ItemPelvis"],
    torso: ["ItemTorso"],
    "harness/torso 2": ["ItemTorso2"],
    torso2: ["ItemTorso2"],
    breasts: ["ItemBreast"],
    breast: ["ItemBreast"],
    vulva: ["ItemVulva"],
    piercings: ["ItemVulvaPiercings", "ItemNipplesPiercings"],
    butt: ["ItemButt"],
    nipples: ["ItemNipples"],
    devices: ["ItemDevices", "ItemNeckAccessories"],
    furniture: ["ItemDevices"],
    handheld: ["ItemHandheld"],
    held: ["ItemHandheld"],
};

function applyPadlockToItem(target: Character, item: Item, options?: LockItemOptions): boolean {
    if (!options?.lockType || !item.Asset?.AllowLock) return false;
    const lock = options.lockType || "MetalPadlock";
    InventoryLock(target, item, lock, Player.MemberNumber as any);
    if (lock === "TimerPadlock") {
        const mins = typeof options.timerMinutes === "number" && options.timerMinutes > 0
            ? Math.min(120, Math.max(1, options.timerMinutes))
            : 15;
        item.Property = item.Property || {};
        item.Property.RemoveTimer = Math.round(CurrentTime + mins * 60000);
    } else if (lock === "PasswordPadlock") {
        const cleanPwd = (options.password || "CODE").replace(/[^a-zA-Z0-9]/g, "").slice(0, 10).toUpperCase() || "CODE";
        item.Property = item.Property || {};
        item.Property.Password = cleanPwd;
        if (options.hint) item.Property.Hint = options.hint;
    }
    return true;
}

function scoreAssetForTheme(asset: Asset, theme: ItemThemeName): number {
    const def = ITEM_THEMES[theme];
    if (!def) return 0;
    const haystack = `${asset.Name} ${asset.Description || ""}`.toLowerCase();
    let score = 0;
    for (const kw of def.keywords) {
        if (haystack.includes(kw)) score += 60;
    }
    if (def.fetishes && asset.Fetish) {
        for (const f of def.fetishes) {
            if (asset.Fetish.includes(f)) score += 80;
        }
    }
    return score;
}

/**
 * Infers the dominant restraint theme already worn by the target character, if any.
 */
export function inferTargetTheme(target: Character): ItemThemeName | undefined {
    const scores: Partial<Record<ItemThemeName, number>> = {};
    for (const item of target.Appearance) {
        if (!item.Asset || !isItem(item)) continue;
        for (const theme of Object.keys(ITEM_THEMES) as ItemThemeName[]) {
            if (theme === "bondage") continue; // too generic to infer as a specific theme
            const s = scoreAssetForTheme(item.Asset, theme);
            if (s > 0) {
                scores[theme] = (scores[theme] ?? 0) + s;
            }
        }
    }
    let bestTheme: ItemThemeName | undefined;
    let bestScore = 0;
    for (const [theme, score] of Object.entries(scores)) {
        if (score && score > bestScore) {
            bestScore = score;
            bestTheme = theme as ItemThemeName;
        }
    }
    return bestTheme;
}

/**
 * Checks whether an item is a vibrator (even if currently turned off).
 */
export function isVibratorItem(item: Item): boolean {
    if (!item?.Asset) return false;
    const prop = item.Property as any;
    if (typeof prop?.Intensity === "number") return true;
    if (typeof prop?.Mode === "string" && ["Off", "Low", "Medium", "High", "Maximum", "Random", "Escalate", "Tease", "Deny", "Edge"].includes(prop.Mode)) {
        return true;
    }
    if (item.Asset.Archetype === "vibrating") return true;
    if (item.Asset.Effect?.includes("Vibrating") || item.Asset.AllowEffect?.includes("Vibrating")) return true;
    if (prop?.Effect?.includes("Vibrating")) return true;
    return false;
}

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

/**
 * Resolves intent-based item requests (category + optional hint + optional theme) against
 * the target's full allowed BC catalog, respecting primary->secondary slot layering,
 * BC permissions/prerequisites, theme matching, and anti-repetition variety.
 */
export function resolveAndEquipItems(
    target: Character,
    requests: EquipItemRequest[],
    options?: ResolveEquipOptions
): { equipped: { item: Item; slot: AssetGroupItemName }[]; failed: string[] } {
    const equipped: { item: Item; slot: AssetGroupItemName }[] = [];
    const failed: string[] = [];

    if (typeof Player.CanInteract === "function" && !Player.CanInteract()) {
        return { equipped, failed: ["Cannot equip items while your arms/hands are bound."] };
    }

    const effectiveTheme = options?.theme ?? inferTargetTheme(target);
    const recentSet = new Set((options?.recentItemNames ?? []).map(n => n.toLowerCase()));

    for (const req of requests) {
        const catDef = req.category ? ITEM_CATEGORIES[req.category] : undefined;
        const hint = req.hint?.trim() || "";
        const hintLower = hint.toLowerCase();
        const hintTokens = hintLower.split(/[^a-z0-9]+/).filter(t => t.length >= 3);

        const candidateSlots: AssetGroupItemName[] = catDef
            ? [...catDef.primarySlots, ...catDef.secondarySlots]
            : [...restraintSlotList, "ItemDevices"];

        const freeSlots: AssetGroupItemName[] = [];
        for (const slot of candidateSlots) {
            if (!InventoryGet(target, slot) && !InventoryGroupIsBlocked(target, slot)) {
                freeSlots.push(slot);
            }
        }

        if (freeSlots.length === 0) {
            const label = req.hint ? `${req.category ?? "Item"} (${req.hint})` : (req.category ?? "Item");
            failed.push(`${label}: all matching slots are already occupied or blocked`);
            continue;
        }

        let bestChoice: { asset: Asset; slot: AssetGroupItemName; score: number } | undefined;

        for (let slotIdx = 0; slotIdx < freeSlots.length; slotIdx++) {
            const slot = freeSlots[slotIdx];
            const available = getItemListByGroup(target, slot);
            if (available.length === 0) continue;

            // Slight preference for primary/earlier slots unless a later slot has a stronger hint match.
            const slotPriorityBonus = Math.max(0, 20 - slotIdx * 5);

            for (const asset of available) {
                const nameLower = asset.Name.toLowerCase();
                const descLower = (asset.Description || "").toLowerCase();
                const haystack = `${nameLower} ${descLower}`;

                let score = slotPriorityBonus + Math.random() * 15;

                if (hintLower.length > 0) {
                    if (nameLower === hintLower || descLower === hintLower) {
                        score += 1000;
                    } else if (descLower.includes(hintLower) || nameLower.includes(hintLower)) {
                        score += 350;
                    } else if (hintTokens.length > 0) {
                        let matchedTokens = 0;
                        for (const token of hintTokens) {
                            if (haystack.includes(token)) matchedTokens++;
                        }
                        score += matchedTokens * 90;
                    }
                }

                if (effectiveTheme) {
                    score += scoreAssetForTheme(asset, effectiveTheme);
                }

                if (recentSet.has(nameLower) || (descLower && recentSet.has(descLower))) {
                    score -= 45;
                }

                if (!bestChoice || score > bestChoice.score) {
                    bestChoice = { asset, slot, score };
                }
            }
        }

        if (!bestChoice) {
            const label = req.hint ? `${req.category ?? "Item"} (${req.hint})` : (req.category ?? "Item");
            failed.push(`${label}: no allowed items available for target`);
            continue;
        }

        InventoryWear(target, bestChoice.asset.Name, bestChoice.slot);
        const worn = InventoryGet(target, bestChoice.slot);
        if (worn && worn.Asset.Name === bestChoice.asset.Name) {
            if (worn.Asset.Extended && options?.intensity && options.intensity !== "normal") {
                try {
                    const desiredEffects: EffectName[] = options.intensity === "strict"
                        ? ["Block", "GagHeavy", "GagTotal", "BlindTotal", "Chaste"]
                        : [];
                    randomizeExtendedItem(target, worn, desiredEffects);
                } catch (err) {
                    console.warn("AIChar: randomizeExtendedItem failed:", err);
                }
            }
            if (options?.lockType) {
                applyPadlockToItem(target, worn, options);
            }
            equipped.push({ item: worn, slot: bestChoice.slot });
            recentSet.add(bestChoice.asset.Name.toLowerCase());
            if (bestChoice.asset.Description) {
                recentSet.add(bestChoice.asset.Description.toLowerCase());
            }
        } else {
            const label = bestChoice.asset.Description || bestChoice.asset.Name;
            failed.push(`${label}: BC prevented equipping on ${bestChoice.slot}`);
        }
    }

    if (equipped.length > 0) {
        CharacterRefresh(target);
        ChatRoomCharacterUpdate(target);
    }

    return { equipped, failed };
}

export function equipBatchItems(target: Character, items: string[], options?: LockItemOptions): { equipped: Item[]; failed: string[] } {
    const requests: EquipItemRequest[] = items.map(hint => ({ hint }));
    const res = resolveAndEquipItems(target, requests, options);
    return {
        equipped: res.equipped.map(e => e.item),
        failed: res.failed,
    };
}

/**
 * Finds worn non-body items on `target` matching an identifier:
 * "all", a category name ("Gags"), a BC slot name ("ItemArms"), a friendly slot name ("Arms"),
 * an exact item Name/Description, or (fallback) a substring of Description/Name.
 */
function findMatchingWornItems(target: Character, identifier: string): Item[] {
    const clean = identifier.trim().toLowerCase();
    if (!clean) return [];

    const wornItems = target.Appearance.filter(item => item.Asset && isItem(item));
    if (clean === "all" || clean === "everything") {
        return wornItems;
    }

    // 1. Category match
    const catKey = (Object.keys(ITEM_CATEGORIES) as ItemCategoryName[]).find(k => k.toLowerCase() === clean);
    if (catKey) {
        const cat = ITEM_CATEGORIES[catKey];
        const slots = new Set<AssetGroupName>([...cat.primarySlots, ...cat.secondarySlots]);
        return wornItems.filter(i => slots.has(i.Asset.Group.Name));
    }

    // 2. Exact BC slot name match (e.g. "ItemArms", "ItemMouth2")
    const slotMatches = wornItems.filter(i => i.Asset.Group.Name.toLowerCase() === clean);
    if (slotMatches.length > 0) return slotMatches;

    // 3. Friendly slot alias match (e.g. "Mouth", "Head/Eyes")
    const aliasSlots = FRIENDLY_SLOT_ALIASES[clean];
    if (aliasSlots) {
        const aliasSet = new Set<AssetGroupName>(aliasSlots);
        const matches = wornItems.filter(i => aliasSet.has(i.Asset.Group.Name));
        if (matches.length > 0) return matches;
    }

    // 4. Exact item Name or Description match
    const exactMatches = wornItems.filter(i =>
        i.Asset.Name.toLowerCase() === clean ||
        (i.Asset.Description && i.Asset.Description.toLowerCase() === clean)
    );
    if (exactMatches.length > 0) return exactMatches;

    // 5. Substring fallback on Description or Name
    return wornItems.filter(i =>
        i.Asset.Name.toLowerCase().includes(clean) ||
        (i.Asset.Description && i.Asset.Description.toLowerCase().includes(clean))
    );
}

export function removeBatchItems(target: Character, itemsOrCategories: string[]): { removed: Item[]; failed: string[] } {
    const removed: Item[] = [];
    const failed: string[] = [];

    if (typeof Player.CanInteract === "function" && !Player.CanInteract()) {
        return { removed, failed: ["Cannot remove items while your arms/hands are bound."] };
    }

    // Collect all unique candidate items first, then run up to 2 passes so that removing an outer
    // blocking restraint (e.g. chastity belt) unblocks an inner item (e.g. vibrating egg) in the same batch.
    const candidates: Item[] = [];
    const seenSlots = new Set<string>();
    for (const identifier of itemsOrCategories) {
        const matches = findMatchingWornItems(target, identifier);
        if (matches.length === 0) {
            failed.push(`No worn item matching "${identifier}"`);
            continue;
        }
        for (const item of matches) {
            const slot = item.Asset.Group.Name;
            if (!seenSlots.has(slot)) {
                seenSlots.add(slot);
                candidates.push(item);
            }
        }
    }

    let remaining = candidates;
    for (let pass = 0; pass < 2 && remaining.length > 0; pass++) {
        const blockedForRetry: Item[] = [];
        let removedInPass = 0;

        for (const item of remaining) {
            const slot = item.Asset.Group.Name as AssetGroupItemName;
            const label = item.Asset.Description || item.Asset.Name;
            if (item.Property?.LockedBy) {
                const by = item.Property.LockMemberName ? ` by ${item.Property.LockMemberName}` : "";
                failed.push(`${label} is locked (${item.Property.LockedBy}${by}) — unlock it first`);
                continue;
            }
            if (InventoryGroupIsBlocked(target, slot)) {
                if (pass === 0) {
                    blockedForRetry.push(item);
                } else {
                    failed.push(`${label} (${slot}) is blocked by another restraint`);
                }
                continue;
            }
            const removedItem = removeItemFromGroup(target, slot, false);
            if (removedItem) {
                removed.push(removedItem);
                removedInPass++;
            } else {
                failed.push(`Could not remove ${label}`);
            }
        }

        if (removedInPass > 0 && blockedForRetry.length > 0) {
            CharacterRefresh(target, false);
            remaining = blockedForRetry;
        } else {
            for (const item of blockedForRetry) {
                const slot = item.Asset.Group.Name;
                const label = item.Asset.Description || item.Asset.Name;
                failed.push(`${label} (${slot}) is blocked by another restraint`);
            }
            break;
        }
    }

    if (removed.length > 0) {
        CharacterRefresh(target);
        ChatRoomCharacterUpdate(target);
    }
    return { removed, failed };
}

export function lockWornItems(target: Character, itemsOrCategories: string[], options?: LockItemOptions): { locked: Item[]; failed: string[] } {
    const locked: Item[] = [];
    const failed: string[] = [];

    if (typeof Player.CanInteract === "function" && !Player.CanInteract()) {
        return { locked, failed: ["Cannot lock items while your arms/hands are bound."] };
    }

    const effectiveOptions: LockItemOptions = {
        ...options,
        lockType: options?.lockType || "MetalPadlock",
    };

    const processedSlots = new Set<string>();
    for (const identifier of itemsOrCategories) {
        const matches = findMatchingWornItems(target, identifier);
        if (matches.length === 0) {
            failed.push(`No worn item matching "${identifier}"`);
            continue;
        }
        for (const item of matches) {
            const slot = item.Asset.Group.Name;
            if (processedSlots.has(slot)) continue;
            processedSlots.add(slot);

            const label = item.Asset.Description || item.Asset.Name;
            if (!item.Asset.AllowLock) {
                failed.push(`${label} cannot be padlocked`);
                continue;
            }
            if (item.Property?.LockedBy) {
                failed.push(`${label} is already locked (${item.Property.LockedBy})`);
                continue;
            }
            if (applyPadlockToItem(target, item, effectiveOptions)) {
                locked.push(item);
            } else {
                failed.push(`Could not lock ${label}`);
            }
        }
    }

    if (locked.length > 0) {
        CharacterRefresh(target);
        ChatRoomCharacterUpdate(target);
    }
    return { locked, failed };
}

export function unlockWornItems(target: Character, itemsOrCategories: string[]): { unlocked: Item[]; failed: string[] } {
    const unlocked: Item[] = [];
    const failed: string[] = [];

    if (typeof Player.CanInteract === "function" && !Player.CanInteract()) {
        return { unlocked, failed: ["Cannot unlock items while your arms/hands are bound."] };
    }

    const processedSlots = new Set<string>();
    for (const identifier of itemsOrCategories) {
        const matches = findMatchingWornItems(target, identifier);
        if (matches.length === 0) {
            failed.push(`No locked item matching "${identifier}"`);
            continue;
        }
        for (const item of matches) {
            const slot = item.Asset.Group.Name as AssetGroupItemName;
            if (processedSlots.has(slot)) continue;
            processedSlots.add(slot);

            const label = item.Asset.Description || item.Asset.Name;
            if (!item.Property?.LockedBy) {
                failed.push(`${label} is not locked`);
                continue;
            }
            InventoryUnlock(target, slot);
            const updated = InventoryGet(target, slot);
            if (!updated?.Property?.LockedBy) {
                unlocked.push(item);
            } else {
                failed.push(`Could not unlock ${label} (${updated.Property.LockedBy})`);
            }
        }
    }

    if (unlocked.length > 0) {
        CharacterRefresh(target);
        ChatRoomCharacterUpdate(target);
    }
    return { unlocked, failed };
}

export function setCharacterPose(target: Character, pose: AllowedPoseName): { success: boolean; poseName: string; reason?: string } {
    if (typeof CharacterSetActivePose !== "function") {
        return { success: false, poseName: pose, reason: "Pose API unavailable" };
    }

    let bcPose: AssetPoseName | null = null;
    switch (pose) {
        case "Stand":
            bcPose = null;
            break;
        case "Hogtie":
            bcPose = "Hogtied" as AssetPoseName;
            break;
        case "Spread":
            bcPose = (typeof target.IsKneeling === "function" && target.IsKneeling())
                ? ("KneelingSpread" as AssetPoseName)
                : ("LegsOpen" as AssetPoseName);
            break;
        default:
            bcPose = pose as AssetPoseName;
            break;
    }

    // Check if target can change to this pose (e.g. not suspended/mounted/forced)
    if (bcPose !== null && typeof PoseAvailable === "function" && !PoseAvailable(target, "BodyLower", bcPose) && !PoseAvailable(target, "BodyFull", bcPose)) {
        return { success: false, poseName: pose, reason: `Restraints prevent changing pose to ${pose}` };
    }

    CharacterSetActivePose(target, bcPose);
    CharacterRefresh(target);
    ChatRoomCharacterUpdate(target);
    return { success: true, poseName: pose };
}

const savedStrippedClothes = new Map<number, Item[]>();

export function clearSavedStrippedClothes(): void {
    savedStrippedClothes.clear();
}

function recordStrippedClothingItems(target: Character, removedClothes: Item[]): void {
    if (target.MemberNumber === undefined || removedClothes.length === 0) return;
    const existing = savedStrippedClothes.get(target.MemberNumber) ?? [];
    for (const item of removedClothes) {
        if (!item.Asset) continue;
        const slot = item.Asset.Group.Name;
        const idx = existing.findIndex(e => e.Asset?.Group.Name === slot);
        const clone: Item = {
            ...item,
            Color: Array.isArray(item.Color) ? [...item.Color] : item.Color,
            Property: item.Property ? { ...item.Property } : undefined,
        };
        if (idx >= 0) existing[idx] = clone;
        else existing.push(clone);
    }
    savedStrippedClothes.set(target.MemberNumber, existing);
}

export function stripCharacter(target: Character, layer: "underwear" | "naked"): { stripped: boolean; description: string } {
    if (typeof Player.CanInteract === "function" && !Player.CanInteract()) {
        return { stripped: false, description: "unable to be stripped while your arms/hands are bound" };
    }

    const keepCosplay = (target.IsPlayer() || target.IsOnline()) && target.OnlineSharedSettings?.BlockBodyCosplay;

    if (layer === "naked") {
        if (isCharacterNakedAdv(target)) {
            return { stripped: false, description: "completely naked" };
        }
        const toRemove = target.Appearance.filter(item =>
            item.Asset && isClothe(item) && !(keepCosplay && isCosplay(item))
        );
        recordStrippedClothingItems(target, toRemove);
        stripNakedCharacterAdv(target, false);
        CharacterRefresh(target);
        ChatRoomCharacterUpdate(target);
        return { stripped: true, description: "completely naked" };
    }

    // Strip down to underwear (keep Bra and Panties)
    const toRemove: Item[] = [];
    const kept: Item[] = [];
    for (const item of target.Appearance) {
        if (!item.Asset) { kept.push(item); continue; }
        if (keepCosplay && isCosplay(item)) { kept.push(item); continue; }
        if (item.Asset.Group.Name === "Bra" || item.Asset.Group.Name === "Panties") { kept.push(item); continue; }
        if (isClothe(item)) {
            toRemove.push(item);
        } else {
            kept.push(item);
        }
    }

    if (toRemove.length === 0) {
        return { stripped: false, description: "down to their underwear or naked" };
    }

    recordStrippedClothingItems(target, toRemove);
    target.Appearance = kept;
    CharacterLoadCanvas(target);
    CharacterRefresh(target);
    ChatRoomCharacterUpdate(target);
    return { stripped: true, description: "to their underwear" };
}

export function restoreStrippedClothes(target: Character): { restored: boolean; count: number; description: string } {
    if (typeof Player.CanInteract === "function" && !Player.CanInteract()) {
        return { restored: false, count: 0, description: "Cannot dress while your arms/hands are bound." };
    }
    if (target.MemberNumber === undefined) {
        return { restored: false, count: 0, description: "Target has no member number." };
    }
    const saved = savedStrippedClothes.get(target.MemberNumber);
    if (!saved || saved.length === 0) {
        return { restored: false, count: 0, description: "No previously stripped clothes saved for this character in this room." };
    }

    let restoredCount = 0;
    const stillUnrestored: Item[] = [];
    for (const item of saved) {
        if (!item.Asset) continue;
        const slot = item.Asset.Group.Name;
        if (!InventoryGet(target, slot) && !InventoryGroupIsBlocked(target, slot as AssetGroupItemName)) {
            target.Appearance.push(item);
            restoredCount++;
        } else {
            stillUnrestored.push(item);
        }
    }

    if (stillUnrestored.length > 0) {
        savedStrippedClothes.set(target.MemberNumber, stillUnrestored);
    } else {
        savedStrippedClothes.delete(target.MemberNumber);
    }

    if (restoredCount === 0) {
        return { restored: false, count: 0, description: "Could not restore clothes (slots are occupied or blocked by restraints)." };
    }

    CharacterLoadCanvas(target);
    CharacterRefresh(target);
    ChatRoomCharacterUpdate(target);
    return {
        restored: true,
        count: restoredCount,
        description: stillUnrestored.length > 0
            ? `restored ${restoredCount} clothing item(s) (${stillUnrestored.length} blocked by restraints)`
            : `dressed back into their original clothes (${restoredCount} item(s))`,
    };
}

export function getNamedPlayerWardrobeSlots(): { index: number; name: string }[] {
    const slots: { index: number; name: string }[] = [];
    if (!Array.isArray(Player.Wardrobe) || !Array.isArray(Player.WardrobeCharacterNames)) {
        return slots;
    }
    for (let i = 0; i < Player.Wardrobe.length; i++) {
        const entry = Player.Wardrobe[i];
        const rawName = Player.WardrobeCharacterNames[i];
        if (!Array.isArray(entry) || entry.length === 0) continue;
        if (typeof rawName !== "string") continue;
        const trimmed = rawName.trim();
        if (!trimmed || trimmed.toLowerCase() === "default") continue;
        slots.push({ index: i, name: trimmed });
    }
    return slots;
}

export type OutfitLayoutMode = "auto" | "outfit" | "lingerie" | "catsuit";

function pickMatchingClothingAsset(
    target: Character,
    slot: AssetGroupName,
    styleLower: string,
    styleTokens: string[],
    requireMatch: boolean
): Asset | undefined {
    if (InventoryGroupIsBlocked(target, slot as AssetGroupItemName)) return undefined;
    const available = getItemListByGroup(target, slot);
    if (available.length === 0) return undefined;

    let bestAsset: Asset | undefined;
    let bestScore = -Infinity;
    let bestRawMatchScore = 0;

    for (const asset of available) {
        const nameLower = asset.Name.toLowerCase();
        const descLower = (asset.Description || "").toLowerCase();
        const hay = `${nameLower} ${descLower}`;

        let matchScore = 0;
        if (styleLower) {
            if (nameLower === styleLower || descLower === styleLower) {
                matchScore += 1000;
            } else if (descLower.includes(styleLower) || nameLower.includes(styleLower)) {
                matchScore += 350;
            } else {
                for (const t of styleTokens) {
                    if (hay.includes(t)) matchScore += 100;
                }
            }
        }

        if (requireMatch && matchScore === 0) continue;

        const score = matchScore + Math.random() * 15;
        if (score > bestScore) {
            bestScore = score;
            bestRawMatchScore = matchScore;
            bestAsset = asset;
        }
    }

    if (requireMatch && bestRawMatchScore === 0) return undefined;
    return bestAsset;
}

/**
 * [EXPERIMENTAL] Dresses `target` in a styled outfit using freeform style keywords and
 * non-clipping clothing slot resolution. Snapshots the target's previous clothes first
 * so `restoreStrippedClothes` can bring them back.
 */
export function dressCharacterOutfit(
    target: Character,
    style: string,
    layout: OutfitLayoutMode = "auto"
): { dressed: Item[]; failed: string[] } {
    const dressed: Item[] = [];
    const failed: string[] = [];

    if (typeof Player.CanInteract === "function" && !Player.CanInteract()) {
        return { dressed, failed: ["Cannot dress a character while your arms/hands are bound."] };
    }

    const styleClean = style.trim();
    const styleLower = styleClean.toLowerCase();
    const styleTokens = styleLower.split(/[^a-z0-9]+/).filter(t => t.length >= 3);

    // Save current clothes (so restore works) and strip existing clothing before dressing
    const keepCosplay = (target.IsPlayer() || target.IsOnline()) && target.OnlineSharedSettings?.BlockBodyCosplay;
    const prevClothes = target.Appearance.filter(item =>
        item.Asset && isClothe(item) && !(keepCosplay && isCosplay(item))
    );
    if (prevClothes.length > 0) {
        recordStrippedClothingItems(target, prevClothes);
        stripNakedCharacterAdv(target, false);
    }

    // Decide non-clipping layout
    let resolvedLayout: Exclude<OutfitLayoutMode, "auto"> = layout === "auto" ? "outfit" : layout;
    if (layout === "auto") {
        if (/\b(lingerie|underwear|bra|panties|lace|thong|corset)\b/i.test(styleLower)) {
            resolvedLayout = "lingerie";
        } else if (/\b(catsuit|bodysuit|latex|rubber|plugsuit|wetsuit|futuristic|cyber)\b/i.test(styleLower) &&
            pickMatchingClothingAsset(target, "Suit", styleLower, styleTokens, true)) {
            resolvedLayout = "catsuit";
        } else {
            resolvedLayout = "outfit";
        }
    }

    const tryEquipSlot = (slot: AssetGroupName, requireMatch: boolean): Item | undefined => {
        if (InventoryGet(target, slot)) return undefined;
        const asset = pickMatchingClothingAsset(target, slot, styleLower, styleTokens, requireMatch);
        if (!asset) return undefined;
        InventoryWear(target, asset.Name, slot);
        const worn = InventoryGet(target, slot);
        if (worn && worn.Asset.Name === asset.Name) {
            dressed.push(worn);
            return worn;
        }
        return undefined;
    };

    if (resolvedLayout === "lingerie") {
        tryEquipSlot("Bra", false);
        tryEquipSlot("Panties", false);
        tryEquipSlot("Garters", true);
        tryEquipSlot("Socks", true);
        tryEquipSlot("Shoes", true);
    } else if (resolvedLayout === "catsuit") {
        const suit = tryEquipSlot("Suit", false);
        if (!suit?.Asset.Hide?.includes("SuitLower")) {
            tryEquipSlot("SuitLower", false);
        }
        tryEquipSlot("Gloves", true);
        tryEquipSlot("Shoes", false);
    } else {
        // Standard outfit: Cloth + ClothLower (only if Cloth isn't a full dress that hides ClothLower)
        const cloth = tryEquipSlot("Cloth", false);
        const hidesLower = cloth?.Asset.Hide?.includes("ClothLower") || cloth?.Asset.Hide?.includes("Panties");
        if (!hidesLower) {
            tryEquipSlot("ClothLower", false);
        }
        tryEquipSlot("Hat", true);
        tryEquipSlot("Gloves", true);
        tryEquipSlot("Socks", true);
        tryEquipSlot("Shoes", false);
    }

    if (dressed.length === 0) {
        failed.push(`Could not find allowed clothing items for style "${styleClean}"`);
        return { dressed, failed };
    }

    CharacterLoadCanvas(target);
    CharacterRefresh(target);
    ChatRoomCharacterUpdate(target);
    return { dressed, failed };
}

export function loadPlayerWardrobeOutfit(outfitName: string): { success: boolean; outfitName?: string; reason?: string } {
    if (typeof Player.CanInteract === "function" && !Player.CanInteract()) {
        return { success: false, reason: "Cannot change outfits while your arms/hands are bound." };
    }
    const slots = getNamedPlayerWardrobeSlots();
    const clean = outfitName.trim().toLowerCase();
    const match =
        slots.find(s => s.name.toLowerCase() === clean) ??
        slots.find(s => s.name.toLowerCase().includes(clean));
    if (!match) {
        return { success: false, reason: `No saved BC Wardrobe slot matching "${outfitName}".` };
    }

    const slotBundle = Player.Wardrobe?.[match.index];
    if (!Array.isArray(slotBundle) || slotBundle.length === 0) {
        return { success: false, reason: `Wardrobe slot "${match.name}" is empty.` };
    }

    // BC's WardrobeFastLoad reads from global WardrobeCharacter[W], which is unpopulated until
    // WardrobeLoadCharacters() has run in the current session. Initialize it if missing.
    if (typeof WardrobeLoadCharacters === "function" && (typeof WardrobeCharacter === "undefined" || !Array.isArray(WardrobeCharacter) || !WardrobeCharacter[match.index])) {
        try {
            WardrobeLoadCharacters(true);
        } catch (err) {
            console.warn("AIChar: WardrobeLoadCharacters failed:", err);
        }
    }

    let loadedViaFastLoad = false;
    if (typeof WardrobeFastLoad === "function" && typeof WardrobeCharacter !== "undefined" && Array.isArray(WardrobeCharacter) && WardrobeCharacter[match.index]) {
        WardrobeFastLoad(Player, match.index, true);
        loadedViaFastLoad = true;
    }

    // Fallback: apply clothing items directly from Player.Wardrobe[match.index] via ServerAppearanceLoadFromBundle,
    // preserving Player's current body parts and any worn/locked restraints.
    if (!loadedViaFastLoad && typeof ServerAppearanceLoadFromBundle === "function" && typeof ServerAppearanceBundle === "function") {
        const clothingGroups = new Set<string>(
            (typeof AssetGroup !== "undefined" ? AssetGroup : [])
                .filter(g => g.Clothing)
                .map(g => g.Name)
        );
        const keepCosplay = Player.OnlineSharedSettings?.BlockBodyCosplay;

        const preserved = Player.Appearance.filter(item => {
            if (!item.Asset) return true;
            if (keepCosplay && isCosplay(item)) return true;
            if (!isClothe(item)) return true;
            // Keep clothing in slots blocked by a restraint or locked
            const grp = item.Asset.Group.Name as AssetGroupItemName;
            if (item.Property?.LockedBy || InventoryGroupIsBlocked(Player, grp)) return true;
            return false;
        });

        const preservedGroups = new Set(preserved.map(i => i.Asset?.Group.Name).filter(Boolean));
        const newClothesBundle = slotBundle.filter(b =>
            clothingGroups.has(b.Group) &&
            !preservedGroups.has(b.Group as AssetGroupName) &&
            !InventoryGroupIsBlocked(Player, b.Group as AssetGroupItemName)
        );

        const mergedBundle: AppearanceBundle = [
            ...ServerAppearanceBundle(preserved),
            ...newClothesBundle,
        ];
        ServerAppearanceLoadFromBundle(Player, Player.AssetFamily, mergedBundle, Player.MemberNumber);
    }

    if (typeof CharacterLoadCanvas === "function") CharacterLoadCanvas(Player);
    CharacterRefresh(Player);
    ChatRoomCharacterUpdate(Player);

    if (Player.MemberNumber !== undefined) {
        savedStrippedClothes.delete(Player.MemberNumber);
    }
    return { success: true, outfitName: match.name };
}

/**
 * Captures Player's current clothing items as a serializable AppearanceBundle (excluding body parts and restraints).
 */
export function capturePlayerClothingBundle(): any[] {
    if (typeof ServerAppearanceBundle !== "function" || !Array.isArray(Player.Appearance)) {
        return [];
    }
    const keepCosplay = Player.OnlineSharedSettings?.BlockBodyCosplay;
    const clothes = Player.Appearance.filter(item =>
        item.Asset && isClothe(item) && !(keepCosplay && isCosplay(item))
    );
    return ServerAppearanceBundle(clothes);
}

/**
 * Restores Player's clothing from a previously captured AppearanceBundle while preserving
 * current body parts and any worn or locked restraints.
 */
export function restorePlayerClothingBundle(clothingBundle: any[]): boolean {
    if (typeof ServerAppearanceLoadFromBundle !== "function" || typeof ServerAppearanceBundle !== "function") {
        return false;
    }

    const clothingGroups = new Set<string>(
        (typeof AssetGroup !== "undefined" ? AssetGroup : [])
            .filter(g => g.Clothing)
            .map(g => g.Name)
    );
    const keepCosplay = Player.OnlineSharedSettings?.BlockBodyCosplay;

    const preserved = Player.Appearance.filter(item => {
        if (!item.Asset) return true;
        if (keepCosplay && isCosplay(item)) return true;
        if (!isClothe(item)) return true;
        const grp = item.Asset.Group.Name as AssetGroupItemName;
        if (item.Property?.LockedBy || InventoryGroupIsBlocked(Player, grp)) return true;
        return false;
    });

    const preservedGroups = new Set(preserved.map(i => i.Asset?.Group.Name).filter(Boolean));
    const restoredClothes: AppearanceBundle = (Array.isArray(clothingBundle) ? clothingBundle : []).filter((b: any) =>
        b &&
        clothingGroups.has(b.Group) &&
        !preservedGroups.has(b.Group as AssetGroupName) &&
        !InventoryGroupIsBlocked(Player, b.Group as AssetGroupItemName)
    ) as AppearanceBundle;

    const mergedBundle: AppearanceBundle = [
        ...ServerAppearanceBundle(preserved),
        ...restoredClothes,
    ];
    ServerAppearanceLoadFromBundle(Player, Player.AssetFamily, mergedBundle, Player.MemberNumber);
    if (typeof CharacterLoadCanvas === "function") CharacterLoadCanvas(Player);
    CharacterRefresh(Player);
    ChatRoomCharacterUpdate(Player);
    return true;
}

const VIBRATOR_MODE_BY_INTENSITY: Record<number, VibratorMode> = {
    [-1]: "Off",
    0: "Low",
    1: "Medium",
    2: "High",
    3: "Maximum",
};

export function changeVibrators(target: Character, direction: "up" | "down" | "max" | "off"): Item[] {
    const changed: Item[] = [];
    if (!target.Appearance) return changed;

    for (const item of target.Appearance) {
        if (!isVibratorItem(item)) continue;
        if (!item.Property) item.Property = {};
        const prop = item.Property as any;
        const current = typeof prop.Intensity === "number" ? (prop.Intensity as number) : -1;

        let next = current;
        if (direction === "off") next = -1;
        else if (direction === "max") next = 3;
        else if (direction === "up" && current < 3) next = current === -1 ? 0 : current + 1;
        else if (direction === "down" && current > -1) next = current - 1;

        if (next === current) continue;

        const lookupKey = `${item.Asset.Group.Name}${item.Asset.Name}`;
        const desiredMode = VIBRATOR_MODE_BY_INTENSITY[next];
        let appliedViaBcApi = false;

        // 1. Standard VibratingItem archetype (e.g. Vibrating Egg, Bullet Vibrator, etc.)
        const vibratorData = typeof VibratorModeDataLookup !== "undefined" ? VibratorModeDataLookup[lookupKey] : undefined;
        if (vibratorData && typeof VibratorModeSetOptionByName === "function") {
            const matchOption =
                vibratorData.options.find(o => o.Property?.Intensity === next) ??
                (desiredMode ? vibratorData.options.find(o => o.Name === desiredMode) : undefined);
            if (matchOption) {
                VibratorModeSetOptionByName(target, item, matchOption.Name);
                appliedViaBcApi = true;
            }
        }

        // 2. Modular items with a vibrating module (e.g. Futuristic Vibrator, Lovense-style modular toys)
        if (!appliedViaBcApi && typeof ModularItemDataLookup !== "undefined" && typeof ExtendedItemSetOption === "function") {
            const modularData = ModularItemDataLookup[lookupKey];
            if (modularData?.modules) {
                for (const mod of modularData.modules) {
                    const matchOptIdx = mod.Options.findIndex(o => o.Property?.Intensity === next);
                    if (matchOptIdx !== -1) {
                        const prevIdx = item.Property?.TypeRecord?.[mod.Key] ?? 0;
                        const prevOpt = mod.Options[prevIdx] ?? mod.Options[0];
                        ExtendedItemSetOption(modularData, target, item, mod.Options[matchOptIdx], prevOpt, true, true);
                        appliedViaBcApi = true;
                        break;
                    }
                }
            }
        }

        // 3. Fallback for custom/simple items without VibratorModeDataLookup or ModularItemDataLookup
        if (!appliedViaBcApi) {
            prop.Intensity = next;
            if (desiredMode) {
                prop.Mode = desiredMode;
            }
            if (next === -1) {
                if (Array.isArray(prop.Effect)) {
                    const idx = prop.Effect.indexOf("Vibrating");
                    if (idx > -1) prop.Effect.splice(idx, 1);
                }
            } else {
                if (!Array.isArray(prop.Effect)) prop.Effect = [];
                if (!prop.Effect.includes("Vibrating")) prop.Effect.push("Vibrating");
            }
        }

        changed.push(item);
    }

    if (changed.length > 0) {
        CharacterRefresh(target);
        ChatRoomCharacterUpdate(target);
    }
    return changed;
}

export function setShockDeviceLevel(target: Character, level: 0 | 1 | 2): Item[] {
    const updated: Item[] = [];
    if (!target.Appearance) return updated;

    for (const item of target.Appearance) {
        if (!item.Asset || !isShockItem(item)) continue;
        const prevProp: ItemProperties = item.Property ? { ...item.Property } : {};
        const nextProp: ItemProperties = { ...prevProp, ShockLevel: level };
        if (typeof ExtendedItemSetProperty === "function") {
            try {
                ExtendedItemSetProperty(target, item, prevProp, nextProp, false, false);
            } catch {
                item.Property = nextProp;
            }
        } else {
            item.Property = nextProp;
        }
        updated.push(item);
    }

    if (updated.length > 0) {
        CharacterRefresh(target);
        ChatRoomCharacterUpdate(target);
    }
    return updated;
}

function getBcAssetText(key: string, fallback: string): string {
    if (!key || typeof AssetTextGet !== "function") return fallback;
    const text = AssetTextGet(key);
    if (!text || text.startsWith("MISSING ASSET TEXT") || text.includes("MISSING")) {
        return fallback;
    }
    return text.trim() || fallback;
}

function getExtendedItemData(item: Item): TypedItemData | ModularItemData | VibratingItemData | undefined {
    const key = `${item.Asset.Group.Name}${item.Asset.Name}`;
    if (item.Asset.Archetype === "typed" && typeof TypedItemDataLookup !== "undefined") {
        return TypedItemDataLookup[key];
    }
    if (item.Asset.Archetype === "modular" && typeof ModularItemDataLookup !== "undefined") {
        return ModularItemDataLookup[key];
    }
    if (item.Asset.Archetype === "vibrating" && typeof VibratorModeDataLookup !== "undefined") {
        return VibratorModeDataLookup[key];
    }
    return undefined;
}

const PUNISH_LEVEL_LABELS: Record<number, string> = {
    0: "Off",
    1: "Low",
    2: "Medium",
    3: "High",
};

const BOOLEAN_PUNISH_PROPS = new Set([
    "PunishActivity",
    "PunishOrgasm",
    "PunishStandup",
    "PunishStruggle",
    "PunishStruggleOther",
]);

const LEVEL_PUNISH_PROPS = new Set([
    "AutoPunish",
    "PunishSpeech",
    "PunishProhibitedSpeech",
    "PunishRequiredSpeech",
]);

function summarizeItemPunishmentRules(item: Item): string | undefined {
    const itemData = getExtendedItemData(item);
    const editable = geEditablePropertyInBaseline(itemData?.baselineProperty);
    if (editable.length === 0) return undefined;

    const prop = item.Property ?? {};
    const active: string[] = [];
    for (const key of editable) {
        const val = getItemPropertyValueFromObject(prop, key);
        if (BOOLEAN_PUNISH_PROPS.has(key) && val === true) {
            active.push(`${key}=On`);
        } else if (LEVEL_PUNISH_PROPS.has(key) && typeof val === "number" && val > 0) {
            active.push(`${key}=${PUNISH_LEVEL_LABELS[val] ?? val}`);
        }
    }
    if (typeof prop.PunishRequiredSpeechWord === "string" && prop.PunishRequiredSpeechWord.trim() && (prop.PunishRequiredSpeech ?? 0) > 0) {
        active.push(`RequiredWord="${prop.PunishRequiredSpeechWord.trim()}"`);
    }
    if (typeof prop.PunishProhibitedSpeechWords === "string" && prop.PunishProhibitedSpeechWords.trim() && (prop.PunishProhibitedSpeech ?? 0) > 0) {
        active.push(`ProhibitedWords="${prop.PunishProhibitedSpeechWords.trim()}"`);
    }
    return active.length > 0 ? active.join(", ") : "none active";
}

/**
 * Returns a human-readable summary of the currently selected options and punishment rules
 * on an extended item (resolving BC's AssetTextGet labels instead of opaque codes like c0/a1).
 */
export function getExtendedItemDisplaySummary(item: Item): string | undefined {
    if (!item.Asset?.Extended) return undefined;
    const key = `${item.Asset.Group.Name}${item.Asset.Name}`;
    const summaryParts: string[] = [];

    if (item.Asset.Archetype === "typed" && typeof TypedItemDataLookup !== "undefined" && typeof TypedItemFindPreviousOption === "function") {
        const typedData = TypedItemDataLookup[key];
        if (typedData) {
            const opt = TypedItemFindPreviousOption(typedData, item);
            if (opt?.Name) {
                const prefix = typedData.dialogPrefix?.option ?? `${key}`;
                summaryParts.push(getBcAssetText(`${prefix}${opt.Name}`, opt.Name));
            }
        }
    }

    if (item.Asset.Archetype === "modular" && typeof ModularItemDataLookup !== "undefined" && typeof ModularItemParseCurrent === "function") {
        const modData = ModularItemDataLookup[key];
        if (modData?.modules) {
            const indices = ModularItemParseCurrent(modData, item.Property?.TypeRecord ?? null);
            const modPrefix = modData.dialogPrefix?.module ?? `${key}Module`;
            const optPrefix = modData.dialogPrefix?.option ?? `${key}Option`;
            for (let i = 0; i < modData.modules.length; i++) {
                const mod = modData.modules[i];
                const opt = mod?.Options?.[indices[i]];
                if (mod && opt?.Name) {
                    const modLabel = getBcAssetText(`${modPrefix}${mod.Name}`, mod.Name);
                    const optLabel = getBcAssetText(`${optPrefix}${opt.Name}`, opt.Name);
                    summaryParts.push(`${modLabel}=${optLabel}`);
                }
            }
        }
    }

    const rulesSummary = summarizeItemPunishmentRules(item);
    if (rulesSummary) {
        summaryParts.push(`Rules: ${rulesSummary}`);
    }

    return summaryParts.length > 0 ? summaryParts.join("; ") : undefined;
}

/**
 * Lists all allowed human-readable modules, options, and punishment rules on an extended item
 * so the AI can pick exact settings for complex modular/typed items.
 */
export function getExtendedItemAvailableOptionsText(target: Character, item: Item): string | undefined {
    if (!item.Asset?.Extended) return undefined;
    const slot = item.Asset.Group.Name as AssetGroupItemName;
    const key = `${slot}${item.Asset.Name}`;
    const itemLabel = item.Asset.Description || item.Asset.Name;
    const lines: string[] = [];

    if (item.Asset.Archetype === "typed" && typeof TypedItemDataLookup !== "undefined") {
        const typedData = TypedItemDataLookup[key];
        if (typedData?.options) {
            const prefix = typedData.dialogPrefix?.option ?? `${key}`;
            const opts = typedData.options
                .filter(o => !InventoryBlockedOrLimited(target, item, `${typedData.name}${o.Property?.TypeRecord?.[typedData.name] ?? ""}`) &&
                    !checkImpossibleOption(target, slot, o.Property?.Block))
                .map(o => getBcAssetText(`${prefix}${o.Name}`, o.Name));
            if (opts.length > 0) {
                lines.push(`Available options for ${itemLabel}: ${opts.join(", ")}`);
            }
        }
    }

    if (item.Asset.Archetype === "modular" && typeof ModularItemDataLookup !== "undefined") {
        const modData = ModularItemDataLookup[key];
        if (modData?.modules) {
            const modPrefix = modData.dialogPrefix?.module ?? `${key}Module`;
            const optPrefix = modData.dialogPrefix?.option ?? `${key}Option`;
            lines.push(`Available modules & options for ${itemLabel}:`);
            for (const mod of modData.modules) {
                if (!mod?.Options) continue;
                const modLabel = getBcAssetText(`${modPrefix}${mod.Name}`, mod.Name);
                const opts = mod.Options
                    .filter(o => !InventoryBlockedOrLimited(target, item, o.Name) && !checkImpossibleOption(target, slot, o.Property?.Block))
                    .map(o => getBcAssetText(`${optPrefix}${o.Name}`, o.Name));
                if (opts.length > 0) {
                    lines.push(`- ${modLabel}: ${opts.join(" | ")}`);
                }
            }
        }
    }

    const itemData = getExtendedItemData(item);
    const editable = geEditablePropertyInBaseline(itemData?.baselineProperty);
    if (editable.length > 0) {
        const ruleDescriptions = editable.map(prop =>
            BOOLEAN_PUNISH_PROPS.has(prop) ? `${prop} (on/off)` : `${prop} (off/low/medium/high)`
        );
        if (itemData?.baselineProperty && "PunishRequiredSpeechWord" in itemData.baselineProperty) {
            ruleDescriptions.push("PunishRequiredSpeechWord (<word>)");
        }
        if (itemData?.baselineProperty && "PunishProhibitedSpeechWords" in itemData.baselineProperty) {
            ruleDescriptions.push("PunishProhibitedSpeechWords (<words>)");
        }
        lines.push(`Configurable punishment rules: ${ruleDescriptions.join(", ")}`);
    }

    return lines.length > 0 ? lines.join("\n") : undefined;
}

const PUNISH_PROPERTY_ALIASES: { prop: string; patterns: RegExp[] }[] = [
    { prop: "PunishStruggleOther", patterns: [/punish\s*struggle\s*other/i, /struggle\s*other/i] },
    { prop: "PunishStruggle", patterns: [/punish\s*struggle/i, /\bstruggle\b/i] },
    { prop: "PunishOrgasm", patterns: [/punish\s*orgasm/i, /\borgasm\b/i, /\bclimax\b/i] },
    { prop: "PunishStandup", patterns: [/punish\s*stand\s*up/i, /\bstand\s*up\b/i, /\bstandup\b/i] },
    { prop: "PunishActivity", patterns: [/punish\s*activit/i, /\bactivit/i] },
    { prop: "PunishProhibitedSpeech", patterns: [/punish\s*prohibited/i, /prohibited\s*(?:speech|word)/i, /forbidden\s*word/i] },
    { prop: "PunishRequiredSpeech", patterns: [/punish\s*required/i, /required\s*(?:speech|word)/i, /mandatory\s*word/i] },
    { prop: "PunishSpeech", patterns: [/punish\s*speech/i, /\bspeech\b/i, /\btalk(?:ing)?\b/i] },
    { prop: "AutoPunish", patterns: [/auto\s*punish/i, /\bautopunish\b/i] },
];

function applyPunishmentClauses(
    target: Character,
    item: Item,
    clauses: string[]
): { applied: string[]; remainingClauses: string[] } {
    const itemData = getExtendedItemData(item);
    const baseline = itemData?.baselineProperty;
    const editable = geEditablePropertyInBaseline(baseline);
    if (!baseline || editable.length === 0) {
        return { applied: [], remainingClauses: clauses };
    }

    const applied: string[] = [];
    const remainingClauses: string[] = [];
    const prevProp: ItemProperties = item.Property ? CommonCloneDeep(item.Property) : {};
    const nextProp: ItemProperties = item.Property ? CommonCloneDeep(item.Property) : {};

    for (const clause of clauses) {
        const sepIdx = clause.search(/[:=]/);
        const keyPart = sepIdx >= 0 ? clause.slice(0, sepIdx).trim() : clause.trim();
        const valPart = sepIdx >= 0 ? clause.slice(sepIdx + 1).trim() : clause.trim();
        const valLower = valPart.toLowerCase();

        // Check word-list properties first (PunishRequiredSpeechWord / PunishProhibitedSpeechWords)
        if (sepIdx >= 0 && /required.*word/i.test(keyPart) && "PunishRequiredSpeechWord" in baseline) {
            const word = valPart.replace(/^["']|["']$/g, "").trim();
            nextProp.PunishRequiredSpeechWord = word;
            if (word && !nextProp.PunishRequiredSpeech && editable.includes("PunishRequiredSpeech")) {
                nextProp.PunishRequiredSpeech = 2;
            }
            applied.push(`PunishRequiredSpeechWord="${word}"`);
            continue;
        }
        if (sepIdx >= 0 && /prohibited.*word|forbidden.*word/i.test(keyPart) && "PunishProhibitedSpeechWords" in baseline) {
            const words = valPart.replace(/^["']|["']$/g, "").trim();
            nextProp.PunishProhibitedSpeechWords = words;
            if (words && !nextProp.PunishProhibitedSpeech && editable.includes("PunishProhibitedSpeech")) {
                nextProp.PunishProhibitedSpeech = 2;
            }
            applied.push(`PunishProhibitedSpeechWords="${words}"`);
            continue;
        }

        // Match against editable punishment properties
        const matchedAlias = PUNISH_PROPERTY_ALIASES.find(a =>
            editable.includes(a.prop) && a.patterns.some(rx => rx.test(keyPart))
        );

        if (!matchedAlias) {
            remainingClauses.push(clause);
            continue;
        }

        const propName = matchedAlias.prop;
        if (BOOLEAN_PUNISH_PROPS.has(propName)) {
            const isOff = /\b(off|false|disable|disabled|no|0)\b/i.test(valLower);
            const val = !isOff;
            setItemPropertyValue(nextProp, propName, val);
            applied.push(`${propName}=${val ? "On" : "Off"}`);
        } else if (LEVEL_PUNISH_PROPS.has(propName)) {
            let lvl: 0 | 1 | 2 | 3 = 2;
            if (/\b(off|none|false|disable|disabled|0)\b/i.test(valLower)) lvl = 0;
            else if (/\b(low|light|mild|1)\b/i.test(valLower)) lvl = 1;
            else if (/\b(high|max|maximum|strict|heavy|3)\b/i.test(valLower)) lvl = 3;
            else if (/\b(medium|med|normal|on|true|enable|enabled|2)\b/i.test(valLower)) lvl = 2;
            setItemPropertyValue(nextProp, propName, lvl);
            applied.push(`${propName}=${PUNISH_LEVEL_LABELS[lvl]}`);
        }
    }

    if (applied.length > 0) {
        if (typeof ExtendedItemSetProperty === "function") {
            try {
                ExtendedItemSetProperty(target, item, prevProp, nextProp, true, true);
            } catch {
                item.Property = nextProp;
                CharacterRefresh(target);
                ChatRoomCharacterUpdate(target);
            }
        } else {
            item.Property = nextProp;
            CharacterRefresh(target);
            ChatRoomCharacterUpdate(target);
        }
    }

    return { applied, remainingClauses };
}

function scoreExtendedOptionMatch(
    optionName: string,
    displayLabel: string,
    effects: readonly EffectName[] | undefined,
    settingLower: string,
    settingTokens: string[]
): number {
    const nameLower = optionName.toLowerCase();
    const labelLower = displayLabel.toLowerCase();
    const hay = `${nameLower} ${labelLower}`;

    let score = 0;
    if (nameLower === settingLower || labelLower === settingLower) {
        score += 1000;
    } else if (labelLower.includes(settingLower) || nameLower.includes(settingLower)) {
        score += 450;
    } else {
        for (const t of settingTokens) {
            if (hay.includes(t)) score += 140;
        }
    }

    const wantsStrict = /\b(strict|tight|heavy|closed|seal|sealed|total|max|full|blind|lock)\b/i.test(settingLower);
    const wantsLoose = /\b(loose|light|open|mild|none|off|free|unlock|remove)\b/i.test(settingLower);

    if (wantsStrict && effects && effects.length > 0) {
        const strictEffects: EffectName[] = ["Block", "GagTotal", "GagHeavy", "BlindTotal", "BlindHeavy", "Chaste", "Freeze"];
        for (const eff of effects) {
            if (strictEffects.includes(eff)) score += 90;
        }
    }
    if (wantsLoose) {
        if (!effects || effects.length === 0) score += 80;
        if (/\b(open|light|loose|none|off|no\s)/i.test(hay)) score += 110;
    }

    return score;
}

/**
 * Reconfigures an already-worn extended item (Typed, Modular, or Vibrating) on `target`
 * using human-readable BC AssetTextGet labels, option names, or natural keywords
 * (e.g. "tight", "closed shield, plug", "Crotch Panel: Closed", "random", or "list").
 */
export function configureWornItem(
    target: Character,
    itemIdentifier: string,
    setting: string
): { success: boolean; itemName?: string; appliedConfig?: string; reason?: string } {
    if (typeof Player.CanInteract === "function" && !Player.CanInteract()) {
        return { success: false, reason: "Cannot adjust item settings while your arms/hands are bound." };
    }

    const matches = findMatchingWornItems(target, itemIdentifier);
    if (matches.length === 0) {
        return { success: false, reason: `No worn item matching "${itemIdentifier}".` };
    }

    const item = matches.find(i => i.Asset?.Extended) ?? matches[0];
    const itemLabel = item.Asset.Description || item.Asset.Name;
    const slot = item.Asset.Group.Name as AssetGroupItemName;

    if (!item.Asset.Extended) {
        return { success: false, itemName: itemLabel, reason: `${itemLabel} has no configurable extended options.` };
    }
    if (item.Property?.LockedBy && (typeof DialogCanUnlock !== "function" || !DialogCanUnlock(Player, item))) {
        return { success: false, itemName: itemLabel, reason: `${itemLabel} is locked (${item.Property.LockedBy}) — unlock it first.` };
    }
    if (InventoryGroupIsBlocked(target, slot)) {
        return { success: false, itemName: itemLabel, reason: `${itemLabel} (${slot}) is blocked by another restraint.` };
    }

    const settingClean = setting.trim();
    const settingLower = settingClean.toLowerCase();
    const lookupKey = `${slot}${item.Asset.Name}`;

    if (settingLower === "list" || settingLower === "options" || settingLower === "help") {
        const listText = getExtendedItemAvailableOptionsText(target, item);
        return {
            success: false,
            itemName: itemLabel,
            reason: listText ?? `No configurable options listed for ${itemLabel}.`,
        };
    }

    if (settingLower === "random") {
        const ok = randomizeExtendedItem(target, item);
        CharacterRefresh(target);
        ChatRoomCharacterUpdate(target);
        return ok
            ? { success: true, itemName: itemLabel, appliedConfig: getExtendedItemDisplaySummary(item) ?? "random option" }
            : { success: false, itemName: itemLabel, reason: `Could not randomize ${itemLabel}.` };
    }

    const settingTokens = settingLower.split(/[^a-z0-9]+/).filter(t => t.length >= 2);

    // 0. Check for editable punishment rules (AutoPunish, PunishStruggle, PunishOrgasm, PunishSpeech, etc.)
    const rawClauses = settingClean.split(/[,;]+/).map(c => c.trim()).filter(Boolean);
    const punishResult = applyPunishmentClauses(target, item, rawClauses);
    if (punishResult.applied.length > 0 && punishResult.remainingClauses.length === 0) {
        return {
            success: true,
            itemName: itemLabel,
            appliedConfig: punishResult.applied.join(", "),
        };
    }

    const optionSettingClean = punishResult.remainingClauses.join(", ") || settingClean;
    const optionSettingLower = optionSettingClean.toLowerCase();
    const optionSettingTokens = optionSettingLower.split(/[^a-z0-9]+/).filter(t => t.length >= 2);

    // 1. Vibrating items
    if (item.Asset.Archetype === "vibrating" && typeof VibratorModeDataLookup !== "undefined" && typeof VibratorModeSetOptionByName === "function") {
        const vData = VibratorModeDataLookup[lookupKey];
        if (vData?.options) {
            let bestOpt: VibratingItemOption | undefined;
            let bestScore = 0;
            for (const opt of vData.options) {
                if (InventoryBlockedOrLimited(target, item, `${vData.name}${opt.Property?.TypeRecord?.[vData.name] ?? ""}`)) continue;
                const score = scoreExtendedOptionMatch(opt.Name, opt.Name, opt.Property?.Effect, optionSettingLower, optionSettingTokens);
                if (score > bestScore) {
                    bestScore = score;
                    bestOpt = opt;
                }
            }
            if (bestOpt) {
                VibratorModeSetOptionByName(target, item, bestOpt.Name);
                CharacterRefresh(target);
                ChatRoomCharacterUpdate(target);
                const parts = [...punishResult.applied, bestOpt.Name];
                return { success: true, itemName: itemLabel, appliedConfig: parts.join(", ") };
            }
        }
    }

    // 2. Typed extended items
    if (item.Asset.Archetype === "typed" && typeof TypedItemDataLookup !== "undefined" && typeof ExtendedItemSetOption === "function") {
        const typedData = TypedItemDataLookup[lookupKey];
        if (typedData?.options) {
            const prevOpt = TypedItemFindPreviousOption(typedData, item);
            const prefix = typedData.dialogPrefix?.option ?? `${lookupKey}`;
            let bestOpt: TypedItemOption | undefined;
            let bestScore = 0;

            for (const opt of typedData.options) {
                const typeKey = `${typedData.name}${opt.Property?.TypeRecord?.[typedData.name] ?? ""}`;
                if (InventoryBlockedOrLimited(target, item, typeKey)) continue;
                if (checkImpossibleOption(target, slot, opt.Property?.Block)) continue;
                const displayLabel = getBcAssetText(`${prefix}${opt.Name}`, opt.Name);
                const score = scoreExtendedOptionMatch(opt.Name, displayLabel, opt.Property?.Effect, optionSettingLower, optionSettingTokens);
                if (score > bestScore) {
                    bestScore = score;
                    bestOpt = opt;
                }
            }

            if (bestOpt) {
                ExtendedItemSetOption(typedData, target, item, bestOpt, prevOpt, true, true);
                const appliedLabel = getBcAssetText(`${prefix}${bestOpt.Name}`, bestOpt.Name);
                const parts = [...punishResult.applied, appliedLabel];
                return { success: true, itemName: itemLabel, appliedConfig: parts.join(", ") };
            }

            if (punishResult.applied.length > 0) {
                return { success: true, itemName: itemLabel, appliedConfig: punishResult.applied.join(", ") };
            }

            const avail = getExtendedItemAvailableOptionsText(target, item);
            return {
                success: false,
                itemName: itemLabel,
                reason: `No option on ${itemLabel} matched "${settingClean}". ${avail ?? ""}`.trim(),
            };
        }
    }

    // 3. Modular extended items (supports comma/semicolon-separated clauses & "Module: Option" syntax)
    if (item.Asset.Archetype === "modular" && typeof ModularItemDataLookup !== "undefined" && typeof ExtendedItemSetOption === "function") {
        const modData = ModularItemDataLookup[lookupKey];
        if (modData?.modules && typeof ModularItemParseCurrent === "function") {
            const modPrefix = modData.dialogPrefix?.module ?? `${lookupKey}Module`;
            const optPrefix = modData.dialogPrefix?.option ?? `${lookupKey}Option`;

            const clauses = punishResult.remainingClauses.length > 0 ? punishResult.remainingClauses : [settingClean];
            const pendingUpdates: { mod: ModularItemModule; prevOpt: ModularItemOption; newOpt: ModularItemOption; modLabel: string; optLabel: string }[] = [];
            const selectedModKeys = new Set<string>();

            for (const clause of clauses) {
                const colonParts = clause.split(/[:=]/);
                const hasExplicitMod = colonParts.length >= 2;
                const modQuery = hasExplicitMod ? colonParts[0].trim().toLowerCase() : clause.toLowerCase();
                const optQuery = hasExplicitMod ? colonParts.slice(1).join(":").trim().toLowerCase() : clause.toLowerCase();
                const optTokens = optQuery.split(/[^a-z0-9]+/).filter(t => t.length >= 2);
                const modTokens = modQuery.split(/[^a-z0-9]+/).filter(t => t.length >= 2);

                const currentIndices = ModularItemParseCurrent(modData, item.Property?.TypeRecord ?? null);

                const isBroadIntent = !hasExplicitMod && /\b(strict|tight|heavy|loose|light|open)\b/i.test(clause);

                let bestSingle: { mod: ModularItemModule; prevOpt: ModularItemOption; newOpt: ModularItemOption; modLabel: string; optLabel: string; score: number } | undefined;

                for (let mIdx = 0; mIdx < modData.modules.length; mIdx++) {
                    const mod = modData.modules[mIdx];
                    if (!mod?.Options || selectedModKeys.has(mod.Key)) continue;
                    const modLabel = getBcAssetText(`${modPrefix}${mod.Name}`, mod.Name);
                    const modLabelLower = modLabel.toLowerCase();
                    const modNameLower = mod.Name.toLowerCase();
                    const modMatch = modTokens.some(t => modLabelLower.includes(t) || modNameLower.includes(t));

                    if (hasExplicitMod && !modMatch && !modLabelLower.includes(modQuery)) continue;

                    const prevOpt = mod.Options[currentIndices[mIdx]] ?? mod.Options[0];
                    let bestOptForMod: ModularItemOption | undefined;
                    let bestOptLabel = "";
                    let bestModScore = 0;

                    for (const opt of mod.Options) {
                        if (InventoryBlockedOrLimited(target, item, opt.Name)) continue;
                        if (checkImpossibleOption(target, slot, opt.Property?.Block)) continue;
                        const optLabel = getBcAssetText(`${optPrefix}${opt.Name}`, opt.Name);
                        let score = scoreExtendedOptionMatch(opt.Name, optLabel, opt.Property?.Effect, optQuery, optTokens);
                        if (score > 0 && modMatch) score += 200;
                        if (score > bestModScore) {
                            bestModScore = score;
                            bestOptForMod = opt;
                            bestOptLabel = optLabel;
                        }
                    }

                    if (bestOptForMod && bestModScore > 0) {
                        if (isBroadIntent) {
                            if (bestOptForMod.Name !== prevOpt?.Name) {
                                pendingUpdates.push({ mod, prevOpt, newOpt: bestOptForMod, modLabel, optLabel: bestOptLabel });
                                selectedModKeys.add(mod.Key);
                            }
                        } else if (!bestSingle || bestModScore > bestSingle.score) {
                            bestSingle = { mod, prevOpt, newOpt: bestOptForMod, modLabel, optLabel: bestOptLabel, score: bestModScore };
                        }
                    }
                }

                if (!isBroadIntent && bestSingle) {
                    pendingUpdates.push(bestSingle);
                    selectedModKeys.add(bestSingle.mod.Key);
                }
            }

            if (pendingUpdates.length > 0) {
                const changedLabels: string[] = [...punishResult.applied];
                for (let i = 0; i < pendingUpdates.length; i++) {
                    const u = pendingUpdates[i];
                    const isLast = i === pendingUpdates.length - 1;
                    ExtendedItemSetOption(modData, target, item, u.newOpt, u.prevOpt, isLast, isLast);
                    changedLabels.push(`${u.modLabel}=${u.optLabel}`);
                }
                return { success: true, itemName: itemLabel, appliedConfig: changedLabels.join(", ") };
            }

            if (punishResult.applied.length > 0) {
                return { success: true, itemName: itemLabel, appliedConfig: punishResult.applied.join(", ") };
            }

            const avail = getExtendedItemAvailableOptionsText(target, item);
            return {
                success: false,
                itemName: itemLabel,
                reason: `No module/option on ${itemLabel} matched "${settingClean}".\n${avail ?? ""}`.trim(),
            };
        }
    }

    if (punishResult.applied.length > 0) {
        return { success: true, itemName: itemLabel, appliedConfig: punishResult.applied.join(", ") };
    }

    return { success: false, itemName: itemLabel, reason: `${itemLabel}'s extended type is not directly configurable.` };
}

const struggleProgressBySlot = new Map<string, number>();

export function clearStruggleProgress(): void {
    struggleProgressBySlot.clear();
}

/**
 * Lets `Player` realistically attempt to struggle free from an unlocked restraint (using BC's
 * StruggleStrengthGetDifficulty) or enter a PasswordPadlock guess from its hint.
 */
export function attemptSelfEscape(
    itemIdentifier: string,
    passwordGuess?: string
): { escaped: boolean; unlocked: boolean; progress: number; description: string } {
    const matches = findMatchingWornItems(Player, itemIdentifier);
    if (matches.length === 0) {
        return { escaped: false, unlocked: false, progress: 0, description: `You are not wearing any item matching "${itemIdentifier}".` };
    }

    // Prefer an item that isn't blocked by an outer restraint
    const item = matches.find(i => !InventoryGroupIsBlocked(Player, i.Asset.Group.Name as AssetGroupItemName)) ?? matches[0];
    const slot = item.Asset.Group.Name as AssetGroupItemName;
    const itemLabel = item.Asset.Description || item.Asset.Name;
    const actorName = Player.Nickname || Player.Name || "Player";

    // Handle padlocks first
    if (item.Property?.LockedBy) {
        const lockType = item.Property.LockedBy;

        // 1. PasswordPadlock guess
        if (lockType === "PasswordPadlock" && passwordGuess && passwordGuess.trim().length > 0) {
            const cleanGuess = passwordGuess.trim().toUpperCase();
            const actualPassword = (item.Property.Password || "").trim().toUpperCase();
            if (actualPassword && cleanGuess === actualPassword) {
                InventoryUnlock(Player, slot);
                CharacterRefresh(Player);
                ChatRoomCharacterUpdate(Player);
                return {
                    escaped: false,
                    unlocked: true,
                    progress: 0,
                    description: `*${actorName} entered "${cleanGuess}" and unlocked the PasswordPadlock on their ${itemLabel}!*`,
                };
            }
            return {
                escaped: false,
                unlocked: false,
                progress: 0,
                description: `*${actorName} tried "${cleanGuess}" on the ${itemLabel}'s PasswordPadlock, but it stayed locked.*`,
            };
        }

        // 2. Expired TimerPadlock or key-unlockable lock
        const timerExpired = lockType === "TimerPadlock" && typeof item.Property.RemoveTimer === "number" && item.Property.RemoveTimer <= (typeof CurrentTime === "number" ? CurrentTime : Date.now());
        if (timerExpired || (typeof DialogCanUnlock === "function" && DialogCanUnlock(Player, item))) {
            InventoryUnlock(Player, slot);
            CharacterRefresh(Player);
            ChatRoomCharacterUpdate(Player);
            return {
                escaped: false,
                unlocked: true,
                progress: 0,
                description: `*${actorName} unlocked the ${lockType} on their ${itemLabel}.*`,
            };
        }

        const hintNote = lockType === "PasswordPadlock" && item.Property.Hint ? ` (Hint: "${item.Property.Hint}")` : "";
        return {
            escaped: false,
            unlocked: false,
            progress: 0,
            description: `*${actorName} tugged uselessly at their ${itemLabel}, which is locked by a ${lockType}${hintNote}.*`,
        };
    }

    // Unlocked item: check if another outer item blocks reaching it
    if (InventoryGroupIsBlocked(Player, slot)) {
        return {
            escaped: false,
            unlocked: false,
            progress: struggleProgressBySlot.get(slot) ?? 0,
            description: `*${actorName} squirmed in their ${itemLabel}, but another restraint blocks them from slipping it off.*`,
        };
    }

    // Calculate realistic difficulty via BC's StruggleStrengthGetDifficulty
    let difficulty = item.Difficulty ?? item.Asset.Difficulty ?? 0;
    if (typeof StruggleStrengthGetDifficulty === "function") {
        try {
            difficulty = StruggleStrengthGetDifficulty(Player, item).difficulty;
        } catch {}
    }

    // Show physical effort expression
    if (typeof CharacterSetFacialExpression === "function") {
        CharacterSetFacialExpression(Player, "Blush", difficulty >= 4 ? "High" : "Medium");
        CharacterSetFacialExpression(Player, "Eyebrows", "Lowered");
    }

    // Very tight/impossible restraints (difficulty >= 8) cannot be solo-escaped easily
    if (difficulty >= 8) {
        ChatRoomCharacterUpdate(Player);
        return {
            escaped: false,
            unlocked: false,
            progress: struggleProgressBySlot.get(slot) ?? 0,
            description: `*${actorName} strained desperately against their ${itemLabel}, but it's far too tight to slip free!*`,
        };
    }

    const prevProgress = struggleProgressBySlot.get(slot) ?? 0;
    const gain = Math.max(15, Math.min(100, Math.round(62 - difficulty * 7 + Math.random() * 18)));
    const nextProgress = Math.min(100, prevProgress + gain);

    if (nextProgress >= 100) {
        struggleProgressBySlot.delete(slot);
        const removed = removeItemFromGroup(Player, slot, true);
        if (removed) {
            return {
                escaped: true,
                unlocked: false,
                progress: 100,
                description: `*${actorName} struggled hard and managed to slip free from their ${itemLabel}!*`,
            };
        }
    }

    struggleProgressBySlot.set(slot, nextProgress);
    ChatRoomCharacterUpdate(Player);
    return {
        escaped: false,
        unlocked: false,
        progress: nextProgress,
        description: `*${actorName} struggled against their ${itemLabel} (loosened ${nextProgress}%).*`,
    };
}

export interface MainActionDefinition {
    name: string;
    bcActivity: ActivityName;
    defaultGroups: AssetGroupItemName[];
    needsHandheld?: boolean;
    defaultItemHint?: string;
    pastTense: string;
}

const MAIN_ACTIONS: Record<string, MainActionDefinition> = {
    // Basic hand/body activities
    pet: { name: "Pet", bcActivity: "Pet", defaultGroups: ["ItemHead", "ItemNeck"], pastTense: "petted" },
    caress: { name: "Caress", bcActivity: "Caress", defaultGroups: ["ItemHead", "ItemTorso", "ItemArms"], pastTense: "caressed" },
    kiss: { name: "Kiss", bcActivity: "Kiss", defaultGroups: ["ItemHead", "ItemNeck", "ItemMouth"], pastTense: "kissed" },
    cuddle: { name: "Cuddle", bcActivity: "Cuddle", defaultGroups: ["ItemArms", "ItemTorso"], pastTense: "cuddled" },
    tickle: { name: "Tickle", bcActivity: "Tickle", defaultGroups: ["ItemTorso", "ItemFeet", "ItemLegs"], pastTense: "tickled" },
    pinch: { name: "Pinch", bcActivity: "Pinch", defaultGroups: ["ItemBreast", "ItemNipples", "ItemButt"], pastTense: "pinched" },
    bite: { name: "Bite", bcActivity: "Bite", defaultGroups: ["ItemNeck", "ItemArms", "ItemBreast", "ItemButt"], pastTense: "bit" },
    lick: { name: "Lick", bcActivity: "Lick", defaultGroups: ["ItemHead", "ItemNeck", "ItemBreast", "ItemVulva"], pastTense: "licked" },
    slap: { name: "Slap", bcActivity: "Slap", defaultGroups: ["ItemHead", "ItemBreast", "ItemButt"], pastTense: "slapped" },
    spank: { name: "Spank", bcActivity: "Spank", defaultGroups: ["ItemButt", "ItemLegs"], pastTense: "spanked" },
    strugglearms: { name: "StruggleArms", bcActivity: "StruggleArms", defaultGroups: ["ItemArms"], pastTense: "struggled against arm restraints" },
    strugglelegs: { name: "StruggleLegs", bcActivity: "StruggleLegs", defaultGroups: ["ItemLegs", "ItemFeet"], pastTense: "struggled against leg restraints" },
    moangag: { name: "MoanGag", bcActivity: "MoanGag", defaultGroups: ["ItemMouth"], pastTense: "moaned through the gag" },
    wiggle: { name: "Wiggle", bcActivity: "Wiggle", defaultGroups: ["ItemTorso", "ItemButt"], pastTense: "wiggled" },
    // Handheld-object activities (auto-equips matching owned ItemHandheld on Player)
    whip: { name: "Whip", bcActivity: "SpankItem", defaultGroups: ["ItemButt", "ItemTorso", "ItemLegs", "ItemBreast"], needsHandheld: true, defaultItemHint: "whip", pastTense: "whipped" },
    cane: { name: "Cane", bcActivity: "SpankItem", defaultGroups: ["ItemButt", "ItemLegs", "ItemTorso"], needsHandheld: true, defaultItemHint: "cane", pastTense: "caned" },
    crop: { name: "Crop", bcActivity: "SpankItem", defaultGroups: ["ItemButt", "ItemBreast", "ItemTorso", "ItemLegs"], needsHandheld: true, defaultItemHint: "crop", pastTense: "struck with a crop" },
    paddle: { name: "Paddle", bcActivity: "SpankItem", defaultGroups: ["ItemButt", "ItemLegs"], needsHandheld: true, defaultItemHint: "paddle", pastTense: "paddled" },
    flogger: { name: "Flogger", bcActivity: "SpankItem", defaultGroups: ["ItemButt", "ItemTorso", "ItemBreast", "ItemLegs"], needsHandheld: true, defaultItemHint: "flogger", pastTense: "flogged" },
    spankitem: { name: "SpankItem", bcActivity: "SpankItem", defaultGroups: ["ItemButt", "ItemTorso", "ItemLegs", "ItemBreast"], needsHandheld: true, pastTense: "struck with a handheld toy" },
    tickleitem: { name: "TickleItem", bcActivity: "TickleItem", defaultGroups: ["ItemTorso", "ItemFeet", "ItemBreast", "ItemLegs"], needsHandheld: true, defaultItemHint: "feather", pastTense: "tickled with a handheld toy" },
    shockitem: { name: "ShockItem", bcActivity: "ShockItem", defaultGroups: ["ItemTorso", "ItemButt", "ItemLegs", "ItemBreast"], needsHandheld: true, defaultItemHint: "cattle", pastTense: "shocked with a handheld device" },
    rubitem: { name: "RubItem", bcActivity: "RubItem", defaultGroups: ["ItemVulva", "ItemBreast", "ItemTorso", "ItemButt"], needsHandheld: true, defaultItemHint: "wand", pastTense: "teased with a handheld toy" },
    pouritem: { name: "PourItem", bcActivity: "PourItem", defaultGroups: ["ItemTorso", "ItemBreast", "ItemButt", "ItemLegs"], needsHandheld: true, defaultItemHint: "candle", pastTense: "dripped wax/liquid on" },
    brushitem: { name: "BrushItem", bcActivity: "BrushItem", defaultGroups: ["ItemHead", "ItemTorso"], needsHandheld: true, defaultItemHint: "brush", pastTense: "brushed" },
    // Sensual & intimate/sexual activities
    nibble: { name: "Nibble", bcActivity: "Nibble", defaultGroups: ["ItemNeck", "ItemEars", "ItemBreast", "ItemNipples"], pastTense: "nibbled" },
    choke: { name: "Choke", bcActivity: "Choke", defaultGroups: ["ItemNeck"], pastTense: "choked" },
    collargrab: { name: "CollarGrab", bcActivity: "CollarGrab", defaultGroups: ["ItemNeck"], pastTense: "grabbed the collar of" },
    frenchkiss: { name: "FrenchKiss", bcActivity: "FrenchKiss", defaultGroups: ["ItemMouth"], pastTense: "french-kissed" },
    grope: { name: "Grope", bcActivity: "Grope", defaultGroups: ["ItemBreast", "ItemButt", "ItemVulva"], pastTense: "groped" },
    rub: { name: "Rub", bcActivity: "Rub", defaultGroups: ["ItemVulva", "ItemBreast", "ItemButt"], pastTense: "rubbed" },
    suck: { name: "Suck", bcActivity: "Suck", defaultGroups: ["ItemNipples", "ItemBreast", "ItemHands", "ItemFeet"], pastTense: "sucked" },
    masturbatehand: { name: "MasturbateHand", bcActivity: "MasturbateHand", defaultGroups: ["ItemVulva", "ItemButt"], pastTense: "pleasured by hand" },
    masturbatetongue: { name: "MasturbateTongue", bcActivity: "MasturbateTongue", defaultGroups: ["ItemVulva", "ItemButt"], pastTense: "pleasured orally" },
    masturbatefoot: { name: "MasturbateFoot", bcActivity: "MasturbateFoot", defaultGroups: ["ItemVulva"], pastTense: "pleasured with a foot" },
    penetrateslow: { name: "PenetrateSlow", bcActivity: "PenetrateSlow", defaultGroups: ["ItemVulva", "ItemButt"], pastTense: "slowly penetrated" },
    penetratefast: { name: "PenetrateFast", bcActivity: "PenetrateFast", defaultGroups: ["ItemVulva", "ItemButt"], pastTense: "vigorously penetrated" },
    masturbateitem: { name: "MasturbateItem", bcActivity: "MasturbateItem", defaultGroups: ["ItemVulva", "ItemBreast"], needsHandheld: true, defaultItemHint: "wand", pastTense: "pleasured with a handheld vibrator" },
    penetrateitem: { name: "PenetrateItem", bcActivity: "PenetrateItem", defaultGroups: ["ItemVulva", "ItemButt"], needsHandheld: true, defaultItemHint: "dildo", pastTense: "penetrated with a handheld toy" },
};

export const INTIMATE_ACTION_NAMES: string[] = [
    "FrenchKiss",
    "Grope",
    "Rub",
    "Suck",
    "MasturbateHand",
    "MasturbateTongue",
    "MasturbateFoot",
    "PenetrateSlow",
    "PenetrateFast",
    "MasturbateItem",
    "PenetrateItem",
];

const BODY_PART_TO_GROUP: Record<string, AssetGroupItemName> = {
    head: "ItemHead",
    face: "ItemHead",
    cheek: "ItemHead",
    mouth: "ItemMouth",
    neck: "ItemNeck",
    arms: "ItemArms",
    hands: "ItemHands",
    torso: "ItemTorso",
    chest: "ItemTorso",
    breasts: "ItemBreast",
    breast: "ItemBreast",
    nipples: "ItemNipples",
    butt: "ItemButt",
    bottom: "ItemButt",
    vulva: "ItemVulva",
    pelvis: "ItemPelvis",
    legs: "ItemLegs",
    thighs: "ItemLegs",
    feet: "ItemFeet",
};

function assetSupportsActivity(asset: Asset, activityName: ActivityName): boolean {
    if (Array.isArray(asset.AllowActivity) && asset.AllowActivity.includes(activityName)) {
        return true;
    }
    if (typeof asset.DynamicActivity === "function") {
        try {
            if (asset.DynamicActivity(Player) === activityName) return true;
        } catch {}
    }
    return false;
}

/**
 * Ensures `Player` is holding an owned `ItemHandheld` supporting `requiredActivity` (preferring `itemHint`).
 * Reuses the currently held item if it already matches; otherwise swaps `ItemHandheld` if unlocked.
 */
function ensureHandheldForActivity(
    requiredActivity: ActivityName,
    itemHint?: string
): { item?: Item; error?: string } {
    if (typeof Player.CanInteract === "function" && !Player.CanInteract()) {
        return { error: "Cannot hold or use a handheld item while your arms/hands are bound." };
    }
    if (InventoryGroupIsBlocked(Player, "ItemHandheld")) {
        return { error: "Your ItemHandheld slot is blocked by a restraint." };
    }

    const hintLower = (itemHint || "").trim().toLowerCase();
    const hintTokens = hintLower.split(/[^a-z0-9]+/).filter(t => t.length >= 3);

    // Check if Player is already holding a suitable item
    const currentHeld = InventoryGet(Player, "ItemHandheld");
    if (currentHeld?.Asset && assetSupportsActivity(currentHeld.Asset, requiredActivity)) {
        if (!hintLower) {
            return { item: currentHeld };
        }
        const hay = `${currentHeld.Asset.Name} ${currentHeld.Asset.Description || ""}`.toLowerCase();
        if (hay.includes(hintLower) || (hintTokens.length > 0 && hintTokens.every(t => hay.includes(t)))) {
            return { item: currentHeld };
        }
    }

    if (currentHeld?.Property?.LockedBy) {
        const desc = currentHeld.Asset.Description || currentHeld.Asset.Name;
        return { error: `Cannot switch handheld item because ${desc} is locked in your hand.` };
    }

    // Search Player's owned & allowed ItemHandheld assets supporting this activity
    const ownedHandhelds = getItemListByGroup(Player, "ItemHandheld").filter(a => assetSupportsActivity(a, requiredActivity));
    if (ownedHandhelds.length === 0) {
        return { error: `You do not own any handheld item that supports ${requiredActivity}.` };
    }

    let bestAsset: Asset = ownedHandhelds[0];
    let bestScore = -Infinity;
    for (const asset of ownedHandhelds) {
        const nameLower = asset.Name.toLowerCase();
        const descLower = (asset.Description || "").toLowerCase();
        const hay = `${nameLower} ${descLower}`;
        let score = Math.random() * 10;

        if (hintLower) {
            if (nameLower === hintLower || descLower === hintLower) score += 1000;
            else if (descLower.includes(hintLower) || nameLower.includes(hintLower)) score += 350;
            else {
                for (const t of hintTokens) {
                    if (hay.includes(t)) score += 90;
                }
            }
        }
        if (score > bestScore) {
            bestScore = score;
            bestAsset = asset;
        }
    }

    InventoryWear(Player, bestAsset.Name, "ItemHandheld");
    CharacterRefresh(Player);
    ChatRoomCharacterUpdate(Player);

    const equipped = InventoryGet(Player, "ItemHandheld");
    if (!equipped || equipped.Asset.Name !== bestAsset.Name) {
        return { error: `BC prevented equipping ${bestAsset.Description || bestAsset.Name} in ItemHandheld.` };
    }
    return { item: equipped };
}

export type FacialMoodName =
    | "neutral" | "happy" | "smirk" | "devious" | "angry"
    | "shy" | "flustered" | "horny" | "lewd" | "ahegao"
    | "pained" | "scared" | "surprised" | "dazed" | "pout";

interface FacialPreset {
    Eyes?: ExpressionNameMap["Eyes"];
    Eyebrows?: ExpressionNameMap["Eyebrows"];
    Mouth?: ExpressionNameMap["Mouth"];
    Blush?: ExpressionNameMap["Blush"];
    Fluids?: ExpressionNameMap["Fluids"];
}

export const FACIAL_MOODS: Record<FacialMoodName, FacialPreset> = {
    neutral: { Eyes: null, Eyebrows: null, Mouth: null, Blush: null, Fluids: null },
    happy: { Eyes: "ShylyHappy", Eyebrows: "Soft", Mouth: "Happy", Blush: "Low", Fluids: null },
    smirk: { Eyes: null, Eyebrows: "OneRaised", Mouth: "Smirk", Blush: null, Fluids: null },
    devious: { Eyes: null, Eyebrows: "Lowered", Mouth: "Devious", Blush: "Low", Fluids: null },
    angry: { Eyes: "Angry", Eyebrows: "Angry", Mouth: "Angry", Blush: "Low", Fluids: null },
    shy: { Eyes: "Shy", Eyebrows: "Soft", Mouth: "Pout", Blush: "Medium", Fluids: null },
    flustered: { Eyes: "Shy", Eyebrows: "Raised", Mouth: "HalfOpen", Blush: "High", Fluids: null },
    horny: { Eyes: "Horny", Eyebrows: "Soft", Mouth: "LipBite", Blush: "High", Fluids: null },
    lewd: { Eyes: "Lewd", Eyebrows: "Soft", Mouth: "Moan", Blush: "VeryHigh", Fluids: "DroolLow" },
    ahegao: { Eyes: "VeryLewd", Eyebrows: "Raised", Mouth: "Ahegao", Blush: "Extreme", Fluids: "DroolMedium" },
    pained: { Eyes: "Closed", Eyebrows: "Lowered", Mouth: "Pained", Blush: "Medium", Fluids: "TearsLow" },
    scared: { Eyes: "Scared", Eyebrows: "Raised", Mouth: "Open", Blush: "Low", Fluids: null },
    surprised: { Eyes: "Surprised", Eyebrows: "Raised", Mouth: "Open", Blush: null, Fluids: null },
    dazed: { Eyes: "Dazed", Eyebrows: "Soft", Mouth: "HalfOpen", Blush: "High", Fluids: null },
    pout: { Eyes: null, Eyebrows: "Lowered", Mouth: "Pout", Blush: "Low", Fluids: null },
};

export interface SetExpressionOptions {
    mood?: FacialMoodName;
    blush?: ExpressionNameMap["Blush"];
    eyes?: ExpressionNameMap["Eyes"];
    mouth?: ExpressionNameMap["Mouth"];
    eyebrows?: ExpressionNameMap["Eyebrows"];
    fluids?: ExpressionNameMap["Fluids"];
}

export function setCharacterExpression(
    target: Character,
    options: SetExpressionOptions
): { success: boolean; description: string } {
    if (typeof CharacterSetFacialExpression !== "function") {
        return { success: false, description: "Facial expression API unavailable." };
    }

    const preset: FacialPreset = options.mood && FACIAL_MOODS[options.mood] ? { ...FACIAL_MOODS[options.mood] } : {};
    if (options.eyes !== undefined) preset.Eyes = options.eyes;
    if (options.eyebrows !== undefined) preset.Eyebrows = options.eyebrows;
    if (options.mouth !== undefined) preset.Mouth = options.mouth;
    if (options.blush !== undefined) preset.Blush = options.blush;
    if (options.fluids !== undefined) preset.Fluids = options.fluids;

    const appliedParts: string[] = [];
    if (preset.Eyes !== undefined) {
        CharacterSetFacialExpression(target, "Eyes", preset.Eyes);
        appliedParts.push(`Eyes=${preset.Eyes ?? "default"}`);
    }
    if (preset.Eyebrows !== undefined) {
        CharacterSetFacialExpression(target, "Eyebrows", preset.Eyebrows);
        appliedParts.push(`Eyebrows=${preset.Eyebrows ?? "default"}`);
    }
    if (preset.Mouth !== undefined) {
        CharacterSetFacialExpression(target, "Mouth", preset.Mouth);
        appliedParts.push(`Mouth=${preset.Mouth ?? "default"}`);
    }
    if (preset.Blush !== undefined) {
        CharacterSetFacialExpression(target, "Blush", preset.Blush);
        appliedParts.push(`Blush=${preset.Blush ?? "none"}`);
    }
    if (preset.Fluids !== undefined) {
        CharacterSetFacialExpression(target, "Fluids", preset.Fluids);
        appliedParts.push(`Fluids=${preset.Fluids ?? "none"}`);
    }

    if (appliedParts.length === 0) {
        return { success: false, description: "No facial expression specified." };
    }

    ChatRoomCharacterUpdate(target);
    const label = options.mood ? `${options.mood} (${appliedParts.join(", ")})` : appliedParts.join(", ");
    return { success: true, description: `Set your facial expression to ${label}.` };
}

export function performCharacterAction(
    target: Character,
    actionName: string,
    options?: { itemHint?: string; bodyPart?: string }
): { success: boolean; description: string; activityRan: boolean; itemUsed?: string; reason?: string } {
    const key = actionName.toLowerCase().replace(/[\s_-]/g, "");
    const actionDef = MAIN_ACTIONS[key];
    if (!actionDef) {
        return { success: false, description: `*Action "${actionName}" not recognized.*`, activityRan: false, reason: "Unknown action" };
    }

    let heldItem: Item | undefined;
    if (actionDef.needsHandheld) {
        const hint = options?.itemHint?.trim() || actionDef.defaultItemHint;
        const heldRes = ensureHandheldForActivity(actionDef.bcActivity, hint);
        if (!heldRes.item) {
            return {
                success: false,
                description: heldRes.error || `Could not equip handheld item for ${actionDef.name}.`,
                activityRan: false,
                reason: heldRes.error,
            };
        }
        heldItem = heldRes.item;
    }

    // Build ordered list of candidate target groups (requested bodyPart first, then defaults)
    const candidateGroups: AssetGroupItemName[] = [];
    if (options?.bodyPart) {
        const cleanPart = options.bodyPart.trim().toLowerCase();
        const mapped = BODY_PART_TO_GROUP[cleanPart] ?? (options.bodyPart.trim() as AssetGroupItemName);
        if (mapped) candidateGroups.push(mapped);
    }
    for (const g of actionDef.defaultGroups) {
        if (!candidateGroups.includes(g)) candidateGroups.push(g);
    }

    let activityRan = false;
    let reason: string | undefined;

    if (typeof ActivityRun === "function") {
        // Prefer BC's native ActivityAllowedForGroup so item activities, blocks, and permissions are exact
        if (typeof ActivityAllowedForGroup === "function") {
            for (const groupName of candidateGroups) {
                const allowedList = ActivityAllowedForGroup(target, groupName);
                const match = allowedList.find(ia => {
                    if (ia.Activity.Name !== actionDef.bcActivity) return false;
                    if (ia.Blocked) return false;
                    if (heldItem) {
                        return ia.Item?.Asset?.Name === heldItem.Asset.Name;
                    }
                    return true;
                });
                if (match) {
                    const targetGroup = typeof AssetGroup !== "undefined"
                        ? AssetGroup.find((g: any) => g.Name === groupName)
                        : undefined;
                    if (targetGroup) {
                        try {
                            ActivityRun(Player, target, targetGroup as any, match, true);
                            activityRan = true;
                            break;
                        } catch (err: any) {
                            reason = err?.message || String(err);
                            console.warn("AIChar: ActivityRun failed:", err);
                        }
                    }
                }
            }
            if (!activityRan && !reason) {
                reason = `Activity ${actionDef.bcActivity} is blocked or unavailable on ${target.Nickname || target.Name} (check clothing, restraints, or BC activity permissions).`;
            }
        } else if (typeof ActivityFemale3DCG !== "undefined") {
            const act = ActivityFemale3DCG.find((a: any) => a.Name === actionDef.bcActivity);
            if (act) {
                const groupName = candidateGroups[0] || "ItemButt";
                const targetGroup = typeof AssetGroup !== "undefined" ? AssetGroup.find((g: any) => g.Name === groupName) : undefined;
                if (targetGroup) {
                    try {
                        ActivityRun(Player, target, targetGroup as any, { Activity: act, Group: targetGroup.Name as any, Item: heldItem }, true);
                        activityRan = true;
                    } catch (err: any) {
                        reason = err?.message || String(err);
                        console.warn("AIChar: ActivityRun failed:", err);
                    }
                }
            }
        }
    }

    const targetName = target.Nickname || target.Name || "the target";
    const actorName = Player.Nickname || Player.Name || "Player";
    const itemLabel = heldItem ? (heldItem.Asset.Description || heldItem.Asset.Name) : undefined;
    const withItemNote = itemLabel ? ` with ${itemLabel}` : "";

    return {
        success: activityRan || !actionDef.needsHandheld,
        description: activityRan
            ? `*${actorName} ${actionDef.pastTense} ${targetName}${withItemNote}.*`
            : (reason ? `Could not perform ${actionDef.name} on ${targetName}: ${reason}` : `*${actorName} ${actionDef.pastTense} ${targetName}${withItemNote}.*`),
        activityRan,
        itemUsed: itemLabel,
        reason,
    };
}
