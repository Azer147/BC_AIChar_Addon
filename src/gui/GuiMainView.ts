import { RemoteModule } from "@/modules/RemoteModule";
import GuiDashboardView from "./GuiDashboardView";
import { GuiDebugView } from "./GuiDebugView";
import GuiViewBase from "./GuiViewBase";
import { GuiRemoteAccessSettingsView } from "./GuiRemoteAccessSettingsView";
import { isPlayerHaveRemoteAccess } from "@/models/RemoteAccessSettings";
import { GuiAboutView } from "./GuiAboutView";
import { GuiGeneralSettingsView } from "./GuiGeneralSettingsView";
import { GuiAiCharacterSettingsView } from "./GuiAiCharacterSettingsView";
import StorageManager from "@/utility/StorageManager";

type TabName = "Dashboard" | "AI Character" | "General Settings" | "Remote Access Settings" | "About" | "Debug";

export interface TabConfig {
    render: (parent: HTMLDivElement, C: OtherCharacter | PlayerCharacter) => GuiViewBase | undefined;
    showCondition?: (C: OtherCharacter | PlayerCharacter) => boolean;
}

export class GuiMainView {
    private static updateInterval: number;
    private static container: HTMLDivElement | null = null;
    private static contentArea: HTMLDivElement | null = null;
    private static sideBar: HTMLDivElement | undefined;
    private static currentTab: TabName = "Dashboard";
    private static currentTabView: GuiViewBase | undefined;
    private static currentMemberNumber: number | undefined;

    private static readonly tabRegistry: Record<TabName, TabConfig> = {
        "Dashboard": {render: (parent, C) => { return new GuiDashboardView(parent, C) as GuiViewBase; }},
        "AI Character": {render: (parent, C) => { return new GuiAiCharacterSettingsView(parent, C) as GuiViewBase; },
                showCondition: (C) => { return C.IsPlayer()}},
        "General Settings": {render: (parent, C) => { return new GuiGeneralSettingsView(parent, C) as GuiViewBase; }},
        "Remote Access Settings": {render: (parent, C) => { return new GuiRemoteAccessSettingsView(parent, C) as GuiViewBase; },
                showCondition: (C) => {return (isPlayerHaveRemoteAccess(C, C.AIChar?.RemoteAccessSettings?.remoteAccessSettingsPermission));}},
        "About": {render: (parent, C) => { return new GuiAboutView(parent, C) as GuiViewBase; },
                showCondition: (C) => { return C.IsPlayer()}},
        "Debug": {render: (parent, C) => { return new GuiDebugView(parent, C) as GuiViewBase; },
                showCondition: (C) => { return C.IsPlayer()}},
    };

    public static toggleUi(C: OtherCharacter | PlayerCharacter) {
        this.container ? this.Hide() : this.Show(C);
    }

    public static Show(C: OtherCharacter | PlayerCharacter) {
        if (this.container) this.Hide();
        this.currentMemberNumber = C.MemberNumber;

        this.currentTab = "Dashboard";
        this.container = document.createElement("div");
        this.container.id = "aichar-overlay-container";
        this.container.className = "aichar-overlay-container";
        this.updateGuiTextSize();

        const blockEvent = (e: Event) => e.stopPropagation();
        this.container.addEventListener("mousedown", blockEvent);
        this.container.addEventListener("touchstart", blockEvent);
        this.container.addEventListener("click", blockEvent);

        this.buildTitleBar(C);
        this.buildBody(C);

        document.body.appendChild(this.container);

        this.updateInterval = setInterval(() => {
            if (this.currentTabView) this.currentTabView.update();
        }, 1000);
    }

    public static Hide() {
        if (this.container) {
            this.currentMemberNumber = undefined;
            if (this.currentTabView) this.currentTabView.unload();
            this.currentTabView = undefined;
            this.container.remove();
            this.container = null;
            clearInterval(this.updateInterval);
        }
    }

    public static updateGuiTextSize() {
        // Calc fontSize that will shape the overall scale of the GUI
        if (this.container) {
            const textSize = 1.6 * StorageManager.getGeneralSettings().textScale;
            this.container.style.fontSize = `clamp(6px, ${textSize}vmin, 1.3em)`;
        }
    }

    // Re-build the current page (needed to update correctly settings fields if C.AIChar has been updated)
    // Only do something if Gui is showing and Character match current Character
    public static doFullUpdate(C: OtherCharacter | PlayerCharacter) {
        if (C.MemberNumber !== this.currentMemberNumber) {
            return;
        }
        if (this.sideBar) {
            this.updateSideBarContent(C, this.sideBar);
        }
        if (this.container) {
            this.changeCurrentPage(C, this.currentTab);
        }
    }

