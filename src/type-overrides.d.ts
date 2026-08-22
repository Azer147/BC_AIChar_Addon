
/*
* This file has been copied from LSCG.
*/

interface PlayerCharacter extends Character {
    AIChar: import("./models/CoreSettings").CoreSettings;
    LSCG: any
}

interface OtherCharacter extends Character {
    AIChar: import("./models/CoreSettings").CoreSettings;
    LSCG: any
}

interface ExtensionSettings {
    AIChar: string;
}
