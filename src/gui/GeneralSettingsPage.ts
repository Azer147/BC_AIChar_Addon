import StorageManager from '@/utility/StorageManager';
import SettingBase from './SettingPageBase';
import { GeneralSettings } from '@/models/GeneralSettings';

export default class GeneralSettingsPage extends SettingBase {
    settings: GeneralSettings;
    globalEnable: boolean = StorageManager.getGlobalEnable();

    constructor() {
        super("AIChar General Settings");

        this.settings = StorageManager.getGeneralSettings();

        this.genericElemList = [
            {
                title: 'Global AIChar enable',
                type: 'checkbox',
                value: this.globalEnable,
                onChange: (new_val) => { this.globalEnable = new_val; }
            },
            {
                title: 'Add button to open AIChar Window in chat room',
                type: 'checkbox',
                value: this.settings.addChatRoomBtn,
                onChange: (new_val) => { this.settings.addChatRoomBtn = new_val; }
            },
            {
                title: 'Use command /aichar to open AIChar Window',
                type: 'label',
                value: null,
                onChange: (new_val) => { }
            },
            {
                title: 'Use command /aichar-reset to reset AIChar Addon to default settings.',
                type: 'label',
                value: null,
                onChange: (new_val) => { }
            },
        ];
    }

    Load(): void {
        super.Load();
    }

    Run(): void {
        super.Run();
    }

    Click(): void {
        super.Click();
    }

    Exit(): void {
        StorageManager.setGlobalEnable(this.globalEnable);
        super.Exit();
    }

    Unload(): void {
        super.Unload();
    }
}