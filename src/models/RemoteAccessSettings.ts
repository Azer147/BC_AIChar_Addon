export enum RemoteAccessRole {
    BlackList = -1,
    Public = 0,
    Friends = 1,
    WhiteList = 2,
    Lovers = 3,
    Mistress = 4,
    Owner = 5,
    Player = 6,
}

export interface RemoteAccessSettings {
    enable: boolean;

    mistressList: { memberNumber: number; memberName: string }[];
    ownerList: { memberNumber: number; memberName: string }[];

    // Role required to remotely turn AI on/off, manage personas, rules, and allowed actions.
    aiSettingsPermission: RemoteAccessRole;
    // Role required to edit Remote Access permissions and Owner/Mistress lists.
    remoteAccessSettingsPermission: RemoteAccessRole;
}

export const DefaultRemoteAccessSettings: RemoteAccessSettings = {
    enable: true,

    mistressList: [],
    ownerList: [],

    aiSettingsPermission: RemoteAccessRole.Player,
    remoteAccessSettingsPermission: RemoteAccessRole.Player,
};

export function getAICharAccessRoleOnTargetChar(
    senderMemberNumber: number,
    targetChar: OtherCharacter | PlayerCharacter
): RemoteAccessRole {
    if (targetChar.IsPlayer()) return RemoteAccessRole.Player;

    if (targetChar.BlackList?.includes(senderMemberNumber)) {
        return RemoteAccessRole.BlackList;
    }

    if (typeof targetChar.IsOwnedByMemberNumber === "function" && targetChar.IsOwnedByMemberNumber(senderMemberNumber)) {
        return RemoteAccessRole.Owner;
    }
    const remoteCfg = targetChar.AIChar?.RemoteAccessSettings;
    if (remoteCfg?.ownerList?.some(value => value.memberNumber == senderMemberNumber)) {
        return RemoteAccessRole.Owner;
    }

    if (remoteCfg?.mistressList?.some(value => value.memberNumber == senderMemberNumber)) {
        return RemoteAccessRole.Mistress;
    }

    if (typeof targetChar.IsLoverOfMemberNumber === "function" && targetChar.IsLoverOfMemberNumber(senderMemberNumber)) {
        return RemoteAccessRole.Lovers;
    }
    if (targetChar.WhiteList?.includes(senderMemberNumber)) {
        return RemoteAccessRole.WhiteList;
    }
    if (
        (typeof targetChar.IsFriend === "function" && targetChar.IsFriend()) ||
        (targetChar.MemberNumber !== undefined && Player.FriendList?.includes(targetChar.MemberNumber))
    ) {
        return RemoteAccessRole.Friends;
    }

    return RemoteAccessRole.Public;
}

export function isPlayerHaveRemoteAccess(
    C: OtherCharacter | PlayerCharacter,
    roleRequired: RemoteAccessRole | undefined
): boolean {
    if (Player.MemberNumber === undefined) return false;
    return isCharHaveRemoteAccessOnTarget(Player.MemberNumber, C, roleRequired);
}

export function isCharHaveRemoteAccessOnTarget(
    senderMemberNumber: number,
    targetChar: OtherCharacter | PlayerCharacter,
    roleRequired: RemoteAccessRole | undefined
): boolean {
    if (!targetChar.IsPlayer() && targetChar.AIChar?.RemoteAccessSettings?.enable === false) {
        return false;
    }

    const role = getAICharAccessRoleOnTargetChar(senderMemberNumber, targetChar);

    if (role == RemoteAccessRole.BlackList) {
        return false;
    }
    if (role == RemoteAccessRole.Player) {
        return true;
    }
    if (roleRequired == undefined) {
        return false;
    }
    return role >= roleRequired;
}
