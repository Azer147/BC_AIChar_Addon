
export interface GeneralSettings {
    textScale: number;
    excludeRandomABDL: boolean; // Exclude ABDL items with addRandomRestraints
}

export const DefaultGeneralSettings: GeneralSettings = {
    textScale: 1,
    excludeRandomABDL: true,
}

// Internal fields that should not be externally modified
// Needed mainly to prevent remote settings change (apply_settings) to change/apply these (which are likely outdated)
export const GeneralInternalfields = ["textScale", "excludeRandomABDL"];