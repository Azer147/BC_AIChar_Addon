import { GuiHelper, GuiFormField } from "./GuiHelper";
import GuiViewBase from "./GuiViewBase";
import { GuiMainView } from "./GuiMainView";
import { getCharacterRemoteAccessSettings, saveSettings } from "@/utility/CharacterWrapper";
import { isPlayerHaveRemoteAccess, RemoteAccessSettings } from "@/models/RemoteAccessSettings";
import { getNameOrNickname } from "@/utility/utility";
import { RemoteModule } from "@/modules/RemoteModule";

export class GuiRemoteAccessSettingsView extends GuiViewBase {
    private shouldSaveSetting: boolean = false;
    private settings!: RemoteAccessSettings;

    private HELP_BASE_REMOTE_TEXT = `
        Control who can remotely configure or toggle your AI Character settings.<br>
        <br>
        Higher roles automatically inherit access from lower roles:<br>
        <strong>Public &lt; Friends &lt; Whitelist &lt; Lovers &lt; Mistress &lt; Owner &lt; Player Only</strong><br>
        <br>
        - Your BC Owner is automatically treated as <strong>Owner</strong>.<br>
        - Your <strong>OpenRouter API key</strong> and <strong>Wardrobe outfits</strong> are never shared or editable remotely.<br>
        - Open another player's remote AI panel from the room picker below or with <code>/aichar &lt;PlayerName&gt;</code>.
    `;

    private STRINGS = {
        PAGE_TITLE: "Remote Access Settings",
        HELP_BASE_REMOTE_TITLE: "Remote Access Overview",
        TITLE_OPEN_REMOTE: "Open Another Character's AI Settings",
        TITLE_SECTION_GENERAL: "Remote Permissions",
        TITLE_SECTION_OWNER_LIST: "Owner / Mistress List",

        BTN_ADD_MISTRESS: "Add Mistress",
        BTN_ADD_OWNER: "Add Owner",
        BTN_REMOVE: "Remove",

        ERROR_ADD_ROLE_TITLE: "Cannot Add Role",
        ERROR_ADD_ROLE_ALREADY_EXIST: "Member is already in Mistress or Owner list.",
        ERROR_ADD_ROLE_CANNOT_FIND_CHAR: "Cannot find character in the current room.",
    };

    constructor(parent: HTMLDivElement, C: OtherCharacter | PlayerCharacter) {
        super(parent, C);

        const settings = getCharacterRemoteAccessSettings(this.character);
        if (!settings) {
            GuiHelper.buildErrorPage(parent);
            return;
        }
        this.settings = settings;

        this.buildRemoteAccessSettingsPage();
    }

    public update() {}

    public unload() {
        if (this.shouldSaveSetting) {
            saveSettings(this.character);
            if (this.character.IsPlayer()) {
                RemoteModule.boradcastAICharSettings(false);
            }
        }
    }

    private getRemoteAccessRoleSelectOption(): { value: string; label: string }[] {
        return [
            { value: "0", label: "Public (Everyone except blacklist)" },
            { value: "1", label: "Friends (and above)" },
            { value: "2", label: "Whitelist (and above)" },
            { value: "3", label: "Lovers (and above)" },
            { value: "4", label: "Mistress (and above)" },
            { value: "5", label: "Owner (and above)" },
            { value: "6", label: "Player Only (Disabled for others)" },
        ];
    }

    private showErrorDialog(title: string, description: string) {
        GuiHelper.showDialog(
            title,
            description,
            [{ label: "OK", onClick: () => {}, isPrimary: true }]
        );
    }

    private addCharToRoleList(memberNumberStr: string, role: "mistress" | "owner") {
        const memberNumber = parseInt(memberNumberStr, 10);
        const C = ChatRoomGetCharacter(memberNumber) as OtherCharacter | null;
        if (!C) {
            this.showErrorDialog(this.STRINGS.ERROR_ADD_ROLE_TITLE, this.STRINGS.ERROR_ADD_ROLE_CANNOT_FIND_CHAR);
            return;
        }
        const memberName = getNameOrNickname(C);

        if (
            this.settings.mistressList.some(m => m.memberNumber == memberNumber) ||
            this.settings.ownerList.some(m => m.memberNumber == memberNumber)
        ) {
            this.showErrorDialog(this.STRINGS.ERROR_ADD_ROLE_TITLE, this.STRINGS.ERROR_ADD_ROLE_ALREADY_EXIST);
            return;
        }

        if (role == "mistress") {
            this.settings.mistressList.push({ memberNumber, memberName });
        } else {
            this.settings.ownerList.push({ memberNumber, memberName });
        }
        this.shouldSaveSetting = true;
    }

    private removeCharFromRoleList(memberNumber: number) {
        const idxM = this.settings.mistressList.findIndex(m => m.memberNumber == memberNumber);
        if (idxM !== -1) {
            this.settings.mistressList.splice(idxM, 1);
            this.shouldSaveSetting = true;
            return;
        }
        const idxO = this.settings.ownerList.findIndex(m => m.memberNumber == memberNumber);
        if (idxO !== -1) {
            this.settings.ownerList.splice(idxO, 1);
            this.shouldSaveSetting = true;
        }
    }

