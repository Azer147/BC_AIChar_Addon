import { GuiHelper } from "./GuiHelper";
import GuiViewBase from "./GuiViewBase";

export default class GuiDashboardView extends GuiViewBase {
    private STRINGS = {
        PAGE_TITLE: "Dashboard",
        PLACEHOLDER: "Nothing to show yet. Add your own content here.",
    }

    constructor(parent: HTMLDivElement, C: OtherCharacter | PlayerCharacter) {
        super(parent, C);

        this.buildDashboardPage();
    }

    public update() {}

    public unload() {}

    public buildDashboardPage() {
        GuiHelper.createContentTitle(this.parent, this.STRINGS.PAGE_TITLE, true);

        const placeholder = document.createElement("p");
        placeholder.style.color = "var(--aichar-text-muted)";
        placeholder.innerText = this.STRINGS.PLACEHOLDER;
        this.parent.appendChild(placeholder);
    }
}
