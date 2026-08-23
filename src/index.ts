import bcModSdk, { ModSDKModAPI, PatchHook } from "bondage-club-mod-sdk";
import MainMenuSettings from "./gui/MainMenuSettingsPage";
import ModuleManager from "./utility/ModuleManager";
import SettingPageManager from "./utility/SettingPageManager";
import StorageManager from "./utility/StorageManager";
import { uiStyles } from "./gui/GuiStylesCss";
import { GeneralModule } from "./modules/GeneralModule";
import { RemoteModule } from "./modules/RemoteModule";
import { AiCharacterModule } from "./modules/AiCharacterModule";

declare const __AICHAR_VERSION__: string;
export function getAICharVersion(): string {
    return __AICHAR_VERSION__;
}

export const BC_SDK: ModSDKModAPI = bcModSdk.registerMod({
    name: "AIChar",
    fullName: "AI Character Mod",
    version: getAICharVersion(),
    repository: "https://github.com/Azer147"
});

function load() {
    console.log("AIChar: Loading...");
    BC_SDK.hookFunction("LoginResponse", 0, (args, next) => {
			console.log("AIChar: Init LoginResponse caught", args);
			next(args);
			const response = args[0];
			if (CommonIsObject(response) && typeof response.Name === "string" && typeof response.AccountName === "string") {
                loadModules();
                setupBcExtensionSetting();
			}
    });
    console.log("AIChar loaded! - Version: " + getAICharVersion());
}

function loadModules() {
    if (ModuleManager.getModulesCount() != 0) {
        console.error("AIChar: Modules cannot be loaded more than once!");
        return; // modules already loaded
    }
    StorageManager.loadSettings();
    loadStyles();
    ModuleManager.registerModule(new GeneralModule());
    ModuleManager.registerModule(new RemoteModule());
    ModuleManager.registerModule(new AiCharacterModule());
}

export function hookFunction(functionName: string, priority: number, callback: PatchHook<any>) {
    BC_SDK.hookFunction(functionName, priority, callback);
}

function loadStyles() {
    if (document.getElementById("aichar-mod-styles")) return;

    const style = document.createElement("style");
    style.id = "aichar-mod-styles";
    // Inject the imported string
    style.innerHTML = uiStyles;

    document.head.appendChild(style);
}

function setupBcExtensionSetting() {
    PreferenceRegisterExtensionSetting({
        Identifier: 'AIChar',
        ButtonText: 'AI Character Mod Settings',
        //Image: ,
        load: () => {
            console.log("AIChar: PreferenceRegisterExtensionSetting: load()");
            SettingPageManager.goToSettingPage(new MainMenuSettings());
        },
        run: () => {
            //console.log("AIChar: PreferenceRegisterExtensionSetting: run()");
            if (SettingPageManager.currentSettingPage) {
                MainCanvas.textAlign = 'left';
                SettingPageManager.currentSettingPage.Run();
                MainCanvas.textAlign = 'center';
            }
        },
        click: () => {
            console.log("AIChar: PreferenceRegisterExtensionSetting: click()");
            if (SettingPageManager.currentSettingPage) {
                SettingPageManager.currentSettingPage.Click();
            }
        },
        exit: () => {
            console.log("AIChar: PreferenceRegisterExtensionSetting: exit()");
            if (SettingPageManager.currentSettingPage) {
                SettingPageManager.currentSettingPage.Exit();
            }
        },
        unload: () => {
            console.log("AIChar: PreferenceRegisterExtensionSetting: unload()");
            if (SettingPageManager.currentSettingPage) {
                SettingPageManager.currentSettingPage.Unload();
            }
        }
    });
}


load();