    public buildRemoteAccessSettingsPage() {
        GuiHelper.createContentTitle(this.parent, this.STRINGS.PAGE_TITLE, true);

        const form = document.createElement("div");
        form.style.display = "flex";
        form.style.flexDirection = "column";
        form.style.gap = "0.9em";

        form.appendChild(GuiHelper.createInfoSection("info", this.STRINGS.HELP_BASE_REMOTE_TITLE, this.HELP_BASE_REMOTE_TEXT));

        if (this.character.IsPlayer()) {
            GuiHelper.createContentTitle(form, this.STRINGS.TITLE_OPEN_REMOTE);
            this.appendOpenRemoteCharacterSection(form);
        }

        GuiHelper.createContentTitle(form, this.STRINGS.TITLE_SECTION_GENERAL);
        this.appendPermissionsSection(form);

        GuiHelper.createContentTitle(form, this.STRINGS.TITLE_SECTION_OWNER_LIST);
        this.appendManageOwnerList(form);

        this.parent.appendChild(form);
    }

    private appendOpenRemoteCharacterSection(container: HTMLElement): void {
        const card = document.createElement("div");
        card.className = "aichar-feature-card is-enabled";
        card.style.padding = "0.9em 1em";
        card.style.display = "flex";
        card.style.flexDirection = "column";
        card.style.gap = "0.6em";

        const others = (typeof ChatRoomCharacter !== "undefined" ? ChatRoomCharacter : [])
            .filter(c => !c.IsPlayer() && c.MemberNumber !== undefined);

        if (others.length === 0) {
            const emptyNote = document.createElement("div");
            emptyNote.style.fontSize = "0.9em";
            emptyNote.style.color = "var(--aichar-text-muted)";
            emptyNote.innerText = "Join a chat room with other AIChar users to open their remote AI panel.";
            card.appendChild(emptyNote);
            container.appendChild(card);
            return;
        }

        const FIELD_TARGET: GuiFormField = {
            html_id: "aichar-remote-open-target",
            label: "Character in Room",
            type: "select",
            options: others.map(c => {
                const other = c as OtherCharacter;
                const statusTag = other.AIChar
                    ? (isPlayerHaveRemoteAccess(other, other.AIChar.RemoteAccessSettings?.aiSettingsPermission)
                        ? " [AI Editable]"
                        : " [AIChar Synced]")
                    : " [Not Synced / No Addon]";
                return {
                    value: String(c.MemberNumber),
                    label: `${getNameOrNickname(c)} (#${c.MemberNumber})${statusTag}`,
                };
            }),
        };

        const openBtn = document.createElement("button");
        openBtn.className = "aichar-main-btn";
        openBtn.innerText = "Open Remote UI";
        openBtn.style.alignSelf = "flex-end";
        openBtn.onclick = () => {
            const memberNum = parseInt(GuiHelper.getFormFieldValue(card, FIELD_TARGET) as string, 10);
            const target = ChatRoomGetCharacter(memberNum) as OtherCharacter | null;
            if (!target || target.MemberNumber === undefined) {
                this.showErrorDialog("Character Not Found", this.STRINGS.ERROR_ADD_ROLE_CANNOT_FIND_CHAR);
                return;
            }
            if (this.shouldSaveSetting) {
                saveSettings(this.character);
                RemoteModule.boradcastAICharSettings(false);
                this.shouldSaveSetting = false;
            }
            GuiMainView.Show(target);
            RemoteModule.requestCharacterAICharSettings(target.MemberNumber).catch(() => {});
        };

        const row = GuiHelper.createTwoElemRow(GuiHelper.createFormField(FIELD_TARGET), openBtn);
        row.style.alignItems = "flex-end";
        card.appendChild(row);
        container.appendChild(card);
    }

