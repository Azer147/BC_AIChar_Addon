import { RemoteModule } from "@/modules/RemoteModule";
import GuiDashboardView from "./GuiDashboardView";
import { GuiDebugView } from "./GuiDebugView";
import GuiViewBase from "./GuiViewBase";
import { GuiRemoteAccessSettingsView } from "./GuiRemoteAccessSettingsView";
import { isPlayerHaveRemoteAccess } from "@/models/RemoteAccessSettings";
import { GuiAboutView } from "./GuiAboutView";
import { GuiGeneralSettingsView } from "./GuiGeneralSettingsView";
import { GuiAiCharacterSettingsView } from "./GuiAiCharacterSettingsView";
import { GuiPersonasView } from "./GuiPersonasView";
import StorageManager from "@/utility/StorageManager";

export type TabName = "Dashboard" | "Personas" | "AI Rules & Connection" | "General Settings" | "Remote Access Settings" | "About" | "Debug";

export interface TabConfig {
    render: (parent: HTMLDivElement, C: OtherCharacter | PlayerCharacter) => GuiViewBase | undefined;
    showCondition?: (C: OtherCharacter | PlayerCharacter) => boolean;
}

export class GuiMainView {
    private static updateInterval: number;
    private static container: HTMLDivElement | null = null;
    private static contentArea: HTMLDivElement | null = null;
    private static sideBar: HTMLDivElement | undefined;
    private static statusBadge: HTMLSpanElement | undefined;
    private static currentTab: TabName = "Dashboard";
    private static currentTabView: GuiViewBase | undefined;
    private static currentMemberNumber: number | undefined;

    private static readonly tabRegistry: Record<TabName, TabConfig> = {
        "Dashboard": {
            render: (parent, C) => { return new GuiDashboardView(parent, C) as GuiViewBase; },
            showCondition: (C) => {
                return C.IsPlayer() || (
                    !!C.AIChar?.AiCharacterModule &&
                    isPlayerHaveRemoteAccess(C, C.AIChar?.RemoteAccessSettings?.aiSettingsPermission)
                );
            }
        },
        "Personas": {
            render: (parent, C) => { return new GuiPersonasView(parent, C) as GuiViewBase; },
            showCondition: (C) => {
                return C.IsPlayer() || (
                    !!C.AIChar?.AiCharacterModule &&
                    isPlayerHaveRemoteAccess(C, C.AIChar?.RemoteAccessSettings?.aiSettingsPermission)
                );
            }
        },
        "AI Rules & Connection": {
            render: (parent, C) => { return new GuiAiCharacterSettingsView(parent, C) as GuiViewBase; },
            showCondition: (C) => {
                return C.IsPlayer() || (
                    !!C.AIChar?.AiCharacterModule &&
                    isPlayerHaveRemoteAccess(C, C.AIChar?.RemoteAccessSettings?.aiSettingsPermission)
                );
            }
        },
        "General Settings": {render: (parent, C) => { return new GuiGeneralSettingsView(parent, C) as GuiViewBase; }},
        "Remote Access Settings": {
            render: (parent, C) => { return new GuiRemoteAccessSettingsView(parent, C) as GuiViewBase; },
            showCondition: (C) => {
                return C.IsPlayer() || isPlayerHaveRemoteAccess(C, C.AIChar?.RemoteAccessSettings?.remoteAccessSettingsPermission);
            }
        },
        "About": {render: (parent, C) => { return new GuiAboutView(parent, C) as GuiViewBase; },
                showCondition: (C) => { return C.IsPlayer(); }},
        "Debug": {render: (parent, C) => { return new GuiDebugView(parent, C) as GuiViewBase; },
                showCondition: (C) => { return C.IsPlayer(); }},
    };

    public static toggleUi(C: OtherCharacter | PlayerCharacter) {
        this.container ? this.Hide() : this.Show(C);
    }

