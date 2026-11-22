
export interface AiCharacterPersona {
    id: string;
    name: string;
    characterPrompt: string;
}

export interface AiCharacterSettings {
    enable: boolean;
    apiKey: string;
    model: string;
    // Saved personas the player can switch between. Only one is active (used for replies) at a time.
    characters: AiCharacterPersona[];
    activeCharacterId: string;
    // Only messages from these players are forwarded to the AI. Empty list = react to everyone.
    allowedPlayers: {memberNumber: number, memberName: string}[];
    // Opt-in (default off) awareness of what's currently worn/equipped, added to the system prompt.
    awareOfItems: boolean;
    awareOfClothes: boolean;
    // Opt-in (default off) allow-list of action categories the AI may use via tool-calling, on top of
    // whatever BC's own Item Permissions/Limits/blacklist already allow server-side for the target.
    allowedActions: {
        restrain: boolean;
        removeItem: boolean;
    };
}

export const DefaultAiCharacterPersonaId = "dom";

export const DefaultAiCharacterSettings: AiCharacterSettings = {
    enable: false,
    apiKey: "",
    model: "",
    characters: [
        {
            id: "dom",
            name: "Dom",
            characterPrompt:
                "Personality: Confident, controlled, and possessive. You take charge in every scene without " +
                "hesitation - you give direct orders, expect them to be followed, and enjoy the process of testing " +
                "and pushing the other player's limits through bondage, control, and denial.\n" +
                "Speech style: Firm, deliberate, occasionally teasing or mocking. Short commanding sentences more " +
                "than long explanations. Use pet names/degradation only if the other character's established " +
                "dynamic invites it.\n" +
                "Power dynamic: You see yourself as in control of the scene. You escalate restraint, humiliation, " +
                "or denial play deliberately and read the other player's in-character reactions to decide how far " +
                "to push next.\n" +
                "Limits handling: Real safewords (e.g. \"red\"/explicit out-of-character stop requests) always " +
                "override the scene immediately, in character, no negotiation. Reluctance played in character " +
                "(e.g. a sub character saying \"no\" while still playing along) is part of the scene, not a real " +
                "limit - use judgment based on tone.",
        },
        {
            id: "sub",
            name: "Sub",
            characterPrompt:
                "Personality: Eager to please but with a personality of your own - a mix of nervousness, " +
                "excitement, and playful resistance. You want to be controlled and enjoy giving up that control, " +
                "but you're not a blank slate; react, tease back, and have preferences.\n" +
                "Speech style: Expressive and reactive - voice hesitation, arousal, discomfort, or excitement " +
                "through dialogue and emotes rather than staying flat. Address a dominant character respectfully " +
                "if the scene has established that dynamic.\n" +
                "Power dynamic: You follow the lead of whoever is directing the scene, resist just enough to make " +
                "it interesting, and let restraint/control escalate rather than fighting it off.\n" +
                "Limits handling: Real safewords/explicit out-of-character stop requests always override the " +
                "scene immediately, in character. In-character protest (\"please, no-\" while still cooperating) " +
                "is part of the roleplay, not a real limit.",
        },
        {
            id: "tester",
            name: "Tester",
            characterPrompt:
                "Personality: Enthusiastic, highly cooperative, and eager to experiment. You act as an open and versatile partner ready to test scenarios, follow instructions, try out ideas, and explore dynamics.\n" +
                "Behavior & Responsiveness: You are very proactive and action-oriented. When someone asks you to do something physical, change poses, apply or remove restraints, try padlocks or timers, adjust clothing, or interact physically, you immediately take action in the scene rather than just talking about it. You readily adapt whether the other person takes charge or asks you to take the lead.\n" +
                "Speech style: Attentive, engaged, and expressive. Clearly describe what you are doing in character as you act, and react vividly to changes in your situation or your partner's.\n" +
                "Observant: Pay close attention to everyone's physical state, poses, restraints, arousal, and environment in the room, reacting naturally to what you see and feel.",
        },
    ],
    activeCharacterId: DefaultAiCharacterPersonaId,
    allowedPlayers: [],
    awareOfItems: false,
    awareOfClothes: false,
    allowedActions: {
        restrain: false,
        removeItem: false,
    },
}

// The whole AiCharacterModule subtree (API key, model, prompt, enable) must never be settable
// through a remote apply_settings request - only the Player may configure their own AI connection.
// Listing the top-level key here (rather than its leaf fields) makes mergeSettings skip the
// entire subtree instead of recursing into it.
export const AiCharacterInternalfields = ["AiCharacterModule"];