    private appendPermissionsSection(container: HTMLElement): void {
        const prefixId = "aichar-remote-access";
        const canEditRemote = isPlayerHaveRemoteAccess(
            this.character,
            this.character.AIChar?.RemoteAccessSettings?.remoteAccessSettingsPermission
        );

        const FIELD_ENABLE: GuiFormField = {
            html_id: `${prefixId}-enable`,
            label: "Allow Remote Access from other players",
            description: "Master switch for incoming remote edits to your settings.",
            type: "checkbox",
            disable: !canEditRemote,
            default_value: this.settings.enable !== false,
            onChange: (value: boolean) => {
                this.settings.enable = value;
                this.shouldSaveSetting = true;
            },
        };

        const FIELD_AI_PERM: GuiFormField = {
            html_id: `${prefixId}-ai-settings`,
            label: "Configure & Control AI Settings",
            description: "Who can remotely toggle AI on/off, pick/edit personas, adjust awareness/actions/pacing, and set Model ID (API key remains private).",
            type: "select",
            disable: !canEditRemote,
            default_value: String(this.settings.aiSettingsPermission ?? 6),
            options: this.getRemoteAccessRoleSelectOption(),
            onChange: (value: string) => {
                this.settings.aiSettingsPermission = parseInt(value, 10);
                this.shouldSaveSetting = true;
            },
        };

        const FIELD_REMOTE_PERM: GuiFormField = {
            html_id: `${prefixId}-remote-settings`,
            label: "Edit Remote Access Settings",
            description: "Who can change these Remote Access permissions and add/remove Owner or Mistress roles.",
            type: "select",
            disable: !canEditRemote,
            default_value: String(this.settings.remoteAccessSettingsPermission ?? 6),
            options: this.getRemoteAccessRoleSelectOption(),
            onChange: (value: string) => {
                this.settings.remoteAccessSettingsPermission = parseInt(value, 10);
                this.shouldSaveSetting = true;
            },
        };

        const featureTuple = GuiHelper.createFeatureToggleCard(FIELD_ENABLE, this.settings.enable !== false);
        const card = featureTuple.card;
        const content = featureTuple.contentArea;

        content.appendChild(GuiHelper.createTwoElemRow(
            GuiHelper.createFormField(FIELD_AI_PERM),
            GuiHelper.createFormField(FIELD_REMOTE_PERM)
        ));
        container.appendChild(card);
    }

    private updateRoleList(roleList: HTMLElement) {
        roleList.innerHTML = "";

        for (const memberInfo of this.settings.ownerList) {
            const elemText = `Owner: ${memberInfo.memberName} (${memberInfo.memberNumber})`;
            roleList.appendChild(this.buildSingleRoleListElem(roleList, elemText, memberInfo.memberNumber));
        }
        for (const memberInfo of this.settings.mistressList) {
            const elemText = `Mistress: ${memberInfo.memberName} (${memberInfo.memberNumber})`;
            roleList.appendChild(this.buildSingleRoleListElem(roleList, elemText, memberInfo.memberNumber));
        }
    }

    private buildSingleRoleListElem(roleList: HTMLElement, text: string, memberNumber: number) {
        const textElem = document.createElement("div");
        textElem.innerText = text;
        textElem.style.alignContent = "center";

        const removeBtn = document.createElement("button");
        removeBtn.className = "aichar-action-btn";
        removeBtn.innerText = this.STRINGS.BTN_REMOVE;
        removeBtn.style.marginTop = "0.3em";
        removeBtn.style.marginBottom = "0.3em";
        removeBtn.onclick = () => {
            this.removeCharFromRoleList(memberNumber);
            this.updateRoleList(roleList);
        };

        const row = GuiHelper.createTwoElemRow(textElem, removeBtn);
        removeBtn.style.flex = "none";
        row.style.borderBottom = "1px solid var(--aichar-border)";
        return row;
    }

    private appendManageOwnerList(container: HTMLElement): void {
        const prefixId = "aichar-remote-access";
        const roomOthers = (typeof ChatRoomCharacter !== "undefined" ? ChatRoomCharacter : [])
            .filter(C => C.MemberNumber !== undefined && C.MemberNumber != this.character.MemberNumber);

        const FIELD_CHAR_SELECT: GuiFormField = {
            html_id: `${prefixId}-char-select`,
            label: "Select Character in Room",
            description: "Add someone in the current room to your Mistress or Owner list.",
            type: "select",
            options: roomOthers.map(C => ({ value: String(C.MemberNumber), label: `${getNameOrNickname(C)} (#${C.MemberNumber})` })),
        };

        const roleList = document.createElement("div");
        this.updateRoleList(roleList);

        const charSelect = GuiHelper.createFormField(FIELD_CHAR_SELECT);

        const addMistressBtn = document.createElement("button");
        addMistressBtn.className = "aichar-main-btn";
        addMistressBtn.innerText = this.STRINGS.BTN_ADD_MISTRESS;
        addMistressBtn.onclick = () => {
            const memberNumStr = GuiHelper.getFormFieldValue(container, FIELD_CHAR_SELECT) as string;
            this.addCharToRoleList(memberNumStr, "mistress");
            this.updateRoleList(roleList);
        };

        const addOwnerBtn = document.createElement("button");
        addOwnerBtn.className = "aichar-main-btn";
        addOwnerBtn.innerText = this.STRINGS.BTN_ADD_OWNER;
        addOwnerBtn.onclick = () => {
            const memberNumStr = GuiHelper.getFormFieldValue(container, FIELD_CHAR_SELECT) as string;
            this.addCharToRoleList(memberNumStr, "owner");
            this.updateRoleList(roleList);
        };

        const addRoleBtnRow = GuiHelper.createTwoElemRow(addMistressBtn, addOwnerBtn);
        addMistressBtn.style.flex = "none";
        addOwnerBtn.style.flex = "none";

        container.append(roleList);
        container.append(charSelect);
        container.append(addRoleBtnRow);
    }
}