    private static changeCurrentPage(C: OtherCharacter | PlayerCharacter, tabName: TabName, customRender?: (parent: HTMLDivElement, C: OtherCharacter | PlayerCharacter) => GuiViewBase | undefined) {
        // Unload old tab
        if (this.currentTabView) this.currentTabView.unload();
        this.currentTabView = undefined;

        // Check C have Access to tabName (needed in case of update)
        const tab = this.tabRegistry[tabName];
        if (tab && (!tab.showCondition || tab.showCondition(C))) {
            this.currentTab = tabName;
        } else {
            this.currentTab = "Dashboard"; // Default to Dashboard else
            customRender = undefined; // Page wanted not available, nullify customRender in this case
        }
        // Render new page
        this.renderCurrentPage(C, customRender);
    }

    private static renderCurrentPage(C: OtherCharacter | PlayerCharacter, customRender?: (parent: HTMLDivElement, C: OtherCharacter | PlayerCharacter) => GuiViewBase | undefined) {
        if (!this.contentArea) return;
        this.contentArea.innerHTML = "";
        // Use customRender if defined
        const renderer = customRender ?? this.tabRegistry[this.currentTab].render;
        if (renderer) {
            this.currentTabView = renderer(this.contentArea, C);
        }
        if (this.sideBar) {
            this.updateSidebarStyles(this.sideBar);
        }
    }

    private static buildTitleBar(C: OtherCharacter | PlayerCharacter) {
        if (!this.container) return;

        const titleBar = document.createElement("div");
        titleBar.className = "aichar-title-bar";

        const title = document.createElement("h2");
        title.style.margin = "0";
        title.style.fontSize = "1.2em";
        //title.innerHTML = `AI Character Mod - <span style="color: #2196F3;">${targetName}</span>`;
        title.innerHTML = `AI Character Mod (Alpha Test Version) - ${C.Name}`;

        const closeBtn = document.createElement("button");
        closeBtn.className = "aichar-close-btn";
        closeBtn.innerText = "✕";
        closeBtn.onclick = () => this.Hide();


        const btnGroup = document.createElement("div");
        btnGroup.style.display = "flex";
        btnGroup.style.gap = "1.2em";

        // Only add refresh button for other character
        if (C.MemberNumber && !C.IsPlayer()) {
            const refreshBtn = document.createElement("button");
            //refreshBtn.className = "aichar-refresh-btn";
            refreshBtn.className = "aichar-close-btn";
            refreshBtn.innerText = "↻";
            refreshBtn.onclick = () => {
                // Disable button to prevent request abuse
                refreshBtn.disabled = true;
                refreshBtn.style.opacity = "0.5";

                // Ask for setting update
                if (C.MemberNumber) {
                    RemoteModule.requestCharacterAICharSettings(C.MemberNumber).then(() => {
                        // Not needed anymore: doFullUpdate is auto called when we receive new settings from OtherChar
                        //GuiMainView.doFullUpdate(C);
                    }).catch(() => {
                    });
                }

                // Re-enable button after 5sec
                setTimeout(() => {
                    refreshBtn.disabled = false;
                    refreshBtn.style.opacity = "1";
                }, 5000);
            };
            btnGroup.appendChild(refreshBtn);
        }
        btnGroup.appendChild(closeBtn);

        titleBar.appendChild(title);
        titleBar.appendChild(btnGroup);
        this.container.appendChild(titleBar);
    }

    private static buildBody(C: OtherCharacter | PlayerCharacter) {
        if (!this.container) return;

        const bodyWrapper = document.createElement("div");
        bodyWrapper.className = "aichar-body-wrapper";

        this.contentArea = document.createElement("div");
        this.contentArea.className = "aichar-content-area";

        this.sideBar = document.createElement("div");
        this.sideBar.className = "aichar-sidebar";
        this.updateSideBarContent(C, this?.sideBar);

        bodyWrapper.appendChild(this.sideBar);
        bodyWrapper.appendChild(this.contentArea);
        this.container.appendChild(bodyWrapper);

        this.renderCurrentPage(C);
    }

    private static updateSideBarContent(C: OtherCharacter | PlayerCharacter, sidebar: HTMLDivElement) {
        const tabNames = Object.keys(this.tabRegistry) as TabName[];

        sidebar.innerHTML = "";
        tabNames.forEach(tabName => {
            // Hide tab depending of showCondition
            const tabConfig = this.tabRegistry[tabName];
            if (tabConfig.showCondition && !tabConfig.showCondition(C)) {
                return;
            }

            const btn = document.createElement("button");
            btn.className = "aichar-nav-btn";
            btn.innerText = tabName;
            btn.dataset.tabName = tabName;

            btn.onclick = () => {
                this.changeCurrentPage(C, tabName);
             };

            sidebar.appendChild(btn);
        });
    }

    private static updateSidebarStyles(sidebar: HTMLDivElement) {
        const buttons = sidebar.querySelectorAll("button");
        buttons.forEach(btn => {
            if (btn.dataset.tabName === this.currentTab) {
                btn.classList.add("active");
            } else {
                btn.classList.remove("active");
            }
        });
    }
}