    public static Show(C: OtherCharacter | PlayerCharacter) {
        if (this.container) this.Hide();
        this.currentMemberNumber = C.MemberNumber;

        const canShowDashboard = !this.tabRegistry["Dashboard"].showCondition || this.tabRegistry["Dashboard"].showCondition(C);
        this.currentTab = canShowDashboard ? "Dashboard" : "General Settings";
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
            this.refreshHeaderBadge();
        }, 1000);
    }

    public static Hide() {
        if (this.container) {
            this.currentMemberNumber = undefined;
            if (this.currentTabView) this.currentTabView.unload();
            this.currentTabView = undefined;
            this.statusBadge = undefined;
            this.container.remove();
            this.container = null;
            clearInterval(this.updateInterval);
        }
    }

    public static navigateTo(C: OtherCharacter | PlayerCharacter, tabName: TabName) {
        if (!this.container) return;
        this.changeCurrentPage(C, tabName);
    }

    public static refreshHeaderBadge(targetChar?: OtherCharacter | PlayerCharacter) {
        if (!this.statusBadge) return;
        const isLocal = !targetChar || targetChar.IsPlayer();
        const ai = isLocal ? StorageManager.getAiCharacterSettings() : targetChar?.AIChar?.AiCharacterModule;
        if (!ai) {
            this.statusBadge.innerText = "Remote";
            this.statusBadge.style.background = "rgba(255, 255, 255, 0.06)";
            this.statusBadge.style.borderColor = "var(--aichar-border)";
            this.statusBadge.style.color = "var(--aichar-text-muted)";
            return;
        }
        const active = ai.characters.find(c => c.id === ai.activeCharacterId);
        if (ai.enable) {
            this.statusBadge.innerText = `AI: ON (${active?.name ?? ai.activeCharacterId})`;
            this.statusBadge.style.background = "rgba(76, 175, 80, 0.2)";
            this.statusBadge.style.borderColor = "var(--aichar-success)";
            this.statusBadge.style.color = "#81c784";
        } else {
            this.statusBadge.innerText = "AI: OFF";
            this.statusBadge.style.background = "rgba(255, 255, 255, 0.06)";
            this.statusBadge.style.borderColor = "var(--aichar-border)";
            this.statusBadge.style.color = "var(--aichar-text-muted)";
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
        this.refreshHeaderBadge(C);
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
            this.currentTab = C.IsPlayer() ? "Dashboard" : "General Settings";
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

        const titleLeft = document.createElement("div");
        titleLeft.style.display = "flex";
        titleLeft.style.alignItems = "center";
        titleLeft.style.gap = "0.8em";

        const title = document.createElement("h2");
        title.style.margin = "0";
        title.style.fontSize = "1.2em";
        title.innerText = `AI Character Mod - ${C.Name}`;
        titleLeft.appendChild(title);

        if (C.IsPlayer() || C.AIChar?.AiCharacterModule) {
            const badge = document.createElement("span");
            badge.style.fontSize = "0.78em";
            badge.style.fontWeight = "600";
            badge.style.padding = "0.2em 0.6em";
            badge.style.borderRadius = "999px";
            badge.style.border = "1px solid var(--aichar-border)";
            this.statusBadge = badge;
            this.refreshHeaderBadge(C);
            titleLeft.appendChild(badge);
        }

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
            refreshBtn.className = "aichar-close-btn";
            refreshBtn.innerText = "↻";
            refreshBtn.onclick = () => {
                refreshBtn.disabled = true;
                refreshBtn.style.opacity = "0.5";

                if (C.MemberNumber) {
                    RemoteModule.requestCharacterAICharSettings(C.MemberNumber).then(() => {
                    }).catch(() => {
                    });
                }

                setTimeout(() => {
                    refreshBtn.disabled = false;
                    refreshBtn.style.opacity = "1";
                }, 5000);
            };
            btnGroup.appendChild(refreshBtn);
        }
        btnGroup.appendChild(closeBtn);

        titleBar.appendChild(titleLeft);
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
